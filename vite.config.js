import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base relativă: merge pe GitHub Pages (/cor/) și pe orice hosting
export default defineConfig({
  base: './',
  plugins: [react()],
})
