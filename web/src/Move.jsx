/* Move or save for later (Jake, Dec 10-11; Dec 16: asks which first). From a present's Details:
   - Save for later: it leaves this list and the totals until the month you pick, then comes back with a note (and, on the site, a phone reminder).
   - Move to another list (the site, where you have more than one list): it goes with its price, bought marks, photo, receipts, category and notes.
   - Move to another person's list (every version), or a new person's list made right there: it goes on that list only.
   The Claude apps are one list each, so they have no Move to another list. */
import { useState } from 'react'
import { Button } from './components/ui'
import { ask, closeAsk } from './ask'
import { mutate, me, shared, getS, toast } from './store'
import { ym, away, awayK, vf, PM, nid } from './model'
import { say, Stuck } from './oops'
import { copyRc } from './services'
import { DeleteBtn } from './delgood'

const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const monthName = v => MON[+v.slice(5) - 1] + ' ' + v.slice(0, 4)
const months = () => { const d = new Date(); return Array.from({ length: 12 }, (_, i) => ym(new Date(d.getFullYear(), d.getMonth() + 1 + i, 1))) }

// bought: this person's own copy when the row is one person's (reviewer, Dec 16: a bought copy for one person hid Save for later on another's).
const gotIt = (it, k) => k !== '_' ? !!it.got[k] : Object.keys(it.got).length > 0
export const moveIt = (it, k = '_', onDel) => ask({ title: gotIt(it, k) ? 'Move' : 'Move or save for later', body: it.name, node: <MoveBody id={it.id} k={k} onDel={onDel} /> })
/* Move to another person (Jake, Dec 15: "Add to a different list"): only this person's copy moves. On an "each gets one" present the others keep theirs;
   the bought mark and its receipt go with it (the receipt is copied, so Undo still finds it). */
export const moveTo = (id, from, pid) => { const cp = getS().items[id]?.got[from]?.rc && copyRc(id, from, pid)
  mutate(s => { const x = s.items[id]; if (!x) return; x.for = x.for.map(p => p === from ? pid : p); if (x.got[from]) { x.got[pid] = x.got[from]; delete x.got[from] } },
    'Moved to ' + (getS().people.find(p => p.id === pid)?.name || 'them') + "'s list")
  cp && cp() }

