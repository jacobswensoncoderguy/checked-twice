import { useCallback, useEffect, useRef, useState } from 'react'
import { SkipBack, SkipForward, Pause, Play } from 'lucide-react'
import Board from './Board.jsx'
import { sb, why, dayName } from './api.js'
import { toGrid, compose } from './grid.js'

/* What the QR card opens: read the latest email on the board. The key in the link allows that and nothing else. */
export default function Reader({ linkKey }) {
  const [st, setSt] = useState(null), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false)
  const working = useRef(false)
  const call = useCallback(async (action, id) => {
    if (working.current) return
    working.current = true
    if (action) setBusy(true)
    try {
      const { data, error } = await sb.rpc('board_read', { p_key: linkKey, p_do: action || 'state', p_id: id || null })
      if (error) throw error
      setSt(data); setMsg('')
    } catch (e) { setMsg(e?.code === '42501' ? 'This card has been replaced. Ask for the new one.' : why(e)) }
    working.current = false; setBusy(false)
  }, [linkKey])
  useEffect(() => {
    const look = () => { if (!document.hidden) call() }
    look()
    const t = setInterval(look, 5000)
    document.addEventListener('visibilitychange', look)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', look) }
  }, [call])

  const now = st?.now, [latest, ...older] = st?.list || []
  const day = m => dayName(m.at).split(', ')[1]
  const mins = n => Math.max(1, Math.round(n * (st?.secs || 20) / 60))
  return (
    <main className="signin reader">
      <header><strong>Board</strong><span>{now ? `Page ${now.page} of ${now.pages}` : ''}</span></header>
      <Board grid={toGrid(now?.text || (latest ? compose(latest.title, 'y').f : ''), 6)} />
      {!st ? <p>{msg ? '' : 'Connecting…'}</p> : now ? <>
        <h1>{now.title}</h1>
        <p>{now.playing ? `Watch the board. About ${mins(now.pages - now.page)} min left.` : 'Paused.'}</p>
        <div className="trio">
          <button className="linedark" disabled={busy || now.page < 2} onClick={() => call('mail_back')}><SkipBack size={22} aria-hidden="true" />Back</button>
          <button className="light" disabled={busy || (!now.playing && now.page >= now.pages)} onClick={() => call(now.playing ? 'mail_pause' : 'mail_resume')}>{now.playing ? <Pause size={22} aria-hidden="true" /> : <Play size={22} aria-hidden="true" />}{now.playing ? 'Pause' : 'Keep reading'}</button>
          <button className="linedark" disabled={busy || now.page >= now.pages} onClick={() => call('mail_skip')}><SkipForward size={22} aria-hidden="true" />Next part</button>
        </div>
      </> : latest ? <>
        <h1>{latest.title}</h1>
        <p>{day(latest)}. About {mins(latest.pages)} min on the board.</p>
        <button className="light full" disabled={busy} onClick={() => call('mail_play', latest.id)}>Read it</button>
      </> : <p>No emails yet.</p>}
      <p role="alert" className="alert">{msg || (st?.trouble ? 'The board did not take that page. ' + st.trouble : '')}</p>
      {!now && older.length > 0 && <><h2>Earlier</h2><ul>{older.map(m => <li key={m.id}><button className="row" disabled={busy} onClick={() => call('mail_play', m.id)}><b>{m.title}</b><span>{day(m)}</span></button></li>)}</ul></>}
    </main>
  )
}
