// Creates an approvals organization for each club in public.teams that has a code
// in org-codes.json, and keeps names and leagues current. Safe to re-run. It never
// changes the code of an existing organization, because codes are embedded in IDs
// and file paths, and it never touches auth_user_id or anything else on public.teams.
//
// Usage: node --env-file=.env.local scripts/approvals/sync-organizations.mjs [--dry-run] [--only="Loudoun United FC"]
//
// Until go-live, use --only: a club without an organization can't reach the feature.
import { readFileSync } from 'node:fs'

import { createClient } from '@supabase/supabase-js'

const { VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, AIRTABLE_TOKEN, AIRTABLE_BASE_ID, AIRTABLE_TEAMS_TABLE } =
  process.env
for (const [name, value] of Object.entries({ VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, AIRTABLE_TOKEN, AIRTABLE_BASE_ID, AIRTABLE_TEAMS_TABLE })) {
  if (!value) throw new Error(`Missing ${name} in .env.local`)
}

const dryRun = process.argv.includes('--dry-run')
const only = process.argv.find((a) => a.startsWith('--only='))?.slice('--only='.length)

const { codes } = JSON.parse(readFileSync(new URL('./org-codes.json', import.meta.url), 'utf8'))

// Catch typos before anything is written.
const seen = new Map()
for (const [team, code] of Object.entries(codes)) {
  if (!/^[A-Z0-9]{2,5}$/.test(code)) throw new Error(`Bad code ${code} for ${team}`)
  if (code === 'USL') throw new Error(`USL is reserved for the league (${team})`)
  if (seen.has(code)) throw new Error(`Code ${code} used by both ${seen.get(code)} and ${team}`)
  seen.set(code, team)
}

// Explicit fields only: the Teams table also holds payroll contacts.
async function airtableLeagues() {
  const leagues = new Map()
  let offset
  do {
    const url = new URL(`https://api.airtable.com/v0/${AIRTABLE_BASE_ID}/${AIRTABLE_TEAMS_TABLE}`)
    url.searchParams.append('fields[]', 'Current League Name')
    url.searchParams.set('pageSize', '100')
    if (offset) url.searchParams.set('offset', offset)
    const res = await fetch(url, { headers: { Authorization: `Bearer ${AIRTABLE_TOKEN}` } })
    if (!res.ok) throw new Error(`Airtable ${res.status}: ${await res.text()}`)
    const page = await res.json()
    for (const r of page.records) leagues.set(r.id, [].concat(r.fields['Current League Name'] ?? [])[0] ?? null)
    offset = page.offset
  } while (offset)
  return leagues
}

const db = createClient(VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

const leagueByRecord = await airtableLeagues()

const { data: teams, error: teamsError } = await db.from('teams').select('airtable_rec_id, name')
if (teamsError) throw teamsError
const { data: orgs, error: orgsError } = await db
  .from('approvals_organizations')
  .select('team_airtable_rec_id, org_code, name, league_id')
  .eq('org_type', 'club')
if (orgsError) throw orgsError
const { data: leagues, error: leaguesError } = await db.from('approvals_leagues').select('id, name')
if (leaguesError) throw leaguesError

const leagueIds = new Map(leagues.map((l) => [l.name, l.id]))
const orgByRecord = new Map(orgs.map((o) => [o.team_airtable_rec_id, o]))

async function leagueIdFor(name) {
  if (!name) return null
  if (leagueIds.has(name)) return leagueIds.get(name)
  if (dryRun) {
    console.log(`  would add league "${name}"`)
    return null
  }
  const { data, error } = await db.from('approvals_leagues').insert({ name }).select('id').single()
  if (error) throw error
  leagueIds.set(name, data.id)
  return data.id
}

const candidates = only ? teams.filter((t) => t.name === only) : teams
if (only && candidates.length === 0) throw new Error(`No team named "${only}" in public.teams`)

const noCode = []
let created = 0
let updated = 0
for (const team of candidates) {
  const code = codes[team.name]
  const existing = orgByRecord.get(team.airtable_rec_id)
  if (!code && !existing) {
    noCode.push(team.name)
    continue
  }
  if (existing && code && existing.org_code !== code) {
    console.log(`  keeping ${existing.org_code} for ${team.name} (org-codes.json says ${code})`)
  }
  const leagueId = await leagueIdFor(leagueByRecord.get(team.airtable_rec_id))

  if (!existing) {
    console.log(`  add ${code}  ${team.name}`)
    created++
    if (!dryRun) {
      const { error } = await db.from('approvals_organizations').insert({
        org_type: 'club',
        name: team.name,
        org_code: code,
        league_id: leagueId,
        team_airtable_rec_id: team.airtable_rec_id,
      })
      if (error) throw error
    }
  } else if (existing.name !== team.name || (existing.league_id ?? null) !== leagueId) {
    console.log(`  update ${existing.org_code}  ${team.name}`)
    updated++
    if (!dryRun) {
      const { error } = await db
        .from('approvals_organizations')
        .update({ name: team.name, league_id: leagueId })
        .eq('team_airtable_rec_id', team.airtable_rec_id)
      if (error) throw error
    }
  }
}

console.log(`Created: ${created} · Updated: ${updated}${dryRun ? ' (dry run, nothing written)' : ''}`)
if (noCode.length) console.log(`No code in org-codes.json, skipped: ${noCode.join(', ')}`)

const known = new Set(teams.map((t) => t.name))
const unmatched = Object.keys(codes).filter((name) => !known.has(name))
if (unmatched.length) console.log(`In org-codes.json but not in public.teams: ${unmatched.join(', ')}`)
