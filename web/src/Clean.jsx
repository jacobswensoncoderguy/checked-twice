/* Clean view (design lead and Jake, Dec 9 to 11), ported from the shared block: one summary line, people as circles with progress rings,
   the presents still to get as cards (or rows) per person, wrapped presents in each person's own paper, one present at a time,
   Every present, the Bought interview, one + to add, and the bottom bar. Same rules and records as Detailed. */
import { badField, Stuck } from './oops'
import { useState, useEffect, useRef, useSyncExternalStore } from 'react'
import { X, ChevronLeft, ChevronRight, Camera, Gift, Star, Check, List, Search, Plus, Share2, CircleHelp, Link2, PenLine, Images, SlidersHorizontal } from 'lucide-react'
import { Dialog, Button, cn } from './components/ui'
import { ask } from './ask'
import { mutate, undoLast, toast, getS, shared, useApp } from './store'
import { moveIt } from './Move'
import { usePhoto, phOf, canPhoto, addPhoto, dropPhoto, useAI } from './services'
import { pickPhotos, openAdd } from './Add'
import { money, num, https, nid, fixI, vf, paid, rowsFor, TAGS, counts, pasteBuy } from './model'
import { KS, VN, useView, setView, on, setOn, isOp, setOp, getView } from './view'

/* module state: the person picked, the open present, the sheets */
let C = { fil: '', cur: null, ov: false, add: null, buy: null, glow: '' }; const subs = new Set()
const set = p => { C = { ...C, ...p }; subs.forEach(f => f()) }
const useC = () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => C)
let ALL = [], EVERY = []

const MKS = [['star', 'Favorite'], ...TAGS]
const ini = (s, n) => (String(s).match(/\p{L}|\p{N}/gu) || ['?']).slice(0, n).join('').toUpperCase()
const ring = (g, n) => n ? Math.round(g / n * 100) : 0
const secLabel = (sec, pm, myP) => sec === myP ? 'My wishes' : sec === '_shared' ? 'Shared presents' : sec === '_none' ? 'Assign to a person' : pm[sec]?.name || 'Someone'
const smOf = it => { const h = window.shopMark?.(it.id, it.price); if (!h) return ''; try { return new DOMParser().parseFromString(h, 'text/html').querySelector('.shmt')?.textContent.trim() || '' } catch (e) { return '' } }
const Bow = () => <svg viewBox="0 0 64 42" aria-hidden="true" stroke="#8a5d0c" strokeWidth="1.6" strokeLinejoin="round"><path d="M29 23l-8 17 5-2 3 4 4-17zM35 23l8 17-5-2-3 4-4-17z" fill="#d39a22" /><path d="M32 21C22 3 3 1 5 14c2 11 19 11 27 7zM32 21C42 3 61 1 59 14c-2 11-19 11-27 7z" fill="#efb73a" /><path d="M32 21C25 11 14 9 14 15c0 5 11 7 18 6zM32 21c7-10 18-12 18-6 0 5-11 7-18 6z" fill="#b9821a" stroke="none" opacity=".55" /><path d="M10 9c4-4 11-3 15 1M54 9c-4-4-11-3-15 1" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity=".55" /><rect x="27.5" y="16" width="9" height="10" rx="3" fill="#e3a82b" /></svg>
const Wrap = ({ see }) => <span className={cn('cwrap', see && 'see')}><Bow /><b>Wrapped</b></span>

/* Every present this person may see, one per person it counts for, in page order. */
export function presents(S, pm, secs, myP, filt, ro) {
  const xs = []; secs.forEach((sec, si) => {
    for (const { it, key } of rowsFor(S, sec, pm)) {
      if (filt && !(filt === 'star' ? it.star : it.tags.includes(filt))) continue
      const g = it.got[key], wish = sec === myP && vf(it, pm).join() === sec
      xs.push({ k: it.id + '|' + key, it, key, sid: sec, sec: secLabel(sec, pm, myP), pp: 'pp' + si % 6, name: g?.what || it.name, price: g ? money(paid(it, key)) : it.price != null ? money(it.price) : '',
        got: !!g, wish, wont: !g && it.d === 'wont', buy: !g && !wish && !ro && it.d !== 'wont', will: !g && !wish && !ro && it.d === 'wont', unbuy: !!g && !ro, up: canPhoto(it.id) && !ro, mk: !ro, tg: [...(it.star ? ['star'] : []), ...it.tags],
        sub: [it.brand, it.color].filter(Boolean).join(' · '), size: it.size, store: g?.store || it.store, url: https(it.url) ? it.url : '', note: it.note, sm: g ? '' : smOf(it) })
    } })
  return xs
}
const every = xs => xs.filter(x => !x.got).concat(xs.filter(x => x.got))

