/* Move or save for later (Jake, Dec 10-11). From a present's Details:
   - Save for later: it leaves this list and the totals until the month you pick, then comes back with a note (and, on the site, a phone reminder).
   - Move to another list (the site, where you have more than one list): it goes with its price, bought marks, photo, receipts, category and notes.
   The Claude apps are one list each, so they offer Save for later only. */
import { useState } from 'react'
import { Button } from './components/ui'
import { ask, closeAsk } from './ask'
import { mutate, me, shared, getS, toast } from './store'
import { ym, away, vf, PM } from './model'
import { say, Stuck } from './oops'

const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const monthName = v => MON[+v.slice(5) - 1] + ' ' + v.slice(0, 4)
const months = () => { const d = new Date(); return Array.from({ length: 12 }, (_, i) => ym(new Date(d.getFullYear(), d.getMonth() + 1 + i, 1))) }

export const moveIt = it => ask({ title: shared() ? 'Move or save for later' : 'Save for later', body: it.name, node: <MoveBody id={it.id} /> })

function MoveBody({ id }) {
  const it = getS().items[id], CT = shared() ? window.CT : null, lists = CT?.otherLists?.() || []
  const [m, setM] = useState(months()[0]), [busy, setBusy] = useState(''), [err, setErr] = useState('')
  if (!it) return null
  const bought = Object.keys(it.got).length > 0
  const save = () => { closeAsk(); mutate(s => { const x = s.items[id]; if (x) { x.lt = m; x.lb = me() } }, 'Saved for later. It comes back in ' + monthName(m) + '.') }
  const who = () => { const pm = PM(getS()); return vf(it, pm).map(p => pm[p]) }
  const move = async h => { setBusy(h.id); setErr('')
    try { await CT.moveItem(id, h.id, who()); closeAsk(); toast('Moved to ' + h.name + '.') }
    catch (e) { setErr(e?.code === 'refused' ? "This present stayed here: this list doesn't let you take it off. Ask whoever runs the list to move it." : say(e, 'move it') + ' It is still on this list.') }
    setBusy('') }
  const fresh = () => { closeAsk(); const msg = CT.newList({ mv: id, who: who() }); if (msg) toast(msg) }
  return <div className="flex flex-col gap-4">
    {!bought && <section className="flex flex-col gap-2"><h3 className="font-bold">Save for later</h3>
      <p className="text-sm text-mute">It leaves this list and the totals, then comes back in the month you pick{CT ? ', with a note at the top and a phone alert if your reminders are on' : ', with a note at the top'}.</p>
      <div className="flex flex-wrap items-center gap-2"><select aria-label="Bring it back in" value={m} onChange={e => setM(e.target.value)} className="min-h-11 rounded-lg border border-line bg-bg px-3 text-base">
        {months().map(v => <option key={v} value={v}>{monthName(v)}</option>)}</select><Button onClick={save}>Save for later</Button></div></section>}
    {CT && <section className="flex flex-col gap-2"><h3 className="font-bold">Move to another list</h3>
      <p className="text-sm text-mute">It keeps its price, bought mark, photo, category and notes. The people it's for are matched by name, and added to that list if they aren't on it.</p>
      <div className="flex flex-wrap gap-2">{lists.map(h => <Button key={h.id} variant="ghost" disabled={!!busy} onClick={() => move(h)}>{busy === h.id ? 'Moving…' : h.name}</Button>)}
        <Button variant="ghost" disabled={!!busy} onClick={fresh}>+ New list</Button></div>
      <Stuck msg={err} /></section>}
  </div>
}

/* At the top once a saved present's month comes: say it is back, until someone taps Got it. */
export function BackNote({ S }) {
  const now = ym(), back = Object.values(S.items).filter(it => it.lt && !it.gone && !away(it, now))
  if (!back.length) return null
  const names = back.map(it => it.name), list = names.length > 3 ? names.slice(0, 3).join(', ') + ' and ' + (names.length - 3) + ' more' : names.join(', ')
  return <div role="status" className="mx-auto mb-3 flex w-[min(760px,calc(100%-24px))] flex-wrap items-center gap-2 rounded-2xl border border-gold bg-card p-3">
    <p className="min-w-0 flex-1"><b>Back from Saved for later:</b> {list}.</p>
    <Button size="sm" variant="ghost" onClick={() => mutate(s => { for (const it of back) if (s.items[it.id]) { s.items[it.id].lt = ''; s.items[it.id].lb = '' } }, '', false)}>Got it</Button></div>
}

/* Saved for later, above Removed: each with its month and Bring back now. */
export function Later({ S, pm }) {
  const now = ym(), xs = Object.values(S.items).filter(it => !it.gone && away(it, now)).sort((a, b) => a.lt < b.lt ? -1 : 1)
  if (!xs.length) return null
  return <section className="mx-auto mt-6 w-[min(760px,calc(100%-24px))] border-t border-line pt-4">
    <h2 className="mb-2 text-[22px] font-extrabold text-head">Saved for later</h2>
    <p className="mb-2 text-sm text-mute">These are off the list and the totals until their month.</p>
    <ul>{xs.map(it => { const f = vf(it, pm).map(p => pm[p].name).join(', ')
      return <li key={it.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-2"><span><b>{it.name}</b>{f && <span className="text-mute"> ({f})</span>} <span className="text-mute">· back in {monthName(it.lt)}</span></span>
        <Button size="sm" variant="ghost" onClick={() => mutate(s => { const x = s.items[it.id]; if (x) { x.lt = ''; x.lb = '' } }, 'Back on the list: ' + it.name)}>Bring back now</Button></li> })}</ul>
  </section>
}
