/* Email updates (Jake, Dec 22), Gmail only ("Just say it's only available for Gmail customers"). Screens follow Jake's Figma
   picks (checked-twice-work/figma-email/lineup.png): 1 Email updates, 2 Answer an order, 3 Sign-in offer, 4 Alerts on home.
   The app checks order and shipping email by itself, each time it opens, and on Check now. Each item found waits until the
   person answers which list, who it's for and which present it is, and taps Save: only then is it marked bought, or its
   details updated if it's already bought, or added as a new bought present. A picture from the email becomes the photo of
   a present that has none; a photo the person set is never replaced. */
import { useEffect, useState, useSyncExternalStore } from 'react'
import { Bell, Bulb, Lightbulb as Sparkle, Mail, Gear, ChevronDown, ChevronLeft, Plus, Refresh, Gift, X, PROD, HeroGift, Receipt, ClipboardList } from './icons'
import { Button, cn } from './components/ui'
import { getS, mutate } from './store'
import { live, fixI, nid, typeOf, money as $ } from './model'
import { phOf } from './services'
import { norm, photoWhenSaved } from './Add'
import { drawOf } from './Clean'
import { ask } from './ask'
import { vagueName, isVague, betterName } from './names'

const STATUS = { ordered: 'Ordered', shipped: 'Shipped', delivered: 'Delivered' }
const PILL = { ordered: 'bg-gold/25 text-[#7a5400]', shipped: 'bg-pine/15 text-pine', delivered: 'bg-pine text-white' }
const ERR = { signin: 'Stopped working. Connect it again.', connect: "Couldn't reach it last time. It will try again.", failed: "Couldn't check it last time. It will try again." }
const NEXT = 'ct-mail-next' // answers saved for another of your lists, put on that list when it opens

let M = { open: false, accounts: [], finds: [], emails: [], news: [], alerts: [], loaded: false, ans: null, reading: null }; const subs = new Set(), set = p => { M = { ...M, ...p }; subs.forEach(f => f()) }
const useM = () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => M)
const api = () => window.CT?.mail
export const mailOn = () => !!api()
export async function refresh() { if (!api()) return; try { const r = await api().list(); set({ accounts: r?.accounts || [], finds: r?.finds || [], emails: r?.emails || [], news: r?.news || [], owed: r?.owed || [], loaded: true })
    /* the opening screen plays its full 4 seconds for anyone with Gmail connected (Jake, Dec 23); it reads this before the app loads */
    try { if (M.accounts.length) localStorage.setItem('ct-mailon', '1'); else localStorage.removeItem('ct-mailon') } catch (e) { } } catch (e) { set({ loaded: true }) } }
export const openMail = () => { set({ open: true, ans: null }); refresh() }
const alert = a => set({ alerts: [a, ...M.alerts].slice(0, 6) })
const day = t => t ? new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' }) : ''
const when = t => t ? new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).replace(', ', ' at ') : ''
const clock = t => { if (!t) return ''; const d = new Date(t); return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : when(t) }
/* items still waiting for an answer: every item of every open order that no Save or Not a present has answered */
const kOf = o => o.f.id + ':' + o.i
const waiting = () => M.finds.flatMap(f => f.items.map((x, i) => ({ f, x, i })).filter(o => !o.x.item))

/* ---------- pictures from the email, fetched through the server so the app never loads email images itself ---------- */
const PICS = new Map()
/* box: where the bought item is in a bigger picture (a listing or page), from the server; the picture is cut down to just it */
const cropTo = (d, box) => !box ? d : new Promise(r => { const im = new Image(); im.onload = () => { const W = im.naturalWidth, H = im.naturalHeight, p = 0.03
  const x0 = Math.max(0, box[0] - p) * W, y0 = Math.max(0, box[1] - p) * H, w = Math.min(1, box[2] + p) * W - x0, h = Math.min(1, box[3] + p) * H - y0
  const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height)
  g.drawImage(im, x0, y0, w, h, 0, 0, c.width, c.height); r(c.toDataURL('image/jpeg', 0.9)) }; im.onerror = () => r(''); im.src = d })
const picOf = (find, i) => { const k = find + ':' + i; if (!PICS.has(k)) PICS.set(k, api().call({ action: 'photo', find, item: i }).then(r => r?.photo?.data && /^image\/(jpeg|png|webp|gif)$/.test(r.photo.media_type) ? cropTo('data:' + r.photo.media_type + ';base64,' + r.photo.data, r.photo.box) : '').catch(() => '').then(v => { if (!v) PICS.delete(k); return v })); return PICS.get(k) } // a failed try is not kept, so the next one asks again (Jake, Dec 23)
const blobOf = d => { const m = /^data:(image\/[a-z]+);base64,(.+)$/.exec(d || ''); return m ? new Blob([Uint8Array.from(atob(m[2]), c => c.charCodeAt(0))], { type: m[1] }) : null }
function Pic({ f, i, x, size = 'size-14' }) {
  const [d, setD] = useState(''); useEffect(() => { let on = true; if (x.img) picOf(f.id, i).then(v => on && setD(v)); return () => { on = false } }, [f.id, i])
  const P = PROD[drawOf({ name: x.name, cat: '' })] || Gift
  return <span className={cn(size, 'flex shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-gold/20')}>{d ? <img src={d} alt="" className="size-full object-cover" /> : <P size={30} />}</span>
}

/* ---------- putting one answer on the list that's open ---------- */
/* row: { name, brand, color, size, price, store, person, present, pf, mref } */
function apply(row) {
  const S = getS(); let id = row.present && S.items[row.present] ? row.present : '', verb = ''
  const was = id ? S.items[id] : null, hadPh = was ? !!phOf(was) : false
  mutate(s => {
    const g = { price: row.price, store: String(row.store || '').slice(0, 80), at: Date.now(), rc: false }
    if (id) { const it = s.items[id]; if (!it) return; const ks = Object.keys(it.got)
      if (ks.length) { const dk = it.got[row.person] ? row.person : ks[0]; it.got[dk] = { ...it.got[dk], price: row.price ?? it.got[dk].price, store: g.store || it.got[dk].store }; verb = 'updated' }
      else { const dk = it.mode === 'each' && it.for.includes(row.person) ? row.person : '_'; it.got[dk] = { ...g, price: row.price ?? it.price, what: norm(row.name) !== norm(it.name) && !betterName(row.name, it.name, row.vague) && !vagueName(row.name) && !row.vague ? String(row.name).slice(0, 140) : '' }; verb = 'bought' }
      if (betterName(row.name, it.name, row.vague)) it.name = String(row.name).trim().slice(0, 140)
      if (!it.size && row.size) it.size = String(row.size).slice(0, 40); if (!it.color && row.color) it.color = String(row.color).slice(0, 40) }
    else { id = nid('i'); const it = fixI(id, { name: String(row.name).trim().slice(0, 140), brand: row.brand || '', color: row.color || '', size: row.size || '', price: row.price, store: g.store, note: 'From your email', for: s.people.some(p => p.id === row.person) ? [row.person] : [], mode: 'shared', t: Date.now() })
      if (!it) return; it.got._ = { ...g, what: '' }; s.items[id] = it; verb = 'added' }
  }, null, true)
  if (!id || !verb) return ''
  if (row.pf && !hadPh) photoWhenSaved(id, row.pf, 30, true) // a photo the person set is never replaced
  if (row.mref) api()?.link(row.mref.f, row.mref.i, id).catch(() => {})
  const nm = getS().items[id]?.name || row.name
  alert({ k: 'bought', t: verb === 'updated' ? nm + ' was updated from your email' : nm + ' moved to Bought', at: Date.now() })
  return id
}
/* answers saved for this list while another list was open */
async function pending() { try { const all = JSON.parse(localStorage.getItem(NEXT) || '[]'), hid = api()?.hid(), mine = all.filter(g => g.hid === hid)
  if (!mine.length) return; localStorage.setItem(NEXT, JSON.stringify(all.filter(g => g.hid !== hid)))
  for (const r of mine) { const d = r.mimg ? await picOf(r.mimg.f, r.mimg.i) : ''; apply({ ...r, pf: blobOf(d) }) } } catch (e) { } }

/* ---------- Order emails picked as presents (Jake, Dec 23: "no cost unless they elect something as a present, then the AI pulls it") ---------- */
/* Checks list order emails as text. Only the ones picked as presents are read for the item, price and status. The read keeps
   going if the person leaves the screen; what's being read is kept in this browser so coming back shows where it stands. */
