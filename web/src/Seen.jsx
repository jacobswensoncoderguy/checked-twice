import { useEffect, useMemo, useState } from 'react'
import { Button, Dialog, cn } from './components/ui'
import { useApp } from './store'
import { ChevronLeft, ChevronRight, Eye, Hidden, Lock, Cake } from './icons'

/* Who can see a present (Jake, Dec 23; his pick: the line from option 2, the people list from option 5, the choices from option 1;
   spec figma-visibility/final-01..15 and NOTES.md). The names always come from the server (present_seers), which works them out
   with the list's real rule, so "Everyone" shows exactly who sees it. A value is { pv, hx, vs, st, ad }:
   pv only me, hx hidden from, vs 'list' (the list's usual rule) / 'all' / 'some' (only st), ad 18 and over only. */

const CT = () => window.CT
const fam = () => !!CT()?.see?.fam()
const me = () => CT()?.uid?.() || ''
export const seeOn = () => !!CT()?.see
const nameOf = u => u === me() ? 'You' : (n => n ? n[0].toUpperCase() + n.slice(1) : 'A member')(CT()?.memberName?.(u) || '')
const kidOf = u => fam() && CT()?.see?.kind(u) === 'child'
const and = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]
export const valOf = it => ({ pv: !!it?.pv, hx: [...(it?.hx || [])], vs: it?.vs || 'list', st: [...(it?.st || [])], ad: !!it?.ad })
/* on a friends list "Everyone" means every member, since nobody else sees a present by default there (Dec 23 working default) */
const allVs = () => fam() ? 'list' : 'all'
const choiceOf = v => v.pv ? 'me' : v.vs === 'some' ? 'pick' : v.hx.length ? 'except' : !fam() && v.vs === 'list' ? 'me' : 'all'
const toVal = (c, sel, ad) => c === 'me' ? { pv: true, hx: [], vs: 'list', st: [], ad } : c === 'pick' ? { pv: false, hx: [], vs: 'some', st: sel, ad }
  : { pv: false, hx: c === 'except' ? sel : [], vs: allVs(), st: [], ad }

/* the members linked to the people a present is for: they never see it and never show in a list */
function useFor(f) {
  const S = useApp().S
  return useMemo(() => (S?.people || []).filter(p => (f || []).includes(p.id) && p.member).map(p => ({ id: p.member, name: p.name })), [S, (f || []).join()])
}
/* who would see it with these settings, from the server; null while asking */
export function useSeers(id, v, f) {
  const [r, setR] = useState(null), [bv, setBv] = useState(0), k = JSON.stringify([id, v, f, bv])
  useEffect(() => { const h = () => setBv(x => x + 1); addEventListener('ct-births', h); return () => removeEventListener('ct-births', h) }, [])
  useEffect(() => { let on = true; if (!seeOn()) return; const t = setTimeout(() => CT().see.seers(id, { ...v, for: f }).then(x => on && setR(x || []), () => on && setR([])), 120)
    return () => { on = false; clearTimeout(t) } }, [k])
  return r
}
const COL = ['bg-[#f3ece2]', 'bg-[#ddebe2]', 'bg-[#fbe8c0]', 'bg-[#e3eaf5]', 'bg-[#f7dada]', 'bg-[#ece3f5]']
const ini = u => u === me() ? 'You' : nameOf(u).slice(0, 2)
export function Faces({ ids, max = 4, small }) {
  const all = [...ids].sort((a, b) => (b === me()) - (a === me())), show = all.length > max ? all.slice(0, max - 1) : all
  return <span className="faces inline-flex items-center" aria-hidden="true">{show.map((u, i) => <span key={u} className={cn('-ml-1 grid place-items-center rounded-full border-2 border-bg font-bold text-ink first:ml-0', small ? 'size-5 text-[8px]' : 'size-6 text-[9px]', COL[u === me() ? 0 : 1 + [...u].reduce((a, ch) => a + ch.charCodeAt(0), 0) % (COL.length - 1)])}>{ini(u)}</span>)}
    {all.length > show.length && <span className={cn('-ml-1 grid place-items-center rounded-full border-2 border-bg bg-line font-bold text-ink', small ? 'size-5 text-[8px]' : 'size-6 text-[9px]')}>+{all.length - show.length}</span>}</span>
}
/* the line's words for every case (final-15) */
export function lineText(v, seers) {
  const n = seers ? seers.filter(r => r.sees).length : 0, ad = v.ad ? '18 and over only' : ''
  if (v.pv) return 'Only you'
  if (v.vs === 'some') return 'Only ' + n + (n === 1 ? ' person' : ' people') + (v.ad ? ', 18+' : '')
  if (v.hx.length) return 'Hidden from ' + (v.hx.length > 2 ? v.hx.length + ' people' : and(v.hx.map(nameOf))) + (v.ad ? ', 18+' : '')
  if (!fam() && v.vs === 'list') return 'Only you'
  return ad || (n + (n === 1 ? ' person' : ' people'))
}

