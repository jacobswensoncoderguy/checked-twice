// "Alexa, ask My Family Board to pause for 90 minutes." Amazon calls this; it carries out the command, or puts the words, or the answer to a question, on the board.
// A request counts only with Amazon's signature and the id of one of the owner's own skills (vestaboard.alexa), so the address needs no key.
// GET /start and /cb are the one approval that points the skills at this address. They work only while vestaboard.alexa.open_until is ahead, and only for an Amazon account that owns the skills.
import postgres from "npm:postgres@3.4.5";
import { verify } from "./verify.js";
import { heard, sort } from "./words.js";
import { command, run } from "./commands.js";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 2, idle_timeout: 20 });
const HERE = "https://buevzytfayuszmxedstv.supabase.co/functions/v1/alexa", BACK = HERE + "/cb";
const MODEL = "claude-haiku-5-5";
const ANSWERS_PER_DAY = 100;
const SPEAK_BY = 6000; // Alexa gives up at about 8 seconds, so a slower answer goes to the board only

const speak = (text: string, reprompt = "") => Response.json({
  version: "1.0",
  response: {
    outputSpeech: { type: "PlainText", text },
    ...(reprompt ? { reprompt: { outputSpeech: { type: "PlainText", text: reprompt } },
      directives: [{ type: "Dialog.ElicitSlot", slotToElicit: "words", updatedIntent: { name: "SayIntent", confirmationStatus: "NONE", slots: { words: { name: "words", confirmationStatus: "NONE" } } } }] } : {}),
    shouldEndSession: !reprompt,
  },
});

// Breaks the words into centered lines and sends them the same way the Board app does. False when they don't fit.
async function show(text: string, label: string) {
  const [r] = await sql`select vestaboard.wrap(btrim(regexp_replace(vestaboard.mail_clean(${text}),'\\s+',' ','g')),22,6) f`;
  if (!r.f?.length) return false;
  const p = { label, f: r.f.join("|"), n: r.f.slice(0, 3).join("|") };
  await sql`select vestaboard.api('text', encode(convert_to(${JSON.stringify(p)},'UTF8'),'base64'))`;
  return true;
}

async function answer(question: string) {
  const key = Deno.env.get("ANTHROPIC_API_KEY")?.trim();
  if (!key) return "I can't answer questions yet. I can still show a message or run the board.";
  const [{ n }] = await sql`select count(*)::int n from vestaboard.outbox where label='Alexa answer' and created_at > now()-interval '1 day'`;
  if (n >= ANSWERS_PER_DAY) return "That's enough questions for today. Ask me again tomorrow.";
  const now = new Date().toLocaleString("en-US", { timeZone: "America/Boise", dateStyle: "full", timeStyle: "short" });
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST", signal: AbortSignal.timeout(45_000),
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: MODEL, max_tokens: 2000, output_config: { effort: "low" },
      system: `You answer questions a family asks out loud at home in Boise, Idaho. It is ${now}. Use US units. Search the web only when the answer can change (weather, scores, news, prices, hours) or you are not sure. If you can't find the answer, say so. Reply with only this JSON: {"say":"one or two short spoken sentences","board":"the answer alone, at most 90 characters, plain letters, numbers and simple punctuation"}`,
      tools: [{ type: "web_search_20260318", name: "web_search", max_uses: 1, user_location: { type: "approximate", city: "Boise", region: "Idaho", country: "US", timezone: "America/Boise" } }],
      messages: [{ role: "user", content: question }],
    }),
  });
  if (!r.ok) throw new Error(`model ${r.status}: ${(await r.text()).slice(0, 200)}`);
  // deno-lint-ignore no-explicit-any
  const text = (await r.json()).content.filter((c: any) => c.type === "text").map((c: any) => c.text).join("");
  const a = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  return (await show(String(a.board), "Alexa answer")) ? String(a.say) : `${a.say} That was too long for the board.`;
}

