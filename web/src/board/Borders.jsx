import { useMemo, useState } from 'react'
import { Shuffle } from 'lucide-react'
import { compose, toGrid, borderGrid, isTile } from './grid.js'
import { byDate, groupOf } from './designs.js'
import { BORDERS } from './sets.js'

const Tiles = ({ s }) => <span className="mini" aria-hidden="true">{[...(s || '    ')].map((c, i) => <i key={i} className={c === ' ' ? 'none' : 't-' + c} />)}</span>
const FILL = { r: '#d0332f', o: '#e8762c', y: '#f5d02f', g: '#3d8b3d', b: '#2f5fb3', v: '#7c3f98', w: '#f5f5f7', k: '#000' }

/* one small board, drawn as a single picture so that twenty of them stay quick */
export const Mini = ({ grid }) => <svg viewBox="-6 -6 188 104" aria-hidden="true">
  {grid.map((r, y) => r.map((ch, x) => <g key={x + '-' + y}>
    <rect x={x * 8} y={y * 15.5} width="7" height="14" rx=".8" fill={isTile(ch) ? FILL[ch] : '#242526'} />
    {ch !== ' ' && !isTile(ch) && <text x={x * 8 + 3.5} y={y * 15.5 + 10.4} fontSize="9.5" fontWeight="600" textAnchor="middle" fill="#f4ecdc">{ch === '♥' ? '♥\uFE0E' : ch}</text>}
  </g>))}
</svg>

/* Plain bars, or a design for an occasion. Each one is shown with the words that are about to go up. */
export function Borders({ edge, onPick, text, base, rows }) {
  const groups = useMemo(() => byDate(), [])
  const [name, setName] = useState(() => groupOf(edge)?.name || groups[0].name)
  const set = rows === 6 && groups.find(g => g.name === name)
  const cards = useMemo(() => (set ? set.items.map(d => {
    let g = null
    if (text) { const c = compose(text, d.code); if (!c.overF) g = toGrid(c.f, 6) } else g = borderGrid(base, d.code)
    return { ...d, fits: !!g, grid: g || d.art.map(r => r.map(c => (c === '.' ? ' ' : c))) }
  }) : []), [set, text, base])
  /* a surprise from the set that is open, never the one already up and never one the words don't fit */
  const pool = (set ? cards.filter(d => d.fits).map(d => d.code) : BORDERS.map(b => b[1])).filter(c => c && c !== edge)
  return <>
    {rows === 6 && <div className="scroll" role="group" aria-label="Occasion">
      {[groups[0].name, 'Plain', ...groups.slice(1).map(g => g.name)].map(n => <button key={n} className={n === name ? 'ink' : 'line'} aria-pressed={n === name} onClick={() => setName(n)}>{n}</button>)}
    </div>}
    <button className="line full with" disabled={!pool.length} onClick={() => onPick(pool[Math.floor(Math.random() * pool.length)])}><Shuffle size={18} aria-hidden="true" />Shuffle</button>
    {set ? <>
      <div className="designs" role="group" aria-label={name + ' borders'}>
        {cards.map(d => <button key={d.code} className="design" aria-pressed={edge === d.code} onClick={() => onPick(edge === d.code ? '' : d.code)}>
          <Mini grid={d.grid} /><span>{d.n}. {d.title}{!d.fits && <small>Your words are too long for this one</small>}</span>
        </button>)}
      </div>
    </> : <div className="scroll" role="group" aria-labelledby="bd">
      {BORDERS.map(([n, v]) => <button key={n} className="edge" aria-pressed={edge === v} onClick={() => onPick(v)}><Tiles s={v && v.repeat(4).slice(0, 4)} />{n}</button>)}
    </div>}
  </>
}
