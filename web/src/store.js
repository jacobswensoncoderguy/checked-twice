/* The list's state and saving, ported from src.html. Storage is window.claude.use('db'|'user'): the Claude artifact runtime
   on the two artifacts, ct.js (Supabase) on the site. Same records, same paths, so the new app opens today's lists. */
import { useSyncExternalStore } from 'react'
import { fixP, fixI, fixS, fnum, fixSS, nid } from './model.js'
import { unflat, build, buildPv } from './fam.js'
import { say } from './oops'
/* The Boys' list (family build): one list the owners share at fam/root, plus each person's own private part
   (people and presents marked Only for my eyes) at their own profile, which nobody else can read. */
const FAM = import.meta.env.MODE === 'family'

const sleep = ms => new Promise(r => setTimeout(r, ms))
const clone = o => JSON.parse(JSON.stringify(o))
const SJ = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort((m, n) => m[0] < n[0] ? -1 : 1)) : x)

let st = { S: { people: [], tax: null, items: {} }, mode: null, why: '', ready: false, save: 'ok', toast: null, canUndo: false }
const subs = new Set()
const set = p => { st = { ...st, ...p }; subs.forEach(f => f()) }
export const useApp = () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => st)
export const getS = () => st.S

let UID = 'anon', DB = null, PREF = null, OWN = null, BASE = { prof: '', items: {} }, OBASE = { prof: '', items: {} }
const UNSUB = [], UNDO = [], Q = {}
const LK = () => (FAM ? 'boys-list-v2:' : 'giftlist-share-v1:') + UID
const profOf = S => ({ v: 2, people: S.people, tax: S.tax, ss: S.ss })

let tT = 0
export function toast(msg, undo = false, help = false) { clearTimeout(tT); set({ toast: msg, canUndo: undo && UNDO.length > 0, help }); tT = setTimeout(() => set({ toast: null }), help ? 12000 : 8000) }
/* an error toast: what went wrong, the fix, and Still stuck? Tell us */
export const oopsToast = (e, what) => toast(say(e, what), false, true)
export const hideToast = () => set({ toast: null })

function persist() {
  const S = st.S
  if (st.mode === 'local') { try { localStorage.setItem(LK(), JSON.stringify(S)); set({ save: 'ok' }) } catch (e) { set({ save: 'full' }) } return }
  if (st.mode !== 'cloud') return
  if (!FAM) return saveTo(PREF, BASE, profOf(S), S.items)
  const pv = pvIds(S), sh = {}, ow = {}; for (const id of Object.keys(S.items)) (priv(S.items[id], pv) ? ow : sh)[id] = S.items[id]
  saveTo(PREF, BASE, { v: 2, people: S.people.filter(p => !p.pv), tax: S.tax, ss: S.ss }, sh); saveTo(OWN, OBASE, { v: 2, people: S.people.filter(p => p.pv), tax: null }, ow)
}
const pvIds = S => new Set(S.people.filter(p => p.pv).map(p => p.id)), priv = (it, pv) => !!it && (it.pv || it.for.some(x => pv.has(x)))
function saveTo(ref, base, prof, its) {
  const pj = JSON.stringify(prof); if (pj !== base.prof) { base.prof = pj; put(ref, prof) }
  const items = ref.collection('items'), seen = new Set()
  for (const id of Object.keys(its)) { seen.add(id); const j = JSON.stringify(its[id]); if (base.items[id] !== j) { base.items[id] = j; put(items.doc(id), its[id]) } }
  for (const id of Object.keys(base.items)) if (!seen.has(id)) { delete base.items[id]; put(items.doc(id), null) }
}
function put(ref, data) { const q = Q[ref.path] || (Q[ref.path] = { busy: false, next: undefined }); q.next = data === null ? null : clone(data); if (!q.busy) run(ref, q) }
async function run(ref, q) {
  q.busy = true; set({ save: 'busy' })
  while (q.next !== undefined && st.mode === 'cloud') {
    const d = q.next; q.next = undefined; const go = () => d === null ? ref.delete() : ref.set(d)
    try { await go() } catch (e) {
      const c = e && e.code
      if (c === 'invalid_argument' || c === 'not_granted' || c === 'revoked') { q.busy = false; toLocal('nowrite'); return }
      if (c === 'unavailable') {
        let ok = false; for (const ms of [800, 2000, 5000, 10000]) { await sleep(ms + Math.random() * 500); try { await go(); ok = true; break } catch (e2) { if (e2 && e2.code !== 'unavailable') break } }
        if (!ok) { set({ save: 'err' }); toast("Your last change didn't save yet. You're offline or the connection dropped. It will try again by itself; check your Wi-Fi or signal.", false, true); if (q.next === undefined) q.next = d; q.busy = false; setTimeout(() => { if (!q.busy && q.next !== undefined) run(ref, q) }, 15000); return }
      } else if (c === 'refused') { set({ save: 'ok' }); toast(e.why || "That change wasn't saved: this list doesn't let you change that. Ask whoever runs the list. Showing what is saved.", false, true); window.CT?.hidChanged?.().catch(() => { }) }
      else set({ save: c === 'quota_exceeded' ? 'quota' : 'err' })
    }
  }
  q.busy = false; if (!Object.values(Q).some(x => x.busy) && st.save === 'busy') set({ save: 'ok' })
}
/* the site's lists are shared and live only on the server, so it never falls back to this browser */
const SITE = () => !!window.CT
function toLocal(why) {
  if (st.mode === 'local' || SITE()) return; UNSUB.splice(0).forEach(u => { try { u() } catch (e) { } })
  let S = st.S; try { const prior = localStorage.getItem(LK()); if (prior && !Object.keys(S.items).length && !S.people.length) S = fixS(JSON.parse(prior)) } catch (e) { }
  set({ mode: 'local', why, ready: true, S }); persist(); if (why === 'nowrite') toast("Your account can't save here, so your list is saved in this browser instead.")
}

