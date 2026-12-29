import { useEffect, useState } from 'react'
import { Chips, useKept } from './ui.jsx'
import { Mini } from './Borders.jsx'
import { TURNS } from './sets.js'
import { toGrid } from './grid.js'
import { sb, why } from './api.js'

const call = async (p = {}) => { const { data, error } = await sb.rpc('board_art', { p }); if (error) throw error; return data }

/* The pictures that take turns with the feeds. A tap leaves one out or puts it back, and the board follows at once. */
export function Mix() {
  const [d, setD] = useKept('mix', null), [shelf, setShelf] = useKept('mixShelf', TURNS[0].shelf), [busy, setBusy] = useState(false), [msg, setMsg] = useState('')
  useEffect(() => { call().then(setD).catch(e => setMsg(why(e))) }, [])
  if (!d) return msg ? <p role="alert">{msg}</p> : <p>Loading</p>
  const save = async p => {
    setBusy(true); setMsg('')
    try { setD(await call(p)) } catch (e) { setMsg(why(e)) }
    setBusy(false)
  }
  const on = x => d.some(y => y.shelf === x.shelf && y.title === x.title && y.on)
  const items = TURNS.filter(x => x.shelf === shelf && d.some(y => y.shelf === shelf && y.title === x.title)), full = items.every(on)
  return <>
    <Chips label="Collections" value={shelf} set={setShelf} options={[...new Set(TURNS.map(x => x.shelf))]} count={n => d.filter(x => x.shelf === n && x.on).length} />
    <p>Tap one to leave it out. Each one shows once before any repeats.</p>
    <div key={shelf} className="designs picks all" role="group" aria-label={shelf + ' pictures'}>{items.map(x => <button key={x.title} className="design" aria-pressed={on(x)} disabled={busy} onClick={() => save({ shelf, title: x.title, on: !on(x) })}><Mini grid={toGrid(x.frames[0].f, 6)} /><span>{x.title}</span></button>)}</div>
    <button className="line" disabled={busy} onClick={() => save({ shelf, on: !full })}>{full ? 'Leave out' : 'Put in'} all of {shelf}</button>
    {msg && <p role="alert">{msg}</p>}
  </>
}
