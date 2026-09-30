// Captures the login flow and dashboard at desktop widths.
// Usage: node --env-file=.env.local scripts/screenshots.mjs [outDir]   (dev server on :5173)
//
// To get past sign-in it needs SUPABASE_SERVICE_ROLE_KEY and SCREENSHOT_EMAIL
// (an invited user with a club) in .env.local. The service-role key mints a
// real sign-in code via the admin API without sending an email. Without them,
// only the login screens are captured.
// Set CHROME_EXE to use an already-downloaded Chromium.
import { createClient } from '@supabase/supabase-js'
import { chromium } from 'playwright'

const { VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SCREENSHOT_EMAIL } = process.env
const canSignIn = Boolean(VITE_SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY && SCREENSHOT_EMAIL)
const admin = canSignIn
  ? createClient(VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  : null

async function mintCode() {
  const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email: SCREENSHOT_EMAIL })
  if (error) throw error
  return data.properties.email_otp
}

const out = process.argv[2] ?? 'screenshots'
const base = 'http://localhost:5173'
const browser = await chromium.launch({ executablePath: process.env.CHROME_EXE })

for (const width of [1280, 1920]) {
  const page = await browser.newPage({ viewport: { width, height: 1000 } })
  const errors = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(e.message))
  const shot = (name) => page.screenshot({ path: `${out}/w${width}-${name}.png` })
  page.on('response', async (r) => {
    if (r.url().includes('/functions/v1/team-summary') && r.request().method() !== 'OPTIONS') {
      console.log(width, 'team-summary', r.status(), await r.text().catch(() => ''))
    }
  })
  // Stub the "send code" call so runs don't email anyone or hit the resend
  // rate limit. Code verification still goes to Supabase for real.
  await page.route('**/auth/v1/otp**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
  )

  // Unauthenticated visit to / must redirect to /login.
  await page.goto(base, { waitUntil: 'networkidle' })
  if (!page.url().endsWith('/login')) errors.push(`expected /login, got ${page.url()}`)
  await shot('login-email')

  await page.getByRole('button', { name: 'Send code' }).click()
  await shot('login-email-error')

  await page.getByLabel('Work email').fill(SCREENSHOT_EMAIL ?? 'someone@example.com')
  await page.getByRole('button', { name: 'Send code' }).click()
  await page.getByText('Check your email').waitFor()
  await shot('login-code')

  await page.keyboard.type('111111')
  await page.getByText("That code isn't right").waitFor()
  await shot('login-code-error')

  if (!canSignIn) {
    console.log('No SUPABASE_SERVICE_ROLE_KEY / SCREENSHOT_EMAIL: skipping dashboard shots')
    if (errors.length) console.log(width, errors)
    await page.close()
    continue
  }
  await page.keyboard.type(await mintCode())
  await page.waitForURL(base + '/')
  await shot('dashboard-loading')
  await page.locator('aside h2').waitFor() // team loaded from Airtable
  // Wait for the club logo (or its fallback crest) to finish loading.
  await page.waitForFunction(() => {
    const img = document.querySelector('aside img')
    return !img || (img.complete && img.naturalWidth > 0)
  })
  await page.waitForFunction(() => !document.body.innerText.includes('Loading players…'), null, { timeout: 30_000 })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(600)
  await shot('dashboard-fold')

  // Position filter on the base compensation chart.
  await page.getByRole('combobox', { name: 'Filter by position' }).first().click()
  await page.getByRole('option', { name: /Centre-Back/ }).click()
  await page.getByRole('option', { name: /Right-Back/ }).click()
  await shot('positions-open')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(700)
  await shot('positions-filtered')

  await page.getByText(/^Showing /).waitFor({ timeout: 30_000 }) // players loaded
  await page.locator('table').scrollIntoViewIfNeeded()
  await page.evaluate(() => {
    const box = document.querySelector('table').parentElement
    box.scrollTop = 420
    window.scrollTo(0, box.closest('.rounded-2xl').getBoundingClientRect().top + window.scrollY - 90)
  })
  await page.waitForTimeout(300)
  await shot('dashboard-table')

  // Pagination, then a lowercase search.
  await page.getByRole('button', { name: 'Next page' }).click()
  await page.getByRole('navigation', { name: 'Pagination' }).scrollIntoViewIfNeeded()
  await page.waitForTimeout(400) // let the button colour transition settle
  console.log(width, 'current page button:', await page.locator('[aria-current="page"]').textContent())
  await shot('table-page-2')
  await page.getByLabel('Search players by name').fill('fost')
  await page.waitForTimeout(300)
  await page.locator('table').scrollIntoViewIfNeeded()
  await shot('table-search')

  if (errors.length) console.log(width, errors)
  await page.close()
}
await browser.close()