const READ = 'ct-mail-read'
const keepRead = r => { try { r ? localStorage.setItem(READ, JSON.stringify(r)) : localStorage.removeItem(READ) } catch (e) { } }
export const clearRead = () => { set({ reading: null }); keepRead(null) }
async function readEmails(rows) {
  const r0 = { ids: rows.map(e => e.id), rows: rows.map(e => ({ id: e.id, store: e.store, at: e.at })), t: Date.now(), busy: true, failed: [] }
  set({ reading: r0, emails: M.emails.filter(e => !r0.ids.includes(e.id)) }); keepRead(r0)
  for (let k = 0; k < r0.ids.length; k += 10) await api().read(r0.ids.slice(k, k + 10)).catch(() => null) // ten orders a read, so one read never runs too long
  await refresh()
  const failed = r0.ids.filter(id => M.emails.some(e => e.id === id)) // a picked email still listed wasn't read: offer Try again
  if (M.reading?.t !== r0.t) return
  const done = { ...r0, busy: false, failed }; set({ reading: done }); keepRead(done)
}
/* back on the page after leaving the app mid-read: still listed means it may still be reading, for up to two minutes */
async function resume() { if (M.reading) return; let r; try { r = JSON.parse(localStorage.getItem(READ) || 'null') } catch (e) { } if (!r?.ids) return
  if (Date.now() - r.t > 6 * 36e5) return keepRead(null)
  for (;;) { const left = r.ids.filter(id => M.emails.some(e => e.id === id)), busy = r.busy && left.length > 0 && Date.now() - r.t < 120000
    const now = { ...r, busy, failed: busy ? [] : r.busy ? left : r.failed.filter(id => left.includes(id)) }; set({ reading: now, emails: busy ? M.emails.filter(e => !r.ids.includes(e.id)) : M.emails })
    if (!busy) return keepRead(now); await new Promise(f => setTimeout(f, 5000)); if (M.reading?.t !== r.t) return; await refresh() } }

/* ---------- each time the app opens (Jake, Dec 22) ---------- */
/* Not connected: the offer comes on the first sign-in and every 10th after it; from the 30th it can be turned off for good.
   Sign-ins are counted per account on the server, so they add up across phones and computers. */
window.ctMailAsk = () => M.ask || null // read by the tests
export const askNever = () => { api()?.never().catch(() => {}); set({ ask: null }) }
/* Email pictures still owed to presents on this list (Jake, Dec 23: one never came over when the phone's request failed).
   A present that has a photo, from anyone, keeps it; either way the item is marked so it isn't asked for again. */
async function owed() { const hid = api().hid()
  for (const o of (M.owed || []).filter(o => o.hid === hid)) { const it = getS().items[o.item]
    if (it && !phOf(it)) { const d = await picOf(o.f, o.i); if (!d) continue; photoWhenSaved(o.item, blobOf(d), 30, true) }
    api().picDone(o.f, o.i).catch(() => {}) } }

async function onOpen() {
  await pending()
  if (!M.accounts.length) { const r = await api().open().catch(() => null), n = r?.n || 0
    if (n && !r.never && (n === 1 || n % 10 === 0)) set({ ask: { n, final: n >= 30 } }); return }
  set({ checking: true }); await api().call({ action: 'check' }).catch(() => null); await refresh(); set({ checking: false })
  const S = getS()
  await owed()
  for (const f of M.news) { for (const x of f.items) if (x.item && x.item !== '-') alert({ k: 'delivered', t: ((x.hid === api().hid() && S.items[x.item]?.name) || x.name) + ' was delivered', at: f.at })
    api().seen(f.id).catch(() => {}) }
}

/* ---------- How far back email is read: a slider with four stops (Jake's pick, look-back option 2) ---------- */
/* Jake, Dec 23: 30 days at most for everyone */
const STOPS = [7, 14, 30], LAST = STOPS.length - 1, BACK = { 7: '1 week', 14: '2 weeks', 21: '3 weeks', 30: '1 month' }
const backLbl = d => BACK[d] || d + ' days'
const sinceLbl = t => 'Orders since ' + new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const stopAt = d => { const i = STOPS.findIndex(x => x >= d); return i === 0 ? 0 : i < 0 ? LAST : i - 1 + (d - STOPS[i - 1]) / (STOPS[i] - STOPS[i - 1]) }
function BackSlider({ days, onPick, dark }) {
  const at = stopAt(days), pc = n => `calc(28px + (100% - 56px) * ${n / LAST})`, on = dark ? 'bg-white' : 'bg-pine', off = dark ? 'bg-white/30' : 'bg-line'
  return <div className="relative select-none">
    <div className="relative h-11">
      <span className={cn('absolute top-1/2 h-1 -translate-y-1/2 rounded-full', off)} style={{ left: 28, right: 28 }} />
      <span className={cn('absolute top-1/2 h-1 -translate-y-1/2 rounded-full', on)} style={{ left: 28, width: `calc((100% - 56px) * ${at / LAST})` }} />
      {STOPS.map((d, i) => <span key={d} className={cn('absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full', i <= at ? on : off)} style={{ left: pc(i) }} />)}
      <span className={cn('absolute top-1/2 size-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] shadow', dark ? 'border-white bg-pine' : 'border-pine bg-white')} style={{ left: pc(at) }} />
      <input type="range" min="0" max={LAST} step="1" value={Math.round(at)} aria-label="How far back we look" aria-valuetext={backLbl(days)}
        onChange={e => onPick(STOPS[+e.target.value])} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" /></div>
    <div className={cn('relative h-5 text-xs', dark ? 'text-white/75' : 'text-mute')}>{STOPS.map((d, i) => <span key={d} className={cn('absolute -translate-x-1/2 whitespace-nowrap', d === days && (dark ? 'font-bold text-white' : 'font-bold text-ink'))} style={{ left: pc(i) }}>{BACK[d]}</span>)}</div>
  </div>
}
/* The question before connecting: the choice in large text, the date it starts, the slider */
function BackPick({ days, setDays, dark }) {
  return <div className="flex flex-col gap-1">
    <h3 className={cn('text-lg font-bold', dark && 'text-center')}>How far back should we look?</h3>
    <p className={cn('pt-2 text-center text-[28px] font-extrabold leading-tight', dark ? 'text-white' : 'text-pine')}>{backLbl(days)}</p>
    <p className={cn('text-center text-sm', dark ? 'text-white/75' : 'text-mute')}>{sinceLbl(Date.now() - days * 864e5)}</p>
    <div className="pt-3"><BackSlider days={days} onPick={setDays} dark={dark} /></div></div>
}
/* On Email updates: changing it rechecks from the new start (orders already found aren't added twice) */
function BackCard({ accounts }) {
  const [d, setD] = useState(accounts[0].back_days || 30), [from, setFrom] = useState(accounts[0].back_from), [t, setT] = useState(null), [err, setErr] = useState('')
  useEffect(() => { setD(accounts[0].back_days || 30); setFrom(accounts[0].back_from) }, [accounts[0].back_days, accounts[0].back_from])
  const pick = v => { if (v === d) return; setD(v); setErr(''); clearTimeout(t)
    setT(setTimeout(async () => { try { const r = await Promise.all(accounts.map(a => api().back(a.id, v))); const f = r[0]?.from || from; setFrom(f)
      set({ checking: true }); const c = await api().call({ action: 'check' }).catch(() => null); await refresh(); set({ checking: false })
      setErr(c?.wait || c?.error ? 'Saved. We\'ll look back to ' + sinceLbl(f).slice(13) + ' on the next check.' : '') } catch (e) { setErr("Couldn't save that. Try again.") } }, 700)) }
  return <div className="rounded-2xl bg-card p-4">
    <div className="flex items-baseline gap-3"><b className="flex-1">How far back we look</b><b className="text-lg text-pine">{backLbl(d)}</b></div>
    <p className="text-sm text-mute">{from ? sinceLbl(from) : ' '}</p>
    <div className="mt-2"><BackSlider days={d} onPick={pick} /></div>
    {err && <p role="status" className="pt-1 text-sm text-mute">{err}</p>}</div>
}

/* "Connect another Gmail" opens the same question, then the button */
function Another({ setErr }) {
  const [on, setOn] = useState(false), [days, setDays] = useState(30), [busy, setBusy] = useState(false)
  if (!on) return <button type="button" aria-expanded="false" className="self-start text-mute underline" onClick={() => setOn(true)}>Connect another Gmail</button>
  return <div className="flex flex-col gap-3 rounded-2xl bg-card p-4 text-base">
    <BackPick days={days} setDays={setDays} />
    <button type="button" disabled={busy} onClick={async () => { setBusy(true); if (!await connect(setErr, days)) setBusy(false) }} className="min-h-12 rounded-2xl bg-pine font-semibold text-white">Connect another Gmail</button>
    <button type="button" onClick={() => setOn(false)} className="min-h-11 text-sm font-semibold text-mute">Cancel</button></div>
}

