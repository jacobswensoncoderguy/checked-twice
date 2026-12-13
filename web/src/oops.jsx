/* Every error message (Jake, Dec 11): say what went wrong and how to fix it, and offer "Still stuck? Tell us",
   which opens the feedback bubble with the message filled in. ct.js (the site's sign-in and Household screens)
   uses the same words through window.ctOops. */
import { canFeedback } from './store'

const WHY = {
  unavailable: "You're offline or the connection dropped. Check your Wi-Fi or signal, then try again.",
  session_expired: "You've been signed out. Reload the page and sign in again.",
  refused: "This list doesn't let you change that. Ask whoever runs the list, or check the present isn't hidden from you.",
  quota_exceeded: 'This list is out of room. Delete a few old presents or receipt photos, then try again.',
  image_rejected: "That picture couldn't be read. Use a JPEG or PNG photo under 20 MB.",
  rate_limited: 'Too many tries in a row. Wait a minute, then try again.',
  nodb: "This page isn't saving to your Claude account. Open it again from Claude Duet, then try again.",
  failed: 'Something went wrong on our side. Try again in a minute.',
}
/* sentences the server already words for people, each with its fix */
const SRV = [
  [/at least 3 people/i, 'Tick at least 3 people, then tap Start.'],
  [/only whoever runs/i, 'Ask whoever runs this list to do it.'],
  [/only draw for yourself/i, 'Pick your own name, or hand the phone to that person so they can draw.'],
  [/not in this draw|not on this list/i, 'Ask whoever runs the list to start the draw again with everyone in it.'],
  [/no names left/i, 'Everyone has drawn. Whoever runs the list can start a new draw.'],
  [/open lists|10 lists/i, 'Archive a list you are done with, in Lists, then try again.'],
]
const fixFor = m => (SRV.find(([r]) => r.test(m)) || [])[1]

/* say(error or code, 'what you tried') -> "Couldn't save that photo. You're offline… Check your Wi-Fi…" */
export function say(e, what) {
  const c = typeof e === 'string' ? e : e?.name === 'QuotaExceededError' ? 'quota_exceeded' : e?.code, w = what ? `Couldn't ${what}. ` : ''
  if (e?.why) { const f = fixFor(e.why); return w + e.why.replace(/\.?$/, '.') + (f ? ' ' + f : '') }
  if (c === 'cancelled') return 'Stopped.'
  return w + (WHY[c] || (typeof navigator !== 'undefined' && navigator.onLine === false ? WHY.unavailable : WHY.failed))
}

/* "Still stuck? Tell us": the feedback bubble listens here */
const L = new Set()
export const onTell = f => (L.add(f), () => L.delete(f))
export const tell = msg => L.forEach(f => f(msg))
export const canTell = () => L.size > 0 && canFeedback()

/* when the message already shows under its field (badField), this line keeps only "Still stuck?" and says the message to screen readers */
const inField = m => typeof document !== 'undefined' && [...document.querySelectorAll('[data-err]')].some(x => x.dataset.err === m)
export function Stuck({ msg, className = '' }) {
  if (!msg) return null
  const f = inField(msg)
  return <p role="alert" className={'text-sm font-semibold text-bad ' + className}><span className={f ? 'sr-only' : ''}>{msg}</span>{canTell() && <>{f ? '' : ' '}<button type="button" className="font-semibold text-pine underline" onClick={() => tell(msg)}>Still stuck? Tell us</button></>}</p>
}
if (typeof window !== 'undefined') window.ctOops = { say, tell, can: canTell }

/* point at the field to fix: red outline, cursor in it, and the message */
export function badField(form, name, setE, msg) {
  if (form) for (const x of [form, ...form.querySelectorAll('[data-err],[aria-invalid]')]) { x.removeAttribute('aria-invalid'); delete x.dataset.err }
  const el = form?.elements?.[name]
  if (el && el.setAttribute) { const w = el.closest('label') || el.parentElement
    el.setAttribute('aria-invalid', 'true'); w.dataset.err = msg
    el.addEventListener('input', () => { el.removeAttribute('aria-invalid'); delete w.dataset.err; setE('') }, { once: true })
    el.focus({ preventScroll: true }); el.scrollIntoView?.({ block: 'center' }) }
  setE(msg)
}
