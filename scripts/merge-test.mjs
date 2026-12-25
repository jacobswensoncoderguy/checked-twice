// node scripts/merge-test.mjs : the rules for merging two presents (web/src/merge.js), on made-up presents.
import { combine, asks, choices, whyNot, alike, bought } from '../web/src/merge.js';
import { fixI, fixP, PM, allRows, tally } from '../web/src/model.js';
let n = 0, bad = 0; const eq = (what, a, b) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; console.log('FAIL', what, '\n  got ', JSON.stringify(a), '\n  want', JSON.stringify(b)); } };
const U = '11111111-1111-4111-8111-111111111111', it = (id, o) => fixI(id, { for: ['p1'], ...o }), g = (price, store, rc = false) => ({ _: { price, store, at: 1, rc } });
const total = xs => { const S = { people: [fixP({ id: 'p1', name: 'Sam' })], items: Object.fromEntries(xs.map(x => [x.id, x])) }; const t = tally(allRows(S, PM(S))); return [t.spent, t.plan]; };
const after = (a, b, p) => { const d = structuredClone(p.drop === a.id ? a : b); d.gone = 5; return total([p.item, d]); };

{ const a = it('a', { name: 'Hoodie', price: 40, store: 'Nike', note: 'blue' }), b = it('b', { name: 'Nike hoodie', price: 35, size: 'M', note: 'large logo', tags: ['santa'], ph: 7 });
  eq('asks what differs', asks(a, b, 'same', () => false), ['name', 'price']);
  const p = combine(a, b, { pick: { name: 'b' } });
  eq('keeps the open one', [p.keep, p.drop, p.photo], ['a', 'b', true]);
  eq('picked and filled in', [p.item.name, p.item.price, p.item.size, p.item.store, p.item.note, p.item.tags], ['Nike hoodie', 40, 'M', 'Nike', 'blue\nlarge logo', ['santa']]);
  eq('counted once', after(a, b, p), [0, 40]);
  eq('inputs untouched', [a.name, b.gone], ['Hoodie', 0]);
  const q = combine(a, b, { how: 'both' }); eq('together adds up', [q.item.price, after(a, b, q)], [75, [0, 75]]); }
{ const a = it('a', { name: 'Hat', price: 20 }), b = it('b', { name: 'Hat', price: 22, got: g(21, 'REI', true) }), p = combine(a, b);
  eq('the bought record is kept, with its receipt', [p.keep, p.item.got._.price, p.item.got._.rc, p.receipt, after(a, b, p)], ['b', 21, true, false, [21, 0]]);
  eq('one bought: no together', combine(a, b, { how: 'both' }), null); }
{ const a = it('a', { name: 'Hat', price: 20, got: g(20, 'REI') }), b = it('b', { name: 'Hat', got: g(25, 'Shop', true) });
  eq('both bought asks which paid', asks(a, b, 'same', () => false), ['paid']);
  eq('picked purchase stands', ['a', 'b'].map(k => { const p = combine(a, b, { pick: { paid: k } }); return [p.keep, after(a, b, p)[0]]; }), [['a', 20], ['b', 25]]);
  const p = combine(a, b, { how: 'both' }); eq('both bought, together', [p.keep, p.item.got._.price, p.item.got._.store, p.item.got._.rc], ['b', 45, 'REI + Shop', true]); }
{ const w = it('w', { name: 'Skates', price: 90, note: 'please', cb: U, mine: false }), b = it('b', { name: 'Roller skates', price: 80, url: 'https://x.co/a', note: 'hide in garage', got: g(75, 'Shop', true), star: true }), wish = x => x.id === 'w';
  for (const [x, y] of [[w, b], [b, w]]) { const p = combine(x, y, { pick: { name: 'b', price: 'b' }, name: 'Secret', wish }), { got, star, tags, d, ...open } = p.item, { got: _g, star: _s, tags: _t, d: _d, ...was } = w;
    eq('a wish is kept word for word', [p.keep, open], ['w', was]); eq('the purchase moves to it', [p.item.got._.price, p.receipt, p.photo], [75, true, false]); }
  eq('a wish: never two together', combine(w, b, { how: 'both', wish }), null); eq('two wishes', !!whyNot(w, w, () => true), true); }
{ const a = it('a', { name: 'Ring' });
  for (const [t, o] of [['only me', { pv: true }], ['hidden from', { hx: [U] }], ['picked people', { vs: 'some', st: [U] }], ['18 and over', { ad: true }]]) eq('refused: ' + t, !!whyNot(a, it('b', { name: 'Ring', ...o }), () => false), true);
  eq('same viewers', whyNot(a, it('b', { name: 'Ring' }), () => false), ''); }
{ const L = [it('a', { name: 'Ball' }), it('b', { name: 'Ball' }), it('c', { name: 'Ball', for: ['p2'] }), it('d', { name: 'Ball', for: [] }), it('e', { name: 'Ball', gone: 3 }), it('f', { name: 'Ball', lt: '2099-01' }), it('h', { name: 'Ball', for: ['p1', 'p2'], mode: 'each' })];
  const S = { people: ['p1', 'p2'].map(id => fixP({ id, name: id })), items: Object.fromEntries(L.map(x => [x.id, x])) }, pm = PM(S);
  eq('who can be merged', choices(S, pm, S.items.a, '', '2026-12').map(x => x.id), ['b', 'd']);
  eq('never your own list', choices(S, pm, S.items.a, 'p1', '2026-12'), []);
  eq('an unassigned one takes the person', combine(S.items.d, S.items.a).item.for, ['p1']); }
eq('alike', [alike(it('a', { name: 'Nike hoodie' }), it('b', { name: 'Hoodie, blue' })), alike(it('a', { name: 'Lego' }), it('b', { name: 'Socks' }))], [.5, 0]);
console.log(bad ? `FAIL ${n - bad}/${n}` : `PASS ${n}/${n}`); process.exit(bad ? 1 : 0);
