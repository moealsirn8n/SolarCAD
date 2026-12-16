import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

const root = fileURLToPath(new URL('../../', import.meta.url));
export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, root, ''), ...process.env };
  return {
    build:{rollupOptions:{input:{main:root+'apps/web/index.html',admin:root+'apps/web/admin/index.html'}}},
    plugins: [react()],
    server: {
      host: '127.0.0.1',
      port: Number(env.WEB_PORT ?? 4180),
      strictPort: true,
      proxy: { '/api': 'http://127.0.0.1:' + (env.API_PORT ?? 4181) },
    },
  };
});
