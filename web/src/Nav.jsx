/* Search, the section tabs, and Review my list (totals per person, copy as text, start over). */
import { useState, useRef } from 'react'
import { Plus, Search } from './icons'
import { Button, cn } from './components/ui'
import { mutate, toast, shared, me } from './store'
import { PM, allRows, rowsFor, vf, tally, money, paid, https, sizeLine, live } from './model'
import { norm, openAdd } from './Add'
import { reveal } from './List'
import { ask } from './ask'

const W = 'mx-auto w-[min(760px,calc(100%-24px))]', smooth = () => matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth'
export const secName = (s, pm, myP) => s === myP ? 'My wishes' : s === '_shared' ? 'Gifts for everyone' : s === '_none' ? 'Assign to a person' : pm[s]?.name || 'Someone'
/* Open the section (and its folds), then scroll to it; an item gets a short highlight. */
export function jump(id, sec, openSec, r) { if (window.ctClean?.(id)) return; if (sec) { openSec(sec); reveal(sec, r) }
  /* 350ms: the folds have opened and a phone's keyboard has closed, so the page has stopped moving */
  setTimeout(() => { const el = document.getElementById(id); if (!el) return; el.scrollIntoView({ behavior: smooth(), block: id.startsWith('it-') ? 'center' : 'start' }); if (id.startsWith('it-')) { el.classList.add('ring-2', 'ring-gold'); setTimeout(() => el.classList.remove('ring-2', 'ring-gold'), 2500) } }, 350) }

export function SearchBar({ S, openSec, def, ro }) {
  const [t, setT] = useState(''), [hi, setHi] = useState(-1), [show, setShow] = useState(false), pm = PM(S), q = norm(t), words = q.split(' ')
  const hits = []
  if (q) { for (const p of S.people) if (norm(p.name).startsWith(q)) hits.push({ l: p.name, s: 'Jump to list', go: () => jump('sec-' + p.id, p.id, openSec) })
    for (const { it, key } of allRows(S, pm)) { const g = it.got[key], hay = ' ' + norm([it.name, it.brand, it.color, it.store, g?.what].join(' '))
      if (words.every(w => hay.includes(' ' + w))) { const f = vf(it, pm), sec = key !== '_' ? key : f.length === 1 ? f[0] : f.length > 1 ? '_shared' : '_none'; hits.push({ l: g?.what || it.name, s: secName(sec, pm) + (g ? ' · bought' : ''), go: () => jump(`it-${it.id}-${key}`, sec, openSec, { it, key }) }) } } }
  const H = hits.slice(0, 12), go = i => { const h = H[i]; if (!h) return; setShow(false); document.activeElement?.blur(); h.go() }
  /* Dec 11 (Jake, iPhone): tapping a suggestion did nothing. iPhone doesn't focus a tapped button, so the box lost focus to nothing
     and the list closed before the tap landed. Now a press on the list keeps focus in the box, and losing focus closes the list a beat later. */
  return <div className={cn(W, 'relative mt-3')} role="search" onBlur={e => { const box = e.currentTarget; if (!box.contains(e.relatedTarget)) setTimeout(() => { if (!box.contains(document.activeElement)) setShow(false) }, 250) }}>
    <div className="flex gap-2"><label className="relative flex-1"><Search size={18} className="absolute left-3 top-3 text-mute" />
      <input id="q" type="search" value={t} placeholder="Jump to a present or person" aria-label="Jump to a present or person" autoComplete="off" aria-controls="qres"
        onChange={e => { setT(e.target.value); setHi(-1); setShow(true) }} onFocus={() => setShow(true)}
        onKeyDown={e => { if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && H.length) { e.preventDefault(); setHi(h => (h + (e.key === 'ArrowDown' ? 1 : -1) + H.length) % H.length) } else if (e.key === 'Enter') { e.preventDefault(); go(hi < 0 ? 0 : hi) } else if (e.key === 'Escape') { setT(''); setShow(false) } }}
        className="min-h-11 w-full rounded-full border border-line bg-card pl-9 pr-3 text-base" /></label>
      {!ro && <Button id="qadd" size="default" onClick={() => openAdd(def)}><Plus size={18} />Add</Button>}</div>
    {show && q && <ul id="qres" onPointerDown={e => e.preventDefault()} onMouseDown={e => e.preventDefault()} className="absolute inset-x-0 top-12 z-20 max-h-80 overflow-y-auto rounded-xl border border-line bg-bg p-1 shadow-xl">
      {H.length ? H.map((h, i) => <li key={i}><button type="button" onClick={() => go(i)} className={cn('flex w-full flex-col rounded-lg px-3 py-2 text-left', i === hi && 'bg-card')}><span className="font-semibold">{h.l}</span><small className="text-mute">{h.s}</small></button></li>)
        : <li className="px-3 py-2 text-mute">No present or person matches.</li>}</ul>}
  </div>
}