/* Buying and putting back, the same confirm and records as the cards in Detailed. */
/* Marking a present bought (Jake, Dec 11): a short interview, each step skippable. 1 Confirm the price and store, 2 Add a picture.
   Nothing is saved until the last step, and X leaves it unbought. Resolves true once it's saved. */
let buyRes = null
export const buyIt = (it, k, pre) => new Promise(res => { buyRes?.(false); buyRes = res; set({ buy: { id: it.id, k, pre: pre || null, step: 1 } }) })
const endBuy = v => { const r = buyRes; buyRes = null; set({ buy: null }); r?.(v) }
/* Will buy or Won't buy (restored Dec 12): a present you've decided against stays on the list, dimmed under Not buying, and counts in no total. */
export const willIt = (it, will) => mutate(s => { const x = s.items[it.id]; if (x) x.d = will ? 'will' : 'wont' }, (will ? 'Back on the list: ' : "Won't buy: ") + it.name)
const unbuyIt = (it, k, nm) => ask({ title: "Move back to Haven't Bought Yet?", body: nm + " leaves Completed purchases and goes back under Haven't Bought Yet.", yes: 'Move back' })
  .then(ok => { if (ok) mutate(s => { delete s.items[it.id]?.got[k] }, nm + " is back under Haven't Bought Yet"); return ok })
const tagIt = (it, m) => mutate(s => { const x = s.items[it.id]; if (!x) return; if (m === 'star') x.star = !x.star; else x.tags = x.tags.includes(m) ? x.tags.filter(t => t !== m) : TAGS.map(t => t[0]).filter(t => t === m || x.tags.includes(t)) })

const Marks = ({ x }) => x.tg.length ? <span className="cmk">{MKS.filter(m => x.tg.includes(m[0])).map(([k, l]) => k === 'star' ? <i key={k} className="m-star"><Star /><span className="csr">{l}</span></i> : <i key={k} className={'m-' + k}>{l}</i>)}</span> : null
function Tile({ x, rows, fil }) {
  const P = useView(), src = usePhoto(on(P, 'photo') ? phOf(x.it) : null), nc = x.got && !counts(x.it, x.key), st = x.got ? (nc ? 'Bought, not counted' : 'Bought') : x.wish ? 'Your wish' : x.wont ? "Won't buy" : '', nm = !src, c = useC()
  const open = () => set({ cur: x.k }), who = fil ? null : <span className="cwho">{x.sec}</span>
  if (rows) return <div id={'ck-' + x.k} className={cn('ctile crw', x.pp, x.got && 'got', x.wont && 'vwont', c.glow === x.k && 'glow')}><button type="button" className="cname" onClick={open}>
    <span className="cth" aria-hidden="true">{src ? <img alt="" src={src} /> : x.got ? null : <b>{ini(x.name, 2)}</b>}{x.got && <Wrap see={!!src} />}</span>
    <span className="crt">{who}<span className="cn">{x.name}</span><Marks x={x} />{x.sm && <span className="csm">{x.sm}</span>}</span>{x.price && <span className="cp">{x.price}</span>}{st && <span className="csr">, {st}</span>}{nc && <span className="cbad">Not counted</span>}</button></div>
  return <div id={'ck-' + x.k} className={cn('ctile', x.pp, nm && 'nm', x.got && 'got', x.wont && 'vwont', c.glow === x.k && 'glow')}>
    <div className="cph"><span className="cpo" aria-hidden="true" onClick={open}>{src ? <img alt="" src={src} /> : <span className={cn('cnm', x.name.length > 14 && 'cl')}><b>{x.name}</b></span>}</span>{x.got && <Wrap see={!!src} />}{!x.got && st && !nm && <span className="cbad">{st}</span>}</div>
    <button type="button" className="cname" onClick={open}>{who}<span className="cn">{x.name}</span><Marks x={x} />{x.sm && <span className="csm">{x.sm}</span>}{x.price && <span className="cp">{x.price}</span>}
      {!x.got && st && nm ? <><span className="csr">, </span><span className="cbad">{st}</span></> : st ? <span className="csr">, {st}</span> : null}{nc && <span className="cbad">Not counted</span>}</button></div>
}
const Chip = ({ x }) => { const P = useView(), src = usePhoto(on(P, 'photo') && !x.got ? phOf(x.it) : null)
  return <i className={cn(x.pp, x.got && 'got')}>{x.got ? '' : src ? <img alt="" src={src} /> : ini(x.name, 2)}</i> }
