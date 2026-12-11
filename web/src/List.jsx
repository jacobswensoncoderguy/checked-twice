import { useState, useSyncExternalStore } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { ChevronDown, Star, Trash2, ArrowDownWideNarrow, Plus, Info } from 'lucide-react'
import { Button, Switch, Popover, PopoverTrigger, PopoverContent, Field, Input, cn } from './components/ui'
import { ask } from './ask'
import { mutate, toast, me } from './store'
import { TAGS, SORTS, GRPN, money, num, https, nid, fixI, vf, paid, sizeLine, whoLabel, nameOf, grouped, az, rowsFor } from './model'

/* per-device memory, same keys as the single-file app so nothing resets: sort mode and folded groups */
const mem = (key, init) => { let v; try { v = JSON.parse(localStorage.getItem(key)) ?? init } catch (e) { v = init } const subs = new Set()
  return { use: () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => v), set: n => { v = n; try { localStorage.setItem(key, JSON.stringify(n)) } catch (e) { } subs.forEach(f => f()) } } }
const sortM = mem('ct.sort.v2', 'type'), shutM = mem('ct.sgc', [])
const open = {} /* forms open, by key, kept across renders */

const H = { initial: { height: 0, opacity: 0 }, animate: { height: 'auto', opacity: 1 }, exit: { height: 0, opacity: 0 }, transition: { duration: .18 } }
export function Fold({ id, label, n, children, className }) {
  const shut = shutM.use(), c = shut.includes(id)
  const tog = () => shutM.set(c ? shut.filter(x => x !== id) : [...shut, id].slice(-300))
  return <div className={className}>
    <button type="button" onClick={tog} aria-expanded={!c} className="flex min-h-9 w-full items-center gap-1.5 text-left text-[15px] font-extrabold text-ink">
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

const Opener = ({ k, label, children, className }) => { const [o, setO] = useState(!!open[k]); const t = () => { open[k] = !o; setO(!o) }
  return <div className={className}><button type="button" onClick={t} aria-expanded={o} className="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-pine">{label}<ChevronDown size={16} className={cn('transition-transform', o && 'rotate-180')} /></button>
    <AnimatePresence initial={false}>{o && <motion.div {...H} className="overflow-hidden"><div className="pb-1 pt-2">{children(() => { open[k] = false; setO(false) })}</div></motion.div>}</AnimatePresence></div> }

const Err = ({ e }) => e ? <span role="alert" className="text-sm font-semibold text-bad">{e}</span> : null
const vals = f => Object.fromEntries([...new FormData(f)].map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]))
const TagSet = ({ it }) => <fieldset className="col-span-full flex flex-wrap gap-x-4 gap-y-1"><legend className="mb-1 text-sm font-semibold">Tags</legend>
  <label className="flex min-h-9 items-center gap-1.5"><input type="checkbox" name="star" defaultChecked={it?.star} className="size-4 accent-pine" />Favorite</label>
  {TAGS.map(t => <label key={t[0]} className="flex min-h-9 items-center gap-1.5"><input type="checkbox" name={'tag:' + t[0]} defaultChecked={it?.tags.includes(t[0])} className="size-4 accent-pine" />{t[1]}</label>)}</fieldset>
const tagVals = v => ({ star: v.star === 'on', tags: TAGS.filter(t => v['tag:' + t[0]] === 'on').map(t => t[0]) })
const grid = 'grid grid-cols-1 gap-3 sm:grid-cols-2'

