/* Clean view (design lead and Jake, Dec 9 to 11), ported from the shared block: one summary line, people as circles with progress rings,
   the presents still to get as cards (or rows) per person, wrapped presents in each person's own paper, one present at a time,
   Every present, the Bought interview, one + to add, and the bottom bar. Same rules and records as Detailed. */
import { SeeLine, SeeMarks, seeOn, valOf, AdultOnPage, AdultLook, AdultAsk, useAdult, asked } from './Seen'
import { badField, Stuck } from './oops'
import { useState, useEffect, useRef, useSyncExternalStore } from 'react'
import { X, Hourglass, Trash2, ChevronLeft, ChevronRight, ChevronDown, Camera, Gift, Star, Check, Search, Plus, Link2, PenLine, Images, SlidersHorizontal, Users, Shirt, Pants, Shoe, Tag, Cake, Lock, More, Tree, Santa, Elephant, Heart, ShoppingBag, Receipt, PROD } from './icons'
import { Dialog, Button, cn } from './components/ui'
import { ask } from './ask'
import { mutate, undoLast, toast, getS, useApp } from './store'
import { moveIt } from './Move'
import { MergeBtn } from './Merge'
import { deleteForGood, DeleteBtn } from './delgood'
import { usePhoto, phOf, canPhoto, addPhoto, dropPhoto, useAI } from './services'
import { pickPhotos, openAdd } from './Add'
import { BestLine, editIt } from './List'
import { Swipe } from './swipe'
import { EveryoneFields, everyoneOf } from './everyone'
import { money, num, https, nid, fixI, vf, paid, rowsFor, TAGS, counts, pasteBuy, typeOf, GRPS, GRPN, gi, whoLabel, PM, bdLabel } from './model'
import { KS, VN, useView, setView, on, setOn, isOp, setOp, getView } from './view'

/* module state: the person picked, the open present, the sheets */
let C = { fil: '', grp: '', cur: null, ov: false, add: null, buy: null, glow: '', ws: false, sr: false }; const subs = new Set()
/* The phone's Back closes the top layer: Bought it, Add, Search, the present, then the person, then home (testers, Dec 24:
   it left the app and lost what was typed). Each layer opened adds one step to the browser's history; closing one in the
   app takes its step back off, so Back never runs past the app. */
const depth = c => (c.fil ? 1 : 0) + (c.cur ? 1 : 0) + (c.sr ? 1 : 0) + (c.add ? 1 : 0) + (c.buy ? 1 : 0)
let H = 0, skip = 0, popping = false
const set = p => { C = { ...C, ...p }; const d = depth(C)
  if (d > H) { for (; H < d; H++) history.pushState({ ctl: H + 1 }, '') } else if (d < H && !popping) { skip++; history.go(d - H); H = d }
  subs.forEach(f => f()) }
addEventListener('popstate', () => { if (skip) { skip--; return }
  /* Back on Bought it's picture step does what its X does: keeps it bought, no picture (reviewer, Dec 24). The browser has
     already taken the step off, so the panel closes when the save ends without going back again. */
  if (C.buy?.step === 2 && buyBack) { H--; buyBack(); return }
  popping = true
  if (C.buy) { buyRes?.(false); buyRes = null; set({ buy: null }) } else if (C.add) set({ add: null }); else if (C.sr) set({ sr: false }); else if (C.cur) set({ cur: null, one: false }); else if (C.fil) set({ fil: '' })
  H = depth(C); popping = false })
/* Shop on a person's page searches only that person's presents (Jake, Dec 14); on All, everyone's. */
let SCOPE = null, SCOPEN = ''; window.ctScope = () => getView().v === 'clean' && C.fil ? SCOPE : null; window.ctScopeName = () => SCOPEN
const useC = () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => C)
let ALL = [], EVERY = []

const MKS = [['star', 'Favorite'], ...TAGS]
const ini = (s, n) => (String(s).match(/\p{L}|\p{N}/gu) || ['?']).slice(0, n).join('').toUpperCase()
const ring = (g, n) => n ? Math.round(g / n * 100) : 0
const secLabel = (sec, pm, myP) => sec === myP ? 'My wishes' : sec === '_shared' ? 'Gifts for everyone' : sec === '_none' ? 'Assign to a person' : pm[sec]?.name || 'Someone'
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
/* Marking a present bought (Jake, Dec 11): a short interview, each step skippable. 1 Confirm the price and store, 2 Add a picture (left out when the present already has one).
   Nothing is saved until the last step, and X leaves it unbought. Resolves true once it's saved. */
let buyRes = null, buyBack = null
export const buyIt = (it, k, pre) => new Promise(res => { buyRes?.(false); buyRes = res; set({ buy: { id: it.id, k, pre: pre || null, step: 1 } }) })
const endBuy = v => { const r = buyRes; buyRes = null; set({ buy: null }); r?.(v) }
/* Will buy or Won't buy (restored Dec 12): a present you've decided against stays on the list, dimmed under Not buying, and counts in no total. */
export const willIt = (it, will) => mutate(s => { const x = s.items[it.id]; if (x) x.d = will ? 'will' : 'wont' }, (will ? 'Back on the list: ' : 'Still considering: ') + it.name)
/* Still considering (Jake, Dec 22; Figma pick option 3): tap a present and its choices open under it: Move back, Keep thinking
   about it, or Delete for good, which asks first and can't be undone. */
