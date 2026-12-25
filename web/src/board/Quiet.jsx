import { useState } from 'react'
import { X } from 'lucide-react'
import { clock } from './api.js'

const same = (a, b) => JSON.stringify([a.blocks.map(x => [x.from, x.to]), a.all, a.force]) === JSON.stringify([b.blocks.map(x => [x.from, x.to]), b.all, b.force])
const hm = t => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Boise' })
/* an end earlier than its start runs past midnight */
const within = (t, { from, to }) => from && to && (from < to ? t >= from && t < to : t >= from || t < to)

/* Times of day when nothing goes up by itself. As many as the owner likes. */
export function Quiet({ quiet, waiting, last, act, busy }) {
  const [edit, setEdit] = useState(null)
  const q = edit || quiet, dirty = edit && !same(edit, quiet)
  const change = p => setEdit({ ...q, ...p })
  const set = (i, p) => change({ blocks: q.blocks.map((b, j) => (j === i ? { ...b, ...p } : b)) })
  const save = async () => { if (await act('quiet', { blocks: q.blocks.map(({ from, to }) => ({ from, to })), all: q.all, force: q.force })) setEdit(null) }
  const held = q.all ? waiting.filter(x => q.blocks.some(b => within(hm(x.at), b))) : []
  const refused = last?.status === 'failed' && /muted or in quiet hours/.test(last.detail) && !quiet.force
  return <>
    <h2 id="qh">Quiet hours</h2>
    <p>{q.blocks.length ? 'Feeds, borders, pictures, reminders and email notices stay off the board during these times, every day.' : 'None set. Add times of day when nothing should go up by itself.'}</p>
    {q.blocks.length > 0 && <ul aria-labelledby="qh" className="feeds quiet">
      {q.blocks.map((b, i) => <li key={i}>
        <input type="time" aria-label={`Quiet time ${i + 1} starts`} value={b.from} onChange={e => set(i, { from: e.target.value })} />
        <span>to</span>
        <input type="time" aria-label={`Quiet time ${i + 1} ends`} value={b.to} onChange={e => set(i, { to: e.target.value })} />
        <button className="line icon" aria-label={`Remove quiet time ${i + 1}`} onClick={() => change({ blocks: q.blocks.filter((_, j) => j !== i) })}><X size={18} aria-hidden="true" /></button>
      </li>)}
    </ul>}
    {q.blocks.length < 12 && <button className="line full" onClick={() => change({ blocks: [...q.blocks, { from: '13:00', to: '15:00' }] })}>Add a quiet time</button>}
    <label className="tick"><input type="checkbox" checked={q.all} onChange={e => change({ all: e.target.checked })} /><span>Hold the lineup and your scheduled messages too<small>When this is off, they still go up at their own times.</small></span></label>
    {held.length > 0 && <p role="status" className="warn">{held.length === 1 ? `This skips the ${clock(held[0].at)} lineup message.` : `This skips ${held.length} lineup messages, starting at ${clock(held[0].at)}.`}</p>}
    <label className="tick"><input type="checkbox" checked={q.force} onChange={e => change({ force: e.target.checked })} /><span>Ignore the mute and quiet hours in Vestaboard’s own app<small>{refused ? 'They turned away the last message. ' : ''}When this is on, only the times here count.</small></span></label>
    {dirty && <div className="duo"><button className="ink" disabled={busy || q.blocks.some(b => !b.from || !b.to)} onClick={save}>Save quiet hours</button><button className="line" onClick={() => setEdit(null)}>Cancel</button></div>}
  </>
}
