// Default: read-only checks against the deployed worker. --write-fixture also
// creates/renames one temporary Airtable team and waits for the actual cron job.
// Cleanup removes only the exact created records and temporary login.
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'

const url = process.env.VITE_SUPABASE_URL
if (url !== 'https://hhjwscudrubwoaddzbmr.supabase.co') throw new Error('Unexpected project')
const service = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
const checked = async promise => { const { data, error } = await promise; if (error) throw error; return data }
async function invoke(key, body = {}, workerSecret) {
  const response = await fetch(`${url}/functions/v1/teams-sync`, { method: 'POST',
    headers: { apikey: process.env.VITE_SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(workerSecret ? { 'X-Teams-Sync-Secret': workerSecret } : {}) },
    body: JSON.stringify(body), signal: AbortSignal.timeout(60_000) })
  return { status: response.status, body: await response.json() }
}
assert.equal((await invoke(process.env.VITE_SUPABASE_PUBLISHABLE_KEY)).status, 401)
const preview = await invoke(process.env.SUPABASE_SERVICE_ROLE_KEY, { dryRun: true }, process.env.TEAMS_SYNC_WORKER_SECRET)
assert.equal(preview.status, 200, JSON.stringify(preview.body))
assert.equal(preview.body.status, 'dry_run')
console.log(JSON.stringify({ dryRun: preview.body, unauthenticatedStatus: 401 }))
if (!process.argv.includes('--write-fixture')) process.exit(0)

const airtableUrl = `https://api.airtable.com/v0/${process.env.AIRTABLE_BASE_ID}/${process.env.AIRTABLE_TEAMS_TABLE}`
async function airtable(method, suffix = '', body) {
  const response = await fetch(airtableUrl + suffix, { method,
    headers: { Authorization: `Bearer ${process.env.AIRTABLE_TOKEN}`, 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20_000) })
  if (!response.ok) throw new Error(`Airtable fixture ${method} failed (${response.status})`)
  return response.json()
}
async function waitForMirror(recordId, name) {
  const deadline = Date.now() + 150_000
  while (Date.now() < deadline) {
    const rows = await checked(service.from('teams').select('id,name,airtable_rec_id').eq('airtable_rec_id', recordId))
    if (rows[0]?.name === name) return rows[0]
    await new Promise(resolve => setTimeout(resolve, 4000))
  }
  const state = await checked(service.from('teams_sync_state').select('status,last_error,last_success_at').single())
  throw new Error(`Scheduled mirror did not reach the expected name: ${JSON.stringify(state)}`)
}
let recordId, userId
try {
  const name = `Portal sync QA ${crypto.randomUUID()}`
  const created = await airtable('POST', '', { fields: { Name: name } })
  recordId = created.id
  console.log('Temporary Airtable team created; waiting for scheduled sync (no manual invocation).')
  const first = await waitForMirror(recordId, name)
  const account = await checked(service.auth.admin.createUser({ email: `teams-sync-${crypto.randomUUID()}@example.test`, email_confirm: true }))
  userId = account.user.id
  await checked(service.from('team_portal_users').update({ team_id: first.id, compensation_overview: true, image_rights_approvals: false }).eq('user_id', userId))
  const updatedName = `${name} renamed`
  await airtable('PATCH', `/${recordId}`, { fields: { Name: updatedName } })
  console.log('Temporary Airtable team renamed; waiting for scheduled update.')
  const updated = await waitForMirror(recordId, updatedName)
  assert.equal(updated.id, first.id)
  const membership = await checked(service.from('team_portal_users').select('team_id,compensation_overview,image_rights_approvals,admin').eq('user_id', userId).single())
  assert.deepEqual(membership, { team_id: first.id, compensation_overview: true, image_rights_approvals: false, admin: false })
  assert.equal((await checked(service.from('teams').select('id').eq('airtable_rec_id', recordId))).length, 1)
  const state = await checked(service.from('teams_sync_state').select('status,last_success_at').single())
  assert.ok(state.last_success_at)
  console.log('Live scheduled sync passed: actual Airtable create and rename arrived automatically, stable team UUID, no duplicate, and membership/access switches preserved.')
} finally {
  if (userId) await checked(service.auth.admin.deleteUser(userId))
  if (recordId) {
    await airtable('DELETE', `/${recordId}`)
    let busy = true
    for (let i = 0; i < 30; i++) {
      const state = await checked(service.from('teams_sync_state').select('status').single())
      busy = state.status === 'running'
      if (!busy) break
      await new Promise(resolve => setTimeout(resolve, 2000))
    }
    if (busy) {
      console.error(`Sync is still running; retry mirror cleanup for ${recordId} after the lease ends`)
      process.exitCode = 1
    } else {
      await checked(service.from('teams').delete().eq('airtable_rec_id', recordId))
      console.log('Temporary Airtable/Supabase records and test login removed.')
    }
  }
}
