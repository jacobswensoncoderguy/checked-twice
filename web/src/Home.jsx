/* The redesign's frame (Figma "Redesign (Dec 13)", approved by Jake): the cream header with the list and the red "to go" card,
   the ... menu that holds what used to sit across the top, and the Summary sheet with the totals, tax and save status.
   Every button here runs the same thing it ran before; only where it sits changed. */
import { useState, useEffect, useRef } from 'react'
import { BarChart3, X, More, Tree, Cake, ChevronDown, ChevronRight, Eye, List as Lists, Share, ClipboardList, Users, Santa, House, Flag, MessageSquarePlus, Undo2, CircleHelp, ShoppingBag, HeroGift, Mail } from './icons'
import { cn, Switch } from './components/ui'
import { Tip } from './List'
import { money, num } from './model'
import { mutate, toast as hint } from './store'
import { VSwitch, openWS, openEvery } from './Clean'
import { SantaBtn } from './Santa'
import { ReviewBox, startOver } from './Nav'
import { openMail, MailTag, MailBulb } from './Mail'

export function Sheet({ open, onClose, label, title, children, cls }) {
  const ref = useRef(null)
  useEffect(() => { if (!open) return; const el = document.activeElement, o = document.body.style.overflow; document.body.style.overflow = 'hidden'; ref.current?.focus()
    return () => { document.body.style.overflow = o; el?.focus?.() } }, [open])
  if (!open) return null
  return <div className="rdsheet" onClick={e => e.target === e.currentTarget && onClose()} onKeyDown={e => e.key === 'Escape' && onClose()}>
    <div role="dialog" aria-modal="true" aria-label={label} className={cls}><i className="rdgrab" aria-hidden="true" />
      <div className="rdsht">{title}<button ref={ref} type="button" className="rdx" aria-label="Close" onClick={onClose}><X /></button></div>{children}</div></div>
}

export function Hero({ t, mt, price, onSum }) {
  const left = t.will - t.got, pct = t.will ? Math.round(t.got / t.will * 100) : 0, B = mt ? 'button' : 'div'
  return <B type={mt ? 'button' : undefined} className="rdhero" onClick={mt ? onSum : undefined} aria-label={mt ? `${left} left to buy, ${t.got} of ${t.will} bought. Open the totals` : undefined}>
    <i className="rdsnow" aria-hidden="true" /><span className="rdhl"><b className={left ? 'rdlt' : undefined}>{left ? left + ' left to buy' : t.will ? 'All bought' : 'No presents yet'}</b><span>{t.got} of {t.will} bought</span>
      <span className="rdbar" role="progressbar" aria-label="Bought" aria-valuemin={0} aria-valuemax={t.will} aria-valuenow={t.got}><i style={{ width: pct + '%' }} /></span>
      {mt && price && <span className="rdsp">{money(t.spent)} spent<ChevronRight /></span>}</span>
    <span className={cn('rdgift', pct === 100 && 'full')} style={{ '--f': pct }} aria-hidden="true"><HeroGift /></span></B>
}

export function Head({ title, tag, CT, onMore, children }) {
  return <header className="rdhd"><div className="mx-auto w-[min(760px,calc(100%-24px))]">
    <div className="hd rdhr"><div className="min-w-0"><h1>{title}</h1><p className="csub">{CT?.mail ? <MailTag tag={tag} /> : tag}</p></div>{CT?.mail && <MailBulb />}<button type="button" className="rdfb" aria-label="Report a problem or suggest an idea" onClick={() => window.ctFb?.()}><MessageSquarePlus /></button><button type="button" className="rdmore" aria-label="More" aria-haspopup="dialog" onClick={onMore}><More /></button></div>
    <div className="rdtop">{CT?.listName?.() && <button type="button" data-ct="lists" className="rdchip" aria-label={'Lists. Open now: ' + CT.listName() + '. Switch list, rename it or start a new one.'}>{CT.list?.().bday ? <Cake /> : <Tree />}{CT.listName()}<ChevronDown /></button>}
      {/* Share the app with new people, on the home screen (Jake, Dec 14) */}<button type="button" data-share="app" className="rdchip rdshare"><Share />Share the app</button></div>
    {children}</div></header>
}

/* The site's own "I'm going out shopping" button (ct.js) stays on the page, out of sight; Shop presses it and shows its progress. */
/* The site's own shopping button (ct.js, data-ct="shop") sits in the old header; this pill button does the same thing through
   the site's click handler and shows its label. It appears once the site has shown shopping is on for this person. */
let shopSeen = false
export function SiteShop() {
  const rd = () => { const b = document.getElementById('shopGo'); if (b) shopSeen = true; return shopSeen ? document.getElementById('shopGoT')?.textContent || '' : null }
  const [lb, setLb] = useState(rd)
  useEffect(() => { const h = setInterval(() => setLb(rd()), 500); return () => clearInterval(h) }, [])
  const l = lb && lb !== "I'm going out shopping" ? lb : ''
  return lb === null ? null : <button type="button" data-shop data-ct="shop" aria-label={l || "I'm going out shopping"}><ShoppingBag /><span>{l || 'Shop'}</span></button>
}

