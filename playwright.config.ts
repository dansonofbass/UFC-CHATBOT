import { defineConfig, devices } from '@playwright/test';
export const isolatedTestEnvironment = {
  NEXT_PUBLIC_SUPABASE_URL: '', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '', SUPABASE_SECRET_KEY: '',
  GROQ_API_KEY: '', GROQ_API_KEY_2: '', OPENROUTER_API_KEY: '', OPENROUTER_API_KEY_2: '',
  UFCALENDAR_API_KEY_1: '', UFCALENDAR_API_KEY_2: '', UFCALENDAR_API_KEY_3: '',
  ADMIN_SESSION_SECRET: process.env.ADMIN_BROWSER_TEST_SECRET || 'research-browser-fixture-secret',
};
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  workers: 2,
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'retain-on-failure',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE },
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' } },
    { name: 'narrow', use: { viewport: { width: 320, height: 740 }, browserName: 'chromium' } },
  ],
  webServer: {
    command: 'node node_modules/next/dist/bin/next start',
    url: 'http://localhost:3000',
    reuseExistingServer: false,
    timeout: 60000,
    env: isolatedTestEnvironment,
  },
});
