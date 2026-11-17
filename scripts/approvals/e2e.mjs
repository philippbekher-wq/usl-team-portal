// End-to-end checks of the approvals backend against a real Supabase project:
// submission logic, concurrency, row level security and storage rules.
//
//   node --env-file=.env.local scripts/approvals/test-fixtures.mjs setup
//   node --env-file=.env.local scripts/approvals/e2e.mjs
//   node --env-file=.env.local scripts/approvals/test-fixtures.mjs teardown
//
// Needs FEATURE_APPROVALS=true on the function. Set APPROVALS_EMAIL_DISABLED=true
// for these runs unless testing delivery: a run creates around 60 submissions.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

import { createClient } from '@supabase/supabase-js'

import { admin, setup, signIn } from './test-fixtures.mjs'

const { VITE_SUPABASE_URL: URL_, VITE_SUPABASE_PUBLISHABLE_KEY: ANON } = process.env
const functionBase = process.env.APPROVALS_TEST_FUNCTION_URL ?? `${URL_}/functions/v1/approvals`
const year = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric' }).format(new Date()))
const DAY_MS = 24 * 60 * 60 * 1000

await setup()

const club = await signIn('club')
const otherClub = await signIn('otherClub')
const streamlined = await signIn('streamlined')
const noOrg = await signIn('noOrg')

async function must(promise) {
  const { data, error } = await promise
  if (error) throw error
  return data
}

async function call(user, route, body) {
  const res = await fetch(`${functionBase}/${route}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${user.session.access_token}`,
      apikey: ANON,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })
  return { status: res.status, body: await res.json().catch(() => null) }
}

const players = async (user) =>
  (await must(user.client.from('approvals_players').select('id, full_name').like('airtable_rec_id', 'recTEST%'))).map((p) => p.id)

const clubPlayers = await players(club)
const otherClubPlayers = await players(otherClub)
const streamlinedPlayers = await players(streamlined)

const LINK = 'https://drive.google.com/file/d/example'

const input = (playerIds, overrides = {}) => ({
  mediaType: 'graphic',
  productKind: 'neither',
  platformControl: ['club'],
  usageChannels: ['social_media'],
  firstUseDate: '2026-11-20',
  isTemplate: false,
  alreadyUsed: false,
  materialTypeCode: 'sponsored_graphic',
  newSponsorNames: ['E2E Sponsor'],
  playerIds,
  links: [LINK],
  ...overrides,
})

const submit = (user, overrides, playerIds = clubPlayers) =>
  call(user, 'submit', { idempotencyKey: randomUUID(), input: input(playerIds, overrides) })

const stored = (code) =>
  must(admin.from('approvals_submissions').select('*').eq('submission_code', code).single())

const counter = (status, expected, label) => assert.equal(status, expected, label)

const results = []
async function check(name, fn) {
  try {
    await fn()
    results.push({ name, ok: true })
    console.log(`  ok    ${name}`)
  } catch (error) {
    results.push({ name, ok: false })
    console.log(`  FAIL  ${name}\n        ${error.message}`)
  }
}

console.log('\nIDs, tracks and deadlines')

await check('first submission gets ORG-YEAR-001, status Received, server time', async () => {
  const before = Date.now()
  const res = await submit(club)
  counter(res.status, 200, JSON.stringify(res.body))
  assert.equal(res.body.submissionCode, `TS1-${year}-001`)
  const row = await stored(res.body.submissionCode)
  assert.equal(row.status, 'received')
  assert.equal(row.version, 1)
  assert.ok(Math.abs(new Date(row.received_at).getTime() - before) < 60_000)
})

await check('not yet used -> Pre-approval, reply by exactly received + 5 days', async () => {
  const res = await submit(club)
  const row = await stored(res.body.submissionCode)
  assert.equal(row.track, 'pre_approval')
  assert.equal(new Date(row.reply_by) - new Date(row.received_at), 5 * DAY_MS)
})

await check('already used -> Post-use, reply by exactly received + 14 days', async () => {
  const res = await submit(club, { alreadyUsed: true })
  const row = await stored(res.body.submissionCode)
  assert.equal(row.track, 'post_use')
  assert.equal(row.already_used, true)
  assert.equal(new Date(row.reply_by) - new Date(row.received_at), 14 * DAY_MS)
})

