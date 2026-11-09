// Test data for the approvals feature: temporary users, organizations and fake
// players, and a teardown that removes all of it and resets the sequences, so real
// IDs still start at 001.
//
//   node --env-file=.env.local scripts/approvals/test-fixtures.mjs setup
//   node --env-file=.env.local scripts/approvals/test-fixtures.mjs teardown [--org=DCP]
//
// Test users use Resend's delivered+...@resend.dev addresses, so nobody real gets
// email. --org also removes a real club's organization that was added only for
// click-through testing, together with its submissions and files. Never use it on
// a club that's really using the feature.
import { fileURLToPath } from 'node:url'

import { createClient } from '@supabase/supabase-js'

const { VITE_SUPABASE_URL: URL_, VITE_SUPABASE_PUBLISHABLE_KEY: ANON, SUPABASE_SERVICE_ROLE_KEY: SERVICE } = process.env
if (!URL_ || !ANON || !SERVICE) throw new Error('Missing Supabase settings in .env.local')

export const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } })

/** linkedTeam: attached through teams.auth_user_id, the way real clubs are. */
export const TEST_USERS = {
  club: { email: 'delivered+approvals-ts1@resend.dev', orgCode: 'TS1', team: 'Testing team 3', linkedTeam: true },
  otherClub: { email: 'delivered+approvals-ts2@resend.dev', orgCode: 'TS2', team: 'Testing team 2' },
  streamlined: { email: 'delivered+approvals-ts3@resend.dev', orgCode: 'TS3', team: 'Testing Team', track: 'streamlined' },
  league: { email: 'delivered+approvals-usl@resend.dev', orgCode: 'USL' },
  noOrg: { email: 'delivered+approvals-none@resend.dev' },
}

const TEST_ORG_CODES = ['TS1', 'TS2', 'TS3']
const PLAYER_ID_PREFIX = 'recTEST'

async function must(promise) {
  const { data, error } = await promise
  if (error) throw error
  return data
}

async function findUser(email) {
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 })
  if (error) throw error
  return data.users.find((u) => u.email === email) ?? null
}

/** Every object under a prefix; Storage lists one level at a time. */
async function listAllObjects(prefix) {
  const found = []
  const entries = await must(admin.storage.from('approvals').list(prefix, { limit: 1000 }))
  for (const entry of entries) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.id) found.push(path)
    else found.push(...(await listAllObjects(path)))
  }
  return found
}

async function removeObjects(paths) {
  for (let i = 0; i < paths.length; i += 100) {
    await must(admin.storage.from('approvals').remove(paths.slice(i, i + 100)))
  }
}

export async function setup() {
  const teams = await must(admin.from('teams').select('name, airtable_rec_id, auth_user_id'))

  for (const user of Object.values(TEST_USERS)) {
    const authUser =
      (await findUser(user.email)) ??
      (await must(admin.auth.admin.createUser({ email: user.email, email_confirm: true }))).user

    if (!user.orgCode) continue

    let orgId
    if (user.orgCode === 'USL') {
      orgId = (await must(admin.from('approvals_organizations').select('id').eq('org_code', 'USL').single())).id
    } else {
      const matches = teams.filter((t) => t.name === user.team)
      if (matches.length !== 1) throw new Error(`Expected one team named "${user.team}", found ${matches.length}`)
      const [team] = matches

      if (user.linkedTeam) {
        if (team.auth_user_id && team.auth_user_id !== authUser.id) {
          throw new Error(`"${team.name}" is already linked to a login; leaving it alone. Pick another test team.`)
        }
        await must(admin.from('teams').update({ auth_user_id: authUser.id }).eq('airtable_rec_id', team.airtable_rec_id))
      }

      const org = await must(
        admin
          .from('approvals_organizations')
          .upsert(
            {
              org_type: 'club',
              name: `${user.team} (approvals test)`,
              org_code: user.orgCode,
              team_airtable_rec_id: team.airtable_rec_id,
              track: user.track ?? 'standard',
              streamlined_fee_paid: user.track === 'streamlined',
            },
            { onConflict: 'org_code' },
          )
          .select('id')
          .single(),
      )
      orgId = org.id

      const players = ['Alex', 'Blake', 'Casey'].map((first, i) => ({
        airtable_rec_id: `${PLAYER_ID_PREFIX}${user.orgCode}${String(i).padStart(6, '0')}`,
        full_name: `${first} Test ${user.orgCode}`,
        team_name: user.team,
        team_airtable_rec_ids: [team.airtable_rec_id],
        is_active: true,
      }))
      await must(admin.from('approvals_players').upsert(players, { onConflict: 'airtable_rec_id' }))
    }

    if (!user.linkedTeam) {
      await must(
        admin
          .from('approvals_organization_members')
          .upsert({ user_id: authUser.id, organization_id: orgId }, { onConflict: 'user_id' }),
      )
    }
  }

  // Keeps a background roster refresh from deactivating the fake players mid-test.
  await must(admin.from('approvals_sync_state').update({ synced_at: new Date().toISOString() }).eq('key', 'players'))
}

