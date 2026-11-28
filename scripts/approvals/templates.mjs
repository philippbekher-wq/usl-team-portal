import { beginNewSubmission } from './browser-start.mjs'
// Checks template/video and product-mockup routing fields without submissions or mail.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { chromium } from 'playwright'

const base = process.env.APPROVALS_TEST_BASE_URL ?? 'http://127.0.0.1:5173'
const email = process.env.SCREENSHOT_EMAIL
assert.ok(email && process.env.VITE_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY)
const admin = createClient(process.env.VITE_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const { data: users, error: usersError } = await admin.auth.admin.listUsers({ perPage: 1000 })
if (usersError) throw usersError
assert.ok(users.users.some(user => user.email === email), 'Use an existing test login')
const out = process.argv[2] ?? 'screenshots/approvals-templates'
mkdirSync(out, { recursive: true })
const systemChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const browser = await chromium.launch({ executablePath: process.env.CHROME_EXE ?? (existsSync(systemChrome) ? systemChrome : undefined) })
let page
try {
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  const errors = [], writes = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/auth/v1/otp**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }))
  await page.route('**/functions/v1/approvals/**', route => {
    const action = new URL(route.request().url()).pathname.split('/').pop()
    if (action === 'sync-players') return route.fulfill({ status: 200, contentType: 'application/json', body: '{"synced":false}' })
    writes.push(action)
    return route.abort()
  })
  await page.goto(`${base}/approvals/new`, { waitUntil: 'networkidle' })
  await page.getByLabel('Work email').fill(email)
  await page.getByRole('button', { name: 'Send code', exact: true }).click()
  await page.getByText('Check your email', { exact: true }).waitFor()
  const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email })
  if (error) throw error
  await page.keyboard.type(data.properties.email_otp)
  await beginNewSubmission(page)
  const choose = name => page.locator('label').filter({ has: page.getByRole('radio', { name, exact: typeof name === 'string' }) }).click()
  const templateChoices = page.locator('input[name="isTemplate"]')
  const alreadyUsed = page.getByRole('radio', { name: 'Yes, already used', exact: true })
  const templateYes = page.getByRole('radio', { name: 'Yes, one sponsor only', exact: true })

  await choose(/^Graphic\b/)
  await templateChoices.first().waitFor({ state: 'attached' })
  assert.equal(await templateChoices.count(), 2)
  await choose('Yes, one sponsor only')
  await page.waitForFunction(() => document.querySelector('input[name="alreadyUsed"]').disabled)
  assert.equal(await alreadyUsed.isDisabled(), true)
  await choose(/^Video\b/)
  await page.waitForFunction(() => !document.querySelector('input[name="isTemplate"]'))
  assert.equal(await templateChoices.count(), 0)
  assert.equal(await alreadyUsed.isEnabled(), true)
  assert.equal(await page.getByText('A template is limited to exactly one sponsor.', { exact: true }).count(), 0)

  await choose(/^Graphic\b/)
  await templateChoices.first().waitFor({ state: 'attached' })
  assert.equal(await templateYes.isChecked(), false, 'Switching back must not restore the stale Yes')
  await choose(/^Video\b/)
  await choose('Neither')
  await choose('Yes, already used')
  await page.locator('#videoLength').fill('1:30')
  await page.locator('#playerTimestamps').fill('0:12, 0:45')
  for (const name of ['Video QA Sponsor A', 'Video QA Sponsor B']) {
    await page.locator('#sponsors').click()
    await page.getByPlaceholder("Search, or type a sponsor that isn't listed…").fill(name)
    await page.getByRole('option', { name: `Sponsor not listed: add “${name}”`, exact: true }).click()
    await page.keyboard.press('Escape')
    await page.locator('[cmdk-input]').waitFor({ state: 'detached' })
  }
  assert.equal(await page.getByRole('button', { name: 'Remove Video QA Sponsor A', exact: true }).count(), 1)
  assert.equal(await page.getByRole('button', { name: 'Remove Video QA Sponsor B', exact: true }).count(), 1)
  const layout = []
  for (const [width, height] of [[1440, 1000], [390, 844]]) {
    await page.setViewportSize({ width, height })
    await page.screenshot({ path: `${out}/${width}-video.png`, fullPage: true, animations: 'disabled' })
    // Record existing portal layout issues separately from template behavior.
    layout.push(await page.evaluate(() => ({ viewport: innerWidth, pageWidth: document.documentElement.scrollWidth })))
    assert.equal(await templateChoices.count(), 0)
    assert.equal(await alreadyUsed.isEnabled(), true)
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await choose(/^Product mockup\b/)
  await page.waitForFunction(() => document.querySelector('input[name="alreadyUsed"]').disabled)
  assert.equal(await alreadyUsed.isDisabled(), true)
  assert.equal(await alreadyUsed.isChecked(), false)
  assert.equal(await page.getByRole('radio', { name: 'No, seeking approval before use', exact: true }).isChecked(), true)
  assert.equal(await templateChoices.count(), 0)
  assert.equal(await page.getByText('Product mockups require approval before use. USLPA reply due within 5 days.', { exact: true }).isVisible(), true)
  for (const [width, height] of [[1440, 1000], [390, 844]]) {
    await page.setViewportSize({ width, height })
    await page.screenshot({ path: `${out}/${width}-product-mockup.png`, fullPage: true, animations: 'disabled' })
    assert.equal(await alreadyUsed.isDisabled(), true)
  }
  assert.deepEqual(errors, [])
  assert.deepEqual(writes, [])
  console.log(JSON.stringify({ templateHiddenForVideo: true, staleTemplateCleared: true, videoAlreadyUsedEnabled: true, multipleSponsorsAllowed: true, mockupAlreadyUsedDisabled: true, mockupPreapprovalSelected: true, layout, screenshots: out, submissionsCreated: 0, emailsSent: 0 }))
} catch (error) {
  if (page) await page.screenshot({ path: `${out}/failure.png`, fullPage: true }).catch(() => {})
  throw error
} finally {
  await browser.close()
}