const forGood = x => deleteForGood([x.it.id], 'Deleted for good: ' + x.name)
function Considering({ a }) {
  const [op, setOp] = useState(''), [del, setDel] = useState('')
  const row = (I, t, on, red) => <button type="button" onClick={on} className={cn('flex min-h-11 w-full items-center gap-3 border-t border-line text-left font-semibold', red ? 'text-cran' : 'text-pine')}><I size={20} />{t}</button>
  return <div className="flex flex-col gap-2">{a.map(x => del === x.k
    ? <div key={x.k} role="alertdialog" aria-label={'Delete ' + x.name + ' for good?'} className="flex gap-3 rounded-2xl border-2 border-cran bg-cran/10 p-3">
      <Trash2 size={24} className="shrink-0" /><div className="min-w-0"><b className="block">Delete {x.name} for good?</b><span className="text-sm text-mute">This can't be undone.</span>
        <div className="mt-2 flex gap-2"><button type="button" onClick={() => { setDel(''); forGood(x) }} className="min-h-11 rounded-xl bg-cran px-4 font-semibold text-white">Delete for good</button><button type="button" onClick={() => setDel('')} className="min-h-11 rounded-xl bg-card px-4 font-semibold">Cancel</button></div></div></div>
    : <div key={x.k} className={cn('rounded-2xl bg-card', op === x.k && 'ring-2 ring-pine')}>
      <button type="button" aria-expanded={op === x.k} onClick={() => setOp(op === x.k ? '' : x.k)} className="flex w-full items-center gap-3 p-3 text-left"><Thumb x={x} /><span className="min-w-0"><b className="block">{x.name}</b>{typeof x.it.price === 'number' && x.it.price > 0 && <span className="text-sm text-mute">{money(x.it.price)}</span>}</span></button>
      {op === x.k && <div className="mx-3">{row(Plus, "Move back to Haven't Bought Yet", () => { setOp(''); willIt(x.it, true) })}{row(Hourglass, 'Keep thinking about it', () => setOp(''))}{row(Trash2, 'Delete for good', () => { setOp(''); setDel(x.k) }, true)}</div>}</div>)}</div>
}
/* the circle on a row (Jake, Dec 16): a quick Bought or Won't buy, with no price, store or photo steps; Undo on the message. Bought it on the present page keeps its steps. */
const quickIt = x => ask({ title: x.name, body: 'Mark it bought, or still considering it?', yes: 'Bought', alt: 'Still considering', pair: true }).then(v => {
  if (v === true) { justBought(x.it.id, x.key); mutate(s => { const i = s.items[x.it.id]; if (i && !i.got[x.key]) i.got[x.key] = { price: i.found?.price ?? i.price ?? null, store: i.found?.store || i.store || '', what: '', at: Date.now(), rc: false } }, 'Moved to ' + doneName()) }
  else if (v === 'alt') willIt(x.it, false) })
const unbuyIt = (it, k, nm) => ask({ title: "Move back to Haven't Bought Yet?", body: nm + " leaves Bought and goes back under Haven't Bought Yet.", yes: 'Move back' })
  .then(ok => { if (ok) mutate(s => { delete s.items[it.id]?.got[k] }, nm + " is back under Haven't Bought Yet"); return ok })
const tagIt = (it, m) => mutate(s => { const x = s.items[it.id]; if (!x) return; if (m === 'star') x.star = !x.star; else x.tags = x.tags.includes(m) ? x.tags.filter(t => t !== m) : TAGS.map(t => t[0]).filter(t => t === m || x.tags.includes(t)) })

const Marks = ({ x }) => x.tg.length ? <span className="cmk">{MKS.filter(m => x.tg.includes(m[0])).map(([k, l]) => k === 'star' ? <i key={k} className="m-star"><Star /><span className="csr">{l}</span></i> : <i key={k} className={'m-' + k}>{l}</i>)}</span> : null
function Tile({ x, fil }) {
  const P = useView(), src = usePhoto(on(P, 'photo') ? phOf(x.it) : null), nc = x.got && !counts(x.it, x.key), st = x.got ? (nc ? 'Bought, not counted' : 'Bought') : x.wish ? 'Your wish' : x.wont ? 'Still considering' : '', nm = !src, c = useC()
  const open = () => set({ cur: x.k }), who = fil ? null : <span className="cwho">{x.sec}</span>
  return <div id={'ck-' + x.k} className={cn('ctile', x.pp, nm && 'nm', x.got && 'got', x.wont && 'vwont', c.glow === x.k && 'glow')}>
    <div className="cph"><span className="cpo" aria-hidden="true" onClick={open}>{src ? <img alt="" src={src} /> : <Draw it={x.it} />}</span>{x.got && <Wrap see={!!src} />}{!x.got && st && !nm && <span className="cbad">{st}</span>}</div>
    <button type="button" className="cname" onClick={open}>{who}<span className="cn">{x.it.name}</span><By it={x.it} />{x.name !== x.it.name && <span className="rdnt">{x.name}</span>}<Marks x={x} />{x.sm && <span className="csm">{x.sm}</span>}{x.price && <span className="cp">{x.price}</span>}
      {!x.got && st && nm ? <><span className="csr">, </span><span className="cbad">{st}</span></> : st ? <span className="csr">, {st}</span> : null}{nc && <span className="cbad">Not counted</span>}</button></div>
}
const Chip = ({ x }) => { const P = useView(), src = usePhoto(on(P, 'photo') && !x.got ? phOf(x.it) : null)
  return <i className={cn(x.pp, x.got && 'got')}>{x.got ? '' : src ? <img alt="" src={src} /> : ini(x.name, 2)}</i> }
const Strip = ({ a, div }) => { const T = div ? 'div' : 'span'
  return <T className="cchips" aria-hidden="true">{a.slice(0, a.length > 6 ? 5 : 6).map(x => <Chip key={x.k} x={x} />)}{a.length > 6 && <em>+{a.length - 5}</em>}</T> }

/* The board (Figma "Redesign (Dec 13)", approved by Jake): Home is one row per person with a ring of how much is bought;
   a person's row opens their page, with Haven't Bought Yet, Not buying, Bought and Removed, each folded with its count. */
const PD = [[/\bslippers?\b/, 'slippers'], [/\bskate ?boards?\b/, 'skateboard'], [/\b(sketch ?books?|journals?|notebooks?)\b/, 'sketchbook'], [/\b(paints?|art|markers?|crayons?|colou?red pencils?|easels?)\b/, 'paint'],
  [/\b(books?|novels?)\b/, 'books'], [/\b(headphones?|earbuds?|air ?pods|speakers?|beats)\b/, 'headphones'], [/\b(lego|toys?|puzzles?|board games?|card games?|plush)\b/, 'puzzle']]
