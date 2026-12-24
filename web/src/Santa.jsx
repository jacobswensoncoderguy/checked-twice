/* Secret Santa draw (Jake, Dec 9 and 11). Whoever runs the list picks who's in it, then each person draws a name, with a
   short shuffle before the name shows. On the site the server keeps who drew whom, so nobody can read the pairs, the
   organizer included. On the two artifacts the draw is saved with the list, so it works on the honor system. */
import { useState, useEffect, useSyncExternalStore } from 'react'
import { useReducedMotion } from 'motion/react'
import { Gift } from './icons'
import { mutate, shared, getS } from './store'
import { Button, Dialog, cn } from './components/ui'
import { ask } from './ask'
import { ssPick } from './model'
import { say, Stuck } from './oops'

const W = 'mx-auto w-[min(760px,calc(100%-24px))]'
const site = () => shared() && !!window.CT?.ss
/* the site's draw as last read: undefined = not read or not available yet (before the server part is on), null = none */
let srv, ver = 0, dlg = null; const subs = new Set(), emit = () => { ver++; subs.forEach(f => f()) }
const useVer = () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => ver)
const refresh = async () => { if (!site()) return; try { srv = await window.CT.ss.state() } catch (e) { srv = undefined } emit(); dispatchEvent(new Event('ct-ss')) }
/* a gift exchange list (Dec 18) uses plain words: no Secret Santa */
const xl = () => window.CT?.list?.()?.kind === 'exchange', SS = () => xl() ? 'Draw names' : 'Secret Santa draw'
/* The label "You're Secret Santa for" on a section shows only after a right code on this phone, and only until the page
   reloads or someone opens the draw, so passing the phone around never shows one person's match to the next (reviewer, Dec 11). */
let mt = null, hold = false
const openSS = m => { if (m === 'draw') mt = null; dlg = m; emit(); refresh() }

/* { ids, drawn, names } or null; undefined while the site's draw can't be read */
export function useDraw(S) { useVer()
  if (site()) return srv === undefined ? undefined : srv && { ids: srv.ids || [], drawn: srv.drawn || [], names: srv.names || {} }
  return S.ss ? { ids: S.ss.ids, drawn: Object.keys(S.ss.m), names: {} } : null }
const nm = (S, d, id) => S.people.find(p => p.id === id)?.name || d?.names[id] || 'Someone'
/* the name you drew, for the label on that person's section: on the site only for yourself; on the two artifacts for
   whoever last typed their code on this phone. Nothing shows while the name is still spinning. */
export function useMySanta(S, myP) { const d = useDraw(S)
  if (!d || hold || !mt || !d.drawn.includes(mt.id) || site() && mt.id !== myP) return ''
  return mt.to || '' }
const runs = () => !site() || !!window.CT.list?.()?.runs
/* who this phone may draw for: on the site, yourself or anyone with no account yet (pass the phone) */
const mayFor = (S, id) => { const m = S.people.find(p => p.id === id)?.member; return !site() || !m || m === window.CT.uid() }
/* Everyone picks a 4-digit code when they draw, and a pick shows again only with it, so whoever holds a shared phone
   can't peek, the phone's owner included (reviewer, Dec 11). 5 wrong codes lock that pick until the draw is started again,
   and the count survives a reload: on the site the server keeps the code and the count; on the two artifacts they're
   saved with the draw (honor system). */
const TRIES = 5, LOCKED = { why: 'Too many wrong codes. Ask whoever runs the list to start the draw again.' }, NOPE = { why: 'That code does not match. Try again.' }
/* a short scramble, not real protection: the artifacts' draw is on the honor system anyway */
const hashOf = (id, c) => { let h = 2166136261; for (const ch of 'ct-ss:' + id + ':' + c) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h.toString(16).padStart(8, '0') }
const kept = ok => { if (!ok) throw new Error('not saved') }
const act = {
  start: async ids => site() ? window.CT.ss.start(ids) : kept(mutate(S => { S.ss = { ids, m: {} } }, null, false)),
  stop: async () => site() ? window.CT.ss.stop() : kept(mutate(S => { delete S.ss }, null, false)),
  /* the site answers nothing (no error) for a wrong code, so the server can keep count of wrong tries */
  draw: async (id, code) => { if (site()) { const p = await window.CT.ss.draw(id, code); if (!p) throw NOPE; return p }
    const s = getS().ss, h = hashOf(id, code), n = s?.t?.[id] || 0; if (!s?.ids.includes(id)) throw new Error('gone')
    if (s.m[id]) { if (n >= TRIES) throw LOCKED; if (s.k?.[id] === h) return s.m[id]
      /* a pick from before codes (Dec 13): the first code typed becomes its code */
      if (!s.k?.[id]) { kept(mutate(S => { S.ss.k = { ...S.ss.k, [id]: h } }, null, false)); return s.m[id] }
      kept(mutate(S => { S.ss.t = { ...S.ss.t, [id]: n + 1 } }, null, false)); throw n + 1 >= TRIES ? LOCKED : NOPE }
    const p = ssPick(s, id); if (!p) throw new Error('none'); kept(mutate(S => { S.ss.m[id] = p; S.ss.k = { ...S.ss.k, [id]: h } }, null, false)); return p }
}

