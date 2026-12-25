import { useEffect, useState } from 'react'
import Board from './Board.jsx'
import { clock } from './api.js'

const MINUTES = [10, 30, 60, 90, 120]

/* What is on the real board. It shrinks to a strip while a draft is open below it. */
export function Live({ grid, title, small, paused, canPause, act, busy }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!paused) return
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 5000)
    return () => clearInterval(t)
  }, [paused])
  const left = paused ? Math.ceil((new Date(paused) - now) / 60000) : 0
  const until = left > 0 && <p role="status">{small ? `Paused, ${left} min left` : <>Paused until {clock(paused)}<br />{left} min left</>}</p>
  const resume = left > 0 && <button className="light" disabled={busy} onClick={() => act('resume')}>Resume</button>
  return (
    <section className={'live' + (small ? ' small' : '')} aria-label="On the board now">
      <header><strong><i className={left > 0 ? 'dot held' : 'dot'} aria-hidden="true" />On the board now</strong><span>{title}</span></header>
      <Board grid={grid} />
      {left > 0 ? <div className="pausebar">{until}{resume}</div>
        : canPause && !small && <div className="pausebar" role="group" aria-label="Pause the board, in minutes">
          <span aria-hidden="true">Pause</span>
          {MINUTES.map(m => <button key={m} className="linedark" disabled={busy} aria-label={`Pause for ${m} minutes`} onClick={() => act('pause', { minutes: m })}>{m}</button>)}
          <span aria-hidden="true">min</span>
        </div>}
    </section>
  )
}
