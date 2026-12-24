import { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { Plus, Undo2, ChevronDown, Link2, List as ListIcon, Cake, X, ShoppingBag, More, Camera, MessageSquarePlus } from './icons'
import { useApp, mutate, undoLast, hideToast, shared, me, useLocalOnly, getS, toast as hint, fam, myId } from './store'
import { BackNote, Later } from './Move'
import { Button, Dialog, Field, Input, Switch, cn } from './components/ui'
import { FX } from './fam.js'
import { Ask, ask } from './ask'
import logo from './logo'
import { Section, Tip, Opener } from './List'
import { AddDlg, openAdd } from './Add'
import { MailPage, MailAlerts, MailTag, MailBulb } from './Mail'
import { SearchBar, Tabs, ReviewBox, dSec, secName } from './Nav'
import { ShareSheet, A2Banner, solo as onHome, Carry } from './Share'
import { Wizard, StartTiles, useWiz, maybeWiz, Bday } from './Setup'
import { jump } from './Nav'
import { Board, Deck, Every, BuyFlow, buyIt, AddSheet, BottomBar, ViewBar, WhatShows, SearchScreen, presents, openSheet, openSearch, pageOf, useClean } from './Clean'
import { Head, Hero, MoreSheet, SumSheet, SiteShop } from './Home'
import { useView, on, getView } from './view'
import { SantaBtn, SantaBar, SantaDlg, useMySanta } from './Santa'
import { useEx, ExBar } from './Exchange'
import { useAI, checkWatch, sticker } from './services'
import { deleteForGood } from './delgood'
import { Feedback } from './Feedback'
import { canTell, tell, say, Stuck, badField } from './oops'
import { fixS, fixI } from './model'
import { TAGS, GRPS, GRPN, PM, allRows, live, tally, rowsFor, money, num, nid, vf, whoLabel, gi, rank, bdOk, soonBdays, nextBd, https } from './model'

const FILTERS = [['', 'All'], ['star', 'Favorites'], ...TAGS]
/* The totals' explanations (restored Dec 12). The Boys' list has its own, from its receipts. */
const TT = (fam && FX.tips) || { spent: 'Presents ticked as bought, at the price you logged as paid (or the listed price if you logged none).', plan: 'The price of each present still to buy, before tax and shipping.', tax: "To buy plus your sales tax rate, set below. It's an estimate and leaves out shipping.", got: 'Presents bought, out of all presents on the lists.' }
const W = 'mx-auto w-[min(760px,calc(100%-24px))]'
/* For the site's "I'm going out shopping" search (ct.js): what's left to buy, not your own wishes, favorites first.
   A present each person gets one of is searched once and listed under each person still waiting for it.
   Jake (Dec 14): only what's still to buy, for everyone on All and for that one person on a person's page (ctScope, Clean.jsx) or the person tab tapped in the Detailed look (dSec, Nav.jsx). */
/* I bought it here on the site's shopping results: Bought it for the first copy still to buy, starting with that store and price. */
/* Groups under one occasion (Jake, Dec 18): one group's totals, worked out the way that group's own header works them out, your own wishes left out. ct.js loads only lists you are on. */
window.ctTally = (prof, docs, uid) => { const S = fixS(prof); S.items = {}; for (const d of docs) { const it = fixI(d.id, d.v); if (it) S.items[d.id] = it }
  const pm = PM(S), mine = uid && S.people.find(p => p.member === uid)?.id, t = tally(allRows(S, pm).filter(r => !(mine && vf(r.it, pm).join() === mine)))
  return { ...t, sp: money(t.spent), pl: money(t.plan), m: money } }
window.ctBuyAt = (id, o) => { const S = getS(), r = allRows(S, PM(S)).find(r => r.it.id === id && !r.it.got[r.key]); if (r) buyIt(r.it, r.key, { store: String(o.store || '').slice(0, 80), price: o.price >= 0 ? o.price : null, url: https(o.url) ? o.url : '' }); else hint('That present is already bought.') }
window.shopRows = () => { const S = getS(), pm = PM(S), me = myId(S), by = new Map(), ds = getView().v !== 'clean' && dSec(), sc = window.ctScope?.() || (ds ? new Set(rowsFor(S, ds, pm).map(r => r.it.id + '|' + r.key)) : null)
  for (const { it, key } of allRows(S, pm)) { if (it.got[key] || it.d === 'wont' || (me && vf(it, pm).join() === me) || (sc && !sc.has(it.id + '|' + key))) continue
    const f = vf(it, pm), w = key !== '_' ? pm[key].name : f.length ? f.map(id => pm[id].name).join(' + ') : 'Not assigned yet', r = by.get(it.id)
    if (r) { if (!r.who.includes(w)) r.who.push(w) } else by.set(it.id, { id: it.id, name: it.name, brand: it.brand, color: it.color, size: it.size, store: it.store, link: it.url, notes: it.note, price: it.price, star: it.star, r: rank(it), who: [w] }) }
  return [...by.values()].sort((a, b) => a.r - b.r) }
/* Why the shopping search has nothing to look for (reviewer, Dec 15: an empty tab showed an empty sheet, or claimed the whole list was bought). */
window.shopEmpty = () => { const S = getS(), pm = PM(S), me = myId(S), cs = window.ctScope?.(), ds = !cs && getView().v !== 'clean' && dSec()
  const n = cs ? window.ctScopeName?.() : ds ? secName(ds, pm, me) : ''
  if (n) return 'Nothing left to buy ' + (n === 'My wishes' ? 'for you' : n === 'Gifts for everyone' ? 'among the gifts for everyone' : n === 'Assign to a person' ? 'that isn\'t assigned yet' : 'for ' + n) + '. ' + (cs ? 'Go back to everyone to shop for them all.' : 'Tap All to shop for everyone.')
  return allRows(S, pm).some(({ it, key }) => !it.got[key] && it.d !== 'wont') ? 'Nothing left to buy for anyone else. Only your own wishes are left.' : 'Nothing left to buy. Every present on this list is bought or removed.' }
const HOW = ['Your household shares this list. Use Household and sharing to invite someone to help. Anyone else who opens the link starts their own list.', 'Only me: under Details, hide a present from the rest of the household.',
  'Bought is the switch on each present. Slide it on and confirm the price and store, or tap Change price or store first. The present moves to Completed purchases, A to Z. Slide it off to put it back.',
  'Photo or screenshot: upload a product photo, a store screenshot, a receipt or a written list, and Claude fills in the presents for you to check.', 'For: pick one or more people. Shared counts it once; Each gets one adds a copy per person.',
  'Add a present at the bottom of any list. The trash icon moves a present to Removed at the bottom of the page, where you can put it back or delete it forever.', 'Sort: the sort icon on a list groups presents by type, category or price, A to Z inside each group.', 'Every list starts folded. Tap a name to open or fold it, or use the search box to jump to any present or person.',
  'Find best price shows the lowest prices found for the exact item, with I bought it here to log a purchase at that store.', 'Prices are what you or Claude entered. Claude buys nothing.']

/* Jake (Dec 10-12): "I'm going out shopping" for every member here too. These pages can't search the web, so Go opens the site's
   shopping page with what's left to buy after the # (shop.html runs the same searches as the site's button and shows the same results). */
const SHOP = 'https://jacobswensoncoderguy.github.io/checked-twice/shop.html'
/* Jake (Dec 12): pick which presents to search, or not. All start ticked, so Go without opening Pick presents searches them all. */
const SKIP = window.shopSkip = window.shopSkip || new Set()
function shopUrl(area) { const rows = window.shopRows().filter(r => !SKIP.has(r.id)), cut = (v, n) => typeof v === 'string' ? v.slice(0, n) : ''
  const r = rows.slice(0, 25).map(x => ({ id: cut(x.id, 40), name: cut(x.name, 140), brand: cut(x.brand, 60), color: cut(x.color, 40), size: cut(x.size, 40), store: cut(x.store, 80), link: cut(x.link, 300), notes: cut(x.notes, 140), price: x.price, star: !!x.star, r: x.r, who: x.who }))
  return SHOP + '#d=' + encodeURIComponent(JSON.stringify({ a: area, n: rows.length, r })) }
function ShopGo({ pill }) {
  const [o, setO] = useState(false), [a, setA] = useState(() => { try { return localStorage.getItem('ct.shopArea') || '' } catch (e) { return '' } }), [, tick] = useState(0)
  const R = o ? window.shopRows() : [], k = R.filter(r => !SKIP.has(r.id)).length, v = a.trim() && k ? a.trim() : ''
  const set = (ids, on) => { ids.forEach(id => on ? SKIP.delete(id) : SKIP.add(id)); tick(x => x + 1) }
  return <>
    {pill ? <button type="button" data-shop aria-label="I'm going out shopping" onClick={() => setO(true)}><ShoppingBag /><span>Shop</span></button> : <button type="button" onClick={() => setO(true)} className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-full border border-white/50 px-3 text-sm font-semibold"><ShoppingBag size={15} />I'm going out shopping</button>}
    <Dialog open={o} onOpenChange={setO} title="Where are you shopping?" desc="A ZIP code or a place in town.">
      <form className="flex gap-2" onSubmit={e => e.preventDefault()}>
        <Input value={a} onChange={e => setA(e.target.value)} maxLength={80} autoComplete="postal-code" placeholder="ZIP code, or a place in town" aria-label="ZIP code or a place in town" />
        <a href={v ? shopUrl(v) : undefined} aria-disabled={!v} target="_blank" rel="noopener" onClick={e => { if (!v) return e.preventDefault(); try { localStorage.setItem('ct.shopArea', v) } catch (x) {} setO(false) }} className={cn('inline-flex min-h-11 shrink-0 items-center rounded-lg bg-cran px-4 font-semibold text-white', !v && 'opacity-50')}>Go</a>
      </form>
      {R.length > 1 && <details className="mt-2 text-sm"><summary className="flex min-h-9 cursor-pointer items-center font-semibold text-pine">Pick presents ({k === R.length ? 'all ' + k : k + ' of ' + R.length})</summary>
        <p className="my-1 text-xs"><button type="button" className="font-semibold text-pine underline" onClick={() => set(R.map(r => r.id), true)}>Select all</button> · <button type="button" className="font-semibold text-pine underline" onClick={() => set(R.map(r => r.id), false)}>Select none</button></p>
        <div className="flex max-h-[40vh] flex-col overflow-y-auto rounded-lg border border-line px-2 py-1">{R.map(r => <label key={r.id} className="flex min-h-10 items-center gap-2">
          <input type="checkbox" className="size-5 shrink-0 accent-pine" checked={!SKIP.has(r.id)} onChange={e => set([r.id], e.target.checked)} /><span><b>{r.name}</b> <small className="text-mute">for {r.who.join(', ')}</small></span></label>)}</div></details>}
      {o && !R.length && <p className="mt-1 text-sm" role="status">{window.shopEmpty()}</p>}
      {R.length > 0 && !k && <p className="mt-1 text-sm text-bad">Tick at least one present, or tap Select all.</p>}
      <p className="mt-2 text-xs text-mute">Opens the results in a new page: stores near you that have the presents still to buy, and the lowest price online.</p>
    </Dialog></>
}

export default function App() {
  const { S, ready, mode, why, save, toast, canUndo, help } = useApp(), pm = PM(S), [, tick] = useState(0), ai = useAI()
  const [filt, setFilt] = useState(''), [openSecs, setOpenSecs] = useState({}), [person, setPerson] = useState(null)
  const wz = useWiz(), myP = myId(S), CT = mode === 'cloud' ? window.CT : null, V = useView(), clean = V.v === 'clean'
  const ssTo = useMySanta(S, myP), ex = useEx(S)
  const [vw, setVw] = useState(false), [more, setMore] = useState(false), [sum, setSum] = useState(false)
  useEffect(() => { if (!(ready && ai.link)) return // price-drop watch: soon after opening, then hourly and on return; each present is read at most once a day
    const go = () => document.visibilityState === 'visible' && checkWatch(), t = setTimeout(go, 3000), h = setInterval(go, 3600e3)
    document.addEventListener('visibilitychange', go); return () => { clearTimeout(t); clearInterval(h); document.removeEventListener('visibilitychange', go) } }, [ready, ai.link]) // price-drop watch, about once a day
  useEffect(() => { if (ready) maybeWiz(!S.people.length && !live(S).length) }, [ready])
  useEffect(() => { if (ready) window.ctSplash?.(true); else if (why === 'slow') window.ctSplash?.(false) }, [ready, why]) // the opening screen: seal, then it fades
  /* "Start a birthday list" from one of the shared pages lands here with #bl=Name&bd=MM-DD: open the new list, filled in. */
  useEffect(() => { if (!ready || !CT?.newList || !/^#bl=/.test(location.hash)) return; const q = new URLSearchParams(location.hash.slice(1))
    history.replaceState(null, '', location.pathname + location.search); const m = CT.newList({ name: (q.get('bl') || '').trim().slice(0, 40), bd: bdOk(q.get('bd')) ? q.get('bd') : '' }); if (m) hint(m) }, [ready])
  useEffect(() => { const f = () => tick(x => x + 1); addEventListener('ct-shop', f); return () => removeEventListener('ct-shop', f) }, [])
  const solo = it => myP && vf(it, pm).join() === myP
  const t = tally(allRows(S, pm).filter(r => !solo(r.it))), total = t.spent + t.plan, rate = (S.tax || 0) / 100
  const car = fam ? live(S).find(it => it.car) : null, carWho = car ? car.for.map(id => pm[id]?.name).filter(Boolean).join(' and ') || 'the' : ''
  const secs = S.people.filter(p => p.id !== myP).map((p, i) => [gi(p), i, p.id]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2])
  if (myP) secs.unshift(myP); for (const k of ['_shared', '_none']) if (rowsFor(S, k, pm).length) secs.push(k)
  /* a gift exchange shows only you and the person you drew (the server sends nothing else) */
  /* members of a gift exchange see only themselves and the person they drew; whoever runs it (the server sends them a count) sees everyone */
  /* the person you drew shows only once your code is typed on this visit (testers, Dec 24; the code lock is from Dec 11) */
  const exM = ex?.match && ssTo === ex.match ? ex.match : null
  const exLim = !!ex && ex.total == null, pmV = exLim ? Object.fromEntries(Object.entries(pm).filter(([k]) => k === myP || k === exM)) : pm
  if (ex) secs.splice(0, secs.length, ...new Set([myP, ...(exLim ? [exM] : Object.keys(pm))].filter(k => k && pm[k])))
  const shown = filt ? secs.filter(s => s === myP || rowsFor(S, s, pm).some(r => filt === 'star' ? r.it.star : r.it.tags.includes(filt))) : secs
  const gone = Object.values(S.items).filter(it => it.gone).sort((a, b) => b.gone - a.gone)
  const anyT = live(S).some(it => it.star || it.tags.length), ro = !!CT?.list?.()?.archived, bd = !!CT?.list?.()?.bday /* birthday list: one person only, no adding people or own wish lists (Dec 16) */
  const setOpen = s => setOpenSecs(o => ({ ...o, [s]: !o[s] })), openSec = s => setOpenSecs(o => ({ ...o, [s]: 1 }))
  const saveMsg = { busy: 'Saving…', err: "Last change didn't save yet: you're offline or the connection dropped. It keeps trying; check your Wi-Fi or signal.", quota: 'This list is out of room: delete a few old presents or receipt photos.', full: "This browser's storage is full: delete a few old presents or receipt photos, or free up space on this phone." }[save]
  const w = CT ? CT.where() : { h: mode === 'demo' ? 'Sample list' : mode === 'local' ? (why === 'nowrite' ? 'Not saving to your account: only on this browser' : why === 'chosen' ? 'Saved in this browser only' : (onHome ? 'Not signed in: this list is only in this app' : 'Not signed in: this list is only on this browser')) : !ready ? 'Opening your list…' : fam ? 'Shared with everyone who opens this link' : 'Saved to your Claude account', m: mode === 'local' ? (onHome ? (why === 'nowrite' ? "Your account can't save to this list, so your" : 'Your') + " list stays in this Home Screen app on this device. Safari, Chrome and other devices keep their own lists. To bring over a list you began in Safari or Chrome, open it there, tap Share, then Copy my list, and come back here to tap Paste my list. Signing" : (why === 'nowrite' ? "Your account can't save to this list, so your" : 'Your') + " list stays in this browser on this device. A Home Screen icon or another browser starts with an empty list, so to bring it along tap Share, then Copy my list. Signing") + (fam ? " in to Claude opens the shared list on every device; what you typed here while signed out stays here." : " in to Claude also keeps one list on every device, and anything here moves into your account the first time you open it signed in.") + " Other people who open the link start their own empty list." : !ready ? '' : fam ? 'Everyone with the link sees the same list. People and presents marked Only me stay yours.' : "It's there on any device you sign in on. Other people who open this link start their own empty list and can't see yours." }
  const x = CT?.exchange?.(), xk = [x?.ss && 'Secret Santa', x?.we && 'White Elephant'].filter(Boolean)
  const xs = clean && ready ? presents(S, pm, secs, myP, filt, ro) : []
  /* Figma 03: the For row always ends with All (Shared) when there are two or more people to share a present */
  const adders = ro ? [] : [...secs, ...(ex || secs.includes('_shared') || S.people.filter(p => p.id !== myP).length < 2 ? [] : ['_shared'])].map((s, i) => ({ id: s, i })).filter(x => x.id !== '_none').map(({ id, i }) => ({ id, n: id === myP ? 'Me' : id === '_shared' ? 'Everyone' : pm[id]?.name || 'Someone', pp: 'pp' + i % 6, mine: id === myP }))
  const onYou = () => { if (myP) return openSheet(myP); setVw(true); setTimeout(() => { const b = document.getElementById('addme'); b?.scrollIntoView({ block: 'center' }); b?.querySelector('button')?.click() }, 60) }
  /* An archived list can be looked through: person rows, back and open/close still work; every other control in the page stays off */
  const mainRef = useRef(null)
  useEffect(() => { const m = mainRef.current; if (!m || !ro) return
    const off = () => { for (const e of m.querySelectorAll('button,input,select,textarea')) if (!e.disabled && !e.matches('.rdrow,.rdrb.l,.rdsh,.rdgrp button,[data-nav]')) { e.disabled = true; e.dataset.ro = '' } }
    off(); const o = new MutationObserver(off); o.observe(m, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled'] })
    return () => { o.disconnect(); for (const e of m.querySelectorAll('[data-ro]')) { e.disabled = false; delete e.dataset.ro } } }, [ro, ready, !!wz])
  const cs = useClean(), pg = clean && ready && !wz && !!pageOf(cs, xs, pm)
  let lastG = -1
  return <>
    {pg ? null : clean ? <Head title={fam ? "Boys' gift checklist" : 'Checked Twice'} tag={fam ? 'Every gift, every kid, one list.' : 'Every gift, everyone, one list.'} CT={CT && ready ? CT : null} onMore={() => setMore(true)}>
      {ready && !wz && CT?.mail && <MailAlerts />}{ready && !wz && <Hero t={t} mt={on(V, 'total')} price={on(V, 'price')} onSum={() => setSum(true)} />}</Head> :
    <header className="bg-cran pb-4 pt-5 text-white">
      <div className={W}>
        {ready && !wz && <ViewBar />}
        <div className="hd flex flex-wrap items-center gap-2">
          <img src={logo} alt="" data-logo className="size-[46px] shrink-0 rounded-xl bg-[#faf4ec]" /><div className="min-w-0"><h1 className="text-[28px] font-extrabold leading-tight">{fam ? "Boys' gift checklist" : 'Checked Twice'}</h1><p className="csub text-sm text-white/85">{CT?.mail && ready && !wz ? <MailTag cls="text-white" tag={fam ? 'Every gift, every kid, one list.' : 'Every gift, everyone, one list.'} /> : fam ? 'Every gift, every kid, one list.' : 'Every gift, everyone, one list.'}</p></div>
          {CT && ready && CT.listName?.() && <button type="button" data-ct="lists" aria-label={'Lists. Open now: ' + CT.listName() + '. Switch list, rename it or start a new one.'} className="inline-flex min-h-9 items-center gap-1 rounded-full bg-white/15 px-3 text-sm font-semibold"><ListIcon size={16} />{CT.listName()}<ChevronDown size={14} /></button>}
<Tip label="How this page works" className="-ml-1 text-white hover:bg-white/15"><ul className="flex list-disc flex-col gap-1.5 pl-4">{HOW.concat(fam ? FX.help : []).map(h => <li key={h}>{h}</li>)}<li><button type="button" data-a2hs className="font-semibold text-pine underline">Add to your Home Screen</button>: how to put this page on your phone like an app.</li><li><button type="button" className="font-semibold text-pine underline" onClick={() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); window.ctTour?.now() }}>Take the tour</button>: a quick walk through the main buttons.</li></ul></Tip>
          <span className="ml-auto" />{CT?.mail && ready && !wz && <MailBulb cls="inline-flex size-9 items-center justify-center rounded-full bg-white/15" />}<button type="button" data-share="app" className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-white/15 px-3 text-sm font-semibold"><Link2 size={17} /><span className="max-sm:sr-only">Share the app</span></button>
          {ready && !wz && !clean && <button type="button" aria-label="Report a problem or suggest an idea" onClick={() => window.ctFb?.()} className="inline-flex size-9 items-center justify-center rounded-full bg-white/15"><MessageSquarePlus size={18} /></button>}
          {ready && !wz && <button type="button" aria-label="More" aria-haspopup="dialog" onClick={() => setMore(true)} className="inline-flex size-9 items-center justify-center rounded-full bg-white/15"><More size={20} /></button>}

        </div>
        {CT?.mail && ready && !wz && <MailAlerts onRed />}
        {!window.CT && ready && !wz && <ShopGo />}
        <div className="ctop"><div className="vtotal"><div className="mt-3 grid grid-cols-3 gap-2 text-center">
          {[['Total potential spend', money(total)], ['Spent', money(t.spent)], ['To buy', money(t.plan)]].map(([l, v]) => <div key={l} className="rounded-xl bg-white/12 px-2 py-2"><div className="flex items-center justify-center text-xs font-semibold uppercase tracking-wide text-white/80">{l}</div><div className="font-display text-lg font-extrabold tabular-nums">{v}</div></div>)}
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/25" aria-hidden="true"><motion.i className="block h-full bg-gold" animate={{ width: (total > 0 ? t.spent / total * 100 : 0) + '%' }} /></div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm"><span className="inline-flex items-center">{t.got} of {t.will} bought</span><span className="inline-flex items-center">To buy with tax {money(t.plan * (1 + rate))}</span></div>
        {car && <label className="mt-2 flex items-center gap-2 text-sm font-semibold"><Switch checked={car.cc} onCheckedChange={v => mutate(s => { const x = s.items[car.id]; if (x) x.cc = v }, v ? 'Counting the car' : 'Car left out of the totals')} aria-label={"Count " + carWho + "'s car"} />Count {carWho}'s car ({money(car.price || 0)})</label>}</div>
        <details className="mt-3 rounded-xl bg-white/10 px-3 py-2 text-sm" open={!ready && why === 'slow'}>
          <summary className="cursor-pointer"><b>{w.h}</b>{saveMsg && <span className={cn('ml-2', save !== 'busy' && 'font-semibold text-gold')}>{saveMsg}</span>}</summary>
          {w.m && <p className="mt-2 text-white/90">{w.m}</p>}
          {CT && <div className="mt-2 flex flex-wrap gap-2">{[['lists', 'Switch list or start a new one'], ['hh', 'Household and sharing'], ['who', 'Who sees what']].map(([k, l]) => <button key={k} type="button" data-ct={k} className="min-h-9 rounded-full border border-white/40 px-3 font-semibold">{l}</button>)}<SantaBtn S={S} ro={ro} /></div>}
          {!CT && ready && <div className="mt-2 flex flex-wrap gap-2"><SantaBtn S={S} ro={ro} /></div>}
          {!ready && why === 'slow' && !window.CT && <Button variant="ghost" size="sm" className="mt-2 border-white/40 text-white" onClick={useLocalOnly}>Use this browser only</Button>}
          <label className="mt-2 flex items-center justify-between gap-2">Sales tax rate for the estimate (%)<input key={S.tax} defaultValue={S.tax ?? ''} inputMode="decimal" placeholder="0" className="h-9 w-20 rounded-lg border-0 bg-white/15 px-2 text-white" onBlur={e => { const v = num(e.target.value); if (Number.isNaN(v) || (v != null && v > 30)) { e.target.value = S.tax ?? ''; return hint('Tax rate must be a number from 0 to 30.') } mutate(s => { s.tax = v }) }} /></label>
        </details></div>
      </div>
    </header>}
    {ready && wz ? <Wizard w={wz} S={S} /> : !ready ? <p className="p-6 text-center text-mute">{why === 'slow' ? "Your saved list hasn't answered yet. It may still be loading." : 'Opening your list…'}</p> : <>
    {!pg && <A2Banner />}
    {!clean && <SearchBar S={S} openSec={openSec} def="" ro={ro} />}
    {!clean && <>
    <Tabs S={S} secs={secs} myP={myP} openSec={openSec} onPerson={setPerson} ro={ro} bd={bd} empty={!S.people.length && !live(S).length} need={fam && FX.need.length > 0} />
    {fam && FX.need.length > 0 && <details id="need" className={cn(W, 'mt-3 rounded-xl border-2 border-gold bg-card px-3 py-2')}><summary className="cursor-pointer font-bold">Need from you before ordering <span className="text-sm font-semibold text-mute">{FX.need.length}</span></summary><ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-sm">{FX.need.map(x => <li key={x}>{x}</li>)}</ul></details>}
    {(anyT || filt) && <nav className="sticky top-0 z-10 border-b border-line bg-bg/95 py-2 backdrop-blur" aria-label="Filter presents"><div className={cn(W, 'flex gap-2 overflow-x-auto no-bar')}>
      {FILTERS.map(([k, l]) => <button key={k} type="button" aria-pressed={filt === k} onClick={() => { setFilt(k); if (k) setOpenSecs(Object.fromEntries(S.people.map(p => [p.id, 1]))) }} className={cn('min-h-10 shrink-0 rounded-full border px-4 text-sm font-semibold', filt === k ? 'border-pine bg-pine text-white' : 'border-line bg-card')}>{l}</button>)}</div></nav>}
    </>}
    <main id="main" ref={mainRef} data-page={pg || undefined} data-busy={!ready || !!wz || undefined} className="pt-4">
      {!pg && <>
      {!ro && <>{!CT?.list?.().bday && <BdayAsk S={S} myP={myP} CT={CT} />}<BdayNote S={S} openSec={openSec} /><BackNote S={S} /></>}
      {!ro && !clean && <StartTiles onReview={() => jump('review', null, openSec)} />}
      {ro && <p className={cn(W, 'mb-3 rounded-xl border border-gold bg-gold/10 p-3')}><b>This list is archived.</b> You can look through it, but nothing can be changed. Its owner can bring it back from Your lists.</p>}
      {ex && ready && <ExBar st={{ ...ex, match: exM, hid: !!ex.match && !exM }} pm={pm} x={x} S={S} />}
      {x && !ex && (xk.length || x.budget || x.date) && <p className={cn(W, 'mb-3 rounded-xl bg-card p-3')}><b>Gift exchange{xk.length ? ': ' + xk.join(' and ') : ''}</b>{x.budget ? ` · ${money(x.budget)} per gift` : ''}{x.date ? ' · ' + new Date(x.date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) : ''}</p>}
      {ready && <SantaBar S={S} myP={myP} ss={x?.ss || !!ex} list={CT?.listName?.()} />}
      </>}
      {CT && !ro && !bd && !myP && (clean ? vw : !filt) && CT.addMe && <AddMe />}
      {clean ? <Board xs={xs} filt={filt} setFilt={setFilt} pm={pmV} myP={myP} ro={ro} onPerson={setPerson} onAddPerson={bd || exLim ? null : () => setPerson('')} onShop={() => document.querySelector('.rdpill [data-shop]')?.click()}
        rem={sid => { const g = gone.filter(it => { const f = vf(it, pm); return sid === '_shared' ? f.length > 1 : sid === '_none' ? !f.length : f.includes(sid) && (sid !== myP || f.length === 1) }); return g.length ? [g.length, <Removed gone={g} pm={pm} />] : null }}
        you={!!CT && !ro && !myP && !!CT.addMe && !vw && !CT.list?.().bday} onYou={onYou} /> : <>
      {!S.people.length && !live(S).length ? <p className={cn(W, 'rounded-xl border border-line bg-card p-4')}>{onHome && !CT ? <><b>Nothing here yet.</b> Tap <b>Add a person</b> to start, or bring over a list you began in Safari or Chrome:<Carry /></> : mode === 'local' && why !== 'chosen' ? <><b>Nothing saved here yet.</b> This list is only on this browser. If you added people before, open Checked Twice in the browser you used then; they're still there. Or tap <b>Add a person</b> to start here.</> : <>Your list is empty. Tap <b>Add a person</b> to add the first person you're shopping for.</>}</p>
        : filt && !shown.length ? <p className={cn(W, 'text-mute')}>No presents match this filter yet. Tap All to see everything.</p>
        : shown.map(s => { const p = pm[s]; let h = null; if (p && s !== myP && new Set(S.people.map(gi)).size > 1 && gi(p) !== lastG) { lastG = gi(p); h = <h2 className={cn(W, 'mb-2 mt-4 block text-lg font-extrabold text-mute')}>{GRPN[GRPS[lastG]]}</h2> }
          return <div key={s}>{h}<Section sec={s} S={S} pm={pm} filt={filt} openSecs={openSecs} setOpen={setOpen} onPerson={setPerson} mine={s === myP} santa={!!ssTo && s === ssTo} /></div> })}
      {!bd && !exLim && <div className={W}><Button variant="ghost" onClick={() => setPerson('')}><Plus size={18} />Add a person</Button></div>}
      <ReviewBox S={S} secs={secs} myP={myP} openSec={openSec} />
      {fam && FX.notes && <details className={cn(W, 'mb-3 rounded-xl border border-line bg-card px-3 py-2')}><summary className="cursor-pointer font-bold">{FX.notes.t}</summary><ol className="mt-2 flex list-decimal flex-col gap-1.5 pl-5 text-sm">{FX.notes.l.map(([b, x]) => <li key={b}><b>{b}.</b> {x}</li>)}</ol></details>}
      <Later S={S} pm={pm} />{gone.length > 0 && <Removed gone={gone} pm={pm} />}
      </>}
    </main>
    {!clean && <footer className={cn(W, 'pb-28 pt-4 text-sm text-mute')}>Find best price searches the web for the exact item and shows the lowest prices it finds, with a link to each store and whether the seller is the brand, a known store or a marketplace seller. Prices change, so check the store before you buy. Nothing is bought.</footer>}
    {clean && <><Deck /><Every /><AddSheet adders={adders} S={S} myP={myP} onPerson={ro || bd ? null : () => setPerson('')} onYou={!ro && !bd && CT?.addMe ? onYou : null} /><SearchScreen xs={xs} pm={pm} myP={myP} /><BottomBar onFind={openSearch} onAdd={ro ? null : () => adders.length ? openSheet() : openAdd('')} shop={CT ? <SiteShop /> : <ShopGo pill />} /></>}</>}
    <PersonDlg pid={person} S={S} close={() => setPerson(null)} />
    <WhatShows />{ready && !wz && <MoreSheet open={more} onClose={() => setMore(false)} name={CT?.listName?.() || (fam ? "Boys' gift checklist" : 'Checked Twice')} CT={CT} S={S} ro={ro} clean={clean} how={HOW.concat(fam ? FX.help : [])} secs={secs} myP={myP} openSec={s => { if (clean) jump('sec-' + s, s, openSec); else jump('sec-' + s, s, openSec) }} />}
    {clean && <SumSheet open={sum} onClose={() => setSum(false)} t={t} S={S} TT={TT} car={car} carWho={carWho} w={w} saveMsg={saveMsg} save={save} slow={!ready && why === 'slow' && !window.CT} onLocal={useLocalOnly} />}
    <BuyFlow S={S} /><SantaDlg S={S} myP={myP} /><Ask /><AddDlg />{CT?.mail && ready && !wz && <MailPage />}<ShareSheet /><div id="ov" hidden />
    {ready && <Feedback name={pm[myP]?.name || CT?.memberName?.(CT.uid()) || ''} lift={clean} show={!wz && clean && pg} />}{/* Clean home: the feedback button sits in the header next to More (Jake, Dec 18: it fell off the end of a long page) */}
    <AnimatePresence>{toast && <motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} role="status"
      className="ctoast fixed inset-x-3 bottom-3 z-30 mx-auto flex max-w-lg items-center gap-3 rounded-xl bg-ink px-4 py-3 text-bg shadow-xl">
      <span className="flex-1">{toast}{help && canTell() && <> <button type="button" className="font-semibold text-gold underline" onClick={() => { hideToast(); tell(toast) }}>Still stuck? Tell us</button></>}</span>{canUndo && <Button size="sm" variant="ghost" className="shrink-0 whitespace-nowrap border-bg/40 text-bg" onClick={() => { undoLast() }}><Undo2 size={16} />Undo</Button>}</motion.div>}</AnimatePresence>
  </>
}
/* One-line bar (Dec 10): add yourself to this list to keep your own wishes on it. */
function AddMe() {
  const [e, setE] = useState(''), [busy, setBusy] = useState(false)
  return <div id="addme" className={cn(W, 'mb-3 rounded-xl border border-line bg-card px-3 py-1')}><Opener k="mywish" label={<span className="inline-flex items-center gap-1"><Plus size={18} />Add your own wish list</span>}>{() =>
    <form noValidate className="flex flex-wrap items-center gap-2" onSubmit={async ev => { ev.preventDefault(); const nm = ev.target.elements.name.value.trim(); if (!nm) return badField(ev.target, 'name', setE, 'Type your name in the box first.')
      /* a name already on the list made a second one (testers, Dec 24) */
      if (getS().people.some(p => p.name.trim().toLowerCase() === nm.toLowerCase())) return badField(ev.target, 'name', setE, nm + " is already on this list. If that's you, ask whoever runs the list to link your account to " + nm + '. If not, add a last initial, like ' + nm + ' R.'); setBusy(true)
      try { await window.CT.addMe(nm); hint('Added you. Now add your first wish under My wishes.') } catch (x) { setBusy(false); setE(say(x, 'add you')) } }}>
      <p className="w-full text-sm"><b>Make your own wish list.</b> Add yourself to this list, then add what you'd like. Everyone else on the list sees your wishes under your name, and you never see what they buy for you.</p>
      <Input name="name" maxLength={40} placeholder="Your name" aria-label="Your name" autoComplete="given-name" className="w-48" /><Button size="sm" type="submit" disabled={busy}>Add me</Button><Stuck msg={e} className="w-full" /></form>}</Opener></div>
}
/* Removed (Jake, Dec 11): at the bottom, each with Put back and Delete forever. */
function Removed({ gone, pm }) {
  const [purge, setPurge] = useState(null), mine = gone.filter(it => (it.gb || '') === me())
  const go = () => { const ids = purge.filter(id => getS().items[id]?.gone); setPurge(null); deleteForGood(ids, ids.length === 1 ? 'Deleted forever' : `Deleted ${ids.length} presents forever`) }
  return <section className="mx-auto mt-6 w-[min(760px,calc(100%-24px))] border-t border-line pt-4 pb-24">
    <h2 className="mb-2 text-[22px] font-extrabold text-head">Removed</h2>
    <p className="mb-2 text-sm text-mute">Removed presents leave the totals. Put one back on its list, or delete it forever.</p>
    {mine.length > 1 && <Button variant="ghost" size="sm" className="mb-2" onClick={() => setPurge(mine.map(i => i.id))}>{shared() ? 'Delete all I removed' : 'Delete all forever'} ({mine.length})</Button>}
    <ul>{gone.map(it => <li key={it.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-2"><span><b>{it.name}</b> <span className="text-mute">({whoLabel(vf(it, pm), it.mode, pm)})</span></span>
      <span className="flex gap-2"><Button size="sm" variant="ghost" onClick={() => mutate(s => { const x = s.items[it.id]; if (x) { x.gone = 0; x.gb = '' } }, 'Restored')}>Put back</Button><Button size="sm" variant="ghost" className="text-bad" onClick={() => setPurge([it.id])}>Delete forever</Button></span></li>)}</ul>
    <Dialog open={!!purge} onOpenChange={o => !o && setPurge(null)} title={purge?.length === 1 ? 'Delete forever?' : 'Delete all forever?'} desc={purge ? `This removes ${purge.length === 1 ? gone.find(g => g.id === purge[0])?.name : `${purge.length} presents`}${shared() ? ' for everyone on this list' : ''}. It can't be undone.` : ''}>
      <div className="flex gap-2"><Button variant="danger" onClick={go}>Delete forever</Button><Button variant="ghost" onClick={() => setPurge(null)}>Keep</Button></div></Dialog>
  </section>
}
/* Birthday reminder (Jake, Dec 11): from a month before, a note at the top until the day, or until you close it for this year. */
const bdKey = 'ct.bd.seen'
function BdayNote({ S, openSec }) {
  const [shut, setShut] = useState(() => { try { return JSON.parse(localStorage.getItem(bdKey)) || [] } catch (e) { return [] } })
  const l = soonBdays(S).filter(b => !shut.includes(b.p.id + '|' + b.date.getFullYear())); if (!l.length) return null
  const close = b => { const n = [...shut, b.p.id + '|' + b.date.getFullYear()].slice(-100); setShut(n); try { localStorage.setItem(bdKey, JSON.stringify(n)) } catch (e) { } }
  const when = b => b.days === 0 ? 'today' : b.days === 1 ? 'tomorrow' : 'in ' + b.days + ' days'
  return <div className={cn(W, 'mb-3 flex flex-col gap-2')}>{l.map(b => <div key={b.p.id} role="status" className="flex items-center gap-2 rounded-xl border border-gold bg-gold/10 py-2 pl-3 pr-1">
    <Cake size={20} className="shrink-0 text-head" aria-hidden="true" />
    <p className="min-w-0 flex-1 text-sm"><b>{b.p.name}{b.turns ? ' turns ' + b.turns + ' on' : "'s birthday is"} {bdOn(b)}</b>, {when(b)}.{' '}
      <button type="button" className="font-semibold text-pine underline" onClick={() => jump('sec-' + b.p.id, b.p.id, openSec)}>See {b.p.name}'s list</button></p>
    <Button variant="ghost" size="icon" className="border-0" aria-label={'Dismiss ' + b.p.name + "'s birthday reminder"} onClick={() => close(b)}><X size={18} /></Button></div>)}</div>
}
/* Birthday list (Jake, Dec 11): once someone has a birthday, ask once whether to start a birthday list for them.
   Yes opens a new list already filled in for them: here on the site, and on the two shared pages by opening the site
   (the details ride in the # part of the link, which never reaches a server). Not now stops asking about that person. */
const SITE = 'https://jacobswensoncoderguy.github.io/checked-twice/'
const bdOn = b => b.date.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
function BdayAsk({ S, myP, CT }) {
  const p = S.people.find(x => bdOk(x.bd) && !x.bl && x.id !== myP); if (!p) return null
  const mark = v => mutate(s => { const x = s.people.find(x => x.id === p.id); if (x) x.bl = v }, '', false)
  const yes = e => { if (!CT) return mark('y'); e.preventDefault(); const m = CT.newList({ name: p.name, bd: p.bd, pid: p.id }); if (m) hint(m); else mark('y') }
  const cls = 'inline-flex min-h-9 items-center rounded-full bg-pine px-3 text-sm font-semibold text-white'
  return <div role="status" className={cn(W, 'mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-gold bg-gold/10 py-2 pl-3 pr-2')}>
    <Cake size={20} className="shrink-0 text-head" aria-hidden="true" />
    <p className="min-w-[min(100%,13rem)] flex-1 text-sm">{/* at 360 wide the words got squeezed to one per line (testers, Dec 24) */}<b>{p.name}'s birthday is on {bdOn(nextBd(p.bd))}.</b> Start a birthday list?</p>
    <span className="flex gap-2">{CT ? <button type="button" className={cls} onClick={yes}>Start a birthday list</button>
      : <a className={cls} href={SITE + '#bl=' + encodeURIComponent(p.name) + '&bd=' + p.bd} target="_blank" rel="noopener" onClick={yes}>Start a birthday list</a>}
      <Button size="sm" variant="ghost" onClick={() => mark('n')}>Not now</Button></span></div>
}
/* Is this person someone who uses the list? Suggests a match by name, mobile number or email; the user confirms. Never links on its own.
   Then who can see them: everyone, hidden from one member, or only me. Restored Dec 12 from the old site's person form. */
const digs = s => String(s || '').replace(/\D/g, '').slice(-10)
const matches = (name, contact, mem) => { const first = String(name || '').toLowerCase().split(/\s+/)[0].replace(/[^a-z0-9]/g, ''), c = String(contact || '').trim().toLowerCase(), cd = digs(contact)
  return mem.filter(m => { const em = m.email.toLowerCase(), lp = em.split('@')[0].replace(/[^a-z0-9]/g, '')
    return (c.includes('@') && c === em) || (cd.length >= 7 && m.phones.some(x => digs(x) === cd)) || (first.length >= 3 && (lp.startsWith(first) || (first.length >= 4 && lp.startsWith(first.slice(0, 3))))) }) }
function Who({ p, nm, S }) {
  const CT = window.CT, oth = p ? CT.othersOf(p.id) : [], mine0 = (p?.hf || []).find(u => !oth.includes(u)), kid = !!CT.kid?.()
  const [mem, setMem] = useState(null), [sel, setSel] = useState(p?.member || ''), [vis, setVis] = useState(p?.pv && !kid ? 'eyes' : mine0 ? 'hide' : 'all'), [hfm, setHfm] = useState(mine0 || ''), [ct, setCt] = useState(''), [no, setNo] = useState([])
  useEffect(() => { let on = 1; CT.members().then(m => on && setMem(m || []), () => on && setMem([])); return () => { on = 0 } }, [])
  const list = mem || [], lk = !!(p?.member && sel === p.member), opts = [...new Set([...(mine0 ? [mine0] : []), ...list.map(m => m.id)])]
  const hide = sel || hfm || opts[0] || '', v = sel && vis === 'all' ? 'hide' : vis, eyesOff = !!(p?.by && p.by !== CT.me())
  const who = nm.trim() || 'This person', q = !sel && nm.trim() ? matches(nm, ct, list).filter(m => !no.includes(m.id) && !S.people.some(x => x.id !== p?.id && x.member === m.id))[0] : null
  const note = [kid ? 'Parents on this list can see everything you add. To keep someone a surprise for one parent, pick Hidden from them.' : '', !sel ? '' : lk ? who + ' uses this list. They see their own wishes under My wishes, never the presents other people add for them.' : who + ' and the presents for them are hidden from that account. To list their own wishes here, they can tap Add me.',
    oth.length ? 'Also hidden from ' + oth.map(CT.memberName).join(', ') + ' by another member. Only they can change that, or the list owner once they have left the list.' : ''].filter(Boolean).join(' ')
  const R = (val, label, dis, extra) => <label className="flex items-center gap-2 text-sm"><input type="radio" name="visr" value={val} checked={v === val} disabled={dis} onChange={() => setVis(val)} className="size-5 accent-pine" />{label}{extra}</label>
  return <>
    <input type="hidden" name="member" value={sel} /><input type="hidden" name="vis" value={v} /><input type="hidden" name="hfm" value={v === 'hide' ? hide : ''} />
    {mem && list.length > 0 && <div className="col-span-2 grid gap-2">
      <Field label="Do they use this list too?"><select value={sel} disabled={lk} onChange={e => setSel(e.target.value)} className="min-h-11 rounded-lg border border-line bg-bg px-3 text-base font-normal"><option value="">No, or not sure</option>{list.map(m => <option key={m.id} value={m.id}>Yes: {m.email}</option>)}</select></Field>
      <Input value={ct} onChange={e => setCt(e.target.value)} maxLength={200} autoComplete="off" placeholder="Their mobile number or email (optional, helps find them)" aria-label="Their mobile number or email" />
      {q && <div role="status" className="rounded-lg border border-line p-2 text-sm"><b>Is this the same {nm.trim()} who's on your list?</b> <span className="text-mute">{q.email}</span>
        <div className="mt-1 flex gap-2"><Button size="sm" type="button" onClick={() => setSel(q.id)}>Yes, same person</Button><Button size="sm" variant="ghost" type="button" onClick={() => setNo([...no, q.id])}>No</Button></div></div>}
    </div>}
    <fieldset className="col-span-2 grid gap-1.5 border-0 p-0"><legend className="mb-1.5 p-0 text-sm font-semibold">Who can see this person and their presents</legend>
      {R('all', 'Everyone on this list', !!sel)}
      {opts.length > 0 && R('hide', 'Hidden from', false, <select aria-label="Who to hide them from" value={hide} disabled={!!sel} onChange={e => { setHfm(e.target.value); setVis('hide') }} className="ml-1 min-h-9 flex-1 rounded-lg border border-line bg-bg px-2 text-sm">{opts.map(u => <option key={u} value={u}>{CT.memberName(u)}</option>)}</select>)}
      {!kid && R('eyes', 'Only me', eyesOff)}
      {note && <p className="text-sm text-mute">{note}</p>}
    </fieldset></>
}
/* Profile picture (Jake, Dec 16): take or choose a photo, see it as a sticker, then Use it or Try another. Saved at once on someone already on the list, with the new person otherwise. */
function PicPick({ pic, setPic, msg }) {
  const [c, setC] = useState(''), [busy, setBusy] = useState(false), [dl, setDl] = useState(-1), [fc, setFc] = useState(null), shown = c || pic
  /* more than one face in the photo (Jake, Dec 16): show each face, the tapped one becomes the sticker */
  const which = th => new Promise(res => setFc({ th, res }))
  const pick = async ev => { const f = ev.target.files?.[0]; ev.target.value = ''; if (!f) return; setBusy(true); setDl(-1); const d = await sticker(f, setDl, which); setBusy(false); setDl(-1); setFc(null); if (d) setC(d); else if (d !== null) hint('That picture could not be read. Try another one.') }
  if (fc) return <div className="col-span-2 flex flex-col gap-2"><b className="text-sm">Which face is it?</b>
    <div className="flex flex-wrap gap-3">{fc.th.map((t, i) => <button key={i} type="button" aria-label={'Face ' + (i + 1) + ' of ' + fc.th.length + ', from the left'} className="size-16 overflow-hidden rounded-full border-2 border-line shadow" onClick={() => { setFc(null); fc.res(i) }}><img src={t} alt="" className="size-full object-cover" /></button>)}
      <button type="button" className="min-h-11 px-2 text-sm font-semibold text-mute underline" onClick={() => { setFc(null); fc.res(null) }}>Cancel</button></div></div>
  const L = 'inline-flex min-h-11 cursor-pointer items-center rounded-full border border-line px-4 text-sm font-semibold text-pine'
  return <div className="col-span-2 flex items-center gap-3">
    <span className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-full bg-card text-mute shadow-md">{shown ? <img src={shown} alt={c ? 'Sticker preview' : 'Profile picture'} className="ppic size-full object-cover" /> : <Camera size={28} aria-hidden="true" />}</span>
    <div className="flex min-w-0 flex-col gap-2"><b className="text-sm">{busy && dl >= 0 && dl < 1 ? 'Downloading the sticker maker (37 MB)' : busy ? 'Making the sticker…' : c ? 'Use this sticker?' : msg || 'Profile picture (optional)'}</b>
      {busy && dl >= 0 && dl < 1 && <div role="progressbar" aria-label="Downloading the sticker maker" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(dl * 100)} className="h-2 w-full overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-pine" style={{ width: Math.round(dl * 100) + '%' }} /></div>}
      {busy && dl >= 0 && dl < 1 && <small className="text-mute">{(dl * 37).toFixed(0)} of 37 MB. Only the first time.</small>}
      <div className="flex flex-wrap gap-2">{c ? <><Button type="button" onClick={() => { setPic(c); setC('') }}>Use it</Button><Button type="button" variant="ghost" onClick={() => setC('')}>Try another</Button></> : <>
        <label className={L}>Take a photo<input type="file" accept="image/*" capture="user" className="sr-only" disabled={busy} onChange={pick} /></label>
        <label className={L}>Choose a photo<input type="file" accept="image/*" className="sr-only" disabled={busy} onChange={pick} /></label>
        {pic && <button type="button" className="min-h-11 px-2 text-sm font-semibold text-mute underline" onClick={() => setPic('')}>Remove picture</button>}</>}</div></div></div>
}
/* the server lets you remove a person you added, or anyone if you're a parent on a family list (testers, Dec 24: a kid's
   Remove said Removed and did nothing) */
const mayRemove = p => { const C = window.CT, l = C?.list?.(); return !C || p.by === C.me() || (l?.kind === 'family' && l?.me === 'parent') }
function PersonDlg({ pid, S, close }) {
  const p = pid ? S.people.find(x => x.id === pid) : null, z = p?.sizes || {}, [e, setE] = useState(''), [nm, setNm] = useState(''), [pic, setPic] = useState(''), [pmsg, setPmsg] = useState('')
  useEffect(() => { setNm(p?.name || ''); setPic(p?.pic || ''); setPmsg('') }, [pid])
  /* closing with changes asks first (testers, Dec 24: the X threw away what was typed) */
  const fref = useRef(null), init = useRef(null), ser = () => fref.current ? JSON.stringify([...new FormData(fref.current)]) : ''
  useEffect(() => { init.current = null; const t = setTimeout(() => { init.current = ser() }, 0); return () => clearTimeout(t) }, [pid])
  const shut = () => { if (init.current == null || ser() === init.current) return close()
    ask({ title: 'Save your changes?', body: 'You changed some details and haven\'t saved them.', yes: 'Save', alt: 'Discard', pair: true }).then(v => { if (v === true) fref.current?.requestSubmit(); else if (v === 'alt') close() }) }
  /* Jake, Dec 16: on someone already on the list, Use it and Remove picture save at once, so the picture stays even if the form is closed without Save */
  const keepPic = v => { setPic(v); if (pid && mutate(s => { const x = s.people.find(x => x.id === pid); if (x) { if (v) x.pic = v; else delete x.pic } })) setPmsg(v ? 'Picture saved' : 'Picture removed') }
  const sub = ev => { ev.preventDefault(); const v = Object.fromEntries([...new FormData(ev.target)].map(([k, x]) => [k, String(x).trim()])), lim = num(v.lim)
    const f = ev.target; if (!v.name) return badField(f, 'name', setE, 'Type a name for this person.')
    /* a month with no day was dropped after saying Saved (testers, Dec 24) */
    if (v.bd_half) return setE('Pick the day of the birthday too, or set the month back to Month.'); if (Number.isNaN(lim)) return badField(f, 'lim', setE, 'Type the spending limit as a number, like 200.')
    /* Site only (restored Dec 12): link to a member's account and who can see this person. A linked person is always hidden from that account. */
    const cl = !!(window.CT && !fam), mem = cl ? v.member || '' : '', vis = !cl ? 'all' : mem && v.vis !== 'eyes' ? 'hide' : v.vis || 'all', hf = vis === 'hide' ? [mem || v.hfm].filter(Boolean) : []
    if (vis === 'hide' && !hf.length) return setE('Pick who to hide them from.')
    if (vis === 'all' && S.people.some(x => x.id !== pid && !x.pv && !(x.hf && x.hf.length) && x.name.toLowerCase() === v.name.toLowerCase())) return badField(f, 'name', setE, 'That name is already on your list. Add a last initial, like Sam R.')
    const twin = mem && mem !== p?.member && S.people.find(x => x.id !== pid && x.member === mem); if (twin) return setE('That account is already ' + twin.name + ' on this list.')
    const setV = x => { x.pv = vis === 'eyes'; if (hf.length) x.hf = hf; else delete x.hf; if (mem && mem === p?.member) x.member = mem; else delete x.member }
    const grp = GRPS.includes(v.grp) ? v.grp : 'family', sizes = { shirt: v.shirt, pants: v.pants, shoe: v.shoe, other: v.other }
    mutate(s => { if (pid) { const x = s.people.find(x => x.id === pid); Object.assign(x, { name: v.name, age: v.age, sizes, note: v.note, grp }); if (pic) x.pic = pic; else delete x.pic; if (bdOk(v.bd)) x.bd = v.bd; else delete x.bd; if (fam) x.pv = v.pv === 'on'; if (cl) setV(x); if (lim != null) x.lim = lim; else delete x.lim }
      else { const np = { id: nid('p'), name: v.name, age: v.age, sizes, note: v.note, grp, ...(pic ? { pic } : {}), ...(bdOk(v.bd) ? { bd: v.bd } : {}), ...(lim != null ? { lim } : {}), ...(fam && v.pv === 'on' ? { pv: true } : {}) }; if (cl) setV(np); s.people.push(np) } }, pid ? 'Saved' : 'Added ' + v.name)
    setE(''); close() }
  const del = () => { mutate(s => { s.people = s.people.filter(x => x.id !== pid); for (const it of Object.values(s.items)) { it.for = it.for.filter(x => x !== pid); delete it.got[pid] } }, 'Removed ' + p.name + '; their presents moved to Assign'); close() }
  return <Dialog open={pid !== null} onOpenChange={o => !o && shut()} title={p ? 'Edit ' + p.name : 'Add a person'}>
    <form ref={fref} key={pid} onSubmit={sub} noValidate className="grid grid-cols-2 gap-3">
      <PicPick pic={pic} setPic={keepPic} msg={pmsg} />
      <Field label="Name"><Input name="name" maxLength={40} defaultValue={p?.name} autoComplete="off" onInput={ev => setNm(ev.target.value)} /></Field>
      <Field label="Age (optional)"><Input name="age" maxLength={12} inputMode="numeric" defaultValue={p?.age} autoComplete="off" /></Field>
      <Field label="Birthday (optional)" className="col-span-2"><Bday name="bd" value={p?.bd} /></Field>
      <Field label="Shirt size"><Input name="shirt" maxLength={20} defaultValue={z.shirt} placeholder="M" /></Field>
      <Field label="Pants (waist x length)"><Input name="pants" maxLength={20} defaultValue={z.pants} placeholder="32x30" /></Field>
      <Field label="Shoe size"><Input name="shoe" maxLength={20} defaultValue={z.shoe} placeholder="10.5" /></Field>
      <Field label="Other (ring, hat…)"><Input name="other" maxLength={60} defaultValue={z.other} /></Field>
      <Field label="Note" className="col-span-2"><Input name="note" maxLength={400} defaultValue={p?.note} /></Field>
      <Field label="Group"><select name="grp" defaultValue={p?.grp || 'family'} className="min-h-11 rounded-lg border border-line bg-bg px-3 text-base font-normal">{GRPS.map(g => <option key={g} value={g}>{GRPN[g]}</option>)}</select></Field>
      <Field label="Spending limit ($)"><Input name="lim" inputMode="decimal" defaultValue={p?.lim ?? ''} placeholder="200" /></Field>
      {window.CT && !fam && pid !== null && <Who key={pid} p={p} nm={nm} S={S} />}
      {fam && <label className="col-span-2 flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="pv" defaultChecked={p?.pv} className="size-5 accent-pine" />Only me: this person and their presents stay in your own part of the list</label>}
      <div className="col-span-2 flex flex-wrap items-center gap-2"><Button type="submit">{p ? 'Save' : 'Add person'}</Button>{p && mayRemove(p) && <Button variant="ghost" onClick={del}>Remove person</Button>}<Stuck msg={e} /></div>
    </form></Dialog>
}
