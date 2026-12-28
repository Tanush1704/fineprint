import { defineConfig } from 'vite'

export default defineConfig({
  server: {
    strictPort: true,
    proxy: { '/health': 'http://127.0.0.1:8000' },
  },
})
