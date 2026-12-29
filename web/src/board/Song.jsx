import { useEffect, useRef, useState } from 'react'
import { sb, store } from './api.js'
import { BEAT, FLIPS, LENGTH, MAX_LEAD, base, every, hit, rateFor, state, track, wav } from './song.js'
import { beatOf, listen, sweepOf } from './hear.js'

const call = async p => {
  const { data, error } = await sb.functions.invoke('song', { body: p })
  if (!error) return data
  let said; try { said = (await error.context.json()).error } catch { /* no answer to read */ }
  throw Error(said || 'No connection. Check your signal and try again.')
}
const now = () => performance.now() / 1000
const kept = (k, lo, hi, d) => { const n = parseFloat(store(k)); return n >= lo && n <= hi ? n : d }
const sound = (a, pcm) => { const url = URL.createObjectURL(new Blob([wav(pcm)], { type: 'audio/wav' })); a.src = url; return url }
const session = type => { try { if (navigator.audioSession) navigator.audioSession.type = type } catch { /* older phones choose for themselves */ } }
const Pick = ({ label, value, set, options }) => <div className="duo even" role="group" aria-label={label}>{options.map(([v, n]) => <button key={n} className={v === value ? 'ink' : 'line'} aria-pressed={v === value} onClick={() => set(v)}>{n}</button>)}</div>

