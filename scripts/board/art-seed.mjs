// node scripts/board/art-seed.mjs : prints the rows of vestaboard.art for every drawing that takes turns by itself (TURNS in web/src/board/sets.js).
import { TURNS } from '../../web/src/board/sets.js'
const q = s => `'${s.replace(/'/g, "''")}'`
console.log(TURNS.map((x, i) => `(${q(x.shelf)}, ${q(x.title)}, ${q(JSON.stringify(x.frames))}, ${i + 1})`).join(',\n'))
