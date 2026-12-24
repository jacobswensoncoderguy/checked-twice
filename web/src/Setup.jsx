/* The three-step setup: who you shop for, their sizes, then any lists you already have. Also the "Add to your list" tiles. */
import { useState, useSyncExternalStore, useEffect, useRef } from 'react'
import { Plus, X, Camera, ClipboardList, Users, BarChart3, Link2, Lightbulb } from './icons'
import { Button, Input, cn } from './components/ui'
import { getS, mutate, useApp, fam } from './store'
import { Carry, solo as onHome } from './Share'
import { nid, bdOk } from './model'
import { useAI } from './services'
import logo from './logo'
import { openPaste, openK, pickPhotos, PHX } from './Add'

/* Birthday (Jake, Dec 11): month and day, year if known. Gives back MM-DD or YYYY-MM-DD, or '' until month and day are both set. */
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const sel = 'min-h-11 min-w-0 rounded-lg border border-line bg-bg px-2 text-base font-normal'
export function Bday({ value, onChange, name }) {
  const [b, setB] = useState(() => { const v = bdOk(value) ? value : '', y = v.length > 5 ? v.slice(0, 4) : ''; return { y, m: v.slice(-5, -3), d: v.slice(-2) } })
  const out = b.m && b.d ? (/^\d{4}$/.test(b.y) ? b.y + '-' : '') + b.m + '-' + b.d : '', ch = k => e => { const n = { ...b, [k]: e.target.value }; setB(n); onChange?.(n.m && n.d ? (/^\d{4}$/.test(n.y) ? n.y + '-' : '') + n.m + '-' + n.d : '') }
  const two = n => String(n).padStart(2, '0')
  return <div className="flex flex-wrap gap-2">{name && <input type="hidden" name={name} value={out} />}{name && <input type="hidden" name={name + '_half'} value={!out && (b.m || b.d) ? '1' : ''} />}
    <select aria-label="Birthday month" value={b.m} onChange={ch('m')} className={sel + ' flex-[2_1_8rem]'}><option value="">Month</option>{MON.map((l, i) => <option key={l} value={two(i + 1)}>{l}</option>)}</select>
    <select aria-label="Birthday day" value={b.d} onChange={ch('d')} className={sel + ' flex-[1_1_4.5rem]'}><option value="">Day</option>{Array.from({ length: 31 }, (_, i) => <option key={i} value={two(i + 1)}>{i + 1}</option>)}</select>
    <Input aria-label="Birth year (optional)" value={b.y} onChange={ch('y')} inputMode="numeric" maxLength={4} placeholder="Year" autoComplete="off" className="flex-[1_1_5rem] min-w-0" /></div>
}

let W = null, seen = false; const subs = new Set(), set = v => { W = v; subs.forEach(f => f()) }
export const useWiz = () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => W)
export const startWiz = (step = 1) => { const S = getS(); set({ step, added: 0, redo: S.people.length > 0, rows: S.people.length ? S.people.map(p => ({ id: p.id, name: p.name, age: p.age || '' })) : [{ id: '', name: '', age: '' }], sz: Object.fromEntries(S.people.map(p => [p.id, { ...p.sizes, note: p.note || '' }])) }); scrollTo({ top: 0 }) }
export const maybeWiz = empty => { if (empty && !W && !seen) startWiz() }
export const wizAdded = n => { if (W) set({ ...W, added: W.added + n }) }
const end = () => { seen = true; set(null); scrollTo({ top: 0, behavior: 'auto' }) }
const blank = () => ({ id: '', name: '', age: '' })
const Tile = ({ I, b, s, f, dis }) => <button type="button" aria-disabled={dis || undefined} onClick={f} className={cn('flex items-start gap-3 rounded-xl border border-line bg-card p-3 text-left', dis && 'opacity-60')}><I size={22} className="mt-0.5 shrink-0 text-pine" /><span><b className="block">{b}</b><span className="text-sm text-mute">{s}</span></span></button>
const photoSub = ai => ai.photo ? '' : ai.on ? "This view can't send pictures to Claude" : "Needs Claude, which isn't available here"

