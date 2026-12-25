import { useEffect, useState } from 'react'
import Board from './Board.jsx'
import { clock } from './api.js'

const MINUTES = [10, 30, 60, 90, 120]
const span = m => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`)

/* What is on the real board. It shrinks to a strip while a draft is open below it. */
export function Live({ grid, title, small, paused, canPause, canExtend, canForever, canLineup, next, start, act, busy }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!paused || paused === 'infinity') return
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 5000)
    return () => clearInterval(t)
  }, [paused])
  const forever = paused === 'infinity', left = forever ? Infinity : paused ? Math.ceil((new Date(paused) - now) / 60000) : 0
  /* a mute that runs into the lineup skips whatever comes due, so it says so */
  const hits = left > 0 && next && (forever || new Date(paused) > new Date(next.at))
  const ends = left > 0 && !forever && start && new Date(start) - new Date(paused) <= 60000 && new Date(start) > new Date(paused)
  const until = left > 0 && <p role="status">{small ? `Muted${forever ? '' : `, ${span(left)}`}${hits ? ', lineup too' : ''}` : forever ? 'Muted until you unmute' : <>Muted until {clock(paused)}<br />{ends ? 'Then the lineup starts' : `${span(left)} left`}</>}</p>
  const resume = left > 0 && <button className="light" disabled={busy} onClick={() => act('resume')}>Unmute</button>
  return (
    <section className={'live' + (small ? ' small' : '')} aria-label="On the board now">
      <header><strong><i className={left > 0 ? 'dot held' : 'dot'} aria-hidden="true" />On the board now</strong><span>{title}</span></header>
      <Board grid={grid} />
      {left > 0 && <div className="pausebar">{until}{resume}</div>}
      {hits && !small && <div className="pausebar warn"><p>The lineup starts at {clock(next.at)}. It is muted too.</p>{canLineup && <button className="linedark" disabled={busy} onClick={() => act('pause', { lineup: true })}>Unmute at {clock(new Date(next.at) - 60000)}</button>}</div>}
      {canPause && !small && !forever && !ends && (left <= 0 || canExtend) && <div className="pausebar" role="group" aria-label={left > 0 ? 'Add time to the mute, in minutes' : 'Mute the board, in minutes'}>
          <span aria-hidden="true">{left > 0 ? 'Add' : 'Mute'}</span>
          {MINUTES.map(m => <button key={m} className="linedark" disabled={busy} aria-label={left > 0 ? `Add ${m} minutes` : `Mute for ${m} minutes`} onClick={() => act(left > 0 ? 'extend' : 'pause', { minutes: m })}>{left > 0 ? `+${m}` : m}</button>)}
          <span aria-hidden="true">min</span>
          {canForever && <button className="linedark inf" disabled={busy} aria-label="Mute until I unmute" onClick={() => act('pause', { forever: true })}>∞</button>}
        </div>}
    </section>
  )
}
