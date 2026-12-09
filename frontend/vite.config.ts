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

function createApiProxy(): ProxyOptions {
  return {
    target: apiTarget,
    changeOrigin: true,
    configure(proxy) {
      (proxy as unknown as ProxyEmitter).on('proxyReq', (proxyReq) => {
        proxyReq.setHeader('host', '127.0.0.1:8765');
        if (proxyReq.getHeader('origin') || proxyReq.method === 'POST') {
          proxyReq.setHeader('origin', apiTarget);
        }
        if (proxyReq.getHeader('referer')) {
          proxyReq.setHeader('referer', `${apiTarget}/`);
        }
      });
    },
  };
}

// Production assets and API share the authenticated R server origin.
export default defineConfig({
  plugins: [react()],
  build: { sourcemap: false },
  server: {
    proxy: {
      '/account': createApiProxy(),
      '/api': createApiProxy(),
    },
  },
});
