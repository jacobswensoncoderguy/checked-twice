// Unit checks for the ai function's price search (Dec 12 rebuild): runs the function's own code with search and Claude faked.
import fs from 'node:fs'; import assert from 'node:assert/strict'
const src = fs.readFileSync(process.argv[2], 'utf8').replace(/^import .*$/gm, '')
fs.writeFileSync('/tmp/pr/aimod.mjs', 'const Anthropic={};const createClient=()=>({});globalThis.Deno={serve(){},env:{get(){return ""}}};\n' + src + '\nexport {placeOf,priceInText,splitSource,candidates,onePerStore,findOffers,tally};')
const M = await import('/tmp/pr/aimod.mjs?' + Date.now())
let pass = 0; const ok = (n, f) => { f(); pass++; console.log('ok', n) }
ok('typed city and state places the search', () => assert.deepEqual(M.placeOf('Boise, ID'), { loc: 'Boise, Idaho, United States', zip: '' }))
ok('a street address gives town and ZIP', () => assert.deepEqual(M.placeOf('3600 E Fairview Ave, Meridian, ID 83642'), { loc: 'Meridian, Idaho, United States', zip: '83642' }))
ok('a place name with the town in it', () => assert.deepEqual(M.placeOf('The Village at Meridian, Meridian, ID 83642, United States'), { loc: 'Meridian, Idaho, United States', zip: '83642' }))
ok('no town in the text: nothing', () => assert.equal(M.placeOf('Village at Meridian'), null))
ok('a price must be written in the result', () => { assert.ok(M.priceInText(19.99, '$19.99 free shipping')); assert.ok(!M.priceInText(18.99, '$19.99')); assert.ok(M.priceInText(1299, '$1,299.00')) })
ok('marketplace seller split from Google Shopping source', () => { assert.deepEqual(M.splitSource('eBay - bestdeals'), { store: 'eBay', seller: 'bestdeals' }); assert.deepEqual(M.splitSource('Carhartt'), { store: 'Carhartt', seller: '' }) })
// A beanie search the way Google answers: no color in the titles, one eBay seller, one Amazon page, one in-store listing.
const SHOP = [
  { title: 'Carhartt Knit Cuffed Beanie', source: 'Carhartt', link: 'https://www.carhartt.com/product/knit-cuffed-beanie', price: '$21.99', delivery: 'Free delivery' },
  { title: 'Carhartt Knit Cuffed Beanie', source: 'Scheels', link: 'https://www.scheels.com/p/carhartt-beanie', price: '$19.99', delivery: 'In store · Meridian' },
  { title: 'Carhartt Knit Cuffed Beanie A18', source: 'eBay - capdeals', link: 'https://www.ebay.com/itm/1', price: '$14.50' },
]
const WEB = [{ title: 'Carhartt Knit Cuffed Beanie Black', link: 'https://www.amazon.com/dp/B002G9UDYG', snippet: 'Price $17.99. In stock.' }, { title: 'Not a store', link: 'https://example.com/x', snippet: '$1.00' }]
globalThis.fetch = async (u, o) => { const b = JSON.parse(o.body); const path = u.split('/').pop(); return { ok: true, json: async () => ({ credits: 1, [path === 'search' ? 'organic' : path]: path === 'shopping' ? SHOP : /site:amazon/.test(b.q) ? WEB : [] }) } }
const pick = { label: 'Carhartt Knit Cuffed Beanie Black', model: 'A18', confidence: 'high', note: '', offers: [
  { n: 1, price: 21.99, match: 'likely', legit: 'authorized', in_stock: null, in_store: false, note: 'color not shown' },
  { n: 2, price: 19.99, match: 'likely', legit: 'authorized', in_stock: true, in_store: true, note: '' },
  { n: 3, price: 14.5, match: 'likely', legit: 'authorized', in_stock: null, in_store: false, note: '' },
  { n: 4, price: 17.99, match: 'exact', legit: 'unknown', in_stock: true, in_store: true, note: '' },
  { n: 5, price: 9.99, match: 'exact', legit: 'authorized', in_stock: null, in_store: false, note: 'made-up price' }] }
const ident = { label: 'Carhartt Knit Cuffed Beanie', model: 'A18', query: 'Carhartt Knit Cuffed Beanie A18 black', brand_domain: 'carhartt.com', confidence: 'high', note: '' }
let calls = 0; const client = { messages: { create: async () => ({ usage: {}, content: [{ type: 'text', text: JSON.stringify(calls++ ? pick : ident) }] }) } }
const r = await M.findOffers(client, 'k', { name: 'Knit cuffed beanie', brand: 'Carhartt', color: 'black' }, M.tally(), { loc: 'Meridian, Idaho, United States', zip: '83642', area: 'Village at Meridian' })
const by = s => r.offers.find(o => o.store === s)
ok('every kept offer has a link and a price from its own result', () => { assert.equal(r.offers.length, 4); for (const o of r.offers) assert.ok(/^https:\/\//.test(o.url) && o.price > 0) })
ok('a price not written in the result is dropped', () => assert.ok(!r.offers.some(o => o.price === 9.99)))
ok('eBay seller is flagged marketplace, with the seller name', () => { assert.equal(by('eBay').legit, 'marketplace'); assert.equal(by('eBay').seller, 'capdeals') })
ok("brand's own site is authorized", () => assert.equal(by('Carhartt').legit, 'authorized'))
ok('in store only when the listing says so, never Amazon', () => { assert.equal(by('Scheels').in_store, true); assert.equal(by('Amazon').in_store, false) })
ok('color not shown is kept as likely, not dropped', () => assert.equal(by('Carhartt').match, 'likely'))
ok('cheapest first, one per store', () => { const s = M.onePerStore([...r.offers, { ...by('Amazon'), price: 30 }], 8); assert.deepEqual(s.map(o => o.price), [14.5, 17.99, 19.99, 21.99]) })
console.log(pass + ' passed')
