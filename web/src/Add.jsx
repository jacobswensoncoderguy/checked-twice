/* Adding many presents at once: Paste a list, Add photos, and the Check before adding step. Same rules as the live page. */
import { useState, useSyncExternalStore, useEffect } from 'react'
import { Check, Camera, ClipboardList, FileText, Link2, Lightbulb } from './icons'
import { Button, Dialog, Field, Input, cn } from './components/ui'
import { getS, mutate, toast, shared } from './store'
import { say, Stuck } from './oops'
import { PM, live, vf, keysOf, fixI, num, nid, https, str, nameOf, rowsFor } from './model'
import { wizAdded } from './Setup'
import { readAI, aiErr, useAI, canPhoto, phOf, addPhoto, saveRc, readLink, takeLink, bareLink, linkPage, giftIdeas } from './services'

const MAXT = 12000
export const norm = t => String(t || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
let A = null; const subs = new Set(), set = v => { A = v; subs.forEach(f => f()) }
const useA = () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => A)
export const PHX = 'Products, screenshots, store pages or receipts. Each item is matched to a present or added as new'
export const openPaste = sec => set({ k: 'paste', sec: sec || '' })
export const openK = (k, sec) => set({ k, sec: sec || '' })
export const openAdd = sec => set({ k: 'menu', sec: sec || '' })
const close = () => { A?.ctl?.abort(); set(null) }

