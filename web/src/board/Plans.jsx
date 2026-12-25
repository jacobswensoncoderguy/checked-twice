import { useEffect, useState } from 'react'
import Board from './Board.jsx'
import { compose, toGrid } from './grid.js'
import { SETS, BORDERS } from './sets.js'
import { byDate } from './designs.js'
import { sb, why, clock, dayOf } from './api.js'

const call = async p => {
  const { data, error } = await sb.rpc('board_plans', { p })
  if (error) throw error
  return data
}
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const REPEATS = [['once', 'One time'], ['day', 'Every day'], ['week', 'Certain days of the week'], ['year', 'Every year']]
const time = t => { const [h, m] = t.split(':'); return `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}` }
const date = (d, o) => new Date(d.length > 10 ? d : d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: d.length > 10 ? 'America/Boise' : 'UTC', ...o })
const days = d => (d.length === 7 ? 'Every day' : d.join() === '1,2,3,4,5' ? 'Weekdays' : d.join() === '0,6' ? 'Weekends' : d.length === 1 ? DAYS[d[0]] + 's' : d.map(i => DAYS[i].slice(0, 3)).join(', '))
const rule = p => `${p.repeat === 'once' ? date(p.day, { weekday: 'short' }) : p.repeat === 'year' ? 'Every ' + date(p.day, { month: 'long' }) : p.repeat === 'day' ? 'Every day' : days(p.days)} at ${time(p.at)}`
const state = p => {
  if (p.failed) return `It did not go through. ${p.failed}`
  if (p.missed) return `Missed ${date(p.last_at)}. ${p.missed}`
  if (!p.is_on) return p.next_at || !p.last_at ? 'Off' : `Shown ${date(p.last_at)} at ${clock(p.last_at)}`
  return new Date(p.next_at) <= Date.now() ? 'Due now. Waiting for a mute, quiet hours or another message to finish' : p.repeat === 'once' ? '' : `Next: ${date(p.next_at, { weekday: 'short' })}`
}

/* Messages the owner sets for later, once or on repeat. Hidden until the database has them. */
export function Plans({ lib, draft, rows, side, sendNow, sending }) {
  const [d, setD] = useState(null), [form, setForm] = useState(null), [busy, setBusy] = useState(false), [msg, setMsg] = useState('')
  useEffect(() => {
    const look = () => { if (!document.hidden) call({}).then(setD).catch(() => {}) }
    look()
    const t = setInterval(look, 60000)
    return () => clearInterval(t)
  }, [])
  if (!d) return null
  const save = async p => {
    setBusy(true); setMsg('')
    let ok = false
    try { setD(await call(p)); ok = true } catch (e) { setMsg(why(e)) }
    setBusy(false)
    return ok
  }
  const open = f => { setMsg(''); setForm(f) }
  /* the plan keeps its own time; the weather goes up with the newest forecast */
  const now = async p => {
    if (p.kind !== 'weather') return sendNow({ label: p.label, f: p.f, n: p.n })
    setBusy(true); setMsg('')
    try {
      const x = await call({})
      setD(x)
      if (x.weather?.f) await sendNow({ label: p.label, f: x.weather.f, n: x.weather.n }); else setMsg('The forecast is on its way. Try again in a minute.')
    } catch (e) { setMsg(why(e)) }
    setBusy(false)
  }
  return <>
    <h2 id="pl">Your messages</h2>
    {form ? <Form key={form.id || 'new'} {...{ form, lib, draft, rows, side, busy, msg, weather: d.weather }} onClose={() => open(null)} onSave={async p => { if (await save(p)) setForm(null) }} /> : <>
      <p>{d.plans.length ? 'These go up by themselves, even when the feeds are off. A mute holds them for up to two hours.' : 'Write something now and have it go up later, once or on repeat.'}</p>
      {d.plans.length > 0 && <ul aria-labelledby="pl" className="feeds own">
        {d.plans.map(p => <li key={p.id}>
          <div><b>{p.label}</b><span>{rule(p)}</span>{p.pickup && <span>A day later in holiday weeks</span>}{state(p) && <span>{state(p)}</span>}</div>
          <button className="line" aria-label={'Send now: ' + p.label} disabled={busy || sending} onClick={() => now(p)}>Send now</button>
          <button className="line" aria-label={'Edit ' + p.label} disabled={busy} onClick={() => open(p)}>Edit</button>
          {(p.is_on || p.next_at) && <button className={p.is_on ? 'line' : 'ink'} disabled={busy} aria-label={(p.is_on ? 'Turn off ' : 'Turn on ') + p.label} onClick={() => save({ do: 'on', id: p.id, on: !p.is_on })}>{p.is_on ? 'Turn off' : 'Turn on'}</button>}
        </li>)}
      </ul>}
      {msg && <p role="alert">{msg}</p>}
      <button className="ink full" onClick={() => open({})}>Schedule a message</button>
    </>}
  </>
}

