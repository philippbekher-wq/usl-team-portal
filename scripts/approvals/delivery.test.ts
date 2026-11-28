import assert from 'node:assert/strict'
import { test } from 'node:test'

import { notifyStaff, sendOnce, staffRecipients } from '../../supabase/functions/_shared/approvals/delivery.ts'

const message = { subject: 'New submission', html: '<p>Review</p>', text: 'Review' }
const id = '60203c26-8963-4fa7-ace7-bfc4c5a8d825'

// Stateful storage fake: filters are evaluated before an atomic update, as in PostgREST.
function database() {
  const rows: Record<string, string | null> = {
    confirmation_email_sent_at: null, staff_notification_sent_at: null, staff_notification_skipped_at: null,
  }
  const members = [
    { user_id: 'admin', is_active: true, staff_notifications_muted: false, email: 'ADMIN@example.com' },
    { user_id: 'reviewer', is_active: true, staff_notifications_muted: false, email: 'reviewer@example.com' },
    { user_id: 'removed', is_active: false, staff_notifications_muted: false, email: 'removed@example.com' },
    { user_id: 'muted', is_active: true, staff_notifications_muted: true, email: 'muted@example.com' },
  ]
  const requested: string[] = []
  const client = {
    from(table: string) {
      if (table === 'approvals_review_staff') return {
        select() {
          let matches = members
          const query = {
            eq(column: 'is_active' | 'staff_notifications_muted', value: boolean) {
              matches = matches.filter((m) => m[column] === value)
              return query
            },
            then(resolve: (result: unknown) => unknown) {
              return Promise.resolve({ data: matches, error: null }).then(resolve)
            },
          }
          return query
        },
      }
      assert.ok(['approvals_submissions', 'approvals_year_end_batches'].includes(table))
      return {
        select(column: string) {
          assert.equal(column, 'staff_notification_sent_at')
          return { eq: (key: string, value: string) => {
            assert.equal(key, 'id')
            assert.equal(value, id)
            return { single: async () => ({ data: rows, error: null }) }
          } }
        },
        update(values: Record<string, string | null>) {
          const filters: [string, unknown][] = []
          const query = {
            eq(column: string, value: unknown) { filters.push([column, value]); return query },
            is(column: string, value: unknown) { filters.push([column, value]); return query },
            select() { return query },
            then(resolve: (result: unknown) => unknown) {
              const matches = filters.every(([column, value]) => column === 'id' ? value === id : rows[column] === value)
              if (matches) Object.assign(rows, values)
              return Promise.resolve({ data: matches ? [{ id }] : [], error: null }).then(resolve)
            },
          }
          return query
        },
      }
    },
    auth: { admin: {
      async getUserById(userId: string) {
        requested.push(userId)
        return { data: { user: { email: members.find((m) => m.user_id === userId)?.email } }, error: null }
      },
    } },
  }
  return { client, rows, members, requested }
}

