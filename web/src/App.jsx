import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { Plus, Undo2 } from 'lucide-react'
import { useApp, mutate, undoLast, hideToast, shared, me, dropUndo, useLocalOnly } from './store'
import { Button, Dialog, Field, Input, cn } from './components/ui'
import { Ask } from './ask'
import { Section } from './List'
import { TAGS, GRPS, GRPN, PM, allRows, live, tally, rowsFor, money, num, nid, vf, whoLabel, gi } from './model'

const FILTERS = [['', 'All'], ['star', 'Favorites'], ...TAGS]
export default function App() {
  const { S, ready, mode, why, save, toast, canUndo } = useApp(), pm = PM(S)
  const [filt, setFilt] = useState(''), [openSecs, setOpenSecs] = useState({}), [person, setPerson] = useState(null)
  const myP = shared() ? S.people.find(p => p.member && p.member === me())?.id || '' : ''
  useEffect(() => { if (myP) setOpenSecs(o => ({ ...o, [myP]: 1 })) }, [myP])
  if (!ready) return <div className="p-6 text-center text-mute">{why === 'slow' ? <>Your saved list hasn't answered yet. It may still be loading. <Button variant="ghost" size="sm" onClick={useLocalOnly}>Use this browser only</Button></> : 'Opening your list…'}</div>
  const solo = it => myP && vf(it, pm).join() === myP
  const t = tally(allRows(S, pm).filter(r => !solo(r.it))), total = t.spent + t.plan, rate = (S.tax || 0) / 100
  const secs = S.people.filter(p => p.id !== myP).map((p, i) => [gi(p), i, p.id]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2])
  if (myP) secs.unshift(myP); for (const k of ['_shared', '_none']) if (rowsFor(S, k, pm).length) secs.push(k)
  const shown = filt ? secs.filter(s => s === myP || rowsFor(S, s, pm).some(r => filt === 'star' ? r.it.star : r.it.tags.includes(filt))) : secs
  const gone = Object.values(S.items).filter(it => it.gone).sort((a, b) => b.gone - a.gone)
  const anyT = live(S).some(it => it.star || it.tags.length)
  const setOpen = s => setOpenSecs(o => ({ ...o, [s]: !o[s] }))
  const saveMsg = { busy: 'Saving…', err: "Last change didn't save. Check your connection and try again.", quota: 'Storage is full: delete some presents or receipt photos.', full: "This browser's storage is full." }[save]
  let lastG = -1
  return <>
    <header className="bg-cran pb-4 pt-5 text-white">
      <div className="mx-auto w-[min(760px,calc(100%-24px))]">
        <h1 className="text-[28px] font-extrabold">Checked Twice</h1>
        <p className="mt-1 text-sm text-white/85">{mode === 'cloud' ? 'Private to you' : mode === 'demo' ? 'Sample list' : 'Saved in this browser only'}{saveMsg ? ' · ' + saveMsg : ''}</p>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          {[['Total', money(total)], ['Spent', money(t.spent)], ['To buy', money(t.plan)]].map(([l, v]) => <div key={l} className="rounded-xl bg-white/12 px-2 py-2"><div className="text-xs font-semibold uppercase tracking-wide text-white/80">{l}</div><div className="font-display text-lg font-extrabold tabular-nums">{v}</div></div>)}
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/25" aria-hidden="true"><motion.i className="block h-full bg-gold" animate={{ width: (total > 0 ? t.spent / total * 100 : 0) + '%' }} /></div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm"><span>{t.got} of {t.will} bought</span>
          <label className="flex items-center gap-2">Sales tax %<input defaultValue={S.tax ?? ''} inputMode="decimal" aria-label="Sales tax percent" className="h-9 w-16 rounded-lg border-0 bg-white/15 px-2 text-white" onBlur={e => { const v = num(e.target.value); if (!Number.isNaN(v)) mutate(s => { s.tax = v }) }} /></label>
          <span>To buy with tax {money(t.plan * (1 + rate))}</span></div>
      </div>
    </header>
    {(anyT || filt) && <nav className="sticky top-0 z-10 border-b border-line bg-bg/95 py-2 backdrop-blur" aria-label="Filter presents"><div className="mx-auto flex w-[min(760px,calc(100%-24px))] gap-2 overflow-x-auto no-bar">
      {FILTERS.map(([k, l]) => <button key={k} type="button" aria-pressed={filt === k} onClick={() => { setFilt(k); if (k) setOpenSecs(Object.fromEntries(S.people.map(p => [p.id, 1]))) }} className={cn('min-h-10 shrink-0 rounded-full border px-4 text-sm font-semibold', filt === k ? 'border-pine bg-pine text-white' : 'border-line bg-card')}>{l}</button>)}</div></nav>}
    <main className="pt-4">
      {!S.people.length && !live(S).length ? <p className="mx-auto w-[min(760px,calc(100%-24px))] rounded-xl border border-line bg-card p-4">Your list is empty. Tap <b>Add a person</b> to add the first person you're shopping for.</p>
        : filt && !shown.length ? <p className="mx-auto w-[min(760px,calc(100%-24px))] text-mute">No presents match this filter yet. Tap All to see everything.</p>
        : shown.map(s => { const p = pm[s]; let h = null; if (p && s !== myP && new Set(S.people.map(gi)).size > 1 && gi(p) !== lastG) { lastG = gi(p); h = <h2 className="mx-auto mb-2 mt-4 w-[min(760px,calc(100%-24px))] text-lg font-extrabold text-mute">{GRPN[GRPS[lastG]]}</h2> }
          return <div key={s}>{h}<Section sec={s} S={S} pm={pm} filt={filt} openSecs={openSecs} setOpen={setOpen} onPerson={setPerson} mine={s === myP} /></div> })}
      <div className="mx-auto w-[min(760px,calc(100%-24px))]"><Button variant="ghost" onClick={() => setPerson('')}><Plus size={18} />Add a person</Button></div>
      {gone.length > 0 && <Removed gone={gone} pm={pm} />}
    </main>
    <PersonDlg pid={person} S={S} close={() => setPerson(null)} />
    <Ask />
    <AnimatePresence>{toast && <motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} role="status"
      className="fixed inset-x-3 bottom-3 z-30 mx-auto flex max-w-lg items-center gap-3 rounded-xl bg-ink px-4 py-3 text-bg shadow-xl">
      <span className="flex-1">{toast}</span>{canUndo && <Button size="sm" variant="ghost" className="shrink-0 whitespace-nowrap border-bg/40 text-bg" onClick={() => { undoLast() }}><Undo2 size={16} />Undo</Button>}</motion.div>}</AnimatePresence>
  </>
}
/* Removed (Jake, Dec 11): at the bottom, each with Put back and Delete forever. */
function Removed({ gone, pm }) {
  const [purge, setPurge] = useState(null), mine = gone.filter(it => (it.gb || '') === me())
  const go = () => { const ids = purge; setPurge(null); mutate(x => { for (const id of ids) if (x.items[id]?.gone) delete x.items[id] }, ids.length === 1 ? 'Deleted forever' : `Deleted ${ids.length} presents forever`, false); dropUndo(ids) }
  return <section className="mx-auto mt-6 w-[min(760px,calc(100%-24px))] border-t border-line pt-4 pb-24">
    <h2 className="mb-2 text-[22px] font-extrabold text-head">Removed</h2>
    <p className="mb-2 text-sm text-mute">Removed presents leave the totals. Put one back on its list, or delete it forever.</p>
    {mine.length > 1 && <Button variant="ghost" size="sm" className="mb-2" onClick={() => setPurge(mine.map(i => i.id))}>{shared() ? 'Delete all I removed' : 'Delete all forever'} ({mine.length})</Button>}
    <ul>{gone.map(it => <li key={it.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-2"><span>{it.name} <span className="text-mute">({whoLabel(vf(it, pm), it.mode, pm)})</span></span>
      <span className="flex gap-2"><Button size="sm" variant="ghost" onClick={() => mutate(s => { const x = s.items[it.id]; if (x) { x.gone = 0; x.gb = '' } }, 'Restored')}>Put back</Button><Button size="sm" variant="ghost" className="text-bad" onClick={() => setPurge([it.id])}>Delete forever</Button></span></li>)}</ul>
    <Dialog open={!!purge} onOpenChange={o => !o && setPurge(null)} title={purge?.length === 1 ? 'Delete forever?' : 'Delete all forever?'} desc={purge ? `This removes ${purge.length === 1 ? gone.find(g => g.id === purge[0])?.name : `${purge.length} presents`}${shared() ? ' for everyone on this list' : ''}. It can't be undone.` : ''}>
      <div className="flex gap-2"><Button variant="danger" onClick={go}>Delete forever</Button><Button variant="ghost" onClick={() => setPurge(null)}>Keep</Button></div></Dialog>
  </section>
}
function PersonDlg({ pid, S, close }) {
  const p = pid ? S.people.find(x => x.id === pid) : null, z = p?.sizes || {}, [e, setE] = useState('')
  const sub = ev => { ev.preventDefault(); const v = Object.fromEntries([...new FormData(ev.target)].map(([k, x]) => [k, String(x).trim()])), lim = num(v.lim)
    if (!v.name) return setE('Add a name.'); if (Number.isNaN(lim)) return setE('Spending limit must be a number, like 200.')
    if (S.people.some(x => x.id !== pid && !x.pv && !(x.hf && x.hf.length) && x.name.toLowerCase() === v.name.toLowerCase())) return setE('That name is already on your list.')
    const grp = GRPS.includes(v.grp) ? v.grp : 'family', sizes = { shirt: v.shirt, pants: v.pants, shoe: v.shoe, other: v.other }
    mutate(s => { if (pid) { const x = s.people.find(x => x.id === pid); Object.assign(x, { name: v.name, age: v.age, sizes, note: v.note, grp }); if (lim != null) x.lim = lim; else delete x.lim }
      else s.people.push({ id: nid('p'), name: v.name, age: v.age, sizes, note: v.note, grp, ...(lim != null ? { lim } : {}) }) }, pid ? 'Saved' : 'Added ' + v.name)
    setE(''); close() }
  const del = () => { mutate(s => { s.people = s.people.filter(x => x.id !== pid); for (const it of Object.values(s.items)) { it.for = it.for.filter(x => x !== pid); delete it.got[pid] } }, 'Removed ' + p.name + '; their presents moved to Assign'); close() }
  return <Dialog open={pid !== null} onOpenChange={o => !o && close()} title={p ? 'Edit ' + p.name : 'Add a person'}>
    <form key={pid} onSubmit={sub} noValidate className="grid grid-cols-2 gap-3">
      <Field label="Name"><Input name="name" maxLength={40} defaultValue={p?.name} autoComplete="off" /></Field>
      <Field label="Age (optional)"><Input name="age" maxLength={12} inputMode="numeric" defaultValue={p?.age} autoComplete="off" /></Field>
      <Field label="Shirt size"><Input name="shirt" maxLength={20} defaultValue={z.shirt} placeholder="M" /></Field>
      <Field label="Pants (waist x length)"><Input name="pants" maxLength={20} defaultValue={z.pants} placeholder="32x30" /></Field>
      <Field label="Shoe size"><Input name="shoe" maxLength={20} defaultValue={z.shoe} placeholder="10.5" /></Field>
      <Field label="Other (ring, hat…)"><Input name="other" maxLength={60} defaultValue={z.other} /></Field>
      <Field label="Note" className="col-span-2"><Input name="note" maxLength={400} defaultValue={p?.note} /></Field>
      <Field label="Group"><select name="grp" defaultValue={p?.grp || 'family'} className="min-h-11 rounded-lg border border-line bg-bg px-3 text-base font-normal">{GRPS.map(g => <option key={g} value={g}>{GRPN[g]}</option>)}</select></Field>
      <Field label="Spending limit ($)"><Input name="lim" inputMode="decimal" defaultValue={p?.lim ?? ''} placeholder="200" /></Field>
      <div className="col-span-2 flex flex-wrap items-center gap-2"><Button type="submit">{p ? 'Save' : 'Add person'}</Button>{p && <Button variant="ghost" onClick={del}>Remove person</Button>}{e && <span role="alert" className="text-sm font-semibold text-bad">{e}</span>}</div>
    </form></Dialog>
}