await check('template -> Pre-approval and flagged, even if "already used" was sent', async () => {
  const res = await submit(club, { isTemplate: true, alreadyUsed: true })
  counter(res.status, 200, JSON.stringify(res.body))
  const row = await stored(res.body.submissionCode)
  assert.equal(row.track, 'pre_approval')
  assert.equal(row.already_used, false)
  assert.ok(row.flags.includes('template'))
})

const productFields = {
  productKind: 'licensed_product',
  productType: 'Bobblehead',
  estimatedQuantity: '500',
  licensee: 'Acme Manufacturing',
  distributionDate: '2026-12-01',
  platformControl: [],
  usageChannels: [],
  firstUseDate: '',
}

await check('product -> Pre-approval and flagged, with usage fields cleared', async () => {
  const res = await submit(club, { ...productFields, alreadyUsed: true, usageOther: 'left over' })
  counter(res.status, 200, JSON.stringify(res.body))
  const row = await stored(res.body.submissionCode)
  assert.equal(row.track, 'pre_approval')
  assert.equal(row.already_used, false)
  assert.ok(row.flags.includes('product_giveaway'))
  assert.equal(row.usage_other, null)
  assert.equal(row.estimated_quantity, 500)
})

await check('streamlined club -> Streamlined, no reply-by', async () => {
  const res = await submit(streamlined, { alreadyUsed: true }, streamlinedPlayers)
  counter(res.status, 200, JSON.stringify(res.body))
  assert.equal(res.body.track, 'streamlined')
  assert.equal(res.body.replyBy, null)
  const row = await stored(res.body.submissionCode)
  assert.equal(row.reply_by, null)
})

await check('streamlined club, template or product -> still Pre-approval with a deadline', async () => {
  const template = await submit(streamlined, { isTemplate: true }, streamlinedPlayers)
  assert.equal(template.body.track, 'pre_approval')
  assert.ok(template.body.replyBy)
  const product = await submit(streamlined, productFields, streamlinedPlayers)
  assert.equal(product.body.track, 'pre_approval')
  assert.ok(product.body.replyBy)
})

console.log('\nConcurrency and double submission')

await check('25 parallel submits get 25 unique, consecutive IDs', async () => {
  const responses = await Promise.all(Array.from({ length: 25 }, () => submit(otherClub, {}, otherClubPlayers)))
  for (const r of responses) counter(r.status, 200, JSON.stringify(r.body))
  const numbers = responses.map((r) => Number(r.body.submissionCode.split('-')[2])).sort((a, b) => a - b)
  assert.equal(new Set(numbers).size, 25)
  assert.deepEqual(numbers, Array.from({ length: 25 }, (_, i) => numbers[0] + i))
})

await check('the same idempotency key twice creates one row and returns the same ID', async () => {
  const key = randomUUID()
  const body = { idempotencyKey: key, input: input(clubPlayers) }
  const [first, second] = await Promise.all([call(club, 'submit', body), call(club, 'submit', body)])
  counter(first.status, 200, JSON.stringify(first.body))
  counter(second.status, 200, JSON.stringify(second.body))
  assert.equal(first.body.submissionCode, second.body.submissionCode)
  const rows = await must(admin.from('approvals_submissions').select('id').eq('idempotency_key', key))
  assert.equal(rows.length, 1)
})

await check('a rejected submission does not burn a sequence number', async () => {
  const before = await must(admin.from('approvals_id_counters').select('last_value').eq('season_year', year).eq('kind', 'submission').eq('organization_id', (await orgId('TS1'))).single())
  const res = await submit(club, { revisionOf: 'TS1-2026-999' })
  counter(res.status, 422)
  const after = await must(admin.from('approvals_id_counters').select('last_value').eq('season_year', year).eq('kind', 'submission').eq('organization_id', (await orgId('TS1'))).single())
  assert.equal(after.last_value, before.last_value)
})

