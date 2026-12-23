/* Jake (Dec 16): swipe a present to the left to show Won't buy. It asks first, then moves it (with the usual Undo).
   Up and down stay the page's scroll (touch-action: pan-y), and a tap still opens the present. */
import { useRef, useState } from 'react'
import { ask } from './ask'

const W = 104
export function Swipe({ name, onWont, className, children }) {
  const [x, setX] = useState(0), s = useRef(null), lastSwipe = useRef(0)
  const down = e => { if (e.button || e.target.closest('input,textarea,select,[contenteditable]')) return; s.current = { x: e.clientX, y: e.clientY, b: x, on: false } }
  const move = e => { const p = s.current; if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y
    if (!p.on) { if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) { s.current = null; return } if (Math.abs(dx) < 12) return; p.on = true; try { e.currentTarget.setPointerCapture(e.pointerId) } catch { } }
    setX(Math.max(-W, Math.min(0, p.b + dx))) }
  const up = () => { const p = s.current; s.current = null; if (!p?.on) return; lastSwipe.current = Date.now(); setX(v => v < -W / 2 ? -W : 0) }
  const wont = () => { setX(0); ask({ title: 'Move ' + name + " to Still considering?", body: "You can bring it back any time with Move back to Haven't Bought Yet.", yes: 'Still considering' }).then(ok => ok && onWont()) }
  return <div className={'swp' + (x ? ' on' : '') + (className ? ' ' + className : '')}>
    <button type="button" className="swb" tabIndex={x ? 0 : -1} aria-hidden={!x} onClick={wont}>Still considering</button>
    <div className="swr" style={x ? { transform: `translateX(${x}px)` } : undefined} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onClickCapture={e => { if (x || Date.now() - lastSwipe.current < 350) { e.stopPropagation(); e.preventDefault(); if (x && Date.now() - lastSwipe.current > 350) setX(0) } }}>{children}</div>
  </div>
}
