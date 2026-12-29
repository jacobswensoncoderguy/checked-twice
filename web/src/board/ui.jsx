import { useState } from 'react'
import { ChevronLeft } from 'lucide-react'

/* Pieces every section shares, so like things look and work alike. */

/* one choice out of a few, side by side */
export const Seg = ({ label, value, set, options, disabled }) => <div className="seg" role="group" aria-label={label}>
  {options.map(([v, n]) => <button key={n} aria-pressed={v === value} disabled={disabled} onClick={() => set(v)}>{n}</button>)}
</div>

/* a row of names that scrolls sideways; a count shows how many are picked in each */
export const Chips = ({ label, value, set, options, count }) => <div className="scroll" role="group" aria-label={label}>
  {options.map(n => <button key={n} className={n === value ? 'ink' : 'line'} aria-pressed={n === value} onClick={() => set(n)}>{n}{count?.(n) > 0 && ` · ${count(n)}`}</button>)}
</div>

export const Switch = ({ on, label, disabled, onClick }) => <button className="switch" role="switch" aria-checked={!!on} aria-label={label} disabled={disabled} onClick={onClick}><i aria-hidden="true" /></button>

/* a screen opened from a list, with the way back */
export const Page = ({ title, back, from, children }) => <>
  <header className="page"><button className="line icon" aria-label={'Back to ' + from} onClick={back}><ChevronLeft size={22} aria-hidden="true" /></button><h1>{title}</h1></header>
  {children}
</>

/* like useState, but a section reopens where it was left */
const kept = {}
export const useKept = (key, first) => {
  const [v, set] = useState(kept[key] ?? first)
  return [v, x => { kept[key] = x; set(x) }]
}
