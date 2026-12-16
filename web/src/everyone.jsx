import { myId, getS } from './store'
/* Gifts for everyone (Jake, Dec 16): the same present for several people. Pick who gets one; by default each gets their own,
   so it shows on each person's list at its price and counts once per person in the totals. */
export function EveryoneFields({ people }) {
  const me = myId(getS()) // you don't buy for yourself here
  return <fieldset className="evf col-span-full">
  <legend>Who gets one</legend>
  <div>{people.filter(p => p.id !== me).map(p => <label key={p.id}><input type="checkbox" name="ev" value={p.id} defaultChecked />{p.name}</label>)}</div>
  <label><input type="checkbox" name="each" defaultChecked />Each gets their own (the price counts for each person)</label>
</fieldset>
}
/* who it's for and how it counts, from the form; null when no one is picked */
export const everyoneOf = (f, people) => { const ids = people.map(p => p.id).filter(id => f.querySelector('input[name=ev][value="' + id + '"]')?.checked)
  return ids.length ? { for: ids, mode: f.elements.each?.checked && ids.length > 1 ? 'each' : 'shared' } : null }
