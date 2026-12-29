import { useEffect, useRef, useState } from 'react'
import { sb, store } from './api.js'
import { BEAT, DROPS, LENGTH, base, every, fix, hit, rateFor, state, tempo, track, wav } from './song.js'

const call = async p => {
  const { data, error } = await sb.functions.invoke('song', { body: p })
  if (!error) return data
  let said; try { said = (await error.context.json()).error } catch { /* no answer to read */ }
  throw Error(said || 'No connection. Check your signal and try again.')
}
const now = () => performance.now() / 1000
const kept = (k, lo, hi, d) => { const n = parseFloat(store(k)); return n >= lo && n <= hi ? n : d }
const Pick = ({ label, value, set, options }) => <div className="duo even" role="group" aria-label={label}>{options.map(([v, n]) => <button key={n} className={v === value ? 'ink' : 'line'} aria-pressed={v === value} onClick={() => set(v)}>{n}</button>)}</div>

/* The phone keeps the beat and sends each flip a little early, so it lands with the music. */
export function Song({ rows }) {
  const [phase, setPhase] = useState('off'), [msg, setMsg] = useState(''), [left, setLeft] = useState(0), [count, setCount] = useState(0)
  const [mine, setMine] = useState(true), [sweep, setSweep] = useState(true), [taps, setTaps] = useState([]), [half, setHalf] = useState(false)
  const run = useRef(null), sound = useRef(null)
  const lead = useRef(kept('vb-lead', 0, 5, 2)), pace = useRef(kept('vb-pace', 0.02, 5, 0))

  const stop = (why = '') => {
    const r = run.current
    if (!r) return
    run.current = null
    clearInterval(r.timer); sound.current?.pause(); r.lock?.release?.().catch(() => {}); if (r.url) URL.revokeObjectURL(r.url)
    if (r.held) call({ do: 'end', till: r.till }).catch(() => {})
    setPhase('off'); setMsg(why)
  }
  const stopNow = useRef(stop); stopNow.current = stop
  useEffect(() => {
    const away = () => { if (document.hidden && run.current) stopNow.current('It stopped because the app went into the background.') }
    document.addEventListener('visibilitychange', away)
    return () => { document.removeEventListener('visibilitychange', away); stopNow.current() }
  }, [])
  const rest = (r, secs) => new Promise(done => {
    const end = now() + secs, tick = () => { const n = Math.ceil(end - now()); setLeft(Math.max(0, n)); if (n <= 0) { clearInterval(r.timer); done() } }
    r.timer = setInterval(tick, 250); tick()
  })

  const ready = async () => {
    const r = run.current = { next: 0, before: -99, last: null, forced: false, sweep }, on = () => run.current === r
    setPhase('wait'); setMsg('Getting the board ready…'); setCount(0); setTaps([]); setHalf(false); setLeft(0)
    navigator.wakeLock?.request('screen').then(l => { if (on()) r.lock = l; else l.release() }).catch(() => {})
    try {
      const b = await call({ do: 'begin', sweep })
      r.till = b.till; r.held = true
      if (!on()) return void call({ do: 'end', till: r.till }).catch(() => {})
      if (mine) { await new Promise(f => setTimeout(f, 50)); r.url = URL.createObjectURL(new Blob([wav(track())], { type: 'audio/wav' })); if (!on()) return; sound.current.src = r.url }
      /* every tile rests a minute, before the green start and after it */
      if (b.ago != null && b.ago < 61) await rest(r, 61 - b.ago)
      if (!on()) return
      r.grid = base(); r.forced = (await call({ do: 'hit', grid: r.grid })).forced
      if (!on()) return
      setMsg('The board turns green, then rests for a minute.')
      await rest(r, 61)
      if (!on()) return
      r.before = now() - 20; r.stale = now() + 150; setPhase('ready'); setMsg('')
    } catch (e) { if (on()) stop(e.message) }
  }
  const go = (r, clock) => {
    r.clock = clock; setPhase('on')
    r.timer = setInterval(() => {
      const { at, beat } = clock(), drop = every(beat)
      if (at < 0) return
      if (mine ? sound.current.ended || at * BEAT >= LENGTH - 0.05 : r.next >= DROPS && now() - r.before > 15) return stop('That was the whole run.')
      if (r.next >= DROPS) return
      r.goal ??= (Math.floor((at + lead.current / beat) / drop) + 1) * drop
      const s = state((r.goal - at) * beat, lead.current, now() - r.before)
      if (s === 'wait') return
      const goal = r.goal; r.goal += drop
      if (s === 'late') return
      const i = r.next++
      r.before = now(); r.last = goal; r.grid = hit(r.grid, i); setCount(i + 1); setHalf(false)
      call({ do: 'hit', grid: r.grid, forced: r.forced }).then(x => { r.forced = x.forced }, e => { if (run.current === r) stop(e.message) })
    }, 15)
  }
  const play = async () => {
    const r = run.current, a = sound.current
    if (now() > r.stale) return stop('That took a while, so get it ready again.')
    a.playbackRate = r.sweep ? rateFor(pace.current) : 1
    try { await a.play() } catch { return stop('The music would not start. Try again.') }
    if (run.current === r) go(r, () => ({ at: a.currentTime / BEAT, beat: BEAT / a.playbackRate }))
  }
  const tap = e => {
    const r = run.current, t = (e.timeStamp || performance.now()) / 1000
    if (now() > r.stale) return stop('That took a while, so get it ready again.')
    /* a pause means a new try */
    const all = taps.length && t - taps[taps.length - 1] > 2 ? [t] : [...taps, t], k = tempo(all)
    setTaps(all)
    if (all.length >= 16 && k) { setMsg(`${Math.round(60 / k.beat)} beats a minute.`); go(r, () => ({ at: (now() - k.zero) / k.beat, beat: k.beat })) }
    else if (all.length >= 16) { setTaps([]); setMsg('Those taps were uneven. Start again on a “one”.') }
  }
  const heard = () => {
    const r = run.current, { at, beat } = r.clock()
    if (r.last == null || r.tapped === r.last) return
    if (r.sweep && half) {
      r.tapped = r.last; setHalf(false)
      const p = (now() - r.first) / 21
      if (!(p > 0.02 && p < 0.7)) return setMsg('That sweep did not measure. Try the next one.')
      pace.current = p; store('vb-pace', String(p))
      if (mine) sound.current.playbackRate = rateFor(p)
      return setMsg(`One column every ${p.toFixed(2)} seconds. ${mine ? 'The music changed speed to match.' : ''}`)
    }
    const f = fix(lead.current, (at - r.last) * beat)
    lead.current = f.lead; store('vb-lead', String(f.lead))
    if (r.sweep) { r.first = now(); setHalf(true) } else r.tapped = r.last
    setMsg(Math.abs(f.late) < 0.15 ? 'Right on the beat.' : `That one was ${Math.abs(f.late).toFixed(1)} seconds ${f.late > 0 ? 'late' : 'early'}. The next one is adjusted.`)
  }
  if (rows !== 6) return null
  return <>
    <h2>Flip to a song</h2>
    <audio ref={sound} preload="auto" />
    {phase === 'off' && <>
      <Pick label="Music" value={mine} set={setMine} options={[[true, 'Music from here'], [false, 'My own song']]} />
      <Pick label="Flips" value={sweep} set={setSweep} options={[[true, 'Column by column'], [false, 'All at once']]} />
      <p>{mine ? 'Plays a track made for the board on this phone.' : 'Play any steady song on any speaker, then tap along so the board gets its beat.'} {sweep ? mine ? 'Each flip runs across the board, and the music slows until the columns land on the beat.' : 'Each flip starts on a “one” and runs across the board at its own pace.' : 'Each flip lands on a “one”.'}</p>
      <button className="ink full" onClick={ready}>Get ready</button>
    </>}
    {phase === 'wait' && <div className="duo even"><p>{left ? `Ready in ${left} seconds` : 'One moment'}</p><button className="line" onClick={() => stop('Stopped.')}>Cancel</button></div>}
    {phase === 'ready' && <>
      {mine ? <button className="ink full" onClick={play}>Start the music</button> : <>
        <p>Start your song, then tap 16 beats. Make the first tap a “one”.</p>
        <button className="ink full" style={{ minHeight: 96 }} onPointerDown={tap}>{taps.length ? `${16 - taps.length} more` : 'Tap the beat'}</button></>}
      <button className="line" onClick={() => stop('Stopped.')}>Cancel</button>
    </>}
    {phase === 'on' && <>
      <button className="ink full" style={{ minHeight: 96 }} disabled={!count} onPointerDown={heard}>{!sweep ? 'Tap when you hear the flips' : half ? 'Tap when the last column flips' : 'Tap when the first column flips'}</button>
      <div className="duo even"><p>{count ? `Flip ${count} of ${DROPS}` : 'The first flip is on its way.'}</p><button className="line" onClick={() => stop('Stopped.')}>Stop</button></div>
      <p>Keep this page open. Your taps line the flips up with the music.</p>
    </>}
    <p role="status">{msg}</p>
  </>
}
