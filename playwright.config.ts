import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';

if (existsSync('.env')) process.loadEnvFile('.env');
export default defineConfig({
  testDir: './tests/browser',
  projects:process.env.SOLARCAD_CROSS_BROWSER==='1'?[
    {name:'chromium',use:{browserName:'chromium'}},
    ...(['firefox','webkit'] as const).map(browserName=>({name:browserName,use:{browserName},
      testMatch:/release\.spec\.ts$/,grep:/Input support/})),
  ]:undefined,
  use: {
    baseURL: process.env.SOLARCAD_WEB_URL ?? 'http://127.0.0.1:' + (process.env.WEB_PORT ?? 4180),
    trace: 'retain-on-failure',
  },
});
