import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  batchEmail,
  sendEmail,
  staffBatchEmail,
  staffSubmissionEmail,
  submissionEmail,
  type SubmissionSummary,
} from '../../supabase/functions/_shared/approvals/email.ts'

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

  await t.test('test redirect replaces team and staff recipients', async () => {
    settings.APPROVALS_NOTIFICATION_EMAIL = 'staff@example.com'
    settings.APPROVALS_EMAIL_REDIRECT_TO = 'developer@example.com'
    assert.equal(await sendEmail('club@example.com', message), true)
    assert.deepEqual(requests.pop(), {
      from: 'support@mail.uslplayers.org',
      ...message,
      to: ['developer@example.com'],
    })
    assert.equal(await sendEmail(['staff-one@example.com', 'staff-two@example.com'], message), true)
    assert.deepEqual(requests.pop()?.to, ['developer@example.com'])
    delete settings.APPROVALS_EMAIL_REDIRECT_TO
  })

  await t.test('team receipt has no BCC even when the old staff setting exists', async () => {
    assert.equal(await sendEmail('club@example.com', message), true)
    assert.deepEqual(requests.pop(), {
      from: 'support@mail.uslplayers.org',
      ...message,
      to: ['club@example.com'],
    })
  })

  await t.test('staff notification goes only to its own deduplicated recipients', async () => {
    assert.equal(await sendEmail([' STAFF@example.com ', 'staff@example.com', 'reviewer@example.com'], message), true)
    assert.deepEqual(requests.pop(), {
      from: 'support@mail.uslplayers.org', ...message, to: ['staff@example.com', 'reviewer@example.com'],
    })
  })

  await t.test('empty staff list never calls the email provider', async () => {
    assert.equal(await sendEmail([], message), false)
    assert.equal(requests.length, 0)
  })

  await t.test('provider retries use the same idempotency key and message', async () => {
    const attempts: { body: string; key: string | null }[] = []
    const mock = t.mock.method(globalThis, 'fetch', async (_url: unknown, init: RequestInit) => {
      attempts.push({ body: String(init.body), key: new Headers(init.headers).get('Idempotency-Key') })
      return new Response('{}', { status: attempts.length === 1 ? 429 : 200 })
    })
    assert.equal(await sendEmail('staff@example.com', message, 'staff-submission-123'), true)
    assert.equal(attempts.length, 2)
    assert.deepEqual(attempts[0], attempts[1])
    assert.equal(attempts[0].key, 'staff-submission-123')
    mock.mock.restore()
  })
})

const summary: SubmissionSummary = {
  id: '60203c26-8963-4fa7-ace7-bfc4c5a8d825',
  submissionCode: 'DCP-2026-001', seasonYear: 2026,
  receivedAt: '2026-11-19T12:00:00Z', replyBy: '2026-11-24T12:00:00Z',
  track: 'pre_approval', version: 1, flags: [], mediaType: 'graphic',
  submittedByEmail: 'team@example.com', confirmationEmailSentAt: null,
  orgCode: 'DCP', orgName: 'DC Power', materialTypeLabel: 'Flyer',
  sponsors: ['Sponsor'], players: ['Player'], files: [],
}
const reviewUrl = 'https://uslpa-review-portal-yegb4.ondigitalocean.app'

test('team receipt omits portal links and USLPA notification keeps its direct review link', () => {
  const receipt = submissionEmail(summary)
  const notice = staffSubmissionEmail(summary, `${reviewUrl}/`)
  const link = `${reviewUrl}/submissions/${summary.id}`
  assert.ok(!receipt.html.includes('<a '))
  assert.ok(!receipt.html.includes('https://team.uslplayers.org'))
  assert.ok(!receipt.text.includes('https://team.uslplayers.org'))
  assert.ok(!receipt.text.includes('Team Portal:'))
  assert.ok(receipt.html.includes(summary.submissionCode))
  assert.ok(receipt.text.includes('USLPA reply by:'))
  assert.ok(!receipt.html.includes(reviewUrl))
  assert.equal(notice.subject, 'New submission: DCP-2026-001')
  assert.ok(notice.html.includes(`href="${link}"`))
  assert.ok(notice.text.includes(`Review submission: ${link}`))
  assert.ok(notice.text.includes('Submitted by: team@example.com'))
  assert.ok(notice.text.includes('Reply by:'))
  assert.ok(!notice.html.includes('https://team.uslplayers.org'))
  assert.ok(!notice.html.includes('The USLPA has your submission.'))
})

test('revisions and Streamlined submissions are identified correctly', () => {
  const notice = staffSubmissionEmail({ ...summary, version: 2, track: 'streamlined', replyBy: null }, reviewUrl)
  assert.equal(notice.subject, 'Revised submission: DCP-2026-001')
  assert.ok(notice.text.includes('Version: 2'))
  assert.ok(notice.text.includes('No per-item deadline'))
})

test('staff notification escapes team-entered text', () => {
  const notice = staffSubmissionEmail({ ...summary, orgName: '<script>alert(1)</script>', sponsors: ['A & B'] }, reviewUrl)
  assert.ok(!notice.html.includes('<script>'))
  assert.ok(notice.html.includes('&lt;script&gt;'))
  assert.ok(notice.html.includes('A &amp; B'))
})

test('year-end staff notification links to the review batch queue', () => {
  const batch = {
    id: summary.id, seasonYear: 2026, submittedAt: summary.receivedAt,
    folderUrl: 'https://example.com/folder', indexFilePath: 'DCP/index.csv', indexFileName: 'index.csv',
    submittedByEmail: summary.submittedByEmail, confirmationEmailSentAt: null,
    orgCode: summary.orgCode, orgName: summary.orgName,
  }
  const receipt = batchEmail(batch)
  const notice = staffBatchEmail(batch, `${reviewUrl}/`)
  assert.ok(!receipt.html.includes('<a '))
  assert.ok(!receipt.html.includes('https://team.uslplayers.org'))
  assert.ok(!receipt.text.includes('https://team.uslplayers.org'))
  assert.ok(notice.html.includes(`href="${reviewUrl}/batches"`))
  assert.ok(notice.text.includes(batch.indexFileName))
  assert.ok(notice.text.includes(batch.folderUrl))
})