/* ---------- 3. Sign-in offer ---------- */
async function connect(setErr, days) { const r = await api().call({ action: 'start', provider: 'gmail', back: location.href.split('#')[0], ...(days ? { days } : {}) })
  if (r?.url) { location.href = r.url; return true } setErr(r?.error === 'unavailable' ? "Gmail can't be connected yet." : "Couldn't open Google's sign-in page. Check your connection and try again."); return false }
function Offer({ onClose, final }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [days, setDays] = useState(30)
  return <div role="dialog" aria-modal="true" aria-label="Connect your email" className="fixed inset-0 z-[70] flex flex-col overflow-y-auto bg-pine px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-[max(32px,env(safe-area-inset-top))] text-white">
    <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
      <span className="flex size-28 items-center justify-center rounded-[28px] bg-white"><HeroGift size={76} /></span>
      <h2 className="max-w-80 text-[27px] font-extrabold leading-tight">We're checking twice with your email to keep your lists up to date</h2>
      <p className="max-w-80 text-[15px] text-white/85">We find your orders, ask where they go, and tell you when they arrive. Works with Gmail.</p></div>
    <div className="mx-auto w-full max-w-96 pt-4"><BackPick days={days} setDays={setDays} dark /></div>
    {/* with large text Not now was below the screen (testers, Dec 24): the two buttons stay in view */}
    <div className="sticky bottom-0 -mx-5 bg-pine px-5 pb-2 pt-4"><div className="mx-auto flex w-full max-w-96 flex-col gap-3">
      <button type="button" disabled={busy} onClick={async () => { setBusy(true); if (!await connect(setErr, days)) setBusy(false) }} className="min-h-12 rounded-2xl bg-white font-semibold text-pine">Connect Gmail</button>
      <button type="button" onClick={onClose} className="min-h-12 rounded-2xl border border-white/70 font-semibold">Not now</button></div></div>
    <div className="mx-auto flex w-full max-w-96 flex-col gap-3 pt-1">
      {final && <button type="button" onClick={askNever} className="min-h-11 text-sm font-semibold">Don't remind me again</button>}
      <p className="text-center text-xs text-white/75">Checked Twice can only read email. It can't send, delete or change anything. Google shows a warning that the app isn't verified yet: tap Advanced, then Go to Checked Twice.</p>
      {err && <p role="alert" className="rounded-lg bg-white/15 p-2 text-sm font-semibold">{err}</p>}</div>
  </div>
}

/* ---------- 2. Answer an order ---------- */
function Pick({ label, value, open, onToggle, rows }) {
  return <div className="flex flex-col gap-1"><span className="text-sm text-mute">{label}</span>
    <button type="button" aria-expanded={open} aria-label={label + ' ' + (value || 'Pick one')} onClick={onToggle} className={cn('flex min-h-12 items-center rounded-xl border bg-card px-3 text-left', open ? 'border-2 border-pine' : 'border-line')}><span className={cn('min-w-0 flex-1 truncate', !value && 'text-mute')}>{value || 'Pick one'}</span><ChevronDown size={20} className={cn('shrink-0 transition', open && 'rotate-180')} /></button>
    {open && <div role="listbox" aria-label={label} className="overflow-hidden rounded-xl border border-line bg-card">{rows}</div>}</div>
}
const Row = ({ on, children, onClick, last }) => <button type="button" role="option" aria-selected={on} onClick={onClick} className={cn('flex min-h-12 w-full items-center gap-2 px-3 text-left', !last && 'border-b border-line', on && 'font-semibold')}>{children}</button>
/* An answer is put on the open list now, or kept for another list until it opens; then the order item is marked answered. */
function finish(o, item, hid) { const { f, i } = o; api().link(f.id, i, item, hid).catch(() => {}); const left = (M.finds.find(g => g.id === f.id) || f).items.filter((y, j) => j !== i && !y.item).length
  set({ finds: M.finds.map(g => g.id === f.id ? { ...g, items: g.items.map((y, j) => j === i ? { ...y, item } : y) } : g), ans: null })
  if (!left) api().set(f.id, 'done').catch(() => {}) }
async function saveAnswer(o, list, person, present, name) { const { f, x, i } = o, cur = api().hid(), typed = (name || '').trim()
  const row = { name: typed || x.name, vague: typed ? vagueName(typed) : isVague(x), brand: x.brand, color: x.color, size: x.size, price: x.price, store: f.store, person, present: present || '', mref: { f: f.id, i } }
  if (list === cur) { const d = x.img ? await picOf(f.id, i) : ''; const id = apply({ ...row, pf: blobOf(d), mref: null })
    if (id && x.img && !d) setTimeout(async () => { const it = getS().items[id], d2 = it && !phOf(it) ? await picOf(f.id, i) : ''; if (d2) photoWhenSaved(id, blobOf(d2), 30, true) }, 3000) // one more try; the next open tries again
    return finish(o, id || 'saved', cur) }
  try { localStorage.setItem(NEXT, JSON.stringify(JSON.parse(localStorage.getItem(NEXT) || '[]').concat([{ ...row, hid: list, ...(x.img ? { mimg: { f: f.id, i } } : {}) }]))) } catch (e) { }
  finish(o, 'pending', list); alert({ k: 'later', t: 'Open ' + (api().lists().find(l => l.id === list)?.name || 'that list') + ' to add ' + row.name, at: Date.now(), hid: list }) }

/* ---------- 2b. An order whose email names only a kind of thing, like Amazon's "Shoes" (Jake's pick, figma-amazon option 1):
   pick the present from your lists. The present keeps its own name unless the email's says more. ---------- */
function PickPresent({ o, back, toForm }) {
  const { f, x } = o, cur = api().hid(), lists = api().lists(), S = getS(), k = typeOf({ name: x.name })
  const [all, setAll] = useState(null), [pick, setPick] = useState(x.present || ''), [more, setMore] = useState(false), [busy, setBusy] = useState(false)
  useEffect(() => { let on = true
    const here = live(S).filter(it => !it.wish).map(it => ({ id: it.id, name: it.name, for: it.for, bought: !!Object.keys(it.got).length, price: it.price, cat: it.cat, hid: cur, who: it.for.map(p => S.people.find(q => q.id === p)?.name).filter(Boolean).join(', ') }))
    Promise.all(lists.filter(l => l.id !== cur).map(l => Promise.all([api().presents(l.id), api().people(l.id)]).then(([ps, pp]) => ps.map(p => ({ ...p, hid: l.id, ln: l.name, who: p.for.map(q => pp.find(r => r.id === q)?.name).filter(Boolean).join(', ') }))).catch(() => [])))
      .then(r => { if (!on) return; const a = here.concat(...r); setAll(a); if (!x.present) { const m = (x.maybe || []).find(id => a.some(p => p.id === id)); if (m) setPick(m) } })
    return () => { on = false } }, [])
  const rank = p => { const m = (x.maybe || []).indexOf(p.id); return (m < 0 ? 10 : m) + (p.bought ? 20 : 0) }
  const fits = (all || []).filter(p => (x.maybe || []).includes(p.id) || p.id === x.present || (k !== 'Other' && typeOf({ name: p.name, cat: p.cat }) === k)).sort((p, q) => rank(p) - rank(q)).slice(0, 5)
  const rows = more ? [...(all || [])].sort((p, q) => rank(p) - rank(q)).slice(0, 40) : fits
  const P = PROD[drawOf({ name: x.name, cat: '' })] || Gift, when = f.at ? when_(f.at) : ''
  const save = async () => { const p = (all || []).find(r => r.id === pick); if (!p) return; setBusy(true); await saveAnswer(o, p.hid, p.for[0] || '', p.id) }
  return <div className="flex flex-col gap-4">
    <button type="button" aria-label="Back" onClick={back} className="-ml-2 flex size-11 items-center justify-center"><ChevronLeft size={24} /></button>
    <h2 className="text-[32px] font-extrabold leading-tight">Match an order</h2>
    <div className="flex items-start gap-3 rounded-2xl bg-card p-3"><span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-gold/25"><Receipt size={30} /></span>
      <span className="min-w-0 flex-1"><b className="block">{f.store} order</b><span className="block text-sm">{[x.name, typeof x.price === 'number' ? $(x.price) : ''].filter(Boolean).join(' · ')}</span>{when && <span className="text-xs text-mute">{(STATUS[f.status] || 'Ordered') + ' ' + when}</span>}</span>
      <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold', PILL[f.status] || PILL.ordered)}>{STATUS[f.status] || 'Ordered'}</span></div>
    <p className="text-sm text-mute">{f.store}'s email doesn't say what you bought.</p>
    <div><h3 className="text-xl font-extrabold">Which present is it?</h3><p className="text-sm text-mute">{more ? 'All presents on your lists' : x.name + ' on your lists'}</p></div>
    {all === null ? <p className="text-mute">Loading your lists…</p> : rows.length ? <div role="radiogroup" aria-label="Which present is it?" className="overflow-hidden rounded-2xl bg-card">{rows.map((p, n) => { const D = PROD[drawOf({ name: p.name, cat: p.cat || '' })] || Gift
      return <button key={p.hid + p.id} type="button" role="radio" aria-checked={pick === p.id} onClick={() => setPick(p.id)} className={cn('flex w-full items-center gap-3 px-3 py-2.5 text-left', n && 'border-t border-line')}>
        <span className={cn('flex size-5 shrink-0 items-center justify-center rounded-full border-2', pick === p.id ? 'border-pine' : 'border-line')}>{pick === p.id && <i className="size-2.5 rounded-full bg-pine" />}</span>
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-gold/20"><D size={26} /></span>
        <span className="min-w-0 flex-1"><b className="block">{p.name}</b><span className="text-sm text-mute">{[p.who, typeof p.price === 'number' && p.price > 0 ? $(p.price) : '', p.hid !== cur && p.ln, p.bought && 'Bought'].filter(Boolean).join(' · ')}</span></span></button> })}</div>
      : <p className="text-mute">{more ? 'No presents on your lists yet.' : 'Nothing on your lists looks like ' + x.name.toLowerCase() + '.'}</p>}
    <div className="-my-2 flex flex-col">      {!more && <button type="button" onClick={() => setMore(true)} className="flex min-h-11 items-center gap-3 self-start font-semibold text-pine"><ClipboardList size={20} />See all presents</button>}
      <button type="button" onClick={toForm} className="flex min-h-11 items-center gap-3 self-start font-semibold text-pine"><Plus size={20} />Add as a new present</button></div>
    <Button disabled={busy || !pick} onClick={save} className="mt-2 min-h-12 rounded-2xl text-base">{pick ? 'Save' : 'Pick the present'}</Button>
    <button type="button" onClick={() => finish(o, '-', cur)} className="min-h-11 text-mute">Not a present</button>
  </div>
}
const when_ = t => new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' })

/* ---------- Add someone, or you, from "Who is it for?" (Jake's pick, figma-add-person option 1): who can see their list,
   and whether a new person sees their own (off keeps it a surprise). The same rules as everywhere: you always see what you add,
   and a hide another member set stays. ---------- */
const Switch = ({ on, label, dis, onClick }) => <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={dis} onClick={onClick}
  className={cn('relative h-7 w-12 shrink-0 rounded-full transition-colors', on ? 'bg-pine' : 'bg-line', dis && 'opacity-60')}><i className={cn('absolute top-1 size-5 rounded-full bg-white shadow transition-all', on ? 'left-6' : 'left-1')} /></button>
function PersonSheet({ hid, me, entry, names, close, done }) {
  const [mem, setMem] = useState(null), [nm, setNm] = useState(entry?.name || ''), [hide, setHide] = useState(entry?.hides || []), [own, setOwn] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  useEffect(() => { api().members(hid).then(setMem, () => setMem([])) }, [hid])
  useEffect(() => { if (entry) setHide(entry.hides || []) }, [entry])
  const n = nm.trim(), whose = me ? 'your' : n ? n + "'s" : 'their', tg = u => setHide(h => h.includes(u) ? h.filter(x => x !== u) : [...h, u])
  /* Someone who uses the list and goes by this name would otherwise see their own presents (reviewer, Dec 23), so their switch starts off. */
  const first = t => norm(t).split(' ')[0] || '', same = me || !mem ? [] : mem.filter(m => { const f = first(n).replace(/[^a-z]/g, ''); return f.length >= 2 && (first(m.name) === f || (f.length >= 3 && (m.em || '').startsWith(f))) }).map(m => m.id), [auto, setAuto] = useState([])
  useEffect(() => { if (me) return; setHide(h => [...new Set([...h.filter(x => !auto.includes(x) || same.includes(x)), ...same])]); setAuto(same) }, [same.join()])
  const go = async () => { if (!entry && !n) return setErr(me ? 'Type your name.' : 'Type their name.')
    if (!entry && names.some(x => x.trim().toLowerCase() === n.toLowerCase())) return setErr('That name is already on this list. Pick them above, or add a last initial.')
    setBusy(true); setErr('')
    try { if (entry) { await api().myHides(hid, hide); done(entry.id, entry.name) } else done(await api().addPerson(hid, { name: n, me, hide, own }), n) }
    catch (e) { setBusy(false); setErr(e?.message && /only|hid/i.test(e.message) ? e.message : 'That didn\'t save. Try again in a moment.') } }
  return <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40" onClick={e => e.target === e.currentTarget && close()}>
    <div role="dialog" aria-modal="true" aria-label={me ? (entry ? 'Who can see your list' : 'Add yourself') : 'Add someone'} className="max-h-[90vh] w-full max-w-[560px] overflow-y-auto rounded-t-3xl bg-bg p-5 pb-8">
      <i className="mx-auto mb-3 block h-1 w-10 rounded-full bg-line" />
      <h3 className="text-xl font-extrabold">{me ? (entry ? 'Who can see your list?' : 'Add yourself') : 'Add someone'}</h3>
      {!entry && <label className="mt-3 block text-sm text-mute">{me ? 'Your name' : 'Name'}<input value={nm} onChange={e => { setNm(e.target.value); setErr('') }} maxLength={40} autoComplete="off" className="mt-1 block min-h-12 w-full rounded-xl border-2 border-pine bg-bg px-3 text-base" /></label>}
      {!(me && entry) && <h4 className="mt-4 font-bold">Who can see {whose} list?</h4>}
      <div className="mt-2 flex flex-col">
        {!me && <div className="flex min-h-11 items-center justify-between gap-3"><span>Me</span><Switch on dis label="Me" /></div>}
        {mem === null ? <p className="text-sm text-mute">Loading…</p> : mem.map(m => <div key={m.id} className="flex min-h-11 items-center justify-between gap-3"><span className="min-w-0 truncate">{m.name}</span><Switch on={!hide.includes(m.id)} label={m.name} onClick={() => tg(m.id)} /></div>)}
        {mem && !mem.length && <p className="text-sm text-mute">Nobody else uses this list yet.</p>}
      </div>
      {same.some(u => hide.includes(u)) && <p className="mt-1 text-sm text-mute">{mem.filter(m => same.includes(m.id)).map(m => m.name).join(' and ')} uses this list, so their switch starts off to keep their presents a surprise.</p>}
      {!me && <div className="mt-2 border-t border-line pt-3"><div className="flex min-h-11 items-center justify-between gap-3"><b>{n || 'They'} can see their own list</b><Switch on={own} label="Can see their own list" onClick={() => setOwn(!own)} /></div>
        <p className="text-sm text-mute">Off keeps their presents a surprise.</p></div>}
      {me && <p className="mt-2 text-sm text-mute">You always see what you add. Presents other people add for you stay a surprise.</p>}
      {err && <p role="alert" className="mt-3 text-sm font-semibold text-bad">{err}</p>}
      <Button disabled={busy} onClick={go} className="mt-5 min-h-12 w-full rounded-2xl text-base">{entry ? 'Save' : me ? 'Add me' : n ? 'Add ' + n : 'Add them'}</Button>
    </div></div>
}

/* "Arrives Dec 23", but an email that already says "Arriving tomorrow" is shown as it is */
const arrives = eta => /^(arriv|deliver|out for|expected|due|by )/i.test(eta) ? eta : 'Arrives ' + eta
/* A vague email name ("Automotive item"): the store's short name for the line above the box, and an example of a real name */
const shopOf = s => (String(s || '').match(/\(([^)]+)\)\s*$/) || [])[1] || s || 'The email'
const EXAMPLE = { automotive: 'Phone car mount', shoe: 'Nike Air Force 1', shoes: 'Nike Air Force 1', sneakers: 'Nike Air Force 1', toy: 'LEGO Star Wars X-Wing', toys: 'LEGO Star Wars X-Wing',
  headphones: 'Sony wireless headphones', electronics: 'Sony wireless headphones', book: 'The Wild Robot', books: 'The Wild Robot', game: 'Mario Kart 8', games: 'Mario Kart 8' }
