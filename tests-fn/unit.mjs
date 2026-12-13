// Unit checks for the ai function's price search (Dec 12 rebuild): runs the function's own code with search and Claude faked.
import fs from 'node:fs'; import assert from 'node:assert/strict'
const src = fs.readFileSync(process.argv[2], 'utf8').replace(/^import .*$/gm, '')
/* The function is TypeScript, so it is written out as .mts: Node 22.18+ strips the types itself (reviewer r34: as .mjs it failed). */
fs.mkdirSync('/tmp/pr', { recursive: true })
fs.writeFileSync('/tmp/pr/aimod.mts', ('const Anthropic={};const createClient=()=>({});globalThis.Deno={serve(){},env:{get(){return ""}}};\n' + src + '\nexport {placeOf,priceInText,splitSource,candidates,onePerStore,findOffers,tally,productPage,sameShop,pagePrices,checkOffers,otherModel,soldOut,FIND_RULES};'))
const M = await import('/tmp/pr/aimod.mts?' + Date.now())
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
const PAGES = {}
globalThis.fetch = async (u, o) => { if (!/serper\.dev/.test(u)) { const h = PAGES[u]; return h ? { ok: true, status: 200, url: u, text: async () => h } : h === null ? { ok: false, status: 404, url: u, text: async () => '' } : { ok: false, status: 403, url: u, text: async () => '' } }
  const b = JSON.parse(o.body); const path = u.split('/').pop(); return { ok: true, json: async () => ({ credits: 1, [path === 'search' ? 'organic' : path]: path === 'shopping' ? SHOP : /site:amazon/.test(b.q) || !/site:/.test(b.q) ? WEB : [] }) } }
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
// Dec 12 test run fixes: product pages only, live page price, Google links swapped, closed shops dropped, far-under prices flagged.
ok('only product pages count', () => {
  for (const u of ['https://www.google.com/search?ibp=oshop&q=x', 'https://www.ebay.com/b/New-Balance-480/15709/bn_1', 'https://www.ebay.com/shop/boots?_nkw=boots', 'https://www.amazon.com/s?k=boots', 'https://www.target.com/'])
    assert.equal(M.productPage(u), false, u)
  for (const u of ['https://www.ebay.com/itm/123', 'https://www.amazon.com/dp/B0X', 'https://www.academy.com/p/nike-pro-skull-cap', 'https://shop.example.com/products/light'])
    assert.equal(M.productPage(u), true, u) })
ok('store names match their own sites', () => { assert.ok(M.sameShop("DICK'S Sporting Goods", 'https://www.dickssportinggoods.com/p/x')); assert.ok(M.sameShop('Academy Sports + Outdoors', 'https://www.academy.com/p/x')); assert.ok(!M.sameShop('Scheels', 'https://www.amazon.com/dp/x')) })
ok('page price read from JSON-LD, sold-out sizes skipped', () => {
  assert.deepEqual(M.pagePrices('<script type="application/ld+json">{"@type":"Product","offers":[{"@type":"Offer","price":"45.00"},{"@type":"Offer","price":"12.00","availability":"https://schema.org/OutOfStock"}]}</script>'), [45])
  assert.deepEqual(M.pagePrices('<meta property="product:price:amount" content="49.99">'), [49.99]) })
const LD = p => '<title>Item</title><script type="application/ld+json">{"@type":"Product","offers":{"@type":"Offer","price":"' + p + '"}}</script>'
Object.assign(PAGES, { 'https://teamexpress.com/products/shield': LD(45), 'https://closed.example.com/products/boot': '<title>This store is unavailable</title>', 'https://gone.example.com/products/x': null,
  'https://www.svsports.com/products/towel': LD(14.99), 'https://cheap.example.com/products/boot': LD(60) })
SHOP.length = 0; SHOP.push({ title: 'Battle Streamer Towel', source: 'SVSports', link: 'https://www.google.com/search?ibp=oshop&q=towel', price: '$14.99' })
WEB.length = 0; WEB.push({ title: 'Battle Streamer Towel', link: 'https://www.svsports.com/products/towel', snippet: '' })
const base = { seller: '', match: 'exact', in_stock: null, in_store: false, note: '' }
const ck = await M.checkOffers([
  { ...base, store: 'Team Express', price: 59.95, url: 'https://teamexpress.com/products/shield', legit: 'authorized' },
  { ...base, store: 'Closed', price: 122, url: 'https://closed.example.com/products/boot', legit: 'unknown' },
  { ...base, store: 'Gone', price: 20, url: 'https://gone.example.com/products/x', legit: 'unknown' },
  { ...base, store: 'eBay', price: 108.99, url: 'https://www.ebay.com/shop/boots?_nkw=boots', legit: 'marketplace' },
  { ...base, store: 'SVSports', price: 14.99, url: 'https://www.google.com/search?ibp=oshop&q=towel', legit: 'unknown', title: 'Battle Streamer Towel' },
  { ...base, store: 'Foot Locker', price: 220, url: 'https://www.footlocker.com/product/boot/1.html', legit: 'authorized' },
  { ...base, store: 'Cheap', price: 60, url: 'https://cheap.example.com/products/boot', legit: 'unknown' }], 'k')
