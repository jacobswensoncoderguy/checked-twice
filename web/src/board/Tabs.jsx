import { useMemo, useRef, useState } from 'react'
import { HEART, TILES, compose, toGrid, fromGrid, borderGrid } from './grid.js'
import { SETS } from './sets.js'
import { Borders } from './Borders.jsx'
import { Feeds, Pace } from './Feeds.jsx'
import { Plans } from './Plans.jsx'
import { Rotate } from './Rotate.jsx'
import { Quiet } from './Quiet.jsx'
import { Song } from './Song.jsx'
import { clock, dayName, dayOf, store } from './api.js'

const Row = ({ title, note, time, on, dim, active }) => (
  <li><button className="row" data-dim={dim || undefined} aria-pressed={active} onClick={on}>{time && <time>{time}</time>}<b>{title}</b>{note && <span>{note}</span>}</button></li>
)
const made = (title, text, edge) => { const c = compose(text, edge); return { title: title.slice(0, 60), f: c.f, n: c.n, overF: c.overF, overN: c.overN, design: c.design } }

export function Write({ text, setText, edge, setEdge, load, draft, live, liveGrid, rows, side }) {
  const [full, setFull] = useState(false)
  const change = (t, e) => {
    setText(t); setEdge(e); setFull(false)
    const s = t.trim()
    load(s ? { ...made(s.replace(/\s+/g, ' '), s, e), typed: true } : null)
  }
  const base = useMemo(() => (draft?.around ? draft.around.grid : draft && !draft.typed ? toGrid(draft[side], rows) : liveGrid), [draft, side, rows, liveGrid])
  /* with nothing typed, a border goes around the draft that is open, or else around what is on the board */
  const border = e => {
    if (text.trim()) return change(text, e)
    setEdge(e); setFull(false)
    const from = draft?.around ? draft.around.from : draft
    if (!e) return load(from)
    const g = borderGrid(base, e)
    if (!g) { setFull(true); return load(from) }
    const t = fromGrid(g), blank = t.replace(/[^|]/g, ' ')
    load({ title: from ? from.title : live.label || 'Message', secret: from?.secret, f: side === 'f' ? t : blank, n: side === 'n' ? t : blank, around: { from, grid: base } })
  }
  const box = useRef(null)
  const heart = () => {
    const b = box.current, i = b.selectionStart, t = text.slice(0, i) + HEART + text.slice(b.selectionEnd)
    change(t, edge)
    requestAnimationFrame(() => { b.focus(); b.setSelectionRange(i + 1, i + 1) })
  }
  return <>
    <h1>Say something.</h1>
    <textarea ref={box} aria-label="Your message" rows="3" value={text} placeholder="Taco night at 6" onChange={e => change(e.target.value, edge)} />
    <button className="line fit" onClick={heart}>Add a heart {HEART + '\uFE0E'}</button>
    <h2 id="bd">Border</h2>
    {full && <p role="alert">There is no room for that border around this message.</p>}
    <Borders edge={edge} onPick={border} text={text.trim()} base={base} rows={rows} />
  </>
}

export function Draw({ color, setColor, onFill, onClear, onUndo }) {
  return <>
    <h1>Paint with tiles.</h1>
    <p>Pick a color, then tap or drag across the board above.</p>
    <div className="colors" role="group" aria-label="Tile color">
      {[...Object.entries(TILES), [HEART, 'Heart'], [' ', 'Eraser']].map(([c, n]) => <button key={n} aria-label={n} title={n} className={c === ' ' ? 'erase' : c === HEART ? 'heart' : 't-' + c} aria-pressed={color === c} onClick={() => setColor(c)}>{c === HEART && HEART + '\uFE0E'}</button>)}
    </div>
    <div className="trio"><button className="line" onClick={onUndo}>Undo</button><button className="line" onClick={onFill}>Fill</button><button className="line" onClick={onClear}>Clear</button></div>
  </>
}

const KINDS = [['now', 'Any time'], ['feature', 'Moments'], ['trivia', 'Trivia'], ['joke', 'Jokes'], ['challenge', 'Challenges'], ['hunt', 'Scavenger hunt'], ['picture', 'Pictures'], ['mystery', 'Puzzle'], ['spoiler', 'Spoiler, no peeking']]
const pick = m => (m.kind === 'spoiler' ? { ...m, secret: true } : m)

