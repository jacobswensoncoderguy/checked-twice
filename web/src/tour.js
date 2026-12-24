/* The guided tour (same steps and look as the live page): a ring around the real control and a card that says what it does,
   with Back, Next and Skip. Steps whose control isn't on the page are left out. In the app with accounts, ct.js starts it once
   for a new account after the phone setup; in the other versions it starts from Take the tour in How this page works. Stores only ct-tour:seen. */
const KEY = 'ct-tour:seen', $ = s => document.querySelector(s)
const mark = () => { try { localStorage.setItem(KEY, '1') } catch (e) {} }
const seen = () => { try { return localStorage.getItem(KEY) === '1' } catch (e) { return true } }
const vis = el => { if (!el || el.closest('details:not([open])') && !el.closest('summary')) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' }
const pick = l => { for (const s of l) for (const el of document.querySelectorAll(s)) if (vis(el)) return el; return null }
const OTHERS = 'section[id^="sec-"]:not(.mine)'
const STEPS = [
  { t: 'Welcome to Checked Twice', p: 'Here is a quick look at where everything is. It takes a minute, and you can skip any time.' },
  { s: ['#qadd', '.rdnav .rdadd'], t: 'Add a present', p: 'Tap + Add to type a present, paste a list or a link, or add one from a photo.' },
  { s: ['[data-go="match"]', 'summary[data-tour="add"]'], t: 'Add photos', p: 'Snap or pick pictures of presents. Each one is matched to the present on your list, or added as a new one.' },
  { s: [OTHERS + ' [role="switch"][aria-checked="false"]', OTHERS + ' button[aria-expanded]', '[id^="ck-"]', '.rdlist .rdrow'], t: 'Mark it bought', p: "Tap a name to open that person's list, then slide Bought on a present and confirm. It moves to Bought (Completed purchases in Detailed) and its price moves to Spent.",
    /* the Clean look has no Bought switch (testers, Dec 24): its rows have a circle */
    pc: "Tap a name to open that person's list, then tap the circle by a present and pick Bought. It moves to Bought and its price moves to Spent." },
  { s: ['.vsw', '.rdmore'], t: 'Detailed or Clean', p: 'Detailed shows every detail. Clean shows a row for each person with their progress. Switch any time, here or in the ... menu.' },
  { s: ['header [data-ct="lists"]'], t: 'Your lists', p: 'Keep separate lists, like one for family and one for friends. Switch lists or start a new one here.' },
  { s: ['[data-ct="hh"]', '[data-share]', '.rdmore'], t: 'Share and invite', p: 'Invite someone to help with your list, or send the app to friends so they can start their own.' },
  { s: ['[aria-label="How this page works"]', '.rdmore'], t: 'Tips any time', p: 'Tap the i for a tip on every button. In Clean, How this page works is in the ... menu.', pc: 'Tips for each page are under How this page works, in the ... menu.' }
]
const CSS = `.ctt-ring{position:fixed;z-index:2147483000;border-radius:14px;box-shadow:0 0 0 9999px rgba(29,20,22,.62);outline:3px solid #E3A82B;outline-offset:2px;pointer-events:none;transition:all .25s ease}.ctt-ring.full{top:50%;left:50%;width:0;height:0;outline:0}
body:is(:has(#cth:not([hidden])),:has([role="dialog"]:not(.ctt-card):not([hidden] *)),:has(dialog[open])) :is(.ctt-card,.ctt-ring){visibility:hidden}.ctt-card{position:fixed;z-index:2147483001;left:16px;right:16px;max-width:420px;margin:0 auto;background:#FBF7F3;color:#1d1416;border-radius:20px;padding:18px;box-shadow:0 12px 32px rgba(0,0,0,.28);font:15px/1.45 Inter,system-ui,sans-serif;display:flex;flex-direction:column;gap:10px}
.ctt-card h2{margin:0;font:800 20px/1.2 Archivo,system-ui,sans-serif}.ctt-card p{margin:0}.ctt-top{display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:600;color:#A3181F}
.ctt-dots{display:flex;gap:6px}.ctt-dots i{width:8px;height:8px;border-radius:4px;background:#ead9d6}.ctt-dots i.on{background:#A3181F}.ctt-dots i.cur{width:22px}
.ctt-row{display:grid;grid-template-columns:1fr 1fr;gap:10px}.ctt-card button{min-height:46px;border-radius:14px;font:600 15px Inter,system-ui,sans-serif;cursor:pointer}
.ctt-b{border:1px solid #ead9d6;background:#fff;color:#1d1416}.ctt-b:disabled{opacity:.45;cursor:default}.ctt-n{border:0;background:#1E4A38;color:#fff}.ctt-x{min-height:44px!important;border:0;background:transparent;color:#6b5c5f;font-weight:500!important;padding:0 6px;text-decoration:underline}
@media (prefers-reduced-motion:reduce){.ctt-ring{transition:none}}`
let ring, card, list = [], i = 0, pz, off = false
/* A dialog opened while the tour shows (Add a person, Dec 12 review) hides the tour until it closes. Wait while the list loads, setup runs, or any panel, sheet or dialog shows (a closed sheet can stay in the page, so only one that shows counts). #ctg and #cth are ct.js's phone setup sheets. */
function blocked() { const g = $('#ctg'), h = $('#cth'), ov = $('#ov'); return !!(g && !g.hidden) || !!(h && !h.hidden) || !!(ov && !ov.hidden) || [...document.querySelectorAll('[role="dialog"]:not(.ctt-card),dialog[open]')].some(vis) || !!$('#main[data-busy]') || !vis($('#main')) }
function close() { mark(); clearInterval(pz); ring?.remove(); card?.remove(); ring = card = null; off = false; removeEventListener('resize', place); removeEventListener('scroll', place, true); document.removeEventListener('keydown', key, true) }
function key(e) { if (!card || off) return; const k = { Escape: () => close(), ArrowRight: () => go(i + 1), ArrowLeft: () => go(i - 1) }[e.key]; if (k) { e.preventDefault(); k() } }
const target = () => list[i]?.s ? pick(list[i].s) : null
function place() {
  if (!card) return; const el = target(), pad = 6
  if (!el) { ring.className = 'ctt-ring full'; Object.assign(card.style, { top: '50%', bottom: '', transform: 'translateY(-50%)' }); return }
  const r = el.getBoundingClientRect(); ring.className = 'ctt-ring'
  Object.assign(ring.style, { top: r.top - pad + 'px', left: r.left - pad + 'px', width: r.width + pad * 2 + 'px', height: Math.min(r.height, innerHeight * .6) + pad * 2 + 'px' })
  card.style.transform = ''
  if (r.top + r.height / 2 < innerHeight / 2) Object.assign(card.style, { top: Math.min(r.bottom + pad + 14, innerHeight - card.offsetHeight - 12) + 'px', bottom: '' })
  else Object.assign(card.style, { bottom: Math.min(innerHeight - r.top + pad + 14, innerHeight - card.offsetHeight - 12) + 'px', top: '' })
}
function go(n) {
  if (n < 0) return; if (n >= list.length) return close(); i = n; const st = list[i], el = target()
  el?.scrollIntoView({ block: 'center', behavior: matchMedia?.('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' })
  card.innerHTML = `<div class="ctt-top"><span>Step ${i + 1} of ${list.length}</span><button type="button" class="ctt-x" data-k="x">Skip tour</button></div><h2 id="cttH">${st.t}</h2><p>${st.pc && document.querySelector('.rdlist,.rdph') ? st.pc : st.p}</p><div class="ctt-dots" aria-hidden="true">${list.map((_, k) => `<i class="${k <= i ? 'on' : ''}${k === i ? ' cur' : ''}"></i>`).join('')}</div><div class="ctt-row"><button type="button" class="ctt-b" data-k="b"${i ? '' : ' disabled'}>Back</button><button type="button" class="ctt-n" data-k="n">${i === list.length - 1 ? 'Done' : 'Next'}</button></div>`
  card.querySelector('[data-k="n"]').focus()
  /* keep placing the ring for 1.5 s, so it lands on the control once the scroll and layout settle */
  const t0 = Date.now(), me = i, lp = () => { if (!card || i !== me) return; place(); if (Date.now() - t0 < 1500) requestAnimationFrame(lp) }; lp()
}
function start() {
  if (card) return
  if (!$('#cttCss')) { const st = document.createElement('style'); st.id = 'cttCss'; st.textContent = CSS; document.head.append(st) }
  list = STEPS.filter(st => !st.s || pick(st.s)); ring = document.createElement('div'); card = document.createElement('div')
  card.className = 'ctt-card'; card.setAttribute('role', 'dialog'); card.setAttribute('aria-modal', 'true'); card.setAttribute('aria-labelledby', 'cttH')
  card.onclick = e => { const k = e.target.closest('[data-k]'); if (!k || k.disabled) return; const v = k.dataset.k; v === 'x' ? close() : go(i + (v === 'n' ? 1 : -1)) }
  document.body.append(ring, card); addEventListener('resize', place); addEventListener('scroll', place, true); document.addEventListener('keydown', key, true); go(0)
  /* step aside while any sheet or dialog is open over the page (the ring lets taps through), and come back after,
     so it never covers a form, an error or Still stuck (review, Dec 11) */
  pz = setInterval(() => { const b = blocked(); if (b === off) return; off = b; for (const el of [ring, card]) el.style.display = b ? 'none' : ''; if (!b) { place(); card.querySelector('[data-k="n"]')?.focus() } }, 250)
}
/* wait until the list shows, nothing else is open, and the person has stopped tapping for 4 s, so it never jumps in mid-task (review, Dec 11) */
let act = 0; for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => { act = Date.now() }, true)
function when(cb, n = 0) { if (n > 600) return; if (blocked() || document.hidden || Date.now() - act < 4000) return setTimeout(() => when(cb, n + 1), 1000); cb() }
window.ctTour = { start: () => when(start), now: () => setTimeout(start, 250), blocked, reset: () => { try { localStorage.removeItem(KEY) } catch (e) {} } }
/* ?tour in the address shows it again (for a second look, and for testing) */
if (/[?&]tour\b/.test(location.search)) window.ctTour.reset()
/* Dec 11 (reviewer, Jake's list): the tour no longer opens by itself in the Gift List and the Boys' list, where it covered the Share sheet
   and the sign-in note; Take the tour in How this page works starts it. ?tour starts it in every version, for testing. */
if (/[?&]tour\b/.test(location.search)) setTimeout(() => when(start), 1500)