const later = f => () => setTimeout(f, 0)
export function MoreSheet({ open, onClose, name, CT, S, ro, clean, how, secs, myP, openSec }) {
  const [rv, setRv] = useState(false), [hw, setHw] = useState(false)
  const R = ({ I, l, k, on, d, end }) => <button type="button" className="rdmi" {...(d || {})} onClick={() => { on?.(); later(onClose)() }}><span className="rdmic"><I /></span><span>{l}</span>{end}<ChevronRight /></button>
  return <><Sheet open={open} onClose={onClose} label="More" title={<h2>{name}</h2>} cls="rdmore-s">
    <VSwitch />
    <div className="rdgrp-m"><R I={Eye} l="What shows" on={openWS} />{CT?.listName?.() && <R I={Lists} l="Lists" d={{ 'data-ct': 'lists' }} />}{/* Share list shares the list: on the site that's inviting someone in (Household and sharing); the page link elsewhere */}<R I={Share} l="Share list" d={CT ? { 'data-ct': 'hh' } : { 'data-share': '' }} /></div>
    <div className="rdgrp-m">{clean && <R I={Lists} l="Every present" on={openEvery} />}<R I={ClipboardList} l="Review my list" on={() => setRv(true)} />
      {CT && <><R I={Users} l="Household and sharing" d={{ 'data-ct': 'hh' }} /><R I={Eye} l="Who sees what" d={{ 'data-ct': 'who' }} />{CT.mail && <R I={Mail} l="Email updates" on={openMail} />}</>}
      <SantaBtn S={S} ro={ro} row={go => <R I={window.CT?.list?.()?.kind === 'exchange' ? HeroGift : Santa} l={window.CT?.list?.()?.kind === 'exchange' ? 'Draw names' : 'Secret Santa'} on={go} />} /></div>
    <div className="rdgrp-m"><R I={House} l="Add to Home Screen" d={{ 'data-a2hs': '' }} /><R I={Flag} l="Take the tour" on={() => window.ctTour?.now()} />
      <button type="button" className="rdmi" aria-expanded={hw} onClick={() => setHw(!hw)}><span className="rdmic"><CircleHelp /></span><span>How this page works</span><ChevronDown /></button>
      {hw && <ul className="rdhow">{how.map(h => <li key={h}>{h}</li>)}</ul>}
      <R I={MessageSquarePlus} l="Feedback" on={() => window.ctFb?.()} />{CT?.admin?.() && <><R I={BarChart3} l="Usage" d={{ 'data-ct': 'act' }} /><R I={Lists} l="Vestaboard" on={() => { location.href = 'board.html' }} /></>}</div>
    {!ro && <button type="button" className="rdover" onClick={() => { onClose(); startOver(S) }}><span className="rdovt"><Undo2 />Clear my presents from this list</span><small>People and settings stay. You can put them back from Removed.</small></button>}
  </Sheet>
  <Sheet open={rv} onClose={() => setRv(false)} label="Review my list" title={<span />} cls="rdrv"><ReviewBox S={S} secs={secs} myP={myP} openSec={s => { setRv(false); openSec(s) }} /></Sheet></>
}

export function SumSheet({ open, onClose, t, S, TT, car, carWho, w, saveMsg, save, slow, onLocal }) {
  const rate = (S.tax || 0) / 100, all = t.spent + t.plan, sp = all ? t.spent / all * 100 : 0
  const setTax = v => { if (v == null || Number.isNaN(v) || v < 0 || v > 30) return hint('Tax rate must be a number from 0 to 30.'); mutate(s => { s.tax = Math.round(v * 100) / 100 }) }
  const Row = ({ dot, l, v, h }) => <div className="rdsr">{dot && <i className={dot} />}<span>{l}</span>{h && <Tip label={'About ' + l} className="rdtip">{h}</Tip>}<b>{v}</b></div>
  return <Sheet open={open} onClose={onClose} label="Totals" title={<div className="rdsum"><b>{money(t.plan)} left to buy</b><span>{t.got} of {t.will} presents bought</span></div>} cls="rdsum-s">
    <div className="rdsb2" aria-hidden="true"><i style={{ flexBasis: sp + '%' }} /><i /></div>
    <div className="rdcardw"><Row dot="d1" l="Spent" v={money(t.spent)} h={TT.spent} /><Row dot="d2" l="To buy" v={money(t.plan)} h={TT.plan} /><Row l="To buy with tax" v={money(t.plan * (1 + rate))} h={TT.tax} /><Row l="Total" v={money(all)} h="Spent plus to buy, before tax." /></div>
    <div className="rdcardw"><div className="rdsr"><span>Sales tax</span><span className="rdstep"><button type="button" aria-label="Lower the tax rate" onClick={() => setTax((S.tax || 0) - .5)}>−</button>
      <input key={S.tax} defaultValue={S.tax ?? ''} inputMode="decimal" placeholder="0" aria-label="Sales tax rate for the estimate (%)" onBlur={e => { const v = num(e.target.value); if (Number.isNaN(v) || (v != null && v > 30)) { e.target.value = S.tax ?? ''; return hint('Tax rate must be a number from 0 to 30.') } if (v !== (S.tax ?? null)) mutate(s => { s.tax = v }) }} />%
      <button type="button" aria-label="Raise the tax rate" onClick={() => setTax((S.tax || 0) + .5)}>+</button></span></div>
      {car && <div className="rdsr"><Switch checked={car.cc} onCheckedChange={v => mutate(s => { const x = s.items[car.id]; if (x) x.cc = v }, v ? 'Counting the car' : 'Car left out of the totals')} label={`Count ${carWho}'s car (${money(car.price || 0)})`} aria-label={"Count " + carWho + "'s car"} /></div>}</div>
    <div className="rdsave"><b>{w.h}</b>{saveMsg && <span className={save !== 'busy' ? 'bad' : ''}> {saveMsg}</span>}{w.m && <p>{w.m}</p>}{slow && <button type="button" onClick={onLocal}>Use this browser only</button>}</div>
  </Sheet>
}
