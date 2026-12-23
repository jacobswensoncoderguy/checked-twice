/* Share this page, and Add to Home Screen. Site: the step-by-step setup in ct.js. Artifacts: the browser's own steps, in a banner and in the share sheet. */
import { useState, useEffect, useSyncExternalStore } from 'react'
import { Share, X } from './icons'
import { Button, Dialog } from './components/ui'
import { useApp, listCode, takeCode, toast } from './store'

const M = import.meta.env.MODE, SITE = M !== 'artifact' && M !== 'family'
export const C = M === 'family' ? { k: 'bgc-a2hs-off', url: 'https://claude.ai/artifact/9B1KJ1czYfj8ncGuroPpeQ', title: 'Our gift checklist', text: 'Our gift checklist for the boys:', note: "Only people invited from the page's Share menu on claude.ai can open this link." }
  : M === 'artifact' ? { k: 'ct-a2hs-off', url: 'https://claude.ai/artifact/U5JXmYxsM1QJvPvrjLU3Pw', title: 'Checked Twice', text: 'Checked Twice: a gift list that starts fresh for you. Add the people you shop for and track every present, for Christmas and birthdays.', note: 'Anyone the page is shared with can open this link and starts their own empty list.' }
  : { url: location.origin + location.pathname, title: 'Checked Twice', text: 'Checked Twice: a gift list that starts fresh for you. Add the people you shop for and track every present, for Christmas and birthdays.', note: 'Anyone with this link can sign in and start their own list. To let someone help with yours, use Household and sharing instead.' }
const ua = navigator.userAgent || '', ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), ios = /iPhone|iPod/.test(ua) || ipad, and = /Android/i.test(ua)
const crios = /CriOS/.test(ua) || !!window.__gCrWeb, oth = /FxiOS|EdgiOS|OPiOS|GSA\//.test(ua)
export const solo = (() => { try { return navigator.standalone === true || matchMedia('(display-mode: standalone)').matches } catch (e) { return false } })()
let DP = null, subs = new Set(), ver = 0; const bump = () => { ver++; subs.forEach(f => f()) }
addEventListener('beforeinstallprompt', e => { e.preventDefault(); DP = e; bump() }); addEventListener('appinstalled', () => { DP = null; bump() })
/* Share the app with new people: the Checked Twice site in all 3 versions, so they start their own lists (Jake, Dec 14) */
const APP = { url: 'https://jacobswensoncoderguy.github.io/checked-twice/', title: 'Checked Twice', text: 'Checked Twice: a gift list that starts fresh for you. Add the people you shop for and track every present, for Christmas and birthdays.', note: 'Anyone with this link can make their own account and start their own lists.' }
const canNative = c => { try { return !!(navigator.share && (!navigator.canShare || navigator.canShare({ title: c.title, text: c.text, url: c.url }))) } catch (e) { return false } }
const native = async c => { try { await navigator.share({ title: c.title, text: c.text, url: c.url }); return 'ok' } catch (e) { return e?.name === 'AbortError' ? 'cancel' : 'fail' } }

