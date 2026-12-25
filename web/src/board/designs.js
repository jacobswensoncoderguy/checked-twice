/* Border designs, by occasion. A design is a 6 x 22 picture with open space for words.
   Lowercase letters are color tiles, "." is left alone. Every design has a two-character code, because that is all a
   scheduled message keeps: never renumber one, only add to the end of a set. */
const R = 6, C = 22

/* drawing tools: each takes the grid and paints on it */
const put = (r, c, art) => g => art.split('|').forEach((l, i) => [...l].forEach((ch, j) => { if (ch !== '.' && g[r + i]?.[c + j] !== undefined) g[r + i][c + j] = ch === '_' ? '.' : ch }))
const flip = art => art.split('|').map(l => [...l].reverse().join('')).join('|')
const wide = art => Math.max(...art.split('|').map(l => l.length))
const pair = (r, c, art) => g => { put(r, c, art)(g); const f = art.split('|').map(l => l.padEnd(wide(art), '.')).join('|'); put(r, C - c - wide(art), flip(f))(g) }
const row = (r, p) => put(r, 0, p.repeat(C).slice(0, C))
const top = p => row(0, p), low = p => row(5, p)
const ends = p => g => { row(0, p)(g); row(5, p)(g) }
const sides = p => g => { for (let r = 0; r < R; r++) g[r][0] = g[r][C - 1] = p[r % p.length] }
const ring = f => g => { for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) if (r === 0 || r === 5 || c === 0 || c === C - 1) g[r][c] = f(r, c) }
const all = f => g => { for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { const ch = f(r, c); if (ch) g[r][c] = ch } }
const corners = art => g => { pair(0, 0, art)(g); pair(R - art.split('|').length, 0, art.split('|').reverse().join('|'))(g) }

const SETS = [
  ['X', 'Christmas', [
    ['Two trees', pair(0, 1, '..y..|..g..|.ggg.|.ggg.|ggggg|..o..')],
    ['Trimmed tree', put(0, 1, '....y....|....g....|...grg...|..gggyg..|.grggggg.|gggygggrg')],
    ['Candy stripe', ring((r, c) => ((r + c) % 4 < 2 ? 'r' : 'w'))],
    ['Candy canes', pair(0, 1, '.rw.|w..r|r...|w...|r...|w...')],
    ['Wreath', ring((r, c) => ((r * 5 + c) % 7 === 3 ? 'r' : 'g')), corners('..g|g..'), put(0, 0, '_'), put(0, 21, '_'), put(5, 0, '_'), put(5, 21, '_'), put(4, 9, 'rr..rr|.rrrr.')],
    ['Wrapped gift', put(0, 1, '.ww.ww.|..www..|rrrwrrr|rrrwrrr|wwwwwww|rrrwrrr')],
    ['String of lights', top('g'), row(1, '.r..y.')],
    ['Stockings', pair(0, 1, 'www.|rrr.|rrr.|rrrr|.rrr')],
    ['Snowman', put(0, 1, '..rrr..|..www..|..wow..|.rrrrr.|.wwwww.|wwwwwww')],
    ['Snowfall', put(0, 0, '.+....w......+.....w..|w......................|....................+.|.+....................|....................w.|wwwwwwwwwwwwwwwwwwwwww')],
    ['Star in the east', put(0, 14, '...y...|..yyy..|yyyyyyy|..yyy..|...y...|...y...'), low('b')],
    ['Stable', put(0, 11, '.....y.....|....ooo....|..ooo.ooo..|oo.......oo|.o.b.y.b.o.|.o.b.y.b.o.')],
    ['Santa\'s belt', top('w'), row(3, 'r'), put(3, 8, 'yyyyyy'), row(4, 'k'), put(4, 8, 'yykkyy'), row(5, 'r'), put(5, 8, 'yyyyyy')],
    ['Rudolph', put(0, 1, 'o.o...o.o|.oo...oo.|...ooo...|..okoko..|..ooooo..|...rrr...')],
    ['Ornaments', pair(0, 0, '.w...w.|.w..rrr|.w..rrr|ggg....|ggg....')],
    ['Bells', pair(0, 1, '.r.r.|..r..|.yyy.|.yyy.|yyyyy|..o..')],
    ['Holly', corners('ggrgg|.ggr.')],
    ['Buffalo check', all((r, c) => (r < 1 || r > 4 || c < 2 || c > 19 ? ((r + (c >> 1)) % 2 ? 'r' : 'k') : ''))],
    ['Fireplace', top('w'), all((r, c) => (r > 0 && (c < 3 || c > 18) ? ((r + (c > 18 ? 21 - c : c)) % 3 ? 'r' : 'w') : '')), put(4, 7, '..o..o..|oyyooyyo')],
    ['Snowy village', put(2, 0, '....w............w....|w..www....w.....www..w|rr.ryr..wwwww..ryr.rr|yr.rrr..rryrr..rrr.ry')]
  ]]
]

