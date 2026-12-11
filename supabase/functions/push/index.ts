// Checked Twice "push" function: opt-in reminders about presents still to check off (Jake, Dec 10).
// action "key": the public key a browser needs to turn reminders on (made once and kept in private.app_settings).
// action "run": sends whatever is due; only the hourly database job can start it (x-cron token).
// action "test": the app's owner sends the reminder they would get now to their own devices.
// Text uses people's names and counts only, never present names or prices, because lock screens get seen.
// No secrets to add: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
import * as webpush from "jsr:@negrel/webpush@0.5.0";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, "Content-Type": "application/json" } });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const call = async (p_do: string, p_arg: unknown = {}) => {
  const { data, error } = await db.rpc("push_admin", { p_do, p_arg });
  if (error) throw new Error(error.message);
  return data;
};

type Due = { endpoint: string; p256dh: string; auth: string; days: number; open: number; total: number; names: { n: string; c: number }[] };
const s = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
// The countdown is the title (iOS already adds "from Checked Twice"); the body is one of a few
// lines, picked by day so two reminders in a row read differently.
export function title(d: Due): string {
  return d.days <= 0 ? "Merry Christmas" : d.days === 1 ? "1 sleep till Christmas" : `${d.days} sleeps till Christmas`;
}
export function message(d: Due): string {
  if (!d.total) return "Your list is still empty. Add the first present?";
  const who = d.names.map((x) => x.n);
  const top = d.names[0];
  const lines = [
    top ? `${top.n}'s list still has ${s(top.c, "present")} to check off.` : `You still have ${s(d.open, "present")} to check off.`,
    `Santa's checking twice. ${s(d.open, "present")} you added ${d.open === 1 ? "isn't" : "aren't"} marked bought yet.`,
    who.length > 1 ? `Still ${s(d.open, "present")} to tick off for ${who.slice(0, -1).join(", ")} and ${who[who.length - 1]}.` : `The elves counted ${s(d.open, "present")} still to tick off.`,
  ];
  return lines[((d.days % lines.length) + lines.length) % lines.length];
}

let server: webpush.ApplicationServer | null = null;
let publicKey = "";
async function keys() {
  if (server) return;
  const k = await call("keys");
  let v = k?.vapid;
  if (!v) { // first run: make the key pair once; if two runs race, the first one stored wins
    const pair = await webpush.generateVapidKeys({ extractable: true });
    v = (await call("set_vapid", { v: JSON.stringify(await webpush.exportVapidKeys(pair)) }))?.vapid;
  }
  const pair = await webpush.importVapidKeys(JSON.parse(v), { extractable: true });
  publicKey = await webpush.exportApplicationServerKey(pair);
  server = await webpush.ApplicationServer.new({ contactInformation: "https://jacobswensoncoderguy.github.io/checked-twice/", vapidKeys: pair });
}

async function send(list: Due[], test = false) {
  await keys();
  const sent: string[] = [], gone: string[] = [];
  let failed = 0;
  for (const d of list) {
    if (d.total && !d.open && !test) continue; // everything they added is bought: nothing to nudge
    try {
      await server!.subscribe({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } })
        .pushTextMessage(JSON.stringify({ title: title(d), body: message(d) }), { ttl: 6 * 3600 });
      sent.push(d.endpoint);
    } catch (e) {
      const st = (e as webpush.PushMessageError)?.response?.status;
      if (st === 404 || st === 410) gone.push(d.endpoint); else failed++;
    }
  }
  if (sent.length && !test) await call("sent", { endpoints: sent }); // a test doesn't push back the next real reminder
  if (gone.length) await call("gone", { endpoints: gone });
  return { sent: sent.length, gone: gone.length, failed };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  try {
    const { action } = await req.json().catch(() => ({}));
    if (action === "key") { await keys(); return json({ key: publicKey }); }
    if (action === "run") {
      const tok = (await call("keys"))?.push_cron;
      if (!tok || req.headers.get("x-cron") !== tok) return json({ error: "not allowed" }, 403);
      return json(await send((await call("due")) as Due[]));
    }
    if (action === "test") {
      const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      const { data: u } = token.startsWith("ey") ? await db.auth.getUser(token) : { data: null };
      const uid = u?.user?.id;
      if (!uid) return json({ error: "sign in first" }, 401);
      const me = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
      const { data: ok } = await me.rpc("is_app_admin");
      if (!ok) return json({ error: "not allowed" }, 403);
      const list = (await call("due", { user: uid })) as Due[];
      if (!list.length) return json({ sent: 0, none: true });
      return json(await send(list, true));
    }
    return json({ error: "unknown action" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "failed" }, 500);
  }
});