/* Jake (Dec 14-15): Shop searches only what's left to buy for the person whose tab you tapped; All, or no tab yet, searches everyone's. */
let DSEC = null; export const dSec = () => DSEC
export function Tabs({ S, secs, myP, openSec, onPerson, empty, ro, bd, need }) {
  const [, setSel] = useState(DSEC), pick = s => { DSEC = s; setSel(s) }
  if (DSEC && !secs.includes(DSEC)) DSEC = null
  const pm = PM(S), a = 'shrink-0 whitespace-nowrap rounded-full border border-line bg-card px-3 py-1.5 text-sm font-semibold', on = 'border-pine bg-pine text-white'
  return <nav id="tabs" aria-label="Sections" className={cn(W, 'no-bar mt-3 flex gap-2 overflow-x-auto')}>
    {!ro && !bd && S.people.length > 0 && <a href="#" className={cn(a, 'border-dashed text-pine')} onClick={e => { e.preventDefault(); onPerson('') }}>+ Add someone else?</a>}
    {need && <a href="#need" className={cn(a, 'border-gold')} onClick={e => { e.preventDefault(); const d = document.getElementById('need'); if (d) { d.open = true; d.scrollIntoView({ block: 'start', behavior: 'smooth' }) } }}>Needs you</a>}
    {secs.length > 1 && <a href="#tabs" className={cn(a, !DSEC && on)} aria-current={!DSEC ? 'true' : undefined} onClick={e => { e.preventDefault(); pick(null) }}>All</a>}
    {secs.map(s => <a key={s} href={'#sec-' + s} className={cn(a, DSEC === s && on)} aria-current={DSEC === s ? 'true' : undefined} onClick={e => { e.preventDefault(); pick(s); jump('sec-' + s, s, openSec) }}>{pm[s]?.pic && <img src={pm[s].pic} alt="" className="ppic -my-1 mr-1.5 inline-block size-6 rounded-full align-middle" />}{s === '_shared' ? 'Everyone' : s === '_none' ? 'Assign' : secName(s, pm, myP)}</a>)}
    {!empty && <a href="#review" className={a} onClick={e => { e.preventDefault(); jump('review', null, openSec) }}>Review</a>}</nav>
}

const RvRow = ({ who, x, l, over, b }) => <li data-who={who} data-will={x.will} className={cn('border-t border-line py-2', b && 'font-bold')}>
  <div className="flex items-baseline justify-between gap-3"><span className={cn('min-w-0 break-words', !b && 'font-semibold')}>{who}</span><span className="shrink-0 whitespace-nowrap tabular-nums">{money(x.spent)} spent</span></div>
  <p className="flex flex-wrap gap-x-1.5 text-xs font-normal text-mute tabular-nums"><span className="whitespace-nowrap">{x.got} of {x.will} bought</span><span className="whitespace-nowrap">· {money(x.plan)} to buy</span>{l && <span className={cn('whitespace-nowrap', over && 'font-semibold text-cran')}>· {l}</span>}</p></li>
