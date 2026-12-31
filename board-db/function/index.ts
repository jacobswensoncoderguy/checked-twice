// The family board's only door. The database is closed to every login, so everything goes through here, as the owner.
// From the database: {id} sends that waiting message, {flips} sets how the flaps move, {look} reads what the board shows. What to do comes from the database, never from the request,
// so these need no key and a stranger who sends one changes nothing. Nothing else holds the Vestaboard key.
// From the Board app: {password} signs a phone in, {token, call, args} runs one of CALLS, {token, song} plays a song. The QR card's page sends {call: "board_read"} with its own key.
import postgres from "npm:postgres@3.4.5";
import { layout, findGrid, toText, badGrid, tooSoon, print, mark, newToken } from "./board.js";
const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 2, idle_timeout: 20 });
const API = "https://cloud.vestaboard.com/", CALLS = ["board_feeds", "board_plans", "board_rotate", "board_sun", "board_story", "board_art"];
const CORS = { "Access-Control-Allow-Origin": "https://jacobswensoncoderguy.github.io", "Access-Control-Allow-Headers": "content-type", "Access-Control-Allow-Methods": "POST", "Access-Control-Max-Age": "86400" };
const say = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });
const no = (message: string, status = 409, code = "") => say({ error: { message, code } }, status);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// The secrets are VESTABOARD_TOKEN and BOARD_PASSWORD, but a stray space, dash or lowercase in a name should not stop the board.
const secret = (name: string) => {
  const n = Object.keys(Deno.env.toObject()).find((k) => k.toUpperCase().replace(/[^A-Z]/g, "") === name && Deno.env.get(k)?.trim());
  return n && Deno.env.get(n)!.trim();
};
const vesta = (path: string, init: RequestInit = {}) =>
  fetch(API + path, { ...init, headers: { "X-Vestaboard-Token": secret("VESTABOARDTOKEN")!, "Content-Type": "application/json" }, signal: AbortSignal.timeout(15000) });
const flips = (transition: string, transitionSpeed: string) => vesta("transition", { method: "PUT", body: JSON.stringify({ transition, transitionSpeed }) });

// ---- asked by the database ----
async function send(id: number) {
  const [row] = await sql`update vestaboard.outbox set status='sending' where id=${id} and status='pending' and created_at > now()-interval '5 minutes' returning *`;
  if (!row) return "nothing to do";
  const [cfg] = await sql`select * from vestaboard.config`;
  const done = async (status: string, detail: string) => {
    await sql`update vestaboard.outbox set status=${status}, detail=${detail}, sent_at=now() where id=${id}`;
    return status;
  };
  try {
    if (!secret("VESTABOARDTOKEN")) return await done("failed", "The access key is not saved yet.");
    let { rows, cols } = cfg;
    if (!rows) {
      const r = await vesta("");
      if (r.status === 401 || r.status === 403) return await done("failed", "Vestaboard did not accept the access key.");
      // A brand new board has no message to measure, so use the Flagship's size and save nothing until one can be read.
      const g = r.ok ? findGrid(await r.json().catch(() => null)) : null;
      rows = g?.length ?? 6; cols = g?.[0].length ?? 22;
      if (g) await sql`update vestaboard.config set rows=${rows}, cols=${cols} where one`;
    }
    // Vestaboard may drop messages sent less than 15 seconds apart.
    const [last] = await sql`select extract(epoch from now()-max(sent_at))::float as s from vestaboard.outbox where status='sent'`;
    if (last?.s != null && last.s < 16) await wait((16 - last.s) * 1000);
    const characters = layout(rows >= 6 ? row.f : row.n, rows, cols);
    let forced = false;
    for (let i = 0; ; i++) {
      const r = await vesta("", { method: "POST", body: JSON.stringify(forced ? { characters, forced } : { characters }) });
      if (r.ok) return await done("sent", "");
      // Only after a refusal: forced goes through the mute and quiet hours set in Vestaboard's own app, when the owner asked for that.
      if (r.status === 423 && cfg.force && !forced) { forced = true; i = -1; await wait(2000); continue; }
      const why = r.status === 423 ? "It is muted or in quiet hours in Vestaboard's own app."
        : r.status === 401 || r.status === 403 ? "Vestaboard did not accept the access key." : `Vestaboard answered ${r.status}: ${(await r.text()).slice(0, 200)}`;
      if (i === 1 || (r.status !== 429 && r.status < 500)) return await done("failed", why);
      await wait(16000);
    }
  } catch (e) {
    return await done("failed", String(e).slice(0, 200));
  }
}
async function look() {
  if (!(await sql`select 1 from vestaboard.config where live_asked > now()-interval '30 seconds' and coalesce((live->>'at')::timestamptz < live_asked, true)`).length) return "nothing to do";
  if (!secret("VESTABOARDTOKEN")) return "no access key";
  const at = new Date(), r = await vesta("").catch(() => null);
  const g = r?.ok ? findGrid(await r.json().catch(() => null)) : null;
  if (!g) return `nothing read (${r?.status ?? "no answer"})`;
  await sql`update vestaboard.config set live = jsonb_build_object('f', ${toText(g)}::text, 'at', ${at}::timestamptz) where one`;
  return "saved";
}
async function setFlips() {
  const [f] = await sql`update vestaboard.song s set flips = null from (select flips from vestaboard.song where one for update) o where s.one and o.flips is not null returning o.flips`;
  return f ? String((await flips(f.flips.transition, f.flips.transitionSpeed)).status) : "nothing to do";
}

