import { designOf, dress, undress } from './designs.js'

/* A board message is text with "|" between lines. Lowercase r o y g b v w k are color tiles. The engine centers it. */
export const TILES = { r: 'Red', o: 'Orange', y: 'Yellow', g: 'Green', b: 'Blue', v: 'Violet', w: 'White', k: 'Black' }
export const HEART = '♥' /* the board's one symbol flap */
export const isTile = c => c in TILES
export const colsFor = rows => (rows === 6 ? 22 : 15)

/* text -> rows of single characters, laid out the way the engine does it */
export function toGrid(text, rows) {
  const cols = colsFor(rows), g = Array.from({ length: rows }, () => Array(cols).fill(' '))
  const lines = text.split('|').slice(0, rows), top = Math.floor((rows - lines.length) / 2)
  lines.forEach((l, i) => { const s = l.slice(0, cols), left = Math.floor((cols - s.length) / 2); for (let j = 0; j < s.length; j++) g[top + i][left + j] = s[j] })
  return g
}
export const fromGrid = g => g.map(r => r.join('')).join('|')
export const plain = text => text.replace(/[a-z]/g, '').replace(/♥/g, ' heart ').replace(/\|/g, ' ').replace(/\s+/g, ' ').trim()

export function wrap(t, rows, cols) {
  const out = []
  const clean = t.toUpperCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/(?:[❤♥♡💛💚💙💜🧡🖤🤍]|<3)\uFE0F?/gu, HEART).replace(/[^♥A-Z0-9 !@#$()\-+&=;:'"%,./?\n]/g, '')
  for (const para of clean.split('\n')) {
    let l = ''
    for (let w of para.split(/ +/)) {
      while (w.length > cols) { if (l) { out.push(l); l = '' } out.push(w.slice(0, cols)); w = w.slice(cols) }
      if ((l + ' ' + w).trim().length > cols) { out.push(l); l = w } else l = (l + ' ' + w).trim()
    }
    out.push(l)
  }
  while (out.length && !out[out.length - 1]) out.pop()
  return { lines: out.slice(0, rows), over: out.length > rows }
}

/* Words plus an optional border. The border gives way when the words need its rows. */
export function layoutFor(t, edge, rows) {
  const cols = colsFor(rows), w = wrap(t, rows, cols), n = w.lines.length
  if (!edge || n === rows) return { t: w.lines.join('|'), over: w.over }
  const bar = edge.repeat(cols).slice(0, cols)
  if (n === rows - 1) return { t: [...w.lines, bar].join('|'), over: false }
  const gap = rows - 2 - n, up = Math.floor(gap / 2)
  return { t: [bar, ...Array(up).fill(''), ...w.lines, ...Array(gap - up).fill(''), bar].join('|'), over: false }
}
export function compose(t, edge = '') {
  const d = designOf(edge)
  if (d) { /* designs are drawn for the large board; the small one gets the plain words */
    const g = dress(d, lay(t), true) || dress(d, lay(t)), n = layoutFor(t, '', 3)
    return { f: g ? fromGrid(g) : layoutFor(t, '', 6).t, n: n.t, overF: !g, overN: n.over, design: d.title }
  }
  const f = layoutFor(t, edge, 6), n = layoutFor(t, edge, 3)
  return { f: f.t, n: n.t, overF: f.over, overN: n.over }
}

/* words in even lines for a design, or null when a word is wider than the space */
const lay = t => width => {
  if (t.toUpperCase().split(/\s+/).some(w => w.length > width)) return null
  let best = wrap(t, 99, width).lines
  for (let w = width - 1; w > 5; w--) {
    if (t.split(/\s+/).some(x => x.length > w)) break
    const l = wrap(t, 99, w).lines
    if (l.length > best.length) break
    best = l
  }
  return best
}

/* A border around something already laid out: the live board or a draft. Returns the bordered grid, or null when there is no room.
   Words are never cut. Blank lines go first, then the words are wrapped again, and five lines get one bar along the bottom. */
export function borderGrid(grid, edge) {
  const rows = grid.length, cols = grid[0].length, d = designOf(edge)
  grid = undress(grid) || grid
  const bare = grid.map((r, i) => ((i === 0 || i === rows - 1) && r.every(isTile) ? '' : r.join(''))) /* an old border comes off first */
  while (bare.length && !bare[0].trim()) bare.shift()
  while (bare.length && !bare[bare.length - 1].trim()) bare.pop()
  const full = bare.filter(l => l.trim()), art = full.some(l => /[a-z]/.test(l))
  const again = art ? full : bare.join('|').split(/\|\s*\|/).flatMap(p => wrap(p.replace(/\|/g, ' ').trim(), 99, cols).lines).filter(Boolean)
  if (d) {
    if (rows !== 6 || art || !full.length) return full.length ? null : d.art.map(r => r.map(c => (c === '.' ? ' ' : c)))
    /* the lines as they are when they fit the space, or else the same words in new lines; choices, columns, puzzles and
       lines that were broken on purpose (the next word would have fit) stay as they are */
    const own = [bare.map(l => l.trim()), full.map(l => l.trim())]
    const fixed = own[1].some(l => /  |--|^[A-F1-9][).:] /.test(l)) || own[0].join('|').split(/\|\|+/).some(p => { const a = p.split('|'), w = Math.max(...a.map(l => l.length)); return a.some((l, i) => i && a[i - 1].length + 1 + l.split(' ')[0].length <= w) })
    const anew = lay(bare.join('|').split(/\|\s*\|/).map(p => p.replace(/[|\s]+/g, ' ').trim()).join('\n'))
    const fit = (w, h) => own.find(x => x.length <= h && x.every(l => l.length <= w)) || (fixed ? null : anew(w))
    return dress(d, fit, true) || dress(d, fit)
  }
  const lines = [bare, full, again].find(x => x.length <= rows - 2) || [bare, full, again].find(x => x.length === rows - 1)
  if (!lines) return null
  const bar = [...edge.repeat(cols).slice(0, cols)]
  const body = lines.map(l => { if (l.length === cols) return [...l]; const left = Math.floor((cols - l.length) / 2); return [...(' '.repeat(left) + l).padEnd(cols)] })
  if (lines.length === rows - 1) return [...body, bar]
  const gap = rows - 2 - lines.length, up = Math.floor(gap / 2), blank = () => Array(cols).fill(' ')
  return [bar, ...Array.from({ length: up }, blank), ...body, ...Array.from({ length: gap - up }, blank), bar]
}
