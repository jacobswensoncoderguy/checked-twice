/* Email updates (Jake, Dec 22): connect Gmail once (only Gmail: "Just say it's only available for Gmail customers"). The app checks order and shipping
   emails by itself, and Check email now checks right away. Each order found waits here with a few questions per present:
   which list, who it's for, and which present on the list it is. Confirm hands the answers to Check before adding,
   where the presents are marked bought (or added as bought) with the price and store. Nothing changes before Confirm. */
import { useEffect, useState, useSyncExternalStore } from 'react'
import { Mail, Check, ChevronDown } from './icons'
import { Button, cn } from './components/ui'
import { Sheet } from './Home'
import { getS, toast } from './store'
import { live } from './model'
import { toReview } from './Add'

const STATUS = { ordered: 'Ordered', shipped: 'Shipped', delivered: 'Delivered' }
const ERR = { signin: 'Stopped working. Connect it again.', connect: "Couldn't reach it last time. It will try again.", failed: "Couldn't check it last time. It will try again." }
const NEXT = 'ct-mail-next' // presents confirmed for another of your lists, added when that list opens

let M = { open: false, accounts: [], finds: [], loaded: false }; const subs = new Set(), set = p => { M = { ...M, ...p }; subs.forEach(f => f()) }
const useM = () => useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => M)
const api = () => window.CT?.mail
export const mailOn = () => !!api()
export async function refresh() { if (!api()) return; try { const r = await api().list(); set({ accounts: r?.accounts || [], finds: r?.finds || [], loaded: true }) } catch (e) { set({ loaded: true }) } }
export const openMail = () => { set({ open: true }); refresh() }
const money = n => typeof n === 'number' ? '$' + n.toFixed(2) : ''
const when = t => t ? new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''
const chip = (on, l, f, k) => <button key={k ?? l} type="button" aria-pressed={on} onClick={f} className={cn('inline-flex min-h-9 items-center gap-1 rounded-full border px-3 text-sm', on ? 'border-pine bg-pine/10 font-semibold' : 'border-line')}>{on && <Check size={14} />}{l}</button>

/* the row Check before adding gets: bought, with the price paid and the store; a picked present goes by its own name so it matches */
const rowOf = (x, f, pres, who) => ({ person: who || '', name: pres || x.name, brand: pres ? '' : x.brand, color: x.color, size: x.size, price: x.price, store: f.store, url: '', note: 'From your email' + (f.order_no ? ', order ' + f.order_no : ''), bought: true, unsure: false })
function nextUp() { try { const all = JSON.parse(localStorage.getItem(NEXT) || '[]'), hid = api()?.hid(), mine = all.filter(g => g.hid === hid)
  if (!mine.length) return; localStorage.setItem(NEXT, JSON.stringify(all.filter(g => g.hid !== hid)))
  toReview({ people: [], items: mine.flatMap(g => g.items) }, '', 'mail', {}) } catch (e) { } }

