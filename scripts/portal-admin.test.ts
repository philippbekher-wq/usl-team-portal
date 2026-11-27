import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseAdminInput, resolvePortalTeam, type AccountAccess } from '../supabase/functions/_shared/portal-admin-rules.ts'

const own = '11111111-1111-4111-8111-111111111111'
const other = '22222222-2222-4222-8222-222222222222'
const account: AccountAccess = { team_id: own, admin: false, compensation_overview: true, image_rights_approvals: true }

test('ordinary users retain their assigned team and compensation rights', () => {
  assert.deepEqual(resolvePortalTeam(account, 'compensation_overview', null, true), { teamId: own, canViewCompensation: true })
})
test('ordinary users cannot preview another team or submit a team override', () => {
  for (const team of [own, other]) assert.deepEqual(resolvePortalTeam(account, 'compensation_overview', team, true), { error: 'access_denied', status: 403 })
})
test('administrators can preview compensation without the ordinary feature checkbox', () => {
  const admin = { ...account, admin: true, compensation_overview: false, image_rights_approvals: false }
  assert.deepEqual(resolvePortalTeam(admin, 'compensation_overview', other, true), { teamId: other, canViewCompensation: true })
  assert.deepEqual(resolvePortalTeam({ ...admin, team_id: null }, undefined, other, true), { teamId: other, canViewCompensation: true })
})
test('administrator preview never enables image approvals or cross-team approval scope', () => {
  const admin = { ...account, admin: true }
  assert.deepEqual(resolvePortalTeam(admin, 'image_rights_approvals', other, true), { error: 'access_denied', status: 403 })
  assert.deepEqual(resolvePortalTeam({ ...admin, image_rights_approvals: false }, 'image_rights_approvals', null, false), { error: 'access_denied', status: 403 })
})
test('an endpoint that disallows previews rejects administrators targeting other teams', () => {
  assert.deepEqual(resolvePortalTeam({ ...account, admin: true }, 'compensation_overview', other, false), { error: 'access_denied', status: 403 })
  assert.deepEqual(resolvePortalTeam({ ...account, admin: true, compensation_overview: false }, 'compensation_overview', null, false), { error: 'access_denied', status: 403 })
})
test('invalid team IDs and unassigned accounts fail closed', () => {
  assert.deepEqual(resolvePortalTeam({ ...account, admin: true }, undefined, 'recInvalidId', true), { error: 'bad_request', status: 400 })
  assert.deepEqual(resolvePortalTeam({ ...account, team_id: null }, undefined, null, false), { error: 'no_team', status: 404 })
})

const create = { action: 'create-user', email: ' New.User@Example.test ', team_id: own, compensation_overview: true, image_rights_approvals: false }
test('new-user input normalizes email and includes exactly the requested feature choices', () => {
  assert.deepEqual(parseAdminInput(create), { ...create, email: 'new.user@example.test' })
})
test('user management rejects injected admin status, actor IDs and user metadata', () => {
  for (const injected of [{ admin: true }, { actor_id: own }, { user_metadata: { admin: true } }, { user_id: other }]) assert.equal(parseAdminInput({ ...create, ...injected }), null)
})
test('new accounts require a real team selection and properly typed checkboxes', () => {
  for (const fields of [{ team_id: null }, { team_id: '' }, { email: 'invalid' }, { compensation_overview: 'true' }, { image_rights_approvals: null }]) assert.equal(parseAdminInput({ ...create, ...fields }), null)
})
test('an existing user can be unassigned without changing administrator status', () => {
  const update = { action: 'update-user', user_id: other, team_id: null, compensation_overview: false, image_rights_approvals: false }
  assert.deepEqual(parseAdminInput(update), update)
  assert.equal(parseAdminInput({ ...update, admin: false }), null)
  assert.equal(parseAdminInput({ ...update, email: 'changed@example.test' }), null)
})
test('deletion accepts exactly one user UUID and rejects extra fields or malformed identities', () => {
  assert.deepEqual(parseAdminInput({ action: 'delete-user', user_id: other }), { action: 'delete-user', user_id: other })
  for (const value of [{ action: 'delete-user' }, { action: 'delete-user', user_id: 'not-a-uuid' }, { action: 'delete-user', user_id: null }, { action: 'delete-user', user_id: other, admin: true }, { action: 'delete-user', user_id: other, actor_id: own }, { action: 'delete-user', user_id: other, email: 'other@example.test' }]) assert.equal(parseAdminInput(value), null)
})
