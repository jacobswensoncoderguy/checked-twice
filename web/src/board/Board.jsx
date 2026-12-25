import { useRef } from 'react'
import { isTile, plain, fromGrid } from './grid.js'

/* The board itself. With onPaint it is a canvas: tap or drag to set tiles. */
export default function Board({ grid, onPaint, onStroke }) {
  const ref = useRef(null), last = useRef('')
  const at = e => {
    const b = ref.current.getBoundingClientRect(), s = getComputedStyle(ref.current), px = parseFloat(s.paddingLeft), py = parseFloat(s.paddingTop)
    const c = Math.floor((e.clientX - b.left - px) / ((b.width - 2 * px) / grid[0].length)), r = Math.floor((e.clientY - b.top - py) / ((b.height - 2 * py) / grid.length))
    if (r < 0 || c < 0 || r >= grid.length || c >= grid[0].length || last.current === r + ',' + c) return
    last.current = r + ',' + c
    onPaint(r, c)
  }
  const on = onPaint ? {
    onPointerDown: e => { ref.current.setPointerCapture(e.pointerId); last.current = ''; onStroke(); at(e) },
    onPointerMove: e => { if (ref.current.hasPointerCapture(e.pointerId)) at(e) }
  } : {}
  const words = plain(fromGrid(grid))
  return (
    <div ref={ref} {...on} role="img" aria-label={words ? 'Board: ' + words : 'Board: a tile picture or blank'}
      className={'board' + (grid.length === 3 ? ' note' : '') + (onPaint ? ' canvas' : '')} style={{ gridTemplateColumns: `repeat(${grid[0].length}, minmax(0, 1fr))` }}>
      {grid.map((row, r) => row.map((ch, c) => (
        <i key={r + '-' + c}><b key={ch} className={isTile(ch) ? 't-' + ch : ''} style={onPaint ? undefined : { animationDelay: (c + r * 2) * 9 + 'ms' }}>{isTile(ch) ? '' : ch === '♥' ? '♥\uFE0E' : ch}</b></i>
      )))}
    </div>
  )
}
