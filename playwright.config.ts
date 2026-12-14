import { defineConfig, devices } from '@playwright/test'

/**
 * Testes de ponta a ponta: o app real (Vite) no Chromium, com o Supabase interceptado no navegador
 * (e2e/fake-supabase.ts). Nenhuma chave real é usada; a URL e a chave abaixo são falsas de propósito.
 */
const PORT = 4317

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'off',
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'celular', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: `npx vite --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: { VITE_SUPABASE_URL: 'http://supabase.e2e.test', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_e2e_fake' },
  },
})