export const drawOf = it => { const s = ((it.cat || '') + ' ' + it.name).toLowerCase(); for (const [r, n] of PD) if (r.test(s)) return n; return typeOf(it) === 'Shoes' ? 'sneaker' : '' }
export const Draw = ({ it }) => { const n = drawOf(it), D = n && PROD[n]; return D ? <D /> : typeOf(it) === 'Clothes' ? <Shirt /> : <Gift /> }
const Thumb = ({ x }) => { const P = useView(), src = usePhoto(on(P, 'photo') ? phOf(x.it) : null); return <i className={cn('rdtb', x.pp)}>{src ? <img alt="" src={src} /> : <Draw it={x.it} />}</i> }
const ini2 = s => { const a = String(s).match(/\p{L}|\p{N}/gu) || ['?']; return a[0].toUpperCase() + (a[1] || '').toLowerCase() }
const picOf = id => getS().people.find(p => p.id === id)?.pic
const Av = ({ s, big, me }) => <span className={cn('rdav', big && 'big')} style={{ '--pct': ring(s.g, s.t) + '%' }}><b aria-hidden="true">{me && !picOf(s.id) ? <Star /> : s.id === '_shared' ? <Users /> : s.id === '_none' ? <Plus /> : picOf(s.id) ? <img className="ppic" src={picOf(s.id)} alt="" /> : ini2(s.n)}</b>{s.t > 0 && s.g === s.t && <i className="rdok"><Check /></i>}</span>
/* presents bought here this visit: their card shows Bought for a moment, then wraps (Fun moments) */
/* Just bought: the card wraps where it is (1.4s), then moves to Bought */
/* Clean calls the section Bought, Detailed calls it Completed purchases */
const doneName = () => document.documentElement.classList.contains('vc') ? 'Bought' : 'Completed purchases'
const JUST = new Set(), jk = x => x.it.id + '|' + x.key
const justBought = (id, k) => { const j = id + '|' + k; JUST.add(j); setTimeout(() => { JUST.delete(j); set({}) }, 1400) }
const TGI = { star: Star, santa: Santa, white: Elephant, fav: Heart }
/* a birthday list is one list for the birthday person; a present someone else added shows their name (Jake, Dec 16) */
export const By = ({ it }) => it.ab ? <span className="rdab"><span className="sr-only">Added by </span>{it.ab}</span> : null
function Card({ x, fil, one }) {
  const c = useC(), P = useView(), tm = useRef(0), open = () => set({ cur: x.k, one: !!one })
  const p0 = useRef(null), press = { onPointerDown: e => { p0.current = [e.clientX, e.clientY]; clearTimeout(tm.current); tm.current = setTimeout(() => { tm.current = -1; open() }, 550) }, onPointerMove: e => { const a = p0.current; if (a && Math.hypot(e.clientX - a[0], e.clientY - a[1]) > 10) clearTimeout(tm.current) }, onPointerUp: () => clearTimeout(tm.current), onPointerLeave: () => clearTimeout(tm.current), onContextMenu: e => e.preventDefault() }
  const st = x.got ? 'Bought' : x.wish ? 'Your wish' : x.wont ? 'Still considering' : '', nc = x.got && !counts(x.it, x.key)
  const circle = x.buy ? () => quickIt(x) : x.unbuy ? () => unbuyIt(x.it, x.key, x.name) : x.will ? () => willIt(x.it, true) : null
  return <div id={'ck-' + x.k} className={cn('rdc', x.pp, x.got && 'got', JUST.has(jk(x)) && 'just', x.wont && 'vwont', c.glow === x.k && 'glow')}>
    <button type="button" className="cname" onClick={() => tm.current !== -1 && open()} {...press}>
      <Thumb x={x} />
      <span className="rdct"><span className="cn">{x.it.name}</span><By it={x.it} />{(x.it.ad || x.it.mine) && <span className="rdmk"><SeeMarks it={x.it} /></span>}{x.name !== x.it.name && <span className="rdnt">{x.name}</span>}{x.got && x.store && <span className="rdnt vstore">{x.store}</span>}{!fil && <span className="rdnt rdwho">{x.sec}</span>/* in search, who it's for gets its own line (reviewer, Dec 16) */}{/* labels live on the present page only, in its Labels dropdown (Jake, Dec 16) */}
        <span className="csr">{st ? ', ' + st : ''}{nc ? ', not counted' : ''}</span></span>
      <span className="rdpr"><b className="vprice">{x.price || (x.got || x.wish ? '' : '$?')}</b>{x.got ? null : x.sm ? <small className="ok">Best price <Check /></small> : !x.price && x.buy ? <small className="bad">Add price</small> : null}{nc && <small className="bad">Not counted</small>}</span></button>
    {circle ? <button type="button" className="rdbuy" aria-label={(x.buy ? 'Bought or still considering: ' : x.unbuy ? 'Not bought yet: ' : "Move back to Haven't Bought Yet: ") + x.name} onClick={circle}>{x.got ? <Bow /> : x.will ? <Plus /> : null}</button>
      : <span className="rdbuy off" aria-hidden="true">{x.got && <Bow />}</span>}
  </div>
}
function Fold({ id, k, label, n, kids, strip, children, cls }) {
  const P = useView(), o = isOp(P, k)
  return <section id={id} className={cn('rdsec', cls)}><button type="button" className="rdsh" aria-expanded={o} onClick={() => setOp(k, !o)}><span>{label} <span className="cbn">{n}</span></span>{!o && strip}<ChevronDown /></button>{o && <div className="rdsb">{children}</div>}</section>
}
/* the person whose page is open, or '' for the home (Figma 06: the page fills the screen) */
export const pageOf = (c, xs, pm) => xs.some(x => x.sid === c.fil) || pm[c.fil] ? c.fil : ''
export function Board({ xs, filt, setFilt, you, onYou, pm, myP, onPerson, onAddPerson, onShop, rem, ro }) {
  const P = useView(), c = useC(), fil = pageOf(c, xs, pm)
  const secs = []; for (const x of xs) { let o = secs.find(s => s.id === x.sid); if (!o) secs.push(o = { id: x.sid, n: x.sec, pp: x.pp, g: 0, t: 0, sp: 0, pl: 0 }); if (x.got) { if (counts(x.it, x.key)) { o.g++; o.t++; o.sp += num(x.price) || 0 } } else if (!x.wish && x.buy && counts(x.it, x.key)) { o.t++; o.pl += x.it.price || 0 } }
  const og = on(P, 'got'), rows = P.lay === 'rows', price = on(P, 'price')
  ALL = []; EVERY = every(xs)
  const fl = filt ? (filt === 'star' ? 'Favorites' : TAGS.find(t => t[0] === filt)?.[1]) : ''
  const flp = fl && <p className="cline"><span>Showing only {fl}.</span><button type="button" onClick={() => setFilt('')}>Show all</button></p>
  if (!fil) { /* Home: the people */
    SCOPE = null
    for (const s of secs) ALL.push(...xs.filter(x => x.sid === s.id && !x.got && !x.wont))
    const gs = GRPS.map((g, i) => [g, i, Object.values(pm).filter(p => p.id !== myP && gi(p) === i && secs.some(s => s.id === p.id)).length]).filter(g => g[2]), grp = gs.length > 1 && gs.some(g => g[0] === c.grp) ? c.grp : ''
    const sh = secs.filter(s => !grp || !pm[s.id] || s.id === myP || GRPS[gi(pm[s.id])] === grp)
    const none = !xs.length && !Object.keys(pm).length
    return <div className="cbd rdhome mx-auto w-[min(760px,calc(100%-24px))]">{flp}{!ro && <AdultLook items={Object.values(getS().items)} save={(it, v) => mutate(s => { const y = s.items[it.id]; if (y) Object.assign(y, v) }, null)} />}
      {gs.length > 1 && <div className="rdgrp" role="group" aria-label="Show people in">{gs.map(([g, , n]) => <button key={g} type="button" aria-pressed={grp === g} onClick={() => set({ grp: grp === g ? '' : g })}>{g === 'family' ? <Tree /> : g === 'friends' ? <Users /> : <Gift />}{GRPN[g]} <span>{n}</span></button>)}</div>}
      {none ? <div className="rdempty"><span className="rdbox"><Gift /></span><p>No presents yet.</p>{!ro && <button type="button" onClick={() => openSheet()}><Plus />Add</button>}</div>
        : <div className="rdlist">{sh.map(s => { const left = xs.filter(x => x.sid === s.id && !x.got && !x.wont && !x.wish).length, me = s.id === myP, wn = me ? xs.filter(x => x.sid === s.id && x.wish).length : 0, done = s.t > 0 && !left
          return <button key={s.id} type="button" className={cn('rdrow', s.pp)} aria-label={`${s.n}, ${me ? wn + ' wishes' : left ? left + ' left' : done ? 'all done' : 'nothing yet'}, ${s.g} of ${s.t} bought`} onClick={() => { set({ fil: s.id }); scrollTo({ top: 0 }) }}>
            <Av s={s} me={me} /><span className="rdnm"><b>{s.n}</b><small className={done ? 'ok' : ''}>{me ? wn + (wn === 1 ? ' wish' : ' wishes') : left ? left + ' left' : done ? 'All done' : 'Nothing yet'}</small></span>
            <span className="rdths">{xs.filter(x => x.sid === s.id && !x.got && !x.wont).slice(0, 3).map(x => <Thumb key={x.k} x={x} />)}</span><ChevronRight /></button> })}
          {Object.values(pm).filter(p => !secs.some(s => s.id === p.id) && (p.id !== myP || !you) && (!grp || p.id === myP || GRPS[gi(p)] === grp)).map(p => <button key={p.id} type="button" className="rdrow" onClick={() => { set({ fil: p.id }); scrollTo({ top: 0 }) }}><Av s={{ id: p.id, n: p.name, g: 0, t: 0 }} me={p.id === myP} /><span className="rdnm"><b>{p.id === myP ? 'My wishes' : p.name}</b><small>{p.id === myP ? 'No wishes yet' : 'Nothing yet'}</small></span><span className="rdths" /><ChevronRight /></button>)}
          {you && <button type="button" className="rdrow cyou" onClick={onYou}><span className="rdav"><b><Plus /></b></span><span className="rdnm"><b>You</b><small>Add your own wishes</small></span><span className="rdths" /><ChevronRight /></button>}</div>}
      {!ro && onAddPerson && <button type="button" className="rdaddp" onClick={onAddPerson}><Plus />Add a person</button>}
    </div>
  }
  /* A person's page */
  const s = secs.find(s => s.id === fil) || { id: fil, n: pm[fil]?.name || 'Someone', pp: '', g: 0, t: 0, sp: 0, pl: 0 }, p = pm[fil], me = fil === myP, mine = xs.filter(x => x.sid === fil)
  const tb = mine.filter(x => (!x.got || JUST.has(jk(x))) && !x.wont), nbl = mine.filter(x => x.wont), got = mine.filter(x => x.got && !JUST.has(jk(x))), left = tb.filter(x => !x.wish && !JUST.has(jk(x))).length
  ALL = tb.concat(nbl, og ? got : []); SCOPE = new Set(mine.map(x => x.k)); SCOPEN = me ? 'My wishes' : s.n
  const z = p?.sizes || {}, chips = [[Shirt, z.shirt], [Pants, z.pants], [Shoe, z.shoe], [Tag, z.other], [Cake, bdLabel(p?.bd)], [Lock, p?.pv && 'Only me']].filter(c => c[1])
  const cats = new Map(); for (const x of tb) { const k = typeOf(x.it); if (!cats.has(k)) cats.set(k, []); cats.get(k).push(x) }
  const list = a => rows ? <div className="rdcards">{a.map(x => x.buy ? <Swipe key={x.k} name={x.name} onWont={() => willIt(x.it, false)}><Card x={x} fil={fil} /></Swipe> : <Card key={x.k} x={x} fil={fil} />)}</div> : <div className="cgrid cmain g6">{a.map(x => <Tile key={x.k} x={x} fil={fil} />)}</div>
  const strip = a => <span className="rdths">{a.slice(0, 3).map(x => <Thumb key={x.k} x={x} />)}</span>, rm = rem(fil)
  return <div className={cn('cbd rdpp mx-auto w-[min(760px,calc(100%-24px))]', s.pp)}>
    <div className="rdph"><button type="button" className="rdrb l" aria-label="Back to everyone" onClick={() => set({ fil: '' })}><ChevronLeft /></button>{p && !ro && <button type="button" className="rdrb r" aria-label={'Details for ' + s.n} onClick={() => onPerson(p.id)}><More /></button>}
      {p && !ro ? <button type="button" className="rdpic" aria-label={(p.pic ? 'Change picture for ' : 'Add a picture for ') + s.n} onClick={() => onPerson(p.id)}><Av s={s} big me={me} /><i aria-hidden="true"><Camera /></i></button> : <Av s={s} big me={me} />}<h2>{s.n}</h2><p><b>{me ? tb.length + (tb.length === 1 ? ' wish' : ' wishes') : left ? left + ' left' : s.t ? 'All done' : 'Nothing yet'}</b>{price && s.sp + s.pl > 0 && <span> · {money(s.sp)} of {money(s.sp + s.pl)}</span>}</p>
      {chips.length > 0 && <div className="rdsz">{chips.map(([I, v], i) => <span key={i}><I />{v}</span>)}</div>}</div>
    <div className="rdact">{onShop && !me && left > 0 && <button type="button" onClick={onShop}><ShoppingBag />Shop</button>}{!ro && <button type="button" className="pri" onClick={() => openSheet(fil)}><Plus />Add</button>}</div>{flp}
    {tb.length > 0 && <Fold id="ck-tb" k="tb" cls="rdtb4" label={me ? 'My wishes' : "Haven't Bought Yet"} n={tb.length} strip={strip(tb)}>{cats.size > 1 ? [...cats.entries()].map(([k, a]) => <div key={k}><p className="rdcat"><Draw it={a[0].it} />{k}</p>{list(a)}</div>) : list(tb)}</Fold>}
    {nbl.length > 0 && <Fold k="nb" label={<><Hourglass />Still considering</>} n={nbl.length} strip={strip(nbl)}>{ro ? list(nbl) : <Considering a={nbl} />}</Fold>}
    {og && got.length > 0 && <Fold k="wr" cls="rdgot" label={<><Bow />Bought</>} n={got.filter(x => counts(x.it, x.key)).length} strip={strip(got)}>{list(got)}</Fold>}
    {got.length > 0 && !og && <p className="cline">{got.length} bought, hidden. Turn on Bought presents in What shows to see them.</p>}
    {rm && <Fold k="rm" label="Removed" n={rm[0]}>{rm[1]}</Fold>}
    {!mine.length && <div className="rdempty"><span className="rdbox"><Gift /></span><p>{me ? 'No wishes yet.' : 'Nothing on ' + s.n + "'s list yet."}</p>{!ro && <button type="button" onClick={() => openSheet(fil)}><Plus />Add</button>}</div>}
  </div>
}

