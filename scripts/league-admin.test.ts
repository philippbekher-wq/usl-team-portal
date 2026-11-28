import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseLeagueAdminInput } from '../supabase/functions/_shared/league-admin-rules.ts'

const user = '11111111-1111-4111-8111-111111111111'
const league = '22222222-2222-4222-8222-222222222222'
const other = '33333333-3333-4333-8333-333333333333'
const add = { action: 'add-league-user', email: ' Member@Example.test ', organization_id: league }
const save = { action: 'save-league-user', user_id: user, organization_id: league, previous_organization_id: league, display_name: ' Representative ', is_active: false }

test('league creation normalizes email and supports an omitted optional name', () => {
  assert.deepEqual(parseLeagueAdminInput(add), { ...add, email: 'member@example.test', display_name: null })
  assert.deepEqual(parseLeagueAdminInput({ ...add, display_name: '  ' }), { ...add, email: 'member@example.test', display_name: null })
})
test('league actions reject team permissions, administrator injection and forged actors', () => {
  for (const extra of [{ admin: true }, { team_id: user }, { compensation_overview: true }, { image_rights_approvals: true }, { actor_id: user }, { user_id: user }]) assert.equal(parseLeagueAdminInput({ ...add, ...extra }), null)
})
test('league updates require both composite-key identities and a real active boolean', () => {
  assert.deepEqual(parseLeagueAdminInput(save), { ...save, display_name: 'Representative' })
  for (const extra of [{ user_id: '' }, { organization_id: 'USLS' }, { previous_organization_id: null }, { is_active: 'false' }, { created_at: new Date().toISOString() }, { email: 'other@example.test' }, { id: league }]) assert.equal(parseLeagueAdminInput({ ...save, ...extra }), null)
})
test('league changes explicitly grant the destination membership', () => {
  assert.equal(parseLeagueAdminInput({ ...save, organization_id: other }), null)
  assert.ok(parseLeagueAdminInput({ ...save, organization_id: other, is_active: true }))
})
test('invalid input and unsupported names are rejected before account creation', () => {
  for (const extra of [{ email: 'invalid' }, { email: 'a'.repeat(260) + '@example.test' }, { display_name: 'a'.repeat(161) }, { display_name: 12 }, { display_name: 'Hidden\u0000name' }]) assert.equal(parseLeagueAdminInput({ ...add, ...extra }), null)
  for (const input of [null, [], 'add', {}, { action: 'delete-league-user' }]) assert.equal(parseLeagueAdminInput(input), null)
})
