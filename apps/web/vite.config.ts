import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import {dwgBindings} from './dwgBindings';
import react from '@vitejs/plugin-react';

const root = fileURLToPath(new URL('../../', import.meta.url));
export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, root, ''), ...process.env };
  return {
    build:{rollupOptions:{
      // Tesseract resolves the language by name relative to its local language directory.
      output:{assetFileNames:asset=>asset.names.includes('eng.traineddata.gz')?'assets/ocr-[hash]/eng.traineddata.gz':'assets/[name]-[hash][extname]'},
      input:{main:root+'apps/web/index.html',admin:root+'apps/web/admin/index.html'}}},
    worker:{plugins:()=>[dwgBindings()]},
    plugins: [dwgBindings(),react(), {
      name: 'solarcad-admin-entry',
      configureServer(server) {
        // Match nginx's /admin entry instead of the designer SPA fallback.
        server.middlewares.use((req, _res, next) => {
          if (req.url?.split('?')[0] === '/admin') req.url = '/admin/index.html' + req.url.slice(6);
          next();
        });
      },
    }],
    server: {
      host: '127.0.0.1',
      port: Number(env.WEB_PORT ?? 4180),
      strictPort: true,
      proxy: { '/api': 'http://127.0.0.1:' + (env.API_PORT ?? 4181) },
    },
  };
});
