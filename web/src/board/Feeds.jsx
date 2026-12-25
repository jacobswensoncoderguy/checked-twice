import { useEffect, useRef, useState } from 'react'
import { sb, why } from './api.js'

const PACE = [5, 10, 20, 30, 60]
const call = async p => {
  const { data, error } = await sb.rpc('board_feeds', { p })
  if (error) throw error
  return data
}

/* Sayings, news, facts and trivia that go up by themselves. Hidden until the database has them. */
export function Feeds({ load, running }) {
  const [d, setD] = useState(null), [busy, setBusy] = useState(false), [msg, setMsg] = useState('')
  const seen = useRef({})
  useEffect(() => { call({}).then(setD).catch(() => {}) }, [])
  if (!d) return null
  const save = async p => {
    setBusy(true); setMsg('')
    try { setD(await call(p)) } catch (e) { setMsg(why(e)) }
    setBusy(false)
  }
  /* each tap loads another one as a draft; for trivia the answer comes right after its question */
  const preview = s => {
    const shots = s.next.flatMap(x => (x.a ? [[s.name, x.f], [s.name + ' (answer)', x.a]] : [[s.name, x.f]]))
    const i = (seen.current[s.id] ?? -1) + 1
    seen.current[s.id] = i
    const [title, f] = shots[i % shots.length]
    load({ title, f, n: f.split('|').filter(Boolean).slice(0, 3).map(l => l.slice(0, 15)).join('|') })
  }
  const on = d.feeds.some(s => s.on)
  return <>
    <h2 id="fd">Feeds</h2>
    <p>{!on ? 'These take turns on the board by themselves. Preview loads one as a draft.'
      : running ? 'Feeds wait while the lineup is on.' : 'Feeds wait 10 minutes after anything you send, and rest from 10 PM to 7 AM.'}</p>
    <ul aria-labelledby="fd" className="feeds">
      {d.feeds.map(s => <li key={s.id}>
        <div><b>{s.name}</b><span>{s.error ? 'No answer from the source. Trying again soon.' : s.note}</span></div>
        <button className="line" disabled={!s.next?.length} aria-label={'Preview ' + s.name} onClick={() => preview(s)}>Preview</button>
        <button className={s.on ? 'line' : 'ink'} disabled={busy} aria-label={(s.on ? 'Turn off ' : 'Turn on ') + s.name} onClick={() => save({ id: s.id, on: !s.on })}>{s.on ? 'Turn off' : 'Turn on'}</button>
      </li>)}
    </ul>
    <label>How often<select value={d.every} disabled={busy} onChange={e => save({ every: +e.target.value })}>{PACE.map(m => <option key={m} value={m}>{m === 60 ? 'Every hour' : `Every ${m} minutes`}</option>)}</select></label>
    {msg && <p role="alert">{msg}</p>}
  </>
}
