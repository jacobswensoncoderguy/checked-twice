import { useState, useSyncExternalStore } from 'react'
import { say, Stuck, badField } from './oops'
import { motion, AnimatePresence } from 'motion/react'
import { ChevronDown, Star, Trash2, ArrowDownWideNarrow, Plus, Info, Receipt, ImagePlus, Camera, Link2, ClipboardList, Search, Pin, Shirt, Footprints, Droplet, Headphones, Dumbbell, Watch, Puzzle, BookOpen, CreditCard, House, Tag, Gift } from './icons'
import { Button, Switch, Popover, PopoverTrigger, PopoverContent, Field, Input, cn } from './components/ui'
import { ask, showPic, closeAsk, Pic } from './ask'
import { Swipe } from './swipe'
import { EveryoneFields, everyoneOf } from './everyone'
import { moveIt } from './Move'
import { pickPhotos, openPaste, openAdd } from './Add'
import { buyIt, By, Prog, willIt } from './Clean'
import { copyRc, useAI, usePhoto, phOf, canPhoto, addPhoto, dropPhoto, saveRc, getRc, bestPrice, busyPrice, offers, offerAt, priceLink, shopLinks, readAI, askClaude, asked, watchIt, watching, useDrop, linkPage, notePrice, takeLink, sameLink, simOf, tryName } from './services'
import { mutate, toast, me, shared, fam, clOf, getS, useApp } from './store'
import { askText, FX } from './fam.js'
import { TAGS, SORTS, GRPN, money, num, str, https, nid, fixI, vf, paid, sizeLine, whoLabel, nameOf, grouped, grpOf, az, ab, rowsFor, PM, TYPES, typeOf, tally, pasteBuy, bdLabel } from './model'

/* The sort is remembered per device (same key as before). Open groups are not: every group starts folded on each visit (Jake, Dec 11). */
const mem = (key, init) => { let v = init; if (key) try { v = JSON.parse(localStorage.getItem(key)) ?? init } catch (e) { } const subs = new Set()
  return { get: () => v, use: () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => v), set: n => { v = n; if (key) try { localStorage.setItem(key, JSON.stringify(n)) } catch (e) { } subs.forEach(f => f()) } } }
const sortM = mem('ct.sort.v2', 'type'), openM = mem(null, []), actM = mem(null, '') /* the one category group being worked in (Jake, Dec 11) */
const unfold = id => { const o = openM.get(); if (id && !o.includes(id)) openM.set([...o, id]) }
/* open the group a present sits in, so a jump or a move lands where it can be seen */
export const reveal = (sec, r) => { if (!r) return; const m = sortM.get(); unfold(r.it.got[r.key] ? sec + '|done' : m === 'price' ? '' : sec + '|' + m + '|' + grpOf(m, r)) }
const open = {} /* forms open, by key, kept across renders */

const H = { initial: { height: 0, opacity: 0 }, animate: { height: 'auto', opacity: 1 }, exit: { height: 0, opacity: 0 }, transition: { duration: .18 } }
export function Fold({ id, label, n, children, className, hl }) {
  const op = openM.use(), act = actM.use(), c = !op.includes(id)
  const tog = () => { const o = openM.get(), was = o.includes(id); openM.set(was ? o.filter(x => x !== id) : [...o, id]); if (hl) actM.set(was ? (actM.get() === id ? '' : actM.get()) : id) }
  return <div className={cn(className, hl && 'rounded-lg px-1 transition-colors', hl && !c && act === id && 'vact bg-act ring-1 ring-gold/50')}>
    <button type="button" onClick={tog} data-nav aria-expanded={!c} className="flex min-h-9 w-full items-center gap-1.5 text-left text-[15px] font-extrabold text-ink">
      <ChevronDown size={18} strokeWidth={2.5} className={cn('transition-transform', c && '-rotate-90')} /><span>{label}</span><span className="text-sm font-semibold text-mute">{n}</span></button>
    <AnimatePresence initial={false}>{!c && <motion.div {...H} className="overflow-hidden">{children}</motion.div>}</AnimatePresence>
  </div>
}
function SortBtn() {
  const m = sortM.use(), [o, setO] = useState(false)
  return <Popover open={o} onOpenChange={setO}>
    <PopoverTrigger asChild><Button variant="ghost" size="icon" aria-label="Sort presents" title="Sort"><ArrowDownWideNarrow size={20} /></Button></PopoverTrigger>
    <PopoverContent><p className="px-2 pb-1 text-xs font-bold uppercase tracking-wide text-mute">A to Z, then by</p>
      {Object.entries(SORTS).map(([k, v]) => <button key={k} type="button" aria-pressed={k === m} onClick={() => { sortM.set(k); setO(false) }}
        className={cn('flex w-full flex-col rounded-lg px-2 py-2 text-left', k === m ? 'bg-card ring-1 ring-pine' : 'hover:bg-card')}><b className="text-[15px]">{v[0]}</b><span className="text-xs text-mute">{v[1]}</span></button>)}
    </PopoverContent></Popover>
}

export const Opener = ({ k, label, children, className, solid }) => { const [o, setO] = useState(!!open[k]); const t = () => { open[k] = !o; setO(!o) }
  return <div className={className}><button type="button" onClick={t} aria-expanded={o} className={solid ? 'inline-flex min-h-11 min-w-0 max-w-full items-center gap-1 rounded-full bg-pine px-5 text-base font-bold text-bg' : 'inline-flex min-h-9 min-w-0 max-w-full items-center gap-1 text-sm font-semibold text-pine'}>{label}<ChevronDown size={16} className={cn('shrink-0 transition-transform', o && 'rotate-180')} /></button>
    <AnimatePresence initial={false}>{o && <motion.div {...H} className="overflow-hidden"><div className="pb-1 pt-2">{children(() => { open[k] = false; setO(false) })}</div></motion.div>}</AnimatePresence></div> }

/* progress lines (ending in …) and prompts stay plain; anything else is an error with Still stuck? Tell us */
const Err = ({ e }) => !e ? null : /…$|^Check the price/.test(e) ? <span role="status" className="text-sm text-mute">{e}</span> : <Stuck msg={e} />
const vals = f => Object.fromEntries([...new FormData(f)].map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]))
/* tags sit two by two on phones, so no label is left alone on a row; one row on wider screens (reviewer, Dec 11) */
const TagSet = ({ it }) => <fieldset className="col-span-full grid grid-cols-2 gap-x-3 text-sm sm:flex sm:flex-wrap"><legend className="sr-only">Tags</legend>
  <label className="flex min-h-9 items-center gap-1"><input type="checkbox" name="star" defaultChecked={it?.star} className="size-4 accent-pine" />Favorite</label>
  {TAGS.map(t => <label key={t[0]} className="flex min-h-9 items-center gap-1"><input type="checkbox" name={'tag:' + t[0]} defaultChecked={it?.tags.includes(t[0])} className="size-4 accent-pine" />{t[1]}</label>)}</fieldset>
const tagVals = v => ({ star: v.star === 'on', tags: TAGS.filter(t => v['tag:' + t[0]] === 'on').map(t => t[0]) })
/* two columns on phones too, so short fields pair up and forms fit on fewer screens (Jake, Dec 11) */
const grid = 'grid grid-cols-2 gap-2'

/* Completed purchase (Jake, Dec 11): confirm saves it, with what you paid including shipping and tax, and a receipt photo if you like.
   From I bought it here it starts filled in with that store's price and link. */
