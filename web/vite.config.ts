import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// During development the Rust server runs on :8420 (`cargo run` in ../server)
// and Vite proxies API calls to it. In production the Rust server serves the
// built files from dist/ itself.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8420',
    },
  },
})
