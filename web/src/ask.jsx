/* One confirm dialog for the whole app (Jake, Dec 11: every Bought switch and trash asks first). ask() resolves true, false or 'alt'. */
import { useSyncExternalStore } from 'react'
import { Button, Dialog } from './components/ui'
let cur = null; const subs = new Set(); const emit = () => subs.forEach(f => f())
export const ask = o => new Promise(res => { cur = { ...o, res }; emit() })
const done = v => { const c = cur; cur = null; emit(); c?.res(v) }
export function Ask() {
  const c = useSyncExternalStore(f => (subs.add(f), () => subs.delete(f)), () => cur)
  return <Dialog open={!!c} onOpenChange={o => !o && done(false)} title={c?.title} desc={c?.body}>
    {c && <div className="flex flex-wrap items-center gap-2">
      <Button variant={c.danger ? 'danger' : 'default'} onClick={() => done(true)} autoFocus>{c.yes}</Button>
      <Button variant="ghost" onClick={() => done(false)}>Cancel</Button>
      {c.alt && <Button variant="link" onClick={() => done('alt')}>{c.alt}</Button>}
    </div>}
  </Dialog>
}
