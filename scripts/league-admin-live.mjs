// Opt-in integration fixtures only. Never sends invitations, OTPs or submissions.
import assert from 'node:assert/strict'
import { randomUUID, randomBytes } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

if (process.env.RUN_LIVE_LEAGUE_ADMIN_TESTS !== 'true') throw new Error('Set RUN_LIVE_LEAGUE_ADMIN_TESTS=true to run isolated integration checks.')
const url = process.env.VITE_SUPABASE_URL, anon = process.env.VITE_SUPABASE_PUBLISHABLE_KEY
const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, options)
const checked = async promise => { const { data, error } = await promise; if (error) throw error; return data }
const orgs = [0, 1, 2].map(() => ({ id: randomUUID(), code: `Q${randomBytes(2).toString('hex').toUpperCase()}` }))
const team = randomUUID(), rec = `rec${randomBytes(7).toString('hex')}`, submission = randomUUID(), file = randomUUID()
const users = [], newEmail = `league-new-${randomUUID()}@example.test`
const baseline = await checked(admin.from('approvals_submissions').select('id'))
const membershipsBefore = await checked(admin.from('approvals_league_reps').select('*'))
const profilesBefore = await checked(admin.from('team_portal_users').select('user_id'))
async function api(token, body, status = 200, endpoint = 'team-portal-admin') {
  const response = await fetch(`${url}/functions/v1/${endpoint}`, { method: 'POST', headers: { apikey: anon, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const data = await response.json()
  assert.equal(response.status, status, `${endpoint} ${body.action ?? ''}: ${JSON.stringify(data)}`)
  return data
}
async function signIn(id, email) {
  const client = createClient(url, anon, options)
  const link = await checked(admin.auth.admin.generateLink({ type: 'magiclink', email }))
  const verified = await checked(client.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: 'magiclink' }))
  return { id, email, client, token: verified.session.access_token }
}
const grant = (email, organization_id, display_name = 'Fixture Representative') => ({ action: 'add-league-user', email, organization_id, display_name })
const save = (user_id, previous_organization_id, organization_id, is_active, display_name = 'Updated Representative') => ({ action: 'save-league-user', user_id, previous_organization_id, organization_id, is_active, display_name })
const profile = id => checked(admin.from('team_portal_users').select('*').eq('user_id', id).single())
try {
  await checked(admin.from('teams').insert({ id: team, airtable_rec_id: rec, name: 'League admin integration fixture' }))
  for (let n = 0; n < orgs.length; n++) await checked(admin.from('approvals_organizations').insert({ id: orgs[n].id, org_code: orgs[n].code, name: 'League admin integration fixture', organization_type: n === 2 ? 'club' : 'league', team_airtable_rec_id: n === 2 ? rec : null }))
  for (let n = 0; n < 3; n++) {
    const email = `league-admin-fixture-${randomUUID()}@example.test`
    const { user } = await checked(admin.auth.admin.createUser({ email, email_confirm: true }))
    users.push({ id: user.id, email })
    await checked(admin.from('team_portal_users').update({ admin: n < 2, team_id: n === 1 ? team : null, compensation_overview: n === 1, image_rights_approvals: n === 1 }).eq('user_id', user.id))
    Object.assign(users[n], await signIn(user.id, email))
  }
  const [actor, subject, ordinary] = users
  const originalProfile = await profile(subject.id)
  await api(anon, { action: 'list-league-users' }, 401)
  for (const body of [{ action: 'league-organizations' }, { action: 'list-league-users' }, grant(ordinary.email, orgs[0].id), save(subject.id, orgs[0].id, orgs[1].id, true)]) await api(ordinary.token, body, 403)
  assert.ok((await ordinary.client.rpc('team_portal_admin_save_league_rep', { p_actor: actor.id, p_user: ordinary.id, p_organization: orgs[0].id, p_display_name: 'Forged', p_active: true, p_previous_organization: null })).error, 'Browser could call privileged membership RPC')
  const organizations = (await api(actor.token, { action: 'league-organizations' })).organizations
  assert.ok(organizations.some(org => org.id === orgs[0].id) && organizations.some(org => org.id === orgs[1].id))
  assert.ok(!organizations.some(org => org.id === orgs[2].id), 'Club appeared in league picker')
  await api(actor.token, { ...grant(subject.email, orgs[0].id), admin: true }, 400)
  await api(actor.token, grant(subject.email, orgs[2].id), 400)
  await api(subject.token, {}, 403, 'league-approvals/context')
  const reused = await api(actor.token, grant(` ${subject.email.toUpperCase()} `, orgs[0].id))
  assert.equal(reused.account_created, false)
  assert.equal(reused.representative.user_id, subject.id)
  const firstCreatedAt = reused.representative.created_at
  assert.deepEqual(await profile(subject.id), originalProfile)
  await api(actor.token, { action: 'create-user', email: subject.email, team_id: team, compensation_overview: false, image_rights_approvals: false }, 409)
  await api(actor.token, grant(ordinary.email, orgs[0].id))
  assert.ok((await ordinary.client.from('approvals_league_reps').insert({ organization_id: orgs[1].id, user_id: ordinary.id })).error)
  assert.ok((await ordinary.client.from('approvals_league_reps').update({ is_active: false }).eq('user_id', ordinary.id)).error)
  assert.deepEqual((await checked(ordinary.client.from('approvals_league_reps').select('*'))).map(row => row.user_id), [ordinary.id])
  assert.ok((await ordinary.client.from('team_portal_admin_audit').select('*')).error, 'Private audit log exposed')
  await api(actor.token, save(subject.id, orgs[0].id, orgs[0].id, true, 'Edited Name'))
  assert.equal((await checked(admin.from('approvals_league_reps').select('*').eq('user_id', subject.id).single())).display_name, 'Edited Name')
  const future = new Date(Date.now() + 5 * 86400_000).toISOString()
  const year = Number(new Intl.DateTimeFormat('en', { timeZone: 'America/New_York', year: 'numeric' }).format(new Date()))
  await checked(admin.from('approvals_submissions').insert({ id: submission, organization_id: orgs[0].id, submission_code: `${orgs[0].code}-${year}-QA`, season_year: year, submitted_by: subject.id, submitted_by_email: subject.email, media_type: 'graphic', product_kind: 'neither', platform_control: ['league'], usage_channels: ['social_media'], first_use_date: future.slice(0, 10), is_template: false, already_used: false, material_type_code: 'other', track: 'pre_approval', reply_by: future, status: 'approved', idempotency_key: randomUUID() }))
  await checked(admin.from('approvals_submission_files').insert({ id: file, submission_id: submission, external_url: 'https://example.test/league-historical.png' }))
  await checked(admin.from('approvals_sponsors').insert({ organization_id: orgs[0].id, name: 'Fixture League Sponsor', status: 'verified' }))
  const beforeContext = await api(subject.token, {}, 200, 'league-approvals/context')
  assert.equal(beforeContext.organization.id, orgs[0].id)
  assert.equal(beforeContext.sponsors[0].name, 'Fixture League Sponsor')
  await api(actor.token, save(subject.id, orgs[0].id, orgs[0].id, false))
  await api(subject.token, {}, 403, 'league-approvals/context')
  assert.ok((await checked(admin.auth.admin.getUserById(subject.id))).user)
  assert.deepEqual(await profile(subject.id), originalProfile)
  const reactivated = await api(actor.token, grant(subject.email, orgs[0].id))
  assert.equal(reactivated.representative.created_at, firstCreatedAt)
  assert.equal((await api(subject.token, {}, 200, 'league-approvals/context')).organization.id, orgs[0].id)
  await api(actor.token, save(subject.id, orgs[0].id, orgs[1].id, true))
  const afterContext = await api(subject.token, {}, 200, 'league-approvals/context')
  assert.equal(afterContext.organization.id, orgs[1].id)
  assert.equal(afterContext.sponsors.length, 0)
  await api(subject.token, { fileId: file }, 404, 'league-approvals/file')
  assert.equal((await api(ordinary.token, { fileId: file }, 200, 'league-approvals/file')).url, 'https://example.test/league-historical.png')
  const history = await checked(admin.from('approvals_submissions').select('organization_id,submitted_by').eq('id', submission).single())
  assert.deepEqual(history, { organization_id: orgs[0].id, submitted_by: subject.id })
  assert.deepEqual(await profile(subject.id), originalProfile)
  await api(actor.token, save(subject.id, orgs[0].id, orgs[0].id, true), 409)
  const all = (await api(actor.token, { action: 'list-league-users' })).representatives
  assert.equal(all.filter(row => row.user_id === subject.id).length, 2)
  assert.equal(all.find(row => row.user_id === subject.id && row.is_active).organization_id, orgs[1].id)
  assert.equal(all.find(row => row.user_id === subject.id && row.is_active).email, subject.email)
  const added = await api(actor.token, grant(newEmail, orgs[0].id), 201)
  users.push({ id: added.representative.user_id, email: newEmail })
  assert.equal(added.account_created, true)
  const newProfile = await profile(added.representative.user_id)
  assert.equal(newProfile.team_id, null)
  for (const flag of ['admin', 'compensation_overview', 'image_rights_approvals']) assert.equal(newProfile[flag], false)
  assert.ok((await checked(admin.auth.admin.getUserById(newProfile.user_id))).user.email_confirmed_at)
  await api(actor.token, save(newProfile.user_id, orgs[0].id, orgs[0].id, false))
  const race = await Promise.all(orgs.slice(0, 2).map(async org => {
    const response = await fetch(`${url}/functions/v1/team-portal-admin`, { method: 'POST', headers: { apikey: anon, Authorization: `Bearer ${actor.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(grant(newEmail, org.id)) })
    return response.status
  }))
  assert.deepEqual(race.sort(), [200, 409], 'Concurrent grants did not serialize to one active league')
  assert.equal((await checked(admin.from('approvals_league_reps').select('*').eq('user_id', newProfile.user_id).eq('is_active', true))).length, 1)
  const audit = await checked(admin.from('team_portal_admin_audit').select('previous_access,saved_access,actor_id').eq('subject_id', subject.id))
  assert.ok(audit.length >= 5 && audit.every(row => row.actor_id === actor.id && row.saved_access.kind === 'league_membership'))
  assert.ok(audit.some(row => row.saved_access.operation === 'change_league'))
  await checked(admin.from('team_portal_users').update({ admin: false }).eq('user_id', actor.id))
  await api(actor.token, { action: 'list-league-users' }, 403)
  console.log('Live league administration passed: non-admin/RLS denial, league-only picker, normalized Auth reuse, confirmed new account, no team permission changes, edit/deactivate/reactivate, live league API revocation, atomic transfer, historical submissions/files/sponsors, private audit, concurrent grants and admin revocation. No emails invoked.')
} finally {
  // Recover a newly created account even if a request failed after Auth creation.
  for (let page = 1; ; page++) {
    const accounts = await checked(admin.auth.admin.listUsers({ page, perPage: 1000 }))
    const orphan = accounts.users.find(user => user.email === newEmail)
    if (orphan && !users.some(user => user.id === orphan.id)) users.push({ id: orphan.id, email: newEmail })
    if (accounts.users.length < 1000) break
  }
  const ids = users.map(user => user.id)
  if (ids.length) {
    await checked(admin.from('approvals_league_reps').delete().in('user_id', ids))
    await checked(admin.from('team_portal_admin_audit').delete().in('subject_id', ids))
  }
  await checked(admin.from('approvals_submission_files').delete().eq('id', file))
  await checked(admin.from('approvals_submissions').delete().eq('id', submission))
  await checked(admin.from('approvals_sponsors').delete().in('organization_id', orgs.map(org => org.id)))
  await checked(admin.from('approvals_review_seasons').delete().in('organization_id', orgs.map(org => org.id)))
  await checked(admin.from('approvals_organizations').delete().in('id', orgs.map(org => org.id)))
  await checked(admin.from('teams').delete().eq('id', team))
  for (const user of users) await checked(admin.auth.admin.deleteUser(user.id))
  const remaining = await checked(admin.from('approvals_submissions').select('id'))
  for (const row of baseline) assert.ok(remaining.some(item => item.id === row.id), 'Existing submission missing')
  assert.ok(!remaining.some(row => row.id === submission))
  const memberships = await checked(admin.from('approvals_league_reps').select('*'))
  for (const row of membershipsBefore) assert.ok(memberships.some(item => item.organization_id === row.organization_id && item.user_id === row.user_id), 'Existing league membership missing')
  assert.ok(!memberships.some(row => ids.includes(row.user_id)))
  const profiles = await checked(admin.from('team_portal_users').select('user_id'))
  for (const row of profilesBefore) assert.ok(profiles.some(item => item.user_id === row.user_id), 'Existing portal profile missing')
  assert.ok(!profiles.some(row => ids.includes(row.user_id)))
  console.log('Exact-ID fixture cleanup passed; existing submissions, accounts and league memberships preserved.')
}