/* Jump to a present's card (search, Every present): show its person, open its sections, scroll, glow. */
export function cleanJump(k, glow) {
  const x = EVERY.find(y => y.k === k); if (!x) return false
  if (x.sid !== C.fil) set({ fil: x.sid }); const P = getView(); for (const i of x.got ? ['wr'] : x.wont ? ['nb'] : ['tb']) if (!isOp(P, i)) setOp(i, 1)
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
  /* after Delete for good: the next present, or back to the list after the last one (Jake, Dec 23) */
  const after = ALL.slice(i + 1).find(y => y.it.id !== x.it.id)
  const deleted = () => { setMsg(null); if (after) set({ cur: after.k }); else set({ cur: null }) }
  /* after a merge: back to the list, at the present that was kept */
  const merged = id => { set({ cur: null, one: false, sr: false }); setTimeout(() => cleanJump(id + '|_', true), 120) }
  const nx = c.one ? null : ALL.slice(i + 1).find(y => !y.got && !y.wish && !y.wont)
  /* Skip did nothing on the last present (testers, Dec 24): it shows only when there's one to go to */
  const more = !!nx || (!c.one && i < ALL.length - 1)
  /* Restored Dec 12: when the present changed or went while the card was open, say so instead of doing nothing. */
  const gone = () => !getS().items[x.it.id] && (setMsg(CHG), true)
  const act = async a => {
    if (a !== 'later' && gone()) return
    if (a === 'later') { if (nx) set({ cur: nx.k }); else if (!c.one) step(1); return setMsg(null) }
    if (a === 'buy') { if (await buyIt(x.it, x.key)) { setMsg('Wrapped: ' + x.name); if (nx) set({ cur: nx.k }) } return }
    if (a === 'wont' || a === 'will') { willIt(x.it, a === 'will'); setMsg((a === 'will' ? 'Back on the list: ' : 'Still considering: ') + x.name); if (a === 'wont' && nx) set({ cur: nx.k }); return }
    if (a === 'unbuy') { if (await unbuyIt(x.it, x.key, x.name)) setMsg(x.name + " is back under Haven't Bought Yet") } }
  /* Detail lines sit as small chips in one wrapping row; a note keeps its own line (layout pass, Dec 23). */
  const tags = [x.sub && <span key="s">{x.sub}</span>, x.size && <span key="z" className="vsize">Size {x.size}</span>,
    x.store && <span key="t" className="vstore">{x.url ? <a className="vlink-a" href={x.url} target="_blank" rel="noopener">{x.store}</a> : x.store}</span>].filter(Boolean)
  const ln = [tags.length > 0 && <p key="m" className="cdmeta">{tags}</p>, x.note && <p key="n" className="cdl vnote">{x.note}</p>]
  return <div className="cdk" role="dialog" aria-modal="true" aria-label="One present at a time" onKeyDown={e => { if (e.key === 'Escape') close(); else if (!e.target.matches('input')) { if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1) } }}>
    <div className="cdh"><button ref={first} type="button" aria-label="Back to all presents" onClick={close}><X /></button><button type="button" aria-label="Previous present" disabled={!i} onClick={() => step(-1)}><ChevronLeft /></button>
      <span className="cct" aria-live="polite">{i + 1} of {ALL.length} · {x.sec}</span><button type="button" aria-label="Next present" disabled={i >= ALL.length - 1} onClick={() => step(1)}><ChevronRight /></button></div>
    <div className={cn('cdb', x.pp)}>
      <div className="cdph" onPointerDown={e => { sx.current = e.clientX }} onPointerUp={e => { if (sx.current == null) return; const dx = e.clientX - sx.current; sx.current = null; if (Math.abs(dx) > 60) step(dx < 0 ? 1 : -1) }}>{src ? <img alt="" src={src} /> : <span className="cdnp"><Draw it={x.it} /></span>}{x.got && <Wrap see={!!src} />}</div>
      <div className="cdrow">{x.up && <label className="cdadd"><Camera /><span>{phOf(x.it) ? 'Change photo' : x.got ? 'Add a photo of what you bought' : 'Add a photo'}</span><input type="file" accept="image/*" aria-label={'Photo: ' + x.name} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) addPhoto(x.it.id, f) }} /></label>}
      {x.up && phOf(x.it) && <button type="button" className="cdrm cdrmx" onClick={() => gone() || dropPhoto(x.it.id)}>Remove photo</button>}
      {(x.buy || x.unbuy) && <button type="button" className="cdrm" onClick={() => moveIt(x.it, x.key, deleted)}>{x.got ? 'Move' : 'Move or save for later'}</button>}
      {(x.buy || x.unbuy) && <MergeBtn it={x.it} className="cdrm" onDone={merged} />}</div>
      <div className="cdnm"><h2>{x.name}</h2>{(x.buy || x.unbuy) && <button type="button" className="cdrm" onClick={() => gone() || editIt(x.it, x.key, !!x.got, deleted)}>Edit</button>}</div>{x.price && <div className="cdp vprice">{x.price}</div>}{ln}
      {x.buy && !x.got && !x.wont && <div className="cdbp"><BestLine it={x.it} k={x.key} /></div>}
      {(x.buy || x.unbuy) && <AdultOnPage className="cdq" it={x.it} save={(v, m) => gone() || mutate(s => { const y = s.items[x.it.id]; if (y) Object.assign(y, v) }, m)} />}
      <div className="cdlw">{x.mk && <details className="cdtg"><summary>Labels<span>{x.tg.length ? MKS.filter(m => x.tg.includes(m[0])).map(m => m[1]).join(', ') : 'None'}</span><ChevronDown /></summary>
        <div className="cdt" role="group" aria-label="Labels">{MKS.map(([k, l]) => <button key={k} type="button" data-cm={k} aria-pressed={x.tg.includes(k)} onClick={() => gone() || tagIt(x.it, k)}>{k === 'star' && <Star />}{l}</button>)}</div></details>}
      {(x.buy || x.unbuy) && (x.it.mine || !window.CT?.kid?.()) && <SeeLine className="cdsee" births it={x.it} v={valOf(x.it)} f={x.it.for} onSave={v => gone() || mutate(s => { const y = s.items[x.it.id]; if (y) Object.assign(y, v) }, 'Saved')} />}</div></div>
    {/* the page's own messages (Photo saved, with its Undo) show here while the card covers the page (reviewer, Dec 12: they sat behind the card) */}
    <div className="cdu" role="status">{msg ? <><span>{msg}</span>{msg !== CHG && <button type="button" onClick={() => { undoLast(); setMsg(null) }}>Undo</button>}</> : ap.toast && <><span>{ap.toast}</span>{ap.canUndo && <button type="button" onClick={() => undoLast()}>Undo</button>}</>}</div>
    <div className="cda" style={x.wish || x.got || x.will ? { gridTemplateColumns: '1fr' } : x.buy && !more ? { gridTemplateColumns: 'repeat(2,minmax(0,1fr))' } : undefined}>
      {x.wish ? <p className="cdl wide">Your wish. Everyone else on the list can buy it; you won't see when they do.</p>
        : x.got ? (x.unbuy ? <button type="button" className="wide" onClick={() => act('unbuy')}>Not bought yet</button> : <p className="cdl wide">Bought.</p>)
        : x.will ? <button type="button" className="wide" data-ca="will" onClick={() => act('will')}>Move back to Haven't Bought Yet</button>
        : x.buy ? <><button type="button" data-ca="buy" onClick={() => act('buy')}>Bought it</button>{more && <button type="button" onClick={() => act('later')}>Skip</button>}<button type="button" data-ca="wont" onClick={() => act('wont')}>Still considering</button></> : null}
      {(x.buy || x.unbuy || x.will) && <DeleteBtn it={x.it} name={x.name} onDone={deleted} className="cddel" />}</div>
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
          <span className="ck">{x.got && <Check />}</span><span><b>{x.name}</b>{x.got && <span className="csr">, bought</span>}</span><ChevronRight className="chv" /></button></li>)}</ul></div> }) : <p>No presents yet.</p>}</div></div>
}