/**
 * Deletes everything these organizations created. Submissions go first, because
 * affiliates are shared across organizations and can't go while any submission
 * still links to them.
 */
async function removeOrgData(orgIds, { keepOrgs = false } = {}) {
  if (orgIds.length === 0) return
  await must(admin.from('approvals_submissions').update({ prior_submission_id: null }).in('organization_id', orgIds))
  await must(admin.from('approvals_submissions').delete().in('organization_id', orgIds))
  await must(admin.from('approvals_year_end_batches').delete().in('organization_id', orgIds))
  await must(admin.from('approvals_sponsors').delete().in('organization_id', orgIds))
  await must(admin.from('approvals_id_counters').delete().in('organization_id', orgIds))

  // An affiliate a real organization has since linked to stays; only the link to
  // the test organization goes, through the column's "on delete set null".
  const { error } = await admin.from('approvals_affiliates').delete().in('created_by_org_id', orgIds)
  if (error && error.code !== '23503') throw error

  if (!keepOrgs) await must(admin.from('approvals_organizations').delete().in('id', orgIds))
}

export async function teardown({ extraOrgCode } = {}) {
  const orgs = await must(admin.from('approvals_organizations').select('id, org_code'))
  const byCode = new Map(orgs.map((o) => [o.org_code, o.id]))

  const userIds = new Map()
  for (const [key, user] of Object.entries(TEST_USERS)) {
    const found = await findUser(user.email)
    if (found) userIds.set(key, found.id)
  }

  const codes = extraOrgCode ? [...TEST_ORG_CODES, extraOrgCode] : TEST_ORG_CODES
  for (const code of codes) await removeObjects(await listAllObjects(code))
  await removeOrgData(codes.filter((code) => byCode.has(code)).map((code) => byCode.get(code)))

  // The league org stays, but test runs must leave no trace in its sequence. Real
  // league submissions, if there are any, are left alone.
  const uslId = byCode.get('USL')
  const testUsers = [...userIds.values()]
  if (uslId && testUsers.length) {
    const subs = await must(
      admin.from('approvals_submissions').select('id').eq('organization_id', uslId).in('submitted_by', testUsers),
    )
    if (subs.length) {
      const ids = subs.map((s) => s.id)
      const files = await must(admin.from('approvals_submission_files').select('storage_path').in('submission_id', ids))
      await removeObjects(files.map((f) => f.storage_path).filter(Boolean))
      await must(admin.from('approvals_submissions').update({ prior_submission_id: null }).in('id', ids))
      await must(admin.from('approvals_submissions').delete().in('id', ids))
    }
    const remaining = await must(admin.from('approvals_submissions').select('id').eq('organization_id', uslId).limit(1))
    if (remaining.length === 0) {
      await removeOrgData([uslId], { keepOrgs: true })
      await removeObjects(await listAllObjects('USL'))
    }
  }

  await must(admin.from('approvals_players').delete().like('airtable_rec_id', `${PLAYER_ID_PREFIX}%`))

  for (const [key, id] of userIds) {
    if (TEST_USERS[key].linkedTeam) {
      // Only ever clears the link this script made.
      await must(admin.from('teams').update({ auth_user_id: null }).eq('auth_user_id', id).eq('name', TEST_USERS[key].team))
    }
    await must(admin.auth.admin.deleteUser(id))
  }
}

/** A real session for a test user, with no email sent. */
export async function signIn(key) {
  const { email } = TEST_USERS[key]
  const client = createClient(URL_, ANON, { auth: { persistSession: false } })
  const link = await must(admin.auth.admin.generateLink({ type: 'magiclink', email }))
  const { data, error } = await client.auth.verifyOtp({ email, token: link.properties.email_otp, type: 'email' })
  if (error) throw error
  return { client, session: data.session, user: data.user }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const command = process.argv[2]
  if (command === 'setup') {
    await setup()
    console.log('Test fixtures ready.')
  } else if (command === 'teardown') {
    await teardown({ extraOrgCode: process.argv.find((a) => a.startsWith('--org='))?.slice('--org='.length) })
    console.log('Test fixtures removed.')
  } else {
    console.log('Usage: test-fixtures.mjs setup | teardown [--org=CODE]')
    process.exit(1)
  }
}