const Strip = ({ a, div }) => { const T = div ? 'div' : 'span'
  return <T className="cchips" aria-hidden="true">{a.slice(0, a.length > 6 ? 5 : 6).map(x => <Chip key={x.k} x={x} />)}{a.length > 6 && <em>+{a.length - 5}</em>}</T> }

/* The board. vm: the page's totals opened from the summary line. */
export function Board({ xs, filt, setFilt, mt, vm, setVm, you, onYou }) {
  const P = useView(), c = useC(), fil = xs.some(x => x.sid === c.fil) ? c.fil : ''
  const secs = []; for (const x of xs) { let o = secs.find(s => s.id === x.sid); if (!o) secs.push(o = { id: x.sid, n: x.sec, pp: x.pp, g: 0, t: 0 }); if (x.got) { if (counts(x.it, x.key)) { o.g++; o.t++ } } else if (!x.wish && x.buy && counts(x.it, x.key)) o.t++ }
  const sh = xs.filter(x => !fil || x.sid === fil), tb = sh.filter(x => !x.got && !x.wont), nbl = sh.filter(x => x.wont), got = sh.filter(x => x.got), og = on(P, 'got'), rows = P.lay === 'rows'
  const per = !fil && secs.length > 1, ps = secs.filter(s => tb.some(x => x.sid === s.id)), anyOpen = ps.some(s => isOp(P, 'p:' + s.id))
  ALL = tb.concat(nbl, og ? got : []); EVERY = every(xs)
  const grid = a => a.length ? <div className={cn('cgrid cmain', rows && 'crs', tb.length > 6 ? 'g8' : 'g6')}>{a.map(x => <Tile key={x.k} x={x} rows={rows} fil={fil} />)}</div> : null
  const wrp = (a, s) => a.length ? <div key={s?.id} className={cn('cwr', s?.pp)}>{s && <p className="cwl">{s.n} <span className="cbn">{gn(a)}</span></p>}<div className={cn('cgrid', rows && 'crs')}>{a.map(x => <Tile key={x.k} x={x} rows={rows} fil={s ? s.id : fil} />)}</div></div> : null
  /* Counts here agree with the summary line: a present left out of the totals (the car switched off) shows in Wrapped, marked not counted (reviewer, Dec 12). */
  const ga = xs.filter(x => x.got && counts(x.it, x.key)), g = ga.length, gn = a => a.filter(x => counts(x.it, x.key)).length, n = secs.reduce((a, s) => a + s.t, 0), sp = ga.reduce((a, x) => a + (num(x.price) || 0), 0)
  const line = (n ? `${g} of ${n} wrapped` : '') + (mt && on(P, 'price') && g ? `${n ? ' · ' : ''}$${Math.round(sp).toLocaleString('en-US')} spent` : '')
  const fl = filt ? (filt === 'star' ? 'Favorites' : TAGS.find(t => t[0] === filt)?.[1]) : ''
  const tbo = isOp(P, 'tb'), wro = isOp(P, 'wr'), nbo = isOp(P, 'nb')
  return <div className="cbd mx-auto w-[min(760px,calc(100%-24px))]">
    {(line || mt) && <button type="button" className="cml" disabled={!mt} aria-expanded={mt ? vm : undefined} onClick={() => { setVm(!vm); if (!vm) scrollTo({ top: 0, behavior: 'smooth' }) }}>{line || 'Totals'}{mt && <ChevronRight />}</button>}
    <div className="cppl" role="group" aria-label="Show presents for">
      {secs.length > 1 && <button type="button" className="call" aria-pressed={!fil} onClick={() => set({ fil: '' })}><span className="cring"><b>All</b></span><span>Everyone</span></button>}
      {secs.map(s => <button key={s.id} type="button" className={s.pp} aria-pressed={fil === s.id} aria-label={`${s.n}, ${s.g} of ${s.t} wrapped`} onClick={() => set({ fil: s.id })}><span className="cring" style={{ '--pct': ring(s.g, s.t) + '%' }}><b aria-hidden="true">{ini(s.n, 1)}</b></span><span aria-hidden="true">{s.n}</span></button>)}
      {you && <button type="button" className="cyou" onClick={onYou}><span className="cring"><b aria-hidden="true">+</b></span><span>You</span></button>}</div>
    {fl && <p className="cline"><span>Showing only {fl}.</span><button type="button" onClick={() => setFilt('')}>Show all</button></p>}
    {/* Still to get, then Wrapped as its own section (Jake, Dec 9: bought presents never hidden, every section starts closed with its count and chips;
        Dec 11: wrapped presents sit with their own person, in that person's paper). Dec 12: Wrapped had moved inside Still to get, so it showed only after opening that. */}
    {tb.length > 0 && <div className="csec cst"><button type="button" className="cbh" aria-expanded={tbo} onClick={() => setOp('tb', !tbo)}><span>Still to get <span className="cbn">{tb.length}</span></span><ChevronRight />{!tbo && <Strip a={tb} />}</button>
      {tbo && (per ? <><div className="cstc"><button type="button" onClick={() => setView(p => { const op = { ...p.op }; for (const s of ps) if (anyOpen) delete op['p:' + s.id]; else op['p:' + s.id] = 1; return { op } })}>{anyOpen ? 'Collapse all' : 'Expand all'}</button></div>
        {ps.map(s => { const its = tb.filter(x => x.sid === s.id), op = isOp(P, 'p:' + s.id), cg = got.filter(x => x.sid === s.id && counts(x.it, x.key))
          return <section key={s.id} className={cn('cps', s.pp)}><button type="button" className="cpsh" aria-expanded={op} onClick={() => setOp('p:' + s.id, !op)}><span className="cring" style={{ '--pct': ring(s.g, s.t) + '%' }}><b aria-hidden="true">{ini(s.n, 1)}</b></span><span className="cpn">{s.n}<small>{its.length} to get · {cg.length} wrapped</small></span><ChevronRight /></button>
            {op ? grid(its) : <Strip a={its} div />}</section> })}</> : grid(tb))}</div>}
    {nbl.length > 0 && <div className="csec cnb"><button type="button" className="cbh" aria-expanded={nbo} onClick={() => setOp('nb', !nbo)}><span>Not buying <span className="cbn">{nbl.length}</span></span><ChevronRight />{!nbo && <Strip a={nbl} />}</button>
      {nbo && grid(nbl)}</div>}
    {og && got.length > 0 && <div className="csec cwrs"><button type="button" className="cbh" aria-expanded={wro} onClick={() => setOp('wr', !wro)}><span>Wrapped <span className="cbn">{gn(got)}</span></span><ChevronRight />{!wro && <Strip a={got} />}</button>
      {wro && (per ? secs.map(s => wrp(got.filter(x => x.sid === s.id), s)) : wrp(got))}</div>}
    {!tb.length && !nbl.length && !(og && got.length) && <p className="cempty">{got.length ? 'Everything here is wrapped.' : xs.length ? 'No presents here yet.' : 'No presents yet. Tap + to add one.'}</p>}
    {got.length > 0 && !og && <p className="cline">{got.length} wrapped, hidden. Turn on Bought presents in What shows to see them.</p>}
  </div>
}

