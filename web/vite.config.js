import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
/* One codebase, one single-file page. The site build adds ct.js (Supabase), the PWA manifest and service worker;
   the artifact build is the same page alone, for Claude's artifact runtime; the family build is the Boys' list (its private catalog comes from FAMCAT, outside the repo; without it, sample names). */
/* the site's head: build stamp (ct.js reloads when it changes), Home Screen icons, fonts, the household layer (supabase.js + ct.js) and the styles its panels use */
const SITE = `<meta name="ct-build" content="${new Date().toISOString().slice(0, 16)}"><meta name="apple-mobile-web-app-title" content="Checked Twice"><meta name="application-name" content="Checked Twice"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><link rel="apple-touch-icon" href="icons/touch-180.png"><link rel="icon" type="image/png" href="icons/icon-192.png"><link rel="manifest" href="manifest.webmanifest"><link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Archivo:wght@600;800&family=Inter:wght@400;500;600&display=swap" rel="stylesheet"><link rel="stylesheet" href="ct.css"><script src="supabase.js"></script><script src="ct.js?v=23"></script>`
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), tailwind(), viteSingleFile(), { name: 'ct', transformIndexHtml: h => h.replace('<!--ct-->', mode === 'site' || mode === 'production' ? SITE : '') }],
  resolve: { alias: { famcat: process.env.FAMCAT || new URL('./src/fam-sample.json', import.meta.url).pathname } },
  build: { outDir: mode === 'artifact' ? 'dist-artifact' : mode === 'family' ? 'dist-family' : 'dist', emptyOutDir: true }
}))