export function ReviewBox({ S, secs, myP, openSec }) {
  const pm = PM(S), [msg, setMsg] = useState(''), [txt, setTxt] = useState('')
  if (!live(S).length && !S.people.length) return null
  const solo = it => vf(it, pm).join() === myP
  const rows = secs.map(s => { const r = rowsFor(S, s, pm).filter(r => s !== myP || !solo(r.it)); if (s === myP && !r.length) return null; const x = tally(r), p = pm[s], t = x.spent + x.plan
    return [s, x, p && p.lim != null ? (t > p.lim ? money(t - p.lim) + ' over' : money(p.lim - t) + ' left') : '', p && p.lim != null && t > p.lim] }).filter(Boolean)
  const all = allRows(S, pm).filter(r => !solo(r.it)), t = tally(all), noPrice = all.filter(r => !r.it.got[r.key] && r.it.price == null)
  const copy = async () => { const s = secs.map(s => { const rs = rowsFor(S, s, pm), p = pm[s]
      return secName(s, pm, myP) + ':' + (p && sizeLine(p) ? '\n(' + sizeLine(p) + ')' : '') + '\n' + rs.map(({ it, key }) => { const g = it.got[key], pr = g ? paid(it, key) : it.price
        return '- ' + (g ? '[bought] ' : it.d === 'wont' ? '[still considering] ' : '') + [it.brand, it.name].filter(Boolean).join(' ') + (it.color ? ', ' + it.color : '') + (it.size ? ' size ' + it.size : '') + (pr != null ? ' ' + money(pr) : '') + (it.store ? ' (' + it.store + ')' : '') + (https(it.url) ? ' ' + it.url : '') }).join('\n') }).join('\n\n')
    try { await navigator.clipboard.writeText(s); setMsg('Copied.') } catch (e) { setTxt(s) } }
  return <section id="review" className={cn(W, 'mb-3 rounded-2xl border border-line bg-bg p-3')}>
    <h2 className="mb-2 font-display text-xl font-extrabold text-head">Review my list</h2>
    {/* One row per person (Jake, Dec 18: the 5-column table wrapped numbers on a phone): name and spent, then a small line of the rest. */}
    <ul className="text-sm">{rows.map(([s, x, l, over]) => <RvRow key={s} who={secName(s, pm, myP)} x={x} l={l} over={over} />)}
      <RvRow who="Everyone" x={t} b /></ul>
    {noPrice.length > 0 && <p className="mt-2 text-sm text-mute">{noPrice.length} present{noPrice.length === 1 ? ' has' : 's have'} no price yet: {noPrice.slice(0, 12).map((r, i) => { const f = vf(r.it, pm), sec = r.key !== '_' ? r.key : f.length === 1 ? f[0] : f.length > 1 ? '_shared' : '_none'
      return <span key={i}>{i ? ', ' : ''}<button type="button" className="text-pine underline" onClick={() => jump(`it-${r.it.id}-${r.key}`, sec, openSec, r)}>{r.it.name}</button></span> })}{noPrice.length > 12 ? '…' : ''}</p>}
    <div className="mt-3 flex flex-wrap items-center gap-2"><Button onClick={copy}>Copy list as text</Button><Button variant="ghost" className="text-bad" onClick={() => startOver(S)}>Clear my presents from this list</Button><span role="status" className="text-sm text-mute">{msg}</span></div>
    {txt && <><p className="mt-2 font-bold">Your list as text</p><p className="text-sm text-mute">Copying was blocked. Select all of this and copy it.</p><textarea readOnly value={txt} rows={8} className="w-full rounded-lg border border-line p-2 text-sm" /></>}
  </section>
}
export function startOver(S) {
  const all = Object.entries(S.items).filter(([, i]) => !i.gone), CT = shared() ? window.CT : null, ids = all.filter(([id, i]) => CT?.mayClear ? CT.mayClear(id) : i.mine !== false).map(([id]) => id), others = all.length - ids.length
  const nm = CT?.listName?.() || 'this list', n = ids.length, pl = k => k === 1 ? 'present' : 'presents'
  if (!n) return toast(others ? "You haven't added any presents here, so there's nothing of yours to remove. Presents other people added stay." : 'There are no presents to remove.')
  ask({ title: 'Clear your presents from this list?', body: `This removes the ${n} ${pl(n)} you added to ${nm}.${others ? ` The ${others} ${pl(others)} other people added stay.` : ''} People, sizes and settings stay too. You can bring any of them back from Removed.`, yes: `Remove ${n} ${pl(n)}`, danger: true })
    .then(ok => { if (ok !== true) return; const t = Date.now(); mutate(x => { for (const id of ids) if (x.items[id] && !x.items[id].gone) { x.items[id].gone = t; x.items[id].gb = me() } }, `Removed ${n} ${pl(n)}. Put any back from Removed.`) })
}
