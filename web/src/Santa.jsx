/* Secret Santa draw (Jake, Dec 9 and 11). Whoever runs the list picks who's in it, then each person draws a name, with a
   short shuffle before the name shows. On the site the server keeps who drew whom, so nobody can read the pairs, the
   organizer included. On the two artifacts the draw is saved with the list, so it works on the honor system. */
import { useState, useEffect, useSyncExternalStore } from 'react'
import { useReducedMotion } from 'motion/react'
import { Gift } from 'lucide-react'
import { mutate, shared, getS, uidOf } from './store'
import { Button, Dialog, cn } from './components/ui'
import { ask } from './ask'
import { ssPick } from './model'
import { say, Stuck } from './oops'

const W = 'mx-auto w-[min(760px,calc(100%-24px))]'
const site = () => shared() && !!window.CT?.ss
/* the site's draw as last read: undefined = not read or not available yet (before the server part is on), null = none */
let srv, ver = 0, dlg = null, me = false; const subs = new Set(), emit = () => { ver++; subs.forEach(f => f()) }
const useVer = () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => ver)
const refresh = async () => { if (!site()) return; try { srv = await window.CT.ss.state() } catch (e) { srv = undefined } emit() }
/* On the two artifacts the label is remembered per account on this phone, and cleared whenever someone opens the draw, so
   passing the phone around never shows one person's match to the next (reviewer, Dec 11). */
const WK = () => 'ct-ss-who:' + uidOf(), forget = () => { try { localStorage.removeItem(WK()) } catch (e) { } }
/* me: open straight to your own name (See my name); otherwise the draw lists everyone you may draw for, so the
   phone can be passed to people with no account even when you're in the draw too (live check, Dec 11) */
const openSS = (m, self = false) => { if (m === 'draw' && !site()) forget(); dlg = m; me = self; emit(); refresh() }

/* { ids, drawn, names } or null; undefined while the site's draw can't be read */
function useDraw(S) { useVer()
  if (site()) return srv === undefined ? undefined : srv && { ids: srv.ids || [], drawn: srv.drawn || [], names: srv.names || {} }
  return S.ss ? { ids: S.ss.ids, drawn: Object.keys(S.ss.m), names: {} } : null }
const nm = (S, d, id) => S.people.find(p => p.id === id)?.name || d?.names[id] || 'Someone'
/* the name you drew, for the label on that person's section: on the site the server gives back only your own; on the two
   artifacts this phone remembers who drew here (honor system). Nothing shows while the name is still spinning. */
let mt = null, hold = false
export function useMySanta(S, myP) { const d = useDraw(S)
  if (!d || hold) return ''
  if (site()) { if (!myP || !d.drawn.includes(myP)) return ''
    if (mt?.id === myP) return mt.to || ''
    mt = { id: myP }; window.CT.ss.draw(myP).then(to => { mt = { id: myP, to }; emit() }, () => { mt = null }); return '' }
  let who = myP && S.ss.m[myP] ? myP : ''; if (!who) try { who = localStorage.getItem(WK()) || '' } catch (e) { }
  return S.ss.m[who] || '' }
const runs = () => !site() || !!window.CT.list?.()?.runs
const kept = ok => { if (!ok) throw new Error('not saved') }
const act = {
  start: async ids => site() ? window.CT.ss.start(ids) : kept(mutate(S => { S.ss = { ids, m: {} } }, null, false)),
  stop: async () => site() ? window.CT.ss.stop() : kept(mutate(S => { delete S.ss }, null, false)),
  draw: async id => { if (site()) return window.CT.ss.draw(id)
    const s = getS().ss; if (!s?.ids.includes(id)) throw new Error('gone'); if (s.m[id]) return s.m[id]
    const p = ssPick(s, id); if (!p) throw new Error('none'); kept(mutate(S => { S.ss.m[id] = p }, null, false)); return p }
}

/* the button in the list's settings, for whoever runs the list */
export function SantaBtn({ S, ro }) { const d = useDraw(S); useEffect(() => { refresh() }, [])
  if (ro || d === undefined || !runs()) return null
  return <button type="button" onClick={() => openSS('setup')} className="min-h-9 rounded-full border border-white/40 px-3 font-semibold">Secret Santa draw</button> }

/* the line on the page while a draw is on (and, on the site, when the list was set up for Secret Santa but nobody has started it) */
export function SantaBar({ S, myP, ss, list }) { const d = useDraw(S); useEffect(() => { refresh() }, [list])
  if (d === undefined) return null
  if (!d) return ss && runs() ? <div className={cn(W, 'mb-3 flex items-center gap-3 rounded-xl border border-line bg-card p-3')}>
    <Gift size={20} className="shrink-0 text-cran" aria-hidden="true" /><span className="flex-1">Secret Santa: nobody has drawn names yet.</span>
    <Button size="sm" onClick={() => openSS('setup')}>Start the draw</Button></div> : null
  const all = d.drawn.length >= d.ids.length, mine = site() && d.drawn.includes(myP)
  return <div className={cn(W, 'mb-3 flex flex-wrap items-center gap-3 rounded-xl border border-gold/60 bg-card p-3')}>
    <Gift size={20} className="shrink-0 text-cran" aria-hidden="true" />
    <span className="min-w-40 flex-1"><b>Secret Santa draw</b> · {all ? 'everyone has drawn' : `${d.drawn.length} of ${d.ids.length} have drawn`}</span>
    <Button size="sm" onClick={() => openSS('draw', mine)}>{mine || all ? 'See my name' : 'Draw a name'}</Button></div> }

