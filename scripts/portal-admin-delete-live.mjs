// Isolated live deletion test. Only two temporary accounts and their own audit
// fixtures are removed. No email, submission or existing account is changed.
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'

const url = process.env.VITE_SUPABASE_URL
if (url !== 'https://hhjwscudrubwoaddzbmr.supabase.co') throw new Error('Unexpected project')
const options = { auth: { persistSession: false, autoRefreshToken: false } }
const service = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, options)
const checked = async promise => { const { data, error } = await promise; if (error) throw error; return data }
const people = []
let reviewAuditId
async function identity() {
  const email = `portal-delete-${crypto.randomUUID()}@example.test`
  const { user } = await checked(service.auth.admin.createUser({ email, email_confirm: true, user_metadata: { admin: true } }))
  const person = { id: user.id, email, client: createClient(url, process.env.VITE_SUPABASE_PUBLISHABLE_KEY, options) }
  people.push(person)
  const link = await checked(service.auth.admin.generateLink({ type: 'magiclink', email }))
  person.session = (await checked(person.client.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: 'magiclink' }))).session
  return person
}
async function manage(person, body) {
  const response = await fetch(`${url}/functions/v1/team-portal-admin`, { method: 'POST',
    headers: { apikey: process.env.VITE_SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${person.session.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(45_000) })
  return { status: response.status, body: await response.json() }
}
async function expectGone(id) {
  const auth = await service.auth.admin.getUserById(id)
  assert.equal(auth.data.user, null)
  assert.equal(auth.error?.status, 404)
  assert.deepEqual(await checked(service.from('team_portal_users').select('user_id').eq('user_id', id)), [])
}

try {
  const actor = await identity(), target = await identity()
  await checked(service.from('team_portal_users').update({ admin: true }).eq('user_id', actor.id))
  assert.equal((await manage(target, { action: 'delete-user', user_id: actor.id })).status, 403)
  assert.equal((await manage(actor, { action: 'delete-user', user_id: 'invalid' })).status, 400)
  assert.equal((await manage(actor, { action: 'delete-user', user_id: target.id, actor_id: actor.id })).status, 400)
  assert.equal((await manage(actor, { action: 'delete-user', user_id: crypto.randomUUID() })).status, 404)
  await checked(service.from('team_portal_users').update({ admin: false }).eq('user_id', actor.id))
  assert.equal((await manage(actor, { action: 'delete-user', user_id: target.id })).status, 403)
  assert.ok((await checked(service.auth.admin.getUserById(target.id))).user)
  await checked(service.from('team_portal_users').update({ admin: true }).eq('user_id', actor.id))

  reviewAuditId = (await checked(service.from('approvals_review_audit').insert({ actor_id: target.id, event: 'qa_portal_user_delete', entity_id: target.id, details: { fixture: true } }).select('id').single())).id
  const deleted = await manage(actor, { action: 'delete-user', user_id: target.id })
  assert.equal(deleted.status, 200, JSON.stringify(deleted.body))
  assert.equal(deleted.body.user_id, target.id)
  await expectGone(target.id)
  assert.equal((await manage(target, { action: 'list-users' })).status, 401)
  const history = await checked(service.from('approvals_review_audit').select('actor_id,details').eq('id', reviewAuditId).single())
  assert.equal(history.actor_id, null)
  assert.equal(history.details.fixture, true)
  const audit = await checked(service.from('team_portal_admin_audit').select('actor_id,saved_access').eq('subject_id', target.id).single())
  assert.equal(audit.actor_id, actor.id)
  assert.equal(audit.saved_access.deleted, true)

  if (process.env.PORTAL_ADMIN_BROWSER_URL) {
    const { chromium } = await import('playwright')
    const { mkdir } = await import('node:fs/promises')
    const artifacts = process.env.PORTAL_ADMIN_SCREENSHOTS || 'screenshots/portal-user-delete-live'
    await mkdir(artifacts, { recursive: true })
    const browser = await chromium.launch({ channel: 'chrome', headless: true })
    try {
      const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
      await context.addInitScript(({ key, session }) => localStorage.setItem(key, JSON.stringify(session)), { key: `sb-${new URL(url).hostname.split('.')[0]}-auth-token`, session: actor.session })
      const page = await context.newPage(), errors = []
      page.on('pageerror', error => errors.push(error.message))
      await page.goto(`${process.env.PORTAL_ADMIN_BROWSER_URL}/users`)
      await page.getByLabel('Find a user', { exact: true }).fill(actor.email)
      const row = page.getByRole('article', { name: `Access for ${actor.email}`, exact: true })
      await row.getByRole('button', { name: 'Delete user', exact: true }).click()
      const confirmation = row.getByRole('group', { name: `Delete ${actor.email}`, exact: true })
      await confirmation.getByText('This is your account', { exact: false }).waitFor()
      await confirmation.getByRole('button', { name: 'Cancel', exact: true }).click()
      assert.ok((await checked(service.auth.admin.getUserById(actor.id))).user)
      await row.getByRole('button', { name: 'Delete user', exact: true }).click()
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 1000 })
        await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0) })
        await page.screenshot({ path: `${artifacts}/confirm-${width}.png`, fullPage: true })
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= width)
      }
      await confirmation.getByRole('button', { name: 'Delete user permanently', exact: true }).click()
      await page.waitForURL('**/login')
      await page.getByRole('button', { name: 'Send code', exact: true }).waitFor()
      assert.deepEqual(errors, [])
      await context.close()
    } finally { await browser.close() }
  } else {
    const deletedSelf = await manage(actor, { action: 'delete-user', user_id: actor.id.toUpperCase() })
    assert.equal(deletedSelf.status, 200)
    assert.equal(deletedSelf.body.user_id, actor.id)
  }
  await expectGone(actor.id)
  const selfAudit = await checked(service.from('team_portal_admin_audit').select('actor_id,saved_access').eq('subject_id', actor.id).single())
  assert.equal(selfAudit.actor_id, null)
  assert.equal(selfAudit.saved_access.deleted_by, actor.id)
  console.log('Live deletion passed: admin authorization/revocation, strict input, both Auth and portal rows removed, deleted sessions denied, review history retained, deletion audit, cancellation and self-deletion/sign-out. Temporary accounts only; no emails.')
} finally {
  if (reviewAuditId) await checked(service.from('approvals_review_audit').delete().eq('id', reviewAuditId))
  const ids = people.map(person => person.id)
  if (ids.length) await checked(service.from('team_portal_admin_audit').delete().in('subject_id', ids))
  for (const person of people) {
    await person.client.auth.signOut({ scope: 'local' })
    const result = await service.auth.admin.deleteUser(person.id)
    if (result.error && result.error.status !== 404) {
      console.error('Temporary account cleanup failed', person.id, result.error.code)
      process.exitCode = 1
    }
  }
}