function Order({ f, lists, cur, ppl, loadPeople }) {
  const S = getS(), L = live(S)
  const [ans, setAns] = useState(() => f.items.map(x => ({ list: x.list || (lists.length === 1 ? lists[0].id : ''), person: x.person, present: x.present, skip: false })))
  const [busy, setBusy] = useState(false), [open, setOpen] = useState(true)
  const up = (i, p) => setAns(a => a.map((v, j) => j === i ? { ...v, ...p } : v))
  useEffect(() => { ans.forEach(a => a.list && a.list !== cur && loadPeople(a.list)) }, [ans.map(a => a.list).join()])
  const peopleOf = id => id === cur ? S.people.map(p => ({ id: p.id, name: p.name })) : ppl[id] || []
  const open2 = (pid) => L.filter(it => (it.for.includes(pid) || !it.for.length) && !it.got[pid] && !it.got._) // not bought yet, for this person
  const left = ans.filter(a => !a.skip && (!a.list || !a.person)).length, go = ans.filter(a => !a.skip).length
  const confirm = async () => {
    if (left) return
    const here = [], other = {}
    f.items.forEach((x, i) => { const a = ans[i]; if (a.skip) return
      const who = peopleOf(a.list).find(p => p.id === a.person)?.name || '', pres = a.list === cur && a.present ? S.items[a.present]?.name : ''
      const r = rowOf(x, f, pres, who); if (a.list === cur) here.push(r); else (other[a.list] ||= []).push(r) })
    setBusy(true)
    try { await api().set(f.id, 'done') } catch (e) { setBusy(false); return toast("Couldn't save that. Check your connection and try again.") }
    const rest = Object.entries(other).map(([hid, items]) => ({ hid, items }))
    if (rest.length) try { localStorage.setItem(NEXT, JSON.stringify(JSON.parse(localStorage.getItem(NEXT) || '[]').concat(rest))) } catch (e) { }
    set({ finds: M.finds.filter(y => y.id !== f.id), open: !here.length && M.open, other: rest.length ? rest : M.other })
    if (here.length) toReview({ people: [], items: here }, '', 'mail', {})
  }
  const dismiss = async () => { setBusy(true); try { await api().set(f.id, 'dismissed'); set({ finds: M.finds.filter(y => y.id !== f.id) }) } catch (e) { setBusy(false); toast("Couldn't save that. Check your connection and try again.") } }
  const head = [f.store || 'An order', STATUS[f.status], f.eta && 'arrives ' + f.eta].filter(Boolean).join(' · ')
  return <section className="rounded-xl border border-line bg-card p-3" aria-label={'Order from ' + (f.store || 'a store')}>
    <button type="button" className="flex w-full items-center gap-2 text-left" aria-expanded={open} onClick={() => setOpen(!open)}><b className="min-w-0 flex-1">{head}</b><ChevronDown size={18} className={cn('shrink-0 transition', open && 'rotate-180')} /></button>
    {open && <div className="mt-2 flex flex-col gap-3">
      {f.items.map((x, i) => { const a = ans[i], pp = a.list ? peopleOf(a.list) : [], opts = a.list === cur && a.person ? open2(a.person).slice(0, 8) : []
        return <div key={i} className={cn('flex flex-col gap-2 border-t border-line pt-2', a.skip && 'opacity-55')}>
          <p className="flex items-baseline gap-2"><span className="min-w-0 flex-1 font-semibold">{[x.brand, x.name].filter(Boolean).join(' ')}</span><span className="shrink-0 text-sm">{money(x.price)}{x.qty > 1 ? ' × ' + x.qty : ''}</span></p>
          {a.skip ? <button type="button" className="w-fit text-sm font-semibold text-pine underline" onClick={() => up(i, { skip: false })}>It is a present</button> : <>
            {lists.length > 1 && <div role="group" aria-label="Which list?" className="flex flex-wrap items-center gap-1"><span className="mr-1 text-sm text-mute">Which list?</span>{lists.map(l => chip(a.list === l.id, l.name, () => up(i, { list: l.id, person: '', present: '' }), l.id))}</div>}
            {a.list && <div role="group" aria-label="Who is it for?" className="flex flex-wrap items-center gap-1"><span className="mr-1 text-sm text-mute">Who is it for?</span>{pp.length ? pp.map(p => chip(a.person === p.id, p.name, () => up(i, { person: p.id, present: '' }), p.id)) : <span className="text-sm text-mute">Loading names…</span>}</div>}
            {opts.length > 0 && <div role="group" aria-label="Which present is it?" className="flex flex-wrap items-center gap-1"><span className="mr-1 text-sm text-mute">Which present is it?</span>{opts.map(it => chip(a.present === it.id, it.name, () => up(i, { present: it.id }), it.id))}{chip(!a.present, 'A new one', () => up(i, { present: '' }), '_new')}</div>}
            <button type="button" className="w-fit text-sm text-mute underline" onClick={() => up(i, { skip: true })}>Not a present</button></>}
        </div> })}
      <div className="flex flex-wrap items-center gap-2"><Button disabled={busy || !!left || !go} onClick={confirm}>{left ? `Answer for ${left} more` : go ? 'Confirm' : 'Nothing to add'}</Button>
        <Button variant="ghost" disabled={busy} onClick={dismiss}>None of these are presents</Button></div>
    </div>}
  </section>
}

function Connect({ busy, setBusy }) {
  const [err, setErr] = useState('')
  const start = async () => { setErr(''); setBusy(true); const r = await api().call({ action: 'start', provider: 'gmail', back: location.href.split('#')[0] })
    if (r?.url) { location.href = r.url; return } setBusy(false); setErr(r?.error === 'unavailable' ? "Gmail can't be connected yet." : "Couldn't open Google's sign-in page. Check your connection and try again.") }
  return <div className="flex flex-col gap-2">
    <p className="text-sm font-semibold">Only available for Gmail.</p>
    <Button variant="ghost" disabled={busy} onClick={start} className="w-fit"><Mail size={18} />Connect Gmail</Button>
    <p className="text-sm text-mute">Google shows a warning that the app isn't verified yet. Tap Advanced, then Go to Checked Twice. It can only read email. It can't send, delete or change anything.</p>
    {err && <p role="alert" className="text-sm font-semibold text-bad">{err}</p>}
  </div>
}

