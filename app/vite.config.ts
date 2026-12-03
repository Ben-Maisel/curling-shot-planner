import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The solver runs in a module Web Worker (app/src/solver/worker.ts).
  worker: { format: 'es' },
})
