// Flips the board in time with music. Called by the Board app, for the app admin only.
// begin: holds the automatic messages and reads the board. hit: puts one grid up right away. end: lets the messages go on.
import postgres from "npm:postgres@3.4.5";
import { toText, findGrid } from "./read.js";
import { badGrid, tooSoon } from "./rules.js";
const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 2 });
const API = "https://cloud.vestaboard.com/", LABEL = "Song";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST" };
const say = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });
const no = (error: string, status = 409) => say({ error }, status);

const token = () => {
  const n = Object.keys(Deno.env.toObject()).find((k) => k.toUpperCase().replace(/[^A-Z]/g, "") === "VESTABOARDTOKEN" && Deno.env.get(k)?.trim());
  return n && Deno.env.get(n)!.trim();
};
const owner = async (req: Request) => {
  const r = await fetch(Deno.env.get("SUPABASE_URL") + "/auth/v1/user", { headers: { Authorization: req.headers.get("authorization") ?? "", apikey: Deno.env.get("SUPABASE_ANON_KEY")! } });
  const id = r.ok ? (await r.json()).id : null;
  return !!id && (await sql`select 1 from private.app_admins where user_id = ${id}`).length > 0;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  try {
    if (!await owner(req)) return no("This page is only for the app owner.", 401);
    const p = await req.json(), t = token();
    if (!t) return no("The access key is not saved yet.");
    const headers = { "X-Vestaboard-Token": t, "Content-Type": "application/json" };

    const flips = (transition: string, transitionSpeed: string) => fetch(API + "transition", { method: "PUT", headers, signal: AbortSignal.timeout(12000), body: JSON.stringify({ transition, transitionSpeed }) });
    // Puts everything back. If the usual flips can't be set now, restore_at stays and the database tries again.
    const release = async (till?: string | null) => {
      const [on] = await sql`update vestaboard.song set restore_at = now() where one and restore_at is not null returning 1`;
      if (on && (await flips("classic", "fast").catch(() => null))?.ok) await sql`update vestaboard.song set restore_at = null where one`;
      if (till) await sql`update vestaboard.config set pause_until = null, hold_until = now() + interval '2 minutes' where one and pause_until = ${till}::text::timestamptz`;
    };

    if (p.do === "begin") {
      const [s] = await sql`select c.rows, coalesce(c.pause_until > now(), false) as muted,
        coalesce((select playing from vestaboard.reader limit 1), false) as reading,
        exists (select 1 from vestaboard.outbox where status in ('pending','sending') and created_at > now() - interval '2 minutes') as busy,
        c.running and exists (select 1 from vestaboard.schedule where status = 'waiting' and at between now() - interval '3 minutes' and now() + interval '15 minutes') as due
        from vestaboard.config c`;
      if (s.rows !== 6) return no("The song needs the large board.");
      if (s.reading) return no("An email is playing on the board. Stop it first.");
      if (s.due) return no("A lineup message is due in the next 15 minutes. Try after it.");
      if (s.busy) return no("A message is on its way to the board. Try again in a minute.");
      const r = await fetch(API, { headers, signal: AbortSignal.timeout(15000) });
      const grid = r.ok ? findGrid(await r.json().catch(() => null)) : null;
      if (!grid || badGrid(grid)) return no(`The board could not be read (${r.status}).`);
      // A mute that is already on stays as it is. Ours ends by itself, in case the phone goes away in the middle.
      const till = s.muted ? null : (await sql`update vestaboard.config set pause_until = now() + interval '14 minutes', hold_until = greatest(hold_until, now() + interval '14 minutes') where one returning pause_until::text as till`)[0].till;
      const [l] = await sql`select extract(epoch from now() - max(sent_at))::float as ago from vestaboard.outbox where status = 'sent'`;
      if (p.sweep === true) {
        await sql`update vestaboard.song set restore_at = now() + interval '14 minutes' where one`;
        const w = await flips("wave", "gentle");
        if (!w.ok) { await release(till); return no(`The sweep could not be turned on (${w.status}).`); }
      }
      return say({ grid, till, ago: l?.ago ?? null });
    }

    if (p.do === "hit") {
      if (badGrid(p.grid)) return no("That is not a board.", 400);
      const [s] = await sql`select c.force, (select extract(epoch from now() - max(sent_at))::float from vestaboard.outbox where status = 'sent') as ago from vestaboard.config c`;
      if (tooSoon(s.ago)) return no("Too soon after the last message.");
      const at = Date.now();
      const post = (forced: boolean) => fetch(API, { method: "POST", headers, signal: AbortSignal.timeout(12000), body: JSON.stringify(forced ? { characters: p.grid, forced } : { characters: p.grid }) });
      let forced = p.forced === true && s.force, r = await post(forced);
      if (r.status === 423 && s.force && !forced) { forced = true; r = await post(true); }
      if (!r.ok) return no(r.status === 423 ? "The board is muted or in quiet hours in Vestaboard's own app." : `Vestaboard answered ${r.status}.`);
      const took = Date.now() - at;
      await sql`insert into vestaboard.outbox(label, source, f, n, status, detail, sent_at) values (${LABEL}, 'remote', ${toText(p.grid)}, '', 'sent', '', now())`;
      return say({ ok: true, forced, took });
    }

    if (p.do === "end") {
      await release(p.till);
      // The timings the phone worked out, numbers only, so a run can be looked at later.
      const heard = Object.fromEntries(Object.entries(p.heard ?? {}).filter(([k, v]) => /^[a-z]{1,8}$/.test(k) && (v === null || Number.isFinite(v))).slice(0, 8));
      if (Object.keys(heard).length) await sql`update vestaboard.song set heard = ${JSON.stringify(heard)}::text::jsonb || jsonb_build_object('at', now()) where one`;
      return say({ ok: true });
    }
    return no("Unknown request.", 400);
  } catch (e) {
    console.error(e);
    return no("Something went wrong. Try again.", 500);
  }
});