await check('the sequence grows past 999 without truncating', async () => {
  const org = await orgId('TS1')
  const before = await must(admin.from('approvals_id_counters').select('last_value').eq('organization_id', org).eq('season_year', year).eq('kind', 'submission').single())
  await must(admin.from('approvals_id_counters').update({ last_value: 999 }).eq('organization_id', org).eq('season_year', year).eq('kind', 'submission'))
  const res = await submit(club)
  await must(admin.from('approvals_id_counters').update({ last_value: before.last_value }).eq('organization_id', org).eq('season_year', year).eq('kind', 'submission'))
  counter(res.status, 200, JSON.stringify(res.body))
  assert.equal(res.body.submissionCode, `TS1-${year}-1000`)
})

async function orgId(code) {
  return (await must(admin.from('approvals_organizations').select('id').eq('org_code', code).single())).id
}

console.log('\nValidation on the server')

await check('template with two sponsors is rejected', async () => {
  const res = await submit(club, { isTemplate: true, newSponsorNames: ['One', 'Two'] })
  counter(res.status, 422)
  assert.ok(res.body.fields.sponsors)
})

await check('the database itself refuses a template with two sponsors', async () => {
  // Skips the Edge Function's rules, to prove the database rule stands on its own.
  const { error } = await admin.rpc('approvals_create_submission', {
    p_user_id: club.user.id,
    p_user_email: club.user.email,
    p_payload: {
      idempotencyKey: randomUUID(),
      mediaType: 'graphic',
      productKind: 'neither',
      platformControl: ['club'],
      usageChannels: ['social_media'],
      firstUseDate: '2026-11-20',
      isTemplate: true,
      materialTypeCode: 'flyer',
      newSponsorNames: ['First Sponsor', 'Second Sponsor'],
      playerIds: clubPlayers,
      links: [LINK],
    },
  })
  assert.equal(error?.message, 'template_one_sponsor')
})

await check('video without length or timestamps is rejected', async () => {
  const res = await submit(club, { mediaType: 'video' })
  counter(res.status, 422)
  assert.ok(res.body.fields.videoLength && res.body.fields.playerTimestamps)
})

await check('product without its fields is rejected', async () => {
  const res = await submit(club, { productKind: 'giveaway_premium', platformControl: [], usageChannels: [], firstUseDate: '' })
  counter(res.status, 422)
  assert.ok(res.body.fields.productType && res.body.fields.estimatedQuantity && res.body.fields.licensee && res.body.fields.distributionDate)
})

await check('third party without an affiliate is rejected', async () => {
  const res = await submit(club, { platformControl: ['third_party'] })
  counter(res.status, 422)
  assert.ok(res.body.fields.affiliates)
})

await check('no file and no link is rejected', async () => {
  const res = await submit(club, { links: [] })
  counter(res.status, 422)
  assert.ok(res.body.fields.files)
})

await check("another club's player is rejected", async () => {
  const res = await submit(club, {}, otherClubPlayers)
  counter(res.status, 422)
  assert.ok(res.body.fields.playerIds)
})

await check("another organization's sponsor is rejected", async () => {
  const [theirs] = await must(otherClub.client.from('approvals_sponsors').select('id').limit(1))
  const res = await submit(club, { newSponsorNames: [], sponsorIds: [theirs.id] })
  counter(res.status, 422)
  assert.ok(res.body.fields.sponsors)
})

console.log('\nRevisions')

await check('a revision gets a new ID, links to the prior one, version + 1, new clock', async () => {
  const original = await submit(club)
  const revision = await submit(club, { revisionOf: original.body.submissionCode.toLowerCase() })
  counter(revision.status, 200, JSON.stringify(revision.body))
  assert.notEqual(revision.body.submissionCode, original.body.submissionCode)
  assert.equal(revision.body.version, 2)
  const [priorRow, row] = [await stored(original.body.submissionCode), await stored(revision.body.submissionCode)]
  assert.equal(row.prior_submission_id, priorRow.id)
  assert.equal(new Date(row.reply_by) - new Date(row.received_at), 5 * DAY_MS)
  assert.ok(new Date(row.received_at) > new Date(priorRow.received_at))
})