/* I bought it here on the price page (Gift List, Boys' list) copies "Store · $12.34 · link"; pasting that into Store fills Store and Price. */
function BuyForm({ it, k, g, done }) {
  const [e, setE] = useState(''), [busy, setBusy] = useState(false)
  const sub = async ev => { ev.preventDefault(); const f = ev.target, v = vals(f), price = num(v.price)
    if (!v.what) return badField(f, 'what', setE, 'Type what you bought.'); if (Number.isNaN(price)) return badField(f, 'price', setE, 'Type the price as a number, like 24.99.'); if (price === null) return badField(f, 'price', setE, 'Type the price you paid. Type 0 if it was free.')
    const file = f.elements.rc?.files?.[0]; let rc = !!it.got[k]?.rc
    if (file) { setBusy(true); setE('Saving photo…'); try { await saveRc(it.id, k, file); rc = true; setE('') } catch (x) { setBusy(false); return setE(say(x, 'save that photo') + ' Or take the photo off and tap Save.') } }
    done(); mutate(s => { const x = s.items[it.id]; if (!x) return; x.got[k] = { price, store: v.store.slice(0, 80), what: v.what === x.name ? '' : v.what.slice(0, 140), at: Date.now(), rc } }, 'Saved') }
  return <form onSubmit={sub} noValidate className={grid}>
    <Field label="What you bought" className="col-span-full"><Input name="what" maxLength={140} defaultValue={g.what || it.name} /></Field>
    <Field label="Store"><Input name="store" maxLength={80} defaultValue={g.store} autoComplete="off" onPaste={pasteBuy} /></Field>
    <Field label="Price paid ($)" hint="Include shipping and tax"><Input name="price" inputMode="decimal" defaultValue={g.price ?? it.price ?? ''} placeholder="0.00" autoComplete="off" autoFocus /></Field>
    <Field label="Receipt photo (optional)" className="col-span-full"><input name="rc" type="file" accept="image/*" className="text-sm font-normal" /></Field>
    <div className="col-span-full flex flex-wrap items-center gap-2"><Button type="submit" disabled={busy}>Save</Button><Err e={e} /></div>
  </form>
}
function EditForm({ it, done, shut }) {
  const [e, setE] = useState('')
  const sub = ev => { ev.preventDefault(); const f = ev.target, v = vals(f), price = num(v.price)
    if (!v.name) return badField(f, 'name', setE, 'Type a name for the present.'); if (Number.isNaN(price)) return badField(f, 'price', setE, 'Type the price as a number, like 24.99.'); if (v.url && !https(v.url)) return badField(f, 'url', setE, 'The link has to start with https://. Copy it from the store page, or leave it empty.')
    /* a link just added keeps Details open, so its Open link shows right away */ if (shut || !(https(v.url) && !https(it.url))) done(); mutate(s => { const x = s.items[it.id]; Object.assign(x, { name: v.name.slice(0, 140), brand: v.brand.slice(0, 60), color: v.color.slice(0, 40), price, store: v.store.slice(0, 80), url: v.url, note: v.note.slice(0, 400), ...tagVals(v) })
      if (fam) x.pv = v.mine === 'on'; if (v.who) { x.pv = v.who === 'me'; x.hx = v.who.startsWith('x:') ? [v.who.slice(2)] : [] } }, 'Saved') }
  const CT = window.CT, kid = CT?.kid?.(), who = shared() && it.mine && CT
  return <form onSubmit={sub} noValidate className={grid}>
    <Field label="Present" className="col-span-full"><Input name="name" maxLength={140} defaultValue={it.name} /></Field>
    <Field label="Brand or model"><Input name="brand" maxLength={60} defaultValue={it.brand} autoComplete="off" /></Field>
    <Field label="Color"><Input name="color" maxLength={40} defaultValue={it.color} autoComplete="off" /></Field>
    <Field label="Price ($)"><Input name="price" inputMode="decimal" defaultValue={it.price ?? ''} placeholder="0.00" autoComplete="off" /></Field>
    <Field label="Store"><Input name="store" maxLength={80} defaultValue={it.store} autoComplete="off" /></Field>
    <Field label="Link" className="col-span-full"><Input name="url" type="url" inputMode="url" defaultValue={it.url} placeholder="https://" autoComplete="off" /></Field>
    <Field label="Notes" className="col-span-full"><Input name="note" maxLength={400} defaultValue={it.note} autoComplete="off" /></Field>
    <TagSet it={it} />
    {fam && <label className="col-span-full flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="mine" defaultChecked={it.pv} className="size-5 accent-pine" />Only for my eyes (nobody else who opens this list sees it)</label>}
    {who && <Field label="Who can see this present" className="col-span-full" hint={kid ? 'Parents on this list can see everything you add. To keep a present a surprise for one parent, pick Hidden from them.' : ''}>
      <select name="who" defaultValue={it.pv ? 'me' : it.hx[0] ? 'x:' + it.hx[0] : 'all'} className="min-h-11 rounded-lg border border-line bg-bg px-3 text-base font-normal"><option value="all">Everyone on this list</option>
        {[...new Set([...CT.mem().map(m => m.id), ...it.hx])].map(u => <option key={u} value={'x:' + u}>Hidden from {CT.memberName(u)}</option>)}{!kid && <option value="me">Only me</option>}</select></Field>}
    <div className="col-span-full flex items-center gap-2"><Button type="submit">Save</Button><Err e={e} /></div>
  </form>
}
/* Edit a wrapped or bought present (Jake, Dec 15: "Need the option to edit it after it's been wrapped or bought"): the same edit form as an unbought present,
   and on the Clean page, where the bought details aren't shown, what you bought, the price paid and the receipt too. */
export const editIt = (it, k, buy) => ask({ title: 'Edit', body: it.name, node: <EditBody id={it.id} k={k} buy={buy} /> })
function EditBody({ id, k, buy }) {
  useApp(); const it = getS().items[id], g = it?.got[k]
  if (!it) return <p className="text-sm">That present changed. Have another look.</p>
  return <div className="flex flex-col gap-2">{buy && g && <><h3 className="text-sm font-bold">What you bought</h3><BuyForm it={it} k={k} g={g} done={closeAsk} /><h3 className="mt-2 text-sm font-bold">The present</h3></>}
    <h3 className="text-sm font-bold">Who it's for</h3><ForPick it={it} k={k} S={getS()} pm={PM(getS())} />
    <EditForm it={it} done={closeAsk} shut /></div>
}
/* who it's for, and Shared or Each gets one when it's for two or more */
function ForPick({ it, k, S, pm }) {
  const f = vf(it, pm)
  const tog = (id, on) => { const set = new Set(f); on ? set.add(id) : set.delete(id); if (!set.size) return toast('Pick at least one person. To clear it, delete the present.')
    const nf = S.people.map(p => p.id).filter(x => set.has(x))
    mutate(s => { const x = s.items[it.id]; x.for = nf; for (const g of Object.keys(x.got)) if (g !== '_' && !x.for.includes(g)) delete x.got[g]
      if ((x.for.length < 2 || x.mode !== 'each') && !x.got._) { const g = Object.keys(x.got)[0]; if (g) { x.got._ = x.got[g]; delete x.got[g] } } }, 'For: ' + whoLabel(nf, it.mode, pm)) }
  /* Each gets one (Dec 16): a bought shared present becomes bought for everyone it's for, each with its receipt */
  const mode = m => { mutate(s => { const x = s.items[it.id]; x.mode = m
    if (m === 'shared') { const g = Object.keys(x.got).find(g => g !== '_'); if (g && !x.got._) x.got._ = x.got[g]; for (const g2 of Object.keys(x.got)) if (g2 !== '_') delete x.got[g2] } else if (x.got._) { const g = x.got._; delete x.got._; for (const id of f) x.got[id] = { ...g } } })
    if (m === 'each' && it.got._?.rc) for (const id of f) copyRc(it.id, '_', id)() }
  return <div className="flex flex-col gap-2">
    <div className="flex flex-wrap gap-x-4">{S.people.map(p => <label key={p.id} className="flex min-h-9 items-center gap-1.5"><input type="checkbox" className="size-4 accent-pine" checked={f.includes(p.id)} onChange={e => tog(p.id, e.target.checked)} />{p.name}</label>)}</div>
    {f.length > 1 && <div className="flex flex-wrap gap-x-4">{[['shared', 'Shared: one, counted once'], ['each', 'Each gets one']].map(([m, l]) => <label key={m} className="flex min-h-9 items-center gap-1.5"><input type="radio" className="size-4 accent-pine" checked={(it.mode === 'each') === (m === 'each')} onChange={() => mode(m)} />{l}</label>)}</div>}
  </div>
}
const removeIt = (it, k, pm) => { const nm = it.got[k]?.what || it.name, one = it.mode === 'each' && k !== '_' && vf(it, pm).length > 1
  ask({ title: 'Remove this present?', body: one ? `${nm} comes off ${pm[k]?.name || 'this person'}'s list.` : `${nm} moves to Removed at the bottom of the page. You can put it back or delete it forever there.`, yes: 'Remove', danger: true })
    .then(ok => ok && mutate(s => { const x = s.items[it.id]; if (!x) return; if (one) { x.for = x.for.filter(y => y !== k); delete x.got[k] } else { x.gone = Date.now(); x.gb = me() } }, 'Removed: ' + nm)) }
const TrashB = ({ it, k, pm, nm }) => <button type="button" onClick={() => removeIt(it, k, pm)} aria-label={'Remove ' + nm} title="Remove" className="absolute right-1.5 top-1.5 grid size-9 place-items-center rounded-lg text-mute hover:text-bad"><Trash2 size={19} /></button>
const StarB = ({ it }) => <button type="button" aria-pressed={it.star} aria-label={'Favorite: ' + it.name} onClick={() => mutate(s => { s.items[it.id].star = !s.items[it.id].star })} className={cn('-my-1 grid size-8 shrink-0 place-items-center', it.star ? 'text-gold' : 'text-mute/60')}><Star size={18} fill={it.star ? 'currentColor' : 'none'} strokeWidth={2} /></button>
const Tags = ({ it }) => { const l = [...(it.star ? [['star', 'Favorite']] : []), ...TAGS.filter(t => it.tags.includes(t[0]))]
  return l.map(t => <span key={t[0]} className="rounded-full bg-gold/20 px-2 py-0.5 text-xs font-semibold text-ink">{t[1]}</span>) }

/* Category (Jake, Dec 11): its own chip under the present's name. Pick another and the card moves to that group, with Undo. */
const CI = { Clothes: Shirt, Shoes: Footprints, 'Personal care': Droplet, Electronics: Headphones, 'Sports and outdoors': Dumbbell, Accessories: Watch, 'Toys and games': Puzzle, 'Books and media': BookOpen, 'Gift cards': CreditCard, Home: House }
const Ico = ({ c, size = 15 }) => { const I = CI[c] || Tag; return <I size={size} className="shrink-0" aria-hidden="true" /> }
function CatChip({ it, k, sec, S }) {
  const [o, setO] = useState(false), [nw, setNw] = useState(null), cur = typeOf(it)
  const all = [...TYPES, ...[...new Set(Object.values(S.items).map(x => x.cat).filter(c => c && !TYPES.includes(c)))].sort(ab)]
  const pick = raw => { const c = String(raw || '').trim().replace(/\s+/g, ' ').slice(0, 30); setO(false); setNw(null); if (!c || c === it.cat) return
    if (!mutate(s => { const x = s.items[it.id]; if (x) x.cat = c /* a hand pick is always kept, even when it matches the guess, so a later rename can't re-sort it */ }, 'Moved to ' + c)) return
    const x = getS().items[it.id]; if (x) reveal(sec, { it: x, key: k })
    setTimeout(() => { const el = document.getElementById(`it-${it.id}-${k}`); if (!el) return; el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth', block: 'center' }); el.classList.add('ring-2', 'ring-gold'); setTimeout(() => el.classList.remove('ring-2', 'ring-gold'), 2000) }, 250) }
  return <Popover open={o} onOpenChange={v => { setO(v); if (!v) setNw(null) }}>
    <PopoverTrigger asChild><button type="button" aria-label={'Category: ' + cur + '. Change category'} className="inline-flex min-h-8 items-center gap-1 rounded-full border border-line bg-bg px-2.5 text-xs font-semibold text-ink"><Ico c={cur} />{cur}<ChevronDown size={14} className="shrink-0 text-mute" aria-hidden="true" /></button></PopoverTrigger>
    <PopoverContent className="w-72"><p className="px-1 pb-2 text-xs font-bold uppercase tracking-wide text-mute">Move to category</p>
      <div className="flex flex-wrap gap-1.5">{all.map(c => <button key={c} type="button" aria-pressed={c === cur} onClick={() => pick(c)} className={cn('inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold', c === cur ? 'border-pine bg-pine text-bg' : 'border-line bg-bg text-ink hover:bg-card')}><Ico c={c} />{c}</button>)}</div>
      {nw === null ? <button type="button" onClick={() => setNw('')} className="mt-2 inline-flex min-h-9 items-center gap-1 px-1 text-sm font-semibold text-pine"><Plus size={16} />New category</button>
        : <form className="mt-2 flex gap-2" onSubmit={e => { e.preventDefault(); pick(nw) }}><Input autoFocus value={nw} maxLength={30} placeholder="Name it, like Wrestling" aria-label="New category name" onChange={e => setNw(e.target.value)} /><Button type="submit" size="sm" disabled={!nw.trim()}>Move</Button></form>}
    </PopoverContent></Popover>
}

/* One photo per present: a small picture on the card. Tap it for full size, with Change photo and Remove photo there (Dec 13: off the Details row,
   so that row fits one line on a phone); Details keeps a Photo link only while there is no photo. */
const PhotoView = ({ it, src }) => <div className="flex flex-col gap-3"><Pic src={src} alt={'Photo of ' + it.name} />
  {canPhoto(it.id) && <div className="flex flex-wrap items-center gap-4 text-sm font-semibold">
    <label className="inline-flex cursor-pointer items-center gap-1 text-pine underline"><ImagePlus size={15} />Change photo<input type="file" accept="image/*" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { closeAsk(); addPhoto(it.id, f) } }} /></label>
    <button type="button" className="text-bad underline" onClick={() => { closeAsk(); dropPhoto(it.id) }}>Remove photo</button></div>}</div>
export const Thumb = ({ it, className }) => { const q = phOf(it), src = usePhoto(q)
  return q && src ? <button type="button" onClick={() => ask({ title: 'Photo', node: <PhotoView it={it} src={src} /> })} aria-label={'Photo of ' + it.name + (canPhoto(it.id) ? '. Tap to see it, change it or remove it' : '')} className={cn('vphoto float-right mb-1.5 ml-2', className)}><img alt="" src={src} className="size-16 rounded-lg bg-white object-contain" /></button> : null }
const PhotoCtl = ({ it, add }) => { const bad = usePhoto(phOf(it)) === false // a saved photo that won't load has no thumb to tap, so Details offers both
  return !canPhoto(it.id) || (add && phOf(it) && !bad) ? null : <div className="flex items-center gap-3 text-[13px]">
  <label className="inline-flex cursor-pointer items-center gap-1 font-semibold text-pine underline"><ImagePlus size={15} />{phOf(it) ? 'Change photo' : 'Photo'}<input type="file" accept="image/*" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) addPhoto(it.id, f) }} /></label>
  {phOf(it) && <button type="button" className="font-semibold text-bad underline" onClick={() => dropPhoto(it.id)}>Remove photo</button>}</div> }