/* Completed purchase (Jake, Dec 11): confirm saves it, with what you paid including shipping and tax. */
function BuyForm({ it, k, g, done }) {
  const [e, setE] = useState('')
  const sub = ev => { ev.preventDefault(); const v = vals(ev.target), price = num(v.price)
    if (!v.what) return setE('Say what you bought.'); if (Number.isNaN(price)) return setE('Price must be a number, like 24.99.'); if (price === null) return setE('Add the price you paid. Type 0 if it was free.')
    done(); mutate(s => { const x = s.items[it.id]; x.got[k] = { price, store: v.store.slice(0, 80), what: v.what === x.name ? '' : v.what.slice(0, 140), at: Date.now(), rc: !!x.got[k]?.rc } }, g ? 'Saved' : 'Moved to Completed purchases') }
  return <form onSubmit={sub} noValidate className={grid}>
    <Field label="What you bought" className="col-span-full"><Input name="what" maxLength={140} defaultValue={g?.what || it.name} /></Field>
    <Field label="Store"><Input name="store" maxLength={80} defaultValue={g ? g.store : it.store} autoComplete="off" /></Field>
    <Field label="Price paid ($)" hint="Include shipping and tax"><Input name="price" inputMode="decimal" defaultValue={g?.price ?? it.price ?? ''} placeholder="0.00" autoComplete="off" autoFocus /></Field>
    <div className="col-span-full flex flex-wrap items-center gap-2"><Button type="submit">{g ? 'Save' : 'Confirm purchase'}</Button>{!g && <Button variant="ghost" onClick={done}>Cancel</Button>}<Err e={e} /></div>
  </form>
}
function EditForm({ it, done }) {
  const [e, setE] = useState('')
  const sub = ev => { ev.preventDefault(); const v = vals(ev.target), price = num(v.price)
    if (!v.name) return setE('Give the present a name.'); if (Number.isNaN(price)) return setE('Price must be a number, like 24.99.'); if (v.url && !https(v.url)) return setE('Link must start with https://')
    done(); mutate(s => { Object.assign(s.items[it.id], { name: v.name.slice(0, 140), brand: v.brand.slice(0, 60), color: v.color.slice(0, 40), price, store: v.store.slice(0, 80), url: v.url, note: v.note.slice(0, 400), ...tagVals(v) }) }, 'Saved') }
  return <form onSubmit={sub} noValidate className={grid}>
    <Field label="Present" className="col-span-full"><Input name="name" maxLength={140} defaultValue={it.name} /></Field>
    <Field label="Brand or model"><Input name="brand" maxLength={60} defaultValue={it.brand} autoComplete="off" /></Field>
    <Field label="Color"><Input name="color" maxLength={40} defaultValue={it.color} autoComplete="off" /></Field>
    <Field label="Price ($)"><Input name="price" inputMode="decimal" defaultValue={it.price ?? ''} placeholder="0.00" autoComplete="off" /></Field>
    <Field label="Store"><Input name="store" maxLength={80} defaultValue={it.store} autoComplete="off" /></Field>
    <Field label="Link" className="col-span-full"><Input name="url" type="url" inputMode="url" defaultValue={it.url} placeholder="https://" autoComplete="off" /></Field>
    <Field label="Notes" className="col-span-full"><Input name="note" maxLength={400} defaultValue={it.note} autoComplete="off" /></Field>
    <TagSet it={it} />
    <div className="col-span-full flex items-center gap-2"><Button type="submit">Save</Button><Err e={e} /></div>
  </form>
}
/* who it's for, and Shared or Each gets one when it's for two or more */
function ForPick({ it, k, S, pm }) {
  const f = vf(it, pm)
  const tog = (id, on) => { const set = new Set(f); on ? set.add(id) : set.delete(id); if (!set.size) return toast('Pick at least one person. To clear it, delete the present.')
    const nf = S.people.map(p => p.id).filter(x => set.has(x))
    mutate(s => { const x = s.items[it.id]; x.for = nf; for (const g of Object.keys(x.got)) if (g !== '_' && !x.for.includes(g)) delete x.got[g]
      if ((x.for.length < 2 || x.mode !== 'each') && !x.got._) { const g = Object.keys(x.got)[0]; if (g) { x.got._ = x.got[g]; delete x.got[g] } } }, 'For: ' + whoLabel(nf, it.mode, pm)) }
  const mode = m => mutate(s => { const x = s.items[it.id]; x.mode = m
    if (m === 'shared') { const g = Object.keys(x.got).find(g => g !== '_'); if (g && !x.got._) x.got._ = x.got[g]; for (const g2 of Object.keys(x.got)) if (g2 !== '_') delete x.got[g2] } else if (x.got._) { const g = x.got._; delete x.got._; x.got[f[0]] = g } })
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
  return l.length ? <div className="mt-1 flex flex-wrap gap-1">{l.map(t => <span key={t[0]} className="rounded-full bg-gold/20 px-2 py-0.5 text-xs font-semibold text-ink">{t[1]}</span>)}</div> : null }