/* Jump to a present's card (search, Every present): show its person, open its sections, scroll, glow. */
export function cleanJump(k, glow) {
  const x = EVERY.find(y => y.k === k); if (!x) return false
  if (C.fil && x.sid !== C.fil) set({ fil: '' }); const P = getView(); for (const i of x.got ? ['wr'] : x.wont ? ['nb'] : ['tb', 'p:' + x.sid]) if (!isOp(P, i)) setOp(i, 1)
  setTimeout(() => { const t = document.getElementById('ck-' + k); if (!t) return; t.scrollIntoView({ block: 'center', behavior: 'smooth' }); t.querySelector('.cname')?.focus({ preventScroll: true })
    if (glow) { set({ glow: k }); setTimeout(() => C.glow === k && set({ glow: '' }), 1800) } }, 80)
  return true
}
/* Search and tabs jump by element id; in Clean the rows aren't on the page, so go to the card or the person instead. */
window.ctClean = id => { if (getView().v !== 'clean') return false
  if (id.startsWith('it-')) { const m = id.slice(3), i = m.lastIndexOf('-'); return cleanJump(m.slice(0, i) + '|' + m.slice(i + 1), true) }
  if (id.startsWith('sec-')) { set({ fil: id.slice(4) }); scrollTo({ top: 0, behavior: 'smooth' }); return true }
  return false }

