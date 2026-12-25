import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PenLine, Paintbrush, LayoutGrid, Dices, CalendarClock, SkipBack, SkipForward, Pause, Play as PlayIcon } from 'lucide-react'
import Board from './Board.jsx'
import { Live } from './Live.jsx'
import { Write, Draw, Library, Play, Schedule } from './Tabs.jsx'
import { sb, api, why, clock, store } from './api.js'
import { toGrid, fromGrid } from './grid.js'

const TABS = [['Write', PenLine], ['Draw', Paintbrush], ['Library', LayoutGrid], ['Play', Dices], ['Schedule', CalendarClock]]
const HELLO = { f: 'wywywywywywywywywywywy||HELLO|||wywywywywywywywywywywy', n: 'wywywywywywywyw|HELLO|wywywywywywywyw' }
const EMPTY = { f: '', n: '' }
const GAME = /^(Next: .+|Coin flip|Dice|Ask the board)$/

export default function App() {
  const [phase, setPhase] = useState('wait')
  const [lib, setLib] = useState([])
  const [note, setNote] = useState('')
  const enter = useCallback(async () => {
    try { setLib(await api('lib') || []); setPhase('in') } catch (e) { setNote(why(e)); setPhase('out') }
  }, [])
  useEffect(() => { sb.auth.getSession().then(({ data }) => (data.session ? enter() : setPhase('out'))) }, [enter])
  if (phase === 'wait') return <main className="signin" aria-busy="true"><header><strong>Board</strong></header></main>
  return phase === 'in' ? <Remote lib={lib} /> : <SignIn note={note} onIn={enter} />
}

function SignIn({ note, onIn }) {
  const [msg, setMsg] = useState(''), [busy, setBusy] = useState(false)
  const go = async e => {
    e.preventDefault(); setBusy(true); setMsg('')
    const d = new FormData(e.currentTarget)
    try {
      const { error } = await sb.auth.signInWithPassword({ email: d.get('email').trim(), password: d.get('password') })
      if (error) setMsg(/invalid/i.test(error.message) ? 'That email and password do not match.' : why(error)); else await onIn()
    } catch (x) { setMsg(why(x)) }
    setBusy(false)
  }
  return (
    <main className="signin">
      <header><strong>Board</strong></header>
      <Board grid={toGrid(HELLO.f, 6)} />
      <h1>Your board, in your pocket.</h1>
      <form onSubmit={go}>
        <p>Use your Checked Twice email and password.</p>
        <label>Email<input name="email" type="email" autoComplete="username" required /></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
        <button className="light" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p role="alert" className="alert">{msg || note}</p>
      </form>
    </main>
  )
}

