import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Project site on GitHub Pages: https://afrkvibin.github.io/retro-trip-computer/
export default defineConfig({
  base: '/retro-trip-computer/',
  plugins: [react()],
})
