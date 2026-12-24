/* Data shapes and rules, ported unchanged from the single-file app (src.html, Dec 11) so all versions read and write the same records. */
export const str = (v, n = 200) => typeof v === 'string' ? v.slice(0, n) : ''
export const fnum = v => typeof v === 'number' && isFinite(v) && v >= 0 ? v : null
export const https = u => /^https:\/\/[^\s"'<>]+$/i.test(u || '')
export const nid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
export const money = v => '$' + (+v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const num = s => { if (typeof s === 'number') return isFinite(s) && s >= 0 ? Math.round(s * 100) / 100 : NaN; const m = String(s ?? '').replace(/[$,\s]/g, ''); if (m === '') return null; const v = Number(m); return isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : NaN }
export const GRPS = ['family', 'friends', 'other'], GRPN = { family: 'Family', friends: 'Friends', other: 'Other' }
export const gi = p => Math.max(0, GRPS.indexOf(p && p.grp))
export const TAGS = [['santa', 'Santa gift'], ['white', 'White elephant'], ['fav', 'Favorite things']]
const UUIDRE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DOM = /^(?=.{3,60}$)[a-z0-9-]+(\.[a-z0-9-]+)+$/i
const uu = v => typeof v === 'string' && UUIDRE.test(v)
/* birthday (Dec 11): MM-DD, or YYYY-MM-DD when the year is known */
export const bdOk = v => typeof v === 'string' && /^(\d{4}-)?(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v)
/* a birthday's next date on or after today, { days, date, turns }; Feb 29 falls on Feb 28 in other years */
/* a birthday as "Mar 4": works with or without the year (a year made "Invalid Date" on the person page, Jake Dec 16) */
export const bdLabel = bd => bdOk(bd) ? new Date(2000, +bd.slice(-5, -3) - 1, +bd.slice(-2)).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''
export function nextBd(bd, now = new Date()) {
  const t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()), [m, d] = bd.slice(-5).split('-').map(Number), yr = bd.length > 5 ? +bd.slice(0, 4) : 0
  const on = y => { const x = new Date(y, m - 1, d); return x.getMonth() === m - 1 ? x : new Date(y, m, 0) }
  let at = on(t0.getFullYear()); if (at < t0) at = on(t0.getFullYear() + 1)
  return { days: Math.round((at - t0) / 864e5), date: at, turns: yr && at.getFullYear() - yr > 0 ? at.getFullYear() - yr : 0 } }
/* birthdays 0 to 31 days away, soonest first: { p, days, date, turns } */
export const soonBdays = (S, now) => S.people.filter(p => bdOk(p.bd)).map(p => ({ p, ...nextBd(p.bd, now) })).filter(b => b.days <= 31).sort((a, b) => a.days - b.days)
export const fixP = p => p && typeof p === 'object' && typeof p.id === 'string' && typeof p.name === 'string' ? {
  id: p.id.slice(0, 40), name: p.name.slice(0, 40), age: str(p.age, 12), note: str(p.note, 400),
  sizes: { shirt: str(p.sizes?.shirt, 20), pants: str(p.sizes?.pants, 20), shoe: str(p.sizes?.shoe, 20), other: str(p.sizes?.other, 60) },
  grp: GRPS.includes(p.grp) ? p.grp : 'family', pv: p.pv === true, ...(bdOk(p.bd) ? { bd: p.bd } : {}), ...(p.bl === 'y' || p.bl === 'n' ? { bl: p.bl } : {}),
  ...(fnum(p.lim) != null ? { lim: fnum(p.lim) } : {}), ...(uu(p.by) ? { by: p.by } : {}), ...(uu(p.member) ? { member: p.member } : {}),
  ...(Array.isArray(p.hf) && p.hf.some(uu) ? { hf: p.hf.filter(uu).slice(0, 20) } : {}),
  ...(typeof p.pic === 'string' && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]{100,60000}$/.test(p.pic) ? { pic: p.pic } : {})
} : null
/* the site's record shape (a superset of the artifacts'): who can see it (pv, hx), whose it is (mine), live store prices (bp.offers) and a price you found (found) */
function fixBp(b) { if (!b || typeof b !== 'object' || typeof b.q !== 'string' || !b.q.trim() && !(Array.isArray(b.offers) && b.offers.length)) return null
  return { q: b.q.slice(0, 120), label: str(b.label, 140), model: str(b.model, 60), site: typeof b.site === 'string' && DOM.test(b.site) ? b.site.toLowerCase() : '', conf: ['high', 'medium', 'low'].includes(b.conf) ? b.conf : '', note: str(b.note, 240), at: typeof b.at === 'number' ? b.at : 0,
    offers: Array.isArray(b.offers) ? b.offers.filter(o => o && typeof o === 'object' && https(o.url) && typeof o.price === 'number').slice(0, 6).map(o => ({ store: str(o.store, 60), price: o.price, url: String(o.url).slice(0, 500), seller: str(o.seller, 60), legit: ['authorized', 'marketplace', 'unknown'].includes(o.legit) ? o.legit : 'unknown', stock: typeof o.stock === 'boolean' ? o.stock : null, likely: o.likely === true, warn: o.warn === true, unchecked: o.unchecked === true, similar: o.similar === true, unknown: o.unknown === true, used: o.used === true, note: str(o.note, 160) })) : null,
    /* no exact match (Dec 17): product names to try, and whether the name is too general for exact prices */
    titles: Array.isArray(b.titles) ? b.titles.filter(t => typeof t === 'string' && t.trim()).slice(0, 5).map(t => t.trim().slice(0, 100)) : [], generic: b.generic === true,
    /* the cheapest price any check has found, kept across Check again with the day it was found (Jake, Dec 11) */
    low: b.low && typeof b.low.price === 'number' && b.low.price > 0 && https(b.low.url) ? { price: b.low.price, store: str(b.low.store, 60), url: String(b.low.url).slice(0, 500), seller: str(b.low.seller, 60), legit: ['authorized', 'marketplace', 'unknown'].includes(b.low.legit) ? b.low.legit : 'unknown', unchecked: b.low.unchecked === true, at: typeof b.low.at === 'number' ? b.low.at : 0 } : null } }
