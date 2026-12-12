import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { videoApiPlugin } from './server/video-middleware'

export default defineConfig({
  plugins: [react(), videoApiPlugin()],
  server: {
    port: 5173, strictPort: true,
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/去水印密钥.local.txt', '**/*.local.txt'] },
  },
  preview: { port: 4173, strictPort: true },
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'server/**/*.test.ts'],
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    clearMocks: true,
    restoreMocks: true,
  },
})