/* Undo puts back only what your own last change touched (Dec 9). */
function diffOf(b, a) {
  const c = [], cp = v => v === undefined ? undefined : clone(v)
  for (const id of new Set([...Object.keys(b.items), ...Object.keys(a.items)])) if (SJ(b.items[id]) !== SJ(a.items[id])) c.push({ k: 'i', id, b: cp(b.items[id]), a: cp(a.items[id]) })
  const bp = Object.fromEntries(b.people.map((p, i) => [p.id, [p, i]])), ap = Object.fromEntries(a.people.map(p => [p.id, p]))
  for (const id of new Set([...Object.keys(bp), ...Object.keys(ap)])) if (SJ(bp[id]?.[0]) !== SJ(ap[id])) c.push({ k: 'p', id, b: cp(bp[id]?.[0]), a: cp(ap[id]), at: bp[id]?.[1] ?? 0 })
  const bo = b.people.map(p => p.id).join(), ao = a.people.map(p => p.id).join(); if (bo !== ao) c.push({ k: 'o', b: bo, a: ao })
  if (SJ(b.tax) !== SJ(a.tax)) c.push({ k: 't', b: b.tax, a: a.tax }); return c
}
/* join: an earlier step's Undo entry (from lastUndo) that this change joins, so one Undo takes both back; used only while that step is still the newest. */
export const lastUndo = () => UNDO[UNDO.length - 1]
export function mutate(fn, msg, undoable = true, join) {
  if (!st.ready) { toast('Still opening your list…'); return false } if (st.mode === 'cloud' && window.CT?.list?.()?.archived) { toast('This list is archived, so nothing can be changed. Its owner can bring it back from Your lists.'); return false } const before = st.S, S = clone(before); fn(S); if (SJ(S) === SJ(before)) return false
  if (undoable) { const d = diffOf(before, S); if (join && join === lastUndo()) { for (const x of d) { const o = x.k === 'i' && join.find(y => y.k === 'i' && y.id === x.id); if (o) o.a = x.a; else join.push(x) } } else { UNDO.push(d); if (UNDO.length > 30) UNDO.shift() } }
  set({ S }); persist(); if (msg) toast(msg, undoable); return true
}
export function undoLast() {
  const c = UNDO.pop(); if (!c) return; const S = clone(st.S); let kept = 0
  for (const x of c) {
    if (x.k === 'i') { if (SJ(S.items[x.id]) !== SJ(x.a)) { kept++; continue } if (x.b === undefined) delete S.items[x.id]; else S.items[x.id] = x.b }
    else if (x.k === 'p') {
      const i = S.people.findIndex(p => p.id === x.id); if (SJ(i < 0 ? undefined : S.people[i]) !== SJ(x.a)) { kept++; continue }
      if (x.b === undefined) S.people.splice(i, 1); else if (i < 0) S.people.splice(Math.min(x.at, S.people.length), 0, x.b); else S.people[i] = x.b
    } else if (x.k === 'o') { if (S.people.map(p => p.id).join() === x.a) { const o = x.b.split(','); S.people.sort((m, n) => o.indexOf(m.id) - o.indexOf(n.id)) } }
    else if (x.k === 't') { if (SJ(S.tax) !== SJ(x.a)) { kept++; continue } S.tax = x.b }
    else if (x.k === 'f') x.run()
  }
  set({ S }); persist(); if (kept) toast(`Undone. ${kept} change${kept === 1 ? '' : 's'} someone else made since then stayed as they are.`); else hideToast()
}
/* A step outside the list itself (a stored photo) that Undo puts back too. */
export const addUndo = run => { UNDO[UNDO.length - 1]?.push({ k: 'f', run }) }
/* Delete forever can't be undone, so those presents leave Undo too. */
export function dropUndo(ids) { for (let j = UNDO.length - 1; j >= 0; j--) { UNDO[j] = UNDO[j].filter(x => !(x.k === 'i' && ids.includes(x.id))); if (!UNDO[j].length) UNDO.splice(j, 1) } }

