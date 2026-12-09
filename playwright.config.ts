import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  retries: 0,
  timeout: 60000,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: process.env.PCE_TEST_ORIGIN || 'http://127.0.0.1:3003',
    launchOptions: { executablePath: process.env.PCE_CHROMIUM_PATH },
    trace: 'off', screenshot: 'off', video: 'off'
  }
})
