import { defineConfig } from 'vite'

export default defineConfig({
  server: {
    strictPort: true,
    proxy: {
      '/analyse': 'http://127.0.0.1:8000',
      '/scope': 'http://127.0.0.1:8000',
      '/health': 'http://127.0.0.1:8000',
    },
  },
})