// ---- asked by the app ----
async function signIn(req: Request, given: string, password: string) {
  const place = (await print(req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "?")).slice(0, 16);
  if (!(await sql`select vestaboard.door_knock(${place}) as ok`)[0].ok) return no("Too many tries. Wait 15 minutes, then try again.", 429);
  if (await print(given.trim()) !== await print(password)) { await wait(1500); return no("That password is not right.", 401); }
  const token = newToken();
  await sql`insert into vestaboard.door(mark) values (${await mark(password, token)})`;
  await sql`delete from vestaboard.door_try where place = ${place}`;
  return say({ data: token });
}

// Flips the board in time with music. begin: holds the automatic messages and reads the board. hit: puts one grid up right away. end: lets the messages go on.
async function song(p: Record<string, any>) {
  if (!secret("VESTABOARDTOKEN")) return no("The access key is not saved yet.");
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
    const r = await vesta(""), grid = r.ok ? findGrid(await r.json().catch(() => null)) : null;
    if (!grid || badGrid(grid)) return no(`The board could not be read (${r.status}).`);
    // A mute that is already on stays as it is. Ours ends by itself, in case the phone goes away in the middle.
    const till = s.muted ? null : (await sql`update vestaboard.config set pause_until = now() + interval '14 minutes', hold_until = greatest(hold_until, now() + interval '14 minutes') where one returning pause_until::text as till`)[0].till;
    const [l] = await sql`select extract(epoch from now() - max(sent_at))::float as ago from vestaboard.outbox where status = 'sent'`;
    if (p.sweep === true) {
      await sql`update vestaboard.song set restore_at = now() + interval '14 minutes' where one`;
      const w = await flips("wave", "gentle");
      if (!w.ok) { await release(till); return no(`The sweep could not be turned on (${w.status}).`); }
    }
    return say({ data: { grid, till, ago: l?.ago ?? null } });
  }
  if (p.do === "hit") {
    if (badGrid(p.grid)) return no("That is not a board.", 400);
    const [s] = await sql`select c.force, (select extract(epoch from now() - max(sent_at))::float from vestaboard.outbox where status = 'sent') as ago from vestaboard.config c`;
    if (tooSoon(s.ago)) return no("Too soon after the last message.");
    const at = Date.now(), post = (forced: boolean) => vesta("", { method: "POST", body: JSON.stringify(forced ? { characters: p.grid, forced } : { characters: p.grid }) });
    let forced = p.forced === true && s.force, r = await post(forced);
    if (r.status === 423 && s.force && !forced) { forced = true; r = await post(true); }
    if (!r.ok) return no(r.status === 423 ? "The board is muted or in quiet hours in Vestaboard's own app." : `Vestaboard answered ${r.status}.`);
    const took = Date.now() - at;
    await sql`insert into vestaboard.outbox(label, source, f, n, status, detail, sent_at) values ('Song', 'remote', ${toText(p.grid)}, '', 'sent', '', now())`;
    return say({ data: { ok: true, forced, took } });
  }
  if (p.do === "end") {
    await release(p.till);
    // The timings the phone worked out, numbers only, so a run can be looked at later.
    const heard = Object.fromEntries(Object.entries(p.heard ?? {}).filter(([k, v]) => /^[a-z]{1,8}$/.test(k) && (v === null || Number.isFinite(v))).slice(0, 8));
    if (Object.keys(heard).length) await sql`update vestaboard.song set heard = ${JSON.stringify(heard)}::text::jsonb || jsonb_build_object('at', now()) where one`;
    return say({ data: { ok: true } });
  }
  return no("Unknown request.", 400);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return no("Not here.", 405);
  try {
    const p = await req.json().catch(() => null);
    if (!p || typeof p !== "object") return no("Unknown request.", 400);
    if (Number.isSafeInteger(p.id)) return new Response(await send(p.id));
    if (p.look) return new Response(await look());
    if (p.flips) return new Response(await setFlips());
    const a = p.args ?? {};
    if (p.call === "board_read") return say({ data: (await sql`select vestaboard.board_read(${String(a.p_key ?? "")}, ${String(a.p_do ?? "state")}, ${a.p_id == null ? null : String(a.p_id)}) as r`)[0].r });

    const password = secret("BOARDPASSWORD");
    if (!password || password.length < 12) return no(password ? "The Board password saved in Supabase is too short. It needs 12 characters or more." : "The Board password is not saved in Supabase yet.", 503);
    if (typeof p.password === "string") return await signIn(req, p.password, password);
    if (typeof p.token !== "string" || !(await sql`select vestaboard.door_open(${await mark(password, p.token)}) as ok`)[0].ok) return no("Sign in again.", 401, "door");
    if (p.song) return await song(p.song);
    const json = JSON.stringify(a.p ?? {});
    if (p.call === "board") return say({ data: (await sql`select vestaboard.board(${String(a.p_do)}, ${json}::text::jsonb) as r`)[0].r });
    if (CALLS.includes(p.call)) return say({ data: (await sql.unsafe(`select vestaboard.${p.call}($1::text::jsonb) as r`, [json]))[0].r });
    return no("Unknown request.", 400);
  } catch (e) {
    // what the database says on purpose is meant to be read; anything else is not
    const code = (e as { code?: string }).code;
    if (code === "P0001" || code === "42501") return no((e as Error).message, code === "42501" ? 403 : 400, code);
    console.error(e);
    return no("Something went wrong. Try again.", 500);
  }
});
