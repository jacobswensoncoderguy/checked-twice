/* Year-round messages. Anything personal or for one occasion lives in the database, not here: this file is public. */
import { compose } from './grid.js'
const say = edge => ([title, text = title]) => { const c = compose(text, edge); return { title, f: c.f, n: c.n } }
const art = (title, f, n) => ({ title, f, n })
/* drawn for the large board only; the small one shows a greeting */
const card = (title, f) => art(title, f, 'rgrgrgrgrgrgrgr|MERRY CHRISTMAS|rgrgrgrgrgrgrgr')

export const SETS = [
  { name: 'Dinner table', items: [
    ['What made you laugh today?'], ['Best thing you ate this week?'], ['Teach us one thing'], ['If we could go anywhere tomorrow?'],
    ['Who helped you today?'], ['Best song of all time? Defend it'], ['What are you looking forward to?'], ['Tell us a story we have not heard'],
    ['One word for your day'], ['What would you do with a snow day?', 'What would you do with a day off?'], ['Which movie should we watch next?'], ['Praise the person on your left']
  ].map(say('y')) },
  { name: 'Around the house', items: [
    ['Dinner is ready'], ['Leaving in 10 minutes', 'Leaving in 10 minutes. Shoes on'], ['Trash goes out tonight'], ['Phones down, please'], ['Someone empty the dishwasher'],
    ['Lights out', 'Lights out. Good night'], ['Please feed the dog'], ['Welcome home'], ['Back soon'], ['Leftovers are fair game']
  ].map(say('b')) },
  { name: 'Cheers', items: [
    ['Happy birthday'], ['Congratulations'], ['Good luck today'], ['We are proud of you'], ['Game day'], ['You did it'], ['Good morning', 'Good morning, sunshine'], ['Welcome, friends'],
    ['Happy anniversary'], ['Movie night'], ['Last day of school'], ['Get well soon'], ['We love you', '♥ We love you ♥'], ['Happy Valentine\'s Day', 'Happy Valentine\'s Day ♥']
  ].map(say('wy')) },
  { name: 'Pictures', items: [
    art('Sunset', 'vvvvvvvvvvvvvvvvvvvvvv|rrrrrrrrrrrrrrrrrrrrrr|oooooooooyyyyooooooooo|ooooooooyyyyyyoooooooo|bbbbbbbbbbbbbbbbbbbbbb|bbbbbbbbbbbbbbbbbbbbbb', 'rrrrrrrrrrrrrrr|oooooyyyyyooooo|bbbbbbbbbbbbbbb'),
    art('Mountains', 'bbbbbbbbbbbbbbbbbyybbb|bbbbbwbbbbbbbbbbbyybbb|bbbbwwwbbbbbwbbbbbbbbb|bbbvvvvvbbbwwwbbbbbbbb|bbvvvvvvvbvvvvvbbbbbbb|gggggggggggggggggggggg', 'bbbwbbbbbbbbyyb|bbwwwbbbwbbbbbb|gvvvvvgvvvggggg'),
    art('Heart', '      rrr   rrr       |     rrrrr rrrrr      |     rrrrrrrrrrr      |       rrrrrrr        |         rrr          |          r           ', '    rrr rrr    |    rrrrrrr    |      rrr      '),
    art('Rainbow', 'rrrrrrrrrrrrrrrrrrrrrr|oooooooooooooooooooooo|yyyyyyyyyyyyyyyyyyyyyy|gggggggggggggggggggggg|bbbbbbbbbbbbbbbbbbbbbb|vvvvvvvvvvvvvvvvvvvvvv', 'rroooyyygggbbbv|rroooyyygggbbbv|rroooyyygggbbbv'),
    art('Flower garden', ' rrr  yyy  vvv  ooo   | ryr  yoy  vyv  oyo   | rrr  yyy  vvv  ooo   |  g    g    g    g    |  g    g    g    g    |gggggggggggggggggggggg', ' r   y   v   o |ryr yoy vyv oyo|ggggggggggggggg'),
    art('Checkerboard', Array.from({ length: 6 }, (_, i) => (i % 2 ? 'kw' : 'wk').repeat(11)).join('|'), Array.from({ length: 3 }, (_, i) => (i % 2 ? 'kw' : 'wk').repeat(8).slice(0, 15)).join('|')),
    art('Night sky', '   w          y     w |        w       yy    |  w             yy  w |      w     w     y   |bbbbbbbbbbbbbbbbbbbbbb|bbbbbbbbbbbbbbbbbbbbbb', ' w    w   yy  w|   w    w  yy  |bbbbbbbbbbbbbbb')
  ] },
  { name: 'Christmas pictures', items: [
    card('Santa hat', '          rrrr        |        rrrrrrrr      |       rrrrrrrrrrr    |      rrrrrrrrr  ww   |    wwwwwwwwwwwww     |    wwwwwwwwwwwww     '),
    card('Santa', '       rrrrrrrr       |      wwwwwwwwww      |      wookookoow      |      wwwwrrwwww      |       wwwwwwww       |        wwwwww        '),
    card('Reindeer', '     o o      o o     |      ooo    ooo      |       oooooooo       |       ookookoo       |        oorroo        |         orro         '),
    card('Two stockings', ' wwwwww     wwwwww    |  rrrr       gggg     |  rrrr       gggg     |  rrrrrr     gggggg   |  rrrrrrrr   gggggggg |   rrrrrr     gggggg  '),
    card('Three ornaments', '   yy     yy     yy   |  rrrr   gggg   rrrr  | rrrrrr gggggg rrrrrr | wwwwww wwwwww wwwwww | rrrrrr gggggg rrrrrr |  rrrr   gggg   rrrr  '),
    card('Gingerbread man', '        oooooo        |        okooko        |      oooooooooo      |        oorroo        |        oooooo        |       ooo  ooo       '),
    card('Christmas bell', '       rrr  rrr       |         rrrr         |         yyyy         |        yyyyyy        |       yyyyyyyy       |          oo          '),
    card('Cabin in the snow', '                 y    |     wwwwww      g    |   wwwwwwwwww   ggg   |    rryyrrrr   ggggg  |    rryyroor   ggggg  |wwwwwwwwwwwwwwwwwwwwww'),
    card('Big wreath', '        gggggg        |      ggrg  ggrg      |      gg      gg      |      rg      gr      |      ggrr  rrgg      |        ggrrgg        '),
    card('Joy', '   rrrr  gggg  rr  rr |    rr  gg  gg rr  rr |    rr  gg  gg  rrrr  |    rr  gg  gg   rr   | rr rr  gg  gg   rr   |  rrr    gggg    rr   ')
  ] }
]
export const BORDERS = [['None', ''], ['Blue', 'b'], ['Gold', 'y'], ['White and gold', 'wy'], ['Check', 'kw'], ['Red', 'r'], ['Green', 'g'], ['Violet', 'v'], ['Red and green', 'rg']]

/* A set whose name ends in "pictures" is a collection: it gets its own chip under Library > Pictures and in the rotation. */
export const isPictures = s => /pictures$/i.test(s.name)
export const pictureSets = lib => [
  ...SETS.filter(isPictures).map(s => ({ name: s.name.replace(/ ?pictures$/i, '') || 'Everyday', items: s.items })),
  { name: 'Christmas Day', items: lib.filter(m => m.kind === 'picture') }
].filter(s => s.items.length)
