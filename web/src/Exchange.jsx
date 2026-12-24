/* Gift exchange lists (Jake, Dec 18). Everyone adds their wishes, then draws one name. The server shows each person only
   their own things and, once they've drawn, the wishes of the person they drew; whoever runs the list sees every wish,
   never who drew whom or who bought what. This is the line at the top of such a list. */
import { useState, useEffect } from 'react'
import { Gift } from './icons'
import { money } from './model'
import { cn } from './components/ui'
import { useDraw } from './Santa'

const W = 'mx-auto w-[min(760px,calc(100%-24px))]'
export const isEx = () => window.CT?.list?.()?.kind === 'exchange'

/* { match, got, bought, total } from the server, read again when the list or the draw changes */
export function useEx(S) { const [st, setSt] = useState(null), ex = isEx(), list = window.CT?.listName?.()
  useEffect(() => { if (!ex) { setSt(null); return } let on = true
    const go = () => window.CT.exState().then(r => on && setSt(r || null), () => {})
    go(); addEventListener('ct-ss', go); return () => { on = false; removeEventListener('ct-ss', go) } }, [ex, list, S])
  return ex ? st || {} : null }

export function ExBar({ st, pm, x, S }) {
  const d = useDraw(S)
  const who = st.match ? pm[st.match]?.name || 'the person you drew' : '', when = x?.date ? new Date(x.date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) : ''
  return <div data-ex className={cn(W, 'mb-3 flex flex-col gap-1.5 rounded-xl border border-gold/60 bg-card p-3')}>
    <p className="flex items-start gap-2"><Gift size={20} className="mt-0.5 shrink-0 text-cran" aria-hidden="true" /><span><b>Gift exchange:</b> you only see the wishes of the person you drew.{x?.budget ? ` ${money(x.budget)} per gift.` : ''}{when ? ` Exchange on ${when}.` : ''}</span></p>
    {who ? <><p className="font-display text-xl font-extrabold text-head">You're buying for {who}</p>
      <p className="text-sm text-mute">Their wishes are below. Use Shop or Find best price on any of them{x?.budget ? `, and try to keep it to ${money(x.budget)}` : ''}.</p></>
      : st.hid ? <p className="font-semibold">You've drawn a name. Tap See my name and type your code to see who it is.</p>
      /* a member can't start the draw, so don't tell them to draw before it starts (testers, Dec 24) */
      : d === null && !window.CT?.list?.()?.runs ? <p className="font-semibold">Add your wishes. Waiting for {window.CT?.owner?.() || 'whoever runs the list'} to start the draw.</p>
      : <p className="font-semibold">Add your wishes, then draw a name.</p>}
    {st.got && <p className="font-semibold text-pine">Someone got you something.</p>}
    {st.total > 0 && <p className="text-sm text-mute">{st.bought || 0} of {st.total} have bought.</p>}
  </div> }
