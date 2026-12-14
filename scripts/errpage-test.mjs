// node scripts/errpage-test.mjs : checks the error-page pattern in supabase/functions/ai/index.ts (readLink).
// A page title matching it never names a present; real product names must not match.
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../supabase/functions/ai/index.ts', import.meta.url), 'utf8');
const m = src.match(/const errPage = (\/.+\/i)\.test\(out\.name\);/); if (!m) { console.log('FAIL errPage pattern not found'); process.exit(1); }
const re = eval(m[1]);
const err = ['L.L.Bean: Page Not Available', '404 Not Found', 'Page Not Found | REI', 'This item is no longer available', 'Sorry, something went wrong',
  'An error occurred', "We can't find that page", 'We can’t find that page', 'We cannot find the page you requested', "Sorry, we couldn't find that page",
  "Oops! We couldn't find what you were looking for", 'I can’t find that page', 'The page you requested could not be found', "The page you're looking for doesn't exist", 'The page you are looking for', 'The page you were looking for has moved',
  'Page cannot be found', 'This page does not exist'];
const ok = ['Men\'s Bean Boots, 8"', 'Trial and Error Board Game', 'Camp Lantern', 'Notable Gifts', 'Find My Phone Case', 'Lost and Found Tote', 'Wireless Earbuds',
  'Hide and Seek: Can You Find Me? Book', 'Pageant Crown'];
let bad = 0;
for (const s of err) if (!re.test(s)) { console.log('FAIL not caught as an error page:', s); bad++; }
for (const s of ok) if (re.test(s)) { console.log('FAIL product name caught as an error page:', s); bad++; }
const n = err.length + ok.length; console.log(bad ? `FAIL ${n - bad}/${n}` : `PASS ${n}/${n}`); process.exit(bad ? 1 : 0);