test('notifications follow active review memberships and have independent delivery', async (t) => {
  const originalDeno = Object.getOwnPropertyDescriptor(globalThis, 'Deno')
  const settings: Record<string, string> = { RESEND_API_KEY: 'test-key', APPROVALS_EMAIL_FROM: 'support@mail.uslplayers.org' }
  Object.defineProperty(globalThis, 'Deno', { configurable: true, value: { env: { get: (key: string) => settings[key] } } })
  t.after(() => {
    if (originalDeno) Object.defineProperty(globalThis, 'Deno', originalDeno)
    else Reflect.deleteProperty(globalThis, 'Deno')
  })
  const deliveries: { to: string[]; key: string | null }[] = []
  let status = 200
  t.mock.method(console, 'error', () => {})
  t.mock.method(globalThis, 'fetch', async (_url: unknown, init: RequestInit) => {
    deliveries.push({ to: JSON.parse(String(init.body)).to, key: new Headers(init.headers).get('Idempotency-Key') })
    return new Response('{}', { status })
  })

  await t.test('only active unmuted review members receive notifications', async () => {
    const db = database()
    // Supabase uses a fluent generic client; the fake implements the calls exercised here.
    assert.deepEqual(await staffRecipients(db.client as never), ['admin@example.com', 'reviewer@example.com'])
    assert.deepEqual(db.requested, ['admin', 'reviewer'])
  })

  await t.test('team receipt and staff notice each send once across retries', async () => {
    const db = database()
    for (let attempt = 0; attempt < 2; attempt++) {
      assert.equal(await sendOnce(db.client as never, 'approvals_submissions', id, 'team@example.com', message), true)
      assert.equal(await notifyStaff(db.client as never, 'approvals_submissions', id, message), true)
    }
    assert.deepEqual(deliveries.map((d) => d.to), [['team@example.com'], ['admin@example.com', 'reviewer@example.com']])
    assert.notEqual(deliveries[0].key, deliveries[1].key)
    assert.ok(db.rows.confirmation_email_sent_at)
    assert.ok(db.rows.staff_notification_sent_at)
    deliveries.length = 0
  })

  await t.test('failed staff delivery can retry without resending the team receipt', async () => {
    const db = database()
    assert.equal(await sendOnce(db.client as never, 'approvals_submissions', id, 'team@example.com', message), true)
    status = 403
    assert.equal(await notifyStaff(db.client as never, 'approvals_submissions', id, message), false)
    assert.equal(db.rows.staff_notification_sent_at, null)
    assert.ok(db.rows.confirmation_email_sent_at)
    status = 200
    assert.equal(await sendOnce(db.client as never, 'approvals_submissions', id, 'team@example.com', message), true)
    assert.equal(await notifyStaff(db.client as never, 'approvals_submissions', id, message), true)
    assert.deepEqual(deliveries.map((d) => d.to), [
      ['team@example.com'], ['admin@example.com', 'reviewer@example.com'], ['admin@example.com', 'reviewer@example.com'],
    ])
    assert.equal(deliveries[1].key, deliveries[2].key)
    deliveries.length = 0
  })

  await t.test('newly active staff receive the next submission, removed staff do not', async () => {
    const db = database()
    db.members[0].is_active = false
    db.members[2].is_active = true
    assert.equal(await notifyStaff(db.client as never, 'approvals_submissions', id, message), true)
    assert.deepEqual(deliveries.pop()?.to, ['reviewer@example.com', 'removed@example.com'])
  })

  for (const table of ['approvals_submissions', 'approvals_year_end_batches'] as const) {
    await t.test(`all staff muted skips the ${table} staff copy permanently and preserves the primary receipt`, async () => {
      const db = database()
      db.members.forEach(member => { member.staff_notifications_muted = true })
      assert.equal(await sendOnce(db.client as never, table, id, 'muted@example.com', message), true)
      assert.equal(await notifyStaff(db.client as never, table, id, message), false)
      assert.equal(db.rows.staff_notification_sent_at, null)
      assert.ok(db.rows.staff_notification_skipped_at)
      db.members[1].staff_notifications_muted = false
      assert.equal(await notifyStaff(db.client as never, table, id, message), false)
      assert.deepEqual(deliveries.splice(0).map(d => d.to), [['muted@example.com']])
    })
  }

  await t.test('a delivered notice keeps its sent status if everyone mutes before replay', async () => {
    const db = database()
    assert.equal(await notifyStaff(db.client as never, 'approvals_submissions', id, message), true)
    db.members.forEach(member => { member.staff_notifications_muted = true })
    assert.equal(await notifyStaff(db.client as never, 'approvals_submissions', id, message), true)
    assert.equal(db.rows.staff_notification_skipped_at, null)
    assert.equal(deliveries.splice(0).length, 1)
  })

  await t.test('an unavailable preference lookup can retry without marking the notice skipped', async () => {
    const db = database()
    const original = db.client.from
    db.client.from = (() => { throw new Error('staff lookup unavailable') }) as typeof original
    assert.equal(await notifyStaff(db.client as never, 'approvals_submissions', id, message), false)
    assert.equal(db.rows.staff_notification_skipped_at, null)
    db.client.from = original
    assert.equal(await notifyStaff(db.client as never, 'approvals_submissions', id, message), true)
    assert.deepEqual(deliveries.splice(0).map(d => d.to), [['admin@example.com', 'reviewer@example.com']])
  })

  await t.test('no staff or failed staff lookup never falls back to the developer inbox', async () => {
    const db = database()
    db.members.forEach((m) => { m.is_active = false })
    settings.APPROVALS_NOTIFICATION_EMAIL = 'developer@example.com'
    assert.equal(await notifyStaff(db.client as never, 'approvals_submissions', id, message), false)
    assert.equal(db.rows.staff_notification_sent_at, null)
    db.client.from = (() => { throw new Error('staff lookup unavailable') }) as typeof db.client.from
    assert.equal(await notifyStaff(db.client as never, 'approvals_submissions', id, message), false)
    assert.equal(deliveries.length, 0)
  })
})
