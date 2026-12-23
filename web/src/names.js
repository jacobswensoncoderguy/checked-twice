/* Names from order emails (Jake, Dec 22): keep whichever name says more; never swap a good name for a vague one.
   Kept apart from Mail.jsx so the rule can be tested on its own (tests/unit/names.mjs). */
export const norm = t => String(t || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
const words = n => norm(n).split(' ').filter(w => w.length > 1)
/* Words that only say what kind of thing it is, or who it's for. A name made only of these says nothing about the product. */
const KIND = new Set(('shoe shoes sneaker sneakers boot boots top tops shirt shirts tshirt tshirts tee tees pants jeans shorts clothes clothing apparel ' +
  'hoodie hoodies sweater sweaters sweatshirt sweatshirts jacket jackets coat coats hat hats socks toy toys game games book books headphones headphone ' +
  'earbuds electronics electronic gadget gadgets gift gifts present presents item items product products stuff jewelry accessory accessories watch watches ' +
  'bag bags wallet wallets candle candles mug mugs blanket blankets perfume cologne makeup beauty home kitchen tool tools household office sports outdoors ' +
  'garden automotive pet pets baby kids kid boys girls mens men womens women unisex wireless fashion personal care health supplies grocery and for of the ' +
  'bedding bath decor furniture supplement supplements vitamins sporting goods crafts party'
  ).split(' '))
export const vagueName = n => { const w = words(n); return !/\d/.test(n || '') && (!w.length || w.every(x => KIND.has(x))) }
export const isVague = x => x.vague === true || (x.vague == null && !x.brand && !x.present && vagueName(x.name))
/* The email's name replaces the present's only when the present's name is just a kind of thing ("Shoes"),
   or the email's name has every word of it plus more. Never when the email's item is vague. */
export const betterName = (e, p, eVague) => { if (!e || eVague || vagueName(e) || norm(e) === norm(p)) return false; if (vagueName(p)) return true
  const we = new Set(words(e)), wp = words(p); return wp.length > 0 && wp.every(w => we.has(w)) && we.size > new Set(wp).size }