/* ---------- reading a pasted list without Claude ---------- */
export function parseText(txt, S) {
  const known = S.people.map(p => p.name), out = [], found = []; let cur = ''
  const clean = s => s.replace(/(?:'s|’s)?\s*(?:christmas\s+)?(?:wish\s*)?(?:list|gifts|ideas)?\s*:?\s*$/i, '').replace(/^for\s+/i, '').trim()
  const isName = s => { const c = clean(s); return c && known.find(k => k.toLowerCase() === c.toLowerCase()) }
  const generic = s => /^(?:christmas|xmas|holiday|gift|wish|presents?|ideas?|to buy|shopping|list)\b/i.test(s.trim())
  for (const raw of txt.replace(/\r/g, '').split('\n')) { const tr = raw.trim(); if (!tr) continue
    const l = tr.replace(/^(?:[-*•·–—>+]+|\d{1,2}[.)]|\[[ xX✓✔]?\]|[☐☑✓✔□■●○◦▪])\s*/, '').trim(); if (!l) continue; const bullet = l !== tr
    const k = isName(l); if (k && !bullet) { cur = k; continue }
    if (!bullet && /:\s*$/.test(l)) { const c = clean(l); if (c && !generic(c) && c.split(/\s+/).length <= 3) { cur = c; if (!known.includes(c) && !found.includes(c)) found.push(c) } else cur = ''; continue }
    const m = l.match(/^([A-Z][\w'’]*(?:\s[A-Z][\w'’]*)?)\s*[:\-–]\s+(.+)$/); let who = cur, body = l
    if (m && (isName(m[1]) || found.includes(clean(m[1]))) && !bullet) { who = isName(m[1]) || clean(m[1]); body = m[2] }
    else if (m && !bullet && !/^(size|price|store|link|note|color|colour)$/i.test(m[1]) && m[1].split(' ').length <= 2 && /,/.test(m[2])) { who = clean(m[1]); if (!known.includes(who) && !found.includes(who)) found.push(who); body = m[2] }
    if (!bullet && generic(body) && !/\$/.test(body)) continue
    const parts = body !== l && /,/.test(body) && body.split(',').every(p => p.trim().split(/\s+/).length <= 6) ? body.split(',') : [body]
    for (let p of parts) { p = p.trim(); let bought = false; const bm = p.match(/^\[(bought|won't buy|still considering)\]\s*/i); if (bm) { bought = /bought/i.test(bm[1]); p = p.slice(bm[0].length) }
      const bw = /(^|[\s(\-–,;])(?:already\s+)?(?:bought|purchased)(?=$|[\s),.;!])\)?/i; if (bw.test(p)) { bought = true; p = p.replace(bw, '$1') } p = p.replace(/^(?:\[(?:bought|won't buy|still considering)\]\s*)+/i, ''); if (!p) continue
      const url = (p.match(/https:\/\/\S+/) || [''])[0]; p = p.replace(/https?:\/\/\S+/g, '')
      const pm = p.match(/\$\s?(\d[\d,]*(?:\.\d{1,2})?)/), price = pm ? num(pm[1]) : null; p = p.replace(/\$\s?\d[\d,]*(?:\.\d{1,2})?/g, '')
      const sm = p.match(/\bsize\s*[:\-]?\s*([\w./]+)/i), size = sm ? sm[1] : ''; if (sm) p = p.replace(sm[0], '')
      const st = p.match(/\(([^()]{2,60})\)\s*$/), store = st && !/\d/.test(st[1]) ? st[1].trim() : ''; if (store) p = p.replace(st[0], '')
      const name = p.replace(/\s{2,}/g, ' ').replace(/^[\s,;:\-–(]+|[\s,;:\-–(]+$/g, '').replace(/\(\s*\)/g, '').trim()
      if (name) out.push({ person: who, name: name.slice(0, 140), brand: '', color: '', price: Number.isNaN(price) ? null : price, store, url: https(url) ? url : '', size, note: '', bought, unsure: false }) } }
  return { people: found.map(n => ({ name: n, sizes: { shirt: '', pants: '', shoe: '' } })), items: out }
}
const cleanAI = r => { const P = v => { const n = num(v); return typeof n === 'number' ? n : null }
  return { people: (Array.isArray(r.people) ? r.people : []).map(p => ({ name: str(p?.name, 40).trim(), sizes: { shirt: str(p?.shirt, 20), pants: str(p?.pants, 20), shoe: str(p?.shoe, 20) } })).filter(p => p.name),
    items: r.items.map(x => ({ person: str(x?.person, 40).trim(), name: str(x?.name, 140).trim(), brand: str(x?.brand, 60).trim(), color: str(x?.color, 40).trim(), price: P(x?.price), store: str(x?.store, 80).trim(), url: https(x?.url) ? str(x.url, 500) : '', size: str(x?.size, 40).trim(), note: str(x?.note, 300).trim(), bought: x?.bought === true, unsure: !!x?.unsure })).filter(x => x.name) } }

/* ---------- Check before adding: duplicates, who each is for, new people, sizes ---------- */
export function toReview(res, def, src, extra) {
  const S = getS(), pm = PM(S), known = S.people
  const keyOf = n => { if (!n) return ''; const c = n.replace(/(?:'s|’s)$/i, '').trim(), p = known.find(x => x.name.toLowerCase() === c.toLowerCase()); return p ? p.id : 'new:' + c }
  const news = [], forced = def && pm[def] ? def : '', fixed = def === '_shared' || def === '_none' ? def : ''
  const same = (a, b) => a && b && (a === b || (Math.min(a.length, b.length) >= 8 && (a.includes(b) || b.includes(a))))
  const wds = t => new Set(t.split(' ').filter(w => w.length >= 3 && !['and', 'the', 'for', 'with', 'set', 'size'].includes(w))), like = (a, b) => { if (!a || !b) return false; const A = wds(a), B = wds(b); let k = 0; for (const w of A) if (B.has(w)) k++; return k >= 3 && k >= 0.6 * Math.min(A.size, B.size) }
  const seen = new Set(), L = live(S)
  const rows = res.items.map(x => { const k = fixed ? '' : forced || keyOf(x.person); if (k.startsWith('new:') && !news.includes(k.slice(4))) news.push(k.slice(4))
    const n = norm(x.name), nb = norm([x.brand, x.name].join(' ')), sig = n + '|' + (k || ''), whoOk = it => { const f = vf(it, pm); return !k || k.startsWith('new:') || !f.length || f.includes(k) }
    let hit = L.find(it => whoOk(it) && (same(norm(it.name), n) || same(norm([it.brand, it.name].join(' ')), nb))), maybe = false
    if (!hit) { hit = L.find(it => whoOk(it) && like(norm([it.brand, it.name].join(' ')), nb)); maybe = !!hit }
    const hk = hit ? (ks => ks.includes(k) ? k : ks[0])(keysOf(hit, pm)) : ''
    const r = { ...x, for: fixed === '_shared' ? S.people.map(p => p.id) : k ? [k] : [], mode: fixed === '_shared' && S.people.length > 1 ? 'each' : 'shared', dupId: hit?.id || '', dupKey: hk, dupName: hit?.name || '', dupBought: !!(hit && hit.got[hk]), dupMaybe: maybe, dupNoFor: !!(hit && !vf(hit, pm).length), dupPh: !!(hit && phOf(hit)) }
    if (seen.has(sig)) { r.act = 'skip'; r.batch = true } else r.act = hit ? (maybe ? 'add' : r.dupBought ? (src === 'mail' ? 'update' : 'skip') : r.bought ? 'mark' : 'skip') : 'add'; seen.add(sig); return r })
  if (!rows.length) return src === 'photo' ? 'No presents found in that picture. Try a clearer or closer one.' : 'No presents found. Put one present on each line.'
  set({ k: 'review', src, rows, news, sizes: res.people.filter(p => p.sizes.shirt || p.sizes.pants || p.sizes.shoe).map(p => ({ ...p, who: keyOf(p.name), on: true })), ...extra })
}
const need = r => r.act !== 'skip' && !r.for.length && (r.act === 'add' || r.dupNoFor)

async function read(o, def, then) {
  const ctl = new AbortController(); set({ ...A, busy: true, err: '', ctl })
  const S = getS(), pm = PM(S), forced = def && !def.startsWith('_') ? pm[def]?.name : ''
  try { const r = await readAI({ ...o, forced, def, signal: ctl.signal }); if (!r || !Array.isArray(r.items)) throw { code: 'invalid_json' }
    const e = toReview(cleanAI(r), def, o.images ? 'photo' : 'claude', { last: o, def }); if (e) set({ ...A, busy: false, err: e }) }
  catch (x) { const c = x?.code, m = aiErr(c) || say(x, 'read it'); if (o.text && c !== 'cancelled') { const e = toReview(parseText(o.text, S), def, 'fallback', { why: m, def }); if (e) set({ ...A, busy: false, err: e }) } else set({ ...A, busy: false, err: m }) }
}

function RecipSel({ value, onChange, ai }) {
  const S = getS()
  return <label className="flex flex-col gap-1 text-sm font-semibold">Who is it for?
    <select value={value} onChange={e => onChange(e.target.value)} className="min-h-11 rounded-lg border border-line bg-bg px-3 text-base font-normal">
      <option value="">{ai ? 'Let Claude suggest from the names in it (you confirm each)' : 'Use names in the list (you confirm each)'}</option>
      {S.people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}{S.people.length > 1 && <option value="_shared">Gifts for everyone</option>}
    </select></label>
}
function Paste({ a }) {
  const ai = useAI(), [t, setT] = useState(''), [def, setDef] = useState(a.sec.startsWith('_') && a.sec !== '_shared' ? '' : a.sec), [useC, setUseC] = useState(true)
  const go = () => { const x = t.trim().slice(0, MAXT); if (!x) return set({ ...A, err: 'Paste or type your list in the box first.' }); if (ai.on && useC) read({ text: x }, def); else { const e = toReview(parseText(x, getS()), def, 'text', { def }); if (e) set({ ...A, err: e }) } }
  return <div className="flex flex-col gap-3">
    <p>One present per line. Prices like $25, https links and the word <b>bought</b> are picked up. To switch person, put a name on its own line, like <b>Sam:</b></p>
    <p className="text-sm text-mute">In Notes, open the list, select all, copy, then paste here. Or pick a saved text file.</p>
    <textarea value={t} onChange={e => setT(e.target.value)} rows={7} className="rounded-lg border border-line bg-bg p-3" placeholder={'Sam:\n- Nike tights size M $32\n- Boise State long sleeve\n\nRiley:\n- Baggy jeans 28x30'} />
    <label className="inline-flex min-h-11 w-fit cursor-pointer items-center gap-2 rounded-full border border-line px-4 font-semibold text-pine"><FileText size={18} />Pick a text file<input type="file" accept=".txt,text/plain,.md" className="sr-only" onChange={async e => { const f = e.target.files[0]; e.target.value = ''; if (f) setT((await f.text()).slice(0, MAXT)) }} /></label>
    <RecipSel value={def} onChange={setDef} ai={ai.on} />
    {ai.on && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={useC} onChange={e => setUseC(e.target.checked)} className="size-[18px]" />Have Claude read it (best for messy lists)</label>}
    <Busy a={a} /><div className="flex flex-wrap items-center gap-2"><Button disabled={a.busy} onClick={go}>Read list</Button></div>
  </div>
}
/* Add from a link (Jake, Dec 13). The site reads the store page itself; the Claude apps open the site's reader, whose Copy for your list comes back here. */
/* the site saves a new present to the list first; its photo can go on once the list has it (up to 6 seconds) */
/* a present just added on a shared list reaches it a moment later; its photo waits for it (Jake, Dec 16: the photo didn't carry over) */
const whenSaved = async id => { for (let n = 0; n < 30 && !canPhoto(id); n++) await new Promise(r => setTimeout(r, 200)) }
export const photoWhenSaved = (id, f, n = 30, quiet) => canPhoto(id) ? addPhoto(id, f, true, quiet) : n > 0 && setTimeout(() => photoWhenSaved(id, f, n - 1, quiet), 200)
function FromLink({ a }) {
  const ai = useAI(), [t, setT] = useState(''), [def, setDef] = useState(a.sec.startsWith('_') && a.sec !== '_shared' ? '' : a.sec)
  const u = (t.match(/https:\/\/\S+/) || [''])[0], back = takeLink(t)
  const review = row => { const e = toReview({ people: [], items: [row] }, def, 'link', { def }); if (e) set({ ...A, busy: false, err: e }) }
  const go = async () => { if (back) return review(back); if (!u) return set({ ...A, err: "Paste the store page's link. It starts with https://" })
    const ctl = new AbortController(); set({ ...A, busy: true, err: '', ctl })
    try { review(await readLink(u, ctl.signal)) } catch (x) { set({ ...A, busy: false, err: aiErr(x?.code) || say(x, 'read that page') }) } }
  return <div className="flex flex-col gap-3">
    <p>Paste a link to the present on any store's site. {ai.link ? 'The name, price, store and picture fill in for you to check.' : "This view can't open store pages, so Read the store page opens it on our site. Tap Copy for your list there, then paste it here."}</p>
    <textarea value={t} onChange={e => setT(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && (ai.link || back) && !a.busy) { e.preventDefault(); go() } }} rows={3} aria-label="Store link" className="rounded-lg border border-line bg-bg p-3" placeholder="https://" />
    {back && <p className="text-sm text-pine">Got {back.name}{back.price != null ? ' at $' + back.price.toFixed(2) : ''}. Tap Next to check it.</p>}
    <RecipSel value={def} onChange={setDef} />
    {a.busy ? <p className="text-mute" role="status">Reading the store page… <Button variant="link" onClick={() => a.ctl?.abort()}>Stop</Button></p> : a.err && <Stuck msg={a.err} />}
    <div className="flex flex-wrap items-center gap-2">{ai.link || back ? <Button disabled={a.busy} onClick={go}>{back ? 'Next' : 'Read the store page'}</Button>
      : <><a href={u ? linkPage(u) : undefined} aria-disabled={!u} target="_blank" rel="noopener" onClick={e => { if (!u) { e.preventDefault(); set({ ...A, err: "Paste the store page's link first. It starts with https://" }) } }} className={cn('inline-flex min-h-11 items-center rounded-lg bg-pine px-4 font-semibold text-white', !u && 'opacity-60')}>Read the store page</a>
        <Button variant="ghost" disabled={!u} onClick={() => review(bareLink(u))}>Add with just the link</Button></>}</div>
  </div>
}
/* Gift ideas from a description and a budget (Jake, Dec 13): six ideas with why each fits; Add puts one on the list for that person. */
function Ideas({ a }) {
  const S = getS(), [who, setWho] = useState(S.people.some(p => p.id === a.sec) ? a.sec : ''), [d, setD] = useState(''), [b, setB] = useState(''), [got, setGot] = useState(null), [done, setDone] = useState({}), [bo, setBo] = useState(null)
  const p = S.people.find(x => x.id === who)
  const go = async () => { if (!d.trim()) return set({ ...A, err: 'Tell me a little about them first: what they like, what they do, what they already have.' })
    const bn = num(b); if (Number.isNaN(bn)) return set({ ...A, err: 'Type the budget as a number, like 50.' })
    const ctl = new AbortController(); set({ ...A, busy: true, err: '', ctl })
    try { const r = await giftIdeas({ desc: d.trim().slice(0, 1000), budget: bn || null, age: p?.age || '', have: p ? live(S).filter(it => it.for.includes(p.id)).map(it => it.name).slice(0, 40) : [], signal: ctl.signal })
      setGot(r); setDone({}); set({ ...A, busy: false, err: r.length ? '' : 'No ideas came back. Add a few more details and try again.' }) }
    catch (x) { set({ ...A, busy: false, err: aiErr(x?.code) || say(x, 'get ideas') }) } }
  /* Not bought yet, or Already bought with the price paid and the store (Jake, Dec 16: every way of adding asks) */
  const add = (x, i, b) => { const sec = who, price = b ? num(b.pr) : null, store = b ? b.so.trim().slice(0, 80) : ''; if (Number.isNaN(price)) return set({ ...A, err: 'Type the price as a number, like 24.99.' })
    mutate(s => { const id = nid('i'), it = fixI(id, { name: x.name, brand: x.brand, note: x.why, price, store, for: s.people.some(q => q.id === sec) ? [sec] : [], mode: 'shared', t: Date.now() }); if (!it) return; if (b) it.got._ = { price, store, what: '', at: Date.now(), rc: false }; s.items[id] = it }, (b ? 'Added as bought: ' : 'Added ') + x.name); setDone(o => ({ ...o, [i]: b ? 2 : 1 })); setBo(null); set({ ...A, err: '' }) }
  return <div className="flex flex-col gap-3">
    <label className="flex flex-col gap-1 text-sm font-semibold">Who is it for?
      <select value={who} onChange={e => setWho(e.target.value)} className="min-h-11 rounded-lg border border-line bg-bg px-3 text-base font-normal"><option value="">Pick a person</option>{S.people.map(q => <option key={q.id} value={q.id}>{q.name}</option>)}</select></label>
    <Field label="About them"><textarea value={d} onChange={e => setD(e.target.value)} rows={4} maxLength={1000} className="rounded-lg border border-line bg-bg p-3 font-normal" placeholder="Loves fishing and camping, plays guitar, just started high school, already has AirPods." /></Field>
    <Field label="Budget per present ($, optional)" className="max-w-56"><Input value={b} onChange={e => setB(e.target.value)} inputMode="decimal" placeholder="50" /></Field>
    {a.busy ? <p className="text-mute" role="status">Claude is thinking of ideas… <Button variant="link" onClick={() => a.ctl?.abort()}>Stop</Button></p> : a.err && <Stuck msg={a.err} />}
    <div><Button disabled={a.busy || !who} onClick={go}>{got ? 'More ideas' : 'Get ideas'}</Button>{!who && <span className="ml-2 text-sm text-mute">Pick who it's for first.</span>}</div>
    {got?.length > 0 && <ul className="flex flex-col gap-2">{got.map((x, i) => <li key={i} className="flex flex-wrap items-start gap-2 rounded-xl border border-line bg-card p-3">
      <div className="min-w-0 flex-1"><b>{x.name}</b>{x.brand && <span className="text-mute"> · {x.brand}</span>}<p className="text-sm text-mute">{x.why}</p></div>
      {done[i] ? <Button size="sm" variant="ghost" disabled>{done[i] === 2 ? 'Added as bought' : 'Added'}</Button> : <div className="flex shrink-0 flex-col gap-1"><Button size="sm" onClick={() => add(x, i)}>Add</Button><Button size="sm" variant="ghost" aria-pressed={bo?.i === i} onClick={() => setBo(bo?.i === i ? null : { i, pr: '', so: '' })}>Already bought</Button></div>}
      {bo?.i === i && !done[i] && <div className="flex basis-full flex-wrap items-end gap-2"><label className="flex w-28 flex-col gap-1 text-sm font-semibold">Price paid ($)<Input inputMode="decimal" placeholder="0.00" value={bo.pr} onChange={e => setBo({ ...bo, pr: e.target.value })} /></label><label className="flex min-w-0 flex-1 flex-col gap-1 text-sm font-semibold">Store<Input maxLength={80} value={bo.so} onChange={e => setBo({ ...bo, so: e.target.value })} /></label><Button size="sm" onClick={() => add(x, i, bo)}>Add as bought</Button></div>}</li>)}</ul>}
    {got?.length > 0 && <p className="text-xs text-mute">Ideas from Claude, without prices. Tap Find best price on a present once it's added.</p>}
  </div>
}
const Busy = ({ a }) => <>{a.busy && <p className="text-mute" role="status">Claude is reading it. This can take up to a minute. <Button variant="link" onClick={() => a.ctl?.abort()}>Stop</Button></p>}{a.err !== 'Stopped.' ? <Stuck msg={a.err} /> : <p className="text-sm text-mute">{a.err}</p>}</>

function Review({ a }) {
  const S = getS(), [rows, setRows] = useState(a.rows), [news, setNews] = useState(a.news), [sz, setSz] = useState(a.sizes), [e, setE] = useState(''), [np, setNp] = useState(null)
  const upd = (i, p) => setRows(rs => rs.map((r, j) => j === i ? { ...r, ...p } : r))
  const opts = [...S.people.map(p => ({ v: p.id, l: p.name })), ...news.map(n => ({ v: 'new:' + n, l: 'New: ' + n }))]
  const ad = rows.filter(r => r.act === 'add').length, mk = rows.filter(r => r.act === 'mark').length, ud = rows.filter(r => r.act === 'update').length, nd = rows.filter(need).length
  const label = nd ? `Pick who ${nd === 1 ? 'it' : 'each one'} is for first (${nd} left)` : [ad ? `Add ${ad} present${ad === 1 ? '' : 's'}` : '', mk ? `${ad ? 'mark' : 'Mark'} ${mk} bought` : '', ud ? `${ad || mk ? 'update' : 'Update'} ${ud}` : ''].filter(Boolean).join(' and ') || 'Nothing to add'
  const unsure = rows.filter(r => r.unsure).length, dups = rows.filter(r => r.dupId || r.batch).length
  const addNew = i => { const nm = (np?.v || '').trim().replace(/(?:'s|’s)$/i, '').slice(0, 40); if (!nm) return
    const ex = S.people.find(p => p.name.toLowerCase() === nm.toLowerCase()), v = ex ? ex.id : 'new:' + (news.find(n => n.toLowerCase() === nm.toLowerCase()) || nm)
    if (!ex && !news.includes(v.slice(4))) setNews(n => [...n, v.slice(4)]); if (!rows[i].for.includes(v)) upd(i, { for: [...rows[i].for, v] }); setNp(null) }
  const save = async () => { const okFor = r => r.for.some(w => w && (!w.startsWith('new:') || w.slice(4).trim()))
    if (rows.some(r => need(r) || (r.act === 'add' && !okFor(r)))) return setE('Pick who each present is for first.')
    const go = rows.filter(r => r.act !== 'skip' && String(r.name).trim())
    for (const r of go) { const p = num(r.price); if (Number.isNaN(p)) return setE('Fix the price on "' + r.name + '".'); if (r.url && !https(r.url)) return setE('The link on "' + r.name + '" must start with https://'); r.p = p }
    if (!go.length) return setE('Nothing to add: everything is set to Skip.')
    const adds = go.filter(r => r.act === 'add'), marks = go.filter(r => r.act === 'mark'), ups = go.filter(r => r.act === 'update'), made = []
    mutate(s => { const map = {}, pid = w => { if (!w) return null; if (!w.startsWith('new:')) return s.people.some(p => p.id === w) ? w : null; if (map[w]) return map[w]
        const nm = w.slice(4, 44), ex = s.people.find(p => p.name.toLowerCase() === nm.toLowerCase()); if (ex) return map[w] = ex.id
        const id = nid('p'); s.people.push({ id, name: nm, age: '', note: '', grp: 'family', sizes: { shirt: '', pants: '', shoe: '', other: '' } }); return map[w] = id }
      let t = Date.now()
      for (const r of adds) { const id = nid('i'), f = [...new Set(r.for.map(pid).filter(Boolean))], ord = s.people.map(p => p.id).filter(x => f.includes(x))
        const it = fixI(id, { name: String(r.name).trim(), brand: String(r.brand || '').trim(), color: String(r.color || '').trim(), price: r.p, store: String(r.store || '').trim(), url: r.url, size: String(r.size || '').trim(), note: r.note, for: ord, mode: ord.length > 1 ? r.mode : 'shared', t: t++ })
        if (r.bought) for (const k of (ord.length > 1 && it.mode === 'each' ? ord : ['_'])) it.got[k] = { price: r.p, store: it.store, what: '', at: Date.now(), rc: false }
        s.items[id] = it; made.push([id, r]) }
      for (const r of marks) { const it = s.items[r.dupId]; if (!it) continue; const nm = String(r.name).trim(), dk = r.dupKey || '_'
        it.got[dk] = { price: r.p ?? it.price, store: String(r.store || '').trim().slice(0, 80) || it.store, what: nm && norm(nm) !== norm(it.name) ? nm.slice(0, 140) : '', at: Date.now(), rc: false }
        if (!it.for.some(x => s.people.some(p => p.id === x)) && r.for.length) { const f = [...new Set(r.for.map(pid).filter(Boolean))]; it.for = s.people.map(p => p.id).filter(x => f.includes(x)); it.mode = 'shared'; if (dk !== '_') { it.got._ = it.got[dk]; delete it.got[dk] } } }
      /* Update it with the email's details (Dec 22): a present already bought gets the order's price, store, size and color; its own name stays */
      for (const r of ups) { const it = s.items[r.dupId]; if (!it) continue; const dk = r.dupKey && it.got[r.dupKey] ? r.dupKey : Object.keys(it.got)[0]; if (!dk) continue
        it.got[dk] = { ...it.got[dk], price: r.p ?? it.got[dk].price, store: String(r.store || '').trim().slice(0, 80) || it.got[dk].store }
        if (!it.size && r.size) it.size = String(r.size).trim().slice(0, 40); if (!it.color && r.color) it.color = String(r.color).trim().slice(0, 40) }
      for (const z of sz.filter(z => z.on)) { const p = s.people.find(x => x.id === pid(z.who || 'new:' + z.name)); if (p) for (const k of ['shirt', 'pants', 'shoe']) if (z.sizes[k]) p.sizes[k] = z.sizes[k] } },
      (wizAdded(adds.length + marks.length), [adds.length ? `Added ${adds.length} present${adds.length === 1 ? '' : 's'}` : '', marks.length ? `marked ${marks.length} bought` : '', ups.length ? `updated ${ups.length}` : ''].filter(Boolean).join(', ').replace(/^./, c => c.toUpperCase())))
    for (const [id, r] of made) if (r.pf) photoWhenSaved(id, r.pf) // the store's picture from Add from a link
    for (const r of [...marks, ...ups]) if (r.pf && r.dupId && (!r.dupPh || r.swapPic)) photoWhenSaved(r.dupId, r.pf) // the order email's picture (Dec 22): never over a photo unless picked
    /* which present each order item became, so a later delivery email can say so */
    for (const [id, r] of [...made, ...[...marks, ...ups].map(r => [r.dupId, r])]) if (r.mref) window.CT?.mail?.link?.(r.mref.f, r.mref.i, id).catch(() => {})
    close() }
  const sel = 'min-h-9 rounded-lg border border-line bg-bg px-2 text-sm'
  return <div className="flex flex-col gap-3">
    {a.src === 'fallback' && <p className="text-sm"><b>Claude didn't read this list.</b> {a.why} The basic reader went through it line by line instead, so check each present before you add them.</p>}
    <p>{a.src === 'link' ? 'From the store page:' : a.src === 'mail' ? 'From your email:' : a.src === 'text' || a.src === 'fallback' ? 'Found' : 'Claude found'} {rows.length} present{rows.length === 1 ? '' : 's'}. Fix anything that's wrong, and pick who each present is for. A present can't be saved until it has someone.{unsure ? <> <b>{unsure} marked "check"</b> had words or numbers that were hard to read.</> : ''}{dups ? ` ${dups} match${dups === 1 ? 'es' : ''} something already on your list.` : ''}</p>
    {news.length > 0 && <p className="text-sm text-mute">New people that will be added if you keep them: {news.join(', ')}.</p>}
    {rows.map((r, i) => { const dup = r.dupId || r.batch, nf = need(r); return <div key={i} className={cn('flex flex-col gap-2 rounded-xl border border-line bg-card p-3', r.act === 'skip' && 'opacity-55')}>
      <div className="flex items-center gap-2">{!dup && <input type="checkbox" className="size-5" checked={r.act !== 'skip'} onChange={e => upd(i, { act: e.target.checked ? 'add' : 'skip' })} aria-label={'Include present ' + (i + 1)} />}
        <Input value={r.name} onChange={e => upd(i, { name: e.target.value })} aria-label="Present" className="font-semibold" />{r.unsure && <span className="rounded-full bg-gold/25 px-2 text-xs font-bold">check</span>}</div>
      {dup && <div className="flex flex-wrap items-center gap-2 text-sm"><span className="rounded-full bg-line/60 px-2 py-0.5">{r.batch ? 'Repeated in this batch' : (r.dupMaybe ? 'Might be the same as ' : '') + (r.dupBought ? (r.dupMaybe ? 'one already bought: ' : 'Already bought: ') : (r.dupMaybe ? 'one on your list: ' : 'On your list: ')) + r.dupName}</span>
        <select className={sel} value={r.act} onChange={e => upd(i, { act: e.target.value })} aria-label="What to do with this match">{r.dupId && !r.dupBought && <option value="mark">Mark it bought at this price</option>}{r.dupId && r.dupBought && a.src === 'mail' && <option value="update">Update it with the email's details</option>}<option value="skip">Skip</option><option value="add">Add anyway</option></select></div>}
      <div className="grid grid-cols-2 gap-2 text-sm">{[['brand', 'Brand or model'], ['color', 'Color'], ['size', 'Size'], ['price', 'Price ($)'], ['store', 'Store'], ['url', 'Link']].map(([f, l]) =>
        <label key={f} className={cn('flex flex-col gap-0.5', (f === 'store' || f === 'url') && 'col-span-2')}>{l}<Input value={r[f] ?? ''} inputMode={f === 'price' ? 'decimal' : undefined} placeholder={f === 'url' ? 'https://' : f === 'price' ? '0.00' : ''} onChange={e => upd(i, { [f]: e.target.value })} className="min-h-9" /></label>)}</div>
      <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg text-sm', nf && 'bg-bad/10 p-2')}><b>{nf ? 'Who is this for?' : 'For:'}</b>
        {opts.map(o => <label key={o.v} className="inline-flex items-center gap-1"><input type="checkbox" checked={r.for.includes(o.v)} onChange={e => upd(i, { for: e.target.checked ? [...r.for, o.v] : r.for.filter(x => x !== o.v) })} />{o.l}</label>)}
        {S.people.length > 1 && <Button variant="link" size="sm" onClick={() => upd(i, { for: S.people.map(p => p.id), mode: 'each' })}>Everyone (each gets one)</Button>}
        {np?.i === i ? <span className="inline-flex gap-1"><Input autoFocus value={np.v} onChange={e => setNp({ i, v: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addNew(i) } }} maxLength={40} placeholder="Name" aria-label="New person's name" className="min-h-9 w-32" /><Button size="sm" onClick={() => addNew(i)}>Add</Button></span>
          : <Button variant="link" size="sm" onClick={() => setNp({ i, v: '' })}>+ Add someone</Button>}
        {r.for.length > 1 && <span className="inline-flex gap-2">{[['shared', 'Shared'], ['each', 'Each gets one']].map(([v, l]) => <label key={v} className="inline-flex items-center gap-1"><input type="radio" checked={(r.mode === 'each') === (v === 'each')} onChange={() => upd(i, { mode: v })} />{l}</label>)}</span>}
        <label className="ml-auto inline-flex items-center gap-1"><input type="checkbox" checked={r.bought} onChange={e => upd(i, { bought: e.target.checked })} />Bought</label></div>
      {r.pu && r.act !== 'skip' && ((r.act === 'mark' || r.act === 'update') && r.dupPh ? <label className="flex items-center gap-2 text-sm"><img src={r.pu} alt="" className="size-14 rounded-lg object-cover" /><input type="checkbox" checked={!!r.swapPic} onChange={e => upd(i, { swapPic: e.target.checked })} />It already has a photo. Use this picture instead</label>
        : <div className="flex items-center gap-2 text-sm text-mute"><img src={r.pu} alt="" className="size-14 rounded-lg object-cover" />This picture is saved as its photo.</div>)}
      {r.note && <p className="text-sm text-mute">{r.note}</p>}</div> })}
    {sz.length > 0 && <div className="text-sm"><p className="text-mute">Sizes found:</p>{sz.map((p, i) => <label key={i} className="flex items-center gap-2"><input type="checkbox" checked={p.on} onChange={e => setSz(z => z.map((x, j) => j === i ? { ...x, on: e.target.checked } : x))} />Save for {p.name}: {[p.sizes.shirt && 'shirt ' + p.sizes.shirt, p.sizes.pants && 'pants ' + p.sizes.pants, p.sizes.shoe && 'shoe ' + p.sizes.shoe].filter(Boolean).join(', ')}</label>)}</div>}
    <div className="flex flex-wrap items-center gap-2"><Button disabled={!!nd} onClick={save}>{label}</Button>
      <Button variant="ghost" onClick={() => setRows(rs => rs.map(r => ({ ...r, bought: true, act: r.dupId && !r.dupBought && r.act === 'skip' && !r.batch ? 'mark' : r.act })))}>Mark all bought</Button>
      <Button variant="ghost" onClick={close}>Cancel</Button>
      {a.last && <Button variant="ghost" onClick={() => { set({ k: 'reread', busy: true, err: '' }); read({ ...a.last, strong: true }, a.def) }}>Something's wrong? Re-read it</Button>}
      <span role="alert" className="text-sm font-semibold text-bad">{e}</span></div>
  </div>
}

/* ---------- Add photos: Claude reads each photo, the app pairs each product with a present by name (no extra AI) ---------- */
const STOP = new Set('the and for with men mens women womens kids boys girls size pack new from set'.split(' '))
const COL = new Set('black white grey gray cream red blue green navy brown tan khaki pink purple orange yellow olive beige charcoal'.split(' '))
const SYN = [[/\bt[\s-]?shirts?\b|\btees\b/g, 'tee'], [/\bcamouflage\b/g, 'camo'], [/\b(?:quarter|1\/4)[\s-]?zip\b/g, 'quarterzip'], [/\bcolou?r[\s-]?block(?:ed)?\b/g, 'colorblock'], [/\bhooded sweatshirt\b/g, 'hoodie'], [/\bair ?pods\b|\bear ?buds\b/g, 'earbuds'], [/\bsweat ?pants\b/g, 'sweatpants']]
export const toks = s => { let t = String(s || '').toLowerCase(); for (const [a, b] of SYN) t = t.replace(a, b); return t.replace(/[^a-z0-9]+/g, ' ').split(' ').filter(w => w.length > 2 && !STOP.has(w)).map(w => w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w) }
export function match(a, pool) { const A = new Set(a), df = new Map(), T = pool.map(x => { const w = (/^(?:suggested|listed as):?\s*(.+)$/i.exec(x.note || '') || [])[1]; return [toks(x.name), w ? toks(w) : []] })
  for (const t of T) for (const w of new Set(t.flat())) df.set(w, (df.get(w) || 0) + 1)
  const one = t => { let m = 0, n = 0; for (const w of new Set(t)) { const v = COL.has(w) ? .3 : 1 / Math.sqrt(df.get(w) || 1); n += v; if (A.has(w)) m += v } return n ? [m * m / n, m / n] : [0, 0] }
  return pool.map((x, i) => { const p = one(T[i][0]), q = one(T[i][1]), [s, c] = p[0] >= q[0] ? p : q; return { k: x.k, s, c, n: [...new Set(T[i][0])].sort().join(' ') } }).filter(o => o.s > 0).sort((p, q) => q.s - p.s) }
const bx = b => { const v = Array.isArray(b) ? b : b && typeof b === 'object' ? [b.left, b.top, b.right, b.bottom] : []; const [l, t, r, d] = v.map(Number); return [l, t, r, d].every(n => isFinite(n) && n >= 0 && n <= 1) && r - l > .03 && d - t > .03 ? [l, t, r, d] : null }
function pic(c) { const r = c.width / c.height; if (r > 2.5 || r < .4) return false; try { const t = document.createElement('canvas'), g = t.getContext('2d'); t.width = t.height = 64; g.imageSmoothingEnabled = false; g.drawImage(c, 0, 0, 64, 64)
  const d = g.getImageData(0, 0, 64, 64).data, n = new Map(); let top = 0; for (let i = 0; i < d.length; i += 4) { const q = (d[i] >> 5) * 64 + (d[i + 1] >> 5) * 8 + (d[i + 2] >> 5), v = (n.get(q) || 0) + 1; n.set(q, v); if (v > top) top = v } return top / 4096 < .78 } catch (e) { return true } }
const img = f => new Promise((res, rej) => { const u = URL.createObjectURL(f), im = new Image(); im.onload = () => { URL.revokeObjectURL(u); res(im) }; im.onerror = () => { URL.revokeObjectURL(u); rej() }; im.src = u })
async function crop(f, b, z) { if (!b) return z; try { const im = await img(f), W = im.naturalWidth, H = im.naturalHeight, m = .02, x = Math.max(0, b[0] - m) * W, y = Math.max(0, b[1] - m) * H, w = Math.min(1, b[2] + m) * W - x, h = Math.min(1, b[3] + m) * H - y, s = Math.min(1, 1200 / Math.max(w, h, 1)), c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s)); c.getContext('2d').drawImage(im, x, y, w, h, 0, 0, c.width, c.height); if (!pic(c)) return z
  return await new Promise(r => c.toBlob(bl => r(bl ? new File([bl], 'item.jpg', { type: 'image/jpeg' }) : z), 'image/jpeg', .85)) } catch (e) { return z } }
async function thumb(f) { try { const im = await img(f), s = 240 / Math.max(im.naturalWidth, im.naturalHeight, 1), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * s)); c.height = Math.max(1, Math.round(im.naturalHeight * s)); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', .7) } catch (e) { return '' } }

/* Who can get a photo: not your own wishes (everyone sees them), not "Assign to a person" for a purchase, and only presents you may change. */
function pool() { const S = getS(), pm = PM(S), myP = shared() && window.CT?.uid ? S.people.find(p => p.member === window.CT.uid())?.id : ''
  const secs = [...S.people.map(p => p.id), '_shared', '_none'], out = []
  for (const sid of secs) for (const { it, key } of rowsFor(S, sid, pm)) { if (sid === myP || !canPhoto(it.id) || out.some(x => x.k === it.id + '|' + key)) continue
    out.push({ k: it.id + '|' + key, id: it.id, key, sid, sec: sid === '_shared' ? 'Gifts for everyone' : sid === '_none' ? 'Assign to a person' : pm[sid].name, name: nameOf({ it, key }), note: it.note, got: !!it.got[key], ph: !!phOf(it) }) }
  return out }
const peopleTo = () => { const S = getS(), myP = shared() && window.CT?.uid ? S.people.find(p => p.member === window.CT.uid())?.id : ''; return S.people.filter(p => p.id !== myP) }
const avail = (rows, r, P) => { const tk = new Set(rows.filter(y => y !== r && y.st !== 'skip').flatMap(y => y.ks)); return P.filter(x => !tk.has(x.k) && (r.bt ? x.sid !== '_none' && !(x.got && x.ph) : !x.ph)) }
let pin = null
export function pickPhotos(sec, cam) { if (!pin) { pin = document.createElement('input'); pin.type = 'file'; pin.accept = 'image/*'; pin.hidden = true; pin.setAttribute('aria-label', 'Pick photos to match'); document.body.append(pin) }
  pin.multiple = !cam; if (cam) pin.setAttribute('capture', 'environment'); else pin.removeAttribute('capture') // Take a photo opens the camera (restored Dec 12)
  pin.onchange = () => { const fs = [...pin.files].filter(f => /^image\//.test(f.type || 'image/')); pin.value = ''; if (fs.length) pairPhotos(fs, sec) }; pin.click() }
async function pairPhotos(fs, def, note = '') { const over = fs.length > 20; fs = fs.slice(0, 20); const P = pool(), tok = {}
  let rows = fs.map((f, i) => ({ f, src: f, pi: i, lb: 'Photo ' + (i + 1), t: '', st: 'read', ks: [], sids: [], sc: [], nm: '' }))
  const put = () => A?.tok === tok && set({ ...A, rows: [...rows] }); set({ k: 'photos', tok, rows, n: fs.length, done: 0, over, def: def && !def.startsWith('_') ? def : '', fs, d0: def, note })
  for (const r0 of rows.slice()) { let got = null
    try { got = await readAI({ images: [r0.f], hint: 'Match photos: one row per product shown, each with its box. No box for a line of text with no picture of the product, such as a receipt line or a written list.' + (note ? ' The person adds: ' + note : '') }) } catch (e) { got = null }
    if (A?.tok !== tok) return
    const its = (Array.isArray(got?.items) ? got.items : []).filter(g => g && typeof g === 'object').slice(0, 30), many = its.length > 1, parts = []
    for (const [j, g] of (its.length ? its : [{}]).entries()) { const b = bx(g.box), z = many || g.bought === true ? null : r0.f
      const cb = !!(its.length && b && (many || (b[2] - b[0]) * (b[3] - b[1]) < .6))
      parts.push({ ...r0, g, cb, lb: many ? r0.lb + ', item ' + (j + 1) : r0.lb, f: !its.length ? r0.f : cb ? await crop(r0.f, b, z) : many ? null : z || await crop(r0.f, [0, 0, 1, 1], null) }) }
    rows.splice(rows.indexOf(r0), 1, ...parts); set({ ...A, done: A.done + 1 }); put()
    for (const r of parts) { r.t = r.f ? await thumb(r.f) : ''; if (r.cb && r.f && r.f !== r.src) { r.cf = r.f; r.ct = r.t } /* cropped: keep both, so the crop can be undone (Jake, Dec 10) */ const g = r.g; delete r.g; r.nm = str(g.name, 120).trim(); r.pr = typeof num(g.price) === 'number' ? num(g.price) : null; r.so = str(g.store, 80).trim(); r.br = str(g.brand, 60).trim(); r.co = str(g.color, 40).trim(); r.bt = g.bought === true
      r.sc = match(toks([g.name, g.brand, g.color].join(' ')), avail(rows, r, P)); const b = r.sc[0], tw = b ? r.sc.filter(o => o.n === b.n && o.s === b.s) : [], c = r.sc.find(o => !tw.includes(o))
      if (b && b.c >= .6 && b.s >= 1 && (!c || b.s >= 1.5 * c.s) && (tw.length === 1 || !r.bt)) r.ks = tw.map(o => o.k); r.st = 'ok' }
    put() } }
function Photos({ a }) {
  const P = pool(), people = peopleTo(), [pick, setPick] = useState(null), [need, setNeed] = useState(false), rows = a.rows, n2 = r => r.ks.length + r.sids.length
  const rd = rows.filter(r => r.st === 'read').length, go = rows.filter(r => r.st === 'ok' && n2(r)).length, un = rows.filter(r => r.st === 'ok' && !n2(r)).length
  const xOf = k => P.find(x => x.k === k), pnm = s => people.find(p => p.id === s)?.name || '', upd = (i, p) => set({ ...A, rows: rows.map((r, j) => j === i ? Object.assign(r, p) : r) })
  const st = rd ? `Reading photo ${Math.min(a.done + 1, a.n)} of ${a.n}…` : a.busy || `${go} ready to save${un ? `, ${un} need${un === 1 ? 's' : ''} you` : ''}.` + (a.over ? ' I took the first 20 photos.' : '')
  const choose = i => { const o = rows[i], cs = avail(rows, o, P), sib = rows.find(y => y !== o && y.pi === o.pi && y.st === 'ok' && n2(y)), ss = sib && (sib.sids[0] || xOf(sib.ks[0])?.sid)
    const ds = o.sids.length || o.ks.length ? '' : (people.find(p => p.id === a.def) || people.find(p => p.id === ss) || (people.length === 1 ? people[0] : null))?.id || ''
    setPick({ i, ks: new Set(o.ks), sids: new Set(o.sids), nm: o.nm, bt: !!o.bt, pr: o.pr != null ? String(o.pr) : '', so: o.so || '', who: o.sc.some(s => cs.some(x => x.k === s.k)) || o.ks.length ? 'best' : (cs.find(x => x.sid === ds) || cs[0])?.sid || 'best' }) }
  /* a photo with no present and no person is never dropped: Save opens its picker instead and saves nothing (Dec 12, reviewer L15) */
  /* the picker's ticks, as Done keeps them; false when a new present still needs its name */
  const keep = p => { const nm = p.nm.trim(), pr = num(p.pr); if (p.sids.size && !nm || Number.isNaN(pr)) return false
    const o = rows[p.i], ch = pr !== o.pr || p.bt !== !!o.bt; upd(p.i, { ks: [...p.ks], sids: [...p.sids], nm: nm ? nm.slice(0, 120) : o.nm, bt: p.bt, pr, so: p.so.trim().slice(0, 80), pe: o.pe || ch && pr != null }); setPick(null); return true }
  /* Save with the picker still open keeps what was ticked, as if Done was tapped (reviewer, Dec 12: it was thrown away) */
  const save = async () => { if (pick && !keep(pick)) return setNeed(true)
    const u = rows.findIndex(r => r.st === 'ok' && !n2(r)); if (u >= 0) { setNeed(true); return choose(u) }
    const todo = rows.filter(r => r.st === 'ok' && n2(r)); let ok = 0, add = 0, bad = 0, bt = 0, n = 0; const ph = new Set(); setPick(null)
    for (const r of todo) { set({ ...A, busy: `Saving ${++n} of ${todo.length}…` }); const ks = r.ks.map(k => { const x = xOf(k); return { id: x.id, key: x.key, ph: x.ph, got: x.got } })
      /* several people ticked: one Gifts for everyone present, each with their own copy (coordinator, Dec 16), like the Add sheet's Everyone */
      if (r.sids.length) mutate(s => { const ids = r.sids.filter(sid => s.people.some(p => p.id === sid)); bad += r.sids.length - ids.length; if (!ids.length) return
        const id = nid('i'), each = ids.length > 1; s.items[id] = fixI(id, { name: r.nm, price: r.pr, store: r.so, brand: r.br, color: r.co, for: ids, mode: each ? 'each' : 'shared', t: Date.now() + add })
        for (const sid of ids) ks.push({ id, key: each ? sid : '_' }); add += ids.length }, null)
      const nb = ks.filter(k => !k.got), c = r.pr != null ? Math.round(r.pr * 100) : null, sh = i => c == null ? null : r.pe ? r.pr : (Math.floor(c / nb.length) + (i < c % nb.length ? 1 : 0)) / 100
      for (const k of ks) { if (r.f && !k.ph && !ph.has(k.id)) { ph.add(k.id); await whenSaved(k.id); if (!canPhoto(k.id)) bad++; else try { await addPhoto(k.id, r.f, true); ok++ } catch (e) { bad++ } }
        if (r.pe && !r.bt && !k.got) mutate(s => { const it = s.items[k.id]; if (it) it.price = r.pr }, null)
        if (r.bt && !k.got) { let rc = false; try { await saveRc(k.id, k.key, r.src); rc = true } catch (e) { }
          if (mutate(s => { const it = s.items[k.id]; if (it) it.got[k.key] = { price: sh(nb.indexOf(k)) ?? it.price, store: r.so || it.store, what: '', at: Date.now(), rc } }, null) !== false) bt++ } } }
    wizAdded(add + bt); close(); toast(([ok ? `Saved ${ok} photo${ok === 1 ? '' : 's'}` : '', add ? `added ${add} present${add === 1 ? '' : 's'}` : '', bt ? `marked ${bt} bought` : ''].filter(Boolean).join(', ').replace(/^./, c => c.toUpperCase()) || 'Nothing saved') + (bad ? `. ${bad} didn't save; add ${bad === 1 ? 'it' : 'them'} from the card.` : '.')) }
  const chip = (on, l, f) => <button type="button" aria-pressed={on} onClick={f} className={cn('inline-flex min-h-9 items-center gap-1 rounded-full border px-3 text-sm', on ? 'border-pine bg-pine/10 font-semibold' : 'border-line')}>{on && <Check size={14} />}{l}</button>
  return <div className="flex flex-col gap-3"><p role="status" className="text-sm text-mute">{st}</p>
    {!a.busy && a.fs && <form className="flex flex-wrap items-end gap-2" onSubmit={ev => { ev.preventDefault(); const t = ev.target.elements.hint.value.trim().slice(0, 200); if (t) pairPhotos(a.fs, a.d0, t) }}>
      <Field label="Anything Claude should know? (optional)" className="min-w-0 flex-1"><Input name="hint" maxLength={200} defaultValue={a.note} placeholder="e.g. this is a receipt; the left one is Sam's" autoComplete="off" /></Field><Button size="sm" variant="ghost" type="submit">Read again</Button></form>}
    <ul className="flex flex-col gap-2">{rows.map((r, i) => { const xs = r.ks.map(xOf).filter(Boolean), n = xs.length + r.sids.length, nb = xs.filter(x => !x.got).length + r.sids.length
      const [b, d] = r.st === 'read' ? ['Reading…', ''] : r.st === 'skip' ? ['Skipped', "This photo won't be saved."] : !n ? ['Which present is this?', r.nm ? 'Looks like: ' + r.nm + (r.pr != null ? ', $' + r.pr.toFixed(2) : '') + (r.bt ? ', bought' : '') + '.' : "I couldn't read this one."]
        : [xs.map(x => x.sec + ': ' + x.name).concat((r.sids.length ? ['New for ' + r.sids.map(pnm).join(' and ') + ': ' + r.nm] : [])).join(' and '), [r.f ? '' : 'No photo will be saved.', r.bt && nb ? 'Will be saved as bought' + (r.pr != null ? ' for $' + r.pr.toFixed(2) + (r.pe && nb > 1 ? ' each' : '') : '') + (r.so ? ' at ' + r.so : '') + (nb > 1 && !r.pe ? ', split between the ' + nb : '') + '.' : !r.bt && r.pe && r.pr != null ? 'Price $' + r.pr.toFixed(2) + (n > 1 ? ' for each person' : '') + '.' : '', r.bt && nb < n ? 'Already bought, so its purchase stays as it is.' : ''].filter(Boolean).join(' ')]
      const p = pick?.i === i ? pick : null, cs = p ? avail(rows, r, P) : [], by = new Map(r.sc.map(o => [o.k, o.s])), best = cs.filter(x => by.has(x.k) || p?.ks.has(x.k)).sort((m, q) => (by.get(q.k) || 0) - (by.get(m.k) || 0)).slice(0, 6)
      const secs = [...new Map(cs.map(x => [x.sid, x.sec]))], list = p ? (p.who === 'best' ? best : cs.filter(x => x.sid === p.who)) : []
      const tg = (s, v) => { const c = new Set(p[s]); c.has(v) ? c.delete(v) : c.add(v); setPick({ ...p, [s]: c }) }
      return <li key={i} className={cn('flex gap-3 rounded-xl border p-2', r.st === 'ok' && !n ? 'border-gold' : 'border-line', r.st === 'skip' && 'opacity-55')}>
        {r.t ? <img alt={r.lb} src={r.t} className="size-16 shrink-0 rounded-lg object-cover" /> : <span className="grid size-16 shrink-0 place-items-center rounded-lg bg-line/50 font-bold">{i + 1}</span>}
        <div className="flex min-w-0 flex-1 flex-col gap-1"><b>{b}</b>{d && !a.busy && <span className="text-sm text-mute">{d}</span>}
          {!a.busy && r.st !== 'read' && <div className="flex flex-wrap gap-2">{r.st === 'skip' ? <Button size="sm" variant="ghost" onClick={() => upd(i, { st: 'ok' })}>Undo</Button>
            : <><Button size="sm" variant="ghost" onClick={() => choose(i)}>{n ? 'Change' : 'Choose'}</Button><Button size="sm" variant="ghost" onClick={() => { upd(i, { st: 'skip' }); setPick(null) }}>Skip</Button>
              {r.cf && <Button size="sm" variant="ghost" onClick={async () => { if (r.f === r.cf) { r.wt = r.wt || await thumb(r.src); upd(i, { f: r.src, t: r.wt }) } else upd(i, { f: r.cf, t: r.ct }) }}>{r.f === r.cf ? 'Use whole photo' : 'Use cropped photo'}</Button>}</>}</div>}
          {p && <div className="mt-1 flex flex-col gap-2 rounded-lg bg-card p-2"><p className="text-sm text-mute">Tick each present this photo is for</p>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Show presents for">{best.length > 0 && chip(p.who === 'best', 'Closest', () => setPick({ ...p, who: 'best' }))}{secs.map(([id, nm]) => <span key={id}>{chip(p.who === id, nm, () => setPick({ ...p, who: id }))}</span>)}</div>
            <div className="flex flex-wrap gap-1">{list.length ? list.map(x => <span key={x.k}>{chip(p.ks.has(x.k), (p.who === 'best' ? x.sec + ': ' : '') + x.name, () => tg('ks', x.k))}</span>) : <p className="text-sm text-mute">No presents left here without a photo.</p>}</div>
            <p className="text-sm text-mute">Or add it as a new present for</p><div className="flex flex-wrap gap-1">{people.map(y => <span key={y.id}>{chip(p.sids.has(y.id), '+ ' + y.name, () => tg('sids', y.id))}</span>)}</div>
            {p.sids.size > 0 && <label className="flex flex-col gap-1 text-sm font-semibold">What is it?<Input maxLength={120} value={p.nm} onChange={e => setPick({ ...p, nm: e.target.value })} /></label>}
            <div className="flex flex-wrap gap-1" role="group" aria-label="Bought yet?">{chip(!p.bt, 'Not bought yet', () => setPick({ ...p, bt: false }))}{chip(p.bt, 'Already bought', () => setPick({ ...p, bt: true }))}</div>
            <div className="flex flex-wrap gap-2"><label className="flex w-36 flex-col gap-1 text-sm font-semibold">{p.bt ? 'Price paid ($)' : 'Price ($)'}<Input inputMode="decimal" placeholder="0.00" value={p.pr} onChange={e => setPick({ ...p, pr: e.target.value })} /></label>
              {p.bt && <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm font-semibold">Store<Input maxLength={80} value={p.so} onChange={e => setPick({ ...p, so: e.target.value })} /></label>}</div>
            {p.ks.size + p.sids.size > 1 && <p className="text-sm text-mute">The price is for each person.</p>}
            <div className="flex gap-2"><Button size="sm" onClick={() => keep(p) || setNeed(true)}>Done</Button><Button size="sm" variant="ghost" onClick={() => setPick(null)}>Cancel</Button></div></div>}
        </div></li> })}</ul>
    {need && pick?.sids.size > 0 && !pick.nm.trim() && <p role="alert" className="text-sm">Type what the new present is under What is it?, then tap Save.</p>}
    {need && pick && Number.isNaN(num(pick.pr)) && <p role="alert" className="text-sm">Type the price as a number, like 24.99.</p>}
    {need && un > 0 && !a.busy && <p role="alert" className="text-sm">Nothing is saved yet. Each photo marked "Which present is this?" needs a present or a person ({un} left). Tap Choose, or Skip it.</p>}
    {!a.busy && <Button disabled={!!rd || !(go + un)} onClick={save}>Save</Button>}</div>
}

export function AddDlg() {
  const a = useA(), ai = useAI(), T = { menu: 'Add presents', paste: 'Paste a list', link: 'Add from a link', ideas: 'Gift ideas', review: 'Check before adding', reread: 'Check before adding', photos: 'Add photos' }
  useEffect(() => { if (a?.k === 'menu' && !ai.photo) set({ k: 'paste', sec: a.sec }) }, [a?.k])
  const sub = ai.photo ? '' : ai.on ? "This view can't send pictures to Claude" : "Needs Claude, which isn't available here"
  return <Dialog open={!!a} onOpenChange={o => !o && !a?.busy && close()} title={a ? T[a.k] : ''} wide={a?.k === 'review' || a?.k === 'photos'}>
    {a?.k === 'menu' && <div className="grid gap-2">{[[Camera, 'Add photos', sub || PHX, () => { close(); pickPhotos(a.sec) }, !!sub], [ClipboardList, 'Paste a list', 'One present per line, from Notes or any text', () => set({ k: 'paste', sec: a.sec })], [Link2, 'Add from a link', 'Paste a store link; the name, price and picture fill in', () => set({ k: 'link', sec: a.sec })], [Lightbulb, 'Gift ideas', ai.on ? 'Describe them and set a budget; Claude suggests presents' : "Needs Claude, which isn't available here", () => set({ k: 'ideas', sec: a.sec }), !ai.on]].map(([I, b, s, f, dis]) =>
      <button key={b} type="button" aria-disabled={dis} onClick={() => dis ? toast(s) : f()} className={cn('flex items-start gap-3 rounded-xl border border-line bg-card p-3 text-left', dis && 'opacity-60')}><I size={22} className="mt-0.5 shrink-0 text-pine" /><span><b className="block">{b}</b><span className="text-sm text-mute">{s}</span></span></button>)}</div>}
    {a?.k === 'paste' && <Paste a={a} />}
    {a?.k === 'link' && <FromLink a={a} />}
    {a?.k === 'ideas' && <Ideas a={a} />}
    {a?.k === 'reread' && <><p className="text-mute">Reading it again with a stronger Claude.</p><Busy a={a} /></>}
    {a?.k === 'review' && <Review key={a.rows.length + a.src} a={a} />}
    {a?.k === 'photos' && <Photos a={a} />}
  </Dialog>
}