/* for photos and receipts: where this list is stored */
export const io = () => ({ mode: st.mode, PREF, UID, root: id => FAM && OWN && priv(st.S.items[id], pvIds(st.S)) ? OWN : PREF })
/* Claude's price checks on the Boys' list (db 'prices', written by Claude when you tap Ask Claude) */
export const clOf = id => st.cl?.[id] || null
export const fam = FAM
export const shared = () => st.mode === 'cloud' && !!window.CT
export const me = () => shared() && window.CT.uid ? window.CT.uid() : ''

function loadLocal(why) { let S = st.S; try { const r = localStorage.getItem(LK()); if (r) S = fixS(JSON.parse(r)) } catch (e) { } set({ mode: 'local', why, ready: true, S }) }
export async function start(seed) {
  if (seed) { set({ mode: 'demo', ready: true, S: fixS(seed) }); return }
  const use = window.claude && window.claude.use
  if (!use) return loadLocal('noclaude')
  const within = (p, ms) => Promise.race([p.catch(() => null), sleep(ms).then(() => null)])
  /* The site answers only once someone has signed in, so it gets no cutoff: time spent on the sign-in screen, or a slow
     connection, must never open a list that saves only in this browser (testers, Dec 24: a sign-in over 15 s did that,
     and what they added never reached their account). While it waits with no sign-in screen up, it says so after 15 s. */
  let db, user
  if (SITE()) { let n = 0; const tk = setInterval(() => { if (st.ready) return clearInterval(tk); if (!document.querySelector('#ctg:not([hidden])') && ++n === 15) set({ why: 'slow' }) }, 1000)
    ;[db, user] = await Promise.all([use('db').catch(() => null), use('user').catch(() => null)]); clearInterval(tk) }
  else [db, user] = await Promise.all([within(use('db'), 15000), within(use('user'), 15000)])
  let id = null, canW = null; if (user) { try { id = await user.id() } catch (e) { } try { canW = await user.can('data.write') } catch (e) { } }
  UID = id && /^[\w.~:@+-]{1,120}$/.test(id) ? id : 'anon'
  if (SITE() && (!db || !id)) return set({ why: 'slow' })
  if (!db || !id || canW === false) return loadLocal(!db || !id ? 'nodb' : 'nowrite')
  set({ mode: 'cloud' }); DB = db; PREF = db.doc('data/users/' + id + '/profile')
  const timer = setTimeout(() => { if (!st.ready) set({ why: 'slow' }) }, 10000)
  const fail = e => { if (st.mode === 'cloud' && !st.ready) { clearTimeout(timer); if (SITE()) return set({ why: 'slow' }); toLocal(e && e.code === 'invalid_argument' ? 'nowrite' : 'nodb') } }
  const R = [{ ref: PREF, base: BASE }]
  if (FAM) { OWN = PREF; PREF = db.doc('fam/root'); R[0].ref = PREF; R.push({ ref: OWN, base: OBASE, own: true, make: () => onceAll(db, ['data/users/' + id + '/lists/private']).then(([q]) => buildPv(q.map(d => d.v))) })
    R[0].make = () => onceAll(db, ['list', 'purchases']).then(([l, p]) => { const PUR = {}; for (const d of p) if (d.v && typeof d.v.what === 'string') PUR[d.id] = d.v; return build(unflat(l.map(d => d.v)), PUR) })
    UNSUB.push(db.collection('prices').onSnapshot(q => { const m = {}; for (const d of q.docs) { const v = d.data(); if (v && typeof v === 'object') m[d.id] = v } set({ cl: m }) }, () => { })) }
  const push = () => { if (R.some(r => !r.P || !r.I)) return
    const people = R.flatMap(r => r.own ? r.P.people.map(p => ({ ...p, pv: true })) : r.P.people), items = Object.assign({}, ...R.map(r => r.I))
    set({ S: { people, tax: R[0].P.tax, ...(R[0].P.ss ? { ss: R[0].P.ss } : {}), items } }); if (R.every(r => r.liveP && r.liveI) && !st.ready && st.mode === 'cloud') { clearTimeout(timer); set({ ready: true, why: '' }); adopt() } }
  for (const r of R) {
    UNSUB.push(r.ref.onSnapshot(s => { if (st.mode !== 'cloud') return; const d = s.exists ? s.data() : null
      /* first open of the new Boys' list: move the old records over once (the profile is written last, so it marks the move done) */
      if (r.make && !d && !s.metadata.fromCache) { if (!r.moving) { r.moving = true; move(r).catch(() => toLocal('nowrite')) } return }
      r.P = { people: (Array.isArray(d?.people) ? d.people : []).map(fixP).filter(Boolean), tax: fnum(d?.tax), ss: r.own ? undefined : fixSS(d?.ss) }; r.base.prof = JSON.stringify({ v: 2, ...r.P }); if (!s.metadata.fromCache) r.liveP = true; push() }, fail))
    UNSUB.push(r.ref.collection('items').onSnapshot(qs => { if (st.mode !== 'cloud') return; const m = {}, b = {}; for (const d of qs.docs) { const it = fixI(d.id, d.data()); if (it) { m[d.id] = it; b[d.id] = JSON.stringify(it) } } if (FAM) carFix(m); r.I = m; r.base.items = b; if (!qs.metadata.fromCache) r.liveI = true; push() }, fail))
  }
}
/* Boys' list car (restored Dec 12): the car used to be counted or left out by a switch. The move made it a present that was counted,
   or put in Removed (gone 1) when the switch was off. Give it its switch back, set the way the totals stood, so Spent doesn't change. */
