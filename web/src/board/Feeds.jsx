import { useEffect, useRef, useState } from 'react'
import { Switch } from './ui.jsx'
import { sb, why } from './api.js'

export const PACE = [15, 20, 30, 45, 60, 75, 90, 105, 120]
export const span = m => (m < 60 ? `${m} minutes` : `${m >= 120 ? '2 hours' : m === 60 ? 'hour' : `hour and ${m - 60} minutes`}`)
const call = async p => {
  const { data, error } = await sb.rpc('board_feeds', { p })
  if (error) throw error
  return data
}

/* Sayings, news, facts and trivia that go up by themselves. Hidden until the database has them. */
export function Feeds({ load, running, go }) {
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
    <ul aria-label="Feeds" className="feeds">
      {d.feeds.map(s => <li key={s.id}>
        <div><b>{s.name}</b><span>{s.error ? 'No answer from the source. Trying again soon.' : s.note}</span></div>
        {s.id === 'art' ? <button className="line" onClick={() => go('mix')}>Choose</button>
          : <button className="line" disabled={!s.next?.length} aria-label={'Preview ' + s.name} onClick={() => preview(s)}>Preview</button>}
        <Switch on={s.on} label={s.name} disabled={busy} onClick={() => save({ id: s.id, on: !s.on })} />
      </li>)}
    </ul>
    {full.length > 1 && <button className="line" onClick={mix}>Preview a mix</button>}
    <p>{!on ? 'The ones you turn on take turns by themselves. Preview loads one as a draft.'
      : running ? 'Feeds wait while the lineup is on.' : 'Feeds wait up to 20 minutes after anything you send, and rest in quiet hours.'} {d.feeds.some(s => s.id === 'art' && s.on) && 'Every other turn is a picture. '}The hourly chime takes the turn on the hour. A faster border rotation speeds messages up to match.</p>
    {msg && <p role="alert">{msg}</p>}
  </>
}
