import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Production assets and API share the authenticated R server origin.
export default defineConfig({ plugins: [react()], build: { sourcemap: false } });
