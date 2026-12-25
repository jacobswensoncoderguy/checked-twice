// Reads what the board is showing right now and saves it for the app. Called only by the database. Never sends anything.
import postgres from "npm:postgres@3.4.5";
import { toText, findGrid } from "./read.js";
const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1 });

const token = () => {
  const n = Object.keys(Deno.env.toObject()).find((k) => k.toUpperCase().replace(/[^A-Z]/g, "") === "VESTABOARDTOKEN" && Deno.env.get(k)?.trim());
  return n && Deno.env.get(n)!.trim();
};

Deno.serve(async (req) => {
  const [cfg] = await sql`select key from vestaboard.config`;
  if (!cfg || req.headers.get("x-board-key") !== cfg.key) return new Response("no", { status: 401 });
  const t = token();
  if (!t) return new Response("no access key");
  const at = new Date();
  const r = await fetch("https://cloud.vestaboard.com/", { headers: { "X-Vestaboard-Token": t }, signal: AbortSignal.timeout(15000) }).catch(() => null);
  const g = r?.ok ? findGrid(await r.json().catch(() => null)) : null;
  if (!g) return new Response(`nothing read (${r?.status ?? "no answer"})`);
  const f = toText(g);
  try {
    await sql`update vestaboard.config set live = jsonb_build_object('f', ${f}::text, 'at', ${at}::timestamptz)`;
  } catch {
    return new Response("read, not saved: " + f);
  }
  return new Response("saved");
});