const exampleOf = n => { for (const w of norm(n).split(' ')) if (EXAMPLE[w]) return EXAMPLE[w]; return 'Fleece hoodie, size M' }
/* Jake's pick (present name option 2): when the email gives only a kind of thing, a gold box asks what was bought */
/* a quoted name stays on one line when it fits, so the quote marks never split from the words */
const Q = ({ t }) => <span className={t.length <= 28 ? 'whitespace-nowrap' : ''}>"{t}"</span>
function NameBox({ x, store, name, setName, keep, setKeep }) {
  if (keep) return <p className="-mt-1 text-sm text-mute">Keeping "{x.name}". <button type="button" onClick={() => setKeep(false)} className="font-semibold text-pine underline">Change name</button></p>
  return <div className="flex flex-col gap-3 rounded-2xl bg-gold/25 p-4">
    <div className="flex items-start gap-3"><Sparkle size={26} className="mt-0.5 shrink-0" /><div className="min-w-0"><b className="block">What did you buy?</b>
      <span className="text-sm">{shopOf(store)} only called it <Q t={x.name} />.</span></div></div>
    <input value={name} onChange={e => setName(e.target.value)} aria-label="What did you buy?" maxLength={140} placeholder={'For example: ' + exampleOf(x.name)}
      className="min-h-12 w-full rounded-xl border-2 border-pine bg-bg px-3 text-base" />
    <button type="button" onClick={() => { setName(''); setKeep(true) }} className="self-start text-sm font-semibold text-pine">Keep "{x.name}"</button></div>
}
function Answer({ o, back }) {
  const { f, x, i } = o, cur = api().hid(), lists = api().lists(), S = getS()
  const [a, setA] = useState(() => ({ list: x.list || (lists.length === 1 ? lists[0].id : cur), person: x.person, present: o.form ? '' : x.present })), [op, setOp] = useState(''), [ppl, setPpl] = useState({}), [prs, setPrs] = useState({}), [busy, setBusy] = useState(false)
  useEffect(() => { if (a.list && a.list !== cur && !ppl[a.list]) { api().people(a.list).then(p => setPpl(o => ({ ...o, [a.list]: p }))).catch(() => {}); api().presents(a.list).then(p => setPrs(o => ({ ...o, [a.list]: p }))).catch(() => {}) } }, [a.list])
  const [me, setMe] = useState({}), [extra, setExtra] = useState([]), [sheet, setSheet] = useState(null), uid = window.CT?.me?.(), [name, setName] = useState(''), [keep, setKeep] = useState(false)
  useEffect(() => { if (a.list && !(a.list in me)) api().me(a.list).then(e => setMe(m => ({ ...m, [a.list]: e })), () => setMe(m => ({ ...m, [a.list]: null }))) }, [a.list])
  const mine0 = me[a.list], base = a.list === cur ? S.people.map(p => ({ id: p.id, name: p.name, member: p.member })) : ppl[a.list] || []
  const people = [...base, ...extra.filter(e => e.list === a.list && !base.some(p => p.id === e.id))].filter(p => p.id !== mine0?.id && !(uid && p.member === uid))
  const picked = (id, name, list) => { if (list !== cur || !S.people.some(p => p.id === id)) setExtra(e => [...e, { id, name, list }]); setA(v => ({ ...v, person: id, present: '' })); setSheet(null); setOp('') }
  const allP = a.list === cur ? live(S).map(it => ({ id: it.id, name: it.name, for: it.for, bought: !!Object.keys(it.got).length })) : prs[a.list] || []
  const mine = allP.filter(p => !a.person || p.for.includes(a.person) || !p.for.length).sort((p, q) => p.bought - q.bought).slice(0, 12)
  const nm = id => id && mine0?.id === id ? 'Me (' + mine0.name + ')' : [...lists, ...people, ...allP].find(r => r.id === id)?.name || ''
  const tog = k => setOp(op === k ? '' : k)
  const save = async () => { if (!a.list || !a.person) return; setBusy(true); await saveAnswer(o, a.list, a.person, a.present, !a.present && !keep ? name : '') }
  const sub = [f.store, f.status === 'delivered' ? (f.at ? when(f.at).split(' at ')[0] : '') : f.eta ? arrives(f.eta) : ''].filter(Boolean).join(' · ')
  return <div className="flex flex-col gap-4">
    <button type="button" aria-label="Back" onClick={back} className="-ml-2 flex size-11 items-center justify-center"><ChevronLeft size={24} /></button>
    <h2 className="text-[32px] font-extrabold leading-tight">Match an order</h2>
    <div className="flex items-center gap-3 rounded-2xl bg-card p-3"><Pic f={f} i={i} x={x} size="size-12" /><span className="min-w-0"><b className="block">{x.name}</b><span className="text-sm text-mute">{sub}</span></span></div>
    {lists.length > 1 && <Pick label="Which list?" value={nm(a.list)} open={op === 'l'} onToggle={() => tog('l')} rows={lists.map((l, k) => <Row key={l.id} on={a.list === l.id} last={k === lists.length - 1} onClick={() => { setA({ list: l.id, person: '', present: '' }); setOp('') }}>{l.name}</Row>)} />}
    <Pick label="Who is it for?" value={nm(a.person)} open={op === 'p'} onToggle={() => tog('p')} rows={<>
      <Row on={!!mine0 && a.person === mine0.id} onClick={() => setSheet({ me: true })}>{mine0 ? 'Me (' + mine0.name + ')' : 'Me'}</Row>
      {people.map(p => <Row key={p.id} on={a.person === p.id} onClick={() => { setA({ ...a, person: p.id, present: '' }); setOp('') }}>{p.name}</Row>)}
      <Row last onClick={() => setSheet({ me: false })}><Plus size={18} className="text-pine" /><span className="font-semibold text-pine">Add someone</span></Row></>} />
    {sheet && <PersonSheet hid={a.list} me={sheet.me} entry={sheet.me ? mine0 : null} names={[...people, ...(mine0 ? [mine0] : [])].map(p => p.name)}
      close={() => setSheet(null)} done={(id, name) => { if (sheet.me) setMe(m => ({ ...m, [a.list]: { id, name, hides: m[a.list]?.hides || [] } })); picked(id, name, a.list) }} />}
    {a.person && <Pick label="Which present is it?" value={a.present ? nm(a.present) : 'A new present'} open={op === 'x'} onToggle={() => tog('x')} rows={<>{mine.map(p => <Row key={p.id} on={a.present === p.id} onClick={() => { setA({ ...a, present: p.id }); setOp('') }}><span className="min-w-0 flex-1 truncate">{p.name}</span>{p.bought && <span className="rounded-full bg-pine px-2 py-0.5 text-xs font-semibold text-white">Bought</span>}</Row>)}
      <Row last on={!a.present} onClick={() => { setA({ ...a, present: '' }); setOp('') }}><Plus size={18} className="text-pine" /><span className="font-semibold text-pine">Add as a new present</span></Row></>} />}
    {a.person && !a.present && isVague(x) && <NameBox x={x} store={f.store} name={name} setName={setName} keep={keep} setKeep={setKeep} />}
    <Button disabled={busy || !a.list || !a.person} onClick={save} className="min-h-12 rounded-2xl text-base">{!a.person ? 'Pick who it is for' : 'Save'}</Button>
    <button type="button" onClick={() => finish(o, '-', cur)} className="min-h-11 text-mute">Not a present</button>
  </div>
}