function Form({ form, lib, draft, rows, side, weather, busy, msg, onClose, onSave }) {
  const old = !!form.id
  const [from, setFrom] = useState(!old ? 'type' : form.kind === 'weather' ? 'weather' : form.txt == null ? 'keep' : 'type')
  const [txt, setTxt] = useState(form.txt || ''), [edge, setEdge] = useState(form.edge || '')
  const [repeat, setRepeat] = useState(form.repeat || 'once'), [day, setDay] = useState(form.day || dayOf(Date.now())), [at, setAt] = useState(form.at || '')
  const [on, setOn] = useState(form.days || []), [pickup, setPickup] = useState(!!form.pickup), [sure, setSure] = useState(false)

  /* saved messages are copied in, so a later change to the library never changes what is scheduled */
  const saved = [...SETS.map(s => [s.name, s.items]), ['Saved', lib.filter(m => !['answer', 'spoiler', 'mystery'].includes(m.kind))]].filter(s => s[1].length)
  const pick = () => {
    if (from === 'weather') return { label: 'Weather', f: weather?.f || '', n: weather?.n || '' }
    if (from === 'keep') return form
    if (from === 'draft') return draft && !draft.secret ? { label: draft.title, f: draft.f, n: draft.n } : null
    if (from === 'type') { const s = txt.trim(); if (!s) return null; const c = compose(s, edge); return { label: s.replace(/\s+/g, ' ').slice(0, 60), f: c.f, n: c.n, design: c.design, over: rows === 6 ? c.overF : c.overN } }
    const [i, j] = from.split('.'), m = saved[i][1][j]
    return { label: m.title, f: m.f, n: m.n }
  }
  const m = pick(), empty = from === 'weather' && !m.f
  const ready = m && !m.over && at && (repeat === 'week' ? on.length : repeat === 'day' || day)
  const submit = () => onSave({
    do: 'save', ...(old ? { id: form.id } : {}), kind: from === 'weather' ? 'weather' : 'text', label: m.label, f: from === 'weather' ? '' : m.f, n: from === 'weather' ? '' : m.n,
    ...(from === 'type' ? { txt: txt.trim(), edge } : {}), repeat, at, day, days: on, pickup: repeat === 'week' && pickup
  })
  return <section className="plan" aria-label={old ? 'Edit a scheduled message' : 'Schedule a message'}>
    <label>What to show<select value={from} onChange={e => setFrom(e.target.value)}>
      {old && form.kind === 'text' && form.txt == null && <option value="keep">{form.label}</option>}
      <option value="type">Write my own</option>
      {draft && !draft.secret && <option value="draft">The draft above</option>}
      {weather && <option value="weather">{weather.place} weather forecast</option>}
      {saved.map(([n, items], i) => <optgroup key={n} label={n}>{items.map((x, j) => <option key={j} value={i + '.' + j}>{x.title}</option>)}</optgroup>)}
    </select></label>
    {from === 'type' && <>
      <label>Message<textarea rows="2" value={txt} maxLength={300} placeholder="Taco night at 6" onChange={e => setTxt(e.target.value)} /></label>
      <label>Border<select value={edge} onChange={e => setEdge(e.target.value)}>{BORDERS.map(([n, v]) => <option key={n} value={v}>{n}</option>)}{rows === 6 && byDate().map(g => <optgroup key={g.name} label={g.name}>{g.items.map(d => <option key={d.code} value={d.code}>{d.title}</option>)}</optgroup>)}</select></label>
    </>}
    {m && !empty && <Board grid={toGrid(m[side], rows)} />}
    {from === 'weather' && <p>{empty ? 'The forecast is on its way. You can schedule it now.' : 'This is the latest forecast. The board gets a new one each time.'} It comes from the National Weather Service.</p>}
    {m?.over && <p role="alert">{m.design ? 'Too long for this design. Trim it or pick another border.' : 'Too long for the board. Trim it a little.'}</p>}
    <label>How often<select value={repeat} onChange={e => setRepeat(e.target.value)}>{REPEATS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
    {repeat === 'week' && <>
      <div className="week" role="group" aria-label="Days">{DAYS.map((n, i) => <button key={n} className={on.includes(i) ? 'ink' : 'line'} aria-label={n} aria-pressed={on.includes(i)} onClick={() => setOn(on.includes(i) ? on.filter(x => x !== i) : [...on, i].sort())}>{n.slice(0, 2)}</button>)}</div>
      <label className="tick"><input type="checkbox" checked={pickup} onChange={e => setPickup(e.target.checked)} /><span>This is for the night before trash day<small>It goes up a day later in weeks when a holiday delays pickup.</small></span></label>
    </>}
    <div className="when">
      {(repeat === 'once' || repeat === 'year') && <label>Date<input type="date" value={day} min={repeat === 'once' ? dayOf(Date.now()) : undefined} onChange={e => setDay(e.target.value)} /></label>}
      <label>Time<input type="time" value={at} onChange={e => setAt(e.target.value)} /></label>
    </div>
    {msg && <p role="alert">{msg}</p>}
    <div className="duo"><button className="ink" disabled={busy || !ready} onClick={submit}>{old ? 'Save changes' : 'Schedule it'}</button><button className="line" onClick={onClose}>Cancel</button></div>
    {old && <button className="line full" disabled={busy} onClick={() => (sure ? onSave({ do: 'del', id: form.id }) : setSure(true))}>{sure ? 'Tap again to delete it' : 'Delete'}</button>}
  </section>
}
