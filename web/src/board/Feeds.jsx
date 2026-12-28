import { useEffect, useRef, useState } from 'react'
import { sb, why } from './api.js'

const PACE = [15, 20, 30, 45, 60, 75, 90, 105, 120]
const span = m => (m < 60 ? `${m} minutes` : `${m >= 120 ? '2 hours' : m === 60 ? 'hour' : `hour and ${m - 60} minutes`}`)
const call = async p => {
  const { data, error } = await sb.rpc('board_feeds', { p })
  if (error) throw error
  return data
}

/* How often the feeds put up something new. A pace set before these steps stays listed until another one is picked. */
export function Pace({ running }) {
  const [d, setD] = useState(null), [busy, setBusy] = useState(false), [msg, setMsg] = useState('')
  useEffect(() => { call({}).then(setD).catch(() => {}) }, [])
  if (!d) return null
  const save = async every => {
    setBusy(true); setMsg('')
    try { setD(await call({ every })) } catch (e) { setMsg(why(e)) }
    setBusy(false)
  }
  const list = PACE.includes(d.every) ? PACE : [d.every, ...PACE].sort((a, b) => a - b)
  return <>
    <h2 id="pc">Message frequency</h2>
    <label>Put up a new message<select value={d.every} disabled={busy} onChange={e => save(+e.target.value)}>{list.map(m => <option key={m} value={m}>Every {span(m)}</option>)}</select></label>
    <p>{running ? 'The lineup keeps its own times. This takes over when it ends. ' : ''}A trivia answer still follows its question after 3 minutes, and the hourly chime takes the turn on the hour. A border rotation set to a faster pace speeds messages up to match.</p>
    {msg && <p role="alert">{msg}</p>}
  </>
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
  const shotsOf = (s, x) => (x.a ? [[s.name, x.f], [s.name + ' (answer)', x.a]] : [[s.name, x.f]])
  const show = (key, shots) => {
    const i = (seen.current[key] ?? -1) + 1
    seen.current[key] = i
    const [title, f] = shots[i % shots.length]
    load({ title, f, n: f.split('|').filter(Boolean).slice(0, 3).map(l => l.slice(0, 15)).join('|') })
  }
  const preview = s => show(s.id, s.next.flatMap(x => shotsOf(s, x)))
  /* the mix takes one from each feed in turn, the way the board does with all of them on */
  const full = d.feeds.filter(s => s.next?.length && s.id !== 'chime')
  const mix = () => show('mix', Array.from({ length: Math.max(...full.map(s => s.next.length)) }, (_, k) => k)
    .flatMap(k => full.flatMap(s => shotsOf(s, s.next[k % s.next.length]))))
  const on = d.feeds.some(s => s.on)
  return <>
    <h2 id="fd">Feeds</h2>
    <p>{!on ? 'These take turns on the board by themselves. Preview loads one as a draft.'
      : running ? 'Feeds wait while the lineup is on.' : 'Feeds wait up to 20 minutes after anything you send, and rest in quiet hours.'}</p>
    {full.length > 1 && <button className="line" onClick={mix}>Preview a mix</button>}
    <ul aria-labelledby="fd" className="feeds">
      {d.feeds.map(s => <li key={s.id}>
        <div><b>{s.name}</b><span>{s.error ? 'No answer from the source. Trying again soon.' : s.note}</span></div>
        <button className="line" disabled={!s.next?.length} aria-label={'Preview ' + s.name} onClick={() => preview(s)}>Preview</button>
        <button className={s.on ? 'line' : 'ink'} disabled={busy} aria-label={(s.on ? 'Turn off ' : 'Turn on ') + s.name} onClick={() => save({ id: s.id, on: !s.on })}>{s.on ? 'Turn off' : 'Turn on'}</button>
      </li>)}
    </ul>
    {msg && <p role="alert">{msg}</p>}
  </>
}
