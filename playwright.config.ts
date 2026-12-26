import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'
const url = process.env.TEST_URL
const proxy = process.env.HTTPS_PROXY
const engine = process.env.TEST_BROWSER ?? 'chromium'
if (engine !== 'chromium' && engine !== 'firefox' && engine !== 'webkit')
  throw new Error('Use chromium, firefox or webkit as TEST_BROWSER')
export default defineConfig({
  testDir: './e2e',
  timeout: 45000,
  expect: { timeout: 7000 },
  workers: 2,
  use: {
    browserName: engine,
    viewport: { width: 1440, height: 900 },
    baseURL: url || 'http://127.0.0.1:4197/Bughouse/',
    launchOptions: {
      ...(engine === 'chromium' && existsSync('/usr/bin/chromium')
        ? { executablePath: '/usr/bin/chromium' }
        : {}),
      ...(url && proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {}),
    },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: url
    ? undefined
    : [
        {
          command: 'npm run serve:worker',
          url: 'http://127.0.0.1:4198/health',
          timeout: 30000,
          reuseExistingServer: true,
        },
        {
          command: 'VITE_ROOMS=ws://127.0.0.1:4198 vite --bypass-lock --host 127.0.0.1 --port 4197',
          url: 'http://127.0.0.1:4197/Bughouse/',
          timeout: 30000,
          reuseExistingServer: true,
        },
      ],
})