/* After a purchase: add a photo of what was bought? The purchase is already saved; No photo needed closes it. */
export function BuyFlow({ S }) {
  const c = useC(), b = c.buy, it = b && S.items[b.id], [e, setE] = useState(''), [busy, setBusy] = useState(false), ref = useRef(null)
  useEffect(() => { setE(''); ref.current?.focus(); ref.current?.select?.() }, [b?.step, b?.id]) // the price is selected, so typing replaces it
  useEffect(() => { if (b && (!it || it.got[b.k])) endBuy(false) })
  /* iOS keeps a fixed sheet behind the keyboard: fit the sheet to the part of the screen above it, heading at the top */
  const q = useRef(null)
  useEffect(() => { const vv = window.visualViewport, el = q.current; if (!vv || !el) return
    const fit = () => { const kb = innerHeight - vv.height > 80; el.style.top = kb ? vv.offsetTop + 'px' : ''; el.style.height = kb ? vv.height + 'px' : ''; el.style.bottom = kb ? 'auto' : ''; if (kb) el.firstChild && (el.firstChild.scrollTop = 0) }
    fit(); vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); return () => { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit) } }, [!!b])
  buyBack = null; if (!b || !it) return null
  const pre = b.pre, price0 = pre?.price ?? it.found?.price ?? it.price, store0 = pre ? pre.store : it.found?.store || it.store
  const has = !!phOf(it) // it already has a picture (Jake, Dec 16): no step 2, Confirm saves
  const save = async (file, p = b) => { setBusy(true); justBought(it.id, b.k)
    const ok = mutate(s => { const x = s.items[it.id]; if (!x) return; if (https(pre?.url)) { x.url = pre.url; x.store = String(pre.store || '').slice(0, 80) } x.got[b.k] = { price: p.price !== undefined ? p.price : price0 ?? null, store: p.store ?? store0 ?? '', what: '', at: Date.now(), rc: false } }, 'Moved to ' + doneName())
    if (ok && file) { const was = phOf(it)?.[1]; await addPhoto(it.id, file, true); const now = getS().items[it.id]; if (now && phOf(now)?.[1] !== was) toast('Moved to ' + doneName() + ', with its photo', true) }
    setBusy(false); endBuy(!!ok) }
  buyBack = b.step === 2 && !busy ? () => save(null) : null
  const step1 = ev => { ev.preventDefault(); const f = ev.target, price = num(f.elements.price.value.trim()); if (Number.isNaN(price)) return badField(f, 'price', setE, 'Type the price as a number, like 24.99.')
    const nb = { ...b, price, store: f.elements.store.value.trim().slice(0, 80) }; if (has) save(null, nb); else set({ buy: { ...nb, step: 2 } }) }
  const pick = ev => { const fl = ev.target.files?.[0]; ev.target.value = ''; if (fl) save(fl) }
  return <div ref={q} className="cpq" onClick={ev => ev.target === ev.currentTarget && !busy && endBuy(false)} onKeyDown={ev => ev.key === 'Escape' && !busy && endBuy(false)}>
    <div role="dialog" aria-modal="true" aria-labelledby="cbyH"><div className="cbyt"><span>Step {b.step} of {has ? 1 : 2}</span><button type="button" className="cbyx" aria-label={b.step === 2 ? 'Close, no picture' : 'Close, leave it unbought'} disabled={busy} onClick={() => b.step === 2 ? save(null) : endBuy(false)}><X /></button></div>
      {b.step === 1 ? <form onSubmit={step1} noValidate><h2 id="cbyH">Confirm the price</h2><p><b>{it.name}</b>. Include shipping and any fees.</p>
        <div className="cbyf"><label>Price paid ($)<input ref={ref} name="price" inputMode="decimal" defaultValue={price0 ?? ''} placeholder="0.00" autoComplete="off" /></label><label>Store<input name="store" maxLength={80} defaultValue={store0 || ''} autoComplete="off" onPaste={pasteBuy} /></label></div>
        <Stuck msg={e} className="cbye" />
        <div className="cpa"><button type="submit" className="cbyp">Confirm</button><button type="button" disabled={busy} onClick={() => has ? save(null) : set({ buy: { ...b, step: 2 } })}>Skip{price0 != null ? ', keep ' + money(price0) : ''}</button></div></form>
      : <><h2 id="cbyH">Add a picture</h2><p>A photo of the present, the order or the receipt. It shows on its card, for the same people who can see the present.</p>
        <div className="cpa"><label><Camera /><span>{busy ? 'Saving…' : 'Take a photo'}</span><input ref={ref} type="file" accept="image/*" capture="environment" disabled={busy} onChange={pick} /></label><label><span>Choose from photos</span><input type="file" accept="image/*" disabled={busy} onChange={pick} /></label><button type="button" disabled={busy} onClick={() => save(null)}>Skip, no picture</button></div></>}
    </div></div>
}