/* The line on the present page, in Edit and in Add (final-01, 11, 12). With onSave it saves at once; held = the panel saves it later. */
export function SeeLine({ it, v, f, onSave, className, births }) {
  const [open, setOpen] = useState(false), [bd, setBd] = useState(false), sr = useSeers(it?.id, v, f), sub = lineText(v, sr), warn = v.hx.length || v.vs === 'some' || v.pv
  const forIds = useFor(f).map(x => x.id), nob = births && v.ad && sr ? sr.filter(r => r.no_birthday && r.user_id !== me() && !forIds.includes(r.user_id)).map(r => r.user_id) : []
  const setters = (CT()?.see?.setters() || []).filter(u => u !== me()).map(nameOf)
  if (!seeOn()) return null
  return <>
    <button type="button" className={cn('seel flex min-h-14 w-full items-center gap-3 rounded-xl border border-line bg-bg px-3 py-2 text-left', className)} onClick={() => setOpen(true)} aria-label={'Who can see it: ' + sub}>
      <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold text-ink">Who can see it</span><span className={cn('block truncate text-[13px]', warn ? 'text-cran' : 'text-mute')}>{sub}</span></span>
      {sr && <Faces ids={sr.filter(r => r.sees).map(r => r.user_id)} />}<ChevronRight size={18} /></button>
    {nob.length > 0 && <div className="cdbd mt-2 rounded-xl bg-[#faeac7] p-3 text-[14px] text-ink"><p className="font-semibold">{and(nob.map(nameOf))} {nob.length > 1 ? 'have' : 'has'} no full birthday saved</p>
      {CT()?.see?.canBirth() ? <><p>They can't see it until you add one.</p><Button variant="ghost" className="mt-2 border-line bg-bg" onClick={() => setBd(true)}><Cake size={18} />Add {nob.length} birthday{nob.length > 1 ? 's' : ''}</Button></>
        : <p>They can't see it until one is added.{setters.length ? ' Ask ' + and(setters) + ' to add them.' : ''}</p>}</div>}
    {bd && <AddBirthdays ids={nob} onClose={() => setBd(false)} />}
    {open && <SeeSheet it={it} v={v} f={f} onClose={() => setOpen(false)} onSave={x => { setOpen(false); onSave?.(x) }} />}</>
}

const Radio = ({ on, label, sub, subBad, arrow, onClick, right }) => <div className="flex items-center gap-2">
  <button type="button" role="radio" aria-checked={on} onClick={onClick} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 text-left">
    <span className={cn('grid size-6 shrink-0 place-items-center rounded-full border-2', on ? 'border-pine' : 'border-mute/60')}>{on && <span className="size-3 rounded-full bg-pine" />}</span>
    <span className="min-w-0"><span className="block text-[16px] text-ink">{label}</span>{sub && <span className={cn('block text-[13px]', subBad ? 'text-cran' : 'text-mute')}>{sub}</span>}</span>
    {arrow && !right && <ChevronRight size={18} className="ml-auto" />}</button>{right}</div>

/* The choices (final-02, 05, 06, 08) and, for someone who didn't add it, Leave it / Hide it from more people (09). */
export function SeeSheet({ it, v: v0, f, onClose, onSave }) {
  const mine = !it || it.mine !== false, adder = it?.cb && !mine ? nameOf(it.cb) : '', kid = kidOf(me()), forM = useFor(f), forIds = forM.map(x => x.id)
  const [c, setC] = useState(choiceOf(v0)), [sel, setSel] = useState(c === 'pick' ? v0.st : v0.hx), [ad, setAd] = useState(v0.ad), [step, setStep] = useState(''), [more, setMore] = useState([])
  const [pick, setPick] = useState(null) /* a list being picked: 'except' or 'pick'; Done sets c and sel */
  const adLock = !mine && v0.ad && it?.adb !== me(), v = mine ? toVal(c, sel, ad) : { ...v0, hx: [...new Set([...v0.hx, ...more])], ad: adLock ? true : ad }
  if (v.ad && !v0.ad) v.adb = me() /* whoever turns 18+ on may turn it off again */; else if (!v.ad) delete v.adb
  const sr = useSeers(it?.id, v, f), everyone = useSeers(it?.id, toVal('all', [], false), f)
  const others = (sr || []).filter(r => r.user_id !== me() && !forIds.includes(r.user_id))
  const can = others.filter(r => r.sees).map(r => r.user_id), cant = others.filter(r => !r.sees)
  const why = r => r.no_birthday ? ' (no birthday)' : r.age_block ? ' (under 18)' : kidOf(r.user_id) && !v.hx.includes(r.user_id) ? ' (a kid)' : ''
  const nob = others.filter(r => r.no_birthday).map(r => r.user_id), cb = CT()?.see?.canBirth(), setters = (CT()?.see?.setters() || []).filter(u => u !== me()).map(nameOf)
  const evNames = everyone ? ['You', ...everyone.filter(r => r.sees && r.user_id !== me() && !forIds.includes(r.user_id)).map(r => nameOf(r.user_id))] : []
  const title = (it?.name || 'New present') + (f?.length ? ', for ' + and((useApp().S?.people || []).filter(p => f.includes(p.id)).map(p => p.name)) : '')
  if (pick) return <PickPeople never={(everyone || []).filter(x => !x.sees).map(x => x.user_id)} kind={pick} it={it} sel={pick === 'more' ? more : (pick === c ? sel : [])} forM={forM} onBack={() => setPick(null)}
    onDone={x => { if (pick === 'more') setMore(x); else { setC(pick); setSel(x) } setPick(null) }} />
  if (step === 'bd') return <AddBirthdays ids={nob} onClose={() => setStep('')} />
  const box = <div className="mt-3 rounded-xl bg-card p-3 text-[13px]">
    <p className="flex gap-2 text-pine"><Eye size={16} /><span>Can see it: {['You', ...can.map(nameOf)].join(', ')}</span></p>
    {cant.length > 0 && <p className="mt-1 flex gap-2 text-cran"><Hidden size={16} /><span>Can't see it: {cant.map(r => nameOf(r.user_id) + why(r)).join(', ')}</span></p>}
    <p className="mt-1 text-mute">{forM.length ? and(forM.map(x => x.name)) + ' never ' + (forM.length > 1 ? 'see' : 'sees') + ' presents for ' + and(forM.map(x => x.name)) + '. ' : ''}Nobody gets a sign that something is hidden.</p></div>
  const adRow = <div className="mt-3 border-t border-line pt-3"><div className="flex items-center gap-3"><span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold">18 and over only</span><span className="block text-[13px] text-mute">Goes by the birthdays saved in the app</span></span>
    <button type="button" role="switch" aria-checked={mine ? ad : adLock || ad} aria-label="18 and over only" disabled={adLock} onClick={() => setAd(!ad)} className={cn('relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-60', (mine ? ad : adLock || ad) ? 'bg-pine' : 'bg-[#cfc8c4]')}><span className={cn('absolute left-0 top-0.5 size-6 rounded-full bg-white shadow transition-transform', (mine ? ad : adLock || ad) ? 'translate-x-[22px]' : 'translate-x-0.5')} /></button></div>
    {adLock && <p className="mt-1 text-[13px] text-mute">Only {adder || 'the person who added it'} can turn this off.</p>}
    {v.ad && nob.length > 0 && <div className="mt-3 rounded-xl bg-[#faeac7] p-3 text-[14px] text-ink"><p className="font-semibold">{and(nob.map(nameOf))} {nob.length > 1 ? 'have' : 'has'} no full birthday saved</p>
      {cb ? <><p>They can't see it until you add one.</p><Button variant="ghost" className="mt-2 border-line bg-bg" onClick={() => setStep('bd')}><Cake size={18} />Add {nob.length} birthday{nob.length > 1 ? 's' : ''}</Button></>
        : <p>They can't see it until one is added.{setters.length ? ' Ask ' + and(setters) + ' to add them.' : ''}</p>}</div>}</div>
  return <Dialog sheet open onOpenChange={o => !o && onClose()} title="Who can see it" desc={title}>
    {mine ? <div role="radiogroup" aria-label="Who can see it">
      <Radio on={c === 'all'} label="Everyone" sub={evNames.join(', ')} onClick={() => { setC('all'); setSel([]) }} />
      <Radio on={c === 'except'} label="Everyone except..." sub={c === 'except' ? sel.map(nameOf).join(', ') : ''} subBad arrow onClick={() => setPick('except')} right={c === 'except' && <Button size="sm" variant="ghost" className="rounded-full" onClick={() => setPick('except')}>Change</Button>} />
      {!kid && <Radio on={c === 'pick'} label="Only people I pick" sub={c === 'pick' ? sel.map(nameOf).join(', ') : ''} arrow onClick={() => setPick('pick')} right={c === 'pick' && <Button size="sm" variant="ghost" className="rounded-full" onClick={() => setPick('pick')}>Change</Button>} />}
      {!kid && <Radio on={c === 'me'} label="Only me" onClick={() => { setC('me'); setSel([]) }} />}
      {kid && <p className="mt-1 text-[13px] text-mute">Parents on this list can see everything you add. To keep a present a surprise for one parent, pick Everyone except.</p>}</div>
      : <div><p className="mb-2 rounded-xl bg-[#faeac7] p-3 text-[14px]">{adder || 'Someone else'} added this. You can hide it from more people. Only {adder || 'they'} can show it to more.</p>
        <div role="radiogroup" aria-label="Who can see it"><Radio on={!more.length} label="Leave it as it is" sub={sr && !more.length ? ['You', ...can.map(nameOf)].join(', ') : ''} onClick={() => setMore([])} />
          <Radio on={!!more.length} label="Hide it from more people" sub={more.map(nameOf).join(', ')} subBad arrow onClick={() => setPick('more')} right={more.length > 0 && <Button size="sm" variant="ghost" className="rounded-full" onClick={() => setPick('more')}>Change</Button>} /></div></div>}
    {adRow}{sr && box}
    <Button className="mt-4 min-h-12 w-full" onClick={() => onSave(v)}>Save</Button>
  </Dialog>
}

/* Hide it from who? / Show it to who? (final-03, 04, 10). Kids only see what they add, so in Everyone except a kid is locked;
   in Only people I pick the adder can tick one. Someone else's hide is locked, and so is whoever added it. */
function PickPeople({ kind, it, sel: s0, forM, never = [], onBack, onDone }) {
  const [sel, setSel] = useState(s0), mine = !it || it.mine !== false, lockedBy = it ? CT()?.see?.locked(it.id) || [] : []
  const ids = (CT()?.mem?.() || []).map(m => m.id).filter(u => !forM.some(x => x.id === u)), show = kind === 'pick'
  const row = u => {
    const kid = kidOf(u), isAdder = !mine && u === it?.cb, other = lockedBy.includes(u) || (!mine && it?.hx?.includes(u))
    /* someone the server says never sees it (it's for them, say) isn't offered as "Will see it" (testers, Dec 24) */
    const lock = isAdder ? 'Added it, so always sees it' : other ? 'Only ' + (it?.cb ? nameOf(it.cb) : 'they') + ' can change this' : !show && kid ? 'Kids only see what they add' : !show && never.includes(u) && !sel.includes(u) ? "Can't see it" : ''
    const on = show ? sel.includes(u) : sel.includes(u) || other, see = show ? on : !on
    return <li key={u}><button type="button" role="checkbox" aria-checked={on} disabled={!!lock} onClick={() => setSel(on ? sel.filter(x => x !== u) : [...sel, u])}
      className={cn('flex min-h-16 w-full items-center gap-3 rounded-xl border px-3 text-left disabled:cursor-default', lock ? 'border-line bg-card opacity-80' : on ? (show ? 'border-pine bg-[#dfece3]' : 'border-cran bg-[#f7e1e1]') : 'border-line bg-bg')}>
      <Faces ids={[u]} max={1} /><span className="min-w-0 flex-1"><span className="block text-[16px] font-semibold text-ink">{nameOf(u)}</span>
        <span className={cn('block text-[13px]', lock ? 'text-mute' : see ? 'text-pine' : 'text-cran')}>{lock || (show && kid && on ? 'A kid. Will see this one.' : see ? 'Will see it' : "Won't see it")}</span></span>
      {lock ? <Lock size={18} /> : <span className={cn('grid size-6 place-items-center rounded-md border-2', on ? 'border-pine bg-pine text-white' : 'border-mute/60')}>{on && <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}</span>}</button></li>
  }
  const head = show ? 'Show it to who?' : 'Hide it from who?', sub = kind === 'more' ? 'Pick one person or several.' : show ? "Pick one person or several. Anyone who joins the list later won't see it." : 'Pick one person or several. Anyone who joins the list later will see it.'
  const sorted = [...ids].sort((a, b) => (a === it?.cb ? -1 : b === it?.cb ? 1 : 0))
  return <Dialog sheet open onOpenChange={o => !o && onBack()} title={head} desc={sub}>
    <button type="button" className="-mt-1 mb-2 inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-pine" onClick={onBack}><ChevronLeft size={18} />Back</button>
    {/* nobody else has joined yet (testers, Dec 24: it opened empty) */}
    {!ids.length && <p className="rounded-xl border border-line bg-card p-3 text-sm">Nobody else has joined this list yet. Invite people from Household and sharing, then pick them here.</p>}
    <ul className="flex max-h-[52vh] flex-col gap-2 overflow-y-auto">{(kind === 'more' ? sorted : ids).map(row)}</ul>
    {forM.length > 0 && <p className="mt-3 text-[13px] text-mute">{and(forM.map(x => x.name))} {forM.length > 1 ? "aren't" : "isn't"} here because it's for {and(forM.map(x => x.name))}.</p>}
    <Button className="mt-4 min-h-12 w-full" disabled={!sel.length} onClick={() => onDone(sel)}>Done</Button>
  </Dialog>
}

/* Add birthdays (final-07): only the people missing one; saving some and skipping others is fine. A full birthday on the
   person linked to them is offered, not saved, until Save birthdays. */
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
function AddBirthdays({ ids, onClose }) {
  const [d, setD] = useState(() => Object.fromEntries(ids.map(u => { const b = CT()?.see?.bd(u) || '', m = /^(?:(\d{4})-)?(\d\d)-(\d\d)$/.exec(b); return [u, m ? { y: m[1] || '', m: String(+m[2]), d: String(+m[3]) } : { y: '', m: '', d: '' }] })))
  const [e, setE] = useState(''), [busy, setBusy] = useState(false), yr = new Date().getFullYear()
  const full = x => x.y && x.m && x.d, sel = 'min-h-11 min-w-0 flex-1 rounded-lg border border-line bg-bg px-2 text-[15px]'
  const save = async () => { setBusy(true); setE('')
    try { for (const u of ids) { const x = d[u]; if (!full(x)) continue; const iso = x.y + '-' + String(x.m).padStart(2, '0') + '-' + String(x.d).padStart(2, '0'), t = new Date(iso + 'T12:00:00')
      if (isNaN(t) || t.getMonth() + 1 !== +x.m) throw Object.assign(new Error('date'), { msg: nameOf(u) + "'s birthday isn't a real date." }); await CT().see.setBirth(u, iso) } dispatchEvent(new Event('ct-births')); onClose() }
    catch (er) { setE(er.msg || er.message || "Those birthdays didn't save. Try again.") } finally { setBusy(false) } }
  return <Dialog sheet open onOpenChange={o => !o && onClose()} title="Add birthdays" desc="Only people missing one are here">
    <div className="flex flex-col gap-4">{ids.map(u => { const x = d[u], up = p => setD({ ...d, [u]: { ...x, ...p } }), had = CT()?.see?.bd(u) || ''
      return <div key={u}><div className="mb-1 flex items-center gap-2"><Faces ids={[u]} max={1} /><span><b className="block text-[15px]">{nameOf(u)}</b><span className="text-[13px] text-mute">{/^\d\d-\d\d$/.test(had) ? 'Year missing' : /^\d{4}-/.test(had) ? 'From their list entry. Check it, then save.' : 'No birthday saved'}</span></span></div>
        <div className="flex gap-2"><select aria-label={nameOf(u) + ' month'} className={sel} value={x.m} onChange={ev => up({ m: ev.target.value })}><option value="">Month</option>{MON.map((m, i) => <option key={m} value={String(i + 1)}>{m}</option>)}</select>
          <select aria-label={nameOf(u) + ' day'} className={sel} value={x.d} onChange={ev => up({ d: ev.target.value })}><option value="">Day</option>{Array.from({ length: 31 }, (_, i) => <option key={i} value={String(i + 1)}>{i + 1}</option>)}</select>
          <select aria-label={nameOf(u) + ' year'} className={sel} value={x.y} onChange={ev => up({ y: ev.target.value })}><option value="">Year</option>{Array.from({ length: 100 }, (_, i) => String(yr - i)).map(y => <option key={y} value={y}>{y}</option>)}</select></div></div> })}</div>
    <p className="mt-3 text-[13px] text-mute">Anyone 18 or over sees 18+ presents as soon as you save. Skip anyone you don't know.</p>
    {e && <p className="mt-2 text-sm text-bad" role="alert">{e}</p>}
    <Button className="mt-4 min-h-12 w-full" disabled={busy || !ids.some(u => full(d[u]))} onClick={save}>Save birthdays</Button>
  </Dialog>
}

/* Marks on the list (final-13): 18+ for everyone who can see it; who it's hidden from, or Only you, only for whoever set it. */
export function SeeMarks({ it }) {
  if (!seeOn() || !it) return null
  const mineSet = it.mine !== false
  return <>{it.ad && <span className="rounded-full bg-gold px-1.5 text-[11px] font-bold leading-[18px] text-ink">18+</span>}
    {mineSet && it.pv && <span className="inline-flex items-center gap-1 text-[12px] text-mute"><Lock size={14} />Only you</span>}
    {mineSet && !it.pv && it.vs === 'some' && <span className="inline-flex items-center gap-1 text-[12px] text-mute" aria-label={'Only ' + and(it.st.map(nameOf))}><Eye size={14} /><Faces ids={it.st} max={3} small /></span>}
    {mineSet && !it.pv && it.vs !== 'some' && it.hx.length > 0 && <span className="inline-flex items-center gap-1 text-[12px] text-mute" aria-label={'Hidden from ' + and(it.hx.map(nameOf))}><Hidden size={14} /><Faces ids={it.hx} max={3} small /></span>}</>
}

/* Is this for adults only? (Jake, Dec 23; his pick: option 1, the question box; spec figma-18-alert/option-1*.png and NOTES.md).
   The server checks a present's words against a list nobody can read and sends back only the word that matched. Only whoever
   added the present is asked, never a kid or anyone whose birthday says under 18 (the server answers nothing for them).
   Nothing changes until they say yes; No is kept on the present (n18) and it asks again only if a rename brings a new word. */
const textOf = it => [it?.brand, it?.name, it?.store, it?.note].filter(Boolean).join(' ')
const askable = it => seeOn() && it && it.mine !== false && !it.ad && !it.pv
export function useAdult(text, skip) {
  const [w, setW] = useState('')
  useEffect(() => { let on = true; setW(''); if (skip || !seeOn() || !CT().see.adult || String(text || '').trim().length < 3) return
    const t = setTimeout(() => CT().see.adult([text]).then(r => on && setW(r?.[0] || ''), () => {}), 250); return () => { on = false; clearTimeout(t) } }, [text, skip])
  return w
}
export const asked = (it, w) => !!w && String(it?.n18 || '').toLowerCase() === w.toLowerCase()
export function AdultAsk({ word, onYes, onNo, className }) {
  return <div className={cn('adask rounded-xl bg-[#faeac7] p-3 text-ink', className)} role="group" aria-label="Is this for adults only?">
    <p className="text-[15px] font-semibold">Is this for adults only?</p>
    <p className="text-[13px]">Asking because the name says "{word}". If yes, only people 18 and over see it.</p>
    <div className="mt-2 flex items-center gap-2"><button type="button" className="min-h-11 rounded-full border border-line bg-bg px-4 text-[15px] font-semibold text-pine" onClick={onYes}>Yes, 18+</button>
      <button type="button" className="min-h-11 rounded-full border border-line bg-bg px-4 text-[15px] font-semibold text-pine" onClick={onNo}>No</button>
      <span className="ml-auto whitespace-nowrap text-[12px] text-mute">Only you see this</span></div></div>
}
/* the present's own page: the box, then Yes sets 18+ (any people choices stay), No is kept */
export function AdultOnPage({ it, save, className }) {
  const w = useAdult(textOf(it), !askable(it))
  if (!askable(it) || !w || asked(it, w)) return null
  return <AdultAsk className={className} word={w} onYes={() => save({ ad: true }, 'Only people 18 and over see ' + it.name + ' now.')} onNo={() => save({ n18: w.toLowerCase() }, "We'll only ask again if you rename it.")} />
}
/* Several at once (a list made before this check): checked once per list, one line, then one page; nothing starts as Yes. */
export function AdultLook({ items, save }) {
  const key = 'ct.a18.' + (CT()?.see?.hid?.() || ''), [hits, setHits] = useState(null), [open, setOpen] = useState(false), [ans, setAns] = useState({})
  const mine = useMemo(() => (items || []).filter(it => askable(it) && !it.gone && !String(it.id).startsWith('w~')), [items])
  useEffect(() => { if (!seeOn() || !CT().see.adult || !mine.length || localStorage.getItem(key)) return; let on = true
    CT().see.adult(mine.map(textOf)).then(r => { if (!on) return; localStorage.setItem(key, '1'); setHits(mine.map((it, i) => [it, r?.[i] || '']).filter(([it, w]) => w && !asked(it, w))) }, () => {})
    return () => { on = false } }, [mine.length])
  const left = (hits || []).filter(([it]) => !it.ad && !it.n18)
  if (!left.length && !open) return null
  const done = () => { for (const [it, w] of hits || []) { const a = ans[it.id]; if (a === 'y') save(it, { ad: true }); else if (a === 'n') save(it, { n18: w.toLowerCase() }) } setOpen(false); setHits([]) }
  return <>{!open && <div className="mb-3 flex items-center gap-3 rounded-xl bg-[#faeac7] px-3 py-2 text-ink"><span className="min-w-0 flex-1"><b className="block text-[15px]">{left.length} present{left.length > 1 ? 's' : ''} may be for adults only</b><span className="text-[13px]">From a check of your list</span></span>
      <button type="button" className="min-h-11 rounded-full border border-line bg-bg px-4 text-[15px] font-semibold text-pine" onClick={() => setOpen(true)}>Look</button></div>}
    {open && <Dialog sheet open onOpenChange={o => !o && setOpen(false)} title="Are any of these for adults only?" desc="Only people 18 and over will see the ones you say yes to.">
      <ul className="flex max-h-[56vh] flex-col gap-2 overflow-y-auto">{left.map(([it]) => { const a = ans[it.id], b = (on, l, v) => <button type="button" aria-pressed={on} className={cn('min-h-11 rounded-full border px-4 text-[15px] font-semibold', on ? 'border-pine bg-pine text-white' : 'border-line bg-bg text-pine')} onClick={() => setAns({ ...ans, [it.id]: on ? undefined : v })}>{l}</button>
        return <li key={it.id} className="rounded-xl border border-line bg-bg p-3"><b className="block text-[15px]">{it.name}</b><div className="mt-2 flex gap-2">{b(a === 'y', 'Yes, 18+', 'y')}{b(a === 'n', 'No', 'n')}</div></li> })}</ul>
      <p className="mt-3 text-[13px] text-mute">Only you see this question.</p>
      <Button className="mt-4 min-h-12 w-full" onClick={done}>Done</Button></Dialog>}</>
}
