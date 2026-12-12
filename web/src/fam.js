/* The Boys' Gift Checklist on the shared code (M3). Its built-in list (catalog) and its saved changes (db 'list', 'purchases')
   become ordinary people and presents once, the first time the new page opens. The old records stay as they are. */
import CAT from 'famcat'

export const NAMES = CAT.NAMES, BOYS = Object.keys(CAT.SZ)
/* Boys' list only (restored Dec 12): Need from you, the review notes, help lines, a note per boy and the totals' explanations. Kept with the list, not in the code. */
export const FX = { need: CAT.NEED || [], notes: CAT.NOTES || null, help: CAT.HELP || [], pnote: CAT.PNOTE || {}, tips: CAT.TIPS || null }
const TAX = .06, TAXED = p => Math.round(p * (1 + TAX) * 100) / 100
const amt = s => { const v = parseFloat(String(s ?? '').replace(/[^0-9.]/g, '')); return v > 0 ? v : null }
const https = u => /^https:\/\/[^\s"'<>]+$/i.test(u || '') ? u : ''

/* the old page's saved state: one doc per key, i.<id> (a present's changes), a.<id> (a present someone added), d.<id> (deleted) */
export function unflat(docs) {
  const st = { added: [], del: {} }
  for (const v of docs) { if (!v || typeof v.k !== 'string' || typeof v.v !== 'string') continue; let o; try { o = JSON.parse(v.v) } catch (e) { continue }
    const t = v.k.slice(0, 2), k = v.k.slice(2); if (t === 'i.') st[k] = o; else if (t === 'a.' && o && o.id) st.added.push(o); else if (t === 'd.') st.del[k] = o }
  st.added.sort((x, y) => (x.n || 0) - (y.n || 0)); return st
}

export function build(st, PUR) {
  const s = id => st[id] || {}, all = BOYS
  const whoOf = (boy, id) => { const dw = CAT.DEFW[id], stale = !!(dw && dw.at && !(s(id).who?.at >= dw.at)), w = stale ? null : s(id).who, b = stale ? null : s(id).b, home = all.includes(boy) ? boy : undefined
    if (w && Array.isArray(w.boys)) return { boys: all.filter(x => w.boys.includes(x)), mode: w.mode === 'each' ? 'each' : 'shared', home: w.home || home }
    if (b) return b === 'a' ? { boys: all, mode: 'shared' } : b === 'x' ? { boys: [], mode: 'shared' } : { boys: [b], mode: 'shared' }
    if (dw) return { home, ...dw }
    return boy === 'a' ? { boys: all, mode: 'shared' } : boy === 'x' ? { boys: [], mode: 'shared' } : { boys: [boy], mode: 'shared', home } }
  const lb = id => { const a = s(id).buy, p = PUR[id]; return a && p && typeof p.at === 'number' && p.at > (typeof a.at === 'number' ? a.at : 0) ? p : a || p || null }
  const gb = id => { const a = lb(id), base = PUR[id] || CAT.DEF_BUY[id] || null; return a ? (typeof a.price !== 'number' && typeof base?.price === 'number' ? { ...a, price: base.price } : a) : base }
  const isGot = id => s(id).c !== undefined ? !!s(id).c : !!(PUR[id] || CAT.DEF_BUY[id])
  const gone = id => { const d = st.del[id]; return d === -1 ? -1 : d ? (typeof d === 'number' && d > 0 ? d : 1) : 0 }
  const base = (id, w) => ({ for: w.boys, mode: w.boys.length > 1 && w.mode === 'each' ? 'each' : 'shared', star: s(id).star === true, tags: Array.isArray(s(id).tags) ? s(id).tags : [], gb: typeof s(id).gb === 'string' ? s(id).gb : '', size: typeof s(id).s === 'string' ? s(id).s : '' })
  const items = {}
  CAT.S.forEach((r, i) => {
    const [boy, id, name, stat, b, k, n, f, , p] = r; if (gone(id) === -1) return
    const w = whoOf(boy, id), it = { name, price: p || null, store: b ? String(b[0] || '') : '', url: b ? https(b[4]) : '', t: i + 1, ...base(id, w) }
    it.note = [stat === 'need' ? 'Need info first.' : '', n, f, ...(r[10] || []).map(m => m[0] + ': ' + m[1])].filter(Boolean).join('\n')
    const offers = [b && { store: String(b[0] || ''), price: amt(b[1]), url: https(b[4]), legit: /marketplace/i.test(b[3] || '') ? 'marketplace' : 'unknown', note: [b[2], b[3]].filter(Boolean).join(' · ') },
      k && { store: String(k[0] || ''), price: amt(k[1]), url: https(k[3]), legit: 'unknown', note: String(k[2] || '') }].filter(o => o && o.price && o.url)
    if (offers.length) it.bp = { q: name, offers, at: 0 }
    const paid = rid => { const g = gb(rid); return { price: g ? (typeof g.price === 'number' ? g.price : 0) : p || 0, store: g?.store || '', what: g?.what || '', at: 0 } }
    it.got = {}
    if (it.mode === 'each') { const home = w.boys.includes(w.home) ? w.home : w.boys[0]
      it.for = w.boys.filter(x => x === home || gone(id + '@' + x) !== -1 && !gone(id + '@' + x))
      for (const x of it.for) { const rid = x === home ? id : id + '@' + x; if (isGot(rid)) it.got[x] = paid(rid) } }
    else if (isGot(id)) it.got._ = paid(id)
    const wont = (s(id).d || (stat === 'hold' || stat === 'risk' || id === 'f18' ? 'wont' : 'will')) === 'wont'
    it.d = wont && !Object.keys(it.got).length ? 'wont' : 'will'; it.gone = gone(id); items[id] = it
  })
  /* bought on Dec 5, at the price paid with tax (the receipts: Cotton On $148.49, Sephora $139.92, American Eagle $98.52) */
  const PAID = { hb2: 139.92, xb3: 21.31 }, PRE = { hb3: 1 } /* the car: no tax */
  CAT.B.forEach(([boy, id, name, store, pre, note], i) => {
    if (gone(id) === -1) return; const w = whoOf(boy, id), g = lb(id), price = PAID[id] ?? (PRE[id] ? pre : TAXED(pre))
    items[id] = { name, price, store, url: '', note, t: 100 + i, ...base(id, w), mode: 'shared', got: s(id).ub ? {} : { _: { price: typeof g?.price === 'number' ? g.price : price, store: g?.store || store, what: g?.what || '', at: 0 } },
      gone: gone(id), ...(id === 'hb3' ? { car: true, cc: !!st.car } : {}) }
  })
  st.added.forEach((x, i) => {
    const id = x.id; if (typeof id !== 'string' || gone(id) === -1) return; const w = whoOf(x.boy, id), g = lb(id)
    const got = s(id).c !== undefined ? !!s(id).c : x.status === 'bought'
    items[id] = { name: String(x.name || ''), price: typeof x.price === 'number' ? x.price : null, store: String(x.store || ''), url: https(x.url), note: String(x.note || ''), t: 200 + i, ...base(id, w),
      got: got ? { _: { price: typeof g?.price === 'number' ? g.price : x.price || 0, store: g?.store || String(x.store || ''), what: g?.what || '', at: 0 } } : {}, d: x.status === 'wont' && !got ? 'wont' : 'will', gone: gone(id) }
  })
  const people = BOYS.map(id => ({ id, name: NAMES[id], sizes: { shirt: CAT.SZ[id].shirt || '', pants: CAT.SZ[id].pants || '', shoe: CAT.SZ[id].shoe || '', other: '' }, grp: 'family' }))
  return { people, tax: TAX * 100, items }
}

/* each person's private list (data/users/<id>/lists/private) moves to their own part of the new list, still only theirs */
export function buildPv(docs) {
  const people = [], items = {}
  for (const v of docs) { if (!v || typeof v.v !== 'string') continue; let o; try { o = JSON.parse(v.v) } catch (e) { continue } if (!o || typeof o.id !== 'string') continue
    if (v.k === 'p') people.push({ id: 'pv' + o.id, name: String(o.name || ''), pv: true, grp: 'family', at: o.at || 0 })
    else if (v.k === 'i') items[o.id] = { name: String(o.name || ''), price: typeof o.price === 'number' ? o.price : null, store: String(o.store || ''), url: https(o.url), note: String(o.note || ''), for: ['pv' + o.p], mode: 'shared', pv: true, t: o.at || 0,
      got: o.c ? { _: { price: typeof o.price === 'number' ? o.price : 0, store: String(o.store || ''), what: '', at: 0 } } : {} } }
  people.sort((a, b) => a.at - b.at); return { people, items }
}

/* Ask Claude (family only): the same request the old page sent, as an artifact comment */
export function askText(it, who, size) {
  const x = it.found
  return `Find best price for: ${it.name}\nFor: ${who}${size ? '\nSize: ' + size : ''}\nCurrent: ${it.price > 0 ? '$' + it.price.toFixed(2) : 'no price'}${(x?.store || it.store) ? ' at ' + (x?.store || it.store) : ''}${(x?.url || it.url) ? '\nLink: ' + (x?.url || it.url) : ''}\nItem id: ${it.id}\nFind the exact same item at the lowest price that ships to Boise by Dec 24, marketplaces included with seller legitimacy noted. Research only, no buying.`
}
