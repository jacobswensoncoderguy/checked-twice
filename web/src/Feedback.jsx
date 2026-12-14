import { useEffect, useRef, useState } from 'react'
import { MessageSquarePlus, ImagePlus, X } from './icons'
import { Button, Dialog, cn } from './components/ui'
import { sendFeedback, fam } from './store'
import { shrink } from './services'
import { onTell, say } from './oops'

/* Feedback bubble (Jake, Dec 11): a small button in the bottom-left corner sends a problem or an idea straight to Claude,
   with the list, the sender's name and the app version. It sits above the bottom bar in the clean view.
   "Still stuck? Tell us" under an error opens it with that error filled in (show=false hides only the bubble). */
const KINDS = [['problem', 'Report a problem'], ['idea', 'Suggest an idea']]
export function Feedback({ name, lift, show = true }) {
  const [open, setOpen] = useState(false), [kind, setKind] = useState('problem'), [body, setBody] = useState(''), [shot, setShot] = useState('')
  const [st, setSt] = useState('') /* '' | busy | sent | err | big */
  const reset = () => { setBody(''); setShot(''); setSt(''); setKind('problem') }
  const ta = useRef(null)
  useEffect(() => { window.ctFb = () => { reset(); setOpen(true) } }, []) // Feedback in the ... menu
  useEffect(() => onTell(msg => { reset(); setBody(`The app said: "${msg}"\n\nWhat I was doing: `); setOpen(true)
    setTimeout(() => { const t = ta.current; if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length) } }, 80) }), [])
  const pick = async e => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { setShot(await shrink(f)); if (st === 'big') setSt('') } catch (x) { setSt('big') } }
  const send = async e => { e.preventDefault(); const t = body.trim(); if (!t) return setSt('empty'); setSt('busy')
    const CT = window.CT, page = [CT?.listName?.() || (fam ? "Boys' list" : 'Gift List'), lift ? 'clean view' : 'list view'].join(', ')
    try { await sendFeedback({ kind, body: t.slice(0, 2000), name: (name || '').slice(0, 80), page, version: __BUILD__, ...(shot ? { shot } : {}) }); setSt('sent') } catch (x) { setSt(say(x, 'send it')) } }
  return <>
    {show && <button type="button" aria-label="Report a problem or suggest an idea" onClick={() => { if (st === 'sent') reset(); setOpen(true) }}
      className={cn('fixed left-3 z-20 flex size-11 items-center justify-center rounded-full border border-line bg-card text-mute shadow-md hover:text-ink focus-visible:outline-3 focus-visible:outline-gold', lift ? 'bottom-[calc(84px+env(safe-area-inset-bottom))]' : 'bottom-[calc(12px+env(safe-area-inset-bottom))]')}>
      <MessageSquarePlus size={20} aria-hidden="true" /></button>}
    <Dialog open={open} onOpenChange={o => { setOpen(o); if (!o && st === 'sent') reset() }} title={st === 'sent' ? 'Thanks, sent' : 'Send a problem or an idea'}>
      {st === 'sent' ? <div className="flex flex-col gap-3"><p>Claude will look at it. Nothing in the app changes until it's approved.</p><Button onClick={() => { setOpen(false); reset() }}>Done</Button></div>
        : <form noValidate onSubmit={send} className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="What are you sending?">{KINDS.map(([k, l]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}
            className={cn('min-h-11 rounded-lg border px-2 text-sm font-semibold', kind === k ? 'border-pine bg-pine text-white' : 'border-line bg-bg text-ink')}>{l}</button>)}</div>
          <label className="flex flex-col gap-1 text-sm font-semibold">{kind === 'problem' ? 'What went wrong?' : "What's your idea?"}
            <textarea ref={ta} value={body} onChange={e => { setBody(e.target.value); if (st === 'empty') setSt('') }} maxLength={2000} rows={4} className="rounded-lg border border-line bg-bg p-3 text-base font-normal text-ink" /></label>
          {shot ? <div className="flex items-center gap-2"><img src={shot} alt="Attached screenshot" className="h-16 rounded-md border border-line" /><Button size="sm" variant="ghost" onClick={() => setShot('')}><X size={16} />Remove screenshot</Button></div>
            : <label className="inline-flex min-h-11 w-fit cursor-pointer items-center gap-2 rounded-lg border border-line px-3 text-sm font-semibold"><ImagePlus size={18} aria-hidden="true" />Add a screenshot (optional)
              <input type="file" accept="image/*" className="sr-only" onChange={pick} /></label>}
          {st && st !== 'busy' && <p role="alert" className="text-sm font-semibold text-bad">{{ empty: 'Type a few words first, in the box above.', big: "That picture is too big to attach. Take a screenshot of just the part that matters, or send without it." }[st] || st}</p>}
          <Button type="submit" disabled={st === 'busy'}>{st === 'busy' ? 'Sending…' : 'Send'}</Button>
        </form>}
    </Dialog></>
}