/* Gift List and Boys' list: carry a signed-out list from Safari or Chrome to the Home Screen app, which has its own storage (Jake, Dec 11) */
export function Carry({ onDone }) {
  const { mode, why, S } = useApp(), [show, setShow] = useState(''), [txt, setTxt] = useState(''), [no, setNo] = useState(false)
  if (SITE) return null
  if (!solo) {
    if (mode !== 'local' || why === 'chosen' || !S.people.length) return null
    const copy = async () => { const c = listCode(); try { await navigator.clipboard.writeText(c); toast('List copied. Now add the Home Screen icon, open it and tap Paste my list.') } catch (e) { setShow(c) } }
    return <div className="mt-2 rounded-lg border border-gold p-2 text-sm"><b>Moving to the Home Screen app?</b> It keeps its own storage, so bring your list along: tap <b>Copy my list</b> here, add the icon, open it, then tap <b>Paste my list</b> there. Photos stay in this browser.
      <div className="mt-2"><Button size="sm" onClick={copy}>Copy my list</Button></div>
      {show && <><p className="mt-2">Copying is blocked here. Press and hold the box, tap Select All, then Copy.</p><textarea readOnly value={show} onFocus={e => e.target.select()} className="mt-1 h-20 w-full rounded border border-line p-1 text-xs" /></>}</div>
  }
  const add = async t => { const r = takeCode(t); if (r == null) return toast("That isn't a copied list. In Safari or Chrome, open this list, tap Share the app, then Copy my list.", false, true); setTxt(''); setNo(false); onDone?.(); toast(r === 'nothing new' ? 'Everything in that list is already here.' : 'Added ' + r + ' from your browser.') }
  /* iPhone may refuse or hand back nothing; then say so right here and point to the box beside the button (Jake, Dec 12) */
  /* a browser can also leave the read waiting with no answer, so after 3 seconds point to the box anyway (a late answer still adds) */
  const paste = async () => { setNo(false); const w = setTimeout(() => setNo(true), 3000); try { const t = await navigator.clipboard.readText(); clearTimeout(w); if (t?.trim()) return add(t) } catch (e) { clearTimeout(w) } setNo(true) }
  return <div className="mt-2 rounded-lg border border-gold p-2 text-sm"><b>Started your list in Safari or Chrome?</b> Open it there, tap <b>Share the app</b>, then <b>Copy my list</b>. Come back here and tap <b>Paste my list</b>. People, presents and prices come over; photos stay in the browser.
    <div className="mt-2 flex items-start gap-2"><Button size="sm" onClick={paste}>Paste my list</Button>
      <textarea value={txt} onChange={e => { setTxt(e.target.value); setNo(false) }} placeholder="Or paste it here" aria-label="Paste your copied list here" className="h-14 min-w-0 flex-1 rounded border border-line p-1 text-xs" /></div>
    {no && <p role="alert" className="mt-1">Your phone didn't hand over what you copied. Press and hold the box beside the button, tap Paste, then tap Add my list.</p>}
    {txt && <Button size="sm" className="mt-1" onClick={() => add(txt)}>Add my list</Button>}</div>
}

/* The browser's own steps (artifacts only). */
function How({ nb }) {
  useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => ver); const [alt, setAlt] = useState(false)
  const S = <Share size={16} className="inline align-[-3px]" aria-label="Share icon" />, fin = <> scroll down, tap <b>Add to Home Screen</b>, then tap <b>Add</b>. It opens like an app from then on. </>
  const sw = l => <button type="button" className="font-semibold text-pine underline" onClick={() => setAlt(a => !a)}>{l}</button>
  const t = solo ? 'Checked Twice is already on your Home Screen.' : ios ? (oth && !alt ? <>Open your browser's menu, tap <b>Share</b> {S}, then{fin}{sw('Using Safari?')}</>
      : crios !== alt ? <>In <b>Chrome</b>, tap <b>Share</b> {S} in the address bar (or tap <b>⋯</b>, then <b>Share</b>), then{fin}{sw('Using Safari?')}</>
      : <>In <b>Safari</b>, tap <b>Share</b> {S}{ipad ? ' at the top' : ''} (on newer iPhones, tap <b>⋯</b> first, then <b>Share</b>), then{fin}{sw('Using Chrome?')}</>)
    : and && DP ? <>Tap <b>Install</b> to put Checked Twice on your home screen as an app. <Button size="sm" onClick={() => { const d = DP; DP = null; d.prompt(); d.userChoice.finally(bump) }}>Install</Button></>
    : and ? <>Open your browser's menu <b>⋮</b>, choose <b>Add to Home screen</b> or <b>Install app</b>, and name it Checked Twice.</> : <>On your phone, open this page in Safari or Chrome, then choose <b>Add to Home Screen</b> from the browser's Share or ⋮ menu.</>
    return <><p>{nb && (ios || and) && !solo && !(and && DP) && <><b>Use your browser's own button in its address bar</b>, not the Share the app button at the top of Checked Twice. That one only sends the link. </>}{t}</p><Carry /></>
}
export function A2Banner() {
  const [off, setOff] = useState(() => { try { return localStorage.getItem(C.k) === '1' } catch (e) { return true } })
  if (SITE || off || solo || !(ios || and)) return null
  return <div id="a2hs" role="region" aria-label="Add to Home Screen" className="mx-auto mt-3 flex w-[min(760px,calc(100%-24px))] gap-3 rounded-xl border border-line bg-card p-3 text-sm">
    <div className="flex-1"><b className="block">Add Checked Twice to your phone's home screen as an app</b><How nb /></div>
    <button type="button" aria-label="Close" className="-m-1 grid size-9 place-items-center text-mute" onClick={() => { setOff(true); try { localStorage.setItem(C.k, '1') } catch (e) { } }}><X size={18} /></button></div>
}

export function ShareSheet() {
  const [open, setOpen] = useState(false), [msg, setMsg] = useState(''), [c, setC] = useState(C)
  useEffect(() => { const f = async e => { const t = e.target.closest?.('[data-a2hs],[data-share]'); if (!t) return
      if (t.matches('[data-a2hs]')) { e.preventDefault(); t.closest('details')?.removeAttribute('open'); setOpen(false); if (SITE) window.ctSetup?.(); else { setMsg(''); setC(C); setOpen(true) } return }
      const k = t.dataset.share === 'app' ? APP : C; if (canNative(k) && await native(k) !== 'fail') return; setMsg(''); setC(k); setOpen(true) }
    document.addEventListener('click', f); return () => document.removeEventListener('click', f) }, [])
  const body = c.text + ' ' + c.url
  const copy = async () => { try { await navigator.clipboard.writeText(c.url); setMsg('Link copied.') } catch (x) { const i = document.getElementById('shU'); i?.focus(); i?.select(); setMsg('Your browser blocked copying. The link is selected: copy it from the box.') } }
  const tried = () => setMsg('If nothing opened, copy the link and paste it into a message: ' + c.url), a = 'inline-flex min-h-10 items-center rounded-lg border border-line px-3 font-semibold'
  return <Dialog open={open} onOpenChange={setOpen} title={c === APP ? 'Share Checked Twice' : 'Share this page'} desc={c.note}>
    <div className="flex gap-2"><input id="shU" readOnly value={c.url} aria-label="Link to this page" className="min-h-11 min-w-0 flex-1 rounded-lg border border-line bg-card px-3 text-sm" /><Button onClick={copy} autoFocus className="shrink-0 whitespace-nowrap">Copy link</Button></div>
    <p role="status" className="mt-1 min-h-5 text-sm text-mute">{msg}</p>
    <div className="flex flex-wrap gap-2">{canNative(c) && <button type="button" className={a} onClick={async () => { if (await native(c) === 'fail') setMsg('Your browser blocked its share sheet here. Use Copy link, Text or Email.') }}>More…</button>}
      <a className={a} onClick={tried} href={'sms:' + (ios ? '&' : '?') + 'body=' + encodeURIComponent(body)}>Text</a><a className={a} onClick={tried} href={'mailto:?subject=' + encodeURIComponent(c.title) + '&body=' + encodeURIComponent(body)}>Email</a></div>
    <h3 className="mt-6 mb-2 border-t border-line pt-5 font-bold leading-snug">Put Checked Twice on your Home Screen</h3>
    {SITE ? <p className="text-sm">To put Checked Twice on your phone like an app, tap <button type="button" data-a2hs className="font-semibold text-pine underline">Add to Home Screen</button> for step-by-step help.</p>
      : <div className="text-sm"><How /><p className="text-mute">A share sheet opened from a page doesn't offer Add to Home Screen, so use your browser's own Share or menu button.</p></div>}
  </Dialog>
}
