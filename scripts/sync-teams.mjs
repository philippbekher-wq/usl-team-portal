// Copies every team from the Airtable Teams table into Supabase `public.teams`
// (airtable_rec_id + name). Safe to re-run: upserts on airtable_rec_id, updates
// changed names, and never changes portal user memberships (managed in team_portal_users).
//
// Usage: node --env-file=.env.local scripts/sync-teams.mjs [--dry-run]
import { createClient } from '@supabase/supabase-js'

const { VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, AIRTABLE_TOKEN, AIRTABLE_BASE_ID, AIRTABLE_TEAMS_TABLE } =
  process.env
const dryRun = process.argv.includes('--dry-run')

for (const [name, value] of Object.entries({ VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, AIRTABLE_TOKEN, AIRTABLE_BASE_ID, AIRTABLE_TEAMS_TABLE })) {
  if (!value) throw new Error(`Missing ${name} in .env.local`)
}

async function airtableTeams() {
  const records = []
  let offset
  do {
    const url = new URL(`https://api.airtable.com/v0/${AIRTABLE_BASE_ID}/${AIRTABLE_TEAMS_TABLE}`)
    url.searchParams.append('fields[]', 'Name')
    url.searchParams.set('pageSize', '100')
    if (offset) url.searchParams.set('offset', offset)
    const res = await fetch(url, { headers: { Authorization: `Bearer ${AIRTABLE_TOKEN}` } })
    if (!res.ok) throw new Error(`Airtable ${res.status}: ${await res.text()}`)
    const page = await res.json()
    records.push(...page.records)
    offset = page.offset
  } while (offset)
  return records
}

const supabase = createClient(VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

const records = await airtableTeams()
const skipped = records.filter((r) => !String(r.fields.Name ?? '').trim())
const rows = records
  .filter((r) => String(r.fields.Name ?? '').trim())
  .map((r) => ({ airtable_rec_id: r.id, name: String(r.fields.Name).trim() }))

const { data: existing, error: readError } = await supabase.from('teams').select('airtable_rec_id, name')
if (readError) throw readError
const current = new Map(existing.map((t) => [t.airtable_rec_id, t.name]))

const added = rows.filter((r) => !current.has(r.airtable_rec_id))
const renamed = rows.filter((r) => current.has(r.airtable_rec_id) && current.get(r.airtable_rec_id) !== r.name)
const unchanged = rows.length - added.length - renamed.length
const onlyInSupabase = existing.filter((t) => !records.some((r) => r.id === t.airtable_rec_id))

console.log(`Airtable teams: ${records.length}${skipped.length ? ` (${skipped.length} without a name, skipped)` : ''}`)
console.log(`New: ${added.length} · Renamed: ${renamed.length} · Unchanged: ${unchanged}`)
for (const r of renamed) console.log(`  rename ${r.airtable_rec_id}: "${current.get(r.airtable_rec_id)}" -> "${r.name}"`)
if (onlyInSupabase.length) {
  console.log(`In Supabase but not in Airtable (left as is): ${onlyInSupabase.map((t) => t.name).join(', ')}`)
}

if (dryRun) {
  console.log('Dry run: nothing written.')
} else if (added.length || renamed.length) {
  const { error } = await supabase
    .from('teams')
    .upsert([...added, ...renamed], { onConflict: 'airtable_rec_id' })
  if (error) throw error
  console.log('Written to Supabase.')
} else {
  console.log('Already in sync.')
}
