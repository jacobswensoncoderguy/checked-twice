import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
/* One codebase, one single-file page. The site build adds ct.js (Supabase), the PWA manifest and service worker;
   the artifact build is the same page alone, for Claude's artifact runtime; the family build is the Boys' list (its private catalog comes from FAMCAT, outside the repo; without it, sample names). */
/* the site's head: build stamp (ct.js reloads when it changes), Home Screen icons, fonts, the household layer (supabase.js + ct.js) and the styles its panels use */
const SITE = `<meta name="ct-build" content="${new Date().toISOString().slice(0, 16)}"><meta name="apple-mobile-web-app-title" content="Checked Twice"><meta name="application-name" content="Checked Twice"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><link rel="apple-touch-icon" href="icons/touch-180.png"><link rel="icon" type="image/png" href="icons/icon-192.png"><link rel="manifest" href="manifest.webmanifest"><link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Archivo:wght@600;800&family=Inter:wght@400;500;600&display=swap" rel="stylesheet"><link rel="stylesheet" href="ct.css?v=25">`
/* ct.js goes at the end of the body: its sign-in screen is added to the body, which must already exist (Dec 11: in the head it ran before the body did, so a signed-out visitor got no sign-in). */
const SITE_JS = '<script src="supabase.js"></script><script src="ct.js?v=26"></script>'
export default defineConfig(({ mode }) => ({
  base: './',
  define: { __BUILD__: JSON.stringify(new Date().toISOString().slice(0, 16)) },
  plugins: [react(), tailwind(), viteSingleFile(), { name: 'ct', transformIndexHtml: h => { const on = mode === 'site' || mode === 'production'; return h.replace('<!--ct-->', on ? SITE : '').replace('<!--cts-->', on ? SITE_JS : '') } }],
  resolve: { alias: { famcat: process.env.FAMCAT || new URL('./src/fam-sample.json', import.meta.url).pathname } },
  build: { outDir: mode === 'artifact' ? 'dist-artifact' : mode === 'family' ? 'dist-family' : 'dist', emptyOutDir: true }
}))
