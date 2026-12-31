// Spoken commands for the board. Returns what vestaboard.voice() should do,
// or null when the words are a message or a question. Whole sentences only, so "pause the movie at eight" is still a message.
const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const N = `(?:\\d+(?:\\.\\d+)?|(?:${ONES.join("|")}|${Object.keys(TENS).join("|")}|a|an|hundred|and| )+?)`;
const FEEDS = { news: "news|good news|headlines?|news feed", trivia: "trivia|trivia questions?", facts: "facts?|fun facts?", sayings: "sayings?|quotes?", chime: "chimes?|hourly chimes?|clock|hourly clock" };
const feed = (s) => Object.keys(FEEDS).find((k) => new RegExp(`^(?:${FEEDS[k]})$`).test(s));
const ANY = Object.values(FEEDS).join("|");

function number(s) {
  s = s.trim();
  if (/^\d/.test(s)) return Number(s);
  let n = 0;
  for (const w of s.split(/ +/)) {
    if (w === "a" || w === "an") n += 1; else if (w === "and") continue;
    else if (w === "hundred") n = (n || 1) * 100;
    else if (w in TENS) n += TENS[w]; else if (ONES.includes(w)) n += ONES.indexOf(w); else return NaN;
  }
  return n;
}

// "90 minutes", "an hour and a half", "2 hours and 15 minutes", or Alexa's own "PT1H30M"
export function minutes(s) {
  const iso = s.match(/^p(?:(\d+)d)?(?:t(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?)?$/i);
  if (iso && s.length > 2) return (iso[1] ?? 0) * 1440 + (iso[2] ?? 0) * 60 + Number(iso[3] ?? 0) + (iso[4] ?? 0) / 60;
  s = s.replace(/-/g, " ").trim();
  if (/^(a )?half (an |a )?hour$/.test(s)) return 30;
  if (/^(a |one )?quarter (of an )?hour$/.test(s)) return 15;
  if (s === "hour") return 60;
  let m = s.match(new RegExp(`^(${N}) (?:and a half hours?|hours? and a half)$`));
  if (m) return number(m[1]) * 60 + 30;
  m = s.match(new RegExp(`^(${N}) ?(?:hours?|hrs?)(?:(?: and)? (${N}) ?(?:minutes?|mins?))?$`));
  if (m) return number(m[1]) * 60 + (m[2] ? number(m[2]) : 0);
  m = s.match(new RegExp(`^(${N}) ?(?:minutes?|mins?)$`));
  if (m) return number(m[1]);
  return /^(a|one) day$/.test(s) ? 1440 : NaN;
}

// "8", "eight thirty", "5:30 pm", "noon", "the morning", or Alexa's "20:00". Answers with every clock time it could mean, as HH:MM.
export function clock(s) {
  s = s.replace(/([ap])\.? ?m\b\.?/g, "$1m").replace(/ o'?clock/, "").trim();
  if (/^(the |tomorrow )?(morning|mo)$|^tomorrow( morning)?$/.test(s)) return ["07:00"];
  if (/^(noon|midday|lunch|lunchtime)$/.test(s)) return ["12:00"];
  if (/^midnight$/.test(s)) return ["00:00"];
  let part = 0;
  s = s.replace(/ ?(am|in the morning)$/, () => ((part = 1), "")).replace(/ ?(pm|in the (afternoon|evening)|tonight|at night)$/, () => ((part = 2), ""));
  let h, m = 0, x = s.match(/^(\d{1,2})(?:[: ](\d\d))?$/);
  const military = !part && /^([01]\d|2[0-3]):\d\d$/.test(s);
  if (x) { h = +x[1]; m = +(x[2] ?? 0); } else {
    x = s.match(new RegExp(`^(${ONES.slice(1, 13).join("|")})(?: (?:oh )?([a-z ]+))?$`));
    if (!x) return null;
    h = ONES.indexOf(x[1]); m = x[2] ? number(x[2]) : 0;
  }
  if (!(m >= 0 && m < 60) || h > 23) return null;
  const hm = (v) => `${String(v).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  if (military || h > 12 || h === 0) return part && h === 0 ? null : [hm(h)];
  if (part) return [hm((h % 12) + (part === 2 ? 12 : 0))];
  return [hm(h % 12), hm((h % 12) + 12)];
}

const BOARD = "(?:the |my |our )?(?:family |vesta ?|message )?board";
const STOP = "(?:pause|mute)";

export function command(value) {
  let s = String(value ?? "").toLowerCase().replace(/[‘’]/g, "'").replace(/[!?,]|\.(?=\s|$)(?<![ap]\.m\.)/g, " ").replace(/\s+/g, " ").trim();
  s = s.replace(/^(?:hey |okay |ok )?(?:please |can you |could you |will you |would you )*(?:to )?/, "").replace(/ (?:please|now|right now)$/, "").trim();
  const on = new RegExp(` (?:up )?on ${BOARD}$`);
  let m;

  // pause
  if ((m = s.match(new RegExp(`^${STOP}(?: ${BOARD}| it| everything)?(?: (.+))?$`)))) {
    const rest = m[1];
    if (!rest || /^(?:until|till|til) (?:i|we) .+$|^(?:forever|indefinitely)$/.test(rest)) return { do: "pause" };
    const more = minutes(rest.match(/^for another (.+)$/)?.[1] ?? rest.match(/^for (.+) more$/)?.[1] ?? "");
    if (more >= 1) return { do: "extend", minutes: Math.round(more) };
    let t = rest.match(/^for (?:the next )?(.+)$/)?.[1] ?? rest;
    if (/^(?:a while|a bit|now|a little while)$/.test(t)) return { do: "pause" };
    const n = minutes(t);
    if (n >= 1) return { do: "pause", minutes: Math.round(n) };
    if ((t = rest.match(/^(?:until|till|til) (.+)$/)?.[1])) { const c = clock(t); if (c) return { do: "pause", until: c }; }
    return s.startsWith("pause") && !/^for|^until/.test(rest) ? null : /^for |^(until|till|til) /.test(rest) ? { do: "unclear" } : null;
  }
  // add time
  if ((m = s.match(/^(?:add|extend|give it)(?: (?:it|the pause|the mute))?(?: by| for)? (?:another )?(.+?)(?: more)?(?: (?:to )?(?:the |my )?(?:pause|mute|it))?$/)) || (m = s.match(/^(.+) more$/)) || (m = s.match(/^another (.+)$/))) {
    const n = minutes(m[1].replace(/ more (?=minutes?|hours?)/, " "));
    if (n >= 1) return { do: "extend", minutes: Math.round(n) };
  }
  if ((m = s.match(new RegExp(`^(${N}) more (minutes?|hours?)$`)))) return { do: "extend", minutes: Math.round(minutes(`${m[1]} ${m[2]}`)) };

  if (new RegExp(`^(?:resume|un ?pause|un ?mute|unsilence|start again|carry on|continue|end the (?:pause|mute)|stop (?:the )?(?:pause|mute|pausing)|turn (?:the )?(?:pause|mute) off|turn off (?:the )?(?:pause|mute)|turn ${BOARD} back on|turn back on)(?: ${BOARD}| it| everything)?$`).test(s)) return { do: "resume" };

  // questions about the board itself
  if (new RegExp(`^(?:status|(?:is|if|whether) (?:(?:${BOARD}|it) (?:is )?(?:still )?(?:paused|muted)|${BOARD} (?:is )?(?:still )?(?:on|running))|(?:how long|when|until when)\\b.*\\b(?:paused?|muted?|resume)\\b.*|how (?:much time|long) is left.*|what(?:'s| is) the status(?: of ${BOARD})?)$`).test(s) && !/\bon ${BOARD}/.test(s)) return { do: "status" };
  if (new RegExp(`^(?:what(?:'s| is| does)|read(?: me)?) (?:(?:showing |up )?on ${BOARD}|${BOARD}(?: say(?:ing)?| showing)?)$`).test(s)) return { do: "read" };
  if (/^(?:help|what can (?:i say|you do)|what are (?:the|your) commands|commands)$/.test(s)) return { do: "help" };

  // feeds on and off
  if ((m = s.match(new RegExp(`^(?:turn|switch) (on|off) (?:the )?(${ANY})$`))) || (m = s.match(new RegExp(`^(?:turn|switch) (?:the )?(${ANY}) (on|off)$`)))) {
    const off = m.includes("off"), id = feed(m.slice(1).find((x) => x !== "on" && x !== "off"));
    return { do: "feed", id, on: !off };
  }
  if ((m = s.match(new RegExp(`^(stop|start) (?:showing )?(?:the )?(${ANY})$`)))) return { do: "feed", id: feed(m[2]), on: m[1] === "start" };
  // borders
  if ((m = s.match(/^(?:(turn|switch) (on|off) (?:the )?borders?|(turn|switch) (?:the )?borders? (on|off)|(start|stop) (?:the |rotating |changing )*borders?)$/))) return { do: "borders", on: /on|start/.test(m[2] ?? m[4] ?? m[5]) };
  // pace
  if ((m = s.match(/^(?:(?:show|put up) (?:something new|a new (?:one|message))|new message|change(?: it| the (?:board|message))?) every (.+)$/))) {
    const n = minutes(/^(half )?(an? )?(hour|minute)$/.test(m[1]) && !/^(half|an?) /.test(m[1]) ? `one ${m[1]}` : m[1]);
    return n > 0 ? { do: "pace", minutes: Math.round(n) } : null;
  }

  // show something now
  const t = s.replace(on, "").replace(/^put (?!up )/, (v) => (on.test(s) ? "show " : v)).replace(/^(?:show(?: us| me)?|put up|display|play|do|give us|give me|post|read(?: us| me)?) (?:the |a |an |some |another |today's |latest |new |next |fun )*/, (v) => (v ? "~" : ""));
  if (/^~?(?:the )?weather(?: (?:forecast|report))?(?: today| for today)?$|^~forecast$/.test(t) || /^(?:what(?:'s| is)|how(?:'s| is)) the (?:weather|forecast)(?: like)?(?: today| outside)?$/.test(s)) return { do: "weather" };
  if (t[0] === "~" && (m = feed(t.slice(1))) && m !== "chime") return { do: "next", id: m };
  if (/^~(?:one|thing|something new|something else|something different|message)$/.test(t) && /new|next|another|else|different/.test(s) || /^(?:next|skip|next one|skip (?:this|it|this one)|something (?:new|else|different)|change it)$/.test(s)) return { do: "next" };
  if (/^~(?:e ?mails?|letters?)$/.test(t)) return { do: "email" };
  if (/^(?:stop|pause) (?:reading )?(?:the )?e ?mails?$/.test(s)) return { do: "email_stop" };
  if (/^(?:(?:go to )?(?:the )?next page|turn the page)$/.test(s)) return { do: "email_next" };
  return null;
}

// Carries out a command and returns the sentence to speak. A forecast can take a few seconds to arrive.
export async function run(sql, cmd) {
  for (let i = 0; i < 10; i++) {
    const [{ out }] = await sql`select vestaboard.voice(${JSON.stringify(cmd)}::text::jsonb) as out`;
    if (out !== null) return out;
    await new Promise((r) => setTimeout(r, 500));
  }
  return "The forecast is slow right now. Ask again in a minute.";
}