/* One tap. The phone hears the board flip once, so it knows how early to send each flip and how fast the columns move. */
export function Song({ rows }) {
  const [phase, setPhase] = useState('off'), [msg, setMsg] = useState(''), [left, setLeft] = useState(0), [count, setCount] = useState(0)
  const [mine, setMine] = useState(true), [sweep, setSweep] = useState(true)
  const run = useRef(null), audio = useRef(null)

  const stop = (why = '') => {
    const r = run.current
    if (!r) return
    run.current = null
    clearInterval(r.timer); clearInterval(r.track); audio.current?.pause(); r.mic?.close(); r.lock?.release?.().catch(() => {}); r.urls.forEach(u => URL.revokeObjectURL(u))
    if (r.held) call({ do: 'end', till: r.till, heard: r.heard }).catch(() => {})
    setPhase('off'); setMsg(why)
  }
  const stopNow = useRef(stop); stopNow.current = stop
  useEffect(() => {
    const away = () => { if (document.hidden && run.current) stopNow.current('It stopped because the app went into the background.') }
    document.addEventListener('visibilitychange', away)
    return () => { document.removeEventListener('visibilitychange', away); stopNow.current() }
  }, [])

  const start = async () => {
    const a = audio.current, r = run.current = { next: 0, urls: [], forced: false }
    /* throws when the run was stopped, so nothing after a wait carries on */
    const alive = x => { if (run.current !== r) { x?.close?.(); throw 0 } return x }
    const rest = async (secs, show = true) => {
      await new Promise(done => { const end = now() + secs, tick = () => { const n = end - now(); if (show) setLeft(Math.max(0, Math.ceil(n))); if (n <= 0 || run.current !== r) { clearInterval(r.timer); done() } }; r.timer = setInterval(tick, 100); tick() })
      alive()
    }
    const send = async () => { const x = await call({ do: 'hit', grid: r.grid, forced: r.forced }); r.forced = x.forced }
    setPhase('wait'); setMsg('Getting the board ready.'); setCount(0); setLeft(0)
    /* all three need the tap: the microphone, and a silent sound so the music may start by itself later */
    session('play-and-record')
    const ear = listen()
    r.urls.push(sound(a, new Float32Array(22050))); a.loop = true; a.play().catch(() => {})
    navigator.wakeLock?.request('screen').then(l => { if (run.current === r) r.lock = l; else l.release() }).catch(() => {})
    try {
      r.mic = alive(await ear)
      const b = await call({ do: 'begin', sweep })
      if (run.current !== r) return void call({ do: 'end', till: b.till }).catch(() => {})
      r.till = b.till; r.held = true
      const song = mine && wav(track())
      /* every tile rests a minute, before the green start and after it */
      if (b.ago != null && b.ago < 61) await rest(61 - b.ago)
      r.grid = base(); await send(); alive()
      setMsg('The board turns green, then rests for a minute.'); await rest(61)
      setMsg(r.mic ? 'Quiet, please. Listening to the board.' : 'Trying the first flip.'); setLeft(0)
      await rest(2, false)
      const sent = r.before = now()
      r.grid = hit(r.grid, r.next++); setCount(1); await send(); alive()
      await rest(Math.max(0, 19 - (now() - sent)), false)
      const got = r.mic && (() => { const { env, from } = r.mic.take(sent - 1.8, sent + 19); return sweepOf(env, Math.max(0, Math.round((sent - from) / r.mic.step)), r.mic.step) })()
      if (got) { store('vb-lead', String(got.delay)); if (sweep) store('vb-pace', String(got.pace ?? 0)) }
      r.heard = { mic: r.mic ? 1 : 0, sweep: sweep ? 1 : 0, delay: got?.delay ?? null, pace: got?.pace ?? null, flips: 1 }
      r.lead = got ? Math.min(MAX_LEAD, got.delay) : kept('vb-lead', 0, MAX_LEAD, 2)
      const pace = sweep ? (got ? got.pace : kept('vb-pace', 0.02, 5, null)) : null
      const heard = !got ? r.mic ? 'I couldn’t hear the board, so the timing is a guess. Try with the phone closer to it.' : 'Without the microphone the timing is a guess.'
        : `The board takes ${got.delay.toFixed(1)} seconds.${sweep ? pace ? ` One column every ${pace.toFixed(2)} seconds.` : ' The columns didn’t come out even, so only the first one is on the beat.' : ''}`
      if (mine) {
        r.mic?.close(); r.mic = null; session('playback')
        const url = URL.createObjectURL(new Blob([song], { type: 'audio/wav' })); r.urls.push(url)
        a.loop = false; a.src = url; a.defaultPlaybackRate = a.playbackRate = rateFor(pace)
        try { await a.play() } catch { alive(); setPhase('ask'); setMsg('Your phone wants a tap before it plays music.'); await new Promise(f => { r.tapped = f }); alive(); await a.play() }
        alive(); a.playbackRate = rateFor(pace)
        go(r, () => ({ at: a.currentTime / BEAT, beat: BEAT / a.playbackRate }))
      } else {
        a.pause()
        if (!r.mic) return stop('It needs the microphone to hear your song. Allow it and try again.')
        setPhase('hear'); setMsg(heard)
        let k = null
        for (const end = now() + 120; !k;) {
          if (now() > end) return stop('I couldn’t find a steady beat. Try a song with drums, closer to the phone.')
          await rest(3, false)
          const { env, from } = r.mic.take(Math.max(now() - 12, sent + 19), now()), x = beatOf(env, r.mic.step)
          /* twice the same, or it was luck */
          if (x && r.guess && Math.abs(x.beat / r.guess - 1) < 0.015) k = { beat: x.beat, zero: from + x.at }
          r.guess = x?.beat
        }
        /* a real song drifts from any first guess, so it keeps listening and nudges the count */
        r.track = setInterval(() => {
          const { env, from } = r.mic.take(now() - 12, now()), x = beatOf(env, r.mic.step, k.beat)
          if (!x) return
          const n = Math.round((from + x.at - k.zero) / k.beat), off = from + x.at - k.zero - n * k.beat
          if (Math.abs(off) < k.beat * 0.25) { const at = Math.round((now() - k.zero) / k.beat), here = k.zero + at * k.beat + off / 2, beat = k.beat + (x.beat - k.beat) / 4; k = { beat, zero: here - at * beat } }
        }, 4000)
        r.heard.beat = k.beat
        go(r, () => ({ at: (now() - k.zero) / k.beat, beat: k.beat }))
        return setMsg(`About ${Math.round(60 / k.beat)} beats a minute.`)
      }
      setMsg(heard)
    } catch (e) { if (run.current === r) stop(e?.message || 'Something went wrong. Try again.') }
  }
  const go = (r, clock) => {
    setPhase('on')
    r.timer = setInterval(() => {
      const { at, beat } = clock(), drop = every(beat)
      if (at < 0) return
      if (mine ? audio.current.ended || at * BEAT >= LENGTH - 0.05 : r.next >= FLIPS && now() - r.before > 15) return stop('That was the whole run.')
      if (r.next >= FLIPS) return
      r.goal ??= (Math.floor((at + r.lead / beat) / drop) + 1) * drop
      const s = state((r.goal - at) * beat, r.lead, now() - r.before)
      if (s === 'wait') return
      r.goal += drop
      if (s === 'late') return
      r.before = now(); r.grid = hit(r.grid, r.next++); setCount(r.next); r.heard.flips = r.next
      call({ do: 'hit', grid: r.grid, forced: r.forced }).then(x => { r.forced = x.forced }, e => { if (run.current === r) stop(e.message) })
    }, 15)
  }
  if (rows !== 6) return null
  return <>
    <h2>Flip to a song</h2>
    <audio ref={audio} preload="auto" />
    {phase === 'off' ? <>
      <Pick label="Music" value={mine} set={setMine} options={[[true, 'Music from here'], [false, 'My own song']]} />
      <Pick label="Flips" value={sweep} set={setSweep} options={[[true, 'Column by column'], [false, 'All at once']]} />
      <p>{mine ? 'Plays a track made for the board on this phone.' : 'Play any song with a steady beat on any speaker. The phone listens for the beat.'} {sweep && mine ? 'The music changes speed until the columns land on the beat.' : ''} Keep the phone near the board. The microphone only measures timing. No sound is saved or sent.</p>
      <button className="ink full" onClick={start}>Play</button>
    </> : <>
      <div className="duo even"><p>{phase === 'on' ? `Flip ${count} of ${FLIPS}` : phase === 'hear' ? 'Play your song now' : left ? `${left} seconds` : 'One moment'}</p><button className="line" onClick={() => { const r = run.current; stop('Stopped.'); r?.tapped?.() }}>Stop</button></div>
      {phase === 'ask' && <button className="ink full" onClick={() => run.current?.tapped?.()}>Start the music</button>}
      <p>Keep this page open.</p>
    </>}
    <p role="status">{msg}</p>
  </>
}
