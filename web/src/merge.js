/* Merge two presents into one (Jake, Dec 24): the rules, apart from the panel in Merge.jsx so they can be tested alone.
   One present is kept and takes the details picked; the other goes to Removed, never deleted, so it can be put back.
   how 'same': one gift entered twice, counted once. how 'both': two gifts given together, prices added up.
   Someone else's wish is always the one kept, and only what its wisher never sees changes on it (bought, favorite, tags). */
import { vf, paid, fnum, https } from './model.js'

const seeKey = it => JSON.stringify([!!it.pv, [...(it.hx || [])].sort(), it.vs || 'list', it.vs === 'some' ? [...(it.st || [])].sort() : [], !!it.ad])
const blank = v => v == null || v === ''
export const bought = it => !!it.got._
/* the name on the card: what was bought, when that was typed */
export const shownName = it => it.got._?.what || it.name
/* one row on the page: a present each person gets one of has a copy per person, so it isn't offered */
export const single = (it, pm) => !it.gone && !it.car && !(it.mode === 'each' && vf(it, pm).length > 1)
/* Why b can't be merged into a: '' when it can. Different viewers would let one present's details reach someone the other is hidden from. */
export function whyNot(a, b, wish) {
  if (wish(a) && wish(b)) return 'Both are wishes, so only the person who made them can change them.'
  if (seeKey(a) !== seeKey(b)) return 'Different people can see this one. Make Who can see it match on both first.'
  return ''
}
const wordsOf = it => new Set([it.brand, it.name].join(' ').toLowerCase().match(/[a-z0-9]{3,}/g) || [])
/* 0 to 1: how much of the shorter name's words the other one has */
export function alike(a, b) { const x = wordsOf(a), y = wordsOf(b), n = Math.min(x.size, y.size); return n ? [...x].filter(w => y.has(w)).length / n : 0 }
/* what a present can be merged with: on the same person's list (or the same people's), or not assigned to anyone yet */
export function choices(S, pm, a, myP, now) {
  const f = vf(a, pm), k = [...f].sort().join()
  if (!single(a, pm) || (myP && f.includes(myP))) return []
  return Object.values(S.items).filter(b => b.id !== a.id && single(b, pm) && !(b.lt && b.lt > now)).filter(b => { const g = vf(b, pm); return !(myP && g.includes(myP)) && (!g.length || !f.length || [...g].sort().join() === k) })
}
/* the details to ask about: both presents have one and they differ */
export const ASK = [['name', 'Name'], ['paid', 'Price paid'], ['price', 'Price'], ['store', 'Store and link'], ['brand', 'Brand or model'], ['color', 'Color'], ['size', 'Size'], ['photo', 'Photo']]
export function asks(a, b, how, wish) {
  const w = wish(a) || wish(b), A = bought(a), B = bought(b), ph = it => !!(it.ph || it.gph)
  return ASK.map(x => x[0]).filter(k => k === 'paid' ? how === 'same' && A && B && (paid(a, '_') !== paid(b, '_') || a.got._.store !== b.got._.store)
    : w || how === 'both' && k !== 'photo' ? false
      : k === 'name' ? shownName(a) !== shownName(b)
        : k === 'price' ? !A && !B && a.price != null && b.price != null && a.price !== b.price
        : k === 'store' ? !!(a.store || a.url) && !!(b.store || b.url) && (a.store !== b.store || a.url !== b.url)
          : k === 'photo' ? ph(a) && ph(b) : !blank(a[k]) && !blank(b[k]) && a[k] !== b[k])
}
const uniq = l => [...new Set(l.filter(Boolean))]
const r2 = v => Math.round(v * 100) / 100
/* Returns { keep, drop, item, photo, receipt }: item is the kept present as it will be; photo and receipt say the file has to be copied
   over from the dropped one. Null when the two can't be merged this way. pick[field] is 'a' (the default) or 'b'. */
export function combine(a, b, { how = 'same', pick = {}, name = '', wish = () => false } = {}) {
  const A = bought(a), B = bought(b), w = wish(a) ? a : wish(b) ? b : null
  if (wish(a) && wish(b) || how === 'both' && (w || A !== B)) return null
  const from = k => pick[k] === 'b' ? b : a
  /* the purchase that stands, and the record it sits on: its receipt photo belongs to that record */
  const buy = A && B ? (how === 'both' ? (b.got._.rc && !a.got._.rc ? b : a) : from('paid')) : A ? a : B ? b : null
  const keep = w || buy || a, drop = keep === a ? b : a, x = JSON.parse(JSON.stringify(keep))
  x.star = a.star || b.star; x.tags = uniq([...a.tags, ...b.tags]); if (a.d !== 'wont' || b.d !== 'wont') x.d = 'will'
  if (buy) x.got = { _: { ...buy.got._ } }
  let receipt = false
  if (w) { if (buy && buy !== w) { const g = x.got._; receipt = !!g.rc; g.price = paid(buy, '_'); if (!g.store) g.store = buy.store } return { keep: keep.id, drop: drop.id, item: x, photo: false, receipt } }
  const one = k => { const v = from(k)[k]; return blank(v) ? (from(k) === a ? b : a)[k] : v }
  x.for = keep.for.length ? keep.for : drop.for; x.mode = keep.for.length ? keep.mode : drop.mode
  x.cat = keep.cat || drop.cat
  const nm = String(name || shownName(from('name'))).trim().slice(0, 140), notes = uniq([a.note, b.note])
  if (how === 'both') {
    const tot = (p, q) => p == null && q == null ? null : r2((p || 0) + (q || 0)), st = l => uniq(l).join(' + ').slice(0, 80)
    x.price = tot(fnum(a.price), fnum(b.price)); x.store = st([a.store, b.store]); x.url = a.url || b.url
    for (const [k, n] of [['brand', 60], ['color', 40], ['size', 40]]) x[k] = uniq([a[k], b[k]]).join(' + ').slice(0, n)
    if (a.url && b.url && a.url !== b.url) notes.push(b.name + ': ' + b.url)
    if (buy) x.got._ = { ...x.got._, price: r2(paid(a, '_') + paid(b, '_')), store: st([a.got._.store, b.got._.store]) }
    x.bp = null; x.found = null; x.wt = null // price checks are for one product
  } else {
    for (const k of ['brand', 'color', 'size', 'price']) x[k] = one(k)
    const s = from('store'), o = s === a ? b : a, q = s.store || s.url ? s : o
    x.store = q.store; x.url = https(q.url) ? q.url : ''; x.wt = q.wt
    x.bp = from('name').bp || (from('name') === a ? b : a).bp; x.found = keep.found || drop.found
  }
  x.name = nm || keep.name; x.note = notes.join('\n').slice(0, 1000)
  if (buy) x.got._.what = '' // the name picked here is what shows on a bought present too
  const has = it => !!it.ph, p = has(from('photo')) ? from('photo') : has(a) ? a : has(b) ? b : null
  return { keep: keep.id, drop: drop.id, item: x, photo: !!p && p !== keep, receipt }
}