const CHG = 'That present changed. Have another look.'
/* One at a time: a present full screen, decide, then the next. */
export function Deck() {
  const c = useC(), P = useView(), ap = useApp(), [msg, setMsg] = useState(null), sx = useRef(null), first = useRef(null), last = useRef(null)
  /* A present that went while its card was open stays on the card, so the next press says it changed instead of acting on another present. */
  let i = ALL.findIndex(x => x.k === c.cur); const x = !c.cur ? null : i >= 0 ? ALL[i] : last.current?.k === c.cur ? last.current : ALL[0]; if (i < 0) i = 0; if (x) last.current = x
  const src = usePhoto(x && on(P, 'photo') ? phOf(x.it) : null)
  useEffect(() => { if (!c.cur) return; const el = document.activeElement; document.body.style.overflow = 'hidden'; first.current?.focus(); setMsg(null)
    return () => { document.body.style.overflow = ''; el?.focus?.() } }, [!!c.cur])
  useEffect(() => { if (c.cur && !ALL.length) set({ cur: null }) })
  if (!x) return null
  const step = d => { const j = i + d; if (j >= 0 && j < ALL.length) { set({ cur: ALL[j].k }); setMsg(null) } }
  const close = () => { const k = x.k; set({ cur: null }); cleanJump(k, false) }
  const nx = ALL.slice(i + 1).find(y => !y.got && !y.wish && !y.wont)
  /* Restored Dec 12: when the present changed or went while the card was open, say so instead of doing nothing. */
  const gone = () => !getS().items[x.it.id] && (setMsg(CHG), true)
  const act = async a => {
    if (a !== 'later' && gone()) return
    if (a === 'later') { if (nx) set({ cur: nx.k }); else step(1); return setMsg(null) }
    if (a === 'buy') { if (await buyIt(x.it, x.key)) { setMsg('Wrapped: ' + x.name); if (nx) set({ cur: nx.k }) } return }
    if (a === 'wont' || a === 'will') { willIt(x.it, a === 'will'); setMsg((a === 'will' ? 'Back on the list: ' : "Won't buy: ") + x.name); if (a === 'wont' && nx) set({ cur: nx.k }); return }
    if (a === 'unbuy') { if (await unbuyIt(x.it, x.key, x.name)) setMsg(x.name + " is back under Haven't Bought Yet") } }
  const ln = [x.sub && <p key="s" className="cdl">{x.sub}</p>, x.size && <p key="z" className="cdl vsize">Size {x.size}</p>,
    x.store && <p key="t" className="cdl vstore">{x.url ? <a className="vlink-a" href={x.url} target="_blank" rel="noopener">{x.store}</a> : x.store}</p>, x.note && <p key="n" className="cdl vnote">{x.note}</p>]
  return <div className="cdk" role="dialog" aria-modal="true" aria-label="One present at a time" onKeyDown={e => { if (e.key === 'Escape') close(); else if (!e.target.matches('input')) { if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1) } }}>
    <div className="cdh"><button ref={first} type="button" aria-label="Back to all presents" onClick={close}><X /></button><button type="button" aria-label="Previous present" disabled={!i} onClick={() => step(-1)}><ChevronLeft /></button>
      <span className="cct" aria-live="polite">{i + 1} of {ALL.length} · {x.sec}</span><button type="button" aria-label="Next present" disabled={i >= ALL.length - 1} onClick={() => step(1)}><ChevronRight /></button></div>
    <div className={cn('cdb', x.pp)}>
      <div className="cdph" onPointerDown={e => { sx.current = e.clientX }} onPointerUp={e => { if (sx.current == null) return; const dx = e.clientX - sx.current; sx.current = null; if (Math.abs(dx) > 60) step(dx < 0 ? 1 : -1) }}>{src ? <img alt="" src={src} /> : <span><Gift /></span>}{x.got && <Wrap see={!!src} />}</div>
      {x.up && <label className="cdadd"><Camera /><span>{phOf(x.it) ? 'Change photo' : x.got ? 'Add a photo of what you bought' : 'Add a photo'}</span><input type="file" accept="image/*" aria-label={'Photo: ' + x.name} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) addPhoto(x.it.id, f) }} /></label>}
      {x.up && phOf(x.it) && <button type="button" className="cdrm" onClick={() => gone() || dropPhoto(x.it.id)}>Remove photo</button>}
      {x.buy && <button type="button" className="cdrm" onClick={() => moveIt(x.it)}>{shared() ? 'Move or save for later' : 'Save for later'}</button>}
      <h2>{x.name}</h2>{x.price && <div className="cdp vprice">{x.price}</div>}{ln}
      {x.mk && <div className="cdt" role="group" aria-label="Tags">{MKS.map(([k, l]) => <button key={k} type="button" data-cm={k} aria-pressed={x.tg.includes(k)} onClick={() => gone() || tagIt(x.it, k)}>{k === 'star' && <Star />}{l}</button>)}</div>}</div>
    {/* the page's own messages (Photo saved, with its Undo) show here while the card covers the page (reviewer, Dec 12: they sat behind the card) */}
    <div className="cdu" role="status">{msg ? <><span>{msg}</span>{msg !== CHG && <button type="button" onClick={() => { undoLast(); setMsg(null) }}>Undo</button>}</> : ap.toast && <><span>{ap.toast}</span>{ap.canUndo && <button type="button" onClick={() => undoLast()}>Undo</button>}</>}</div>
    <div className="cda" style={x.wish || x.got || x.will ? { gridTemplateColumns: '1fr' } : undefined}>
      {x.wish ? <p className="cdl wide">Your wish. Everyone else on the list can buy it; you won't see when they do.</p>
        : x.got ? (x.unbuy ? <button type="button" className="wide" onClick={() => act('unbuy')}>Not bought yet</button> : <p className="cdl wide">Bought.</p>)
        : x.will ? <button type="button" className="wide" data-ca="will" onClick={() => act('will')}>Will buy after all</button>
        : x.buy ? <><button type="button" data-ca="buy" onClick={() => act('buy')}>Bought it</button><button type="button" onClick={() => act('later')}>Skip</button><button type="button" data-ca="wont" onClick={() => act('wont')}>Won't buy</button></> : null}</div>
  </div>
}

