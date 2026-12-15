import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base relativă: merge pe GitHub Pages (/cor/) și pe orice hosting
export default defineConfig({
  base: './',
  plugins: [react()],
  // Bibliotecile (React, Supabase) separat: la o versiune nouă a aplicației telefonul le păstrează din cache
  build: {
    rollupOptions: {
      output: {
        manualChunks: (id) => (/node_modules\/(react|react-dom|scheduler)\//.test(id) ? 'react' : /node_modules\/@supabase\//.test(id) ? 'supabase' : undefined),
      },
    },
  },
})
