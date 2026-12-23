import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { createBandZeroApiHandler } from './server/apiMiddleware';

function bandZeroApiPlugin(): Plugin {
  let closeHandler: (() => Promise<void>) | null = null;

  return {
    name: 'band-zero-api',
    configureServer(server) {
      const api = createBandZeroApiHandler();
      closeHandler = api.close;
      server.middlewares.use(api.middleware);
      server.httpServer?.once('close', () => {
        void closeHandler?.();
      });
    },
    configurePreviewServer(server) {
      const api = createBandZeroApiHandler();
      closeHandler = api.close;
      server.middlewares.use(api.middleware);
      server.httpServer?.once('close', () => {
        void closeHandler?.();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), bandZeroApiPlugin()],
  server: {
    port: 5173,
    host: '127.0.0.1',
  },
  build: {
    target: 'es2022',
  },
});