export function Library({ lib, st, load, draft, live, act, busy }) {
  const soon = (st?.day || []).some(x => Math.abs(new Date(x.at) - Date.now()) < 3 * 864e5)
  const mails = st?.mail?.list || [], hasMail = mails.length > 0
  const names = useMemo(() => { const a = SETS.map(s => s.name); if (hasMail) a.unshift('Mail'); return lib.length ? (soon ? ['Christmas Day', ...a] : [...a, 'Christmas Day']) : a }, [lib, soon, hasMail])
  const [chosen, setChosen] = useState(null)
  const name = chosen || names[0], set = SETS.find(s => s.name === name)
  const row = m => <Row key={m.id || m.title} title={m.title} active={draft?.title === m.title} note={!draft && live.label === m.title ? 'On the board' : ''} on={() => load(pick(m))} />
  return <>
    <h1>Library.</h1>
    <div className="scroll" role="group" aria-label="Sets">{names.map(n => <button key={n} className={n === name ? 'ink' : 'line'} aria-pressed={n === name} onClick={() => setChosen(n)}>{n}</button>)}</div>
    {name === 'Mail' ? <>
      <p>Tap an email and the board pages through it. Pause and skip are under the board.</p>
      <ul>{mails.map(m => <Row key={m.id} title={m.title} active={st.mail.now?.id === m.id} note={`${dayName(m.at).split(', ')[1]}, ${Math.max(1, Math.round(m.pages * st.mail.secs / 60))} min`} on={() => { if (!busy) { load(null); act('mail_play', { id: m.id }) } }} />)}</ul>
      <h2 id="sp">Time per page</h2>
      <div className="trio" role="group" aria-labelledby="sp">{[[20, '20 seconds'], [30, '30 seconds'], [60, '1 minute']].map(([s, n]) => <button key={s} className={st.mail.secs === s ? 'ink' : 'line'} aria-pressed={st.mail.secs === s} disabled={busy} onClick={() => act('mail_speed', { secs: s })}>{n}</button>)}</div>
      <p>Vestaboard’s help page describes one change a minute under its warranty.</p>
    </> : set ? <ul>{set.items.map(row)}</ul> : KINDS.map(([k, label]) => {
      const items = lib.filter(m => m.kind === k)
      return items.length > 0 && <section key={k}><h2>{label}</h2>{k === 'hunt' && <p>Hide a note or treat at each stop first.</p>}<ul>{items.map(row)}</ul></section>
    })}
  </>
}

const ASKS = ['Who goes first?', 'Who gets the next gift?', 'Who picks the movie?', 'Who does the dishes?', 'Who says the prayer?']
const REPLIES = ['Yes', 'No', 'Ask again later', 'Absolutely', 'Not a chance', 'Ask your mother', 'Flip a coin', 'It looks good']
const any = a => a[Math.floor(Math.random() * a.length)]

export function Play({ load, rows }) {
  const [names, setNames] = useState(store('vb-names') || ''), [ask, setAsk] = useState(ASKS[0]), [done, setDone] = useState([])
  const [what, setWhat] = useState(store('vb-what') || ''), [when, setWhen] = useState(store('vb-when') || '')
  const people = names.split(',').map(s => s.trim()).filter(Boolean), left = people.filter(n => !done.includes(n))
  const spin = () => {
    const pool = left.length ? left : people, n = any(pool)
    setDone(left.length ? [...done, n] : [n])
    const c = compose(ask + '\n' + n, 'r')
    /* the small board has three rows, so a long question gives way to the name */
    const s = compose(ask, '').n.split('|')
    load({ title: 'Next: ' + n, f: c.f, n: s.length > 2 ? compose('Next up\n' + n, 'r').n : compose(ask + '\n' + n, '').n })
  }
  const days = when ? Math.round((Date.parse(when) - Date.parse(dayOf(Date.now()))) / 864e5) : NaN
  const count = () => load(made('Countdown: ' + what, days === 0 ? `${what}\nis today` : `${days} ${days === 1 ? 'day' : 'days'} until\n${what}`, 'wy'))
  return <>
    <h1>Who’s next?</h1>
    <label>Names, separated by commas<input value={names} placeholder="Sam, Alex, Grandma" onChange={e => { setNames(e.target.value); store('vb-names', e.target.value) }} /></label>
    <label>The question<select value={ask} onChange={e => setAsk(e.target.value)}>{ASKS.map(a => <option key={a}>{a}</option>)}</select></label>
    <div className="duo"><button className="ink" disabled={!people.length} onClick={spin}>Pick someone</button><button className="line" disabled={!done.length} onClick={() => setDone([])}>Start over</button></div>
    {done.length > 0 && <p>{left.length ? 'Still to go: ' + left.join(', ') + '.' : 'Everyone has had a turn.'}</p>}
    <h2>Quick games</h2>
    <ul>
      <Row title="Flip a coin" note="Heads or tails" on={() => load(made('Coin flip', any(['Heads', 'Tails']), 'y'))} />
      <Row title="Roll two dice" note="2 to 12" on={() => { const a = 1 + Math.floor(Math.random() * 6), b = 1 + Math.floor(Math.random() * 6); load(made('Dice', `${a} + ${b} = ${a + b}`, 'kw')) }} />
      <Row title="Ask the board" note="Yes, no, maybe" on={() => load(made('Ask the board', any(REPLIES), 'v'))} />
    </ul>
    <Song rows={rows} />
    <h2>Countdown</h2>
    <label>Counting down to<input value={what} maxLength={rows === 6 ? 40 : 28} placeholder="Family trip" onChange={e => { setWhat(e.target.value); store('vb-what', e.target.value) }} /></label>
    <label>Date<input type="date" value={when} onChange={e => { setWhen(e.target.value); store('vb-when', e.target.value) }} /></label>
    <button className="ink full" disabled={!what.trim() || !(days >= 0)} onClick={count}>{days >= 0 ? `Show ${days} ${days === 1 ? 'day' : 'days'}` : 'Show the countdown'}</button>
  </>
}