/* nearest first: the day each occasion falls on in a given year, month from 0 */
const nth = (y, m, dow, n) => new Date(y, m, 1 + ((dow - new Date(y, m, 1).getDay() + 7) % 7) + 7 * (n - 1))
const easter = y => { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = b >> 2, h = (19 * a + b - d - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30, l = (32 + 2 * (b % 4) + 2 * (c >> 2) - h - (c % 4)) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), k = h + l - 7 * m + 114; return new Date(y, Math.floor(k / 31) - 1, (k % 31) + 1) }
const DAY = {
  'New Year\'s': y => new Date(y, 0, 1), 'Valentine\'s Day': y => new Date(y, 1, 14), 'St. Patrick\'s Day': y => new Date(y, 2, 17), Easter: easter,
  'Mother\'s Day': y => nth(y, 4, 0, 2), 'Father\'s Day': y => nth(y, 5, 0, 3), 'July 4': y => new Date(y, 6, 4), Halloween: y => new Date(y, 9, 31),
  Thanksgiving: y => nth(y, 10, 4, 4), Christmas: y => new Date(y, 11, 25)
}

const ALL = {}
export const GROUPS = SETS.map(([k, name, list]) => ({ name, items: list.map(([title, ...ops], i) => {
  const g = Array.from({ length: R }, () => Array(C).fill('.'))
  ops.forEach(f => f(g))
  return (ALL[k + i.toString(36).toUpperCase()] = { code: k + i.toString(36).toUpperCase(), title, n: i + 1, art: g })
}) }))
export const designOf = code => ALL[code]
export const groupOf = code => GROUPS.find(g => g.items.some(d => d.code === code))
/* a set with no date, such as Everyday, comes right after the next holiday */
export function byDate(now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()), y = today.getFullYear()
  const when = g => { const f = DAY[g.name]; return f ? (f(y) >= today ? f(y) : f(y + 1)) : null }
  const dated = GROUPS.filter(when).sort((a, b) => when(a) - when(b)), rest = GROUPS.filter(g => !when(g))
  return [...dated.slice(0, 1), ...rest, ...dated.slice(1)]
}

/* every open rectangle, biggest first; among equals the one nearest the middle */
const rooms = d => {
  if (d.rooms) return d.rooms
  const out = []
  for (let a = 0; a < R; a++) for (let l = 0; l < C; l++) {
    let r = C - 1
    for (let b = a; b < R; b++) {
      let c = l
      while (c <= r && d.art[b][c] === '.') c++
      r = c - 1
      if (r - l < 5) break
      out.push({ a, b, l, r })
    }
  }
  const off = m => Math.abs(m.l + m.r - C + 1) + Math.abs(m.a + m.b - R + 1), size = m => (m.b - m.a + 1) * (m.r - m.l + 1)
  return (d.rooms = out.sort((p, q) => size(q) - size(p) || off(p) - off(q)))
}

/* Puts words into a design. ask(width, height) returns the lines for a space, or null when a word is too long for it.
   Roomy keeps a blank tile on each side of the words. */
export function dress(d, ask, roomy) {
  const seen = {}, fit = (w, h) => (w * 10 + h in seen ? seen[w * 10 + h] : (seen[w * 10 + h] = ask(w, h)))
  for (const m of rooms(d)) {
    const h = m.b - m.a + 1, w = m.r - m.l + 1
    const x = roomy && w < C ? 1 : 0, lines = fit(w - 2 * x, h)
    if (lines && lines.length <= h) {
      const g = d.art.map(q => q.map(ch => (ch === '.' ? ' ' : ch))), up = m.a + Math.floor((h - lines.length) / 2)
      lines.forEach((s, i) => { const at = m.l + x + Math.floor((w - 2 * x - s.length) / 2); [...s].forEach((ch, j) => { g[up + i][at + j] = ch }) })
      return g
    }
  }
  return null
}
/* takes a design back off a board that is wearing one, leaving the words */
export function undress(grid) {
  if (grid.length !== R) return null
  const d = Object.values(ALL).find(x => x.art.every((q, r) => q.every((ch, c) => ch === '.' || ch === grid[r][c])))
  return d ? grid.map((q, r) => q.map((ch, c) => (d.art[r][c] === '.' ? ch : ' '))) : null
}