function carFix(m) { const c = m.hb3; if (!c || c.car) return; c.car = true; c.cc = !c.gone; if (c.gone === 1) c.gone = 0 }
/* A list kept in this browser before you were signed in moves into your account the first time you open it signed in here,
   skipping people and presents you already have (Dec 11: a list typed in before sign-in looked lost). Gift List only:
   the Boys' list and the site are shared with other people, so nothing moves there without you choosing it. */
function adopt() {
  if (FAM || window.CT) return
  const keys = ['anon', UID].map(u => 'giftlist-share-v1:' + u), L = { people: [], items: {} }
  for (const k of keys) try { const r = localStorage.getItem(k); if (r) { const x = fixS(JSON.parse(r)); L.people.push(...x.people); Object.assign(L.items, x.items) } } catch (e) { }
  if (!L.people.length && !Object.keys(L.items).length) return
  const n = mergeIn(L); for (const k of keys) try { localStorage.removeItem(k) } catch (e) { }
  if (n) toast(`Moved ${n} from this browser into your account.`)
}
/* adds another list's people and presents to this one, skipping people (same name) and presents (same name, same people) already here */
function mergeIn(L) {
  let np = 0, ni = 0
  const ok = mutate(S => {
    const nm = x => String(x || '').trim().toLowerCase(), map = {}
    for (const p of L.people) { const hit = S.people.find(q => nm(q.name) === nm(p.name)); if (hit) { map[p.id] = hit.id; continue }
      const id = S.people.some(q => q.id === p.id) ? nid('p') : p.id; map[p.id] = id; S.people.push({ ...p, id }); np++ }
    for (const [id0, it] of Object.entries(L.items)) { const f = it.for.map(x => map[x]).filter(Boolean), fk = [...f].sort().join()
      if (Object.values(S.items).some(x => nm(x.name) === nm(it.name) && [...x.for].sort().join() === fk)) continue
      const id = S.items[id0] ? nid('i') : id0; const got = {}; for (const [k, g] of Object.entries(it.got)) { const k2 = k === '_' ? '_' : map[k]; if (k2) got[k2] = { ...g, rc: false } }
      S.items[id] = { ...it, id, for: f, got, ph: 0, gph: 0 }; ni++ }
    if (S.tax == null && L.tax != null) S.tax = L.tax
  }, '', false)
  return ok && (np || ni) ? `${np} ${np === 1 ? 'person' : 'people'} and ${ni} ${ni === 1 ? 'present' : 'presents'}` : ''
}
/* Moving a list to the Home Screen app without an account (Jake, Dec 11): an iPhone gives the Home Screen icon its own storage,
   apart from Safari or Chrome, and a signed-out page has nowhere else to keep it. So the browser copies the list as one block
   of text, and the app pastes it in. Photos stay behind. */