/* One + : who it's for, then Paste a link, Type it or Add photos. Saves exactly as the add form under each person does. */
export const openSheet = who => set({ add: { who: who ?? C.fil, m: 'type', t: [] } })
/* The Add sheet (Figma 03): Present, Person or My wish; who it's for; then how. Photos, Camera and Receipt all go to the
   photo reader, which reads a present, an order or a receipt. */
export function AddSheet({ adders, S, myP, onPerson, onYou }) {
  const c = useC(), a = c.add, ai = useAI(), [e, setE] = useState(''), ref = useRef(null), w18 = useAdult(a?.nm, !a || !seeOn() || !!a?.see?.ad || !!a?.see?.pv)
  useEffect(() => { if (a) { setE(''); ref.current?.focus() } }, [!!a])
  if (!a || !adders.length) return null
  const w = adders.find(x => x.id === a.who) || adders.find(x => x.id !== myP) || adders[0], upd = p => set({ add: { ...a, ...p } }), close = () => set({ add: null })
  const pics = cam => { close(); ai.photo ? pickPhotos(w.id, cam) : openAdd(w.id) }
  const sub = ev => { ev.preventDefault(); const f = ev.target, v = k => (f.elements[k]?.value || '').trim(), name = v('name'), price = num(v('price')), url = v('url'), store = v('store').slice(0, 80), bt = kind === 'present' && a.b
    if (!name) return badField(f, 'name', setE, 'Type what the present is.'); if (Number.isNaN(price)) return badField(f, 'price', setE, 'Type the price as a number, like 24.99.'); if (url && !https(url)) return badField(f, 'url', setE, 'The link has to start with https://. Copy it from the store page, or leave it empty.')
    const sec = w.id, eo = sec === '_shared' ? everyoneOf(f, S.people) : null; if (sec === '_shared' && !eo) return setE('Pick who gets one.')
    mutate(s => { const id = nid('i'), it = fixI(id, { name, price, url, store, for: eo ? eo.for : sec.startsWith('_') ? [] : [sec], mode: eo ? eo.mode : 'shared', t: Date.now(), star: a.t.includes('star'), tags: a.t, ...(kind === 'present' && a.see ? a.see : {}), ...(kind === 'present' && a.n18 ? { n18: a.n18 } : {}) }); if (!it) return
      if (bt) for (const k of it.mode === 'each' ? it.for : ['_']) it.got[k] = { price, store, what: '', at: Date.now(), rc: false } /* Already bought (Jake, Dec 16) */
      s.items[id] = it }, (bt ? 'Added as bought for ' : 'Added for ') + (eo ? whoLabel(eo.for, eo.mode, PM(S)) : w.n) + ': ' + name)
    close() }
  const kind = myP && w.id === myP ? 'wish' : 'present'
  return <div className="cas rdadds" onClick={ev => ev.target === ev.currentTarget && close()} onKeyDown={ev => ev.key === 'Escape' && close()}>
    <div role="dialog" aria-modal="true" aria-labelledby="casH"><span className="rdgrab" aria-hidden="true" /><div className="cah"><h2 id="casH">Add</h2><button type="button" aria-label="Close" onClick={close}><X /></button></div>
      <div className="rdseg" role="group" aria-label="What to add">
        <button type="button" aria-pressed={kind === 'present'} onClick={() => upd({ who: adders.find(x => x.id !== myP)?.id ?? w.id })}>Present</button>
        {onPerson && <button type="button" aria-pressed="false" onClick={() => { close(); onPerson() }}>Person</button>}
        {(myP || onYou) && <button type="button" aria-pressed={kind === 'wish'} onClick={() => myP ? upd({ who: myP }) : (close(), onYou())}>My wish</button>}</div>
      {kind === 'present' && <><p className="cal" id="casF">For</p><div className="cafor rdfor" role="group" aria-labelledby="casF">{adders.filter(x => x.id !== myP).map(x => <button key={x.id} type="button" className={x.pp} aria-label={x.id === '_shared' ? 'Everyone' : x.n} aria-pressed={x.id === w.id} onClick={() => upd({ who: x.id })}><b aria-hidden="true">{x.id === '_shared' ? 'All' : x.id === '_none' ? <Plus /> : picOf(x.id) ? <img className="ppic" src={picOf(x.id)} alt="" /> : ini2(x.n)}</b><span>{x.id === '_shared' ? 'Everyone' : x.n}</span></button>)}</div></>}
      <p className="cal" id="casM">How</p>
      <div className="cam rdhow2" role="group" aria-labelledby="casM">
        <button type="button" className="h1" aria-pressed={a.m === 'link'} onClick={() => upd({ m: 'link' })}><Link2 /><span>Link</span></button>
        <button type="button" className="h2" aria-pressed={a.m === 'type'} onClick={() => upd({ m: 'type' })}><PenLine /><span>Type</span></button>
        <button type="button" className="h3" onClick={() => pics(true)}><Camera /><span>Camera</span></button>
        <button type="button" className="h4" onClick={() => pics()}><Images /><span>Photos</span></button>
        <button type="button" className="h5" onClick={() => pics()}><Receipt /><span>Receipt</span></button></div>
      <form className={cn('caf', w.pp)} noValidate onSubmit={sub} key={a.m}>
        {a.m === 'link' && <label>Link<input name="url" type="url" inputMode="url" placeholder="https://" autoComplete="off" /></label>}
        <label>What is it?<input ref={ref} name="name" maxLength={120} autoComplete="off" defaultValue={a.nm || ''} onBlur={ev => upd({ nm: ev.target.value.trim() })} /></label>
        {kind === 'present' && w18 && !asked({ n18: a.n18 }, w18) && <AdultAsk word={w18} onYes={() => upd({ see: { ...(a.see || valOf(null)), ad: true } })} onNo={() => upd({ n18: w18.toLowerCase() })} />}
        {kind === 'present' && <div className="rdseg" role="group" aria-label="Bought yet?"><button type="button" aria-pressed={!a.b} onClick={() => upd({ b: false })}>Not bought yet</button><button type="button" aria-pressed={!!a.b} onClick={() => upd({ b: true })}>Already bought</button></div>}
        <label>{kind === 'present' && a.b ? 'Price paid' : 'Price'} (optional)<input name="price" inputMode="decimal" placeholder="$" autoComplete="off" /></label>
        {kind === 'present' && a.b && <label>Store (optional)<input name="store" maxLength={80} autoComplete="off" /></label>}
        {w.id === '_shared' && <EveryoneFields people={S.people} />}
        {kind === 'present' && seeOn() && <SeeLine it={null} v={a.see || valOf(null)} f={w.id.startsWith('_') ? [] : [w.id]} onSave={v => upd({ see: v })} />}
        {!w.mine && <div className="cdt" role="group" aria-label="Tags">{MKS.map(([k, l]) => <button key={k} type="button" data-cat={k} aria-pressed={a.t.includes(k)} onClick={() => upd({ t: a.t.includes(k) ? a.t.filter(y => y !== k) : [...a.t, k] })}>{k === 'star' && <Star />}{l}</button>)}</div>}
        <p className="cae" role="alert">{e}</p><button type="submit">{kind === 'wish' ? 'Add my wish' : (a.b ? 'Add as bought for ' : 'Add for ') + w.n}</button></form></div></div>
}

