/* One confirm dialog for the whole app (Jake, Dec 11: every Bought switch and trash asks first). ask() resolves true, false or 'alt'. */
import { useSyncExternalStore, useState, useEffect } from 'react'
import { Button, Dialog } from './components/ui'
let cur = null; const subs = new Set(); const emit = () => subs.forEach(f => f())
export const ask = o => new Promise(res => { cur = { ...o, res }; emit() })
const done = v => { const c = cur; cur = null; emit(); c?.res(v) }
export const closeAsk = () => done(false)
export function Ask() {
  const c = useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => cur)
  return <Dialog open={!!c} onOpenChange={o => !o && done(false)} title={c?.title} desc={c?.body}>
    {c?.node}{c?.yes && <div className="flex flex-wrap items-center gap-2">
      <Button variant={c.danger ? 'danger' : 'default'} onClick={() => done(true)} autoFocus>{c.yes}</Button>
      {c.alt && c.pair && <Button variant="ghost" onClick={() => done('alt')}>{c.alt}</Button>}
      <Button variant="ghost" onClick={() => done(false)}>Cancel</Button>
      {c.alt && !c.pair && <Button variant="link" onClick={() => done('alt')}>{c.alt}</Button>}
    </div>}
  </Dialog>
}
/* A photo or receipt, full size. src may still be loading (a Promise). */
export function Pic({ src, alt, miss }) { const [d, setD] = useState(typeof src === 'string' ? src : null)
  useEffect(() => { if (typeof src !== 'string') src.then(x => setD(x || '')) }, [src])
  return d === null ? <p className="text-mute">Loading…</p> : d ? <img alt={alt} src={d} className="max-w-full rounded-lg" /> : <p>{miss}</p> }
export const showPic = (title, src, alt, miss) => ask({ title, node: <Pic src={src} alt={alt} miss={miss} /> })