await check("another organization's ID is rejected as a revision", async () => {
  const theirs = await submit(otherClub, {}, otherClubPlayers)
  const res = await submit(club, { revisionOf: theirs.body.submissionCode })
  counter(res.status, 422)
  assert.ok(res.body.fields.revisionOf)
})

await check('an ID that does not exist is rejected as a revision', async () => {
  const res = await submit(club, { revisionOf: `TS1-${year}-987` })
  counter(res.status, 422)
  assert.ok(res.body.fields.revisionOf)
})

console.log('\nSponsors and affiliates')

await check('new sponsors dedupe by trimmed, case-insensitive name, as Unverified', async () => {
  await submit(club, { newSponsorNames: ['  Acme   Corp '] })
  await submit(club, { newSponsorNames: ['ACME CORP'] })
  const rows = await must(club.client.from('approvals_sponsors').select('name, status').eq('normalized_name', 'acme corp'))
  assert.equal(rows.length, 1)
  assert.equal(rows[0].name, 'Acme Corp')
  assert.equal(rows[0].status, 'unverified')
})

await check('sponsors are per organization', async () => {
  await submit(otherClub, { newSponsorNames: ['Acme Corp'] }, otherClubPlayers)
  const mine = await must(club.client.from('approvals_sponsors').select('organization_id').eq('normalized_name', 'acme corp'))
  assert.equal(mine.length, 1)
  assert.equal(mine[0].organization_id, await orgId('TS1'))
})

await check('affiliates dedupe across organizations and link through the join table', async () => {
  const a = await submit(club, { platformControl: ['third_party'], newAffiliateNames: ['Big Broadcaster'] })
  counter(a.status, 200, JSON.stringify(a.body))
  const b = await submit(otherClub, { platformControl: ['third_party'], newAffiliateNames: ['  big   broadcaster '] }, otherClubPlayers)
  counter(b.status, 200, JSON.stringify(b.body))
  const rows = await must(admin.from('approvals_affiliates').select('id, status').eq('normalized_name', 'big broadcaster'))
  assert.equal(rows.length, 1)
  assert.equal(rows[0].status, 'unverified')
  const links = await must(admin.from('approvals_submission_affiliates').select('submission_id').eq('affiliate_id', rows[0].id))
  assert.equal(links.length, 2)
})

console.log('\nFiles')

const staged = (code, name) => `${code}/${year}/_staging/${randomUUID()}/${name}`
const PNG = new Blob([Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])], { type: 'image/png' })

await check('an uploaded file moves to ORG/YEAR/ID/name with metadata recorded', async () => {
  const path = staged('TS1', 'hero.png')
  await must(club.client.storage.from('approvals').upload(path, PNG))
  const res = await submit(club, { links: [], stagedFiles: [{ path, name: 'Hero Image.png' }] })
  counter(res.status, 200, JSON.stringify(res.body))
  const row = await stored(res.body.submissionCode)
  const [file] = await must(admin.from('approvals_submission_files').select('*').eq('submission_id', row.id))
  assert.equal(file.storage_path, `TS1/${year}/${res.body.submissionCode}/hero.png`)
  assert.equal(file.file_name, 'Hero Image.png')
  assert.equal(file.mime_type, 'image/png')
  assert.equal(file.size_bytes, 8)
  assert.equal(file.is_unsupported, false)
  assert.ok(!row.flags.includes('unsupported_file_type'))
})

await check('two files with one name both survive the move', async () => {
  const first = staged('TS1', 'same.png')
  const second = staged('TS1', 'same.png')
  await must(club.client.storage.from('approvals').upload(first, PNG))
  await must(club.client.storage.from('approvals').upload(second, PNG))
  const res = await submit(club, { links: [], stagedFiles: [{ path: first, name: 'same.png' }, { path: second, name: 'same.png' }] })
  counter(res.status, 200, JSON.stringify(res.body))
  const row = await stored(res.body.submissionCode)
  const files = await must(admin.from('approvals_submission_files').select('storage_path').eq('submission_id', row.id))
  assert.deepEqual(files.map((f) => f.storage_path.split('/').pop()).sort(), ['same-2.png', 'same.png'])
})