/* ---------- Several orders at once (Jake's pick, pick-several option 2) ---------- */
/* A group gift: one present on the open list for several people, made from the picked orders, bought for their total */
async function addGroup(os, people, name) { const cur = api().hid(); let id = ''
  const prices = os.map(o => o.x.price).filter(v => typeof v === 'number'), total = prices.length ? Math.round(prices.reduce((a, b) => a + b * 1, 0) * 100) / 100 : null
  const store = [...new Set(os.map(o => o.f.store).filter(Boolean))].join(', ').slice(0, 80)
  mutate(s => { id = nid('i'); const it = fixI(id, { name: String(name).trim().slice(0, 140), brand: '', color: '', size: '', price: total, store, note: 'Group gift from your email: ' + os.map(o => o.x.name).join(', ').slice(0, 300),
    for: people.filter(p => s.people.some(q => q.id === p)), mode: 'shared', t: Date.now() }); if (!it) { id = ''; return } it.got._ = { price: total, store, at: Date.now(), rc: false, what: '' }; s.items[id] = it }, null, true)
  if (!id) return false
  const withPic = os.find(o => o.x.img); if (withPic) { const d = await picOf(withPic.f.id, withPic.i); if (d) photoWhenSaved(id, blobOf(d), 30, true) }
  for (const o of os) finish(o, id, cur)
  alert({ k: 'bought', t: getS().items[id]?.name + ' moved to Bought', at: Date.now() }); return true }
