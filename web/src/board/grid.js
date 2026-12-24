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
  const f = layoutFor(t, edge, 6), n = layoutFor(t, edge, 3)
  return { f: f.t, n: n.t, overF: f.over, overN: n.over }
}
