// Sends one queued message from vestaboard.outbox to the board. Called only by the database.
import postgres from "npm:postgres@3.4.5";
import { layout, findGrid } from "./layout.js";
const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1 });
const API = "https://cloud.vestaboard.com/";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// The secret is VESTABOARD_TOKEN, but a stray space, dash or lowercase in its name should not stop the board.
const flat = (s: string) => s.toUpperCase().replace(/[^A-Z]/g, "");
const names = () => Object.keys(Deno.env.toObject());
const findToken = () => {
  const n = names().find((k) => flat(k) === "VESTABOARDTOKEN" && Deno.env.get(k)?.trim());
  return n && Deno.env.get(n)!.trim();
};
// Names only, never values, and only names that look like ours.
const hint = () => {
  const near = names().filter((k) => /^[A-Za-z _-]{3,40}$/.test(k) && /VEST|BOARD/i.test(k));
  return near.length ? ` Found a secret named ${near.join(", ")}.` : " No secret with a similar name was found.";
};

Deno.serve(async (req) => {
  const [cfg] = await sql`select * from vestaboard.config`;
  if (!cfg || req.headers.get("x-board-key") !== cfg.key) return new Response("no", { status: 401 });
  const { id, transition } = await req.json();
  // How the flaps move: {"transition":"read"}, or {"transition":{"transition":"classic","transitionSpeed":"fast"}} to change it. No message goes up.
  if (transition) {
    const token = findToken();
    if (!token) return new Response("no key", { status: 500 });
    const headers = { "X-Vestaboard-Token": token, "Content-Type": "application/json" };
    const r = await fetch(API + "transition", transition === "read" ? { headers } : { method: "PUT", headers, body: JSON.stringify(transition) });
    return new Response(await r.text(), { status: r.status });
  }
  const [row] = await sql`update vestaboard.outbox set status='sending' where id=${id} and status='pending' returning *`;
  if (!row) return new Response("nothing to do");
  const done = async (status: string, detail: string) => {
    await sql`update vestaboard.outbox set status=${status}, detail=${detail}, sent_at=now() where id=${id}`;
    return new Response(status);
  };
  try {
    const token = findToken();
    if (!token) return await done("failed", "The access key is not saved yet." + hint());
    const headers = { "X-Vestaboard-Token": token, "Content-Type": "application/json" };
    let { rows, cols } = cfg;
    if (!rows) {
      const r = await fetch(API, { headers });
      if (r.status === 401 || r.status === 403) return await done("failed", "Vestaboard did not accept the access key.");
      // A brand new board has no message to measure, so use the Flagship's size and save nothing until one can be read.
      const g = r.ok ? findGrid(await r.json().catch(() => null)) : null;
      rows = g?.length ?? 6; cols = g?.[0].length ?? 22;
      if (g) await sql`update vestaboard.config set rows=${rows}, cols=${cols}`;
    }
    // Vestaboard may drop messages sent less than 15 seconds apart.
    const [last] = await sql`select extract(epoch from now()-max(sent_at))::float as s from vestaboard.outbox where status='sent'`;
    if (last?.s != null && last.s < 16) await wait((16 - last.s) * 1000);
    const characters = layout(rows >= 6 ? row.f : row.n, rows, cols);
    let forced = false;
    for (let i = 0; ; i++) {
      const r = await fetch(API, { method: "POST", headers, body: JSON.stringify(forced ? { characters, forced } : { characters }) });
      if (r.ok) return await done("sent", "");
      // Only after a refusal: forced goes through the mute and quiet hours set in Vestaboard's own app, when the owner asked for that.
      if (r.status === 423 && cfg.force && !forced) { forced = true; i = -1; await wait(2000); continue; }
      const why = r.status === 423 ? "It is muted or in quiet hours in Vestaboard's own app." : `Vestaboard answered ${r.status}: ${(await r.text()).slice(0, 200)}`;
      if (i === 1 || (r.status !== 429 && r.status < 500)) return await done("failed", why);
      await wait(16000);
    }
  } catch (e) {
    return await done("failed", String(e).slice(0, 200));
  }
});
