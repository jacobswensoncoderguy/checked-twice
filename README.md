# Checked Twice

A shared Christmas gift checklist for a household. Sign in with your email and a password, add the people you shop for, and track every present: will buy, bought, price paid and receipts. Co-managers see and edit the same list; anything marked **Only me** stays private to the person who added it.

- **App:** static files served by GitHub Pages (`index.html`, `ct.js`, vendored `supabase.js` 2.120.0, `sw.js`, `manifest.webmanifest`, `icons/`).
- **Backend:** Supabase project `checked-twice`. Row level security on every table keeps each household's list to its members, and private presents to the person who added them.
- **Claude:** the `ai` edge function (source in `supabase/functions/ai/`) reads photos or pasted lists and names the exact item for Find best price. It builds its own prompts, checks the signed-in user, and caps calls per person and per day. It needs the `ANTHROPIC_API_KEY` secret set in Supabase. No key or secret is stored in this repo; the Supabase publishable key in `ct.js` is meant to be public.

Deploys run from `.github/workflows/pages.yml` on every push to `main`.

## Testing the Board app

- `sh scripts/board-test.sh` runs every board migration on a throwaway local Postgres and checks what the board must always do. Add a new SQL file to the command to test it on top, run twice. Needs Postgres installed.
- `node scripts/board-app-test.mjs` builds the Board app and clicks through it in headless Chrome, using answers from a copy of the board's own database.

The board has since moved to another database: change it in `board-db`, and test it with `sh board-db/test.sh`. Neither can reach the real board or the live database. Add a check to `scripts/board/checks.sql` with each new board feature. `scripts/board/prints.sql` gives the same lines on the copy and the live database when the live code is the tested code.