await check('a PSD is still accepted, but flagged, and the user is told', async () => {
  const path = staged('TS1', 'working.psd')
  await must(club.client.storage.from('approvals').upload(path, new Blob(['x'], { type: 'image/vnd.adobe.photoshop' })))
  const res = await submit(club, { links: [], stagedFiles: [{ path, name: 'working.psd' }] })
  counter(res.status, 200, JSON.stringify(res.body))
  assert.deepEqual(res.body.unsupportedFiles, ['working.psd'])
  const row = await stored(res.body.submissionCode)
  assert.ok(row.flags.includes('unsupported_file_type'))
})

await check('a staged file that never finished uploading is rejected', async () => {
  const res = await submit(club, { links: [], stagedFiles: [{ path: staged('TS1', 'missing.png'), name: 'missing.png' }] })
  counter(res.status, 422)
  assert.ok(res.body.fields.files)
})

await check("another organization's staged file can't be claimed", async () => {
  const path = staged('TS2', 'theirs.png')
  await must(otherClub.client.storage.from('approvals').upload(path, PNG))
  const res = await submit(club, { links: [], stagedFiles: [{ path, name: 'theirs.png' }] })
  counter(res.status, 422)
  assert.ok(res.body.fields.files)
})

await check("files can't be uploaded outside your own staging folder", async () => {
  const other = await club.client.storage.from('approvals').upload(staged('TS2', 'x.png'), PNG)
  assert.ok(other.error, 'another org folder should be refused')
  const final = await club.client.storage.from('approvals').upload(`TS1/${year}/TS1-${year}-001/x.png`, PNG)
  assert.ok(final.error, 'a final folder should be refused')
})

await check('files are readable by their organization only, through signed URLs', async () => {
  const path = staged('TS1', 'private.png')
  await must(club.client.storage.from('approvals').upload(path, PNG))
  const res = await submit(club, { links: [], stagedFiles: [{ path, name: 'private.png' }] })
  const finalPath = `TS1/${year}/${res.body.submissionCode}/private.png`

  const signed = await must(club.client.storage.from('approvals').createSignedUrl(finalPath, 60))
  assert.equal((await fetch(signed.signedUrl)).status, 200)

  const theirs = await otherClub.client.storage.from('approvals').createSignedUrl(finalPath, 60)
  assert.ok(theirs.error, 'another org should not get a signed URL')
  const download = await otherClub.client.storage.from('approvals').download(finalPath)
  assert.ok(download.error, 'another org should not download')

  const anon = createClient(URL_, ANON, { auth: { persistSession: false } })
  assert.ok((await anon.storage.from('approvals').download(finalPath)).error, 'anon should not download')
  assert.equal((await fetch(`${URL_}/storage/v1/object/public/approvals/${finalPath}`)).status >= 400, true, 'bucket must not be public')
})

await check('users can remove their own staged file but not a submitted one', async () => {
  const path = staged('TS1', 'removed.png')
  await must(club.client.storage.from('approvals').upload(path, PNG))
  await must(club.client.storage.from('approvals').remove([path]))
  assert.equal((await club.client.storage.from('approvals').createSignedUrl(path, 60)).error != null, true)

  const kept = staged('TS1', 'kept.png')
  await must(club.client.storage.from('approvals').upload(kept, PNG))
  const res = await submit(club, { links: [], stagedFiles: [{ path: kept, name: 'kept.png' }] })
  const finalPath = `TS1/${year}/${res.body.submissionCode}/kept.png`
  await club.client.storage.from('approvals').remove([finalPath])
  await must(club.client.storage.from('approvals').createSignedUrl(finalPath, 60))
})

