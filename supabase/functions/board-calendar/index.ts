// Every five minutes: reads the calendar link (secret CALENDAR_URL) and stores the next week of events for the board's reminders.
// Called only by the database. The link and the events never go in this repo or in a reply.
import postgres from "npm:postgres@3.4.5";
import ICAL from "npm:ical.js@2.2.1";
import { events } from "./events.js";
const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1 });

Deno.serve(async (req) => {
  const [cfg] = await sql`select key from vestaboard.config`;
  if (!cfg || req.headers.get("x-board-key") !== cfg.key) return new Response("no", { status: 401 });
  const note = async (error: string) => {
    await sql`update vestaboard.cal set error=${error}, checked_at=now()`;
    return new Response(error || "ok");
  };
  try {
    const url = (Deno.env.get("CALENDAR_URL") || "").trim().replace(/^webcal:/i, "https:");
    if (!url) return await note("The calendar link is not saved yet.");
    if (!url.startsWith("https://")) return await note("The calendar link does not look right.");
    const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
    const text = r.ok ? await r.text() : "";
    if (!text.startsWith("BEGIN:VCALENDAR")) return await note(`The calendar link did not open (${r.status}). It may have been reset.`);
    const now = Date.now(), list = events(ICAL, text, now, now + 7 * 864e5);
    await sql`select vestaboard.cal_store(${JSON.stringify(list)}::text::jsonb)`;
    return await note("");
  } catch (e) {
    return await note(String((e as Error)?.name || "error").slice(0, 60) + " while reading the calendar.");
  }
});
