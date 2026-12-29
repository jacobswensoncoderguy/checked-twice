import { useMemo, useRef, useState } from 'react'
import { Dice5, Disc3, HelpCircle, Hourglass, Music, Users } from 'lucide-react'
import { HEART, TILES, compose, toGrid, fromGrid, borderGrid } from './grid.js'
import { SETS, pictureSets, isPictures } from './sets.js'
import { Borders, Mini } from './Borders.jsx'
import { Song } from './Song.jsx'
import { Chips, Page, Seg, useKept } from './ui.jsx'
import { dayName, dayOf, store } from './api.js'

const Row = ({ title, note, on, active }) => <li><button className="row" aria-pressed={active} onClick={on}><b>{title}</b>{note && <span>{note}</span>}</button></li>
const Card = ({ title, note, on, active }) => <li><button className="card" aria-pressed={active} onClick={on}>{title}{note && <small>{note}</small>}</button></li>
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
    <div className="say"><textarea ref={box} aria-label="Your message" rows="2" value={text} placeholder="Taco night at 6" onChange={e => change(e.target.value, edge)} />
      <button className="heart icon" aria-label="Add a heart" onClick={heart}>{HEART + '\uFE0E'}</button></div>
    {full && <p role="alert">There is no room for that border around this message.</p>}
    <Borders edge={edge} onPick={border} text={text.trim()} base={base} rows={rows} />
  </>
}

export function Draw({ color, setColor, onFill, onClear, onUndo }) {
  return <>
    <p>Pick a color, then paint on the board above.</p>
    <div className="colors" role="group" aria-label="Tile color">
      {[...Object.entries(TILES), [HEART, 'Heart'], [' ', 'Eraser']].map(([c, n]) => <button key={n} aria-label={n} title={n} className={c === ' ' ? 'erase' : c === HEART ? 'heart' : 't-' + c} aria-pressed={color === c} onClick={() => setColor(c)}>{c === HEART && HEART + '\uFE0E'}</button>)}
    </div>
    <div className="trio"><button className="line" onClick={onUndo}>Undo</button><button className="line" onClick={onFill}>Fill</button><button className="line" onClick={onClear}>Clear</button></div>
  </>
}

const KINDS = [['now', 'Any time'], ['feature', 'Moments'], ['trivia', 'Trivia'], ['joke', 'Jokes'], ['challenge', 'Challenges'], ['hunt', 'Scavenger hunt'], ['mystery', 'Puzzle'], ['spoiler', 'Spoiler, no peeking']]
const pick = m => (m.kind === 'spoiler' ? { ...m, secret: true } : m)

export function Library({ lib, st, load, draft, live, act, busy }) {
  const mails = st?.mail?.list || []
  const [part, setPart] = useKept('part', 'Messages'), [set, setSet] = useKept('set', null), [album, setAlbum] = useKept('album', null)
  const soon = (st?.day || []).some(x => Math.abs(new Date(x.at) - Date.now()) < 3 * 864e5)
  const kinds = useMemo(() => KINDS.map(([k, label]) => [k, label, lib.filter(m => m.kind === k)]).filter(x => x[2].length), [lib])
  const names = useMemo(() => { const a = SETS.filter(s => !isPictures(s)).map(s => s.name); return kinds.length ? (soon ? ['Christmas Day', ...a] : [...a, 'Christmas Day']) : a }, [kinds, soon])
  const albums = useMemo(() => pictureSets(lib), [lib])
  const name = names.includes(set) ? set : names[0], pics = albums.find(a => a.name === album) || albums[0]
  const card = m => <Card key={m.id || m.title} title={m.title} active={draft?.title === m.title} note={!draft && live.label === m.title ? 'On the board' : ''} on={() => load(pick(m))} />
  const shown = part === 'Mail' && !mails.length ? 'Messages' : part
  return <>
    <h1 className="sr">Library</h1>
    <Seg label="Library" value={shown} set={setPart} options={['Messages', 'Pictures', ...(mails.length ? ['Mail'] : [])].map(x => [x, x])} />
    {shown === 'Messages' && <>
      <Chips label="Sets" value={name} set={setSet} options={names} />
      {name !== 'Christmas Day' ? <ul className="cards">{SETS.find(s => s.name === name).items.map(card)}</ul>
        : kinds.map(([k, label, items], i) => <details key={k} open={i === 0}><summary>{label}<span>{items.length}</span></summary>{k === 'hunt' && <p>Hide a note or treat at each stop first.</p>}<ul className="cards">{items.map(card)}</ul></details>)}
    </>}
    {shown === 'Pictures' && <>
      <Chips label="Collections" value={pics.name} set={setAlbum} options={albums.map(a => a.name)} />
      <div className="designs" role="group" aria-label={pics.name + ' pictures'}>{pics.items.map(m => <button key={m.id || m.title} className="design" aria-pressed={draft?.title === m.title} onClick={() => load(m)}>
        <Mini grid={toGrid(m.f, 6)} /><span>{m.title}{m.frames && <small>{m.frames.length} boards</small>}{!draft && live.label === m.title && <small>On the board</small>}</span>
      </button>)}</div>
    </>}
    {shown === 'Mail' && <>
      <label className="go plain"><b>Time per page</b><select value={st.mail.secs} disabled={busy} onChange={e => act('mail_speed', { secs: +e.target.value })}>{[[20, '20 seconds'], [30, '30 seconds'], [60, '1 minute']].map(([s, n]) => <option key={s} value={s}>{n}</option>)}</select></label>
      <ul>{mails.map(m => <Row key={m.id} title={m.title} active={st.mail.now?.id === m.id} note={`${dayName(m.at).split(', ')[1]}, ${Math.max(1, Math.round(m.pages * st.mail.secs / 60))} min`} on={() => { if (!busy) { load(null); act('mail_play', { id: m.id }) } }} />)}</ul>
      <p>Tap an email and the board pages through it. Vestaboard’s help page describes one change a minute under its warranty.</p>
    </>}
  </>
}

