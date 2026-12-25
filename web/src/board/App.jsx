import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PenLine, Paintbrush, LayoutGrid, Dices, CalendarClock, SkipBack, SkipForward, Pause, Play as PlayIcon } from 'lucide-react'
import Board from './Board.jsx'
import { Write, Draw, Library, Play, Schedule } from './Tabs.jsx'
import { sb, api, why, clock } from './api.js'
import { toGrid } from './grid.js'

const TABS = [['Write', PenLine], ['Draw', Paintbrush], ['Library', LayoutGrid], ['Play', Dices], ['Schedule', CalendarClock]]
const HELLO = { f: 'wywywywywywywywywywywy||HELLO|||wywywywywywywywywywywy', n: 'wywywywywywywyw|HELLO|wywywywywywywyw' }
const EMPTY = { f: '', n: '' }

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

  const poll = useCallback(async () => {
    if (working.current || document.hidden) return
    try { const s = await api('state'); if (!working.current) { setSt(s); setMsg('') } } catch (e) { setMsg(why(e)) }
  }, [])
  useEffect(() => {
    poll()
    const t = setInterval(poll, reading ? 8000 : 30000), held = timers.current
    document.addEventListener('visibilitychange', poll)
    return () => { clearInterval(t); held.forEach(clearTimeout); document.removeEventListener('visibilitychange', poll) }
  }, [poll, reading])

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

  const last = st?.last, moving = last && (last.status === 'pending' || last.status === 'sending')
  const live = moving ? last : st?.shown || EMPTY
  const source = draft ? (draft.secret ? { f: 'NO PEEKING', n: 'NO PEEKING' } : draft) : live
  const grid = useMemo(() => toGrid(source[side], rows), [source, side, rows])
  const over = draft && (rows === 6 ? draft.overF : draft.overN)
  const next = (st?.day || []).find(x => x.s === 'waiting' && new Date(x.at) > Date.now())
  const answer = !draft && live.label && lib.find(m => m.kind === 'answer' && [' (answer)', ' (punchline)'].some(x => m.title === live.label + x))

  const status = !st ? 'Connecting…' : reading ? 'Reading an email' : moving ? 'Sending…' : st.running && next ? `Next at ${clock(next.at)}` : st.shown ? `On since ${clock(st.shown.at)}` : 'Nothing sent yet'
  const line = msg || (over ? 'Too long for the board. Trim it a little.' : draft ? 'Draft, not sent yet.'
    : mail && last?.status !== 'failed' ? `Page ${mail.page} of ${mail.pages}` : last?.status === 'failed' ? `“${last.label}” did not go through. ${last.detail}` : moving ? `Sending “${last.label}”.` : st?.shown ? 'This is on your board now.' : 'Write, draw or pick something to start.')

  /* painting works on whatever is showing, so a drawing can start from words */
  const paint = (r, c, ch = color) => setDraft(d => {
    const g = toGrid((d && !d.secret ? d : live)[side], rows)
    if (r == null) g.forEach(x => x.fill(ch)); else g[r][c] = ch
    const t = g.map(x => x.join('')).join('|'), blank = t.replace(/[^|]/g, ' ')
    return { title: 'Drawing', f: side === 'f' ? t : blank, n: side === 'n' ? t : blank }
  })
  const mark = () => { undo.current = [...undo.current.slice(-40), draft] }

  const shared = { lib, st, rows, side, draft, load, act, busy, live }
  return (
    <div className="app">
      <section className="pane">
        <div className="wide">
          <header><strong>Board</strong><span>{status}</span></header>
          <Board grid={grid} onPaint={tab === 'Draw' ? paint : null} onStroke={mark} />
          <div className="bar">
            <p role="status" className={msg || over || (!draft && last?.status === 'failed') ? 'alert' : ''}>{line}</p>
            {draft && <><button className="linedark" onClick={discard}>Discard</button><button className="light" disabled={busy || over} onClick={send}>Send</button></>}
            {!draft && mail && <>
              <button className="linedark icon" aria-label="Previous page" disabled={busy || mail.page < 2} onClick={() => act('mail_back')}><SkipBack size={18} aria-hidden="true" /></button>
              <button className="light icon" aria-label={reading ? 'Pause' : 'Keep reading'} disabled={busy || (!reading && mail.page >= mail.pages)} onClick={() => act(reading ? 'mail_pause' : 'mail_resume')}>{reading ? <Pause size={18} aria-hidden="true" /> : <PlayIcon size={18} aria-hidden="true" />}</button>
              <button className="linedark icon" aria-label="Skip to the next part" disabled={busy || mail.page >= mail.pages} onClick={() => act('mail_skip')}><SkipForward size={18} aria-hidden="true" /></button>
            </>}
            {!mail && answer && <button className="linedark" onClick={() => load(answer)}>Load the answer</button>}
          </div>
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
