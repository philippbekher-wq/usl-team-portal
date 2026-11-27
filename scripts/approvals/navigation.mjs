// Browser regression checks for the persistent portal frame. No submissions or
// emails are sent. Requires the existing SCREENSHOT_EMAIL login and a local Vite
// server with approvals enabled. Use --observe to record the original behavior.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'

import { createClient } from '@supabase/supabase-js'
import { chromium } from 'playwright'

const base = process.env.APPROVALS_TEST_BASE_URL ?? 'http://localhost:5173'
const email = process.env.SCREENSHOT_EMAIL
const observe = process.argv.includes('--observe')
const out = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'screenshots/approvals-navigation'
assert.ok(email && process.env.VITE_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY, 'Missing screenshot login settings')
const admin = createClient(process.env.VITE_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const users = await admin.auth.admin.listUsers({ perPage: 1000 })
if (users.error) throw users.error
assert.ok(users.data.users.some(user => user.email === email), 'Use an existing login; never create test users here')
mkdirSync(out, { recursive: true })

const systemChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const browser = await chromium.launch({ executablePath: process.env.CHROME_EXE ?? (existsSync(systemChrome) ? systemChrome : undefined) })
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const page = await context.newPage()
  let summaryRequests = 0
  let documents = 0
  const errors = []
  const attemptedWrites = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', request => {
    if (new URL(request.url()).pathname.endsWith('/functions/v1/team-summary')) summaryRequests++
    if (request.isNavigationRequest() && request.resourceType() === 'document') documents++
  })
  await page.route('**/auth/v1/otp**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }))
  // Exercise client sign-out without revoking this real user's other sessions.
  await page.route('**/auth/v1/logout*', route => route.fulfill({ status: 204 }))
  await page.route('**/functions/v1/approvals/**', async route => {
    if (route.request().method() === 'GET') return route.continue()
    const action = new URL(route.request().url()).pathname.split('/').pop()
    if (action === 'sync-players') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{"synced":false}' })
    } else {
      attemptedWrites.push(action)
      await route.abort()
    }
  })
  await page.route(/\/rest\/v1\/approvals_organizations(?:\?|$)/, async route => {
    await new Promise(resolve => setTimeout(resolve, 800))
    await route.continue()
  })
  await page.route(/\/src\/approvals\/ApprovalsApp\.tsx(?:\?|$)/, async route => {
    await new Promise(resolve => setTimeout(resolve, 800))
    await route.continue()
  })

  async function signIn() {
    await page.getByLabel('Work email').fill(email)
    await page.getByRole('button', { name: 'Send code', exact: true }).click()
    await page.getByText('Check your email', { exact: true }).waitFor()
    const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email })
    if (error) throw error
    await page.keyboard.type(data.properties.email_otp)
  }
  const frame = () => page.evaluate(() => ({
    sidebarSame: document.querySelector('aside') === window.__portalFrame.sidebar,
    sidebarConnected: window.__portalFrame.sidebar.isConnected,
    headerSame: document.querySelector('header') === window.__portalFrame.header,
    sidebarTextSame: document.querySelector('aside')?.textContent === window.__portalFrame.sidebarText,
  }))

  await page.goto(base, { waitUntil: 'networkidle' })
  await signIn()
  await page.waitForURL(`${base}/`)
  await page.locator('aside h2').waitFor()
  await page.getByRole('heading', { name: 'Compensation overview', exact: true }).waitFor()
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => {
    window.__portalFrame = {
      sidebar: document.querySelector('aside'),
      header: document.querySelector('header'),
      sidebarText: document.querySelector('aside').textContent,
    }
  })
  const requestsBefore = summaryRequests
  const documentsBefore = documents
  await page.getByRole('link', { name: 'Image Rights Approvals', exact: true }).click()
  await page.waitForURL(/\/approvals(?:\/new)?$/)
  await page.waitForTimeout(100)
  const loading = await frame()
  await page.screenshot({ path: `${out}/loading.png` })
  await page.getByRole('heading', { name: 'Team submissions', exact: true }).waitFor()
  await page.getByRole('link', { name: 'New submission', exact: true }).click()
  await page.getByRole('button', { name: 'Submit for approval', exact: true }).waitFor({ timeout: 30000 })
  const loaded = await frame()
  const result = {
    loading, loaded,
    additionalTeamSummaryRequests: summaryRequests - requestsBefore,
    additionalDocumentRequests: documents - documentsBefore,
  }
  console.log(JSON.stringify(result))
  if (observe) {
    writeFileSync(`${out}/results.json`, JSON.stringify(result, null, 2))
  }
  if (!observe) {
    for (const state of [loading, loaded]) {
      assert.equal(state.sidebarSame, true, 'Tab switch must preserve the sidebar element')
      assert.equal(state.sidebarConnected, true, 'The sidebar must remain visible while content loads')
      assert.equal(state.headerSame, true, 'Tab switch must preserve the header element')
      assert.equal(state.sidebarTextSame, true, 'Sidebar values must not change on tab navigation')
    }
    assert.equal(result.additionalTeamSummaryRequests, 0)
    assert.equal(result.additionalDocumentRequests, 0)
    await page.waitForLoadState('networkidle')
    await page.clock.install()
    await page.clock.fastForward(6 * 60_000)
    for (let i = 0; i < 2; i++) {
      await page.getByRole('link', { name: 'Compensation overview', exact: true }).click()
      await page.getByRole('heading', { name: 'Compensation overview', exact: true }).waitFor()
      assert.equal((await frame()).sidebarSame, true)
      await page.getByRole('link', { name: 'Image Rights Approvals', exact: true }).click()
      await page.getByRole('link', { name: 'New submission', exact: true }).click()
      await page.getByRole('button', { name: 'Submit for approval', exact: true }).waitFor()
      assert.equal((await frame()).sidebarSame, true)
    }
    assert.equal(summaryRequests, requestsBefore)
    assert.equal(documents, documentsBefore)
    await page.goBack()
    await page.getByRole('heading', { name: 'Team submissions', exact: true }).waitFor()
    assert.equal((await frame()).sidebarSame, true)
    await page.goForward()
    await page.getByRole('button', { name: 'Submit for approval', exact: true }).waitFor()
    assert.equal((await frame()).sidebarSame, true)

    await page.screenshot({ path: `${out}/1440-approvals.png` })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.screenshot({ path: `${out}/390-approvals.png` })
    await page.setViewportSize({ width: 1440, height: 1000 })

    await page.getByRole('button', { name: 'Sign out', exact: true }).click()
    await page.waitForURL(`${base}/login`)
    assert.equal(await page.evaluate(() => sessionStorage.getItem('approvals:returnTo')), null)
    await page.goto(`${base}/approvals?revision=DCP-2026-001`, { waitUntil: 'networkidle' })
    await signIn()
    await page.waitForURL(/\/approvals\/new\?revision=DCP-2026-001$/)
    assert.equal(await page.getByLabel('Revision of prior ID (optional)').inputValue(), 'DCP-2026-001')
    assert.deepEqual(attemptedWrites, [])
    assert.deepEqual(errors, [])
    result.repeatNavigationPassed = true
    result.staleCacheNavigationPassed = true
    result.historyPassed = true
    result.signOutPassed = true
    result.revisionDeepLinkPassed = true
    const signedInState = await context.storageState()
    const { data: profile, error: profileError } = await admin.from('team_portal_users')
      .select('user_id,team_id,compensation_overview,image_rights_approvals,admin').eq('user_id', users.data.users.find(user => user.email === email).id).single()
    if (profileError) throw profileError
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    }
    for (const noTeam of [false, true]) {
      const failureContext = await browser.newContext({ storageState: signedInState, viewport: { width: 1440, height: 1000 } })
      try {
        const failurePage = await failureContext.newPage()
        // Exercise the ordinary team fallback even when the QA login is an
        // administrator with a separate compensation-preview error screen.
        await failurePage.route(/\/rest\/v1\/team_portal_users(?:\?|$)/, route => route.fulfill({
          status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify([{ ...profile, admin: false }]),
        }))
        await failurePage.route('**/functions/v1/team-summary', route => route.fulfill({
          status: route.request().method() === 'OPTIONS' ? 204 : noTeam ? 404 : 500,
          headers: cors,
          body: route.request().method() === 'OPTIONS' ? undefined : JSON.stringify({ error: noTeam ? 'no_team' : 'airtable_failed' }),
          contentType: 'application/json',
        }))
        await failurePage.route('**/functions/v1/approvals/**', route => {
          const action = new URL(route.request().url()).pathname.split('/').pop()
          if (action !== 'sync-players') {
            attemptedWrites.push(action)
            return route.abort()
          }
          return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: '{"synced":false}' })
        })
        if (noTeam) {
          await failurePage.route(/\/rest\/v1\/approvals_organizations(?:\?|$)/, route => route.fulfill({
            status: 200, headers: cors, contentType: 'application/json', body: '[]',
          }))
          await failurePage.goto(base, { waitUntil: 'networkidle' })
          await failurePage.getByRole('heading', { name: 'No club linked yet', exact: true }).waitFor()
          assert.equal(await failurePage.locator('aside').count(), 0)
        }
        await failurePage.goto(`${base}/approvals/new`, { waitUntil: 'networkidle' })
        if (noTeam) {
          await failurePage.getByRole('heading', { name: 'Not available yet', exact: true }).waitFor()
          assert.equal(await failurePage.getByRole('button', { name: 'Submit for approval', exact: true }).count(), 0)
          result.unlinkedAccountStatePassed = true
        } else {
          await failurePage.getByRole('button', { name: 'Submit for approval', exact: true }).waitFor()
          await failurePage.locator('aside').getByText('Submissions go to the USLPA for approval under CBA Article 15.I.').waitFor()
          await failurePage.goto(base, { waitUntil: 'networkidle' })
          await failurePage.getByRole('heading', { name: "Couldn't load your club", exact: true }).waitFor()
          result.airtableFailureFallbackPassed = true
        }
      } finally {
        await failureContext.close()
      }
    }
    assert.deepEqual(attemptedWrites, [])
    writeFileSync(`${out}/results.json`, JSON.stringify(result, null, 2))
    console.log('Persistent frame, stale cache, history, sign-out, revision links and error-state checks passed. No submissions or email sent.')
  }
} finally {
  await browser.close()
}
