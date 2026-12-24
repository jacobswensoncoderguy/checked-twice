/* Delete for good (Jake, Dec 23: "Delete for good must be an option in all of these places"): one action and one question for
   every place that offers it: Still considering, Removed, Edit, Move and a present's own page. The present comes off the list for
   everyone it's for, with its photo and receipts, and it can't be undone, so it leaves Undo too. Anyone who can see a present
   can delete it, as before (the database decides, the same for every user). A linked order email stays answered, so it never
   adds the present back. */
import { ask } from './ask'
import { mutate, getS, shared, dropUndo } from './store'
import { purgeFiles, phOf } from './services'
import { vf, PM } from './model'
import { Trash2 } from './icons'

export function deleteForGood(ids, msg) { if (!shared()) purgeFiles(ids); mutate(s => { for (const id of ids) delete s.items[id] }, msg, false); dropUndo(ids) }
const and = n => n.length < 2 ? n.join('') : n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1]
/* asks once (Jake's pick, option 1): names the present and everyone whose list it comes off; resolves true once it's deleted */
export function askDelete(it, name = it.name) {
  const pm = PM(getS()), who = vf(it, pm).map(id => pm[id].name)
  const off = !who.length ? 'the list' : who.length === 1 ? who[0] + "'s list" : and(who.map(n => n + "'s")) + ' lists'
  return ask({ title: 'Delete for good?', icon: <Trash2 size={26} />, no: 'Keep it', yes: 'Delete for good', body: name + ' comes off ' + off + ". You can't bring it back." })
    .then(ok => { if (!ok || !getS().items[it.id]) return false; deleteForGood([it.id], 'Deleted for good: ' + name); return true })
}
/* red words with a bin, under a thin line, at the bottom of Edit, Move and a present's page (Jake's pick, option 1) */
export const DeleteBtn = ({ it, name, onDone, className = '' }) => <div className={'mt-2 flex justify-center border-t border-line pt-2 ' + className}>
  <button type="button" onClick={() => askDelete(it, name).then(ok => ok && onDone?.())} className="inline-flex min-h-11 items-center gap-2 px-3 font-semibold text-cran"><Trash2 size={18} />Delete for good</button></div>
