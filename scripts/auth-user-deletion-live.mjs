// Temporary account, audit row and staged file only. No email or submission is
// sent, and no existing user's data is deleted. --storage-probe skips the audit
// fixture to inspect Storage ownership behavior independently of review FKs.
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'

const url = process.env.VITE_SUPABASE_URL
if (url !== 'https://hhjwscudrubwoaddzbmr.supabase.co') throw new Error('Unexpected project')
const options = { auth: { persistSession: false, autoRefreshToken: false } }
const service = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, options)
const client = createClient(url, process.env.VITE_SUPABASE_PUBLISHABLE_KEY, options)
const checked = async promise => { const { data, error } = await promise; if (error) throw error; return data }
const owner = await checked(service.from('team_portal_users').select('team_id').eq('email', process.env.SCREENSHOT_EMAIL).single())
const team = await checked(service.from('teams').select('airtable_rec_id').eq('id', owner.team_id).single())
const org = await checked(service.from('approvals_organizations').select('org_code').eq('team_airtable_rec_id', team.airtable_rec_id).single())
let userId, auditId, path, uploaded = false, deleted = false
try {
  const email = `auth-deletion-${crypto.randomUUID()}@example.test`
  const created = await checked(service.auth.admin.createUser({ email, email_confirm: true }))
  userId = created.user.id
  await checked(service.from('team_portal_users').update({ team_id: owner.team_id, image_rights_approvals: true }).eq('user_id', userId))
  const link = await checked(service.auth.admin.generateLink({ type: 'magiclink', email }))
  await checked(client.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: 'magiclink' }))
  path = `${org.org_code}/2026/_staging/${userId}/auth-deletion-fixture.png`
  await checked(client.storage.from('approvals').upload(path, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64'), { contentType: 'image/png' }))
  uploaded = true
  if (!process.argv.includes('--storage-probe')) {
    const audit = await checked(service.from('approvals_review_audit').insert({ actor_id: userId, event: 'qa_auth_delete', entity_id: userId, details: { fixture: true } }).select('id').single())
    auditId = audit.id
  }
  const result = await service.auth.admin.deleteUser(userId)
  if (process.argv.includes('--storage-probe')) {
    console.log(JSON.stringify({ storageOwnerDeletionAllowed: !result.error, errorCode: result.error?.code ?? null }))
    deleted = !result.error
  } else {
    if (result.error) throw result.error
    deleted = true
    assert.deepEqual(await checked(service.from('team_portal_users').select('user_id').eq('user_id', userId)), [])
    const retained = await checked(service.from('approvals_review_audit').select('actor_id,details').eq('id', auditId).single())
    assert.equal(retained.actor_id, null)
    assert.equal(retained.details.fixture, true)
    const file = await checked(service.storage.from('approvals').download(path))
    assert.ok(file.size > 0, 'Deleting a login removed the staged file')
    console.log('Live Auth deletion passed: user and membership removed, review audit retained, uploaded file retained. No email or submission sent.')
  }
} finally {
  await client.auth.signOut({ scope: 'local' })
  if (uploaded) await checked(service.storage.from('approvals').remove([path]))
  if (auditId) await checked(service.from('approvals_review_audit').delete().eq('id', auditId))
  if (userId && !deleted) await checked(service.auth.admin.deleteUser(userId))
}
