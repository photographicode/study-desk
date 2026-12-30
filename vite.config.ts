import preact from '@preact/preset-vite'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: '/study-desk/',
  plugins: [preact()],
  build: { target: 'es2022', chunkSizeWarningLimit: 700 },
  test: { include: ['tests/*.test.ts'], environment: 'node', css: true },
})
