/* Delete for good (Jake, Dec 23: "Delete for good must be an option in all of these places"): one action and one question for
   every place that offers it: Still considering, Removed, Edit, Move and a present's own page. The present comes off the list for
   everyone it's for, with its photo and receipts, and it can't be undone, so it leaves Undo too. Anyone who can see a present
   can delete it, as before (the database decides, the same for every user). A linked order email stays answered, so it never
   adds the present back. */
import { useState } from 'react'
import { Button, Dialog } from './components/ui'
import { closeAsk } from './ask'
import { mutate, getS, shared, dropUndo } from './store'
import { purgeFiles } from './services'
import { vf, PM } from './model'
import { Trash2 } from './icons'

export function deleteForGood(ids, msg) { if (!shared()) purgeFiles(ids); mutate(s => { for (const id of ids) delete s.items[id] }, msg, false); dropUndo(ids) }
const and = n => n.length < 2 ? n.join('') : n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1]
/* The question (Jake's pick, option 1) names the present and everyone whose list it comes off. It opens over the Edit or Move
   panel without closing it, so Keep it goes back to the panel as it was, with anything typed still there. */
const offOf = it => { const pm = PM(getS()), who = vf(it, pm).map(id => pm[id].name)
  return !who.length ? 'the list' : who.length === 1 ? who[0] + "'s list" : and(who.map(n => n + "'s")) + ' lists' }
/* red words with a bin, under a thin line, at the bottom of Edit, Move and a present's page */
export function DeleteBtn({ it, name = it.name, onDone, className = '' }) {
  const [open, setOpen] = useState(false)
  const go = () => { setOpen(false); if (!getS().items[it.id]) return; deleteForGood([it.id], 'Deleted for good: ' + name); closeAsk(); onDone?.() }
  return <div className={'mt-2 flex justify-center border-t border-line pt-2 ' + className}>
    <button type="button" onClick={() => setOpen(true)} className="inline-flex min-h-11 items-center gap-2 px-3 font-semibold text-cran"><Trash2 size={18} />Delete for good</button>
    <Dialog open={open} onOpenChange={setOpen} icon={<Trash2 size={26} />} title="Delete for good?" desc={open ? name + ' comes off ' + offOf(it) + ". You can't bring it back." : ''}>
      <div className="grid grid-cols-2 gap-3"><Button variant="ghost" className="min-h-12 whitespace-nowrap border border-line px-2" onClick={() => setOpen(false)} autoFocus>Keep it</Button>
        <Button variant="danger" className="min-h-12 whitespace-nowrap px-2" onClick={go}>Delete for good</Button></div></Dialog></div>
}
