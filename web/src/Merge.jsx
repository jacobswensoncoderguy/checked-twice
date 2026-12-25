/* Merge two presents (Jake, Dec 24: "I should have the option to merge gifts"). From a present's page or its Details: pick the other
   present, say whether it's the same gift entered twice or two that go together, and pick the details to keep where they differ.
   The other one goes to Removed, and Undo puts both back as they were. Only the app's admin sees it for now. The rules are in merge.js. */
import { useState } from 'react'
import { Button, Input, cn } from './components/ui'
import { ask, closeAsk } from './ask'
import { mutate, me, shared, getS, myId, addUndo, oopsToast } from './store'
import { ym, vf, PM, money, paid } from './model'
import { usePhoto, phOf, phSpot, sameLink, copyPhoto, copyReceipt } from './services'
import { choices, whyNot, alike, asks, combine, bought, shownName, single, ASK } from './merge'
import { Stuck } from './oops'

const canMerge = () => !!window.CT?.admin?.()
/* someone else's wish keeps its photo and bought mark on a copy its wisher never gets, so its photo spot isn't its own id */
const wish = it => shared() && phSpot(it.id) !== it.id
const LBL = Object.fromEntries(ASK), CHG = 'One of these presents just changed. Close this and try again.'

export function MergeBtn({ it, className, onDone }) {
  if (!canMerge() || !single(it, PM(getS()))) return null
  return <button type="button" className={className} onClick={() => ask({ title: 'Merge', body: shownName(it), node: <MergeBody id={it.id} onDone={onDone} /> })}>Merge</button>
}
const Pic = ({ it, className }) => { const src = usePhoto(phOf(it)); return src ? <img alt="" src={src} className={cn('size-11 shrink-0 rounded-lg bg-white object-contain', className)} /> : null }
const line = it => [bought(it) ? 'Bought' : '', bought(it) ? money(paid(it, '_')) : it.price != null ? money(it.price) : 'No price', it.got._?.store || it.store].filter(Boolean).join(' · ')