export function StartTiles({ onReview }) {
  const ai = useAI(), ps = photoSub(ai)
  return <details className="mx-auto mb-3 w-[min(760px,calc(100%-24px))] rounded-xl border border-line bg-bg px-3 py-2"><summary data-tour="add" className="flex min-h-10 cursor-pointer items-center gap-2 font-bold"><Plus size={20} />Add to your list</summary>
    <div className="grid gap-2 pb-2 pt-1 sm:grid-cols-2">
      <Tile I={BarChart3} b="Review my list" s="Everyone's totals, what's left, copy as text" f={onReview} />
      <Tile I={Users} b="Edit recipients and sizes" s="Names, ages, sizes and notes" f={() => startWiz(1)} />
      <Tile I={ClipboardList} b="Import from Notes" s="Paste a list from Notes or any text" f={() => openPaste('')} />
      <Tile I={Camera} b="Add photos" s={ps || PHX} dis={!!ps} f={() => ps ? null : pickPhotos('')} />
      <Tile I={Link2} b="Add from a link" s="Paste a store link; the name, price and picture fill in" f={() => openK('link')} />
      <Tile I={Lightbulb} b="Gift ideas" s={ai.on ? 'Describe them and set a budget; Claude suggests presents' : "Needs Claude, which isn't available here"} dis={!ai.on} f={() => ai.on ? openK('ideas') : null} /></div></details>
}