const b64 = { to: s => { let b = ''; for (const c of new TextEncoder().encode(s)) b += String.fromCharCode(c); return btoa(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') },
  from: s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))) }
export function listCode() {
  const S = st.S, items = {}; for (const [id, it] of Object.entries(S.items)) items[id] = { ...it, ph: 0, gph: 0 }
  return 'Checked Twice list: CT1.' + b64.to(JSON.stringify({ people: S.people, items, tax: S.tax }))
}
export function takeCode(txt) {
  const m = /CT1\.([A-Za-z0-9_-]+)/.exec(String(txt || '')); if (!m) return null
  let L; try { L = fixS(JSON.parse(b64.from(m[1]))) } catch (e) { return null }
  if (!L.people.length && !Object.keys(L.items).length) return null
  return mergeIn(L) || 'nothing new'
}
async function move(r) { const S = await r.make(), items = r.ref.collection('items')
  await Promise.all(Object.keys(S.items).map(id => { const it = fixI(id, S.items[id]); return it ? items.doc(id).set(it) : null }))
  await r.ref.set({ v: 2, people: S.people.map(fixP).filter(Boolean), tax: fnum(S.tax) }) }
/* one server read of each collection: [{ id, v }] */
const onceAll = (db, paths) => Promise.all(paths.map(p => new Promise((res, rej) => { let u = null, done = false
  u = db.collection(p).onSnapshot(q => { if (done || q.metadata?.fromCache) return; done = true; res(q.docs.map(d => ({ id: d.id, v: d.data() }))); setTimeout(() => u && u()) }, e => done ? 0 : (done = true, p.startsWith('data/') ? res([]) : rej(e))) })))
/* Feedback bubble (Dec 11): the site sends a row to Supabase; the shared pages save it under feedback/<you>/items, which only you and the page's owner can read. */
export async function sendFeedback(f) { if (window.CT?.feedback) return window.CT.feedback(f)
  if (window.pvFeedback) return window.pvFeedback(f) /* the reviewer's preview only */
  if (!DB || UID === 'anon') throw Object.assign(new Error('nodb'), { code: 'nodb' })
  const ref = DB.doc('feedback/' + UID), id = 'f' + Date.now().toString(36)
  await ref.collection('items').doc(id).set({ ...f, at: Date.now(), status: 'new' }); await ref.set({ name: f.name || '', last: Date.now() }) }
export const canFeedback = () => !!(window.CT?.feedback || window.pvFeedback || (DB && UID !== 'anon'))
/* this account's id on the two shared pages ('anon' when not saving to an account) */
export const uidOf = () => UID
export const useLocalOnly = () => toLocal('chosen')

/* Small per-device memory: open sections, sort mode, folded groups. */
export function useLs(key, init) {
  const read = () => { try { const v = localStorage.getItem(key); return v == null ? init : JSON.parse(v) } catch (e) { return init } }
  return [read, v => { try { localStorage.setItem(key, JSON.stringify(v)) } catch (e) { } }]
}

/* your own person on a shared list (they can't see what's bought for them) */
export const myId = S => shared() && window.CT.uid ? S.people.find(p => p.member && p.member === window.CT.uid())?.id || '' : ''