/* A present still to buy (Jake, Dec 11): name and price, the Bought switch, then who it's for and the details tucked away. */
export function Card({ it, k, S, pm }) {
  const [buying, setBuying] = useState(false), f = vf(it, pm), own = k !== '_' ? pm[k] : f.length === 1 ? pm[f[0]] : null
  const sw = () => {
    if (it.price == null) return setBuying(true)
    ask({ title: 'Did you complete this purchase?', body: `${it.name}, ${money(it.price)}${it.store ? ' at ' + it.store : ''}. It moves to Completed purchases.`, yes: 'Yes, bought it', alt: 'Change price or store' })
      .then(v => { if (v === true) mutate(s => { const x = s.items[it.id]; if (x) x.got[k] = { price: x.price, store: x.store, what: '', at: Date.now(), rc: false } }, 'Moved to Completed purchases'); else if (v === 'alt') setBuying(true) })
  }
  const sub = [it.brand, it.color].filter(Boolean).join(' · ')
  return <motion.div layout="position" id={`it-${it.id}-${k}`} className="relative mb-1.5 rounded-xl border border-line bg-card py-2 pl-2.5 pr-11">
    <div className="flex items-start justify-between gap-2"><h3 className="flex min-w-0 items-start gap-1 font-sans text-[15px] font-bold leading-snug"><StarB it={it} /><span className="pt-0.5">{it.name}</span></h3>
      <span className="shrink-0 pt-0.5 font-bold tabular-nums">{it.price != null ? money(it.price) : <span className="font-normal text-mute">no price</span>}</span></div>
    <Tags it={it} />
    <Switch label="Bought" checked={false} onCheckedChange={sw} aria-label={'Bought: ' + it.name} className="mt-1" />
    <AnimatePresence initial={false}>{buying && <motion.div {...H} className="overflow-hidden"><div className="py-2"><BuyForm it={it} k={k} done={() => setBuying(false)} /></div></motion.div>}</AnimatePresence>
    <Opener k={'fs|' + it.id + '|' + k} label={<span className={f.length ? '' : 'text-bad'}>{f.length ? 'For ' + whoLabel(f, it.mode, pm) : "Pick who it's for"} · {it.size ? 'Size ' + it.size : 'Add size'}</span>}>{() => <div className="flex flex-col gap-2">
      <Field label="Size" className="max-w-56"><Input defaultValue={it.size} maxLength={40} placeholder={own ? sizeLine(own).slice(0, 40) || 'fill in' : 'fill in'} onBlur={e => mutate(s => { s.items[it.id].size = e.target.value.trim().slice(0, 40) })} /></Field>
      <ForPick it={it} k={k} S={S} pm={pm} /></div>}</Opener>
    <Opener k={'more|' + it.id + '|' + k} label="Details">{done => <div className="flex flex-col gap-2">
      {sub && <div className="text-mute">{sub}</div>}
      {(it.store || it.url) && <div><span className="mr-2 text-xs font-bold uppercase text-mute">Store</span>{https(it.url) ? <a href={it.url} target="_blank" rel="noopener" className="font-semibold text-pine underline">{it.store || 'Link'}</a> : it.store}</div>}
      {it.note && <p className="text-mute">{it.note}</p>}
      <a className="text-sm font-semibold text-pine underline" target="_blank" rel="noopener" href={'https://www.google.com/search?tbm=shop&q=' + encodeURIComponent([it.brand, it.name, it.color].filter(Boolean).join(' '))}>Compare prices</a>
      <EditForm it={it} done={done} /></div>}</Opener>
    <TrashB it={it} k={k} pm={pm} nm={it.name} />
  </motion.div>
}
/* A completed purchase: one line, switch on; turning it off asks, then moves it back with Undo. */
export function Mini({ it, k, S, pm }) {
  const g = it.got[k], nm = g.what || it.name
  const sw = () => ask({ title: 'Move back to To buy?', body: nm + ' leaves Completed purchases and goes back on the to-buy list.', yes: 'Move back' })
    .then(ok => ok && mutate(s => { delete s.items[it.id]?.got[k] }, 'Back on the to-buy list: ' + nm))
  return <motion.div layout="position" className="relative mb-1.5 flex flex-col rounded-xl border border-line bg-mini py-1.5 pl-2.5 pr-11">
    <div className="flex items-center gap-2"><Switch checked onCheckedChange={sw} aria-label={'Bought: ' + nm} label="" className="min-h-8 gap-0" />
      <Opener className="min-w-0 flex-1" k={'mr|' + it.id + '|' + k} label={<span className="flex min-w-0 items-baseline gap-2 text-ink"><b className="truncate">{nm}</b>{g.store && <span className="truncate text-xs text-mute">{g.store}</span>}<span className="ml-auto font-bold tabular-nums">{money(paid(it, k))}</span></span>}>{done => <div className="flex flex-col gap-2">
        {g.what && g.what !== it.name && <p className="text-mute">listed as {it.name}</p>}
        {https(it.url) && <a href={it.url} target="_blank" rel="noopener" className="font-semibold text-pine underline">link</a>}
        <Field label="Who it's for" className="col-span-full"><ForPick it={it} k={k} S={S} pm={pm} /></Field>
        <BuyForm it={it} k={k} g={g} done={done} /></div>}</Opener></div>
    <TrashB it={it} k={k} pm={pm} nm={nm} />
  </motion.div>
}
function AddForm({ sec, pm, S, mine }) {
  const [e, setE] = useState(''), who = sec === '_shared' ? ' everyone shares' : sec === '_none' ? '' : ' for ' + (pm[sec]?.name || '')
  const sub = ev => { ev.preventDefault(); const f = ev.target, v = vals(f), price = num(v.price)
    if (!v.name) return setE('Give the present a name.'); if (Number.isNaN(price)) return setE('Price must be a number, like 24.99.'); if (v.url && !https(v.url)) return setE('Link must start with https://')
    mutate(s => { const id = nid('i'), it = fixI(id, { name: v.name, price, store: v.store, url: v.url, for: sec === '_shared' ? s.people.map(p => p.id) : sec.startsWith('_') ? [] : [sec], mode: 'shared', t: Date.now(), ...tagVals(v) }); if (v.status === 'bought') it.got._ = { price, store: v.store, what: '', at: Date.now(), rc: false }; s.items[id] = it }, 'Added ' + v.name)
    f.reset(); setE(''); f.elements.name.focus() }
  return <Opener k={'add|' + sec} label={<span className="inline-flex items-center gap-1"><Plus size={18} />{mine ? 'Add a wish' : 'Add a present' + who}</span>} className="mt-1">{() =>
    <form onSubmit={sub} noValidate className={grid}>
      <Field label="Present" className="col-span-full"><Input name="name" maxLength={140} autoComplete="off" autoFocus /></Field>
      <Field label="Price ($)"><Input name="price" inputMode="decimal" placeholder="0.00" autoComplete="off" /></Field>
      <Field label="Store"><Input name="store" maxLength={80} autoComplete="off" /></Field>
      <Field label="Status"><select name="status" className="min-h-11 rounded-lg border border-line bg-bg px-3 text-base font-normal"><option value="will">Still to buy</option><option value="bought">Already bought</option></select></Field>
      <Field label="Link (optional)" className="col-span-full"><Input name="url" type="url" inputMode="url" placeholder="https://" autoComplete="off" /></Field>
      <TagSet />
      <div className="col-span-full flex items-center gap-2"><Button type="submit">Add present</Button><Err e={e} /></div>
    </form>}</Opener>
}

