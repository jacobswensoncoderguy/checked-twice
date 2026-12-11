// Checked Twice "push" function: opt-in reminders about presents still to check off (Jake, Dec 10).
// action "key": the public key a browser needs to turn reminders on (made once and kept in private.app_settings).
// action "run": sends whatever is due; only the hourly database job can start it (x-cron token).
// action "test": the app's owner sends the reminder they would get now to their own devices.
// Birthdays (Dec 11): one alert per person per birthday, from 31 days before, all year (private.bday_due).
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

type Bday = { n: string; days: number; date: string; turns: number | null; h: string; p: string; yr: number };
type Back = { h: string; hn: string; n: number; ids: string[]; ym: number };
type BDue = { endpoint: string; p256dh: string; auth: string; user: string; b: Bday[]; l?: Back[] };
const when = (d: number) => d <= 0 ? "today" : d === 1 ? "tomorrow" : `in ${d} days`;
export function bdayTitle(b: Bday[]): string {
  return b.length === 1 ? `${b[0].n}'s birthday is ${when(b[0].days)}` : `${b.length} birthdays coming up`;
}
export function bdayBody(b: Bday[]): string {
  if (b.length === 1) {
    const x = b[0];
    return `${x.days <= 0 ? "It's" : "It's on"} ${x.date}${x.turns ? `, and ${x.n} turns ${x.turns}` : ""}. Plan their present in Checked Twice.`;
  }
  const l = b.slice(0, 3).map((x) => `${x.n} on ${x.date}`);
  const more = b.length > 3 ? `, plus ${b.length - 3} more` : "";
  return `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}${more}.`;
}

// Saved for later (Dec 11): presents back on a list this month. Never names a present.
export function laterTitle(l: Back[]): string {
  const n = l.reduce((a, x) => a + x.n, 0);
  return l.length === 1 ? `${n === 1 ? "A saved present is" : `${n} saved presents are`} back on ${l[0].hn || "your list"}`
    : `${n} saved presents are back on your lists`;
}
export const laterBody = () => "You saved them for this month. They're back on the list now.";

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

type Sub = { endpoint: string; p256dh: string; auth: string };
// One push; returns "sent", "gone" (the browser dropped this subscription) or "failed".
async function push1(d: Sub, title: string, body: string) {
  try {
    await server!.subscribe({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } })
      .pushTextMessage(JSON.stringify({ title, body }), { ttl: 6 * 3600 });
    return "sent";
  } catch (e) {
    const st = (e as webpush.PushMessageError)?.response?.status;
    return st === 404 || st === 410 ? "gone" : "failed";
  }
}

async function send(list: Due[], bdays: BDue[], test = false) {
  await keys();
  const sent: string[] = [], gone = new Set<string>(), bdone = new Map<string, Bday & { u: string }>();
  let failed = 0, bsent = 0;
  for (const d of list) {
    if (d.total && !d.open && !test) continue; // everything they added is bought: nothing to nudge
    const r = await push1(d, title(d), message(d));
    if (r === "sent") sent.push(d.endpoint); else if (r === "gone") gone.add(d.endpoint); else failed++;
  }
  for (const d of bdays) {
    if (gone.has(d.endpoint)) continue;
    if (d.b.length) {
      const r = await push1(d, bdayTitle(d.b), bdayBody(d.b));
      if (r === "sent") { bsent++; for (const x of d.b) bdone.set(`${d.user}|${x.h}|${x.p}|${x.yr}`, { ...x, u: d.user }); }
      else if (r === "gone") { gone.add(d.endpoint); continue; } else failed++;
    }
    if (d.l?.length) {
      const r = await push1(d, laterTitle(d.l), laterBody());
      if (r === "sent") { bsent++; for (const x of d.l) for (const id of x.ids) bdone.set(`${d.user}|${x.h}|i:${id}|${x.ym}`, { h: x.h, p: "i:" + id, yr: x.ym, u: d.user } as Bday & { u: string }); }
      else if (r === "gone") gone.add(d.endpoint); else failed++;
    }
  }
  if (!test) { // a test doesn't push back the next real reminder or use up a birthday
    if (sent.length) await call("sent", { endpoints: sent });
    if (bdone.size) await call("bday_sent", { rows: [...bdone.values()].map((x) => ({ u: x.u, h: x.h, p: x.p, yr: x.yr })) });
  }
  if (gone.size) await call("gone", { endpoints: [...gone] });
  return { sent: sent.length, birthdays: bsent, gone: gone.size, failed };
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
      return json(await send((await call("due")) as Due[], (await call("bdays")) as BDue[]));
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
      return json(await send(list, (await call("bdays", { user: uid })) as BDue[], true));
    }
    return json({ error: "unknown action" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "failed" }, 500);
  }
});
