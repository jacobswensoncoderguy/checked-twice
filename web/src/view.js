/* Detailed or Clean, and What shows (block2, Dec 9 to 11). Remembered per signed-in person on the site (ct-view:<id>), per browser
   elsewhere, with the same keys and format as before. Everyone starts on Clean (Dec 14); a choice made after that is kept. Hiding only: html.vh-<k> hides the matching .v<k>. */
import { useSyncExternalStore } from 'react'

/* [key, label, shown in Detailed, shown in Clean, offered in Clean] */
export const KS = [['price', 'Prices', 1, 1, 1], ['store', 'Store', 1, 0, 1], ['link', 'Links', 1, 0, 1], ['size', 'Sizes', 1, 0, 1], ['note', 'Notes', 1, 0, 1], ['photo', 'Photos', 1, 1, 1], ['total', 'Totals', 1, 1, 1], ['who', "Who it's for", 1, 0, 0], ['prog', 'Progress bars', 0, 1, 1], ['got', 'Bought presents', 1, 1, 1]]
export const VN = { detail: 'Detailed', clean: 'Clean' }
const key = () => 'ct-view:' + ((window.CT && typeof window.CT.me === 'function' && window.CT.me()) || '')
const dflt = () => { const o = { detail: {}, clean: {} }; for (const [k, , d, c] of KS) { o.detail[k] = !!d; o.clean[k] = !!c } return { v: 'clean', o, g: 6, op: {}, lay: 'rows' } }
function load(k) {
  let p = null; try { p = JSON.parse(localStorage.getItem(k) || 'null') } catch (e) { }
  const d = dflt(); if (!p || typeof p !== 'object') return d; const o = { detail: {}, clean: {} }, g = typeof p.g === 'number' ? p.g : 0
  /* g3: Clean's own layout; g4: Bought presents show by default, so a hide saved before g4 resets once */
  for (const w of ['detail', 'clean']) for (const [k] of KS) { const x = p.o?.[w]?.[k]; o[w][k] = typeof x === 'boolean' && (w === 'detail' || g >= 3) && (k !== 'got' || g >= 4) ? x : d.o[w][k] }
  /* open groups are not kept: Clean starts folded on every visit (Jake, Dec 11) */
  const op = {}
  /* g6 (Jake, Dec 14 "match Figma"): everyone moves to the redesign (Clean, Rows) once; a choice saved after that is kept */
  if (g < 6) return { ...d, o }
  return { v: p.v === 'detail' ? 'detail' : 'clean', o, g: 6, op, lay: p.lay === 'cards' ? 'cards' : 'rows' }
}
let K = key(), P = load(K); const subs = new Set()
const apply = () => { const H = document.documentElement; H.classList.toggle('vc', P.v === 'clean'); for (const [k] of KS) H.classList.toggle('vh-' + k, !P.o[P.v][k]) }
apply()
const snap = () => { const k = key(); if (k !== K) { K = k; P = load(k); apply() } return P }
export const useView = () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), snap)
export const getView = snap
export const setView = fn => { P = { ...P, ...fn(P) }; try { localStorage.setItem(K, JSON.stringify(P)) } catch (e) { } apply(); subs.forEach(f => f()) }
export const on = (P, k) => !!P.o[P.v][k]
export const setOn = (k, v) => setView(p => ({ o: { ...p.o, [p.v]: { ...p.o[p.v], [k]: v } } }))
export const isOp = (P, i) => !!P.op[i]
export const setOp = (i, v) => setView(p => { const op = { ...p.op }; if (v) op[i] = 1; else delete op[i]; return { op } })