/* A person's block (Jake, Dec 11): a clear card with their name, totals, presents to buy in folding groups, then Completed purchases A to Z. */
export function Section({ sec, S, pm, filt, openSecs, setOpen, onPerson, mine }) {
  const m = sortM.use(), all = rowsFor(S, sec, pm), rows = all.filter(r => !filt || (filt === 'star' ? r.it.star : r.it.tags.includes(filt)))
  const todo = rows.filter(r => !r.it.got[r.key]), done = rows.filter(r => r.it.got[r.key]), p = pm[sec], isOpen = !!openSecs[sec]
  let got = 0, wb = 0; for (const { it, key } of rows) it.got[key] ? got += paid(it, key) : wb += it.price || 0
  const name = mine ? 'My wishes' : sec === '_shared' ? 'Shared presents' : sec === '_none' ? 'Assign to a person' : p?.name || 'Someone'
  const draw = (r, D) => <D key={r.it.id + r.key} it={r.it} k={r.key} S={S} pm={pm} />
  return <section id={'sec-' + sec} className="mx-auto mb-3 w-[min(760px,calc(100%-24px))] rounded-2xl border-2 border-line bg-bg p-3 shadow-sm">
    <div className="flex items-center gap-1">
      <button type="button" onClick={() => setOpen(sec)} aria-expanded={isOpen} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left">
        <ChevronDown size={22} className={cn('shrink-0 text-head transition-transform', !isOpen && '-rotate-90')} />
        <h2 className="truncate text-[22px] font-extrabold text-head">{name}</h2>
        {p && <span className="shrink-0 rounded-full bg-card px-2 py-0.5 text-xs font-semibold text-mute">{GRPN[p.grp]}</span>}
        <span className="ml-auto shrink-0 text-sm font-semibold text-mute">{isOpen ? 'Hide' : `${rows.length} · ${money(got + wb)}`}</span></button>
      {isOpen && rows.length > 1 && <SortBtn />}
      {p && !mine && <Button variant="ghost" size="icon" aria-label={'About ' + p.name} onClick={() => onPerson(p.id)}><Info size={20} /></Button>}
    </div>
    <AnimatePresence initial={false}>{isOpen && <motion.div {...H} className="overflow-hidden">
      {p && <p className="text-sm text-mute">{[p.age && 'Age ' + p.age, sizeLine(p) && 'Sizes: ' + sizeLine(p)].filter(Boolean).join(' · ') || 'No sizes yet'} · <button type="button" className="font-semibold text-pine underline" onClick={() => onPerson(p.id)}>Edit</button></p>}
      <p className="my-1 text-sm font-semibold">{sec === '_none' ? 'Not yet assigned: ' + money(got + wb) : `Bought ${money(got)} · To buy ${money(wb)} · Total ${money(got + wb)} (before tax)`}</p>
      {p?.lim != null && <Limit lim={p.lim} got={got} wb={wb} />}
      <div className="mt-2">
        {grouped(todo, m).map(([g, rs]) => g ? <Fold key={g} id={sec + '|' + m + '|' + g} label={g} n={rs.length} className="mb-1">{rs.map(r => draw(r, Card))}</Fold> : rs.map(r => draw(r, Card)))}
        {done.length > 0 && <Fold id={sec + '|done'} label="Completed purchases" n={done.length} className="mt-2 border-t border-line pt-2">{az(done).map(r => draw(r, Mini))}</Fold>}
        {!rows.length && <p className="text-mute">No presents yet.</p>}
      </div>
      {sec !== '_none' && <AddForm sec={sec} pm={pm} S={S} mine={mine} />}
    </motion.div>}</AnimatePresence>
  </section>
}
const Limit = ({ lim, got, wb }) => { const t = got + wb, over = t > lim
  return <div className="mb-1"><p className={cn('text-sm', over && 'font-semibold text-bad')}>Spent {money(got)} of {money(lim)} limit · {over ? money(t - lim) + ' over' : money(lim - t) + ' left'}{wb ? ' after what you plan to buy' : ''}</p>
    <div className="h-1.5 overflow-hidden rounded-full bg-line" aria-hidden="true"><i className={cn('block h-full', over ? 'bg-bad' : 'bg-gold')} style={{ width: (lim > 0 ? Math.min(100, t / lim * 100) : 100) + '%' }} /></div></div> }