/* the button in the list's settings, for whoever runs the list */
export function SantaBtn({ S, ro, row }) { const d = useDraw(S); useEffect(() => { refresh() }, [])
  if (ro || d === undefined || !runs()) return null
  if (row) return row(() => openSS('setup'))
  return <button type="button" onClick={() => openSS('setup')} className="min-h-9 rounded-full border border-white/40 px-3 font-semibold">{SS()}</button> }

/* the line on the page while a draw is on (and, on the site, when the list was set up for Secret Santa but nobody has started it) */
export function SantaBar({ S, myP, ss, list }) { const d = useDraw(S); useEffect(() => { refresh() }, [list])
  if (d === undefined) return null
  if (!d) return ss && runs() ? <div className={cn(W, 'mb-3 flex items-center gap-3 rounded-xl border border-line bg-card p-3')}>
    <Gift size={20} className="shrink-0 text-cran" aria-hidden="true" /><span className="flex-1">{xl() ? 'Nobody has drawn names yet.' : 'Secret Santa: nobody has drawn names yet.'}</span>
    <Button size="sm" onClick={() => openSS('setup')}>Start the draw</Button></div> : null
  const all = d.drawn.length >= d.ids.length, mine = site() && d.drawn.includes(myP), back = d.drawn.some(id => mayFor(S, id))
  return <div className={cn(W, 'mb-3 flex flex-wrap items-center gap-3 rounded-xl border border-gold/60 bg-card p-3')}>
    <Gift size={20} className="shrink-0 text-cran" aria-hidden="true" />
    <span className="min-w-40 flex-1"><b>{SS()}</b> · {all ? 'everyone has drawn' : `${d.drawn.length} of ${d.ids.length} have drawn`}</span>
    <Button size="sm" onClick={() => openSS('draw')}>{mine || all ? 'See my name' : back ? 'Draw or see my name' : 'Draw a name'}</Button></div> }

