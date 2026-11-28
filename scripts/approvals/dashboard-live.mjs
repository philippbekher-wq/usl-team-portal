// Isolated fixtures. Reads plus a canonical revision RPC (no email delivery).
// All cleanup is restricted to UUIDs generated in this run; existing data stays.
import assert from 'node:assert/strict'
import { randomUUID, randomBytes } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { toStoredFields, validateSubmission } from '../../supabase/functions/_shared/approvals/rules.ts'

if (process.env.RUN_LIVE_DASHBOARD_TESTS !== 'true') throw new Error('Set RUN_LIVE_DASHBOARD_TESTS=true to run isolated live integration checks.')
const url = process.env.VITE_SUPABASE_URL, anon = process.env.VITE_SUPABASE_PUBLISHABLE_KEY
const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, options)
const checked = async promise => { const { data, error } = await promise; if (error) throw error; return data }
const own = [0, 1].map(() => ({ team: randomUUID(), org: randomUUID(), rec: `rec${randomBytes(7).toString('hex')}`, code: `Q${randomBytes(2).toString('hex').toUpperCase()}` }))
const users = [], submissions = [randomUUID(), randomUUID(), randomUUID()], batchId = randomUUID()
const playerIds = [randomUUID(), randomUUID(), randomUUID()], sponsorId = randomUUID(), affiliateId = randomUUID()
const now = new Date(), year = Number(new Intl.DateTimeFormat('en', { timeZone: 'America/New_York', year: 'numeric' }).format(now))
const storagePath = `${own[0].code}/${year}/dashboard-fixture-${randomUUID()}.txt`
const baseline = await checked(admin.from('approvals_submissions').select('id'))
const baselineUsers = await checked(admin.from('team_portal_users').select('user_id'))
async function get(token, path, status = 200) {
  const response = await fetch(`${url}/functions/v1/approvals/${path}`, { headers: { apikey: anon, Authorization: `Bearer ${token}` } })
  const body = await response.json()
  assert.equal(response.status, status, `${path}: ${JSON.stringify(body)}`)
  assert.ok(!JSON.stringify(body).includes('PRIVATE STAFF NOTES'), 'Staff notes leaked')
  return body
}
try {
  for (const item of own) {
    await checked(admin.from('teams').insert({ id: item.team, name: 'Dashboard integration fixture', airtable_rec_id: item.rec }))
    await checked(admin.from('approvals_organizations').insert({ id: item.org, name: 'Dashboard integration fixture', org_code: item.code, team_airtable_rec_id: item.rec }))
  }
  for (let n = 0; n < 3; n++) {
    const email = `dashboard-${randomUUID()}@example.test`
    const { user } = await checked(admin.auth.admin.createUser({ email, email_confirm: true }))
    users.push({ id: user.id, email })
    await checked(admin.from('team_portal_users').upsert({ user_id: user.id, email, team_id: own[n === 2 ? 1 : 0].team, compensation_overview: false, image_rights_approvals: true, admin: n === 2 }))
    const link = await checked(admin.auth.admin.generateLink({ type: 'magiclink', email }))
    const client = createClient(url, anon, options)
    const verified = await checked(client.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: 'magiclink' }))
    Object.assign(users[n], { client, token: verified.session.access_token })
  }
  const future = new Date(now.getTime() + 5 * 86400_000).toISOString()
  const common = { season_year: year, submitted_by: users[0].id, submitted_by_email: users[0].email, media_type: 'graphic', product_kind: 'neither', platform_control: ['club'], usage_channels: ['social_media'], first_use_date: future.slice(0, 10), is_template: false, already_used: false, material_type_code: 'other', track: 'pre_approval', reply_by: future, version: 1 }
  await checked(admin.from('approvals_submissions').insert([
    { ...common, id: submissions[0], organization_id: own[0].org, submission_code: `${own[0].code}-${year}-901`, status: 'received', idempotency_key: randomUUID() },
    { ...common, id: submissions[1], organization_id: own[0].org, submission_code: `${own[0].code}-${year}-902`, status: 'changes_requested', feedback_to_club: 'Published team feedback', prior_submission_id: submissions[0], version: 2, submitted_by: users[1].id, submitted_by_email: users[1].email, idempotency_key: randomUUID() },
    { ...common, id: submissions[2], organization_id: own[1].org, submission_code: `${own[1].code}-${year}-901`, status: 'approved', submitted_by: users[2].id, submitted_by_email: users[2].email, idempotency_key: randomUUID() },
  ]))
  await checked(admin.from('approvals_players').insert(playerIds.map((id, n) => ({ id, airtable_rec_id: `rec${randomBytes(7).toString('hex')}`, full_name: 'Dashboard roster fixture', team_airtable_rec_ids: [own[n === 2 ? 1 : 0].rec], is_active: n !== 1 }))))
  await checked(admin.from('approvals_submission_players').insert(playerIds.map(player_id => ({ submission_id: submissions[1], player_id, player_name_snapshot: 'Prior roster snapshot' }))))
  await checked(admin.from('approvals_sponsors').insert({ id: sponsorId, organization_id: own[0].org, name: 'Dashboard sponsor fixture' }))
  await checked(admin.from('approvals_submission_sponsors').insert({ submission_id: submissions[1], sponsor_id: sponsorId }))
  await checked(admin.from('approvals_affiliates').insert({ id: affiliateId, name: `Dashboard affiliate ${affiliateId}`, created_by_org_id: own[0].org, status: 'unverified' }))
  await checked(admin.from('approvals_submission_affiliates').insert({ submission_id: submissions[1], affiliate_id: affiliateId }))
  await checked(admin.from('approvals_submission_files').insert({ submission_id: submissions[1], file_name: 'Fixture share link', external_url: 'https://example.test/fixture.png' }))
  await checked(admin.storage.from('approvals').upload(storagePath, new TextEncoder().encode('Dashboard integration fixture'), { contentType: 'text/plain' }))
  await checked(admin.from('approvals_submission_files').insert({ submission_id: submissions[1], file_name: 'Fixture.txt', storage_path: storagePath }))
  await checked(admin.from('approvals_year_end_batches').insert({ id: batchId, organization_id: own[0].org, season_year: year, folder_url: 'https://example.test/folder', index_file_path: `${own[0].code}/${year}/year-end/fixture.csv`, index_file_name: 'fixture.csv', submitted_by: users[0].id, submitted_by_email: users[0].email, idempotency_key: randomUUID() }))
  await checked(admin.from('approvals_review_batches').insert({ batch_id: batchId, season_year: year, status: 'changes_requested', notes: 'PRIVATE STAFF NOTES', request_id: randomUUID() }))

  const expected = [submissions[0], submissions[1], batchId].sort()
  for (const member of users.slice(0, 2)) {
    const list = await get(member.token, 'dashboard')
    assert.deepEqual(list.submissions.map(item => item.id).sort(), expected, 'Same-team users must see all team submissions')
    const detail = (await get(member.token, `submissions/${submissions[1]}`)).submission
    assert.equal(detail.feedback, 'Published team feedback')
    assert.equal(detail.submittedByEmail, users[1].email)
    assert.equal(detail.priorSubmission.id, submissions[0])
    assert.equal(detail.files[0].externalUrl, 'https://example.test/fixture.png')
    const revision = (await get(member.token, `revisions/${submissions[1]}`)).revision
    assert.equal(revision.input.revisionOf, detail.code)
    assert.equal(revision.feedback, 'Published team feedback')
    assert.deepEqual(revision.input.playerIds, [playerIds[0]], 'Inactive/transferred players must not be preselected')
    assert.deepEqual(revision.input.sponsorIds, [sponsorId])
    assert.deepEqual(revision.input.affiliateIds, [affiliateId])
    assert.deepEqual(revision.input.stagedFiles, [])
    assert.deepEqual(revision.input.links, [])
    assert.ok(revision.warnings.some(warning => warning.includes('active roster')))
    await get(member.token, `revisions/${submissions[2]}`, 404)
    await get(member.token, `revisions/${batchId}`, 404)
    await get(member.token, `revisions/${submissions[1]}?organization_id=${own[1].org}`, 400)
    const signed = await checked(member.client.storage.from('approvals').createSignedUrl(storagePath, 60))
    assert.equal(await (await fetch(signed.signedUrl)).text(), 'Dashboard integration fixture')
    const batch = (await get(member.token, `batches/${batchId}`)).submission
    assert.equal(batch.status, 'changes_requested')
    assert.equal(batch.feedback, null)
    assert.equal('notes' in batch, false)
    await get(member.token, `submissions/${submissions[2]}`, 404)
    await get(member.token, `dashboard?organization_id=${own[1].org}`, 400)
    await get(member.token, 'submissions/not-a-uuid', 400)
    assert.ok((await member.client.from('approvals_review_batches').select('*')).error, 'Staff review table must remain private')
  }
  assert.deepEqual((await get(users[2].token, 'dashboard')).submissions.map(item => item.id), [submissions[2]], 'An admin cannot preview other teams’ approvals')
  await get(users[2].token, `submissions/${submissions[0]}`, 404)
  await get(users[2].token, `batches/${batchId}`, 404)
  await get(users[2].token, `revisions/${submissions[1]}`, 404)
  assert.ok((await users[2].client.storage.from('approvals').createSignedUrl(storagePath, 60)).error, 'Foreign-team file must remain inaccessible')
  await checked(admin.from('team_portal_users').update({ image_rights_approvals: false }).eq('user_id', users[2].id))
  await get(users[2].token, 'dashboard', 403)
  await get(users[2].token, `revisions/${submissions[2]}`, 403)
  await checked(admin.from('team_portal_users').update({ team_id: own[1].team }).eq('user_id', users[1].id))
  assert.deepEqual((await get(users[1].token, 'dashboard')).submissions.map(item => item.id), [submissions[2]])
  await get(users[1].token, `submissions/${submissions[1]}`, 404)
  await get(users[1].token, `revisions/${submissions[1]}`, 404)
  await get(anon, 'dashboard', 401)
  const revision = (await get(users[0].token, `revisions/${submissions[1]}`)).revision
  const revisedInput = { ...revision.input, links: ['https://example.test/revised.png'] }
  assert.deepEqual(validateSubmission(revisedInput), {})
  const key = randomUUID()
  const created = await checked(admin.rpc('approvals_create_submission', { p_user_id: users[0].id, p_user_email: users[0].email, p_payload: { ...toStoredFields(revisedInput), idempotencyKey: key, files: [] } }))
  submissions.push(created.id)
  const repeat = await checked(admin.rpc('approvals_create_submission', { p_user_id: users[0].id, p_user_email: users[0].email, p_payload: { ...toStoredFields(revisedInput), idempotencyKey: key, files: [] } }))
  assert.equal(created.id, repeat.id, 'Retry created a duplicate revision')
  const saved = await checked(admin.from('approvals_submissions').select('prior_submission_id,version,status,submitted_by,organization_id').eq('id', created.id).single())
  assert.deepEqual(saved, { prior_submission_id: submissions[1], version: 3, status: 'received', submitted_by: users[0].id, organization_id: own[0].org })
  const original = await checked(admin.from('approvals_submissions').select('version,status,submitted_by').eq('id', submissions[1]).single())
  assert.deepEqual(original, { version: 2, status: 'changes_requested', submitted_by: users[1].id })
  console.log('Live dashboard/revision integration passed: scoped history and prefill, current roster filtering, feedback, admin/revocation/reassignment guards, private notes, file access, canonical linked version creation and idempotent retry. No email actions called.')
} finally {
  // FK-safe order, always limited to this run’s generated IDs.
  await checked(admin.storage.from('approvals').remove([storagePath]))
  await checked(admin.from('approvals_review_batches').delete().eq('batch_id', batchId))
  await checked(admin.from('approvals_year_end_batches').delete().eq('id', batchId))
  await checked(admin.from('approvals_submission_files').delete().in('submission_id', submissions))
  await checked(admin.from('approvals_submissions').delete().in('id', submissions))
  await checked(admin.from('approvals_players').delete().in('id', playerIds))
  await checked(admin.from('approvals_sponsors').delete().eq('id', sponsorId))
  await checked(admin.from('approvals_affiliates').delete().eq('id', affiliateId))
  await checked(admin.from('approvals_review_seasons').delete().in('organization_id', own.map(item => item.org)))
  await checked(admin.from('approvals_organizations').delete().in('id', own.map(item => item.org)))
  await checked(admin.from('teams').delete().in('id', own.map(item => item.team)))
  for (const user of users) await checked(admin.auth.admin.deleteUser(user.id))
  const remaining = await checked(admin.from('approvals_submissions').select('id'))
  for (const row of baseline) assert.ok(remaining.some(item => item.id === row.id), 'Existing submission missing after fixture cleanup')
  assert.ok(!remaining.some(item => submissions.includes(item.id)), 'Fixture submission left behind')
  const remainingUsers = await checked(admin.from('team_portal_users').select('user_id'))
  for (const row of baselineUsers) assert.ok(remainingUsers.some(item => item.user_id === row.user_id), 'Existing portal user missing')
  assert.ok(!remainingUsers.some(item => users.some(user => user.id === item.user_id)), 'Fixture user left behind')
  console.log('Exact-ID cleanup passed; pre-existing submissions and portal users preserved.')
}
