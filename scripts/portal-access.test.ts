import assert from 'node:assert/strict'
import { test } from 'node:test'
import { availablePortalHome } from '../src/lib/portal-access-rules.ts'
import { getPortalAccess } from '../supabase/functions/_shared/portal-access.ts'

for (const [compensation_overview, image_rights_approvals, expected] of [
  [false, false, null], [true, false, '/'], [false, true, '/approvals'], [true, true, '/'],
] as const) {
  test(`portal landing page follows compensation=${compensation_overview}, approvals=${image_rights_approvals}`, () => {
    assert.equal(availablePortalHome({ compensation_overview, image_rights_approvals }, true), expected)
  })
}
test('an approvals-only account cannot land on a globally disabled feature', () => {
  assert.equal(availablePortalHome({ compensation_overview: false, image_rights_approvals: true }, false), null)
})

function accessDatabase(data: unknown, error: unknown = null) {
  return {
    from(table: string) {
      assert.equal(table, 'team_portal_access')
      return { select: () => ({ eq: (column: string, id: string) => {
        assert.equal(column, 'user_id')
        assert.equal(id, 'verified-auth-user')
        return { maybeSingle: async () => ({ data, error }) }
      } }) }
    },
  } as unknown as Parameters<typeof getPortalAccess>[0]
}
test('missing accounts fail closed, even when a JWT might contain old access metadata', async () => {
  assert.deepEqual(await getPortalAccess(accessDatabase(null), 'verified-auth-user'), {
    compensation_overview: false, image_rights_approvals: false,
  })
})
test('server access reads the verified account and requires actual boolean flags', async () => {
  assert.deepEqual(await getPortalAccess(accessDatabase({ compensation_overview: 'true', image_rights_approvals: true }), 'verified-auth-user'), {
    compensation_overview: false, image_rights_approvals: true,
  })
})
test('an access lookup failure cannot silently grant access', async () => {
  await assert.rejects(getPortalAccess(accessDatabase(null, new Error('database unavailable')), 'verified-auth-user'), /database unavailable/)
})