function Remote({ lib }) {
  const [tab, setTab] = useState('Write')
  const [st, setSt] = useState(null)
  const [draft, setDraft] = useState(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [text, setText] = useState(''), [edge, setEdge] = useState('b')
  const [color, setColor] = useState('b')
  const undo = useRef([]), working = useRef(false), timers = useRef([])
  const rows = st?.rows ? (st.rows >= 6 ? 6 : 3) : 6
  const side = rows === 6 ? 'f' : 'n'

  const mail = st?.mail?.now, reading = !!mail?.playing
  const last = st?.last, moving = last && (last.status === 'pending' || last.status === 'sending')

  const poll = useCallback(async () => {
    if (working.current || document.hidden) return
    try { const s = await api('state'); if (!working.current) { setSt(s); setMsg('') } } catch (e) { setMsg(why(e)) }
  }, [])
  useEffect(() => {
    /* opening the app makes the server ask the board what it shows; the second look picks up the answer */
    let again
    const look = () => { clearTimeout(again); poll(); again = setTimeout(poll, 4000) }
    look()
    const t = setInterval(poll, moving ? 3000 : reading ? 8000 : 25000), held = timers.current
    document.addEventListener('visibilitychange', look)
    return () => { clearInterval(t); clearTimeout(again); held.forEach(clearTimeout); document.removeEventListener('visibilitychange', look) }
  }, [poll, reading, moving])

  const act = async (a, p) => {
    if (working.current) return false
    working.current = true; setBusy(true); setMsg('')
    let ok = false
    try { setSt(await api(a, p)); ok = true; timers.current.push(setTimeout(poll, 4000), setTimeout(poll, 20000)) } catch (e) { setMsg(why(e)) }
    working.current = false; setBusy(false)
    return ok
  }
  const load = d => { undo.current = []; setDraft(d); setMsg('') }
  const discard = () => { load(null); setText('') }
  const send = async () => {
    const d = draft
    if (await act(d.id ? 'send' : 'text', d.id ? { id: d.id } : { label: d.title, f: d.f, n: d.n })) { undo.current = []; setDraft(x => (x === d ? null : x)); if (d.typed) setText('') }
  }

  /* the board's own answer wins over our last message, because the Vestaboard app can change it too */
  const sent = st?.shown || EMPTY, seen = st?.live && (!sent.at || new Date(st.live.at) - new Date(sent.at) > 3000) ? st.live : null
  const sentGrid = useMemo(() => toGrid(sent[side], rows), [sent, side, rows])
  const liveGrid = useMemo(() => (seen ? toGrid(seen.f, rows) : sentGrid), [seen, sentGrid, rows])
  const ours = !seen || fromGrid(liveGrid) === fromGrid(sentGrid)
  const live = ours ? sent : { f: seen.f, n: seen.f }
  const drawing = tab === 'Draw' && !draft, making = draft || drawing
  const grid = useMemo(() => (draft ? toGrid(draft.secret ? 'NO PEEKING' : draft[side], rows) : liveGrid), [draft, liveGrid, side, rows])
  const over = draft && (rows === 6 ? draft.overF : draft.overN)
  const next = (st?.day || []).find(x => x.s === 'waiting' && new Date(x.at) > Date.now())
  /* the lineup is about to start when its next message has none in the two hours before it */
  const start = st?.running && st.quiet && next && !st.day.some(x => new Date(next.at) - new Date(x.at) > 0 && new Date(next.at) - new Date(x.at) < 72e5) ? next.at : null
  /* A mute never outlasts the start of a lineup: it ends a minute before, so nobody has to remember. A mute tapped in the last two minutes is meant, and stays. */
  const mute = async (a, p) => {
    const until = a === 'resume' ? 0 : p.forever ? Infinity : (a === 'extend' ? +new Date(st.paused) : Date.now()) + p.minutes * 6e4
    const late = start && new Date(start) - Date.now() > 12e4 && until > new Date(start) - 6e4
    return late ? act('pause', { lineup: true }) : act(a, p)
  }
  /* A game result stays up until something replaces it, and a rotation keeps bringing it back. This takes it down.
     The label is remembered, because a rotating picture can be covering the game. */
  useEffect(() => { if (last?.label && last.source !== 'rotate') store('vb-last', JSON.stringify({ label: last.label, id: last.id, at: last.created_at })) }, [last?.id])
  const under = (() => { if (last?.source !== 'rotate') return last; try { return JSON.parse(store('vb-last')) } catch { return null } })()
  const newer = under && (st?.day || []).some(x => x.s === 'sent' && new Date(x.at) > new Date(under.at || under.created_at))
  const game = ours && !mail && (GAME.test(last?.label) || (under && !newer && GAME.test(under.label)))
  const blank = !liveGrid.some(r => r.some(x => x !== ' ' && x !== 'b'))
  const clear = async () => {
    const day = st.running ? (st.day || []).filter(x => x.s === 'sent' && Date.now() - new Date(x.at) < 36e5) : []
    /* a finished game gives way to the lineup's last moment or picture; a question would come back without its answer */
    const back = game && day.map(x => lib.find(m => m.id === x.id)).filter(m => m && (m.kind === 'feature' || m.kind === 'picture')).pop()
    const none = n => Array(n).fill(' '.repeat(n === 6 ? 22 : 15)).join('|')
    if (!await act(back ? 'send' : 'text', back ? { id: back.id } : { label: 'Cleared', f: none(6), n: none(3) })) return
    /* anything sent by hand holds the lineup for four minutes; a mute that ends at once lifts that hold */
    if (st.running && next && !st.paused && new Date(next.at) - Date.now() < 27e4 && await act('pause', { minutes: 10 })) await act('resume')
  }
  const answer = !draft && live.label && lib.find(m => m.kind === 'answer' && [' (answer)', ' (punchline)'].some(x => m.title === live.label + x))

  const title = !st ? 'Connecting…' : !ours ? 'Sent from another app' : sent.at ? `${sent.label}, since ${clock(sent.at)}` : 'Nothing sent yet'
  const line = msg || (moving ? `Sending “${last.label}” to the board…` : last?.status === 'failed' ? `“${last.label}” did not go through. ${last.detail}`
    : mail ? `${reading ? 'Reading an email. ' : ''}Page ${mail.page} of ${mail.pages}` : st?.running && next && !st.paused ? `Lineup is on. Next at ${clock(next.at)}.` : st?.quiet?.until && !st.paused ? `Quiet hours until ${clock(st.quiet.until)}.` : '')

  /* painting works on whatever is showing, so a drawing can start from words */
  const paint = (r, c, ch = color) => setDraft(d => {
    const g = (d && !d.secret ? toGrid(d[side], rows) : liveGrid.map(x => [...x]))
    if (r == null) g.forEach(x => x.fill(ch)); else g[r][c] = ch
    const t = g.map(x => x.join('')).join('|'), blank = t.replace(/[^|]/g, ' ')
    return { title: 'Drawing', f: side === 'f' ? t : blank, n: side === 'n' ? t : blank }
  })
  const mark = () => { undo.current = [...undo.current.slice(-40), draft] }

  const shared = { lib, st, rows, side, draft, load, act, busy, live, liveGrid }
  return (
    <div className="app">
      <section className={making ? 'pane making' : 'pane'}>
        <div className="wide">
          <Live grid={liveGrid} title={title} small={!!making} paused={st?.paused} canPause={st?.paused !== undefined} canExtend={!!st?.extend} canForever={!!st?.forever} canLineup={!!st?.quiet} next={st?.running ? next : null} start={start} act={mute} busy={busy} />
          {(line || answer || (st && !draft && !blank) || (mail && !draft)) && <div className="bar">
            <p role="status" className={msg || (!moving && last?.status === 'failed') ? 'alert' : ''}>{line}</p>
            {!draft && mail && <>
              <button className="linedark icon" aria-label="Previous page" disabled={busy || mail.page < 2} onClick={() => act('mail_back')}><SkipBack size={18} aria-hidden="true" /></button>
              <button className="light icon" aria-label={reading ? 'Stop reading' : 'Keep reading'} disabled={busy || (!reading && mail.page >= mail.pages)} onClick={() => act(reading ? 'mail_pause' : 'mail_resume')}>{reading ? <Pause size={18} aria-hidden="true" /> : <PlayIcon size={18} aria-hidden="true" />}</button>
              <button className="linedark icon" aria-label="Skip to the next part" disabled={busy || mail.page >= mail.pages} onClick={() => act('mail_skip')}><SkipForward size={18} aria-hidden="true" /></button>
            </>}
            {!mail && answer && <button className="linedark" onClick={() => load(answer)}>Load the answer</button>}
            {!draft && !mail && st && !blank && <button className={game ? 'light' : 'linedark'} disabled={busy || moving} onClick={clear}>{game ? 'End game' : 'Clear'}</button>}
          </div>}
          {making && <section className="draft" aria-label="Draft">
            <header>
              <p role="status"><strong>Draft</strong><span className={over ? 'alert' : ''}>{over ? draft.design ? 'Too long for this design' : 'Too long. Trim it a little.' : 'Not on the board yet'}</span></p>
              {draft && <><button className="linedark" onClick={discard}>Discard</button><button className="light" disabled={busy || over} onClick={send}>Send</button></>}
            </header>
            <Board grid={grid} onPaint={tab === 'Draw' ? paint : null} onStroke={mark} />
          </section>}
        </div>
      </section>
      <main className="wide content">
        {tab === 'Write' && <Write {...shared} {...{ text, setText, edge, setEdge }} />}
        {tab === 'Draw' && <Draw {...{ color, setColor }} onFill={() => { mark(); paint(null, null) }} onClear={() => { mark(); paint(null, null, ' ') }} onUndo={() => { if (undo.current.length) setDraft(undo.current.pop()) }} />}
        {tab === 'Library' && <Library {...shared} />}
        {tab === 'Play' && <Play {...shared} />}
        {tab === 'Schedule' && <Schedule {...shared} />}
      </main>
      <nav aria-label="Sections">
        {TABS.map(([t, Icon]) => <button key={t} aria-current={tab === t ? 'page' : undefined} onClick={() => { setTab(t); window.scrollTo(0, 0) }}><Icon size={22} strokeWidth={1.75} aria-hidden="true" />{t}</button>)}
      </nav>
    </div>
  )
}