// ---- the one approval ----
const enc = new TextEncoder();
const b64 = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
const page = (text: string, status = 200) => new Response(text, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
const AGAIN = "Tell Claude, and it will look into why.";

async function approve(url: URL, step: string) {
  const [a] = await sql`select * from vestaboard.alexa where open_until > now()`;
  if (!a) return page("This is closed. Ask Claude to open it again.", 404);
  const mac = async (s: string) => b64(await crypto.subtle.sign("HMAC", await crypto.subtle.importKey("raw", enc.encode(a.secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]), enc.encode(s)));
  if (step === "start") {
    const time = String(Date.now()), state = `${time}~${await mac("state" + time)}`;
    const challenge = b64(await crypto.subtle.digest("SHA-256", enc.encode(await mac("verifier" + state))));
    return Response.redirect("https://www.amazon.com/ap/oa?" + new URLSearchParams({ client_id: a.client_id, scope: "alexa::ask:skills:readwrite", response_type: "code", redirect_uri: BACK, state, code_challenge: challenge, code_challenge_method: "S256" }), 302);
  }
  const log = async (what: string, detail: unknown = "") => { await sql`update vestaboard.alexa set log = log || jsonb_build_array(jsonb_build_object('at', now(), 'what', ${what}::text, 'detail', ${JSON.stringify(detail)}::text::jsonb)) where one`; };
  const state = url.searchParams.get("state") ?? "", [time, sign] = state.split("~"), code = url.searchParams.get("code");
  if (!sign || sign !== await mac("state" + time) || Date.now() - Number(time) > 15 * 60_000) return page("This link is too old. Open the first link again.", 400);
  if (!code) { await log("not approved", url.searchParams.get("error_description") ?? url.searchParams.get("error")); return page("Amazon didn't approve it. " + AGAIN); }
  const t = await (await fetch("https://api.amazon.com/auth/o2/token", { method: "POST", signal: AbortSignal.timeout(20_000), body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: a.client_id, redirect_uri: BACK, code_verifier: await mac("verifier" + state) }) })).json();
  if (!t.access_token) { await log("no permission given", { error: t.error, why: t.error_description }); return page("Amazon approved it but didn't hand over the permission. " + AGAIN); }

  // The permission is used here and forgotten. The only change is where each skill sends what it hears.
  const amazon = (method: string, path: string, body?: unknown, more = {}) => fetch("https://api.amazonalexa.com" + path, { method, signal: AbortSignal.timeout(20_000), headers: { Authorization: `Bearer ${t.access_token}`, "Content-Type": "application/json", Accept: "application/json", ...more }, body: body ? JSON.stringify(body) : undefined });
  let good = 0;
  for (const id of a.skills as string[]) {
    const at = `/v1/skills/${id}/stages/development/manifest`, r = await amazon("GET", at);
    const m = r.ok ? await r.json() : null, custom = m?.manifest?.apis?.custom;
    if (!custom?.endpoint) { await log("could not read a skill", { id, status: r.status }); continue; }
    custom.endpoint.uri = HERE;
    for (const region of Object.values(custom.regions ?? {}) as { endpoint?: { uri?: string } }[]) if (region.endpoint) region.endpoint.uri = HERE;
    const tag = r.headers.get("if-match") ?? r.headers.get("etag");
    const w = await amazon("PUT", at, { manifest: m.manifest }, tag ? { "If-Match": tag } : {});
    let status = w.ok ? "IN_PROGRESS" : `${w.status} ${(await w.text()).slice(0, 300)}`;
    for (let i = 0; i < 15 && status === "IN_PROGRESS"; i++) {
      await new Promise((d) => setTimeout(d, 2000));
      const s = await amazon("GET", `/v1/skills/${id}/status?resource=manifest`);
      status = s.ok ? (await s.json()).manifest?.lastUpdateRequest?.status ?? "IN_PROGRESS" : status;
    }
    // believe the skill itself, not the answer about the change
    const now = status === "SUCCEEDED" ? await (await amazon("GET", at)).json() : null;
    if (now && now.manifest?.apis?.custom?.endpoint?.uri !== HERE) status = "said yes, but nothing changed";
    await log("skill", { id, status });
    if (status === "SUCCEEDED") good++;
  }
  if (good < a.skills.length) return page(`Approved, but ${good} of ${a.skills.length} skills were changed. ` + AGAIN);
  await sql`update vestaboard.alexa set open_until = null where one`;
  return page("Done. Alexa is connected to your board again. You can close this page.");
}

Deno.serve(async (req) => {
  const url = new URL(req.url), step = url.pathname.split("/").pop()!;
  if (req.method === "GET" && (step === "start" || step === "cb")) return await approve(url, step).catch((e) => { console.error(String(e)); return page("Something went wrong. " + AGAIN, 500); });
  if (req.method !== "POST") return new Response("no", { status: 404 });
  const body = await req.text();
  let j;
  try {
    await verify(req.headers.get("signaturecertchainurl") ?? "", req.headers.get("signature-256") ?? "", body);
    j = JSON.parse(body);
    const id = j.context?.System?.application?.applicationId ?? "";
    if (!(await sql`select 1 from vestaboard.alexa where ${id}::text = any(skills)`).length) throw new Error("another skill");
  } catch (e) { console.log("refused", String(e).slice(0, 200)); return new Response("no", { status: 400 }); }

  const { type, intent } = j.request;
  if (type === "SessionEndedRequest") return Response.json({ version: "1.0", response: {} });
  if (type === "LaunchRequest") return speak("What should the board say?", "Tell me the words, ask a question, or say help.");
  if (/Stop|Cancel|NavigateHome/.test(intent?.name)) return speak("Okay.");
  try {
    const words = heard(intent, j.session?.new !== false), cmd = words && command(words);
    if (cmd) return cmd.do === "help" ? speak(await run(sql, cmd), "What should the board say?") : speak(await run(sql, cmd));
    if (/^(Board|Feed)/.test(intent?.name)) return speak("I didn't get that. Say help to hear what I can do.");
  } catch (e) {
    console.error(String(e));
    return speak("The board didn't take that. Try again in a minute.");
  }
  // Amazon wants one slot name per kind of slot, so the catch-all's is "anything".
  const said = sort(intent?.name, intent?.slots?.words?.value ?? intent?.slots?.anything?.value);
  if (!said) return speak("Tell me what to put on the board, or ask me a question.", "What should the board say?");
  if (said.kind === "that") return speak("I can't hear what Alexa told you. Ask me the question instead, and I'll put the answer on the board.", "What's the question?");
  try {
    if (said.kind === "say") return speak((await show(said.text!, "Alexa message")) ? "It's going on the board." : "That's too long for the board. Try about twenty words.");
    const work = answer(said.text!).catch((e) => { console.error(String(e)); return "I couldn't get that answer. Try again in a minute."; });
    // deno-lint-ignore no-explicit-any
    (globalThis as any).EdgeRuntime?.waitUntil(work);
    const late = new Promise<string>((r) => setTimeout(() => r("I'm looking that up. It will be on the board in a moment."), SPEAK_BY));
    return speak(await Promise.race([work, late]));
  } catch (e) {
    console.error(String(e));
    return speak("The board didn't take that. Try again in a minute.");
  }
});