const Tick = () => <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
function Chip({ on, onClick, children }) {
  return <button type="button" role="checkbox" aria-checked={on} onClick={onClick} className={cn('inline-flex min-h-10 items-center gap-1.5 rounded-full border px-4 font-semibold', on ? 'border-pine bg-pine text-white' : 'border-line bg-bg')}>{on && <Tick />}{children}</button>
}
function SeveralSheet({ os, close, done, group0 = false }) {
  const S = getS(), uid = window.CT?.me?.(), people = S.people.filter(p => !(uid && p.member === uid))
  const guess = [...new Set(os.map(o => o.x.person).filter(id => people.some(p => p.id === id)))]
  const [group, setGroup] = useState(group0), [one, setOne] = useState(guess.length === 1 ? guess[0] : ''), [many, setMany] = useState(guess), [name, setName] = useState(''), [busy, setBusy] = useState(false)
  const [names, setNames] = useState({}), [kept, setKept] = useState({}), vg = os.filter(o => isVague(o.x))
  const priced = os.filter(o => typeof o.x.price === 'number'), total = Math.round(priced.reduce((a, o) => a + o.x.price * 1, 0) * 100) / 100
  const n = os.length, ok = group ? many.length > 0 && name.trim() : !!one
  const go = async () => { if (!ok || busy) return; setBusy(true)
    if (group) await addGroup(os, many, name); else for (const o of os) await saveAnswer(o, api().hid(), one, '', kept[kOf(o)] ? '' : names[kOf(o)] || '')
    done() }
  return <div className="fixed inset-0 z-[80] flex flex-col justify-end bg-black/40" onClick={e => { if (e.target === e.currentTarget) close() }}>
    <div role="dialog" aria-modal="true" aria-label={n === 1 ? 'Add 1 order' : 'Add ' + n + ' orders'} className="mx-auto flex max-h-[92dvh] w-full max-w-[560px] flex-col gap-4 overflow-y-auto rounded-t-3xl bg-bg px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-3">
      <span className="mx-auto h-1 w-10 rounded-full bg-line" />
      <h3 className="text-[22px] font-extrabold">{n === 1 ? 'Add 1 order' : 'Add ' + n + ' orders'}</h3>
      <div role="tablist" className="grid grid-cols-2 gap-1 rounded-xl bg-card p-1">{[['One person', false], ['Group gift', true]].map(([t, g]) => <button key={t} type="button" role="tab" aria-selected={group === g} onClick={() => setGroup(g)} className={cn('min-h-10 rounded-lg font-semibold', group === g ? 'bg-bg text-ink shadow' : 'text-mute')}>{t}</button>)}</div>
      <div className="flex flex-col gap-2"><b>Who is it for?</b>
        {people.length ? <div className="flex flex-wrap gap-2">{people.map(p => group
          ? <Chip key={p.id} on={many.includes(p.id)} onClick={() => setMany(many.includes(p.id) ? many.filter(x => x !== p.id) : [...many, p.id])}>{p.name}</Chip>
          : <Chip key={p.id} on={one === p.id} onClick={() => setOne(p.id)}>{p.name}</Chip>)}</div>
          : <p className="text-sm text-mute">Add a person to this list first.</p>}</div>
      {group ? <label className="flex flex-col gap-1"><span className="text-sm text-mute">Gift name</span>
        <input value={name} onChange={e => setName(e.target.value)} maxLength={140} placeholder="For example: Stocking stuffers" className="min-h-12 rounded-xl border-2 border-pine bg-bg px-3 text-base" />
        <span className="text-sm text-mute">{!priced.length ? 'None of these orders shows a price, so no price is added.' : 'Marked bought for ' + $(total) + (priced.length < n ? ', the total of the ' + priced.length + ' orders with a price. ' + (n - priced.length === 1 ? 'One has' : (n - priced.length) + ' have') + ' no price.' : ', the total of all ' + n + '.')}</span></label>
        : <><p className="-mt-1 text-sm text-mute">{n === 1 ? 'It goes on the list as a new present, marked bought.' : 'Each one goes on the list as its own present, marked bought.'}</p>
          {vg.length > 0 && <div className="flex flex-col gap-3 rounded-2xl bg-gold/25 p-4">
            <div className="flex items-center gap-3"><Sparkle size={24} className="shrink-0" /><b>What did you buy?</b></div>
            {vg.map(o => { const k = kOf(o); return <div key={k} className="flex flex-col gap-1.5">
              <span className="text-sm">{o.x.noname ? shopOf(o.f.store) + "'s email doesn't name the item." : <>{shopOf(o.f.store)} only called it <Q t={o.x.name} />.</>}</span>
              {kept[k] ? <p className="text-sm text-mute">Keeping <Q t={o.x.name} />. <button type="button" onClick={() => setKept({ ...kept, [k]: false })} className="font-semibold text-pine underline">Change name</button></p> : <>
                <input value={names[k] || ''} onChange={e => setNames({ ...names, [k]: e.target.value })} aria-label={'What did you buy? ' + o.x.name} maxLength={140} placeholder={'For example: ' + exampleOf(o.x.name)} className="min-h-12 w-full rounded-xl border-2 border-pine bg-bg px-3 text-base" />
                <button type="button" onClick={() => { setNames({ ...names, [k]: '' }); setKept({ ...kept, [k]: true }) }} className="self-start text-sm font-semibold text-pine">Keep <Q t={o.x.name} /></button></>}</div> })}</div>}</>}
      <Button disabled={!ok || busy} onClick={go} className="min-h-12 rounded-2xl text-base">{group ? 'Add group gift' : n === 1 ? 'Add 1 present' : 'Add ' + n + ' presents'}</Button>
    </div></div>
}

/* ---------- Order emails as plain lines, picked as presents, then filled in (Jake's pick, email choices option 1) ---------- */
const Bar = ({ n, all, onCancel, onAll }) => <div className="sticky top-0 z-10 -mx-5 flex min-h-14 items-center bg-pine px-5 text-white"><button type="button" onClick={onCancel} className="min-h-11 font-semibold">Cancel</button>
  <b className="flex-1 text-center text-lg" role="status">{n} picked</b>
  <button type="button" onClick={onAll} className="min-h-11 font-semibold">{all ? 'Clear all' : 'Pick all'}</button></div>