export { fixBp }
const fixFound = f => f && typeof f === 'object' && typeof f.price === 'number' && f.price >= 0 ? { price: f.price, store: str(f.store, 80), url: https(f.url) ? str(f.url, 500) : '', at: typeof f.at === 'number' ? f.at : 0 } : null
const fixWt = w => w && typeof w === 'object' ? { p: fnum(w.p), at: typeof w.at === 'number' ? w.at : 0, miss: w.miss === true, d: w.d && typeof w.d === 'object' && fnum(w.d.price) != null ? { price: w.d.price, at: typeof w.d.at === 'number' ? w.d.at : 0, store: str(w.d.store, 80) } : null } : null
export const fixI = (id, o) => {
  if (!o || typeof o !== 'object' || typeof o.name !== 'string') return null; const got = {}
  if (o.got && typeof o.got === 'object') for (const k of Object.keys(o.got)) { const g = o.got[k]; if (g && typeof g === 'object') got[k] = { price: fnum(g.price), store: str(g.store, 80), what: str(g.what, 140), at: typeof g.at === 'number' ? g.at : 0, rc: !!g.rc } }
  return {
    id, name: o.name.slice(0, 140), brand: str(o.brand, 60), color: str(o.color, 40), price: fnum(o.price), store: str(o.store, 80), url: https(o.url) ? str(o.url, 500) : '', note: str(o.note, 1000), size: str(o.size, 40), cat: str(o.cat, 30),
    for: Array.isArray(o.for) ? o.for.filter(x => typeof x === 'string').slice(0, 30) : [], mode: o.mode === 'each' ? 'each' : 'shared', d: o.d === 'wont' && !Object.keys(got).length ? 'wont' : 'will', got, t: typeof o.t === 'number' ? o.t : 0,
    gone: typeof o.gone === 'number' && o.gone ? o.gone : 0, car: o.car === true, cc: o.cc === true,
    gb: typeof o.gb === 'string' ? o.gb.slice(0, 40) : '', bp: fixBp(o.bp), pv: o.pv === true, hx: Array.isArray(o.hx) ? o.hx.filter(uu).slice(0, 20) : [], mine: o.mine !== false, star: o.star === true,
    /* who can see it (Dec 23): vs 'list' (the list's usual rule), 'all' or 'some' (only st); ad = 18 and over only; cb = who added it */
    vs: o.vs === 'all' || o.vs === 'some' ? o.vs : 'list', st: Array.isArray(o.st) ? o.st.filter(uu).slice(0, 40) : [], ad: o.ad === true, ...(uu(o.cb) ? { cb: o.cb } : {}), ...(typeof o.n18 === 'string' && o.n18 ? { n18: o.n18.slice(0, 60) } : {}), ...(uu(o.adb) ? { adb: o.adb } : {}),
    ph: typeof o.ph === 'number' && o.ph > 0 ? o.ph : 0, gph: typeof o.gph === 'number' && o.gph > 0 ? o.gph : 0, tags: Array.isArray(o.tags) ? TAGS.filter(t => o.tags.includes(t[0])).map(t => t[0]) : [], found: fixFound(o.found),
    wt: fixWt(o.wt), lt: typeof o.lt === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(o.lt) ? o.lt : '', lb: uu(o.lb) ? o.lb : '', lk: fixLk(o.lk), ...(o.ab ? { ab: str(o.ab, 40) } : {})
  }
}
export const fixS = o => { const s = { people: [], tax: null, items: {} }; if (!o || typeof o !== 'object') return s; if (Array.isArray(o.people)) s.people = o.people.map(fixP).filter(Boolean); s.tax = fnum(o.tax); const ss = fixSS(o.ss); if (ss) s.ss = ss; if (o.items && typeof o.items === 'object') for (const id of Object.keys(o.items)) { const it = fixI(id, o.items[id]); if (it) s.items[id] = it } return s }