/* The price line (Jake, Dec 11): Best: $X at Store with I bought it here (a store near you when the shopping search found one),
   the other prices folded away, and Add a price for one you found yourself. Best only when it beats the price saved on the present.
   On the site Find best price checks stores live; in the Claude apps it opens the site's price page with this present's details. */
const Ibh = ({ i, onBuy, wide }) => <button type="button" onClick={() => onBuy(i)} className={cn("min-h-8 whitespace-nowrap rounded-md", wide && "w-full") + " border border-pine px-2 py-1 text-center text-[11px] font-bold leading-tight text-pine"}>I bought it here</button>
const OffLink = ({ o }) => https(o.url) ? <a href={o.url} target="_blank" rel="noopener" className="font-semibold text-pine underline [overflow-wrap:anywhere]">{o.store || 'Store'}</a> : <span>{o.store || 'Store'}</span>
/* Who sells it (Jake, Dec 5: flag marketplace sellers), whether the color was shown, and stock. */
const OffTags = ({ o }) => <>{o.legit === 'marketplace' && <span className="max-w-full whitespace-nowrap rounded-md bg-gold/25 px-1.5 py-0.5 text-[11px] font-semibold leading-tight">{o.seller && o.seller !== o.store ? 'Sold by ' + o.seller : 'Marketplace seller'}</span>}
  {o.unknown && <span className="max-w-full whitespace-nowrap rounded-md bg-gold/25 px-1.5 py-0.5 text-[11px] font-semibold leading-tight">Unknown store, check before buying</span>}{o.used && <span className="max-w-full whitespace-nowrap rounded-md bg-gold/25 px-1.5 py-0.5 text-[11px] font-semibold leading-tight">May be used</span>}
  {o.warn && <span className="max-w-full whitespace-nowrap rounded-md bg-gold/25 px-1.5 py-0.5 text-[11px] font-semibold leading-tight">Unusually low, check the shop</span>}{o.likely && <span className="max-w-full whitespace-nowrap rounded-md bg-line px-1.5 py-0.5 text-[11px] font-semibold leading-tight">Color not shown</span>}{o.similar && <span className="max-w-full whitespace-nowrap rounded-md bg-gold/25 px-1.5 py-0.5 text-[11px] font-semibold leading-tight">Similar item</span>}{o.stock === false && <span className="max-w-full whitespace-nowrap rounded-md bg-bad/15 px-1.5 py-0.5 text-[11px] font-semibold leading-tight text-bad">Out of stock</span>}{o.unchecked && o.stock !== false && <span className="max-w-full whitespace-nowrap rounded-md bg-gold/25 px-1.5 py-0.5 text-[11px] font-semibold leading-tight">Couldn't check stock</span>}</>
const day = t => t ? new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' }) : ''
/* Also on a present's own page (Jake, Dec 14), so one present can be price-checked alone. I bought it here logs the purchase there. */
export const BestLine = ({ it, k }) => <PriceLine it={it} onBuy={i => { const o = offerAt(it, i); buyIt(it, k, o ? { store: str(o.store, 80), price: o.price, url: https(o.url) ? o.url : '' } : null) }} />
function PriceLine({ it, onBuy }) {
  const ai = useAI(), site = !!window.CT, busy = busyPrice(it.id), b = it.bp, c = fam ? clOf(it.id) : null
  const loc = site && window.shopMark ? window.shopMark(it.id, it.price) : ''
  /* Dec 12 rebuild: the three cheapest prices side by side, each with its store's link; the rest folded away.
     The cheapest price ever found stays on top with its date, even after Check again finds only dearer ones. */
  const { o, unsure } = offers(it), side = unsure ? [] : o.slice(0, 3), rest = unsure ? o : o.slice(3), low = b?.low, lowGone = low && !(o[0] && o[0].price <= low.price)
  const sim = simOf(b), beat = o[0] && !o[0].similar && (it.price == null || o[0].price < it.price)
  const go = site ? (ai.live && ai.on ? <Button size="sm" variant="ghost" disabled={busy} onClick={() => bestPrice(it.id, !!b?.offers)}>{busy ? 'Checking prices…' : 'Find best price'}</Button> : null)
    : <a href={priceLink(it)} target="_blank" rel="noopener" className="inline-flex min-h-9 items-center rounded-lg border border-line px-3 text-sm font-semibold text-pine">Find best price</a>
  /* Jake (Dec 14): a finished search shows green when it found a price and red when it found none. */
  /* A close match (medium confidence) shows gold, not the sure match's green (reviewer, Dec 14). */
  /* An unknown shop flagged unusually low is shown with its flag, never as a green best match (reviewer, Dec 15). */
  const res = Array.isArray(b?.offers) && !busy ? (side.length ? (sim ? 'similar' : b.conf === 'medium' ? 'close' : side[0].warn || side[0].unknown ? 'warn' : 'ok') : 'none') : ''
  return <div data-res={res || undefined} className={cn('mt-1 flex flex-col gap-1 text-sm', res && 'rounded-lg border p-2', res === 'ok' && 'border-pine bg-pine/10', (res === 'close' || res === 'warn' || res === 'similar') && 'border-gold bg-gold/10', res === 'none' && 'border-bad bg-bad/10')}>
    {res === 'close' && <div className="text-xs font-semibold">Close match: check it's the same item</div>}
    {res === 'similar' && <div className="text-xs font-semibold">No exact match. These are similar items.</div>}
    {loc && <div onClick={e => e.target.closest('[data-act=buyat]') && onBuy('loc')} dangerouslySetInnerHTML={{ __html: loc }} />}
    {lowGone && <div className="flex flex-wrap items-center gap-2"><span>Lowest found{low.at ? ' ' + day(low.at) : ''}: <b>{money(low.price)}</b> at <OffLink o={low} /></span><OffTags o={low} />{lowGone && <span className="text-xs text-mute">not in the latest check</span>}</div>}
    {side.length > 0 ? <ul className="grid grid-cols-1 gap-1.5">{side.map((x, n) => <li key={x.i} className="flex min-w-0 flex-wrap items-center gap-1.5 rounded-lg border border-line px-2 py-1.5">
      <span>{n === 0 && beat && !loc && !x.warn && 'Best: '}<b>{money(x.price)}</b> at <OffLink o={x} /></span><OffTags o={x} /><span className="ml-auto"><Ibh i={x.i} onBuy={onBuy} /></span></li>)}</ul>
      : unsure ? <div className="font-semibold text-bad">No sure match yet</div> : b && !b.offers ? <div>Exact item: {b.label || b.q}{b.model && <span className="text-mute"> (model {b.model})</span>}</div> : null}
    {b && !b.offers && <Opener k={'bpe|' + it.id} label="Earlier store search">{() => <div className="flex flex-wrap gap-x-3 gap-y-1">{shopLinks(b).map(([t, u]) => <a key={t} href={u} target="_blank" rel="noopener" className="font-semibold text-pine underline">{t}</a>)}{b.note && <p className="w-full text-mute">{b.note}</p>}</div>}</Opener>}
    {rest.length > 0 && <Opener k={'bp|' + it.id} label={`${unsure ? 'Possible matches' : 'Other prices'} (${rest.length})`}>{() => <ul className="flex flex-col gap-1.5">{rest.map(x => <li key={x.i} className="flex flex-wrap items-center gap-2"><b>{money(x.price)}</b><OffLink o={x} />
      <OffTags o={x} /><Ibh i={x.i} onBuy={onBuy} /></li>)}</ul>}</Opener>}
    {/* Dec 17: a name with no brand or model brings back only similar items; the names the search found can be tried instead. */}
    {b?.offers && !busy && b.generic && <p data-generic className="text-mute">Results will be thin for a general name. Add a brand, like Nike, for exact prices.</p>}
    {b?.offers && !busy && b.titles?.length > 0 && site && ai.live && ai.on && <div data-titles className="flex flex-col items-start gap-1"><span className="text-xs font-semibold">Try one of these names:</span>
      {b.titles.map(t => <button key={t} type="button" onClick={() => tryName(it.id, t)} className="min-h-9 rounded-lg border border-line px-2.5 text-left text-sm text-pine underline">{t}</button>)}</div>}
    {c && c.note && <p className="text-mute"><span className="mr-1 rounded-full bg-pine/10 px-2 text-xs font-semibold text-pine">Claude checked{c.checked ? ' ' + c.checked : ''}</span>{c.note}</p>}
    <DropWatch it={it} site={site && ai.link} />
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">{go}<GoogleBtn it={it} /><NearBtn it={it} />{fam && <AskBtn it={it} />}<AddPrice it={it} photo={ai.photo} /></div>
  </div>
}
/* Search Google and Search nearby (Jake, Dec 16): free and unlimited, because they open Google in the phone's own browser; no server, no cost.
   Search nearby opens Google Maps for this present near the place typed for "I'm going out shopping" (near me until one is typed).
   No Search by photo: present photos are kept inside the list, never at a public address Google could open. */
const gq = it => { const n = it.name || '', b = it.brand && !n.toLowerCase().includes(it.brand.toLowerCase()) ? it.brand : ''; return [b, n, it.color].filter(Boolean).join(' ') }
const GoogleBtn = ({ it }) => <a href={'https://www.google.com/search?udm=28&q=' + encodeURIComponent(gq(it))} target="_blank" rel="noopener" data-google
  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-sm font-semibold text-pine"><Search size={16} />Search Google</a>
const nearUrl = it => { let a = ''; try { a = localStorage.getItem('ct.shopArea') || '' } catch (e) { }
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(gq(it) + ' near ' + (a.trim() || 'me')) }
const NearBtn = ({ it }) => <a href={nearUrl(it)} onClick={e => { e.currentTarget.href = nearUrl(it) }} target="_blank" rel="noopener" data-near
  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-sm font-semibold text-pine"><Pin size={16} />Search nearby</a>
/* Price-drop watch (Jake, Dec 13). The site re-reads the store page about once a day while the list is open;
   the Claude apps can't open store pages, so Check now opens today's price on the site. */
function DropWatch({ it, site }) {
  const w = it.wt, d = w?.d
  if (!https(it.url)) return null
  if (!w) return <div><Button size="sm" variant="ghost" onClick={() => watchIt(it.id, true)}>Watch for a price drop</Button></div>
  return <div className="flex flex-wrap items-center gap-2">
    {d ? <span className="rounded-full bg-pine/10 px-2 py-0.5 text-xs font-bold text-pine">Price drop: {money(d.price)}{w.p != null && <span className="font-normal"> (was {money(w.p)})</span>}{d.store ? ' at ' + d.store : ''}</span>
      : <span className="text-xs text-mute">{watching(it.id) ? 'Checking the store page…' : w.miss ? "Watching the price. The store page didn't show one last time." : 'Watching the price' + (w.p != null ? ' (' + money(w.p) + ')' : '') + (w.at ? ', checked ' + day(w.at) : '') + '.'}</span>}
    {d && <Button size="sm" onClick={() => useDrop(it.id)}>Use this price</Button>}
    {!site && <a href={linkPage(it.url, 1)} target="_blank" rel="noopener" className="text-xs font-semibold text-pine underline">Check now</a>}
    <Button size="sm" variant="link" onClick={() => watchIt(it.id, false)}>Stop watching</Button>
    {!site && <TodayPrice it={it} />}</div>
}
/* The Claude apps: Check now's page copies today's price; pasting it here (or typing it) updates the watch. */
function TodayPrice({ it }) {
  const [v, setV] = useState(''), [e, setE] = useState(''), id = it.id
  const save = () => { const r = takeLink(v), p = r ? r.price : num(v)
    if (r && it.url && !sameLink(r.url, it.url)) return setE('That line was copied for a different present. Open Check now on ' + it.name + ' and copy its line.')
    if (p == null || !Number.isFinite(p) || p <= 0) return setE(r ? "That page didn't show a price." : "Paste the line from Check now's page, or type today's price, like 34.99.")
    // The toast says what the card will show: a drop below the watched price, else just noted (reviewer, Dec 14).
    const was = it.wt?.p; setE(''); setV(''); notePrice(id, p, r?.store); toast(was != null && p < was - 0.004 ? 'Price drop: ' + money(p) + ' (was ' + money(was) + ').' : 'Price noted: ' + money(p) + '.') }
  return <div className="flex w-full flex-wrap items-center gap-2"><Input value={v} onChange={x => setV(x.target.value)} onKeyDown={x => { if (x.key === 'Enter') { x.preventDefault(); save() } }} aria-label="Today's price" placeholder="Paste from Check now, or type a price" className="h-9 min-w-0 flex-1 text-sm" />
    <Button size="sm" variant="ghost" onClick={save}>Update</Button>{e && <p role="alert" className="w-full text-xs text-bad">{e}</p>}</div>
}
/* Boys' list: Ask Claude checks one present's price; the answer shows above as Claude checked */
function AskBtn({ it }) {
  useAI(); const S = getS(), pm = PM(S), f = vf(it, pm), size = f.length === 1 ? (it.size || sizeLine(pm[f[0]])) : it.size
  return <Button size="sm" variant="ghost" disabled={asked(it.id)} onClick={e => askClaude({ ...it, found: clOf(it.id) || it.found }, askText({ ...it, found: clOf(it.id) || it.found }, whoLabel(f, it.mode, pm), size), e.currentTarget.closest('li,article,section'))}>{asked(it.id) ? 'Sent to Claude' : 'Ask Claude'}</Button>
}
function AddPrice({ it, photo }) {
  const [e, setE] = useState(''), [busy, setBusy] = useState(false), F = it.found
  const shot = async (ev, f) => { const file = ev.target.files?.[0]; ev.target.value = ''; if (!file) return; setBusy(true); setE('Reading the screenshot…')
    try { const r = await readAI({ images: [file], hint: 'This is a screenshot of a price for ' + it.name + '. Give one row with its price, store and link.' }), x = (r?.items || [])[0]
      if (!x || typeof x.price !== 'number') setE('No price showed in that screenshot. Type the price in the box below.')
      else { f.elements.price.value = x.price; if (x.store) f.elements.store.value = str(x.store, 80); if (https(x.url)) f.elements.url.value = x.url; setE('Check the price, store and link, then tap Save price.') } }
    catch (x) { setE(say(x, 'read that screenshot') + ' Or type the price in the box below.') } setBusy(false) }
  return <Opener k={'mp|' + it.id} label="Add a price" solid>{done => <form noValidate className={grid} onSubmit={ev => { ev.preventDefault(); const v = vals(ev.target), price = num(v.price)
      const f = ev.target; if (price == null || Number.isNaN(price)) return badField(f, 'price', setE, 'Type the price you found, like 24.99.'); if (v.url && !https(v.url)) return badField(f, 'url', setE, 'The link has to start with https://. Copy it from the store page, or leave it empty.')
      done(); mutate(s => { s.items[it.id].found = { price, store: v.store.slice(0, 80), url: v.url, at: Date.now() } }, 'Price saved') }}>
    <Field label="Price ($)"><Input name="price" inputMode="decimal" defaultValue={F?.price ?? ''} placeholder="0.00" autoComplete="off" /></Field>
    <Field label="Store"><Input name="store" maxLength={80} defaultValue={F?.store} autoComplete="off" /></Field>
    <Field label="Link (optional)" className="col-span-full"><Input name="url" type="url" inputMode="url" defaultValue={F?.url} placeholder="https://" autoComplete="off" /></Field>
    {photo && <Field label="Or read it from a screenshot" className="col-span-full"><input type="file" accept="image/*" disabled={busy} onChange={ev => shot(ev, ev.target.form)} className="text-sm font-normal" /></Field>}
    <div className="col-span-full flex flex-wrap items-center gap-2"><Button type="submit" disabled={busy}>Save price</Button>{F && <Button variant="ghost" size="sm" onClick={() => { done(); mutate(s => { s.items[it.id].found = null }, 'Price removed') }}>Remove</Button>}<Err e={e} /></div>
  </form>}</Opener>
}

/* a short label so Details' actions fit one line on a 360px phone; the dialog moves it to another person (and on the site another list) or saves it for later */
const MoveB = ({ it, k }) => <button type="button" className="font-semibold text-pine underline" onClick={() => moveIt(it, k)}>Move</button>
/* A present still to buy (Jake, Dec 11): name and price, the Bought switch, then who it's for and the details tucked away. */
export function Card({ it, k, S, pm, sec }) {
  const ai = useAI(), f = vf(it, pm), own = k !== '_' ? pm[k] : f.length === 1 ? pm[f[0]] : null, wont = it.d === 'wont'
  const card = <motion.div layout="position" id={`it-${it.id}-${k}`} className={cn('relative rounded-xl border border-line bg-card py-2 pl-2.5 pr-11', wont ? 'vwont mb-1.5' : '')}>
    <Thumb it={it} />
    <div className="flex items-start justify-between gap-2"><h3 className="flex min-w-0 items-start gap-1 font-sans text-[15px] font-bold leading-snug"><StarB it={it} /><span className="pt-0.5">{it.name}</span><By it={it} /></h3>
      <span className="vprice shrink-0 pt-0.5 font-bold tabular-nums">{it.price != null ? money(it.price) : <span className="font-normal text-mute">no price</span>}</span></div>
    <div className="mt-1 flex flex-wrap items-center gap-1"><CatChip it={it} k={k} sec={sec} S={S} /><Tags it={it} />{it.pv && <span className="rounded-full bg-card px-2 py-0.5 text-xs font-semibold ring-1 ring-line">Only for my eyes</span>}{wont && <span className="rounded-full bg-card px-2 py-0.5 text-xs font-semibold ring-1 ring-line">Won't buy</span>}</div>
    {wont ? <Button size="sm" variant="ghost" className="mt-1" onClick={() => willIt(it, true)}>Will buy after all</Button> : <Switch label="Bought" checked={false} onCheckedChange={() => buyIt(it, k)} aria-label={'Bought: ' + it.name} className="mt-1" />}
    {!wont && <div className="-mr-8"><BestLine it={it} k={k} /></div>}
    <Opener k={'fs|' + it.id + '|' + k} label={<span><span className={f.length ? 'vwho' : 'text-bad'}>{f.length ? 'For ' + whoLabel(f, it.mode, pm) : "Pick who it's for"}</span><span className="vsize"> · {it.size ? 'Size ' + it.size : 'Add size'}</span></span>}>{() => <div className="flex flex-col gap-2">
      <Field label="Size" className="max-w-56"><Input defaultValue={it.size} maxLength={40} placeholder={own ? sizeLine(own).slice(0, 40) || 'fill in' : 'fill in'} onBlur={e => mutate(s => { s.items[it.id].size = e.target.value.trim().slice(0, 40) })} /></Field>
      <ForPick it={it} k={k} S={S} pm={pm} /></div>}</Opener>
    {/* Details is the edit form plus one row of actions; brand, store and notes show once, in their fields (Jake, Dec 11) */}
    <Opener k={'more|' + it.id + '|' + k} label="Details" className="-mr-[34px]">{done => <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] font-semibold"><PhotoCtl it={it} add />{https(it.url) && <a href={it.url} target="_blank" rel="noopener" className="vlink text-pine underline">Open link</a>}
        {!ai.on && <a className="vlink text-pine underline" target="_blank" rel="noopener" href={'https://www.google.com/search?tbm=shop&q=' + encodeURIComponent([it.brand, it.name, it.color].filter(Boolean).join(' '))}>Compare prices</a>}<MoveB it={it} k={k} />
        {!wont && <button type="button" className="font-semibold text-ink underline" onClick={() => willIt(it, false)}>Won't buy</button>}</div>
      <EditForm it={it} done={done} /></div>}</Opener>
    <TrashB it={it} k={k} pm={pm} nm={it.name} />
  </motion.div>
  return wont ? card : <Swipe className="mb-1.5 rounded-xl" name={it.name} onWont={() => willIt(it, false)}>{card}</Swipe>
}
/* A completed purchase: one line, switch on; turning it off asks, then moves it back with Undo. */
export function Mini({ it, k, S, pm }) {
  const g = it.got[k], nm = g.what || it.name
  const sw = () => ask({ title: "Move back to Haven't Bought Yet?", body: nm + " leaves Completed purchases and goes back under Haven't Bought Yet.", yes: 'Move back' })
    .then(ok => ok && mutate(s => { delete s.items[it.id]?.got[k] }, nm + " is back under Haven't Bought Yet"))
  return <motion.div layout="position" id={`it-${it.id}-${k}`} className="vgot relative mb-1.5 flex flex-col rounded-xl border border-line bg-mini py-1.5 pl-2.5 pr-11">
    <div className="flex min-w-0 items-center gap-2"><Switch checked onCheckedChange={sw} aria-label={'Bought: ' + nm} label="" className="min-h-8 gap-0" /><Thumb it={it} className="order-last m-0 [&_img]:size-10" />
      <Opener className="min-w-0 flex-1" k={'mr|' + it.id + '|' + k} label={<span className="flex min-w-0 items-baseline gap-2 text-ink"><b className="min-w-0 truncate">{nm}</b>{g.store && <span className="vstore max-w-[30%] shrink-0 truncate text-xs text-mute">{g.store}</span>}<span className="vprice ml-auto font-bold tabular-nums">{money(paid(it, k))}</span>{it.car && !it.cc && <span className="text-xs text-mute">not counted</span>}</span>}>{done => <div className="flex flex-col gap-2">
        {g.what && g.what !== it.name && <p className="text-mute">listed as {it.name}</p>}
        <div className="flex flex-wrap items-center gap-3">{https(it.url) && <a href={it.url} target="_blank" rel="noopener" className="vlink font-semibold text-pine underline">link</a>}
          {g.rc && <button type="button" className="inline-flex items-center gap-1 font-semibold text-pine underline" onClick={() => showPic('Receipt', getRc(it.id, k), 'Receipt photo', "This receipt photo couldn't be found on this device.")}><Receipt size={15} />Receipt</button>}</div>
        <PhotoCtl it={it} /><MoveB it={it} k={k} /><button type="button" className="font-semibold text-pine underline" onClick={() => editIt(it, k)}>Edit present</button>
        <Field label="Who it's for" className="col-span-full"><ForPick it={it} k={k} S={S} pm={pm} /></Field>
        <BuyForm it={it} k={k} g={g} done={done} /></div>}</Opener></div>
    <TrashB it={it} k={k} pm={pm} nm={nm} />
  </motion.div>
}
function AddForm({ sec, pm, S, mine }) {
  const ai = useAI()
  const [e, setE] = useState(''), [lk, setLk] = useState(false), who = sec === '_shared' ? ' for everyone' : sec === '_none' ? '' : ' for ' + (pm[sec]?.name || '')
  const sub = ev => { ev.preventDefault(); const f = ev.target, v = vals(f), price = num(v.price)
    if (!v.name) return badField(f, 'name', setE, 'Type a name for the present.'); if (Number.isNaN(price)) return badField(f, 'price', setE, 'Type the price as a number, like 24.99.'); if (v.url && !https(v.url)) return badField(f, 'url', setE, 'The link has to start with https://. Copy it from the store page, or leave it empty.')
    const eo = sec === '_shared' ? everyoneOf(f, S.people) : null; if (sec === '_shared' && !eo) return setE('Pick who gets one.')
    mutate(s => { const id = nid('i'), it = fixI(id, { name: v.name, price, store: v.store, url: v.url, for: eo ? eo.for : sec.startsWith('_') ? [] : [sec], mode: eo ? eo.mode : 'shared', t: Date.now(), ...tagVals(v) }); if (!it) return
      if (v.status === 'bought') for (const k of it.mode === 'each' ? it.for : ['_']) it.got[k] = { price, store: v.store, what: '', at: Date.now(), rc: false }; s.items[id] = it }, 'Added ' + v.name + (eo ? ' for ' + whoLabel(eo.for, eo.mode, pm) : ''))
    f.reset(); setE(''); f.elements.name.focus() }
  return <Opener k={'add|' + sec} label={<span className="inline-flex items-center gap-1"><Plus size={18} />{mine ? 'Add a wish' : 'Add a present' + who}</span>} className="mt-1">{() =>
    <form onSubmit={sub} noValidate className={grid}>
      {!mine && <div className="col-span-full flex flex-wrap gap-2">{ai.photo && <Button size="sm" variant="ghost" onClick={() => pickPhotos(sec, true)}><Camera size={16} />Take a photo</Button>}<Button size="sm" variant="ghost" onClick={ev => { setLk(true); setTimeout(() => ev.target.closest('form')?.elements.url?.focus(), 0) }}><Link2 size={16} />Paste a link</Button><Button size="sm" variant="ghost" data-go="match" onClick={() => ai.photo ? pickPhotos(sec) : openAdd(sec)}><Camera size={16} />Add photos</Button><Button size="sm" variant="ghost" onClick={() => openPaste(sec)}><ClipboardList size={16} />Paste a list</Button><span className="self-center text-sm text-mute">or type it in:</span></div>}
      {lk && <Field label="Link" className="col-span-full"><Input name="url" type="url" inputMode="url" placeholder="https://" autoComplete="off" /></Field>}
      <Field label="Present" className="col-span-full"><Input name="name" maxLength={140} autoComplete="off" autoFocus={!lk} /></Field>
      <Field label="Price ($)"><Input name="price" inputMode="decimal" placeholder="0.00" autoComplete="off" /></Field>
      <Field label="Store"><Input name="store" maxLength={80} autoComplete="off" /></Field>
      <Field label="Status"><select name="status" className="min-h-11 rounded-lg border border-line bg-bg px-3 text-base font-normal"><option value="will">Not bought yet</option><option value="bought">Already bought</option></select></Field>
      {sec === '_shared' && <EveryoneFields people={S.people} />}
      {!lk && <Field label="Link (optional)" className="col-span-full"><Input name="url" type="url" inputMode="url" placeholder="https://" autoComplete="off" /></Field>}
      <TagSet />
      <div className="col-span-full flex items-center gap-2"><Button type="submit">Add present</Button><Err e={e} /></div>
    </form>}</Opener>
}

/* My wishes (Dec 9): your own wish shows only what you'd change on it. Buying it is for everyone else, so no Bought switch. */
function WishCard({ it, k, pm }) {
  const sub = [it.brand, it.color].filter(Boolean).join(' · ')
  return <motion.div layout="position" id={`it-${it.id}-${k}`} className="relative mb-1.5 rounded-xl border border-line bg-card py-2 pl-2.5 pr-11">
    <Thumb it={it} />
    <div className="flex items-start justify-between gap-2"><h3 className="flex min-w-0 items-start gap-1 font-sans text-[15px] font-bold leading-snug"><StarB it={it} /><span className="pt-0.5">{it.name}</span><By it={it} /></h3>
      <span className="vprice shrink-0 pt-0.5 font-bold tabular-nums">{it.price != null ? money(it.price) : <span className="font-normal text-mute">no price</span>}</span></div>
    <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">{sub && <span className="text-mute">{sub}</span>}{it.pv && <span className="rounded-full bg-bg px-2 py-0.5 text-xs font-semibold ring-1 ring-line">Only for my eyes</span>}
      <label className="vsize flex items-center gap-1.5">Size<Input defaultValue={it.size} maxLength={40} placeholder="fill in" className="min-h-9 w-28" onBlur={e => mutate(s => { s.items[it.id].size = e.target.value.trim().slice(0, 40) })} /></label></div>
    {(it.store || it.url) && <div className="vstore text-sm"><span className="mr-2 text-xs font-bold uppercase text-mute">Store</span>{https(it.url) ? <a href={it.url} target="_blank" rel="noopener" className="vlink-a font-semibold text-pine underline">{it.store || 'Link'}</a> : it.store}</div>}
    <PhotoCtl it={it} />
    <Opener k={'more|' + it.id + '|' + k} label="Details" className="-mr-[34px]">{done => <EditForm it={it} done={done} />}</Opener>
    <TrashB it={it} k={k} pm={pm} nm={it.name} />
  </motion.div>
}
/* Long help (Boys' list on a phone, Dec 12 review) scrolls inside the bubble instead of running off the screen. */
export const Tip = ({ label, children, className }) => <Popover><PopoverTrigger asChild><Button variant="ghost" size="icon" aria-label={label} className={cn('border-0', className)}><Info size={20} /></Button></PopoverTrigger><PopoverContent className="max-h-[var(--radix-popover-content-available-height)] overflow-y-auto overscroll-contain text-sm">{children}</PopoverContent></Popover>
const SECTIP = { _shared: 'The same present for several people. Pick who gets one: each copy shows on that person\'s list at its price and counts in their total. A present two people share counts once and stays here.', _none: "Presents saved before a person was picked. Tap Pick who it's for on each one and it moves into that person's section and subtotal." }
async function shareMine() { let ok = false; try { ok = await window.CT.invite() } catch (e) { }
  if (!ok) toast(`${window.CT.owner?.() || 'The list owner'} runs this list, so ask them to invite the people you'd like. Everyone already on it sees your wishes.`) }
const WishTop = ({ n }) => <div className="my-2 rounded-xl bg-card p-3 text-sm"><p><b>Who can see my wishes:</b> everyone on this list.</p>
  <p className="mt-1 text-mute">They see these under your name and can mark them bought. You never see what anyone buys or adds for you, so surprises stay surprises.</p>
  <Button size="sm" className="mt-2" onClick={shareMine}>Share my list</Button>
  {!n && <p className="mt-2 rounded-lg border border-gold bg-gold/10 p-2"><b>Start here:</b> tap <b>Add a wish</b> above and type the first thing you'd like, with a link if you have one. Then tap <b>Share my list</b> to invite the people you want to see it.</p>}</div>

/* A person's block (Jake, Dec 11): a clear card with their name, totals, presents to buy in folding groups, then Completed purchases A to Z. */
export function Section({ sec, S, pm, filt, openSecs, setOpen, onPerson, mine, santa }) {
  const m = sortM.use(), all = rowsFor(S, sec, pm), rows = all.filter(r => !filt || (filt === 'star' ? r.it.star : r.it.tags.includes(filt)))
  const todo = rows.filter(r => !r.it.got[r.key] && r.it.d !== 'wont'), nb = rows.filter(r => !r.it.got[r.key] && r.it.d === 'wont'), done = rows.filter(r => r.it.got[r.key]), p = pm[sec], isOpen = !!openSecs[sec]
  const solo = it => vf(it, pm).join() === sec, wl = mine ? all.filter(r => solo(r.it)) : []
  /* totals count every present, whatever filter is on (Dec 9) */
  const { spent: got, plan: wb, will } = tally(all)
  const name = mine ? 'My wishes' : sec === '_shared' ? 'Gifts for everyone' : sec === '_none' ? 'Assign to a person' : p?.name || 'Someone'
  const cloud = shared(), chip = mine ? p?.name : p ? GRPN[p.grp] + ((cloud || fam) && p.pv ? ' · Only for my eyes' : '') + (cloud && !p.pv && p.hf?.length ? ' · Hidden from ' + (window.CT.memberName?.(p.hf[0]) || 'a member') : '') : ''
  const draw = (r, D) => <D key={r.it.id + r.key} it={r.it} k={r.key} S={S} pm={pm} sec={sec} />
  return <section id={'sec-' + sec} className={cn('mx-auto mb-3 w-[min(760px,calc(100%-24px))] rounded-2xl border-2 bg-bg p-3 shadow-sm', mine ? 'mine border-gold' : 'border-line')}>
    <div className="flex items-center gap-1">
      <button type="button" onClick={() => setOpen(sec)} data-nav aria-expanded={isOpen} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left">
        <ChevronDown size={22} className={cn('shrink-0 text-head transition-transform', !isOpen && '-rotate-90')} />
        {p?.pic && <img src={p.pic} alt="" className="ppic size-9 shrink-0 rounded-full shadow" />}
        <h2 className="truncate text-[22px] font-extrabold text-head">{name}</h2>
        {chip && <span className="shrink-0 rounded-full bg-card px-2 py-0.5 text-xs font-semibold text-mute">{chip}</span>}
        <span className="ml-auto shrink-0 text-sm font-semibold text-mute">{isOpen ? 'Hide' : `${will} · ${money(got + wb)}`}</span></button>
      {isOpen && rows.length > 1 && !mine && <SortBtn />}
      {p && !mine ? <Button variant="ghost" size="icon" className="border-0" aria-label={'About ' + p.name} onClick={() => onPerson(p.id)}><Info size={20} /></Button> : SECTIP[sec] && <Tip label={'About ' + name}>{SECTIP[sec]}</Tip>}
    </div>
    {santa && <p className="mb-1 ml-8 flex items-center gap-1 text-sm font-semibold text-cran"><Gift size={15} aria-hidden="true" />{window.CT?.list?.()?.kind === 'exchange' ? 'The person you drew' : 'Your Secret Santa person'}</p>}
    <AnimatePresence initial={false}>{isOpen && <motion.div {...H} className="overflow-hidden">
      {mine ? <><AddForm sec={sec} pm={pm} S={S} mine /><WishTop n={wl.length} />{wl.length > 0 && <p className="my-1 text-sm font-semibold">{wl.length} wish{wl.length === 1 ? '' : 'es'} · {money(wl.reduce((a, r) => a + (r.it.price || 0), 0))}</p>}</> : <>
        {p && <p className="text-sm text-mute">{p.age && 'Age ' + p.age + ' · '}{bdLabel(p.bd) && 'Birthday ' + bdLabel(p.bd) + ' · '}<span className="vsize">{sizeLine(p) ? 'Sizes: ' + sizeLine(p) : 'No sizes yet'} · </span><button type="button" className="font-semibold text-pine underline" onClick={() => onPerson(p.id)}>Edit</button></p>}
        {fam && FX.pnote[sec] && <p className="vnote mt-1 text-sm text-mute">{FX.pnote[sec]}</p>}
        <p className="vtotal my-1 text-sm font-semibold">{sec === '_none' ? 'Not yet assigned: ' + money(got + wb) : `Bought ${money(got)} · To buy ${money(wb)} · Total ${money(got + wb)} (before tax)`}</p>
        {p?.lim != null && <div className="vtotal"><Limit lim={p.lim} got={got} wb={wb} /></div>}{sec !== '_none' && <Prog rows={rows} filt={filt} />}</>}
      <div className="mt-2">
        {mine ? az(rows).map(r => draw(r, solo(r.it) ? WishCard : r.it.got[r.key] ? Mini : Card)) : <>
          {todo.length > 0 && <div className="vtodo rounded-xl border border-line bg-todo p-2"><h3 className="mb-1 font-sans text-[15px] font-extrabold text-head">Haven't Bought Yet <span className="text-sm font-semibold text-mute">{todo.length}</span></h3>
            {grouped(todo, m).map(([g, rs]) => g ? <Fold key={g} hl id={sec + '|' + m + '|' + g} label={<span className="inline-flex items-center gap-1.5">{CI[g] && <Ico c={g} size={16} />}{g}</span>} n={rs.length} className="mb-1">{rs.map(r => draw(r, Card))}</Fold> : rs.map(r => draw(r, Card)))}</div>}
          {nb.length > 0 && <Fold id={sec + '|nb'} label="Not buying" n={nb.length} className="vnb mt-2 border-t border-line pt-2">{az(nb).map(r => draw(r, Card))}</Fold>}
          {done.length > 0 && <Fold id={sec + '|done'} label="Completed purchases" n={done.length} className="vgot mt-2 border-t border-line pt-2">{az(done).map(r => draw(r, Mini))}</Fold>}</>}
        {rows.length < all.length && <p className="text-sm text-mute">Showing {rows.length} of {all.length}. The totals count all of them.</p>}
        {!all.length && !mine && <p className="text-mute">No presents yet.</p>}
      </div>
      {sec !== '_none' && !mine && <AddForm sec={sec} pm={pm} S={S} />}
    </motion.div>}</AnimatePresence>
  </section>
}
const Limit = ({ lim, got, wb }) => { const t = got + wb, over = t > lim
  return <div className="mb-1"><p className={cn('text-sm', over && 'font-semibold text-bad')}>Spent {money(got)} of {money(lim)} limit · {over ? money(t - lim) + ' over' : money(lim - t) + ' left'}{wb ? ' after what you plan to buy' : ''}</p>
    <div className="h-1.5 overflow-hidden rounded-full bg-line" aria-hidden="true"><i className={cn('block h-full', over ? 'bg-bad' : 'bg-gold')} style={{ width: (lim > 0 ? Math.min(100, t / lim * 100) : 100) + '%' }} /></div></div> }