const ASKS = ['Who goes first?', 'Who gets the next gift?', 'Who picks the movie?', 'Who does the dishes?', 'Who says the prayer?']
const REPLIES = ['Yes', 'No', 'Ask again later', 'Absolutely', 'Not a chance', 'Ask your mother', 'Flip a coin', 'It looks good']
const any = a => a[Math.floor(Math.random() * a.length)]

const GAMES = { names: 'Pick someone', song: 'Flip to a song', count: 'Countdown' }
const Game = ({ icon: Icon, title, note, on }) => <button className="game" onClick={on}><Icon size={24} strokeWidth={1.6} aria-hidden="true" /><b>{title}</b><span>{note}</span></button>

export function Play({ load, rows, page, go, back }) {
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
  if (!GAMES[page]) return <>
    <h1 className="sr">Play</h1>
    <div className="games">
      <Game icon={Disc3} title="Flip a coin" note="Heads or tails" on={() => load(made('Coin flip', any(['Heads', 'Tails']), 'y'))} />
      <Game icon={Dice5} title="Roll two dice" note="2 to 12" on={() => { const a = 1 + Math.floor(Math.random() * 6), b = 1 + Math.floor(Math.random() * 6); load(made('Dice', `${a} + ${b} = ${a + b}`, 'kw')) }} />
      <Game icon={HelpCircle} title="Ask the board" note="Yes, no, maybe" on={() => load(made('Ask the board', any(REPLIES), 'v'))} />
      <Game icon={Users} title="Pick someone" note="Who goes first?" on={() => go('names')} />
      <Game icon={Hourglass} title="Countdown" note={what && days >= 0 ? `${days} ${days === 1 ? 'day' : 'days'} until ${what}` : 'Days until something'} on={() => go('count')} />
      {rows === 6 && <Game icon={Music} title="Flip to a song" note="Tiles on the beat" on={() => go('song')} />}
    </div>
  </>
  return <Page title={GAMES[page]} back={back} from="Play">
    {page === 'names' && <>
      <label>Names, separated by commas<input value={names} placeholder="Sam, Alex, Grandma" onChange={e => { setNames(e.target.value); store('vb-names', e.target.value) }} /></label>
      <label>The question<select value={ask} onChange={e => setAsk(e.target.value)}>{ASKS.map(a => <option key={a}>{a}</option>)}</select></label>
      <div className="duo"><button className="ink" disabled={!people.length} onClick={spin}>Pick someone</button><button className="line" disabled={!done.length} onClick={() => setDone([])}>Start over</button></div>
      {done.length > 0 && <p>{left.length ? 'Still to go: ' + left.join(', ') + '.' : 'Everyone has had a turn.'}</p>}
    </>}
    {page === 'song' && <Song rows={rows} />}
    {page === 'count' && <>
      <label>Counting down to<input value={what} maxLength={rows === 6 ? 40 : 28} placeholder="Family trip" onChange={e => { setWhat(e.target.value); store('vb-what', e.target.value) }} /></label>
      <label>Date<input type="date" value={when} onChange={e => { setWhen(e.target.value); store('vb-when', e.target.value) }} /></label>
      <button className="ink full" disabled={!what.trim() || !(days >= 0)} onClick={count}>{days >= 0 ? `Show ${days} ${days === 1 ? 'day' : 'days'}` : 'Show the countdown'}</button>
    </>}
  </Page>
}