const at = s => ck.offers.find(o => o.store === s)
ok('price corrected from the store page', () => assert.equal(at('Team Express').price, 45))
ok('closed shop, missing page and search pages dropped', () => { assert.ok(!at('Closed') && !at('Gone') && !at('eBay')) })
ok('Google Shopping link swapped for the store page', () => assert.equal(at('SVSports').url, 'https://www.svsports.com/products/towel'))
ok('a blocked page keeps the search price', () => assert.equal(at('Foot Locker').price, 220))
ok('far under a known store is flagged, not hidden', () => { assert.equal(at('Cheap').warn, true); assert.ok(!at('Team Express').warn) })
// Run 2 (Dec 12): resale and theme pages, ended eBay listings, one page under two names, a sibling model
ok('resale sites and theme pages are not product pages', () => { assert.ok(!M.productPage('https://www.depop.com/products/x-nike-tights/')); assert.ok(!M.productPage('https://www.depop.com/theme/nike-pro-leggings/')); assert.ok(M.productPage('https://www.ebay.com/itm/397535070997')) })
ok('ended eBay listing and all-sold-out page are sold out', () => { assert.ok(M.soldOut('<p>This listing was ended by the seller</p>', 'https://www.ebay.com/itm/1')); assert.ok(M.soldOut('"availability":"https://schema.org/OutOfStock"', 'https://lebos.com/x'))
  assert.ok(!M.soldOut('"availability":"https://schema.org/InStock","availability":"https://schema.org/OutOfStock"', 'https://lebos.com/x')); assert.ok(!M.soldOut('This listing was ended', 'https://shop.example.com/x')) })
Object.assign(PAGES, { 'https://www.ebay.com/itm/9': '<title>Shoe</title><p>This listing has ended.</p>' })
const ck2 = await M.checkOffers([{ ...base, store: 'eBay', price: 75, url: 'https://www.ebay.com/itm/9', legit: 'marketplace' }])
ok('an ended listing is kept as Out of stock', () => assert.equal(ck2.offers[0].in_stock, false))
ok('one page under two store names counts once, sold out goes last', () => { const L = M.onePerStore([{ ...base, store: 'nike.com', price: 31.97, url: 'https://www.nike.com/t/x' }, { ...base, store: 'Nike', price: 31.97, url: 'https://www.nike.com/t/x?a=1' }, { ...base, store: 'eBay', price: 20, url: 'https://www.ebay.com/itm/2', in_stock: false }], 6)
  assert.equal(L.length, 2); assert.equal(L[1].store, 'eBay') })
ok('a sibling model is another item', () => { assert.ok(M.otherModel('K122', 'Carhartt hooded sweatshirt https://x.com/carhartt-k121')); assert.ok(!M.otherModel('K122', 'Carhartt K122 Black')); assert.ok(!M.otherModel('K122', 'Carhartt zip hoodie')); assert.ok(!M.otherModel('', 'K121')) })
ok('run 3: category and collection pages are not product pages', () => { assert.ok(!M.productPage('https://dungarees.com/carhartt/mens/sweatshirts')); assert.ok(!M.productPage('https://battlesports.com/collections/accessories-towel')); assert.ok(M.productPage('https://www.shopwss.com/products/bb480lec')); assert.ok(M.productPage('https://battlesports.com/battle-turf-tape/')) })
ok('run 3: a page the check could not open sorts after checked ones, sold out still last', () => {
  const o = (store, price, x = {}) => ({ store, price, url: 'https://' + store + '.com/p/1', seller: store, legit: 'unknown', match: 'exact', in_stock: null, in_store: false, note: '', ...x });
  const r = M.onePerStore([o('ebay', 8.99, { unchecked: true }), o('etsy', 13.6), o('als', 5, { in_stock: false })], 6).map((x) => x.store);
  assert.deepEqual(r, ['etsy', 'ebay', 'als']) })
ok('run 3: a model number only in the name still rules out a sibling', () => { assert.ok(M.otherModel('Carhartt K122 zip-front hooded sweatshirt black', 'Carhartt mid-weight hooded sweatshirt https://www.tractorsupply.com/tsc/product/carhartt-mens-mid-weight-hooded-sweatshirt-k121')); assert.ok(!M.otherModel('Carhartt K122 zip-front hooded sweatshirt black', 'Carhartt K122 Midweight')) })
ok('reviewer r38: a plain product page counts, known category patterns do not', () => { assert.ok(M.productPage('https://store.example.com/backpack')); assert.ok(M.productPage('https://store.example.com/mens/hoodie-k121'))
  assert.ok(!M.productPage('https://dungarees.com/carhartt/mens/sweatshirts')); assert.ok(!M.productPage('https://www.target.com/')) })
ok('reviewer r38: a shopping result with its own store link uses it', () => { const c = M.candidates([{ title: 'Tote', source: 'Shop A', link: 'https://www.google.com/search?ibp=oshop&q=tote', offersLink: 'https://shopa.example.com/products/tote', price: '$20' }], [], [])
  assert.equal(c[0].link, 'https://shopa.example.com/products/tote') })
let paid = 0; const F0 = globalThis.fetch; globalThis.fetch = async (u, o) => { if (/serper\.dev\/search/.test(u)) paid++; return F0(u, o) }
await M.checkOffers(Array.from({ length: 8 }, (_, i) => ({ ...base, store: 'Shop' + i, price: 20, url: 'https://www.google.com/search?ibp=oshop&q=t' + i, legit: 'unknown', title: 'Tote ' + i })), 'k', 'Canvas tote')
globalThis.fetch = F0
ok('reviewer r38: at most 6 paid searches to find store pages in one check', () => assert.ok(paid <= 6 && paid > 0, String(paid)))
ok('reviewer r38: no rule lets a brand and a kind of item count as the same item', () => { assert.ok(!/named only a brand|brand and (a )?kind[^.]*counts/i.test(M.FIND_RULES), 'brand-only rule is back'); assert.match(M.FIND_RULES, /Same item: the same brand and the same product line/) })
console.log(pass + ' passed')
