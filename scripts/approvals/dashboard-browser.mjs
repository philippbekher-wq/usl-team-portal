// Synthetic data only. Every Supabase request is intercepted; no emails,
// submissions, account changes or uploads can be sent by these checks.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { EMPTY_SUBMISSION } from '../../supabase/functions/_shared/approvals/rules.ts'
const base = process.env.PORTAL_TEST_BASE_URL || 'http://127.0.0.1:5188'
const api = new URL(process.env.VITE_SUPABASE_URL)
const out = process.env.PORTAL_TEST_SCREENSHOTS || 'screenshots/team-submissions'
await mkdir(out, { recursive: true })
const userId = '11111111-1111-4111-8111-111111111111', orgId = '22222222-2222-4222-8222-222222222222', teamId = '33333333-3333-4333-8333-333333333333'
const uuid = n => `44444444-4444-4444-8444-${String(n).padStart(12, '0')}`
const user = { id: userId, email: 'club.member@example.test', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() }
const session = { user, access_token: 'synthetic-team-session', refresh_token: 'synthetic-refresh', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600 }
const statuses = ['received', 'approved', 'deemed_approved', 'changes_requested', 'rejected']
const initial = statuses.map((status, index) => ({ id: uuid(index + 1), kind: 'submission', code: `CLUB-2026-00${index + 1}`, status, seasonYear: 2026, receivedAt: '2026-11-28T12:00:00Z', replyBy: '2026-12-03T12:00:00Z', mediaType: index === 4 ? 'video' : 'graphic', materialType: 'Sponsor promotion', track: 'pre_approval', version: index === 3 ? 2 : 1, isTemplate: false, templateCode: null, priorSubmission: index === 3 ? { id: uuid(1), code: 'CLUB-2026-001' } : null }))
initial.push({ ...initial[1], id: uuid(6), code: 'CLUB-2025-006', seasonYear: 2025, isTemplate: true, templateCode: 'CLUB-T-2025-001' })
initial.push({ ...initial[0], id: uuid(7), kind: 'year_end', code: 'Year-end 2026', mediaType: null, materialType: 'Year-end batch', status: 'reviewed', replyBy: null, track: null })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 1000 } })
    await context.addInitScript(({ key, session }) => localStorage.setItem(key, JSON.stringify(session)), { key: `sb-${api.hostname.split('.')[0]}-auth-token`, session })
    const page = await context.newPage(), errors = [], writes = []
    const flags = { team_id: teamId, compensation_overview: false, image_rights_approvals: true, admin: false }
    let records = structuredClone(initial), fail = false
    page.on('pageerror', error => errors.push(error.message))
    await page.route(`${api.origin}/**`, async route => {
      const request = route.request(), path = new URL(request.url()).pathname
      const send = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) })
      if (path.includes('/auth/v1/')) return send(user)
      if (path.endsWith('/team_portal_users')) return send([flags])
      if (path.endsWith('/team-summary')) return send({ name: 'Example Club', league: 'USL Super League', logoUrl: null, averageSalary: null, averageBaseCompensation: null })
      if (path.endsWith('/approvals_organizations')) return send([{ id: orgId, name: 'Example Club', org_code: 'CLUB', track: 'streamlined', league: { name: 'USL Super League' } }])
      if (path.endsWith('/approvals/dashboard')) { assert.equal(request.method(), 'GET'); if (!flags.image_rights_approvals) return send({ error: 'access_denied' }, 403); return fail ? send({ error: 'server_error' }, 500) : send({ submissions: records }) }
      if (path.includes('/approvals/revisions/')) {
        const item = records.find(item => item.id === path.split('/').at(-1))
        return item ? send({ revision: { id: item.id, code: item.code, status: item.status, version: item.version, feedback: 'Please replace the sponsor logo and resubmit.', input: { ...EMPTY_SUBMISSION, revisionOf: item.code }, warnings: [], previousFiles: [] } }) : send({ error: 'not_found' }, 404)
      }
      if (/\/approvals\/(submissions|batches)\//.test(path)) {
        assert.equal(request.method(), 'GET')
        const item = records.find(item => item.id === path.split('/').at(-1))
        if (!item) return send({ error: 'not_found' }, 404)
        return send({ submission: { ...item, submittedByEmail: 'another.team.member@example.test', decidedAt: '2026-11-28T15:00:00Z', feedback: item.status === 'changes_requested' ? 'Please replace the sponsor logo and resubmit.' : null, players: ['Example Player'], sponsors: ['Example Sponsor'], affiliates: [], folderUrl: item.kind === 'year_end' ? 'https://example.test/year-end' : null, files: [{ id: uuid(50), name: item.kind === 'year_end' ? 'Year-end index.csv' : 'Sponsor graphic.png', externalUrl: item.kind === 'year_end' ? 'https://example.test/index.csv' : 'https://example.test/artwork.png', storagePath: null, mimeType: item.kind === 'year_end' ? 'text/csv' : 'image/png', sizeBytes: 2048 }], usage: item.kind === 'year_end' ? null : { alreadyUsed: false, platforms: ['club'], channels: ['social_media'], other: null, firstUseDate: '2026-12-05', runThroughDate: null, videoLengthSeconds: null, playerTimestamps: null }, product: null } })
      }
      if (path.endsWith('/approvals/sync-players')) return send({ synced: false })
      if (/\/approvals_(players|sponsors|affiliates|submissions)$/.test(path)) return send([])
      if (path.endsWith('/approvals_material_types')) return send([{ code: 'other', label: 'Other' }])
      if (request.method() !== 'GET') writes.push(path)
      throw new Error(`Unexpected request ${path}`)
    })
    await page.goto(`${base}/approvals`)
    await page.getByRole('heading', { name: 'Team submissions', exact: true }).waitFor()
    await page.getByRole('link', { name: 'View CLUB-2026-001', exact: true }).waitFor()
    assert.equal(await page.getByRole('link', { name: /^View (CLUB|Year-end)/ }).count(), 7)
    await page.evaluate(() => { window.__frame = { aside: document.querySelector('aside'), header: document.querySelector('header') }; window.scrollTo(0, 0) })
    await page.screenshot({ path: `${out}/dashboard-${width}.png`, fullPage: true })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= width)
    await page.getByLabel('Status', { exact: true }).selectOption('changes_requested')
    assert.equal(await page.getByRole('link', { name: /^View (CLUB|Year-end)/ }).count(), 1)
    await page.getByRole('link', { name: 'View CLUB-2026-004', exact: true }).click()
    await page.getByRole('heading', { name: 'Feedback', exact: true }).waitFor()
    await page.getByText('Please replace the sponsor logo and resubmit.', { exact: true }).waitFor()
    await page.getByText('another.team.member@example.test', { exact: true }).waitFor()
    assert.ok(await page.evaluate(() => window.__frame.aside === document.querySelector('aside') && window.__frame.header === document.querySelector('header')))
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: `${out}/detail-${width}.png`, fullPage: true })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= width)
    await page.getByRole('link', { name: 'Submit a revision', exact: true }).click()
    await page.getByRole('button', { name: 'Continue with resubmission', exact: true }).click()
    await page.getByRole('heading', { name: 'Resubmission of CLUB-2026-004', exact: true }).waitFor()
    assert.equal(await page.locator('#revisionOf').count(), 0)
    await page.goto(`${base}/approvals?revision=CLUB-2026-004`)
    await page.waitForURL('**/approvals/new?revision=CLUB-2026-004')
    await page.goto(`${base}/approvals`)
    await page.getByRole('link', { name: 'View CLUB-2025-006', exact: true }).click()
    await page.getByText("This template's calendar-year approval expired on December 31, 2025.", { exact: true }).waitFor()
    await page.goto(`${base}/approvals`)
    await page.getByLabel('Year', { exact: true }).selectOption('2025')
    assert.equal(await page.getByRole('link', { name: /^View (CLUB|Year-end)/ }).count(), 1)
    await page.getByLabel('Find a submission', { exact: true }).fill('missing')
    await page.getByText('No matching submissions', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'Clear filters', exact: true }).click()
    records[0].status = 'deemed_approved'
    await page.getByRole('button', { name: 'Refresh submissions', exact: true }).click()
    await page.getByRole('link', { name: 'View CLUB-2026-001', exact: true }).getByText('Deemed approved', { exact: true }).waitFor()
    await page.getByRole('link', { name: 'View Year-end 2026', exact: true }).click()
    await page.getByRole('heading', { name: 'Year-end batch', exact: true }).waitFor()
    await page.getByRole('link', { name: 'Open submitted folder', exact: true }).waitFor()
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: `${out}/batch-${width}.png`, fullPage: true })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= width)
    await page.goto(`${base}/approvals/submissions/${uuid(999)}`)
    await page.getByRole('heading', { name: 'Submission not found', exact: true }).waitFor()
    records = []
    await page.goto(`${base}/approvals`)
    await page.getByRole('heading', { name: 'No submissions yet', exact: true }).waitFor()
    await page.screenshot({ path: `${out}/empty-${width}.png`, fullPage: true })
    fail = true
    await page.getByRole('button', { name: 'Refresh submissions', exact: true }).click()
    await page.getByRole('heading', { name: "Couldn't load submissions", exact: true }).waitFor()
    fail = false
    await page.getByRole('button', { name: 'Try again', exact: true }).click()
    await page.getByRole('heading', { name: 'No submissions yet', exact: true }).waitFor()
    flags.image_rights_approvals = false
    await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
    await page.getByRole('heading', { name: "Portal access isn't enabled", exact: true }).waitFor()
    assert.deepEqual(writes, [])
    assert.deepEqual(errors, [])
    await context.close()
  }
  console.log('Dashboard browser checks passed at 1440px/390px: all statuses, filters, detail/feedback, revisions, expiry, batches, refresh, empty/error/not-found states, preserved frame and revoked access. Synthetic data only.')
} finally { await browser.close() }
