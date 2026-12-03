import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'exclude-oversized-ort-wasm',
        generateBundle(_options, bundle) {
          for (const fileName of Object.keys(bundle)) {
            const asset = bundle[fileName];
            if (
              fileName.endsWith('.wasm') &&
              asset.type === 'asset' &&
              asset.source instanceof Uint8Array &&
              asset.source.byteLength > 24.5 * 1024 * 1024
            ) {
              delete bundle[fileName];
            }
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