/* Search (Figma 05): a box with Cancel, filter chips, then matching presents and people. A chip narrows what's shown;
   tap a present to open its card, a person to open their page. */
const SCH = [...MKS.map(([k, l]) => [k, l, x => x.tg.includes(k)]), ['got', 'Bought', x => x.got], ['left', "Haven't bought", x => !x.got && !x.wont && !x.wish], ['wont', 'Still considering', x => x.wont], ['np', 'No price', x => !x.price]]
export const openSearch = () => set({ sr: true })
export function SearchScreen({ xs, pm, myP }) {
  const c = useC(), [q, setQ] = useState(''), [ch, setCh] = useState([]), ref = useRef(null)
  useEffect(() => { if (c.sr) { setQ(''); setCh([]); setTimeout(() => ref.current?.focus(), 30) } }, [c.sr])
  if (!c.sr) return null
  const close = () => set({ sr: false }), n = v => (v || '').toLowerCase(), w = n(q).trim()
  const ps = ch.length || w ? xs.filter(x => ch.every(k => SCH.find(s => s[0] === k)[2](x)) && (!w || n([x.name, x.it.brand, x.it.color, x.store, x.sec].join(' ')).includes(w))) : []
  const ppl = w && !ch.length ? Object.values(pm).filter(p => n(p.id === myP ? 'my wishes ' + p.name : p.name).includes(w)) : []
  return <div className="rdsr2" role="dialog" aria-modal="true" aria-label="Search" onKeyDown={e => e.key === 'Escape' && close()}>
    <div className="rdsq"><label><Search /><input ref={ref} type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search presents and people" aria-label="Search presents and people" autoComplete="off" />{q && <button type="button" aria-label="Clear" onClick={() => { setQ(''); ref.current?.focus() }}><X /></button>}</label><button type="button" className="rdcan" onClick={close}>Cancel</button></div>
    <div className="rdchips" role="group" aria-label="Filters">{SCH.map(([k, l]) => { const I = k === 'star' ? Star : TGI[k]; return <button key={k} type="button" aria-pressed={ch.includes(k)} onClick={() => setCh(ch.includes(k) ? ch.filter(y => y !== k) : [...ch, k])}>{I && <I />}{l}</button> })}</div>
    {ps.length > 0 && <><h3 className="rdsl">Presents</h3><div className="rdcards">{ps.slice(0, 60).map(x => <Card key={x.k} x={x} fil="" one />)}</div></>}
    {ppl.length > 0 && <><h3 className="rdsl">People</h3><div className="rdlist">{ppl.map(p => { const left = xs.filter(x => x.sid === p.id && !x.got && !x.wont && !x.wish).length
      return <button key={p.id} type="button" className="rdrow" onClick={() => { set({ sr: false, fil: p.id }); scrollTo({ top: 0 }) }}><Av s={{ id: p.id, n: p.name, g: 0, t: 0 }} me={p.id === myP} /><span className="rdnm"><b>{p.id === myP ? 'My wishes' : p.name}</b><small>{left ? left + ' left' : 'Nothing left to get'}</small></span><span className="rdths" /><ChevronRight /></button> })}</div></>}
    {(w || ch.length > 0) && !ps.length && !ppl.length && <p className="rdnone">Nothing matches. Try other words or fewer filters.</p>}
  </div>
}