export function SantaDlg({ S, myP }) { useVer(); const d = useDraw(S), [st, setSt] = useState({}), still = useReducedMotion()
  const close = () => { dlg = null; setSt({}); emit() }, err = m => setSt(s => ({ ...s, busy: false, err: m }))
  const people = S.people.filter(p => !p.pv), pick = st.pick || people.map(p => p.id)
  const start = async () => { setSt(s => ({ ...s, busy: true })); try { await act.start(pick); await refresh(); dlg = 'draw'; setSt({}) } catch (e) { err(say(e, 'start the draw')) } }
  const stop = async () => { if (!await ask({ title: 'End the Secret Santa draw?', body: 'Everyone\'s drawn names are cleared, and nobody can see them again.', yes: 'End the draw', danger: true })) return
    try { await act.stop(); await refresh(); close() } catch (e) { err(say(e, 'end the draw')) } }
  const draw = async id => { setSt({ busy: true, who: id }); hold = true; try { const to = await act.draw(id); refresh()
      const keep = () => { hold = false; if (site()) { if (id === myP) mt = { id, to } } else try { localStorage.setItem(WK(), id) } catch (e) { } emit() }
      setSt({ who: id, to, spin: !still }); if (still) keep(); else setTimeout(() => { keep(); setSt(s => s.to === to ? { ...s, spin: false } : s) }, 1800) }
    catch (e) { hold = false; emit(); err(say(e.message === 'none' ? { why: 'No names are left to draw' } : e, 'draw a name')) } }
  /* on the site you draw for yourself, or for someone with no account yet (pass the phone) */
  const uid = site() ? window.CT.uid() : '', mayFor = id => !site() || !S.people.find(p => p.id === id)?.member || S.people.find(p => p.id === id)?.member === uid
  const fixed = site() && d?.ids.includes(myP) && (me || !d.ids.some(id => id !== myP && mayFor(id))) ? myP : ''
  useEffect(() => { if (dlg === 'draw' && fixed && !st.who && !st.busy && !st.err) draw(fixed) }, [dlg, fixed])
  const open = !!dlg && d !== undefined
  return <Dialog open={open} onOpenChange={o => !o && close()} title={dlg === 'setup' ? 'Secret Santa draw' : st.to ? (st.spin ? 'Drawing a name…' : "You're Secret Santa for") : 'Draw a name'}>
    {dlg === 'setup' && (d ? <div className="flex flex-col gap-3"><p>{d.drawn.length} of {d.ids.length} have drawn: {d.ids.map(id => nm(S, d, id)).join(', ')}.</p>
        <div className="flex flex-wrap gap-2"><Button onClick={() => openSS('draw')}>Draw a name</Button><Button variant="ghost" onClick={stop}>End this draw</Button></div></div>
      : <div className="flex flex-col gap-3"><p className="text-mute">Pick who's in it. Each person then draws one name. Nobody draws themselves, and {site() ? 'nobody can see who drew whom, you included.' : 'the names are saved with this list, so it works on the honor system: each person taps only their own name.'}</p>
        <fieldset className="flex flex-col gap-1"><legend className="sr-only">Who's in the draw</legend>{people.map(p => <label key={p.id} className="flex min-h-10 items-center gap-3">
          <input type="checkbox" className="size-5 accent-pine" checked={pick.includes(p.id)} onChange={e => setSt(s => ({ ...s, pick: e.target.checked ? [...pick, p.id] : pick.filter(x => x !== p.id) }))} />{p.name}</label>)}</fieldset>
        {pick.length < 3 && <p className="text-sm text-mute">Pick at least 3 people.</p>}
        <Button disabled={pick.length < 3 || st.busy} onClick={start}>Start the draw</Button></div>)}
    {dlg === 'draw' && d && (st.to ? <Reveal S={S} d={d} st={st} done={close} />
      : fixed ? (st.err ? <Stuck msg={st.err} /> : <p className="text-mute">Drawing…</p>)
      : <div className="flex flex-col gap-2"><p className="text-mute">Who are you? Tap your own name.{site() ? '' : ' Keep to your own: anyone could tap someone else\'s.'}</p>
        {d.ids.filter(mayFor).map(id => <Button key={id} variant="ghost" disabled={st.busy} className="justify-between" onClick={() => draw(id)}><span>{nm(S, d, id)}</span><span className="text-sm font-normal text-mute">{d.drawn.includes(id) ? 'See my name again' : 'Draw'}</span></Button>)}
        {site() && d.ids.some(id => !mayFor(id)) && <p className="text-sm text-mute">People with their own account draw on their own phone.</p>}</div>)}
    {dlg === 'draw' && !d && <p>There's no Secret Santa draw on this list right now.</p>}
    {!fixed && <Stuck msg={st.err} className="mt-2" />}
  </Dialog> }

/* the shuffle: names flick past for a moment, then the drawn name stays */
function Reveal({ S, d, st, done }) { const names = d.ids.filter(i => i !== st.who).map(i => nm(S, d, i)), [i, setI] = useState(0)
  useEffect(() => { if (!st.spin) return; const t = setInterval(() => setI(n => n + 1), 90); return () => clearInterval(t) }, [st.spin])
  return <div className="flex flex-col items-center gap-4 text-center">
    <div aria-live={st.spin ? 'off' : 'polite'} className={cn('grid min-h-24 w-full place-items-center rounded-2xl border-2 px-4 font-display text-3xl font-extrabold', st.spin ? 'border-line text-mute' : 'border-gold bg-act text-head')}>{st.spin ? names[i % names.length] : nm(S, d, st.to)}</div>
    {!st.spin && <><p className="text-mute">{nm(S, d, st.who)}, keep it secret. You can see it again anytime from the Secret Santa line on the page.</p><Button onClick={done} autoFocus>Done</Button></>}
  </div> }