await check('after a failed move nothing is lost, and a retry finishes the move', async () => {
  const first = staged('TS1', 'orig.png')
  await must(club.client.storage.from('approvals').upload(first, PNG))
  const key = randomUUID()
  const body = { idempotencyKey: key, input: input(clubPlayers, { links: [], stagedFiles: [{ path: first, name: 'orig.png' }] }) }
  const res = await call(club, 'submit', body)
  counter(res.status, 200, JSON.stringify(res.body))

  // Put the record back in the state a failed move leaves: file still in staging.
  const row = await stored(res.body.submissionCode)
  const finalPath = `TS1/${year}/${res.body.submissionCode}/orig.png`
  await must(admin.storage.from('approvals').move(finalPath, first))
  await must(admin.from('approvals_submission_files').update({ storage_path: first }).eq('submission_id', row.id))

  // The sweep must not touch a staged file a record points to, even when it's old.
  const abandoned = staged('TS1', 'abandoned.png')
  await must(club.client.storage.from('approvals').upload(abandoned, PNG))
  const stale = await must(admin.rpc('approvals_stale_staged_paths', { p_org_code: 'TS1', p_older_than: '0 seconds' }))
  assert.ok(stale.includes(abandoned), 'an abandoned upload is swept')
  assert.ok(!stale.includes(first), 'a referenced upload is kept')

  // The user can still read it, and retrying the request completes the move.
  await must(club.client.storage.from('approvals').createSignedUrl(first, 60))
  const retry = await call(club, 'submit', body)
  counter(retry.status, 200, JSON.stringify(retry.body))
  assert.equal(retry.body.submissionCode, res.body.submissionCode)
  const [file] = await must(admin.from('approvals_submission_files').select('storage_path').eq('submission_id', row.id))
  assert.equal(file.storage_path, finalPath)
  await must(club.client.storage.from('approvals').createSignedUrl(finalPath, 60))
})

console.log('\nRow level security')

await check('a user reads only their own organization and its submissions', async () => {
  const orgs = await must(club.client.from('approvals_organizations').select('org_code'))
  assert.deepEqual(orgs.map((o) => o.org_code), ['TS1'])
  const subs = await must(club.client.from('approvals_submissions').select('submission_code'))
  assert.ok(subs.length > 0)
  assert.ok(subs.every((s) => s.submission_code.startsWith('TS1-')))
})

await check('each club sees its own roster only', async () => {
  const mine = await must(club.client.from('approvals_players').select('full_name'))
  assert.ok(mine.length === 3 && mine.every((p) => p.full_name.endsWith('TS1')))
  const theirs = await must(otherClub.client.from('approvals_players').select('full_name'))
  assert.ok(theirs.length === 3 && theirs.every((p) => p.full_name.endsWith('TS2')))
})

await check('direct inserts are refused for every table', async () => {
  const { error: sub } = await club.client.from('approvals_submissions').insert({
    submission_code: 'TS1-1999-001', organization_id: await orgId('TS1'), season_year: 1999,
    submitted_by_email: 'x', media_type: 'graphic', product_kind: 'neither', platform_control: ['club'],
    usage_channels: ['social_media'], first_use_date: '2026-01-01', is_template: false, already_used: false,
    material_type_code: 'flyer', track: 'streamlined', status: 'approved', idempotency_key: randomUUID(),
  })
  assert.ok(sub, 'submissions')
  assert.ok((await club.client.from('approvals_sponsors').insert({ organization_id: await orgId('TS1'), name: 'Forged', status: 'verified' })).error, 'sponsors')
  assert.ok((await club.client.from('approvals_organizations').insert({ name: 'Forged', org_code: 'FRG', team_airtable_rec_id: 'recFORGED' })).error, 'organizations')
  assert.ok((await club.client.from('approvals_id_counters').insert({ organization_id: await orgId('TS1'), season_year: 1999, kind: 'submission', last_value: 1 })).error, 'counters')
})

await check('decision fields and status cannot be changed by a user', async () => {
  const res = await submit(club)
  const { error } = await club.client
    .from('approvals_submissions')
    .update({ status: 'approved', decision: 'approved', feedback_to_club: 'forged', reply_by: null })
    .eq('submission_code', res.body.submissionCode)
  assert.ok(error, 'update should be refused')
  const row = await stored(res.body.submissionCode)
  assert.equal(row.status, 'received')
  assert.equal(row.decision, null)
})

await check('a user can\'t change their own organization, track or code', async () => {
  const { error } = await club.client.from('approvals_organizations').update({ track: 'streamlined', org_code: 'ZZZ' }).eq('org_code', 'TS1')
  assert.ok(error)
})