/* Every present: one sheet to jump straight to any card. */
export function Every() {
  const c = useC(), P = useView(), ref = useRef(null)
  useEffect(() => { if (!c.ov) return; const el = document.activeElement; ref.current?.focus(); return () => el?.focus?.() }, [c.ov])
  if (!c.ov) return null
  const g = new Map(); for (const x of EVERY) { if (x.got && !on(P, 'got')) continue; if (!g.has(x.sid)) g.set(x.sid, { n: x.sec, r: [] }); g.get(x.sid).r.push(x) }
  return <div className="covs" onClick={e => e.target === e.currentTarget && set({ ov: false })} onKeyDown={e => e.key === 'Escape' && set({ ov: false })}>
    <div role="dialog" aria-modal="true" aria-labelledby="covH"><div className="covh"><h2 id="covH">Every present</h2><button ref={ref} type="button" className="covx" aria-label="Close" onClick={() => set({ ov: false })}><X /></button></div>
      {g.size ? [...g.entries()].map(([id, s]) => { const b = s.r.filter(x => x.got).length, n = s.r.filter(x => !x.wish).length
        return <div key={id}><h3>{s.n}<span>{n ? b + ' of ' + n + ' bought' : ''}</span></h3><ul>{s.r.map(x => <li key={x.k}><button type="button" className={x.got ? 'got' : ''} onClick={() => { set({ ov: false }); cleanJump(x.k, true) }}>
          <span className="ck">{x.got && <Check />}</span><span>{x.name}{x.got && <span className="csr">, bought</span>}</span><ChevronRight className="chv" /></button></li>)}</ul></div> }) : <p>No presents yet.</p>}</div></div>
}

/* After a purchase: add a photo of what was bought? The purchase is already saved; No photo needed closes it. */
export function BuyFlow({ S }) {
  const c = useC(), b = c.buy, it = b && S.items[b.id], [e, setE] = useState(''), [busy, setBusy] = useState(false), ref = useRef(null)
  useEffect(() => { setE(''); ref.current?.focus(); ref.current?.select?.() }, [b?.step, b?.id]) // the price is selected, so typing replaces it
  useEffect(() => { if (b && (!it || it.got[b.k])) endBuy(false) })
  if (!b || !it) return null
  const pre = b.pre, price0 = pre?.price ?? it.price, store0 = pre ? pre.store : it.store
  const save = async file => { setBusy(true)
    const ok = mutate(s => { const x = s.items[it.id]; if (!x) return; if (https(pre?.url)) { x.url = pre.url; x.store = String(pre.store || '').slice(0, 80) } x.got[b.k] = { price: b.price !== undefined ? b.price : price0 ?? null, store: b.store ?? store0 ?? '', what: '', at: Date.now(), rc: false } }, 'Moved to Completed purchases')
    if (ok && file) { const was = phOf(it)?.[1]; await addPhoto(it.id, file, true); const now = getS().items[it.id]; if (now && phOf(now)?.[1] !== was) toast('Moved to Completed purchases, with its photo', true) }
    setBusy(false); endBuy(!!ok) }
  const step1 = ev => { ev.preventDefault(); const f = ev.target, price = num(f.elements.price.value.trim()); if (Number.isNaN(price)) return badField(f, 'price', setE, 'Type the price as a number, like 24.99.')
    set({ buy: { ...b, price, store: f.elements.store.value.trim().slice(0, 80), step: 2 } }) }
  const pick = ev => { const fl = ev.target.files?.[0]; ev.target.value = ''; if (fl) save(fl) }
  return <div className="cpq" onClick={ev => ev.target === ev.currentTarget && !busy && endBuy(false)} onKeyDown={ev => ev.key === 'Escape' && !busy && endBuy(false)}>
    <div role="dialog" aria-modal="true" aria-labelledby="cbyH"><div className="cbyt"><span>Step {b.step} of 2</span><button type="button" className="cbyx" aria-label="Close, leave it unbought" disabled={busy} onClick={() => endBuy(false)}><X /></button></div>
      {b.step === 1 ? <form onSubmit={step1} noValidate><h2 id="cbyH">Confirm the price</h2><p>{it.name}. Include shipping and any fees.</p>
        <div className="cbyf"><label>Price paid ($)<input ref={ref} name="price" inputMode="decimal" defaultValue={price0 ?? ''} placeholder="0.00" autoComplete="off" /></label><label>Store<input name="store" maxLength={80} defaultValue={store0 || ''} autoComplete="off" onPaste={pasteBuy} /></label></div>
        <Stuck msg={e} className="cbye" />
        <div className="cpa"><button type="submit" className="cbyp">Confirm</button><button type="button" onClick={() => set({ buy: { ...b, step: 2 } })}>Skip{price0 != null ? ', keep ' + money(price0) : ''}</button></div></form>
      : <><h2 id="cbyH">Add a picture</h2><p>A photo of the present, the order or the receipt. It shows on its card, for the same people who can see the present.</p>
        <div className="cpa"><label><Camera /><span>{busy ? 'Saving…' : 'Take a photo'}</span><input ref={ref} type="file" accept="image/*" capture="environment" disabled={busy} onChange={pick} /></label><label><span>Choose from photos</span><input type="file" accept="image/*" disabled={busy} onChange={pick} /></label><button type="button" disabled={busy} onClick={() => save(null)}>Skip, no picture</button></div></>}
    </div></div>
}

