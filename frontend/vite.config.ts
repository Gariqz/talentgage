import { defineConfig, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';

const apiTarget = 'http://127.0.0.1:8765';

type ProxyRequest = {
  method?: string;
  getHeader: (name: string) => unknown;
  setHeader: (name: string, value: string) => void;
};

type ProxyEmitter = {
  on: (event: 'proxyReq', listener: (proxyReq: ProxyRequest) => void) => void;
};

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function createApiProxy(): ProxyOptions {
  return {
    target: apiTarget,
    changeOrigin: true,
    configure(proxy) {
      (proxy as unknown as ProxyEmitter).on('proxyReq', (proxyReq) => {
        proxyReq.setHeader('host', '127.0.0.1:8765');
        const method = (proxyReq.method ?? 'GET').toUpperCase();
        if (proxyReq.getHeader('origin') || MUTATING_METHODS.has(method)) {
          proxyReq.setHeader('origin', apiTarget);
        }
        if (proxyReq.getHeader('referer')) {
          proxyReq.setHeader('referer', `${apiTarget}/`);
        }
      });
    },
  };
}

// Production assets and API share the authenticated local server origin.
export default defineConfig({
  plugins: [react()],
  build: { sourcemap: false },
  server: {
    proxy: {
      '/api': createApiProxy(),
      '/account': createApiProxy(),
    },
  },
});