/* rows: one per present per person it counts for (Each gets one splits it) */
export const PM = S => Object.fromEntries(S.people.map(p => [p.id, p]))
export const vf = (it, pm) => it.for.filter(id => pm[id])
export const keysOf = (it, pm) => { const f = vf(it, pm); return f.length > 1 && it.mode === 'each' ? f : ['_'] }
/* Save for later (Jake, Dec 10-11): lt is the month a present comes back (YYYY-MM). Until then it is off the list and the totals. */
export const ym = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')
export const away = (it, now = ym()) => !!it.lt && it.lt > now
/* One person's copy of a Gifts for everyone present saved for later (coordinator, Dec 16): lk[person] is its month; the other copies stay. */
const MRE = /^\d{4}-(0[1-9]|1[0-2])$/
function fixLk(o) { const r = {}; if (o && typeof o === 'object') for (const k of Object.keys(o).slice(0, 30)) if (typeof o[k] === 'string' && MRE.test(o[k])) r[k] = o[k]; return r }
export const awayK = (it, k, now = ym()) => k !== '_' && (it.lk[k] || '') > now
export const live = S => { const now = ym(); return Object.values(S.items).filter(it => !it.gone && !away(it, now)).sort((a, b) => a.t - b.t || a.id.localeCompare(b.id)) }
export const rank = it => it.star ? 0 : it.tags.includes('santa') ? 1 : 2
export function rowsFor(S, sec, pm) {
  const out = []; for (const it of live(S)) {
    const f = vf(it, pm)
    if (sec === '_none') { if (!f.length) out.push({ it, key: '_' }) }
    else if (sec === '_shared') { if (f.length > 1 && it.mode !== 'each') out.push({ it, key: '_' }) }
    else if (f.includes(sec)) { if (f.length === 1) out.push({ it, key: '_' }); else if (it.mode === 'each' && !awayK(it, sec)) out.push({ it, key: sec }) }
  } return out.sort((a, b) => rank(a.it) - rank(b.it))
}
export const allRows = (S, pm) => live(S).flatMap(it => keysOf(it, pm).filter(key => !awayK(it, key)).map(key => ({ it, key })))
export const paid = (it, key) => { const g = it.got[key]; return g ? (g.price ?? it.price ?? 0) : 0 }
/* Won't buy (restored Dec 12) and the Boys' list car switch: a present marked Won't buy, or the car with its switch off, counts nowhere. */
export const counts = (it, key) => !(it.car && !it.cc) && (!!it.got[key] || it.d !== 'wont')
export function tally(rows) { let spent = 0, plan = 0, will = 0, got = 0; for (const { it, key } of rows) { if (!counts(it, key)) continue; if (it.got[key]) { spent += paid(it, key); got++; will++ } else { plan += it.price || 0; will++ } } return { spent, plan, will, got } }
export const sizeLine = p => { const z = p.sizes, b = []; if (z.shirt) b.push('shirt ' + z.shirt); if (z.pants) b.push('pants ' + z.pants); if (z.shoe) b.push('shoes ' + z.shoe); if (z.other) b.push(z.other); return b.join(' · ') }
export const whoLabel = (f, mode, pm) => { if (!f.length) return 'Not set'; const n = f.map(id => pm[id].name).join(' + '); return f.length > 1 ? n + (mode === 'each' ? ' (each gets one)' : ' (shared)') : n }
export const nameOf = r => r.it.got[r.key]?.what || r.it.name

