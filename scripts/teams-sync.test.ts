import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fetchTeamSnapshot, planTeamSync, sameSyncSecret } from '../supabase/functions/_shared/teams-sync.ts'

const config = { token: 'private-test-token', baseId: 'appFixture', tableId: 'tblTeams' }
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const record = (id: string, name?: string) => ({ id, fields: name === undefined ? {} : { Name: name, Payroll: 'never copied' } })

test('the mirror paginates and requests only team names, excluding other Airtable fields', async () => {
  const urls: URL[] = []
  const snapshot = await fetchTeamSnapshot(config, (async (input, options) => {
    const url = new URL(String(input)); urls.push(url)
    assert.deepEqual(url.searchParams.getAll('fields[]'), ['Name'])
    assert.equal(new Headers(options?.headers).get('Authorization'), 'Bearer private-test-token')
    return urls.length === 1 ? response({ records: [record('recOne', '  Example Club  ')], offset: 'page-two' }) : response({ records: [record('recTwo', 'Other Club')] })
  }) as typeof fetch)
  assert.equal(urls[1].searchParams.get('offset'), 'page-two')
  assert.deepEqual(snapshot, { sourceRecords: 2, skippedBlankNames: 0, teams: [{ airtable_rec_id: 'recOne', name: 'Example Club' }, { airtable_rec_id: 'recTwo', name: 'Other Club' }] })
})

test('blank names are counted and cannot erase a valid team name', async () => {
  const snapshot = await fetchTeamSnapshot(config, (async () => response({ records: [record('recEmpty'), record('recSpaces', '  '), record('recNamed', 'Club')] })) as typeof fetch)
  assert.equal(snapshot.sourceRecords, 3)
  assert.equal(snapshot.skippedBlankNames, 2)
  assert.equal(snapshot.teams.length, 1)
})

test('a failed later page rejects the whole snapshot without returning partial data or provider secrets', async () => {
  let page = 0
  await assert.rejects(fetchTeamSnapshot(config, (async () => ++page === 1 ? response({ records: [record('recOne', 'Club')], offset: 'next' }) : response({ error: 'private provider details' }, 429)) as typeof fetch), /^Error: airtable_http_429$/)
})

test('malformed responses, repeated records and pagination loops fail closed', async () => {
  for (const body of [{ records: null }, { records: [record('bad-id', 'Club')] }, { records: [{ id: 'recOne', fields: { Name: 42 } }] }, { records: [record('recOne', 'Club'), record('recOne', 'Duplicate')] }])
    await assert.rejects(fetchTeamSnapshot(config, (async () => response(body)) as typeof fetch))
  let n = 0
  await assert.rejects(fetchTeamSnapshot(config, (async () => response({ records: [record(`rec${++n}`, 'Club')], offset: 'repeat' })) as typeof fetch), /invalid_airtable_pagination/)
})

test('dry-run counts creates and renames by Airtable ID, preserving Supabase-only teams', () => {
  assert.deepEqual(planTeamSync({ sourceRecords: 4, skippedBlankNames: 1, teams: [{ airtable_rec_id: 'recNew', name: 'New' }, { airtable_rec_id: 'recRename', name: 'New Name' }, { airtable_rec_id: 'recSame', name: 'Same' }] }, [{ airtable_rec_id: 'recRename', name: 'Old Name' }, { airtable_rec_id: 'recSame', name: 'Same' }, { airtable_rec_id: 'recOnlyInSupabase', name: 'Keep me' }]), { sourceRecords: 4, created: 1, updated: 1, unchanged: 1, skippedBlankNames: 1 })
})

test('the scheduled worker credential must match, including when configuration is missing', async () => {
  assert.equal(await sameSyncSecret('correct', 'correct'), true)
  assert.equal(await sameSyncSecret('wrong', 'correct'), false)
  assert.equal(await sameSyncSecret(null, 'correct'), false)
  assert.equal(await sameSyncSecret('supplied', undefined), false)
  assert.equal(await sameSyncSecret('', ''), false)
})