/* One + : who it's for, then Paste a link, Type it or Add photos. Saves exactly as the add form under each person does. */
export const openSheet = who => set({ add: { who: who ?? C.fil, m: 'type', t: [] } })
export function AddSheet({ adders, S }) {
  const c = useC(), a = c.add, ai = useAI(), [e, setE] = useState(''), ref = useRef(null)
  useEffect(() => { if (a) { setE(''); ref.current?.focus() } }, [!!a])
  if (!a || !adders.length) return null
  const w = adders.find(x => x.id === a.who) || adders[0], upd = p => set({ add: { ...a, ...p } }), close = () => set({ add: null })
  const sub = ev => { ev.preventDefault(); const f = ev.target, v = k => (f.elements[k]?.value || '').trim(), name = v('name'), price = num(v('price')), url = v('url')
    if (!name) return badField(f, 'name', setE, 'Type what the present is.'); if (Number.isNaN(price)) return badField(f, 'price', setE, 'Type the price as a number, like 24.99.'); if (url && !https(url)) return badField(f, 'url', setE, 'The link has to start with https://. Copy it from the store page, or leave it empty.')
    const sec = w.id; mutate(s => { const id = nid('i'), it = fixI(id, { name, price, url, for: sec === '_shared' ? s.people.map(p => p.id) : sec.startsWith('_') ? [] : [sec], mode: 'shared', t: Date.now(), star: a.t.includes('star'), tags: a.t }); if (it) s.items[id] = it }, 'Added for ' + w.n + ': ' + name)
    close() }
  return <div className="cas" onClick={ev => ev.target === ev.currentTarget && close()} onKeyDown={ev => ev.key === 'Escape' && close()}>
    <div role="dialog" aria-modal="true" aria-labelledby="casH"><div className="cah"><h2 id="casH">Add a present</h2><button type="button" aria-label="Close" onClick={close}><X /></button></div>
      <p className="cal" id="casF">For</p><div className="cafor" role="group" aria-labelledby="casF">{adders.map(x => <button key={x.id} type="button" className={x.pp} aria-pressed={x.id === w.id} onClick={() => upd({ who: x.id })}>{x.n}</button>)}</div>
      <div className="cam" role="group" aria-label="How to add">
        <button type="button" aria-pressed={a.m === 'link'} onClick={() => upd({ m: 'link' })}><Link2 /><span>Paste a link</span></button>
        <button type="button" aria-pressed={a.m === 'type'} onClick={() => upd({ m: 'type' })}><PenLine /><span>Type it</span></button>
        <button type="button" onClick={() => { close(); ai.photo ? pickPhotos(w.id) : openAdd(w.id) }}><Images /><span>Add photos</span></button></div>
      <form className={cn('caf', w.pp)} noValidate onSubmit={sub} key={w.id + a.m}>
        {a.m === 'link' && <label>Link<input name="url" type="url" inputMode="url" placeholder="https://" autoComplete="off" /></label>}
        <label>What is it?<input ref={ref} name="name" maxLength={120} autoComplete="off" /></label>
        <label>Price (optional)<input name="price" inputMode="decimal" placeholder="$" autoComplete="off" /></label>
        {!w.mine && <div className="cdt" role="group" aria-label="Tags">{MKS.map(([k, l]) => <button key={k} type="button" data-cat={k} aria-pressed={a.t.includes(k)} onClick={() => upd({ t: a.t.includes(k) ? a.t.filter(y => y !== k) : [...a.t, k] })}>{k === 'star' && <Star />}{l}</button>)}</div>}
        <p className="cae" role="alert">{e}</p><button type="submit">Add for {w.n}</button></form></div></div>
}

