import { test, expect, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'

const accounts = JSON.parse(process.env.PCE_TEST_ACCOUNTS || '{}')
const password = process.env.PCE_TEST_PASSWORD || ''
const item = process.env.PCE_TEST_ITEM || ''

async function login(page: Page, role: string) {
  await page.goto('/')
  await page.getByLabel('Email', { exact: true }).fill(accounts[role].email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('heading', { name: `${role === 'manager' ? 'item manager' : role} workspace`, exact: true })).toBeVisible()
}

test('Supplier submission, manager approval and procurement analysis', async ({ page }) => {
  if (!process.env.PCE_TEST_ACCOUNTS || !password || !item) throw new Error('Run npm run test:e2e; isolated fixture is required')
  const reason = `Browser test ${randomUUID()}`
  await login(page, 'supplier')
  const supplierForm = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Submit new price', exact: true }) }).locator('form')
  await expect(supplierForm).toBeVisible()
  await supplierForm.locator('select').nth(0).selectOption(item)
  await supplierForm.locator('input[inputmode=decimal]').fill('19.12345678')
  await supplierForm.locator('input[maxlength="3"]').fill('MYR')
  await supplierForm.locator('select').nth(1).selectOption('100')
  await supplierForm.locator('input[type=date]').fill('2099-01-01')
  await supplierForm.locator('textarea').fill(reason)
  await page.getByRole('button', { name: 'Submit price', exact: true }).click()
  await expect(page.getByRole('status')).toHaveText('Price submitted for review')
  await expect(page.locator('article').filter({ hasText: reason })).toContainText('pending')
  await page.getByRole('button', { name: 'Sign out' }).click()
  await login(page, 'manager')
  const record = page.locator('article').filter({ hasText: reason })
  await record.getByLabel('Review reason').fill('Browser approval test')
  await record.getByRole('button', { name: 'Approve', exact: true }).click()
  await expect(record).toContainText('approved')
  await page.getByRole('button', { name: 'Sign out' }).click()
  await login(page, 'procurement')
  await expect(page.locator('article').filter({ hasText: reason })).toContainText('approved')
  const productSelect = page.locator('select').filter({ has: page.locator('option[value="200007"]') })
  await expect(productSelect).toBeVisible()
  await productSelect.selectOption('200007')
  await page.locator('input[type=date]').fill('2026-12-01')
  await page.getByRole('button', { name: 'Analyse product' }).click()
  await expect(page.getByText('48.6648', { exact: false }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Generate local explanation' }).click()
  await expect(page.getByText(/Mode:\s*local/i).first()).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
})
