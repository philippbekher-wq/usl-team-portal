import assert from 'node:assert/strict'
import { test } from 'node:test'

import { sendEmail } from '../../supabase/functions/_shared/approvals/email.ts'

const message = { subject: 'Test receipt', html: '<p>Test</p>', text: 'Test' }

test('approvals email delivery restrictions', async (t) => {
  const originalDeno = Object.getOwnPropertyDescriptor(globalThis, 'Deno')
  const settings: Record<string, string> = {}
  Object.defineProperty(globalThis, 'Deno', {
    configurable: true,
    value: { env: { get: (name: string) => settings[name] } },
  })
  t.after(() => {
    if (originalDeno) Object.defineProperty(globalThis, 'Deno', originalDeno)
    else Reflect.deleteProperty(globalThis, 'Deno')
  })

  const requests: Record<string, unknown>[] = []
  t.mock.method(globalThis, 'fetch', async (_url: unknown, init: RequestInit) => {
    requests.push(JSON.parse(String(init.body)))
    return new Response(JSON.stringify({ id: 'test-email' }), { status: 200 })
  })

  await t.test('bulk test mode never calls the email provider', async () => {
    settings.APPROVALS_EMAIL_DISABLED = 'true'
    assert.equal(await sendEmail('someone@example.com', message), false)
    assert.equal(requests.length, 0)
    delete settings.APPROVALS_EMAIL_DISABLED
  })

  await t.test('missing credentials never call the email provider', async () => {
    assert.equal(await sendEmail('someone@example.com', message), false)
    assert.equal(requests.length, 0)
    settings.RESEND_API_KEY = 'test-key'
    settings.APPROVALS_EMAIL_FROM = 'support@mail.uslplayers.org'
  })

  await t.test('test redirect excludes both the original recipient and staff copy', async () => {
    settings.APPROVALS_NOTIFICATION_EMAIL = 'staff@example.com'
    settings.APPROVALS_EMAIL_REDIRECT_TO = 'developer@example.com'
    assert.equal(await sendEmail('club@example.com', message), true)
    assert.deepEqual(requests.pop(), {
      from: 'support@mail.uslplayers.org',
      ...message,
      to: ['developer@example.com'],
    })
    delete settings.APPROVALS_EMAIL_REDIRECT_TO
  })

  await t.test('normal delivery includes the configured staff copy', async () => {
    assert.equal(await sendEmail('club@example.com', message), true)
    assert.deepEqual(requests.pop(), {
      from: 'support@mail.uslplayers.org',
      ...message,
      to: ['club@example.com'],
      bcc: ['staff@example.com'],
    })
  })

  await t.test('staff is not copied twice when it is also the submitter', async () => {
    assert.equal(await sendEmail('STAFF@example.com', message), true)
    assert.equal(requests.pop()?.bcc, undefined)
  })
})
