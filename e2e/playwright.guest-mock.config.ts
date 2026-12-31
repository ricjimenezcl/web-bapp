import { defineConfig, devices } from '@playwright/test';

/**
 * Configuración segura para el recorrido invitado: sin globalSetup, sin estado
 * autenticado y con APIs simuladas por el fixture del spec.
 */
export default defineConfig({
  testDir: './mock',
  testMatch: 'guest-dashboard.mock.spec.ts',
  globalSetup: undefined,
  timeout: 30_000,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4200',
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  projects: [{ name: 'chromium-guest-mock', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run start -- --host 127.0.0.1 --port 4200',
    url: 'http://127.0.0.1:4200',
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
