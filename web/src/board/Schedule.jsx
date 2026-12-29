import { useEffect, useMemo, useState } from 'react'
import { CalendarClock, ChevronRight, Frame, ListOrdered, Moon, Newspaper, Ruler, Sunrise, Timer } from 'lucide-react'
import { Feeds, PACE, span } from './Feeds.jsx'
import { Mix } from './Mix.jsx'
import { Plans } from './Plans.jsx'
import { Rotate } from './Rotate.jsx'
import { Quiet } from './Quiet.jsx'
import { Page, Switch, useKept } from './ui.jsx'
import { sb, why, clock, dayName, dayOf } from './api.js'

const SAID = { sent: 'Shown', missed: 'Missed', skipped: 'Skipped', waiting: '' }
const pick = m => (m.kind === 'spoiler' ? { ...m, secret: true } : m)
const many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`
const hour = t => { const [h, m] = t.split(':'); return `${h % 12 || 12}${m === '00' ? '' : ':' + m} ${h < 12 ? 'AM' : 'PM'}` }
const TITLES = { plans: 'Your messages', lineup: 'Lineup', feeds: 'Feeds', rotate: 'Borders and pictures', quiet: 'Quiet hours', mix: 'Pictures in the mix' }

const Go = ({ icon: Icon, title, note, on, onClick }) => <li><button className="go" onClick={onClick}>
  <Icon size={20} strokeWidth={1.75} aria-hidden="true" /><b>{title}</b><span className={on ? 'on' : ''}>{note}</span><ChevronRight size={18} aria-hidden="true" />
</button></li>
const Choose = ({ icon: Icon, title, note, children }) => <li><label className="go"><Icon size={20} strokeWidth={1.75} aria-hidden="true" /><b>{title}</b><span>{note}</span>{children}</label></li>

/* one lineup message: the title opens it as a draft, the button puts it up as many times as it is tapped */
function Slot({ time, m, note, dim, load, sendNow, sending }) {
  const [sure, setSure] = useState(false)
  const go = () => { if (m.kind === 'spoiler' && !sure) return setSure(true); setSure(false); sendNow({ id: m.id }) }
  return <li>
    <button className="row" data-dim={dim || undefined} onClick={load}><time>{time}</time><b>{m.title}{note && <span>{note}</span>}</b></button>
    <button className="line" disabled={sending} aria-label={(sure ? 'Reveal it to everyone: ' : 'Send now: ') + m.title} onClick={go}>{sure ? 'Reveal it?' : 'Send'}</button>
  </li>
}

/* Everything that goes up by itself: one short list that says what each part is doing. A row opens its own screen. */
export function Schedule(p) {
  const { st, lib, act, busy, load, rows, page, go, back } = p
  const by = useMemo(() => Object.fromEntries(lib.map(m => [m.id, m])), [lib])
  const day = (st?.day || []).filter(x => by[x.id] && by[x.id].kind !== 'answer'), ahead = day.filter(x => x.s === 'waiting')
  const next = ahead[0], first = day[0], running = !!st?.running && ahead.length > 0
  /* turning the lineup on under a mute that would swallow its start ends that mute a minute before */
  const turn = async () => {
    const on = !st.running, at = next && new Date(next.at)
    if (await act('run', { on }) && on && st.quiet && st.paused && next === first && at - Date.now() > 12e4 && (st.paused === 'infinity' || new Date(st.paused) >= at)) act('pause', { lineup: true })
  }
  if (!TITLES[page]) return <Hub {...{ st, act, busy, rows, go, running, next }} />
  return <Page title={TITLES[page]} back={back} from={page === 'mix' ? 'Feeds' : 'Schedule'}>
    {page === 'plans' && <Plans {...p} />}
    {page === 'feeds' && <>
      <Feeds load={load} running={running} go={go} />
      {st?.jokes !== undefined && <ul className="feeds"><li><div><b>Jokes</b><span>A new joke every three minutes</span></div><Switch on={st.jokes} label="Jokes" disabled={busy} onClick={() => act('jokes', { on: !st.jokes })} /></li></ul>}
    </>}
    {page === 'mix' && <Mix />}
    {page === 'rotate' && <Rotate {...p} running={running} />}
    {page === 'quiet' && st?.quiet && <Quiet {...{ quiet: st.quiet, waiting: st.running ? ahead : [], last: st.last, act, busy }} />}
    {page === 'lineup' && <>
      {ahead.length ? <>
        <ul className="feeds"><li><div><b>{dayName(first.at)}</b><span>{st.running ? 'On. It runs by itself.' : 'Off. Nothing will be sent.'}</span></div><Switch on={st.running} label="Lineup" disabled={busy} onClick={turn} /></li></ul>
        <p>Anything you send yourself holds it for four minutes. A mute skips whatever was due. Answers and punchlines follow on their own.</p>
      </> : <p>No lineup is waiting.</p>}
      {day.length > 0 && <ul className="slots">{day.map(x => { const m = by[x.id]; return <Slot key={x.at} {...{ m, sendNow: p.sendNow, sending: p.sending }} time={clock(x.at)} dim={x.s !== 'waiting'} note={x === next && st.running ? 'Next' : m.kind === 'spoiler' ? 'No peeking' : SAID[x.s]} load={() => load(pick(m))} /> })}</ul>}
    </>}
  </Page>
}

const ask = async (name, p = {}) => { const { data, error } = await sb.rpc(name, { p }); if (error) throw error; return data }

function Hub({ st, act, busy, rows, go, running, next }) {
  const [plans, setPlans] = useKept('plans', null), [feeds, setFeeds] = useKept('feeds', null), [rot, setRot] = useKept('rot', null), [sun, setSun] = useKept('sun', null)
  const [saving, setSaving] = useState(false), [msg, setMsg] = useState('')
  useEffect(() => {
    const look = () => { if (!document.hidden) [['board_plans', setPlans], ['board_feeds', setFeeds], ['board_rotate', setRot], ['board_sun', setSun]].forEach(([n, set]) => ask(n).then(set).catch(() => {})) }
    look()
    const t = setInterval(look, 60000)
    return () => clearInterval(t)
  }, [])
  const pace = async every => {
    setSaving(true); setMsg('')
    try { setFeeds(await ask('board_feeds', { every })) } catch (e) { setMsg(why(e)) }
    setSaving(false)
  }
  const follow = async () => {
    setSaving(true); setMsg('')
    try { setSun(await ask('board_sun', { on: !sun.on })) } catch (e) { setMsg(why(e)) }
    setSaving(false)
  }
  const on = (plans?.plans || []).filter(p => p.is_on), soon = on.filter(p => p.next_at).sort((a, b) => new Date(a.next_at) - new Date(b.next_at))[0]
  const bad = (plans?.plans || []).some(p => p.failed || p.missed)
  const when = t => (dayOf(t) === dayOf(Date.now()) ? '' : new Date(t).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'America/Boise' }) + ' ') + clock(t)
  const live = (feeds?.feeds || []).filter(f => f.on), q = st?.quiet
  /* a pace set before these steps stays listed until another one is picked */
  const list = !feeds || PACE.includes(feeds.every) ? PACE : [feeds.every, ...PACE].sort((a, b) => a - b)
  return <>
    <h1 className="sr">Schedule</h1>
    <h2 className="cap">Set times</h2>
    <ul className="group">
      {plans && <Go icon={CalendarClock} title="Your messages" on={on.length} note={bad ? 'One didn’t go up' : soon ? `Next ${when(soon.next_at)}` : plans.plans.length ? 'All off' : 'None yet'} onClick={() => go('plans')} />}
      <Go icon={ListOrdered} title="Lineup" on={running} note={running ? `Next ${when(next.at)}` : next ? 'Off' : 'Nothing waiting'} onClick={() => go('lineup')} />
    </ul>
    <h2 className="cap">In between</h2>
    <ul className="group">
      {feeds && <Go icon={Newspaper} title="Feeds" on={live.length} note={live.length > 2 ? `${live.length} on` : live.map(f => f.name).join(', ') || 'Off'} onClick={() => go('feeds')} />}
      {feeds && <Choose icon={Timer} title="New message"><select aria-label="Put up a new message" value={feeds.every} disabled={saving} onChange={e => pace(+e.target.value)}>{list.map(m => <option key={m} value={m}>Every {span(m)}</option>)}</select></Choose>}
      {rot && rows === 6 && <Go icon={Frame} title="Borders and pictures" on={rot.on} note={!rot.on ? 'Off' : rot.wait ? 'Waiting' : rot.pics.length && rot.borders.length ? 'On' : rot.pics.length ? many(rot.pics.length, 'picture') : many(rot.borders.length, 'border')} onClick={() => go('rotate')} />}
      {/* hidden until the database can do it */}
      {sun && rows === 6 && <li><div className="go"><Sunrise size={20} strokeWidth={1.75} aria-hidden="true" /><b>Mountain view</b><span className={sun.on ? 'on' : ''}>{sun.on && sun.next ? `Next ${sun.next.id}, ${clock(sun.next.at)}` : 'Off'}</span><Switch on={sun.on} label="Mountain view that follows the sun" disabled={saving} onClick={follow} /></div></li>}
    </ul>
    <h2 className="cap">Rules</h2>
    <ul className="group">
      {q && <Go icon={Moon} title="Quiet hours" on={q.blocks.length} note={q.blocks.length > 1 ? `${q.blocks.length} a day` : q.blocks.map(b => `${hour(b.from)} to ${hour(b.to)}`)[0] || 'None'} onClick={() => go('quiet')} />}
      <Choose icon={Ruler} title="Board model"><select aria-label="Board model" value={st?.rows ? rows : ''} disabled={busy} onChange={e => act('size', { rows: +e.target.value })}>{!st?.rows && <option value="">Sets itself</option>}<option value={6}>Flagship</option><option value={3}>Note</option></select></Choose>
    </ul>
    {msg && <p role="alert">{msg}</p>}
  </>
}