await check('a user can\'t delete submissions', async () => {
  const { error } = await club.client.from('approvals_submissions').delete().eq('organization_id', await orgId('TS1'))
  assert.ok(error)
})

await check('write functions cannot be called from the browser', async () => {
  const args = { p_user_id: club.user.id, p_user_email: 'x', p_payload: {} }
  assert.ok((await club.client.rpc('approvals_create_submission', args)).error, 'create_submission')
  assert.ok((await club.client.rpc('approvals_create_year_end_batch', args)).error, 'create_year_end_batch')
  assert.ok((await club.client.rpc('approvals_org_id_for_user', { p_user_id: otherClub.user.id })).error, 'org_id_for_user')
  assert.ok((await club.client.rpc('approvals_submission_summary', { p_submission_id: randomUUID() })).error, 'summary')
  assert.ok((await club.client.rpc('approvals_acquire_player_sync', { p_max_age: '0 seconds' })).error, 'acquire_sync')
  assert.ok((await club.client.rpc('approvals_stale_staged_paths', { p_org_code: 'TS2', p_older_than: '0 seconds' })).error, 'stale_paths')
})

await check('signed-out requests get nothing', async () => {
  const anon = createClient(URL_, ANON, { auth: { persistSession: false } })
  for (const table of ['approvals_submissions', 'approvals_organizations', 'approvals_players', 'approvals_sponsors', 'approvals_id_counters']) {
    const { data, error } = await anon.from(table).select('*').limit(1)
    assert.ok(error || data.length === 0, table)
  }
  const res = await fetch(`${URL_}/functions/v1/approvals/submit`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ANON}`, apikey: ANON, 'Content-Type': 'application/json' },
    body: '{}',
  })
  assert.ok(res.status === 401 || res.status === 403, `status ${res.status}`)
})

await check('a login with no organization is refused and sees nothing', async () => {
  const res = await submit(noOrg)
  counter(res.status, 403)
  assert.equal(res.body.error, 'org_not_provisioned')
  assert.equal((await must(noOrg.client.from('approvals_organizations').select('id'))).length, 0)
  assert.equal((await must(noOrg.client.from('approvals_players').select('id'))).length, 0)
})

await check('a login linked through public.teams resolves live and loses access when detached', async () => {
  assert.equal((await must(club.client.from('approvals_organizations').select('org_code')))[0].org_code, 'TS1')
  const team = await must(admin.from('teams').select('airtable_rec_id').eq('auth_user_id', club.user.id).single())
  await must(admin.from('teams').update({ auth_user_id: null }).eq('airtable_rec_id', team.airtable_rec_id))
  const detached = await must(club.client.from('approvals_organizations').select('org_code'))
  await must(admin.from('teams').update({ auth_user_id: club.user.id }).eq('airtable_rec_id', team.airtable_rec_id))
  assert.equal(detached.length, 0)
})

await check('existing portal access is unaffected: a club login still sees exactly one team', async () => {
  const teams = await must(club.client.from('teams').select('name'))
  assert.equal(teams.length, 1)
  assert.equal((await must(noOrg.client.from('teams').select('name'))).length, 0)
})

await check('the league organization and member links are gone: clubs only', async () => {
  assert.equal((await admin.from('approvals_organizations').select('id').eq('org_code', 'USL')).data.length, 0)
  assert.ok((await admin.from('approvals_organization_members').select('user_id')).error, 'no members table')
  assert.ok((await admin.from('approvals_organizations').select('org_type')).error, 'no org_type column')
})

console.log('\nYear-end batch')

const batch = (user, overrides = {}) =>
  call(user, 'batch', {
    idempotencyKey: randomUUID(),
    input: { folderUrl: 'https://drive.google.com/drive/folders/example', ...overrides },
  })

await check('a standard club is refused', async () => {
  const path = staged('TS1', 'index.csv')
  await must(club.client.storage.from('approvals').upload(path, new Blob(['a'], { type: 'text/csv' })))
  const res = await batch(club, { indexFile: { path, name: 'index.csv' } })
  counter(res.status, 403)
  assert.equal(res.body.error, 'not_streamlined')
})

await check('a streamlined club can submit; the sheet moves to its year-end folder', async () => {
  const path = staged('TS3', 'index.xlsx')
  await must(streamlined.client.storage.from('approvals').upload(path, new Blob(['a'])))
  const res = await batch(streamlined, { indexFile: { path, name: 'Season Index.xlsx' } })
  counter(res.status, 200, JSON.stringify(res.body))
  const row = await must(admin.from('approvals_year_end_batches').select('*').eq('id', res.body.id).single())
  assert.equal(row.index_file_path, `TS3/${year}/year-end/${row.id}/index.xlsx`)
  assert.equal(row.index_file_name, 'Season Index.xlsx')
  assert.equal(row.season_year, year)
  await must(streamlined.client.storage.from('approvals').createSignedUrl(row.index_file_path, 60))
})

await check('a batch needs a valid folder link and an xlsx or csv', async () => {
  const path = staged('TS3', 'index.pdf')
  await must(streamlined.client.storage.from('approvals').upload(path, new Blob(['a'])))
  const bad = await batch(streamlined, { folderUrl: 'nope', indexFile: { path, name: 'index.pdf' } })
  counter(bad.status, 422)
  assert.ok(bad.body.fields.folderUrl && bad.body.fields.indexFile)
})

await check('a repeated batch key creates one record', async () => {
  const key = randomUUID()
  const path = staged('TS3', 'again.csv')
  await must(streamlined.client.storage.from('approvals').upload(path, new Blob(['a'])))
  const body = { idempotencyKey: key, input: { folderUrl: 'https://dropbox.com/x', indexFile: { path, name: 'again.csv' } } }
  const first = await call(streamlined, 'batch', body)
  counter(first.status, 200, JSON.stringify(first.body))
  const second = await call(streamlined, 'batch', body)
  counter(second.status, 200, JSON.stringify(second.body))
  assert.equal(first.body.id, second.body.id)
  const rows = await must(admin.from('approvals_year_end_batches').select('id').eq('idempotency_key', key))
  assert.equal(rows.length, 1)
})

await check('a user reads only their own batches', async () => {
  assert.equal((await must(club.client.from('approvals_year_end_batches').select('id'))).length, 0)
  assert.ok((await must(streamlined.client.from('approvals_year_end_batches').select('id'))).length > 0)
})

console.log('\nPlayer mirror')

await check('a fresh mirror is not refreshed again', async () => {
  const res = await call(club, 'sync-players', {})
  counter(res.status, 200, JSON.stringify(res.body))
  assert.equal(res.body.synced, false)
})

await check('a stale mirror refreshes from Airtable with only names and team links', async () => {
  await must(admin.from('approvals_sync_state').update({ synced_at: new Date(Date.now() - 7 * 3600_000).toISOString(), lease_until: null }).eq('key', 'players'))
  const res = await call(club, 'sync-players', {})
  counter(res.status, 200, JSON.stringify(res.body))
  assert.equal(res.body.synced, true)
  assert.ok(res.body.fetched > 500, `fetched ${res.body.fetched}`)
  const [sample] = await must(admin.from('approvals_players').select('*').not('airtable_rec_id', 'like', 'recTEST%').limit(1))
  assert.deepEqual(
    Object.keys(sample).sort(),
    ['airtable_rec_id', 'full_name', 'id', 'is_active', 'synced_at', 'team_airtable_rec_ids'].sort(),
  )
  assert.ok(sample.team_airtable_rec_ids.length > 0)
})

await check('a held lease stops a second refresh running at the same time', async () => {
  await must(admin.from('approvals_sync_state').update({ synced_at: null, lease_until: new Date(Date.now() + 60_000).toISOString() }).eq('key', 'players'))
  const res = await call(club, 'sync-players', { force: true })
  assert.equal(res.body.synced, false)
  await must(admin.from('approvals_sync_state').update({ synced_at: new Date().toISOString(), lease_until: null }).eq('key', 'players'))
})

await must(admin.from('approvals_players').update({ is_active: true }).like('airtable_rec_id', 'recTEST%'))

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length} of ${results.length} checks passed`)
if (failed.length) {
  console.log('Failed:')
  for (const f of failed) console.log(`  - ${f.name}`)
  process.exit(1)
}
