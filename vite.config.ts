import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
  cacheDir: process.env.VITE_ROOMS ? 'node_modules/.vite-test' : undefined,
  base: '/Bughouse/',
  plugins: [react()],
  server: { host: '0.0.0.0', port: 3000, strictPort: true },
})