/* Sorting (Jake, Dec 11): A to Z inside groups picked on the sort button, type by default; Completed purchases A to Z only. */
const KINDS = [
  ['Pants', 'Clothes', /\b(pants|jeans?|sweats|sweatpants|joggers?|chinos?|trousers|leggings|overalls)\b/], ['Shorts', 'Clothes', /\bshorts\b/],
  ['Shoes', 'Shoes', /\b(shoes?|boots?|sneakers?|slides|sandals?|slippers?|cleats|trainers|loafers|clogs|crocs|uggs?)\b/],
  ['Jackets', 'Clothes', /\b(jackets?|coats?|vests?|parkas?|puffers?|anoraks?|windbreakers?|shackets?)\b/],
  ['Sweaters and hoodies', 'Clothes', /\b(hood(ie|y)s?|sweatshirts?|crew ?necks?|quarter[- ]?zips?|1\/4[- ]?zips?|half[- ]?zips?|sweaters?|cardigans?|fleeces?|pullovers?)\b/],
  ['Shirts', 'Clothes', /\b(t-?shirts?|tees?|shirts?|long ?sleeves?|polos?|henleys?|flannels?|jerseys?|tank ?tops?|waffles?)\b/],
  ['Hats', 'Clothes', /\b(hats?|beanies?|caps?|snapbacks?)\b/], ['Socks and underwear', 'Clothes', /\b(socks?|boxers?|briefs|underwear|pajamas?|pjs)\b/],
  ['Fragrance', 'Personal care', /\b(cologne|perfume|parfum|eau de|edp|edt|fragrances?|body spray)\b/],
  ['Grooming', 'Personal care', /\b(razors?|trimmers?|shavers?|shampoo|conditioner|lotion|skin ?care|deodorant|beard|face wash|moisturi[sz]er|lip ?balm|toothbrush|serum|cleanser|hair)\b/],
  ['Headphones and speakers', 'Electronics', /\b(air ?pods|headphones?|earbuds?|beats|speakers?|soundbar)\b/], ['Phones and tablets', 'Electronics', /\b(iphones?|ipads?|phones?|tablets?|kindles?)\b/],
  ['Gaming', 'Electronics', /\b(ps[45]|playstation|xbox|nintendo|switch|controllers?|video games?|gaming)\b/],
  ['Computers and gadgets', 'Electronics', /\b(laptops?|mac ?book|monitors?|keyboards?|mouse|computers?|chargers?|cables?|smart ?watch|apple watch|cameras?|drones?)\b/],
  ['Sports gear', 'Sports and outdoors', /\b(balls?|helmets?|bats?|golf|skis?|snowboards?|skateboards?|bikes?|fishing|dumbbells?|weights|gloves?|yoga|tents?|hunting)\b/],
  ['Watches and jewelry', 'Accessories', /\b(watch(es)?|necklaces?|bracelets?|rings?|chains?|earrings?)\b/], ['Bags and wallets', 'Accessories', /\b(bags?|backpacks?|wallets?|belts?|sunglasses|scarf|scarves|duffel)\b/],
  ['Toys and games', 'Toys and games', /\b(lego|toys?|puzzles?|board games?|card games?|plush)\b/], ['Books', 'Books and media', /\b(books?|novels?|vinyl|movies?)\b/],
  ['Gift cards', 'Gift cards', /\bgift ?cards?\b/], ['Home', 'Home', /\b(blankets?|pillows?|mugs?|candles?|lamps?|bedding|towels?|tumblers?|water bottles?)\b/],
  /* Shoes named only by brand or model (Jake, Dec 11: "New Balance 480 Castlerock (BB480LEC)"), checked last so a Nike hoodie stays a hoodie */
  ['Shoes', 'Shoes', /\b(new balance|air (max|force)|jordans?|dunks?|yeezys?|vans|converse|chuck taylors?|hokas?|asics|on cloud\w*|ultraboost|sambas?|gazelles?|birkenstocks?|blundstones?|dr\.? ?martens|timberlands?|allbirds|brooks (ghost|glycerin|adrenaline))\b|\b(bb|ml|mr|wl|ws|gc|pc|ct|mt|u|m|w)\d{3,4}[a-z]{0,5}\b/]]