export function MailSheet() {
  const m = useM(), [busy, setBusy] = useState(false), [add, setAdd] = useState(false), [ppl, setPpl] = useState({})
  const lists = api()?.lists() || [], cur = api()?.hid()
  const loadPeople = async id => { if (ppl[id]) return; try { const p = await api().people(id); setPpl(o => ({ ...o, [id]: p })) } catch (e) { } }
  /* back from a sign-in page: #mail=ok, or why it didn't work */
  useEffect(() => { const h = () => { const v = (location.hash.match(/[#&]mail=([a-z_]+)/) || [])[1]; if (!v) return
    history.replaceState(null, '', location.href.split('#')[0]); setBusy(false); openMail()
    toast({ ok: 'Connected. Tap Check email now any time.', cancelled: 'Nothing was connected.', too_many: 'You can connect up to 5 addresses.' }[v] || "That didn't connect. Try again.") }
    h(); addEventListener('hashchange', h); refresh().then(nextUp); return () => removeEventListener('hashchange', h) }, [])
  const check = async () => { setBusy(true); const r = await api().call({ action: 'check' }); await refresh(); setBusy(false)
    toast(r?.wait ? 'Checked a moment ago. Try again in a minute or two.' : r?.error ? "Couldn't check just now. Try again in a minute." : r.found ? `Found ${r.found} new order${r.found === 1 ? '' : 's'}. Answer a few questions below.` : r.errors?.length ? "One address couldn't be checked. See below." : 'No new orders.') }
  const close = () => set({ open: false })
  return <Sheet open={m.open} onClose={close} label="Email updates" title={<h2>Email updates</h2>} cls="rdmail">
    <div className="flex flex-col gap-3 pb-2">
      <p className="text-sm text-mute">Checked Twice reads only order and shipping emails, and asks you before anything on a list changes.</p>
      {m.accounts.length > 0 && <>
        <ul className="flex flex-col gap-2">{m.accounts.map(a => <li key={a.id} className="flex items-start gap-2 rounded-lg border border-line p-2">
          <Mail size={20} className="mt-0.5 shrink-0" /><span className="min-w-0 flex-1"><b className="block break-all">{a.address}</b>
            <span className="text-sm text-mute">Gmail{a.last_check ? ' · checked ' + when(a.last_check) : ' · not checked yet'}</span>
            {a.error && <span className="block text-sm font-semibold text-bad">{ERR[a.error] || ERR.failed}</span>}</span>
          <button type="button" className="shrink-0 text-sm text-mute underline" onClick={async () => { try { await api().remove(a.id); refresh() } catch (e) { toast("Couldn't remove it. Try again.") } }}>Remove</button></li>)}</ul>
        <Button disabled={busy} onClick={check}>{busy ? 'Checking…' : 'Check email now'}</Button></>}
      {m.loaded && !m.accounts.length && <p className="font-semibold">Connect Gmail to have orders show up here.</p>}
      {m.loaded && !m.accounts.length ? <Connect busy={busy} setBusy={setBusy} /> : m.accounts.length > 0 && <>
        <button type="button" className="flex items-center gap-2 text-left font-semibold" aria-expanded={add} onClick={() => setAdd(!add)}>Connect another Gmail<ChevronDown size={18} className={cn('transition', add && 'rotate-180')} /></button>
        {add && <Connect busy={busy} setBusy={setBusy} />}</>}
      {m.other?.length > 0 && <div className="rounded-lg bg-bg p-2 text-sm">{m.other.map(g => <p key={g.hid} className="flex flex-wrap items-center gap-2">{g.items.length} more for {lists.find(l => l.id === g.hid)?.name || 'another list'}.<Button size="sm" variant="ghost" onClick={() => api().go(g.hid)}>Open that list</Button></p>)}</div>}
      {m.finds.length > 0 && <><h3 className="font-bold">{m.finds.length === 1 ? '1 order to answer' : m.finds.length + ' orders to answer'}</h3>
        {m.finds.map(f => <Order key={f.id} f={f} lists={lists} cur={cur} ppl={ppl} loadPeople={loadPeople} />)}</>}
      {m.loaded && m.accounts.length > 0 && !m.finds.length && <p className="text-sm text-mute">No orders waiting. New ones show up here by themselves.</p>}
    </div>
  </Sheet>
}

/* On the list page: orders waiting, one tap to answer them */
export function MailNote() {
  const m = useM(); if (!m.finds.length || m.open) return null
  return <button type="button" onClick={openMail} className="mx-4 mt-2 flex items-center gap-2 rounded-xl border border-gold bg-card p-3 text-left text-sm"><Mail size={20} className="shrink-0" />
    <span className="min-w-0 flex-1"><b>{m.finds.length === 1 ? '1 order from your email' : m.finds.length + ' orders from your email'}</b> {m.finds.length === 1 ? 'needs' : 'need'} a few answers before going on a list.</span></button>
}