/* The bottom bar: List, Search, Add, Share, Help. */
export function BottomBar({ onFind, onAdd }) {
  const B = [['list', 'List', List, () => set({ ov: true })], ['find', 'Search', Search, onFind], ['add', 'Add a present', Plus, onAdd],
    ['share', 'Share', Share2, () => document.querySelector('[data-share]')?.click()],
    ['help', 'Help', CircleHelp, () => { const s = document.querySelector('[aria-label="How this page works"]'); if (!s) return; s.scrollIntoView({ block: 'center' }); setTimeout(() => s.click(), 120) }]]
  return <nav className="rdnav" aria-label="Main">{B.map(([k, l, I, f]) => k === 'add' ? <button key={k} type="button" className="rdadd" aria-label={l} onClick={f}><I /></button>
    : <button key={k} type="button" onClick={f} aria-haspopup={k === 'list' ? 'dialog' : undefined}><I /><span>{l}</span></button>)}</nav>
}

/* Detailed or Clean, and What shows. Switching views just switches; What shows opens only from its own button (Dec 11). */
export function ViewBar() {
  const P = useView(), [o, setO] = useState(false)
  return <div className="vbar mx-auto w-[min(760px,calc(100%-24px))]">
    <div className="vsw" role="group" aria-label="View">{['detail', 'clean'].map(v => <button key={v} type="button" aria-pressed={v === P.v} onClick={() => { if (v !== P.v) { setView(() => ({ v })); if (v !== 'clean') set({ cur: null, ov: false }) } }}>{VN[v]}</button>)}</div>
    <button type="button" className="vopt" aria-haspopup="dialog" onClick={() => setO(true)}><SlidersHorizontal /><span>What shows</span></button>
    <Dialog open={o} onOpenChange={setO} title={VN[P.v] + ' view: what shows'} desc="Tick what you want to see in this view. Change it any time with What shows at the top.">
      {P.v === 'clean' && <><p className="mb-1.5 font-bold">Layout</p><div className="vsw mb-3.5" role="group" aria-label="Layout">{[['cards', 'Cards'], ['rows', 'Rows']].map(([v, l]) => <button key={v} type="button" aria-pressed={P.lay === v} onClick={() => setView(() => ({ lay: v }))}>{l}</button>)}</div></>}
      <div className="mb-3.5 grid grid-cols-2 gap-x-3 gap-y-0.5">{KS.filter(x => P.v === 'detail' || x[4]).map(([k, l]) => <label key={k} className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[15px]"><input type="checkbox" className="size-[22px] accent-pine" checked={on(P, k)} onChange={e => setOn(k, e.target.checked)} />{l}</label>)}</div>
      <Button className="w-full" onClick={() => setO(false)}>Done</Button></Dialog>
  </div>
}

/* Detailed: a progress bar under each person, and a note when bought presents are hidden. */
export function Prog({ rows, filt }) {
  let g = 0, n = 0; for (const r of rows) { if (!counts(r.it, r.key)) continue; if (r.it.got[r.key]) { g++; n++ } else n++ }
  const P = useView()
  return <>{g > 0 && !on(P, 'got') && <p className="mb-2 text-sm font-semibold text-mute">{g} bought, hidden. Turn on Bought presents in What shows to see them.</p>}
    {n > 0 && <div className={cn('prog vprog', g === n && 'done')}><span className="pb" role="progressbar" aria-valuemin={0} aria-valuemax={n} aria-valuenow={g} aria-label="Bought"><i style={{ width: Math.round(g / n * 100) + '%' }} /></span><span className="pt">{filt ? `${g} of the ${n} shown are bought` : `${g} of ${n} bought`}</span></div>}</>
}
export const useClean = useC
export const cleanSet = set