export const SORTS = { type: ['Type', 'Clothes, electronics, personal care'], cat: ['Category', 'Shirts, pants, shoes'], price: ['Price', 'Low to high'] }
const kind = n => { const s = String(n || '').toLowerCase(); for (const k of KINDS) if (k[2].test(s)) return k; return ['Other', 'Other'] }
/* A category picked on the card (it.cat, Dec 11) wins over the guess from the name, in both group sorts. */
export const TYPES = [...new Set(KINDS.map(k => k[1])), 'Other']
export const typeOf = it => it.cat || kind(it.name)[1]
export const ab = (a, b) => String(a).localeCompare(String(b), undefined, { sensitivity: 'base', numeric: true })
export const grpOf = (m, r) => r.it.cat && m !== 'price' ? r.it.cat : m === 'type' ? kind(nameOf(r))[1] : m === 'cat' ? kind(nameOf(r))[0] : ''
export const az = rows => [...rows].sort((x, y) => ab(nameOf(x), nameOf(y)))
/* [[group, rows]], price mode is one unnamed group */
export function grouped(rows, m) {
  const pr = r => r.it.got[r.key] ? paid(r.it, r.key) : r.it.price
  const o = [...rows].sort((a, b) => {
    if (m === 'price') { const x = +pr(a) || 0, y = +pr(b) || 0; if ((x > 0) !== (y > 0)) return x > 0 ? -1 : 1; if (x !== y) return x - y }
    else { const ga = grpOf(m, a), gb = grpOf(m, b); if (ga !== gb) return ga === 'Other' ? 1 : gb === 'Other' ? -1 : ab(ga, gb) }
    return ab(nameOf(a), nameOf(b))
  })
  if (m === 'price') return [['', o]]
  const gs = []; for (const r of o) { const g = grpOf(m, r); if (!gs.length || gs.at(-1)[0] !== g) gs.push([g, []]); gs.at(-1)[1].push(r) } return gs
}
/* Secret Santa draw on the two artifacts (Dec 11): who's in it (ids) and who drew whom (m, giver id: person id).
   The site keeps its draw on the server instead, where nobody can read the pairs. */
const pid = v => typeof v === 'string' && v.length > 0 && v.length <= 40
export function fixSS(o) { if (!o || typeof o !== 'object' || !Array.isArray(o.ids)) return undefined
  const ids = [...new Set(o.ids.filter(pid))].slice(0, 60), m = {}; if (ids.length < 3) return undefined
  if (o.m && typeof o.m === 'object') for (const k of Object.keys(o.m)) if (ids.includes(k) && ids.includes(o.m[k]) && o.m[k] !== k && !Object.values(m).includes(o.m[k])) m[k] = o.m[k]
  /* each drawer's code (scrambled) and count of wrong codes, kept with the draw so a reload doesn't reset the lock */
  const k = {}, t = {}; if (o.k && typeof o.k === 'object') for (const x of Object.keys(o.k)) if (m[x] && /^[0-9a-f]{8}$/.test(o.k[x])) k[x] = o.k[x]
  if (o.t && typeof o.t === 'object') for (const x of Object.keys(o.t)) if (m[x] && Number.isInteger(o.t[x]) && o.t[x] > 0) t[x] = Math.min(o.t[x], 9)
  return { ids, m, k, t } }
/* a name for this person: never themselves or anyone already drawn, and the second-to-last drawer takes the last person
   when needed, so the last person is never left with only their own name (same rule as the site's ss_draw) */
export function ssPick(ss, me, rnd = Math.random) { const got = Object.values(ss.m), und = ss.ids.filter(i => i !== me && !ss.m[i])
  let pool = ss.ids.filter(i => i !== me && !got.includes(i)); if (und.length === 1 && pool.includes(und[0])) pool = und
  return pool.length ? pool[Math.floor(rnd() * pool.length)] : null }
/* "I bought it here" on the price page copies "Store · $12.34 · link"; pasting it into a Store box fills Store and Price. */
export const pasteBuy = e => { const m = (e.clipboardData?.getData('text') || '').match(/^(.{1,80}?) · \$(\d+(?:\.\d\d)?)(?: · |$)/); if (!m) return
  e.preventDefault(); const f = e.target.form; f.elements.store.value = m[1]; f.elements.price.value = m[2] }
