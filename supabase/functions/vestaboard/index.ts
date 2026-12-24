// Sends one queued message from vestaboard.outbox to the board. Called only by the database.
import postgres from "npm:postgres@3.4.5";
import { layout, findGrid } from "./layout.js";
const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1 });
const API = "https://cloud.vestaboard.com/";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

Deno.serve(async (req) => {
  const [cfg] = await sql`select * from vestaboard.config`;
  if (!cfg || req.headers.get("x-board-key") !== cfg.key) return new Response("no", { status: 401 });
  const { id } = await req.json();
  const [row] = await sql`update vestaboard.outbox set status='sending' where id=${id} and status='pending' returning *`;
  if (!row) return new Response("nothing to do");
  const done = async (status: string, detail: string) => {
    await sql`update vestaboard.outbox set status=${status}, detail=${detail}, sent_at=now() where id=${id}`;
    return new Response(status);
  };
  try {
    const token = Deno.env.get("VESTABOARD_TOKEN");
    if (!token) return await done("failed", "The access key is not saved yet.");
    const headers = { "X-Vestaboard-Token": token, "Content-Type": "application/json" };
    let { rows, cols } = cfg;
    if (!rows) {
      const r = await fetch(API, { headers });
      if (r.status === 401 || r.status === 403) return await done("failed", "Vestaboard did not accept the access key.");
      const g = r.ok ? findGrid(await r.json()) : null;
      if (!g) return await done("failed", "Could not tell which board this is. Pick Flagship or Note.");
      rows = g.length; cols = g[0].length;
      await sql`update vestaboard.config set rows=${rows}, cols=${cols}`;
    }
    // Vestaboard may drop messages sent less than 15 seconds apart.
    const [last] = await sql`select extract(epoch from now()-max(sent_at))::float as s from vestaboard.outbox where status='sent'`;
    if (last?.s != null && last.s < 16) await wait((16 - last.s) * 1000);
    const characters = layout(rows >= 6 ? row.f : row.n, rows, cols);
    for (let i = 0; ; i++) {
      const r = await fetch(API, { method: "POST", headers, body: JSON.stringify({ characters }) });
      if (r.ok) return await done("sent", "");
      const why = r.status === 423 ? "The board is muted or in quiet hours." : `Vestaboard answered ${r.status}: ${(await r.text()).slice(0, 200)}`;
      if (i === 1 || (r.status !== 429 && r.status < 500)) return await done("failed", why);
      await wait(16000);
    }
  } catch (e) {
    return await done("failed", String(e).slice(0, 200));
  }
});
