// Reads an iCal feed and returns the timed events in a window, already worded for the board.
// ICAL is passed in so the same file runs in the edge function and in tests.
const DAY = 864e5;
const stamp = (block, name) => {
  const m = block.match(new RegExp(`^${name}[^:\\r\\n]*:(\\d{4})(\\d\\d)(\\d\\d)`, "m"));
  return m ? Date.UTC(+m[1], m[2] - 1, +m[3]) : NaN;
};
// Years of old events are dropped as text, before the slow parse.
export function trim(ics, from) {
  return ics.replace(/\r?\n[ \t]/g, "").replace(/BEGIN:VEVENT[\s\S]*?END:VEVENT\r?\n?/g, (b) => {
    const until = b.match(/^RRULE.*UNTIL=(\d{4})(\d\d)(\d\d)/m);
    if (/^RRULE/m.test(b)) return until && Date.UTC(+until[1], until[2] - 1, +until[3]) < from - 2 * DAY ? "" : b;
    return Math.max(stamp(b, "DTSTART") || 0, stamp(b, "RECURRENCE-ID") || 0) < from - 2 * DAY ? "" : b;
  });
}
// The board has capitals, digits and some punctuation. Everything else is dropped.
export const clean = (t) => (t || "").replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
  .toUpperCase().replace(/[^A-Z0-9 !@#$()+&=;:'"%,./?-]/g, " ").replace(/\s+/g, " ").trim();
export function wrap(t, width, max) {
  const out = [""];
  for (let w of t.split(" ")) {
    while (w.length > width) { if (out.at(-1)) out.push(""); out[out.length - 1] = w.slice(0, width); w = w.slice(width); out.push(""); }
    const joined = (out.at(-1) + " " + w).trim();
    if (joined.length <= width) out[out.length - 1] = joined; else out.push(w);
  }
  return out.filter(Boolean).slice(0, max);
}
const HEALTH = /\b(DR|DOCTOR|DENTIST|DENTAL|ORTHODONTIST|THERAPY|THERAPIST|COUNSEL(ING|OR)|MEDICAL|CLINIC|HOSPITAL|SURGERY|SURGEON|OB|GYN|OBGYN|OB\/GYN|DERMATOLOG\w*|MAMMOGRAM|ULTRASOUND|MRI|BLOOD ?WORK|LABS?|BIOPSY|PHYSICAL|CHECK ?UP|PSYCH\w*|INFUSION|PRESCRIPTION|PHARMACY)\b/;

export function events(ICAL, ics, from, to) {
  const cal = new ICAL.Component(ICAL.parse(trim(ics, from)));
  for (const z of cal.getAllSubcomponents("vtimezone")) ICAL.TimezoneService.register(z);
  const owner = String(cal.getFirstPropertyValue("x-wr-calname") || "").toLowerCase();
  const all = cal.getAllSubcomponents("vevent").map((c) => new ICAL.Event(c, { exceptions: [] }));
  const masters = new Map(all.filter((e) => !e.isRecurrenceException()).map((e) => [e.uid, e]));
  const found = [];
  const add = (e, start) => {
    const at = start.toJSDate().getTime(), c = e.component;
    if (start.isDate || at < from || at > to) return;
    if (/CANCELLED/i.test(c.getFirstPropertyValue("status") || "")) return;
    // Marked private in the calendar means it never reaches the wall.
    if (/PRIVATE|CONFIDENTIAL/i.test(c.getFirstPropertyValue("class") || "")) return;
    const me = c.getAllProperties("attendee").find((a) => String(a.getFirstValue()).toLowerCase() === "mailto:" + owner);
    if (me && /DECLINED/i.test(me.getParameter("partstat") || "")) return;
    const health = HEALTH.test(clean(e.summary)) || HEALTH.test(clean(e.location));
    const title = health ? "APPOINTMENT" : clean(e.summary) || "BUSY";
    const place = health || /https?:/i.test(e.location || "") ? "" : clean((e.location || "").split(/[,\n]/)[0]);
    found.push({ uid: e.uid, at: new Date(at).toISOString(), title: wrap(title, 22, 2).join("|"), place: wrap(place, 22, 1)[0] || "" });
  };
  for (const e of all) {
    if (e.isRecurrenceException()) {
      const m = masters.get(e.uid);
      if (m) m.relateException(e);
      add(e, e.startDate);
    }
  }
  for (const m of masters.values()) {
    if (!m.isRecurring()) { add(m, m.startDate); continue; }
    const it = m.iterator();
    for (let n = it.next(); n && n.toJSDate().getTime() <= to; n = it.next()) {
      if (n.toJSDate().getTime() < from) continue;
      const d = m.getOccurrenceDetails(n);
      if (d.item === m) add(m, d.startDate); // changed occurrences were added above
    }
  }
  return [...new Map(found.map((x) => [x.uid + x.at, x])).values()].sort((a, b) => (a.at < b.at ? -1 : 1));
}