const Circle = ({ on }) => <span className={cn('flex size-7 shrink-0 items-center justify-center rounded-full border-2', on ? 'border-pine bg-pine text-white' : 'border-line bg-bg')}>{on && <Tick />}</span>
function Emails({ es, sel, setSel }) {
  const on = sel || []
  return <>{sel && sel.length ? <Bar n={sel.length} all={sel.length === es.length} onCancel={() => setSel(null)} onAll={() => setSel(sel.length === es.length ? [] : es.map(e => e.id))} />
    : <div><h3 className="text-lg font-bold">{es.length === 1 ? '1 order email' : es.length + ' order emails'}</h3><p className="text-sm text-mute">Tick the presents. We get the details for those only.</p></div>}
    {es.map(e => { const y = on.includes(e.id)
      return <button key={e.id} type="button" role="checkbox" aria-checked={y} onClick={() => setSel(y ? on.filter(x => x !== e.id) : [...on, e.id])} className={cn('flex items-center gap-3 rounded-2xl border-2 p-3 text-left', y ? 'border-pine bg-pine/10' : 'border-transparent bg-card')}>
        <Circle on={y} /><span className="min-w-0 flex-1"><span className="flex items-baseline gap-2"><b className="min-w-0 flex-1 truncate">{e.store}</b><span className="shrink-0 text-xs text-mute">{day(e.at)}</span></span>
          <span className="block truncate text-sm">{e.subject || e.snippet || 'No subject'}</span></span></button> })}
    {sel && sel.length > 0 && <div className="sticky bottom-0 z-10 -mx-5 mt-2 grid grid-cols-2 gap-3 border-t border-line bg-bg px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-4">
      <button type="button" onClick={async () => { const n = sel.length; if (!await ask({ title: n === 1 ? 'Mark 1 email as not a present?' : 'Mark ' + n + ' emails as not presents?', body: 'They leave this list.', yes: 'Not presents' })) return
        for (const id of sel) api().set(id, 'dismissed').catch(() => {}); set({ emails: M.emails.filter(e => !sel.includes(e.id)) }); setSel(null) }} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-line bg-bg font-semibold"><X size={18} />Not presents</button>
      <button type="button" onClick={() => { readEmails(es.filter(e => sel.includes(e.id))); setSel(null) }} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-pine font-semibold text-white"><Gift size={20} />Presents</button></div>}</>
}
const Names = ({ rows }) => rows.map((e, i) => <span key={e.id}>{i ? ', ' : ''}<span className="whitespace-nowrap">{e.store} · {day(e.at)}</span></span>)
const Lines = () => <span className="flex flex-col gap-2 pt-2" aria-hidden="true"><span className="h-2.5 w-11/12 rounded-full bg-line" /><span className="h-2.5 w-1/2 rounded-full bg-line" /></span>
function Getting({ r, leave }) {
  const n = r.rows.length
  return <>
    <button type="button" aria-label="Back" onClick={leave} className="-ml-2 flex size-11 items-center justify-center"><ChevronLeft size={24} /></button>
    <div><h2 className="text-[28px] font-extrabold leading-tight">Getting details</h2><p className="text-sm text-mute">{n === 1 ? 'For the 1 you picked' : 'For the ' + n + ' you picked'}</p></div>
    {r.rows.map(e => <div key={e.id} className="flex gap-3 rounded-2xl border border-line bg-bg p-3">
      <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-card"><span className="size-6 rounded-full border-[3px] border-gold border-t-transparent motion-safe:animate-spin" /></span>
      <span className="min-w-0 flex-1"><span className="flex items-baseline gap-2"><span className="min-w-0 flex-1 truncate text-sm text-mute">{e.store} · {day(e.at)}</span><span className="shrink-0 text-xs font-semibold text-[#7a5400]">Getting details</span></span><Lines /></span></div>)}
    <p className="text-sm text-mute" role="status">You can leave this screen. We'll keep going.</p></>
}
function Found({ r, back }) {
  const m = useM(), [group, setGroup] = useState(false), [sheet, setSheet] = useState(false), [busy, setBusy] = useState(false)
  const os = waiting().filter(o => r.ids.includes(o.f.id)), failed = r.rows.filter(e => r.failed.includes(e.id) && m.emails.some(x => x.id === e.id))
  const none = r.rows.filter(e => !failed.includes(e) && !M.finds.some(f => f.id === e.id) && !m.emails.some(x => x.id === e.id))
  const n = os.length
  return <>
    <button type="button" aria-label="Back" onClick={back} className="-ml-2 flex size-11 items-center justify-center"><ChevronLeft size={24} /></button>
    <div><h2 className="text-[28px] font-extrabold leading-tight">{n === 1 ? '1 present found' : n + ' presents found'}</h2><p className="text-sm text-mute">From the emails you picked</p></div>
    {os.map(o => <div key={kOf(o)} className="flex items-start gap-3 rounded-2xl bg-card p-3">
      <Pic f={o.f} i={o.i} x={o.x} size="size-12" />
      <span className="min-w-0 flex-1"><span className="flex items-start gap-2"><b className={cn('min-w-0 flex-1', o.x.noname && 'font-semibold text-mute')}>{o.x.noname ? 'No item name in the email' : o.x.name}</b>
        {typeof o.x.price === 'number' ? <b className="shrink-0 text-pine">{$(o.x.price)}</b> : <span className="shrink-0 text-sm text-mute">No price</span>}</span>
        <span className="block text-sm text-mute">{o.f.store} · {day(o.f.at)}</span>
        <span className={cn('mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold', PILL[o.f.status] || PILL.ordered)}>{STATUS[o.f.status] || 'Ordered'}</span></span></div>)}
    {failed.length > 0 && <div className="flex flex-col gap-2 rounded-2xl border border-line p-3">
      <p className="text-sm"><b>Couldn't get the details for <Names rows={failed} />.</b> It's still in your order emails.</p>
      <button type="button" disabled={busy} onClick={async () => { setBusy(true); await readEmails(failed) }} className="inline-flex min-h-11 items-center justify-center gap-1 self-start rounded-full border border-line px-4 text-sm font-semibold text-pine"><Refresh size={15} />Try again</button></div>}
    {none.length > 0 && <p className="text-sm text-mute"><Names rows={none} />: nothing to add. The order was canceled or returned, or it was already answered.</p>}
    {n > 0 ? <><div className="h-36" /><div className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-bg"><div className="mx-auto flex max-w-[560px] flex-col gap-3 px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-4">
      <div role="tablist" className="grid grid-cols-2 gap-1 rounded-xl bg-card p-1">{[['One person', false], ['Group gift', true]].map(([t, g]) => <button key={t} type="button" role="tab" aria-selected={group === g} onClick={() => setGroup(g)} className={cn('min-h-10 rounded-lg font-semibold', group === g ? 'bg-bg text-ink shadow' : 'text-mute')}>{t}</button>)}</div>
      <Button onClick={() => setSheet(true)} className="min-h-12 rounded-2xl text-base">Choose who they are for</Button></div></div></>
      : !failed.length && <Button onClick={back} className="min-h-12 rounded-2xl text-base">Done</Button>}
    {sheet && <SeveralSheet key={String(group)} os={os} group0={group} close={() => setSheet(false)} done={() => { setSheet(false); back() }} />}</>
}

/* ---------- Email updates before Gmail is connected: one big Connect button (Jake's pick, light bulb option 3, page two) ---------- */
function NotConnected({ close }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [days, setDays] = useState(30)
  return <>
    <button type="button" aria-label="Back" onClick={close} className="-ml-2 flex size-11 items-center justify-center"><ChevronLeft size={24} /></button>
    <h2 className="text-[32px] font-extrabold leading-tight">Email updates</h2>
    <div className="flex flex-col items-center gap-3 pt-2 text-center">
      <span className="flex size-20 items-center justify-center rounded-[20px] bg-gold/25"><Mail size={56} /></span>
      <p className="max-w-80 text-mute">Connect Gmail and we'll add what you buy online, then tell you when it arrives.</p></div>
    <div className="pt-4"><BackPick days={days} setDays={setDays} /></div>
    <button type="button" disabled={busy} onClick={async () => { setBusy(true); if (!await connect(setErr, days)) setBusy(false) }} className="mt-6 min-h-12 rounded-2xl bg-pine font-semibold text-white">Connect Gmail</button>
    <p className="text-center text-xs text-mute">Works with Gmail only. We read just order and shipping emails. Google shows a warning that the app isn't verified yet: tap Advanced, then Go to Checked Twice.</p>
    {err && <p role="alert" className="text-center text-sm font-semibold text-bad">{err}</p>}
  </>
}

/* ---------- The light bulb in the header with a red 1 until Gmail is connected (Jake's pick, light bulb option 2, page one) ---------- */
export function MailBulb({ cls = 'rdfb' }) {
  const m = useM(); if (!m.loaded || m.accounts.length) return null
  return <button type="button" className={cn(cls, 'relative')} aria-label="Tip: connect Gmail" onClick={openMail}><Bulb /><span className="absolute -right-1 -top-1 flex size-5 items-center justify-center rounded-full bg-cran text-[11px] font-bold text-white">1</span></button>
}

/* ---------- 1. Email updates ---------- */
export function MailPage() {
  const m = useM(), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [more, setMore] = useState(false), [sel, setSel0] = useState(null), [esel, setEsel0] = useState(null), [sheet, setSheet] = useState(false)
  const setSel = v => { setSel0(v); if (v) setEsel0(null) }, setEsel = v => { setEsel0(v); if (v) setSel0(null) } // one list is picked from at a time
  /* back from Google's sign-in page: #mail=ok, or why it didn't work */
  useEffect(() => { const h = () => { const v = (location.hash.match(/[#&]mail=([a-z_]+)/) || [])[1]; if (!v) return
    history.replaceState(null, '', location.href.split('#')[0]); set({ ask: null }); openMail()
    alert({ k: v === 'ok' ? 'bought' : 'note', t: { ok: 'Gmail connected. We\'ll check it for orders.', cancelled: 'Nothing was connected.', too_many: 'You can connect up to 5 addresses.' }[v] || "Gmail didn't connect. Try again.", at: Date.now() }) }
    h(); addEventListener('hashchange', h); refresh().then(() => { resume(); onOpen() }); return () => removeEventListener('hashchange', h) }, [])
  const check = async () => { setBusy(true); setErr(''); set({ checking: true }); const r = await api().call({ action: 'check' }).catch(() => null); await refresh(); setBusy(false); set({ checking: false })
    setErr(r?.wait ? 'Checked a moment ago. Try again in a minute or two.' : r?.error ? "Couldn't check just now. Try again in a minute." : r?.errors?.length ? "Gmail couldn't be checked. See above." : r?.found ? '' : 'No new orders.') }
  if (m.ask && !m.open && !m.accounts.length) return <Offer final={m.ask.final} onClose={() => set({ ask: null })} />
  if (!m.open) return null
  const close = () => set({ open: false, ans: null }), w = waiting()
  return <div role="dialog" aria-modal="true" aria-label="Email updates" className="fixed inset-0 z-[70] overflow-y-auto bg-bg"><div className="mx-auto flex max-w-[560px] flex-col gap-4 px-5 pb-10 pt-[max(16px,env(safe-area-inset-top))]">
    {m.loaded && !m.accounts.length ? <NotConnected close={close} /> : m.reading && !m.ans ? m.reading.busy ? <Getting r={m.reading} leave={close} /> : <Found key={m.reading.t} r={m.reading} back={clearRead} /> : m.ans ? isVague(m.ans.x) && !m.ans.form ? <PickPresent key={m.ans.f.id + m.ans.i} o={m.ans} back={() => set({ ans: null })} toForm={() => set({ ans: { ...m.ans, form: true } })} /> : <Answer key={m.ans.f.id + m.ans.i + (m.ans.form ? 'f' : '')} o={m.ans} back={() => set({ ans: null })} /> : <>
      <button type="button" aria-label="Back" onClick={close} className="-ml-2 flex size-11 items-center justify-center"><ChevronLeft size={24} /></button>
      <h2 className="text-[32px] font-extrabold leading-tight">Email updates</h2>
      {m.accounts.map(a => <div key={a.id} className="flex items-start gap-3 rounded-2xl bg-card p-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-gold/25"><Mail size={28} /></span>
        <span className="min-w-0 flex-1"><b className="block [overflow-wrap:anywhere]">{a.address.split('@')[0]}@<wbr />{a.address.split('@').slice(1).join('@')}</b>
          <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1"><span className="flex-1 whitespace-nowrap text-sm text-mute">{a.last_check ? 'Checked ' + clock(a.last_check) : 'Not checked yet'}</span>
            <button type="button" disabled={busy} onClick={check} className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-line px-3 text-sm font-semibold text-pine"><Refresh size={15} />{busy ? 'Checking…' : 'Check now'}</button></span>
          {a.error && <span className="block text-sm font-semibold text-bad">{ERR[a.error] || ERR.failed}</span>}</span></div>)}
      {err && <p role="status" className="text-sm text-mute">{err}</p>}
      {m.accounts.length > 0 && <BackCard accounts={m.accounts} />}
      {m.emails.length > 0 && <Emails es={m.emails} sel={esel} setSel={setEsel} />}
      {w.length > 0 ? <>{sel ? <Bar n={sel.length} all={sel.length === w.length} onCancel={() => setSel(null)} onAll={() => setSel(sel.length === w.length ? [] : w.map(kOf))} />
        : <div className="flex items-center gap-2"><h3 className="flex-1 text-lg font-bold">{w.length === 1 ? '1 order to answer' : w.length + ' orders to answer'}</h3>
          {w.length > 1 && <button type="button" onClick={() => setSel([])} className="min-h-11 shrink-0 text-sm font-semibold text-pine">Pick several</button>}</div>}
        {w.map(o => { const k = kOf(o), on = !!sel && sel.includes(k)
          return <button key={k} type="button" {...(sel ? { role: 'checkbox', 'aria-checked': on } : {})} onClick={() => sel ? setSel(on ? sel.filter(x => x !== k) : [...sel, k]) : set({ ans: o })} className={cn('flex items-center gap-3 rounded-2xl border-2 p-3 text-left', on ? 'border-pine bg-pine/10' : 'border-transparent bg-card')}>
          {sel && <Circle on={on} />}
          <Pic f={o.f} i={o.i} x={o.x} /><span className="min-w-0 flex-1"><b className="block">{o.x.name}</b>
            <span className="block text-sm text-mute">{[o.f.store, o.f.status === 'delivered' ? (o.f.at ? when(o.f.at).split(' at ')[0] : '') : o.f.eta ? arrives(o.f.eta) : ''].filter(Boolean).join(' · ')}</span>
            <span className="mt-1 flex items-center"><span className={cn('rounded-full px-2 py-0.5 text-xs font-semibold', PILL[o.f.status] || PILL.ordered)}>{STATUS[o.f.status] || 'Ordered'}</span>{!sel && <span className="ml-auto font-semibold text-pine">Answer</span>}</span></span></button> })}
        {sel && <div className="sticky bottom-0 z-10 -mx-5 mt-2 grid grid-cols-2 gap-3 border-t border-line bg-bg px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-4">
          <button type="button" disabled={!sel.length} onClick={async () => { const os = w.filter(o => sel.includes(kOf(o))); if (!await ask({ title: os.length === 1 ? 'Mark 1 order as not a present?' : 'Mark ' + os.length + ' orders as not presents?', body: "They leave this list and nothing is added.", yes: 'Not presents' })) return
            for (const o of os) finish(o, '-', api().hid()); setSel(null) }} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-line bg-bg font-semibold disabled:opacity-50"><X size={18} />Not presents</button>
          <button type="button" disabled={!sel.length} onClick={() => setSheet(true)} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-pine font-semibold text-white disabled:opacity-50"><Gift size={20} />Presents</button></div>}
        {sheet && sel && <SeveralSheet os={w.filter(o => sel.includes(kOf(o)))} close={() => setSheet(false)} done={() => { setSheet(false); setSel(null) }} />}</>
        : m.loaded && !m.emails.length && <p className="text-mute">No orders to answer. New ones show up here by themselves.</p>}
      <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="flex items-center gap-1 self-start text-sm text-mute">Gmail settings<ChevronDown size={16} className={cn('transition', more && 'rotate-180')} /></button>
      {more && <div className="flex flex-col gap-2 text-sm">{m.accounts.map(a => <button key={a.id} type="button" className="self-start text-mute underline" onClick={async () => { if (!await ask({ title: 'Remove ' + a.address + '?', body: 'Checked Twice stops checking it for orders. You can connect it again any time.', yes: 'Remove' })) return; try { await api().remove(a.id); refresh() } catch (e) { setErr("Couldn't remove it. Try again.") } }}>Remove {a.address}</button>)}
        <Another setErr={setErr} />
        <p className="text-mute">Checked Twice reads only order and shipping emails, and can't send, delete or change anything. <a className="underline" href="privacy.html" target="_blank" rel="noopener">Privacy</a></p></div>}
    </>}</div></div>
}

/* ---------- While email is being checked, a slowly turning gear under the title (Jake's pick, checking option 1) ---------- */
export function MailTag({ tag, cls = 'text-pine' }) {
  const m = useM(); if (!m.checking) return tag
  return <span className={cn('inline-flex items-center gap-1.5 font-semibold', cls)} role="status"><Gear size={22} className="motion-safe:animate-[spin_3s_linear_infinite]" />Checking twice…</span>
}

/* ---------- 4. Alerts on home: dark green banners with a bell (Jake's pick, option 4); tap X to clear ---------- */
export function MailAlerts({ onRed }) {
  const m = useM(), w = waiting().length, [, tick] = useState(0), [all, setAll] = useState(false)
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 60000); return () => clearInterval(t) }, [])
  const ago = t => Date.now() - t < 120000 ? 'Just now' : clock(t)
  const card = (k, t, sub, on, x) => <div key={k} className="flex items-center gap-3 rounded-full bg-pine py-2 pl-2 pr-1 text-white">
    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white"><Bell size={26} /></span>
    <button type="button" onClick={on} className="min-w-0 flex-1 text-left"><b className="block text-sm leading-snug">{t}</b>{sub && <span className="text-xs text-white/70">{sub}</span>}</button>
    {x ? <button type="button" aria-label="Close" onClick={x} className="flex size-11 shrink-0 items-center justify-center"><X size={20} /></button> : <span className="w-3" />}</div>
  const e = m.emails.length, r = m.reading && !m.reading.busy && !m.open ? m.reading.ids.length : 0 // details that came in after leaving the screen come first
  const cards = [...(r ? [card('r', r === 1 ? 'Details are ready for the email you picked' : 'Details are ready for the ' + r + ' emails you picked', 'Tap to choose who they are for', openMail)] : []),
    ...(w > 0 ? [card('w', w === 1 ? '1 order from your email to answer' : w + ' orders from your email to answer', 'Tap to answer', openMail)] : []),
    ...(e > 0 ? [card('e', e === 1 ? '1 order email to sort' : e + ' order emails to sort', 'Tap to pick the presents', openMail)] : []),
    ...m.alerts.map((a, n) => card(n + a.t, a.t, a.k === 'delivered' ? when(a.at) : a.k === 'later' ? 'Tap to open it' : ago(a.at), a.hid ? () => api().go(a.hid) : openMail, () => set({ alerts: M.alerts.filter(y => y !== a) })))]
  if (!cards.length) return null
  /* two at most, so the summary card stays in view on a phone; the rest fold under "N more" */
  const more = cards.length - 2
  return <div className="mb-3 mt-3 flex flex-col gap-2" role="region" aria-label="Email alerts">
    {all || more <= 0 ? cards : cards.slice(0, 2)}
    {more > 0 && <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className={cn('flex min-h-9 items-center gap-1 self-end text-sm font-semibold', onRed ? 'text-white' : 'text-pine')}>{all ? 'Show fewer' : more + ' more'}<ChevronDown size={16} className={cn('transition', all && 'rotate-180')} /></button>}
  </div>
}