/* The bottom bar (Figma): Shop and Search in one pill, and the red + (gone on an archived list). Every present, Share and Help are in the ... menu. */
export function BottomBar({ onFind, onAdd, shop }) {
  return <nav className="rdnav" aria-label="Main"><div className="rdpill">{shop}<button type="button" onClick={onFind}><Search /><span>Search</span></button></div>
    {onAdd && <button type="button" className="rdadd" aria-label="Add" onClick={onAdd}><Plus /></button>}</nav>
}
export const openWS = () => set({ ws: true }), openEvery = () => set({ ov: true })

/* Detailed or Clean, and What shows. Switching views just switches; What shows opens only from its own button (Dec 11). */
export const setV = v => { if (v !== getView().v) { setView(() => ({ v })); if (v !== 'clean') set({ cur: null, ov: false }) } }
export const VSwitch = () => { const P = useView(); return <div className="vsw" role="group" aria-label="View">{['detail', 'clean'].map(v => <button key={v} type="button" aria-pressed={v === P.v} onClick={() => setV(v)}>{VN[v]}</button>)}</div> }
export function ViewBar() {
  return <div className="vbar mx-auto w-[min(760px,calc(100%-24px))]"><VSwitch />
    <button type="button" className="vopt" aria-haspopup="dialog" onClick={openWS}><SlidersHorizontal /><span>What shows</span></button></div>
}
export function WhatShows() {
  const P = useView(), c = useC(), setO = o => set({ ws: o })
  return <Dialog open={c.ws} onOpenChange={setO} title={VN[P.v] + ' view: what shows'} desc="Tick what you want to see in this view. Change it any time with What shows.">
      {P.v === 'clean' && <><p className="mb-1.5 font-bold">Layout</p><div className="vsw mb-3.5" role="group" aria-label="Layout">{[['rows', 'Rows'], ['cards', 'Cards']].map(([v, l]) => <button key={v} type="button" aria-pressed={P.lay === v} onClick={() => setView(() => ({ lay: v }))}>{l}</button>)}</div></>}
      <div className="mb-3.5 grid grid-cols-2 gap-x-3 gap-y-0.5">{KS.filter(x => P.v === 'detail' || x[4]).map(([k, l]) => <label key={k} className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[15px]"><input type="checkbox" className="size-[22px] accent-pine" checked={on(P, k)} onChange={e => setOn(k, e.target.checked)} />{l}</label>)}</div>
      <Button className="w-full" onClick={() => setO(false)}>Done</Button></Dialog>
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
