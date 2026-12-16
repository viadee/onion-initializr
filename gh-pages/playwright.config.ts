import process from 'process';
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 2 : 0,
  workers: process.env['CI'] ? 1 : undefined,
  reporter: 'html',
  use: {
    baseURL: 'http://localhost:4200',
    trace: 'on-first-retry',
  },

  projects: [
    // Keep the install-and-run integration tests on Chromium.
    {
      name: 'chromium',
      testMatch: [
        '**/full-project-workflow.spec.ts',
        '**/react-shadcn-workflow.spec.ts',
      ],
      use: { ...devices['Desktop Chrome'] },
    },
    // Firefox and WebKit only run the lightweight generation smoke tests
    {
      name: 'firefox',
      testMatch: '**/project-generation-smoke.spec.ts',
      use: { ...devices['Desktop Firefox'] },
    },
    {
      name: 'webkit',
      testMatch: '**/project-generation-smoke.spec.ts',
      use: { ...devices['Desktop Safari'] },
    },
  ],

  webServer: {
    command: 'npm run start',
    port: 4200,
    reuseExistingServer: !process.env['CI'],
    timeout: 120000,
  },
});
