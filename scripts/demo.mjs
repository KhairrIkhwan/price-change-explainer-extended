import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium, expect } from '@playwright/test'
import { writeDemoFixture, material, snapshot, supplier, supplierReason } from './demo-fixture.mjs'

const output = resolve(process.argv[2] || 'submission/evidence/demo')
const directory = await mkdtemp(join(tmpdir(), 'pce-demo-'))
const origin = 'http://127.0.0.1:3016'
const password = 'Demo-' + randomUUID()
const names = { admin: 'Administrator', supplier: 'Supplier', item_manager: 'Item Manager', procurement: 'Procurement Analyst' }
const email = role => role + '@example.invalid'
const viewport = { width: 1280, height: 800 }
let browser, server
let page
let scene = 0
const chapters = []
const samples = []

async function record(title, detail, locator) {
  if (locator) await locator.evaluate(element => element.scrollIntoView({ block: 'start' }))
  await page.evaluate(({ title, detail }) => {
    const old = document.getElementById('pce-demo-caption')
    old?.remove()
    const panel = document.createElement('div')
    panel.id = 'pce-demo-caption'
    Object.assign(panel.style, {
      position: 'fixed', zIndex: '1000', inset: 'auto 0 0 0', padding: '16px 5%',
      background: '#101827', color: '#fff', boxShadow: '0 -2px 10px #0003',
      font: '17px system-ui', pointerEvents: 'none'
    })
    const heading = document.createElement('strong')
    heading.textContent = title
    const supporting = document.createElement('div')
    supporting.textContent = detail
    supporting.style.marginTop = '4px'
    panel.append(heading, supporting)
    document.body.append(panel)
  }, { title, detail })
  const frame = 'scene-' + String(++scene).padStart(2, '0') + '.png'
  await page.screenshot({ path: join(output, frame), animations: 'disabled' })
  chapters.push({ title, detail, frame })
  await page.evaluate(() => document.getElementById('pce-demo-caption')?.remove())
}

async function signOut() {
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
}

async function login(role) {
  await page.getByLabel('Email', { exact: true }).fill(email(role))
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('heading', { name: role.replace('_', ' ') + ' workspace', exact: true })).toBeVisible()
}

async function createAccount(role) {
  const form = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Create account' }) }).locator('form')
  await form.getByLabel('Name', { exact: true }).fill(names[role])
  await form.getByLabel('Email', { exact: true }).fill(email(role))
  await form.getByLabel('Password (12+ characters)', { exact: true }).fill(password)
  await form.getByRole('combobox').first().selectOption(role)
  if (role === 'supplier') await form.getByRole('combobox').last().selectOption(supplier)
  await form.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByText(email(role), { exact: true })).toBeVisible()
}