function MoveBody({ id, k, onDel }) {
  const it = getS().items[id], CT = shared() ? window.CT : null, lists = CT?.otherLists?.() || []
  const [m, setM] = useState(months()[0]), [busy, setBusy] = useState(''), [err, setErr] = useState(''), [step, setStep] = useState(''), [nm, setNm] = useState('')
  if (!it) return null
  const bought = gotIt(it, k)
  // one person's copy of a Gifts for everyone present (the row's own person): only that copy is saved; the others stay on their lists
  const one = k !== '_' && it.mode === 'each', pn = one ? getS().people.find(p => p.id === k)?.name : ''
  const save = () => { closeAsk(); mutate(s => { const x = s.items[id]; if (!x) return; if (one) x.lk = { ...x.lk, [k]: m }; else { x.lt = m; x.lb = me() } }, 'Saved for later' + (pn ? ' for ' + pn : '') + '. It comes back in ' + monthName(m) + '.') }
  const who = () => { const pm = PM(getS()); return vf(it, pm).map(p => pm[p]) }
  const move = async h => { setBusy(h.id); setErr('')
    try { await CT.moveItem(id, h.id, who()); closeAsk(); toast('Moved to ' + h.name + '.') }
    catch (e) { setErr(e?.why ? 'This present stayed here. ' + e.why + '.' : e?.code === 'refused' ? "This present stayed here: this list doesn't let you take it off. Ask whoever runs the list to move it." : say(e, 'move it') + ' It is still on this list.') }
    setBusy('') }
  const fresh = () => { closeAsk(); const msg = CT.newList({ mv: id, who: who() }); if (msg) toast(msg) }
  // whose copy moves: the row's own person, or the one person it's for. A shared present for several people moves with its For picker instead.
  const pm = PM(getS()), f = vf(it, pm), from = k !== '_' ? k : f.length === 1 ? f[0] : null, ppl = from ? getS().people.filter(p => !f.includes(p.id)) : []
  // a new person's list, made right here, then the present moves onto it, in the same group as the person it moves from (Friends stays Friends)
  const newP = e => { e.preventDefault(); const n = nm.trim().slice(0, 60); if (!n) return setErr('Type a name for the new list.')
    if (getS().people.some(p => p.name.toLowerCase() === n.toLowerCase())) return setErr(n + ' already has a list. Pick it above.')
    const pid = nid('p'); mutate(s => { s.people.push({ id: pid, name: n, age: '', note: '', grp: pm[from]?.grp || 'family', sizes: { shirt: '', pants: '', shoe: '', other: '' } }) }, null); closeAsk(); moveTo(id, from, pid) }
  /* Jake (Dec 16): tapping Move or save for later asks which first, then Move picks a list or makes a new one. A bought present can only move. */
  if (!step && !bought) return <div className="flex flex-col gap-2">
    <Button onClick={() => setStep('later')}>Save for later</Button>
    <Button variant="ghost" onClick={() => setStep('move')}>Move to a different list</Button>
    <DeleteBtn it={it} name={it.got[k]?.what || it.name} onDone={onDel} /></div>
  if (step === 'later') return <section className="flex flex-col gap-2"><h3 className="font-bold">Save for later</h3>
    <p className="text-sm text-mute">{pn ? pn + "'s copy leaves their list and the totals, then comes back" : 'It leaves this list and the totals, then comes back'} in the month you pick{CT ? ', with a note at the top and a phone alert if your reminders are on' : ', with a note at the top'}.{pn && ' Everyone else keeps theirs.'}</p>
    <div className="flex flex-wrap items-center gap-2"><select aria-label="Bring it back in" value={m} onChange={e => setM(e.target.value)} className="min-h-11 rounded-lg border border-line bg-bg px-3 text-base">
      {months().map(v => <option key={v} value={v}>{monthName(v)}</option>)}</select><Button onClick={save}>Save for later</Button>
      <Button variant="ghost" onClick={() => setStep('')}>Back</Button></div></section>
  return <div className="flex flex-col gap-4">
    {from && <section className="flex flex-col gap-2"><h3 className="font-bold">Move to another person's list</h3>
      <p className="text-sm text-mute">It goes on their list only, with its price, bought mark, photo and notes.</p>
      {ppl.length > 0 && <div className="flex flex-wrap gap-2">{ppl.map(p => <Button key={p.id} variant="ghost" onClick={() => { closeAsk(); moveTo(id, from, p.id) }}>{p.name}</Button>)}</div>}
      <form onSubmit={newP} noValidate className="flex flex-wrap items-center gap-2"><input aria-label="New list for" value={nm} onChange={e => { setNm(e.target.value); setErr('') }} maxLength={60} placeholder="Name for a new list" autoComplete="off" className="min-h-11 min-w-0 flex-1 rounded-lg border border-line bg-bg px-3 text-base" />
        <Button type="submit" variant="ghost">+ New list</Button></form></section>}
    {CT && <section className="flex flex-col gap-2"><h3 className="font-bold">Move to another of your lists</h3>
      <p className="text-sm text-mute">It keeps its price, bought mark, photo, category and notes. The people it's for are matched by name, and added to that list if they aren't on it.</p>
      <div className="flex flex-wrap gap-2">{lists.map(h => <Button key={h.id} variant="ghost" disabled={!!busy} onClick={() => move(h)}>{busy === h.id ? 'Moving…' : h.name}</Button>)}
        <Button variant="ghost" disabled={!!busy} onClick={fresh}>+ New list</Button></div></section>}
    {!from && !CT && <p className="text-sm text-mute">It's shared by several people. To change who it's for, use Who it's for in its Details.</p>}
    <Stuck msg={err} />
    {!bought && <Button variant="ghost" onClick={() => setStep('')}>Back</Button>}
    <DeleteBtn it={it} name={it.got[k]?.what || it.name} onDone={onDel} />
  </div>
}

/* At the top once a saved present's month comes: say it is back, until someone taps Got it. A saved copy (lk) counts too. */
const backK = (it, now) => Object.keys(it.lk).filter(k => !awayK(it, k, now))
export function BackNote({ S }) {
  const now = ym(), back = Object.values(S.items).filter(it => !it.gone && (it.lt && !away(it, now) || backK(it, now).length))
  if (!back.length) return null
  const names = back.map(it => it.name), list = names.length > 3 ? names.slice(0, 3).join(', ') + ' and ' + (names.length - 3) + ' more' : names.join(', ')
  return <div role="status" className="mx-auto mb-3 flex w-[min(760px,calc(100%-24px))] flex-wrap items-center gap-2 rounded-2xl border border-gold bg-card p-3">
    <p className="min-w-0 flex-1"><b>Back from Saved for later:</b> {list}.</p>
    <Button size="sm" variant="ghost" onClick={() => mutate(s => { for (const it of back) { const x = s.items[it.id]; if (!x) continue; if (!away(x, now)) { x.lt = ''; x.lb = '' } for (const k of backK(x, now)) delete x.lk[k] } }, '', false)}>Got it</Button></div>
}

/* Saved for later, above Removed: each with its month and Bring back now. A saved copy shows with its one person. */
export function Later({ S, pm }) {
  const now = ym(), xs = Object.values(S.items).filter(it => !it.gone).flatMap(it => away(it, now) ? [[it, '_', it.lt]] : Object.keys(it.lk).filter(k => pm[k] && awayK(it, k, now)).map(k => [it, k, it.lk[k]])).sort((a, b) => a[2] < b[2] ? -1 : 1)
  if (!xs.length) return null
  return <section className="mx-auto mt-6 w-[min(760px,calc(100%-24px))] border-t border-line pt-4">
    <h2 className="mb-2 text-[22px] font-extrabold text-head">Saved for later</h2>
    <p className="mb-2 text-sm text-mute">These are off the list and the totals until their month.</p>
    <ul>{xs.map(([it, k, mo]) => { const f = k !== '_' ? pm[k].name : vf(it, pm).map(p => pm[p].name).join(', ')
      return <li key={it.id + k} className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-2"><span><b>{it.name}</b>{f && <span className="text-mute"> ({f})</span>} <span className="text-mute">· back in {monthName(mo)}</span></span>
        <Button size="sm" variant="ghost" onClick={() => mutate(s => { const x = s.items[it.id]; if (!x) return; if (k !== '_') delete x.lk[k]; else { x.lt = ''; x.lb = '' } }, 'Back on the list: ' + it.name)}>Bring back now</Button></li> })}</ul>
  </section>
}