const SAID = { sent: 'Shown', missed: 'Missed', skipped: 'Skipped', waiting: '' }
/* one lineup message: the title opens it as a draft, the button puts it up as many times as it is tapped */
function Slot({ time, m, note, dim, load, sendNow, sending }) {
  const [sure, setSure] = useState(false)
  const go = () => { if (m.kind === 'spoiler' && !sure) return setSure(true); setSure(false); sendNow({ id: m.id }) }
  return <li>
    <button className="row" data-dim={dim || undefined} onClick={load}><time>{time}</time><b>{m.title}{note && <span>{note}</span>}</b></button>
    <button className="line" disabled={sending} aria-label={(sure ? 'Reveal it to everyone: ' : 'Send now: ') + m.title} onClick={go}>{sure ? 'Reveal it?' : 'Send now'}</button>
  </li>
}
export function Schedule({ st, lib, act, busy, load, rows, side, draft, sendNow, sending }) {
  const by = useMemo(() => Object.fromEntries(lib.map(m => [m.id, m])), [lib])
  const day = (st?.day || []).filter(x => by[x.id] && by[x.id].kind !== 'answer'), ahead = day.filter(x => x.s === 'waiting')
  const next = ahead[0], first = day[0]
  /* turning the lineup on under a mute that would swallow its start ends that mute a minute before */
  const turn = async () => {
    const on = !st.running, at = next && new Date(next.at)
    if (await act('run', { on }) && on && st.quiet && st.paused && next === first && at - Date.now() > 12e4 && (st.paused === 'infinity' || new Date(st.paused) >= at)) act('pause', { lineup: true })
  }
  return <>
    <h1>{first && dayOf(first.at) !== dayOf(Date.now()) ? dayName(first.at).split(',')[0] + '.' : 'Today.'}</h1>
    {ahead.length ? <>
      <div className="duo even"><p>{st.running ? 'The lineup is on. It runs by itself.' : 'The lineup is off. Nothing will be sent.'}</p><button className={st.running ? 'line' : 'ink'} disabled={busy} onClick={turn}>{st.running ? 'Turn off' : 'Turn on'}</button></div>
      <p>{dayName(first.at)}, Boise time. Anything you send yourself holds the lineup for four minutes. A mute skips whatever was due during it. Trivia answers and punchlines follow on their own.</p>
    </> : <p>No lineup is waiting.</p>}
    <Pace running={!!st?.running && ahead.length > 0} />
    {st?.jokes !== undefined && <>
      <h2>Jokes</h2>
      <div className="duo even"><p>{st.jokes ? 'A new joke every three minutes, until you turn it off.' : 'A new joke every three minutes.'}</p><button className={st.jokes ? 'line' : 'ink'} disabled={busy} onClick={() => act('jokes', { on: !st.jokes })}>{st.jokes ? 'Stop jokes' : 'Start jokes'}</button></div>
    </>}
    {st?.quiet && <Quiet {...{ quiet: st.quiet, waiting: st.running ? ahead : [], last: st.last, act, busy }} />}
    <Rotate {...{ lib, draft, rows }} running={!!st?.running && ahead.length > 0} />
    <Plans {...{ lib, draft, rows, side, sendNow, sending }} />
    <Feeds load={load} running={!!st?.running && ahead.length > 0} />
    {day.length > 0 && <><h2>Lineup</h2><p>Send now puts one up right away, as many times as you like. The lineup keeps its own times.</p></>}
    {day.length > 0 && <ul className="slots">{day.map(x => { const m = by[x.id]; return <Slot key={x.at} {...{ m, sendNow, sending }} time={clock(x.at)} dim={x.s !== 'waiting'} note={x === next && st.running ? 'Next' : m.kind === 'spoiler' ? 'No peeking' : SAID[x.s]} load={() => load(pick(m))} /> })}</ul>}
    <h2 id="md">Board model</h2>
    <div className="duo even" role="group" aria-labelledby="md">{[[6, 'Flagship'], [3, 'Note']].map(([r, n]) => <button key={n} className={st?.rows && rows === r ? 'ink' : 'line'} aria-pressed={!!st?.rows && rows === r} disabled={busy} onClick={() => act('size', { rows: r })}>{n}</button>)}</div>
    {!st?.rows && <p>This sets itself the first time a message goes out.</p>}
  </>
}
