/* Secret Santa draw (Jake, Dec 9 and 11). Whoever runs the list picks who's in it, then each person draws a name, with a
   short shuffle before the name shows. On the site the server keeps who drew whom, so nobody can read the pairs, the
   organizer included. On the two artifacts the draw is saved with the list, so it works on the honor system. */
import { useState, useEffect, useSyncExternalStore } from 'react'
import { useReducedMotion } from 'motion/react'
import { Gift } from 'lucide-react'
import { mutate, shared, getS } from './store'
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
/* me: open straight to your own name (See my name); otherwise the draw lists everyone you may draw for, so the
   phone can be passed to people with no account even when you're in the draw too (live check, Dec 11) */
const openSS = (m, self = false) => { dlg = m; me = self; emit(); refresh() }

/* { ids, drawn, names } or null; undefined while the site's draw can't be read */
function useDraw(S) { useVer()
  if (site()) return srv === undefined ? undefined : srv && { ids: srv.ids || [], drawn: srv.drawn || [], names: srv.names || {} }
  return S.ss ? { ids: S.ss.ids, drawn: Object.keys(S.ss.m), names: {} } : null }
const nm = (S, d, id) => S.people.find(p => p.id === id)?.name || d?.names[id] || 'Someone'
/* the name you drew, for the label on that person's section: on the site the server gives back only your own; on the two
   artifacts the draw saved with the list gives it. Nothing shows while the name is still spinning. */
let mt = null, hold = false
export function useMySanta(S, myP) { const d = useDraw(S)
  if (!d || hold) return ''
  if (site()) { if (!myP || !d.drawn.includes(myP)) return ''
    if (mt?.id === myP) return mt.to || ''
    mt = { id: myP }; window.CT.ss.draw(myP).then(to => { mt = { id: myP, to }; emit() }, () => { mt = null }); return '' }
  return (myP && S.ss.m[myP]) || '' }
const runs = () => !site() || !!window.CT.list?.()?.runs
/* who this phone may draw for: on the site, yourself or anyone with no account yet (pass the phone) */
const mayFor = (S, id) => { const m = S.people.find(p => p.id === id)?.member; return !site() || !m || m === window.CT.uid() }
/* A pick is shown again only with the 4-digit code its person set when they drew, so whoever holds a shared phone can't
   peek (reviewer, Dec 11). Your own person on the site needs none: only your account can draw for it. On the site the
   server keeps the code; on the two artifacts its hash is saved with the draw (honor system, like the draw itself). */
const coded = (myP, id) => !(site() && id === myP)
/* a short scramble, not real protection: the artifacts' draw is on the honor system anyway */
const hashOf = (id, c) => { let h = 2166136261; for (const ch of 'ct-ss:' + id + ':' + c) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h.toString(16).padStart(8, '0') }
const NOPE = { why: 'That code does not match' }
const kept = ok => { if (!ok) throw new Error('not saved') }
const act = {
  start: async ids => site() ? window.CT.ss.start(ids) : kept(mutate(S => { S.ss = { ids, m: {} } }, null, false)),
  stop: async () => site() ? window.CT.ss.stop() : kept(mutate(S => { delete S.ss }, null, false)),
  draw: async (id, code) => { if (site()) return window.CT.ss.draw(id, code)
    const s = getS().ss, h = hashOf(id, code); if (!s?.ids.includes(id)) throw new Error('gone')
    if (s.m[id]) { if (s.k?.[id] !== h) throw NOPE; return s.m[id] }
    const p = ssPick(s, id); if (!p) throw new Error('none'); kept(mutate(S => { S.ss.m[id] = p; S.ss.k = { ...S.ss.k, [id]: h } }, null, false)); return p }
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
    <span className="flex gap-2">{/* the two buttons wrap together, never one alone on a row */}
      <Button size="sm" onClick={() => openSS('draw', mine)}>{mine || all ? 'See my name' : 'Draw a name'}</Button>
      {mine && d.ids.some(id => id !== myP && mayFor(S, id)) && <Button size="sm" variant="ghost" onClick={() => openSS('draw')}>Pass the phone</Button>}</span></div> }