function MergeBody({ id, onDone }) {
  const [a] = useState(() => getS().items[id]), [bid, setBid] = useState(''), [q, setQ] = useState('')
  if (!a) return <p>{CHG}</p>
  const S = getS(), pm = PM(S), b = S.items[bid]
  if (b) return <Details a={a} b={b} back={() => setBid('')} onDone={onDone} />
  const score = x => sameLink(a.url, x.url) ? 1 : alike(a, x), no = x => whyNot(a, x, wish) || ([a, x].some(y => wish(y) && !phSpot(y.id)) ? 'Someone else already marked that wish, so only they can change it.' : '')
  const all = choices(S, pm, a, myId(S), ym()).map(x => [x, score(x), no(x)]).sort((m, n) => !!m[2] - !!n[2] || n[1] - m[1] || shownName(m[0]).localeCompare(shownName(n[0])))
  const w = q.trim().toLowerCase(), l = all.filter(([x]) => !w || [x.name, x.got._?.what, x.brand, x.store].join(' ').toLowerCase().includes(w))
  const likely = l.filter(x => x[1] >= .5), rest = l.filter(x => x[1] < .5)
  const row = ([x, , no]) => <li key={x.id}><button type="button" disabled={!!no} onClick={() => setBid(x.id)} className="flex min-h-14 w-full items-center gap-3 border-b border-line py-2 text-left disabled:opacity-60">
      <Pic it={x} /><span className="min-w-0"><b className="block [overflow-wrap:anywhere]">{shownName(x)}</b><span className="block text-sm text-mute">{line(x)}{!vf(x, pm).length && ' · Not assigned yet'}</span>{no && <span className="block text-sm text-cran">{no}</span>}</span></button></li>
  if (!all.length) return <p>There's no other present on this list to merge it with.</p>
  return <div className="flex flex-col gap-3"><p className="text-sm text-mute">Pick the present to merge it with.</p>
    {all.length > 8 && <Input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search presents" aria-label="Search presents" autoComplete="off" />}
    {likely.length > 0 && <section><h3 className="font-bold">Looks like the same gift</h3><ul>{likely.map(row)}</ul></section>}
    {rest.length > 0 && <section>{likely.length > 0 && <h3 className="font-bold">Other presents</h3>}<ul>{rest.map(row)}</ul></section>}
    {!l.length && <p>No present matches.</p>}</div>
}

function Details({ a, b, back, onDone }) {
  const [how, setHow] = useState('same'), [pick, setPick] = useState({}), [name, setName] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const w = [a, b].find(wish), mixed = bought(a) !== bought(b), noBoth = w ? 'A wish can only be merged as the same gift.' : mixed ? 'One is bought and the other isn\'t. Mark both bought first to merge them as two that go together.' : ''
  const qs = asks(a, b, how, wish), plan = combine(a, b, { how, pick, name: name ?? '', wish })
  const nm = name ?? (how === 'both' ? (shownName(a) + ' + ' + shownName(b)).slice(0, 140) : shownName(pick.name === 'b' ? b : a))
  const val = (it, k) => k === 'name' ? shownName(it) : k === 'price' ? money(it.price) : k === 'paid' ? money(paid(it, '_')) + (it.got._.store ? ' at ' + it.got._.store : '') : k === 'store' ? (it.store || 'Link only') + (it.store && it.url ? ', with link' : '') : it[k]
  const go = async () => {
    if (!w && !nm.trim()) return setErr('Type a name for the present.')
    const was = JSON.stringify([a, b]), same = () => JSON.stringify([getS().items[a.id], getS().items[b.id]]) === was
    if (!same()) return setErr(CHG)
    const p = combine(a, b, { how, pick, name: w ? '' : nm, wish }); if (!p) return
    setBusy(true); setErr('')
    let ph = null
    /* the photo and receipt first: if one can't be copied, neither present has changed */
    try { if (p.photo) { ph = await copyPhoto(p.drop, p.keep); p.item.ph = ph.v }
      if (p.receipt && !await copyReceipt(p.drop, p.keep)) p.item.got._.rc = false } catch (e) { setBusy(false); ph?.back(); closeAsk(); return oopsToast(e, 'merge them') }
    if (!same()) { ph?.back(); setBusy(false); return setErr(CHG) }
    const ok = mutate(s => { s.items[p.keep] = p.item; const d = s.items[p.drop]; d.gone = Date.now(); d.gb = me() }, 'Merged into ' + shownName(p.item))
    if (ok && ph) addUndo(ph.back)
    closeAsk(); if (ok) onDone?.(p.keep) }
  const opt = (k, s, it) => <button type="button" role="radio" aria-checked={(pick[k] || 'a') === s} onClick={() => { setPick({ ...pick, [k]: s }); if (k === 'name') setName(null) }}
    className={cn('flex min-h-11 min-w-0 flex-1 basis-32 items-center rounded-lg border px-3 py-2 text-left text-[15px] [overflow-wrap:anywhere]', (pick[k] || 'a') === s ? 'border-pine bg-pine/10 font-semibold ring-1 ring-pine' : 'border-line')}>{k === 'photo' ? <Pic it={it} className="mx-auto size-20" /> : val(it, k)}</button>
  const it = plan?.item, seg = (h, t, sub) => <button type="button" role="radio" aria-checked={how === h} disabled={h === 'both' && !!noBoth} onClick={() => { setHow(h); setName(null) }}
    className={cn('min-h-14 rounded-xl border px-3 py-2 text-left disabled:opacity-60', how === h ? 'border-pine bg-pine/10 ring-1 ring-pine' : 'border-line')}><b className="block">{t}</b><span className="block text-sm text-mute">{sub}</span></button>
  return <div className="flex flex-col gap-4">
    <p className="text-sm">With <b>{shownName(b)}</b></p>
    <div role="radiogroup" aria-label="How to merge" className="grid gap-2">{seg('same', 'Same gift, entered twice', 'Counted once')}{seg('both', 'Two gifts that go together', noBoth || 'Prices added up')}</div>
    {qs.map(k => <div key={k} role="radiogroup" aria-label={LBL[k]}><p className="mb-1 text-sm font-semibold">{LBL[k]}</p><div className="flex flex-wrap gap-2">{opt(k, 'a', a)}{opt(k, 'b', b)}</div></div>)}
    {w ? <p className="rounded-xl bg-card p-3 text-sm">This is someone's wish, so its name, price and link stay the way they wrote it. They won't see that anything changed.</p>
      : <label className="flex flex-col gap-1 text-sm font-semibold">Name on the list<Input value={nm} maxLength={140} onChange={e => setName(e.target.value)} autoComplete="off" /></label>}
    {it && <p className="text-sm text-mute"><b className="text-ink">{bought(it) ? 'Bought, ' + money(paid(it, '_')) : it.price != null ? money(it.price) : 'No price yet'}.</b> {w ? 'The other one moves to Removed with its notes and link' : 'Notes from both are kept. The other one moves to Removed'}, and Undo puts both back.</p>}
    <Stuck msg={err} />
    <div className="flex gap-2"><Button disabled={busy || !plan} onClick={go}>{busy ? 'Merging…' : 'Merge'}</Button><Button variant="ghost" disabled={busy} onClick={back}>Back</Button></div>
  </div>
}
