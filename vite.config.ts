import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function serveAssetsSrcInDev(): Plugin {
  return {
    name: 'serve-assets-src-dev',
    configureServer(server) {
      server.middlewares.use('/__dev_src_models', (req, res, next) => {
        const filename = path.basename((req.url ?? '').split('?')[0] ?? '');
        if (!filename.endsWith('.glb')) {
          next();
          return;
        }
        const filePath = path.resolve(__dirname, 'assets-src', filename);
        if (!fs.existsSync(filePath)) {
          res.statusCode = 404;
          res.end('Not found');
          return;
        }
        res.setHeader('Content-Type', 'model/gltf-binary');
        fs.createReadStream(filePath).pipe(res);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const deviceIdSecret = (env.VITE_DEVICE_ID_SECRET || env.DEVICE_ID_SECRET || '').trim();

  return {
    plugins: [react(), serveAssetsSrcInDev()],
    server: {
      watch: {
        ignored: ['**/android/**', '**/dist/**', '**/.firebase/**', '**/.gradle/**'],
      },
    },
    define: {
      'import.meta.env.VITE_DEVICE_ID_SECRET': JSON.stringify(deviceIdSecret),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
      },
    },
    build: {
      target: ['es2020', 'safari13', 'ios13'],
      rollupOptions: {
        output: {
          manualChunks: {
            react: ['react', 'react-dom', 'react-router-dom'],
            firebase: ['firebase/app', 'firebase/database', 'firebase/auth'],
          },
        },
      },
    },
  };
});