export function SantaDlg({ S, myP }) { useVer(); const d = useDraw(S), [st, setSt] = useState({}), still = useReducedMotion()
  const close = () => { dlg = null; setSt({}); emit() }, err = m => setSt(s => ({ ...s, busy: false, err: m }))
  const people = S.people.filter(p => !p.pv), pick = st.pick || people.map(p => p.id)
  const start = async () => { setSt(s => ({ ...s, busy: true })); try { await act.start(pick); await refresh(); dlg = 'draw'; setSt({}) } catch (e) { err(say(e, 'start the draw')) } }
  const stop = async () => { if (!await ask({ title: xl() ? 'End the draw?' : 'End the Secret Santa draw?', body: 'Everyone\'s drawn names are cleared, and nobody can see them again.', yes: 'End the draw', danger: true })) return
    try { await act.stop(); await refresh(); close() } catch (e) { err(say(e, 'end the draw')) } }
  const draw = async (id, code) => { setSt(s => ({ ...s, busy: true, who: id, err: '' })); hold = true; try { const to = await act.draw(id, code); refresh()
      const keep = () => { hold = false; mt = { id, to }; emit() }
      setSt({ who: id, to, spin: !still }); if (still) keep(); else setTimeout(() => { keep(); setSt(s => s.to === to ? { ...s, spin: false } : s) }, 1800) }
    catch (e) { hold = false; emit(); refresh(); err(e.why || (e.message === 'none' ? 'No names are left to draw.' : e.message && /wrong codes/.test(e.message) ? LOCKED.why : say(e, 'draw a name'))) } }
  const go = e => { e.preventDefault(); const c = new FormData(e.currentTarget).get('c')?.trim() || ''
    if (!/^[0-9]{4}$/.test(c)) return err('Type 4 numbers.'); e.currentTarget.reset(); draw(st.ask, c) }
  /* on the site you draw for yourself, or for someone with no account yet (pass the phone) */
  const fixed = site() && d?.ids.includes(myP) ? myP : ''
  useEffect(() => { if (dlg === 'draw' && fixed && !st.ask && !st.to) setSt(s => ({ ...s, ask: fixed })) }, [dlg, fixed, st.ask, st.to])
  const open = !!dlg && d !== undefined, coding = st.ask && !st.to, again = coding && d?.drawn.includes(st.ask)
  return <Dialog open={open} onOpenChange={o => !o && close()} title={dlg === 'setup' ? SS() : st.to ? (st.spin ? 'Drawing a name…' : xl() ? "You're buying for" : "You're Secret Santa for") : coding ? nm(S, d, st.ask) + (again ? ', type your code' : ', pick a code') : 'Draw a name'}>
    {dlg === 'setup' && (d ? <div className="flex flex-col gap-3"><p>{d.drawn.length} of {d.ids.length} have drawn.{/* it named everyone in the draw as drawn (testers, Dec 24) */}{d.drawn.length ? ` Drawn: ${d.ids.filter(id => d.drawn.includes(id)).map(id => nm(S, d, id)).join(', ')}.` : ''}{d.drawn.length < d.ids.length ? ` Still to draw: ${d.ids.filter(id => !d.drawn.includes(id)).map(id => nm(S, d, id)).join(', ')}.` : ''}</p>
        <div className="flex flex-wrap gap-2"><Button onClick={() => openSS('draw')}>Draw a name</Button><Button variant="ghost" onClick={stop}>End this draw</Button></div></div>
      : <div className="flex flex-col gap-3"><p className="text-mute">Pick who's in it. Each person then draws one name. Nobody draws themselves, and {site() ? 'nobody can see who drew whom, you included.' : 'the names are saved with this list, so it works on the honor system: each person taps only their own name.'}</p>
        <fieldset className="flex flex-col gap-1"><legend className="sr-only">Who's in the draw</legend>{people.map(p => <label key={p.id} className="flex min-h-10 items-center gap-3">
          <input type="checkbox" className="size-5 accent-pine" checked={pick.includes(p.id)} onChange={e => setSt(s => ({ ...s, pick: e.target.checked ? [...pick, p.id] : pick.filter(x => x !== p.id) }))} />{p.name}</label>)}</fieldset>
        {pick.length < 3 && <p className="text-sm text-mute">Pick at least 3 people.</p>}
        <Button disabled={pick.length < 3 || st.busy} onClick={start}>Start the draw</Button></div>)}
    {dlg === 'draw' && d && (st.to ? <Reveal S={S} d={d} st={st} done={close} />
      : coding ? <form onSubmit={go} className="flex flex-col gap-3" noValidate>
        <p className="text-mute">{again ? 'Type the 4-digit code you picked when you drew. If you drew before codes were added, pick one now.' : 'Pick a code: 4 numbers only you will remember. You need them to see your name again.'}</p>
        <label className="flex flex-col gap-1 font-semibold">Your code<input name="c" type="password" inputMode="numeric" autoComplete="off" maxLength={4} autoFocus className="h-11 w-32 rounded-lg border border-line bg-card px-3 text-lg tracking-[.4em]" /></label>
        {window.pvCode && <div role="group" aria-label="Fill test code (preview only)" className="flex items-center gap-2 rounded-lg border-2 border-dashed border-cran px-2 py-1 text-sm font-semibold">Fill test code:{['1000', '9999'].map(c => <button key={c} type="button" className="rounded border border-line px-2" onClick={e => { e.currentTarget.form.elements.c.value = c }}>{c}</button>)}</div>}
        <div className="flex flex-wrap gap-2"><Button type="submit" disabled={st.busy}>{again ? 'See my name' : 'Draw my name'}</Button>{!fixed && <Button type="button" variant="ghost" onClick={() => setSt({})}>Back</Button>}</div></form>
      : <div className="flex flex-col gap-2"><p className="text-mute">Who are you? Tap your own name.{site() ? '' : ' Keep to your own: anyone could tap someone else\'s.'}</p>
        {d.ids.filter(id => mayFor(S, id)).map(id => <Button key={id} variant="ghost" disabled={st.busy} className="justify-between" onClick={() => setSt({ ask: id })}><span>{nm(S, d, id)}</span><span className="text-sm font-normal text-mute">{d.drawn.includes(id) ? 'Drawn, see it with your code' : 'Draw'}</span></Button>)}
        <p className="text-sm text-mute">{site() && d.ids.some(id => !mayFor(S, id)) ? 'People with their own account draw on their own phone. ' : ''}If your name says Drawn and you didn't draw, ask whoever runs the list to start the draw again.</p></div>)}
    {dlg === 'draw' && !d && <p>There's no {xl() ? 'draw' : 'Secret Santa draw'} on this list right now.</p>}
    <Stuck msg={st.err} className="mt-2" />
  </Dialog> }

/* the shuffle: names flick past for a moment, then the drawn name stays */
function Reveal({ S, d, st, done }) { const names = d.ids.filter(i => i !== st.who).map(i => nm(S, d, i)), [i, setI] = useState(0)
  useEffect(() => { if (!st.spin) return; const t = setInterval(() => setI(n => n + 1), 90); return () => clearInterval(t) }, [st.spin])
  return <div className="flex flex-col items-center gap-4 text-center">
    <div aria-live={st.spin ? 'off' : 'polite'} className={cn('grid min-h-24 w-full place-items-center rounded-2xl border-2 px-4 font-display text-3xl font-extrabold', st.spin ? 'border-line text-mute' : 'border-gold bg-act text-head')}>{st.spin ? names[i % names.length] : nm(S, d, st.to)}</div>
    {!st.spin && <><p className="text-mute">{nm(S, d, st.who)}, keep it secret. {xl() ? 'Their wishes now show on your list.' : 'You can see it again anytime from the Secret Santa line on the page, with your code.'}</p><Button onClick={done} autoFocus>Done</Button></>}
  </div> }
