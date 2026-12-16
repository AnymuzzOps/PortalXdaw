import { defineConfig } from '@playwright/test'

const baseURL = process.env.PLAYWRIGHT_BASE_URL
export default defineConfig({
  testDir: './tests',
  testIgnore: 'roles.spec.ts', // Run separately with playwright.roles.config.ts after next build.
  workers: 2,
  use: {
    baseURL: baseURL || 'http://localhost:3000',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH },
  },
  webServer: baseURL ? undefined : {
    command: 'npm run dev',
    url: 'http://localhost:3000',
    reuseExistingServer: false,
    env: { NEXT_PUBLIC_SUPABASE_URL: '', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '' },
  },
})
