import { defineConfig } from '@playwright/test'

// Run after a local build without production credentials. Only loopback is used.
const baseURL = 'http://127.0.0.1:4181'
export default defineConfig({
  testDir: './tests',
  testMatch: 'roles.spec.ts',
  workers: 1,
  use: { baseURL, launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } },
  webServer: {
    command: 'npm run start -- --hostname 127.0.0.1 --port 4181',
    url: baseURL + '/acceso',
    env: { NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:4182', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'test', SUPABASE_SECRET_KEY: 'server-fixture-key' },
  },
})