export function SantaDlg({ S, myP }) { useVer(); const d = useDraw(S), [st, setSt] = useState({}), still = useReducedMotion()
  const close = () => { dlg = null; setSt({}); emit() }, err = m => setSt(s => ({ ...s, busy: false, err: m }))
  const people = S.people.filter(p => !p.pv), pick = st.pick || people.map(p => p.id)
  const start = async () => { setSt(s => ({ ...s, busy: true })); try { await act.start(pick); await refresh(); dlg = 'draw'; setSt({}) } catch (e) { err(say(e, 'start the draw')) } }
  const stop = async () => { if (!await ask({ title: 'End the Secret Santa draw?', body: 'Everyone\'s drawn names are cleared, and nobody can see them again.', yes: 'End the draw', danger: true })) return
    try { await act.stop(); await refresh(); close() } catch (e) { err(say(e, 'end the draw')) } }
  const draw = async (id, code) => { setSt({ busy: true, who: id }); hold = true; try { const to = await act.draw(id, code); refresh()
      const keep = () => { hold = false; if (site() && id === myP) mt = { id, to }; emit() }
      setSt({ who: id, to, spin: !still, c: !!code }); if (still) keep(); else setTimeout(() => { keep(); setSt(s => s.to === to ? { ...s, spin: false } : s) }, 1800) }
    catch (e) { hold = false; emit(); setSt(s => ({ ...s, ask: coded(myP, id) ? id : null }))
      err(e.why ? say(e) : say(e.message === 'none' ? { why: 'No names are left to draw' } : e, 'draw a name')) } }
  const go = e => { e.preventDefault(); const c = new FormData(e.currentTarget).get('c')?.trim() || ''
    if (!/^[0-9]{4}$/.test(c)) return err('Type 4 numbers.'); draw(st.ask, c) }
  const fixed = site() && d?.ids.includes(myP) && (me || !d.ids.some(id => id !== myP && mayFor(S, id))) ? myP : ''
  useEffect(() => { if (dlg === 'draw' && fixed && !st.who && !st.busy && !st.err) draw(fixed) }, [dlg, fixed])
  const open = !!dlg && d !== undefined, coding = st.ask && !st.to, again = coding && d?.drawn.includes(st.ask)
  return <Dialog open={open} onOpenChange={o => !o && close()} title={dlg === 'setup' ? 'Secret Santa draw' : st.to ? (st.spin ? 'Drawing a name…' : "You're Secret Santa for") : coding ? nm(S, d, st.ask) + (again ? ', type your code' : ', pick a code') : 'Draw a name'}>
    {dlg === 'setup' && (d ? <div className="flex flex-col gap-3"><p>{d.drawn.length} of {d.ids.length} have drawn: {d.ids.map(id => nm(S, d, id)).join(', ')}.</p>
        <div className="flex flex-wrap gap-2"><Button onClick={() => openSS('draw')}>Draw a name</Button><Button variant="ghost" onClick={stop}>End this draw</Button></div></div>
      : <div className="flex flex-col gap-3"><p className="text-mute">Pick who's in it. Each person then draws one name. Nobody draws themselves, and {site() ? 'nobody can see who drew whom, you included.' : 'the names are saved with this list, so it works on the honor system: each person taps only their own name.'}</p>
        <fieldset className="flex flex-col gap-1"><legend className="sr-only">Who's in the draw</legend>{people.map(p => <label key={p.id} className="flex min-h-10 items-center gap-3">
          <input type="checkbox" className="size-5 accent-pine" checked={pick.includes(p.id)} onChange={e => setSt(s => ({ ...s, pick: e.target.checked ? [...pick, p.id] : pick.filter(x => x !== p.id) }))} />{p.name}</label>)}</fieldset>
        {pick.length < 3 && <p className="text-sm text-mute">Pick at least 3 people.</p>}
        <Button disabled={pick.length < 3 || st.busy} onClick={start}>Start the draw</Button></div>)}
    {dlg === 'draw' && d && (st.to ? <Reveal S={S} d={d} st={st} done={close} />
      : fixed ? (st.err ? <Stuck msg={st.err} /> : <p className="text-mute">Drawing…</p>)
      : coding ? <form onSubmit={go} className="flex flex-col gap-3" noValidate>
        <p className="text-mute">{again ? 'Type the 4-digit code you picked when you drew.' : 'Pick 4 numbers only you will remember. You need them to see your name again.'}</p>
        <label className="flex flex-col gap-1 font-semibold">Your code<input name="c" type="password" inputMode="numeric" autoComplete="off" maxLength={4} autoFocus className="h-11 w-32 rounded-lg border border-line bg-card px-3 text-lg tracking-[.4em]" /></label>
        <div className="flex gap-2"><Button type="submit" disabled={st.busy}>{again ? 'See my name' : 'Draw my name'}</Button><Button type="button" variant="ghost" onClick={() => setSt({})}>Back</Button></div></form>
      : <div className="flex flex-col gap-2"><p className="text-mute">Who are you? Tap your own name.</p>
        {d.ids.filter(id => mayFor(S, id) && !(site() && id === myP && d.drawn.includes(id))).map(id => <Button key={id} variant="ghost" disabled={st.busy} className="justify-between" onClick={() => coded(myP, id) ? setSt({ ask: id }) : draw(id)}><span>{nm(S, d, id)}</span><span className="text-sm font-normal text-mute">{d.drawn.includes(id) ? 'Drawn, see it with your code' : 'Draw'}</span></Button>)}
        <p className="text-sm text-mute">{site() && d.ids.some(id => !mayFor(S, id)) ? 'People with their own account draw on their own phone. ' : ''}If your name says Drawn and you didn't draw, ask whoever runs the list to start the draw again.</p></div>)}
    {dlg === 'draw' && !d && <p>There's no Secret Santa draw on this list right now.</p>}
    {!fixed && <Stuck msg={st.err} className="mt-2" />}
  </Dialog> }

/* the shuffle: names flick past for a moment, then the drawn name stays */
function Reveal({ S, d, st, done }) { const names = d.ids.filter(i => i !== st.who).map(i => nm(S, d, i)), [i, setI] = useState(0)
  useEffect(() => { if (!st.spin) return; const t = setInterval(() => setI(n => n + 1), 90); return () => clearInterval(t) }, [st.spin])
  return <div className="flex flex-col items-center gap-4 text-center">
    <div aria-live={st.spin ? 'off' : 'polite'} className={cn('grid min-h-24 w-full place-items-center rounded-2xl border-2 px-4 font-display text-3xl font-extrabold', st.spin ? 'border-line text-mute' : 'border-gold bg-act text-head')}>{st.spin ? names[i % names.length] : nm(S, d, st.to)}</div>
    {!st.spin && <><p className="text-mute">{nm(S, d, st.who)}, keep it secret. You can see it again anytime from the Secret Santa line on the page{st.c ? ' with your code' : ''}.</p><Button onClick={done} autoFocus>Done</Button></>}
  </div> }
