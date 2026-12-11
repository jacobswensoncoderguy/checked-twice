import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
/* One codebase, one single-file page. The site build adds ct.js (Supabase), the PWA manifest and service worker;
   the artifact build is the same page alone, for Claude's artifact runtime. */
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), tailwind(), viteSingleFile(), { name: 'ct', transformIndexHtml: h => h.replace('<!--ct-->', mode === 'artifact' ? '' : '<link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="icons/icon-192.png"><script src="ct.js"></script>') }],
  build: { outDir: mode === 'artifact' ? 'dist-artifact' : 'dist', emptyOutDir: true }
}))