export function Wizard({ w, S }) {
  const ai = useAI(), [e, setE] = useState(''), top = useRef(null), focusLast = useRef(false)
  const { mode, why } = useApp(), loc = mode === 'local' && why !== 'chosen'
  const go = n => { set({ ...W, step: n }); setE(''); top.current?.scrollIntoView({ block: 'start' }) }
  const row = (i, p) => set({ ...W, rows: w.rows.map((r, j) => j === i ? { ...r, ...p } : r) })
  const add = () => { focusLast.current = true; set({ ...W, rows: [...w.rows, blank()] }) }
  useEffect(() => { if (!focusLast.current) return; focusLast.current = false; const a = top.current?.querySelectorAll('[data-w=name]'); a?.[a.length - 1]?.focus() }, [w.rows.length])
  const next = () => {
    if (w.step === 1) { const rows = w.rows.map(r => ({ ...r, name: r.name.trim().slice(0, 40), age: String(r.age).trim().slice(0, 12) })).filter(r => r.name), seen = new Set()
      for (const r of rows) { const k = r.name.toLowerCase(); if (seen.has(k)) return setE(r.name + ' is on the list twice.'); seen.add(k) }
      mutate(s => { const gone = s.people.filter(p => !rows.some(r => r.id === p.id)); s.people = s.people.filter(p => rows.some(r => r.id === p.id))
        for (const p of gone) for (const it of Object.values(s.items)) { it.for = it.for.filter(x => x !== p.id); delete it.got[p.id] }
        for (const r of rows) { if (r.id) { const p = s.people.find(x => x.id === r.id); if (p) { p.name = r.name; p.age = r.age } } else { r.id = nid('p'); s.people.push({ id: r.id, name: r.name, age: r.age, note: '', grp: 'family', sizes: { shirt: '', pants: '', shoe: '', other: '' } }) } } }, null)
      set({ ...W, rows: rows.length ? rows : [blank()] }); return go(2) }
    if (w.step === 2) { mutate(s => { for (const p of s.people) { const z = w.sz[p.id]; if (!z) continue; for (const k of ['shirt', 'pants', 'shoe']) p.sizes[k] = String(z[k] || '').trim().slice(0, 20); p.note = String(z.note || '').trim().slice(0, 400); if (bdOk(z.bd)) p.bd = z.bd; else delete p.bd } }, null); return go(3) }
    end() }
  const nav = <div className="mt-4 flex flex-wrap items-center gap-2">{w.step > 1 ? <Button variant="ghost" onClick={() => go(w.step - 1)}>Back</Button> : w.redo && <Button variant="ghost" onClick={end}>Cancel</Button>}<span className="flex-1" />
    {!(w.step === 3 && w.added) && <Button variant="ghost" onClick={() => w.step === 3 ? end() : go(w.step + 1)}>Skip</Button>}<Button onClick={next}>{w.step < 3 ? 'Next' : w.added ? 'Finish' : "Finish, I'll add presents later"}</Button></div>
  const ps = photoSub(ai)
  return <section ref={top} className="mx-auto my-4 w-[min(560px,calc(100%-24px))] rounded-2xl border border-line bg-bg p-4">
    {w.step === 1 && !w.redo && <div className="mb-3 flex items-center gap-3"><img src={logo} alt="" data-logo className="size-24 shrink-0 rounded-3xl bg-[#faf4ec]" /><div><h2 className="font-display text-2xl font-extrabold text-cran">Checked Twice</h2><p className="text-mute">{fam ? 'Every gift, every kid, one list.' : 'Every gift, everyone, one list.'}</p></div></div>}
    <div className="mb-1 flex gap-1.5" aria-hidden="true">{[1, 2, 3].map(i => <i key={i} className={cn('h-1.5 flex-1 rounded-full', i <= w.step ? 'bg-pine' : 'bg-line')} />)}</div><p className="mb-3 text-sm text-mute">Step {w.step} of 3</p>
    {w.step === 1 && <><h2 className="text-xl font-extrabold">Who are you shopping for?</h2><p className="mb-3">Add each person's name. Age is optional and helps Claude read your lists.</p>{onHome ? <div className="mb-3"><Carry onDone={end} /></div> : loc && <p className="mb-3 rounded-lg border border-gold bg-card p-2 text-sm"><b>You're not signed in, so this list stays on this browser only.</b> If you already started a list, open Checked Twice in the browser you used then. Sign in to Claude to keep one list everywhere.</p>}
      {w.rows.map((r, i) => <div key={i} className="mb-2 flex items-end gap-2">
        <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">Name<Input data-w="name" maxLength={40} value={r.name} autoFocus={i === 0 && !r.name} autoComplete="off" enterKeyHint="next" onChange={e => row(i, { name: e.target.value })}
          onKeyDown={e => { if (e.key !== 'Enter') return; e.preventDefault(); if (i === w.rows.length - 1 && e.target.value.trim()) add(); else top.current.querySelectorAll('[data-w=name]')[i + 1]?.focus() }} /></label>
        <label className="flex w-20 flex-col gap-1 text-sm font-semibold">Age<Input maxLength={12} inputMode="numeric" value={r.age} autoComplete="off" onChange={e => row(i, { age: e.target.value })} /></label>
        <Button variant="ghost" size="icon" aria-label={'Remove ' + (r.name || 'this person')} onClick={() => set({ ...W, rows: w.rows.length > 1 ? w.rows.filter((_, j) => j !== i) : [blank()] })}><X size={18} /></Button></div>)}
      <Button variant="ghost" size="sm" onClick={add}><Plus size={16} />Add another person</Button></>}
    {w.step === 2 && <><h2 className="text-xl font-extrabold">Their sizes</h2><p className="mb-3">Fill in what you know. You can change these later.</p>
      {S.people.length ? S.people.map(p => { const z = w.sz[p.id] || { ...p.sizes, note: p.note || '', bd: p.bd || '' }, f = (k, v) => set({ ...W, sz: { ...w.sz, [p.id]: { ...z, [k]: v } } })
        return <div key={p.id} className="mb-3 rounded-xl border border-line p-3"><h3 className="mb-2 font-bold">{p.name}{p.age && <span className="ml-1 text-sm font-normal text-mute">age {p.age}</span>}</h3>
          <div className="grid grid-cols-3 gap-2 text-sm font-semibold">{[['shirt', 'Shirt', 'M'], ['pants', 'Pants (waist x length)', '32x30'], ['shoe', 'Shoes', '10.5']].map(([k, l, ph]) =>
            <label key={k} className="flex flex-col justify-end gap-1">{l}<Input maxLength={20} value={z[k] || ''} placeholder={ph} autoComplete="off" onChange={e => f(k, e.target.value)} /></label>)}
            <div className="col-span-3 flex flex-col gap-1">Birthday (optional)<Bday value={z.bd} onChange={v => f('bd', v)} /></div>
            <label className="col-span-3 flex flex-col gap-1">Note (optional)<Input maxLength={400} value={z.note || ''} placeholder="Likes, dislikes, colors" autoComplete="off" onChange={e => f('note', e.target.value)} /></label></div></div> })
        : <p className="text-mute">No one added yet. Go back to add people, or skip to add presents.</p>}</>}
    {w.step === 3 && <><h2 className="text-xl font-extrabold">Any lists you already have?</h2><p className="mb-3">Bring in what you've got. Each present gets assigned to a person (or Shared, or Each gets one), and you check it before it's added.</p>
      <div className="grid gap-2"><Tile I={ClipboardList} b="Paste a list or import from Notes" s="Copy from Notes, a text or any app" f={() => openPaste('')} /><Tile I={Camera} b="Add photos" s={ps || PHX} dis={!!ps} f={() => ps ? null : pickPhotos('')} /></div>
      {w.added > 0 && <p className="mt-3"><b>{w.added} present{w.added === 1 ? '' : 's'} added.</b> Add more, or finish.</p>}</>}
    <p role="alert" className="mt-2 text-sm font-semibold text-bad">{e}</p>{nav}
  </section>
}
