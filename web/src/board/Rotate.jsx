import { useEffect, useMemo, useState } from 'react'
import { toGrid } from './grid.js'
import { byDate, designOf, forServer } from './designs.js'
import { BORDERS, pictureSets, still } from './sets.js'
import { Mini } from './Borders.jsx'
import { Chips, Seg } from './ui.jsx'
import { sb, why, clock, dayOf, store } from './api.js'

const call = async p => {
  const { data, error } = await sb.rpc('board_rotate', { p })
  if (error) throw error
  return data
}
const EVERY = { 1: 'minute', 60: 'hour', 120: '2 hours' }
const every = m => 'Every ' + (EVERY[m] || m + ' minutes')
const HOURS = [[1, '1 hour'], [2, '2 hours'], [4, '4 hours'], [8, '8 hours'], [24, '24 hours'], [0, 'Until I stop it']]
const named = code => designOf(code)?.title || BORDERS.find(b => b[1] === code)?.[0] || ''
const many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`
const at = t => (new Date(t) - Date.now() < 90000 ? 'in about a minute' : 'at about ' + clock(t))
const PLAIN = { name: 'Plain', items: BORDERS.filter(b => b[1]).map(([title, code]) => ({ code, title, art: toGrid([code.repeat(22).slice(0, 22), '', '', '', '', code.repeat(22).slice(0, 22)].join('|'), 6) })) }
/* The board plays its borders in the order they were sent, so shuffled ones are sent mixed. byDate() changes which set leads, so order is judged within each set. */
const mix = list => {
  const a = [...list]
  do for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } while (a.length > 2 && !mixed(a))
  return a
}
const mixed = list => list.length > 2 && !tidy(list)
const tidy = list => {
  const sets = [PLAIN, ...byDate()], of = c => sets.findIndex(g => g.items.some(x => x.code === c)), at = c => sets[of(c)]?.items.findIndex(x => x.code === c)
  return list.every((c, i) => i === 0 || (of(c) === of(list[i - 1]) ? at(c) > at(list[i - 1]) : !list.slice(0, i).some(x => of(x) === of(c))))
}
const bare = art => art.map(r => r.map(c => (c === '.' ? ' ' : c)))

/* Borders and pictures that change by themselves. Hidden until the database can do it. */
export function Rotate({ lib, draft, rows, running }) {
  const [d, setD] = useState(null), [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [msg, setMsg] = useState('')
  useEffect(() => {
    const look = () => { if (!document.hidden) call({}).then(setD).catch(() => {}) }
    look()
    const t = setInterval(look, 30000)
    document.addEventListener('visibilitychange', look)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', look) }
  }, [])
  if (!d || rows !== 6) return null
  const go = async p => {
    setBusy(true); setMsg('')
    /* the drawings go along when the server does not have this version of them */
    try { const s = forServer(BORDERS); setD(await call(p.do === 'start' && s.arts !== d.arts ? { ...p, ...s } : p)); setOpen(false) } catch (e) { setMsg(why(e)) }
    setBusy(false)
  }
  const again = () => go({ do: 'start', borders: mixed(d.borders) ? mix(d.borders) : d.borders, pics: d.pics, border_every: d.border_every, pic_every: d.pic_every, hours: d.hours })
  /* Lineup only: borders still arrive with each message, and the pictures between messages are put aside until they are wanted again. */
  const kept = (() => { try { return JSON.parse(store('vb-pics')) || [] } catch { return [] } })()
  const only = running && d.on && d.borders.length > 0 && d.pics.length > 0, back = d.on && d.pics.length === 0 && kept.length > 0
  const swap = () => {
    if (only) store('vb-pics', JSON.stringify(d.pics))
    go({ do: 'start', borders: d.borders, pics: only ? [] : kept, border_every: d.border_every, pic_every: d.pic_every, hours: d.hours })
  }
  const has = d.borders.length + d.pics.length > 0
  const what = [d.borders.length && many(d.borders.length, 'border') + (mixed(d.borders) ? ' shuffled, ' : ' ') + (back && running ? 'taking turns, one per message' : every(d.border_every).toLowerCase()), d.pics.length && many(d.pics.length, 'picture') + ' ' + every(d.pic_every).toLowerCase()].filter(Boolean).join(' and ')
  return <>
    {open ? <Setup {...{ d, lib, draft, busy, msg }} onClose={() => { setOpen(false); setMsg('') }} onStart={go} /> : d.on ? <section className="plan" aria-label="Rotation">
      <p className="lead">{what[0].toUpperCase() + what.slice(1)}, {d.until ? `until ${dayOf(d.until) === dayOf(Date.now()) ? '' : 'tomorrow at '}${clock(d.until)}` : 'until you stop it'}.</p>
      <p>{d.wait || (d.fresh ? `${d.showing ? `${d.showing} is up. ` : ''}${d.borders.length ? `The next message brings ${named(d.after)}.` : 'The next message replaces it.'}` : d.showing ? `Showing ${d.showing}. Your message comes back in a minute or two.` : d.borders.length === 0 ? '' : d.plain ? 'What is up now is a picture or has its own colors, so borders wait for the next message.' : d.none ? 'None of your borders has room for this message. They pick up again with the next one.' : `${d.now ? `${named(d.now)} is up. ` : ''}${d.next && d.next !== d.now ? `${named(d.next)} is next, ${at(d.next_at)}.` : ''}`)}</p>
      {!d.wait && !d.showing && d.pic && <p>{d.lineup ? `Next picture: ${d.pic}, in a gap in the lineup.` : `Next picture: ${d.pic}, ${at(d.pic_at)}.`}</p>}
      {only && <p>Lineup only keeps a border on each message and holds the pictures in between.</p>}
      {back && running && <p>Following the lineup only. Nothing changes between its messages.</p>}
      {msg && <p role="alert">{msg}</p>}
      {(only || back) && <button className="ink full" disabled={busy} onClick={swap}>{only ? 'Lineup only' : 'Bring pictures back'}</button>}
      <div className="duo"><button className={only || back ? 'line' : 'ink'} disabled={busy} onClick={() => go({ do: 'stop' })}>Stop</button><button className="line" onClick={() => setOpen(true)}>Change</button></div>
    </section> : <>
      <p>{has ? `Off. Your picks: ${what}.` : 'Borders and pictures that change by themselves, around whatever message is up.'}</p>
      {msg && <p role="alert">{msg}</p>}
      {has ? <div className="duo"><button className="ink" disabled={busy} onClick={again}>Start again</button><button className="line" onClick={() => setOpen(true)}>Change picks</button></div>
        : <button className="ink full" onClick={() => setOpen(true)}>Set up a rotation</button>}
    </>}
  </>
}

function Setup({ d, lib, draft, busy, msg, onClose, onStart }) {
  const groups = useMemo(() => { const g = byDate(); return [g[0], PLAIN, ...g.slice(1)] }, [])
  const has = d.borders.length + d.pics.length > 0
  const [on, setOn] = useState(() => (has ? d.borders.filter(named) : groups[0].items.map(x => x.code)))
  const [name, setName] = useState(groups[0].name)
  /* pictures are kept whole, so one made on Draw can be picked too */
  const albums = useMemo(() => {
    const own = draft && !draft.secret && !draft.around && still(draft) ? [{ title: draft.title, f: draft.f }] : [], sets = pictureSets(lib), seen = new Set()
    const other = [...own, ...d.pics].filter(x => !sets.some(s => s.items.some(y => y.f === x.f)))
    return [{ name: 'Yours', items: other }, ...sets].map(s => ({ name: s.name, items: s.items.filter(x => still(x) && x.f.trim() && !seen.has(x.f) && seen.add(x.f)).map(x => ({ title: x.title, f: x.f })) })).filter(s => s.items.length)
  }, [lib, draft, d.pics])
  const pool = albums.flatMap(a => a.items), [step, setStep] = useState('b'), [shelf, setShelf] = useState(albums[0].name), album = albums.find(a => a.name === shelf) || albums[0]
  const [pics, setPics] = useState(d.pics.map(x => x.f))
  const [bm, setBm] = useState(d.border_every), [pm, setPm] = useState(d.pic_every), [hours, setHours] = useState(has ? d.hours || 0 : 4)
  const [shuffle, setShuffle] = useState(() => mixed(d.borders))
  const flip = (list, x) => (list.includes(x) ? list.filter(y => y !== x) : [...list, x])
  const set = groups.find(g => g.name === name), codes = set.items.map(x => x.code), full = codes.every(c => on.includes(c))
  const count = g => g.items.filter(x => on.includes(x.code)).length
  /* they play in the order they are listed, set by set, unless shuffled */
  const listed = groups.flatMap(g => g.items.map(x => x.code)).filter(c => on.includes(c))
  const start = () => onStart({ do: 'start', borders: shuffle ? mix(listed) : listed, pics: pool.filter(x => pics.includes(x.f)), border_every: bm, pic_every: pm, hours: hours || null })
  return <section className="plan" aria-label="Set up a rotation">
    <Seg label="What to set up" value={step} set={setStep} options={[['b', `Borders${on.length ? ' · ' + on.length : ''}`], ['p', `Pictures${pics.length ? ' · ' + pics.length : ''}`], ['t', 'Timing']]} />
    {step === 'b' && <>
      <Chips label="Occasion" value={name} set={setName} options={groups.map(g => g.name)} count={n => count(groups.find(g => g.name === n))} />
      <div key={name} className="designs picks strip" role="group" aria-label={name + ' borders'}>{set.items.map((x, i) => <button key={x.code} className="design" aria-pressed={on.includes(x.code)} onClick={() => setOn(flip(on, x.code))}><Mini grid={bare(x.art)} /><span>{i + 1}. {x.title}</span></button>)}</div>
      <div className="duo even"><button className="line" onClick={() => setOn(full ? on.filter(c => !codes.includes(c)) : [...on, ...codes.filter(c => !on.includes(c))])}>{full ? 'Clear' : 'Pick all'} {name === 'Everyday' || name === 'Plain' ? name.toLowerCase() : name}</button>{on.length > 0 && <button className="line" onClick={() => setOn([])}>Clear all</button>}</div>
    </>}
    {step === 'p' && <>
      <Chips label="Collections" value={album.name} set={setShelf} options={albums.map(a => a.name)} count={n => albums.find(a => a.name === n).items.filter(x => pics.includes(x.f)).length} />
      <div key={album.name} className="designs picks strip" role="group" aria-label={album.name + ' pictures'}>{album.items.map(x => <button key={x.f} className="design" aria-pressed={pics.includes(x.f)} onClick={() => setPics(flip(pics, x.f))}><Mini grid={toGrid(x.f, 6)} /><span>{x.title}</span></button>)}</div>
      <p>Each one stays up until the next message, or two minutes when nothing else is running.</p>
    </>}
    {step === 't' && <>
      {on.length > 0 && <label>Change the border<select value={bm} onChange={e => setBm(+e.target.value)}>{[1, 2, 5, 10, 15, 30, 60].map(m => <option key={m} value={m}>{every(m)}</option>)}</select></label>}
      {on.length > 2 && <label className="tick"><input type="checkbox" checked={shuffle} onChange={e => setShuffle(e.target.checked)} /><span>Shuffle the borders<small>Each one plays once before any repeats.</small></span></label>}
      {pics.length > 0 && <label>Show a picture<select value={pm} onChange={e => setPm(+e.target.value)}>{[5, 10, 15, 30, 60, 120].map(m => <option key={m} value={m}>{every(m)}</option>)}</select></label>}
      <label>Keep going for<select value={hours} onChange={e => setHours(+e.target.value)}>{HOURS.map(([h, n]) => <option key={h} value={h}>{n}</option>)}</select></label>
      <p>{d.fresh === undefined ? '' : 'While the lineup or feeds run, every message arrives with a new border, and feeds speed up to match the fastest pace here. '}Your messages, the lineup and the feeds always go first. It rests in quiet hours and while the board is muted.</p>
    </>}
    {msg && <p role="alert">{msg}</p>}
    <div className="duo"><button className="ink" disabled={busy || on.length + pics.length === 0} onClick={start}>{d.on ? 'Save and restart' : 'Start rotating'}</button><button className="line" onClick={onClose}>Cancel</button></div>
  </section>
}