try {
  await mkdir(output, { recursive: true })
  await writeDemoFixture(directory)
  const occupied = await fetch(origin + '/api/health', { signal: AbortSignal.timeout(1000) }).catch(() => null)
  assert.equal(occupied, null, 'Demo port 3016 is already in use')
  server = spawn(process.execPath, ['.output/server/index.mjs'], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: '3016', NITRO_HOST: '127.0.0.1', NITRO_PORT: '3016',
      DATA_DIR: directory, SAP_EXPORT_DIR: join(directory, 'sap'), APP_ORIGIN: origin, COOKIE_SECURE: 'false',
      PCE_TERMINAL_SETUP: 'false', NODE_ENV: 'production', OPENAI_API_KEY: '', AI_ALLOW_EXTERNAL_DATA: 'false' },
    stdio: ['ignore', 'ignore', 'inherit']
  })
  let ready = false
  for (let attempt = 0; attempt < 60; attempt++) {
    if (server.exitCode !== null) throw new Error('Demo server exited early')
    const result = await fetch(origin + '/api/health', { signal: AbortSignal.timeout(1000) }).catch(() => null)
    if (result?.ok) { ready = true; break }
    await delay(250)
  }
  assert.ok(ready, 'Demo server failed to start')
  browser = await chromium.launch(process.env.PCE_CHROMIUM_PATH ? { executablePath: process.env.PCE_CHROMIUM_PATH } : {})
  page = await browser.newPage({ viewport, acceptDownloads: true })
  await page.goto(origin)
  await expect(page.getByRole('heading', { name: 'Create first administrator' })).toBeVisible()
  await record('Scenario 2 | First-run setup', 'This walkthrough uses a fictional supplier, SAP exports and costing snapshot.')
  await page.getByLabel('Name', { exact: true }).fill(names.admin)
  await page.getByLabel('Email', { exact: true }).fill(email('admin'))
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Create administrator' }).click()
  await expect(page.getByRole('heading', { name: 'admin workspace', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Import catalog' }).click()
  await expect(page.getByRole('status')).toHaveText('Imported 1 suppliers and 1 materials. Unknown links: 0.')
  for (const role of ['supplier', 'item_manager', 'procurement']) await createAccount(role)
  await record('1 | Administrator imports the catalog', 'The SAP import links the material to its supplier. The administrator provisions the three role accounts.')
  await signOut()

  await login('supplier')
  await page.getByRole('combobox').first().selectOption(material)
  await page.getByLabel('Price', { exact: true }).fill('48664.80')
  await page.getByRole('combobox').last().selectOption('1000')
  await page.getByLabel('Effective date').fill(snapshot)
  await page.getByLabel('Reason', { exact: true }).fill(supplierReason)
  await page.getByRole('button', { name: 'Submit price' }).click()
  await expect(page.getByRole('status')).toHaveText('Price submitted for review')
  await expect(page.locator('article').filter({ hasText: supplierReason })).toContainText('pending')
  await record('2 | Supplier submits a price', 'The revised price, quotation basis, effective date and reason are recorded as pending.')
  await signOut()

  await login('item_manager')
  const recordToReview = page.locator('article').filter({ hasText: supplierReason })
  await recordToReview.getByLabel('Review reason').fill('Matches the revised fictional quotation.')
  await recordToReview.getByRole('button', { name: 'Approve', exact: true }).click()
  await expect(recordToReview).toContainText('approved')
  await record('3 | Item manager approves the submission', 'The review decision and reason are retained with the submitted price.')
  await signOut()

  await login('procurement')
  const analyse = page.getByRole('button', { name: 'Analyse product' })
  const local = page.getByRole('button', { name: 'Generate local explanation' })
  await analyse.click()
  await expect(page.getByRole('heading', { name: 'RM 48.6648', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'RM 0.5566', exact: true })).toBeVisible()
  await expect(page.getByText(/SAP baseline:\s*Verified/)).toBeVisible()
  await record('4 | Procurement re-costs the product', 'The approved price raises the fictional SAP material cost from RM 48.1082 to RM 48.6648.')
  await local.click()
  await expect(page.getByText(/Mode:\s*local/)).toBeVisible()
  await expect(page.getByText(/BOM sources:/)).toContainText(supplierReason)
  const explanation = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Cost Explanation' }) })
  await record('5 | Procurement reads the evidence', 'The local explanation retains the original supplier reason and references the BOM rows and approved submission.', explanation)
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Download approved prices (CSV)' }).click()
  ])
  await download.saveAs(join(output, 'synthetic-approved-prices.csv'))

  for (let round = 1; round <= 10; round++) {
    const start = performance.now()
    await analyse.click()
    await expect(page.getByRole('heading', { name: 'RM 48.6648', exact: true })).toBeVisible()
    const resultReady = performance.now()
    await local.click()
    await expect(page.getByText(/Mode:\s*local/)).toBeVisible()
    const completed = performance.now()
    samples.push({ round, recost_ms: +(resultReady - start).toFixed(2), explain_ms: +(completed - resultReady).toFixed(2),
      total_ms: +(completed - start).toFixed(2) })
  }
  await writeFile(join(output, 'browser-timing.json'), JSON.stringify({
    measured_at: new Date().toISOString(), environment: process.platform, node: process.version,
    browser: browser.version(), fixture: 'one fictional product, one approved submission, same signed-in user',
    scope: 'Automated browser actions and rendering, excluding manual-work comparison and external AI latency', samples
  }, null, 2) + '\n')
  await writeFile(join(output, 'chapters.json'), JSON.stringify(chapters, null, 2) + '\n')
  console.log('PASS first-run, SAP catalog, supplier, approval, re-costing, explanation and CSV export.')
  console.log('PASS ten recorded browser timing rounds with verified results.')
} finally {
  await browser?.close()
  if (server && server.exitCode === null && server.signalCode === null) {
    const stopped = new Promise(done => server.once('exit', done))
    server.kill()
    await stopped
  }
  await rm(directory, { recursive: true, force: true })
}
