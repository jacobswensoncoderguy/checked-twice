/* Border designs, by occasion. A design is a 6 x 22 picture with open space for words.
   Lowercase letters are color tiles, "." is left alone. Every design has a two-character code, because that is all a
   scheduled message keeps: never renumber one, only add to the end of a set. */
const R = 6, C = 22

/* drawing tools: each takes the grid and paints on it */
const put = (r, c, art) => g => art.split('|').forEach((l, i) => [...l].forEach((ch, j) => { if (ch !== '.' && g[r + i]?.[c + j] !== undefined) g[r + i][c + j] = ch === '_' ? '.' : ch }))
const flip = art => art.split('|').map(l => [...l].reverse().join('')).join('|')
const wide = art => Math.max(...art.split('|').map(l => l.length))
const pair = (r, c, art) => g => { put(r, c, art)(g); const f = art.split('|').map(l => l.padEnd(wide(art), '.')).join('|'); put(r, C - c - wide(art), flip(f))(g) }
const left = art => put(0, 1, art), right = art => put(0, C - 1 - wide(art), art)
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
  ]],
  ['N', 'New Year\'s', [
    ['Ball drop', right('...w...|...w...|..yyy..|.yywyy.|.ywyyy.|..yyy..')],
    ['Fireworks', put(0, 0, '...y...|.y.y.y.|..www..|.y.y.y.|...y...'), put(1, 15, '...b...|.b.b.b.|..www..|.b.b.b.|...b...')],
    ['A toast', pair(0, 1, 'w..w|wyyw|wyyw|.ww.|.ww.|wwww')],
    ['Countdown', put(0, 1, '10.9.8.7.6.5.4.3.2.1'), low('y')],
    ['Confetti', put(0, 0, 'y..w.y...o.y..w..y.o.w|.o...w.y....w.o...y...|'), put(4, 0, '..y.o...w.y...o..w..y.|w..y..o.y..w.y..o.y..w')],
    ['Midnight', left('.wwwww.|w..y..w|w..y..w|w..y..w|w.....w|.wwwww.')],
    ['Party hats', pair(0, 1, '..y..|..v..|.vvv.|.vyv.|vvvvv|vyvyv')],
    ['Bow tie', put(0, 5, 'www......www|wwwwwkkwwwww|www......www')],
    ['Art deco', corners('yyyyyyy|yyy|y')],
    ['Streamers', all((r, c) => { const x = Math.min(c, 21 - c); return x < 6 && r < [6, 4, 5, 2, 3, 1][x] ? (x % 2 ? 'v' : 'y') : '' })],
    ['City at midnight', put(2, 0, '..b...............b...|..b..bbb.....bb...bb.b|bbb..byb.bbb.bbb.byb.b|byb.bbbb.byb.byb.bbbbb')],
    ['Party horn', left('......y|...yyyy|vvyyyyy|vvyyyyy|...yyyy|......y')],
    ['Top hat', left('..wwwww..|..wwwww..|..wwwww..|..yyyyy..|wwwwwwwww')],
    ['Mirror ball', right('...w...|..wbw..|.wbwbw.|.bwbwb.|..bwb..|...w...')],
    ['First sunrise', low('o'), put(2, 5, 'y....yy....y|..yyyyyyyy..|.yyyyyyyyyy.')],
    ['Day one', left('.w...w.|rrrrrrr|w.....w|w..1..w|w.....w|wwwwwww')],
    ['Onward and up', put(1, 13, '.......y|.....y.y|...y.y.y|.y.y.y.y|yyyyyyyy')],
    ['Sparklers', pair(0, 0, 'y..y..y|.y.w.y.|..www..|.y.w.y.|...w...|...w...')],
    ['Champagne bubbles', pair(0, 0, 'y.....|...y..|.y....|...y.y|y.y...|.y.yy.')],
    ['Zigzag', row(0, 'y...'), row(1, '.y.y'), row(4, '.y.y'), row(5, 'y...')]
  ]],
  ['V', 'Valentine\'s Day', [
    ['Big heart', left('.rr.rr.|rrrrrrr|rrrrrrr|.rrrrr.|..rrr..|...r...')],
    ['Heart garland', top('r'), row(1, '.♥..')],
    ['Heart corners', corners('♥♥♥|♥')],
    ['Cupid\'s arrow', put(3, 0, 'w..w.....rr.rr.....w..|.wwwwwwwwrrrrrwwwwwwww|w..w......rrr......w..')],
    ['Love letter', right('wwwwwwwww|ww.....ww|w.ww.ww.w|w..rrr..w|w...r...w|wwwwwwwww')],
    ['Long-stem roses', pair(0, 1, '.rr.|rrrr|.rr.|..g.|ggg.|..gg')],
    ['Box of chocolates', ends('oo.'), sides('.oo..o')],
    ['Two of us', put(0, 0, 'rr.rr|rrrrr|.rrr.|..r..'), put(2, 17, 'rr.rr|rrrrr|.rrr.|..r..')],
    ['Lace', ends('w'), row(1, 'w.'), row(4, 'w.')],
    ['Hugs and kisses', top('XO'), low('OX')],
    ['Heartbeat', put(2, 0, '.........r............|........r.r...........|rrrrrrrr..r..rrrrrrrrr|...........rr.........')],
    ['Heart balloons', pair(0, 1, 'rr.rr|rrrrr|.rrr.|..r..|..w..|.w...')],
    ['Candlelight', pair(0, 1, '..o..|..y..|.www.|.www.|.www.|yyyyy')],
    ['The ring', right('.wwwww.|..www..|..yyy..|.y...y.|.y...y.|..yyy..')],
    ['Red gingham', ring((r, c) => ((r + c) % 2 ? 'r' : 'w'))],
    ['Tied with a bow', put(0, 3, 'rr|rr|rr|rr|rr|rr'), row(4, 'r'), put(3, 1, 'rr..rr|.rrrr.|rr..rr')],
    ['Lovebirds', low('o'), pair(1, 1, '..ww..|.wwkwo|wwwww.|w.ww..')],
    ['Tulip row', row(3, 'r.r.'), row(4, 'rrr.'), row(5, '.g..')],
    ['Falling petals', put(0, 0, 'r....r...........r...r|..r.................r.|r....................r|.r..................r.|...r..............r...|r....r...r..r...r....r')],
    ['All heart', ends('♥r'), row(1, 'r♥'), row(4, 'r♥')]
  ]],
  ['S', 'St. Patrick\'s Day', [
    ['Shamrock', left('..ggg..|..ggg..|ggg.ggg|ggggggg|ggg.ggg|...g...')],
    ['Pot of gold', right('..y.yy..|.yyyyyy.|gggggggg|.gggggg.|.gggggg.|..g..g..')],
    ['Leprechaun\'s hat', put(0, 0, '...ggggg...|...ggggg...|..ggggggg..|g.kkyyykk.g|ggggggggggg|.ggggggggg.')],
    ['Irish flag', all((r, c) => (c < 3 ? 'g' : c < 5 || (c > 16 && c < 19) ? 'w' : c > 18 ? 'o' : ''))],
    ['Celtic knot', row(0, '.gg.'), row(1, 'g..g'), row(4, 'g..g'), row(5, '.gg.')],
    ['Raining gold', put(0, 0, 'yy...yy....yy...yy..yy|...y.....y.......y....|yy..................yy|......................|.y..................y.|')],
    ['Clover corners', corners('.gg|ggg|.g.')],
    ['Horseshoe', right('yyy..yyy|yy....yy|yy....yy|yy....yy|.yy..yy.|..yyyy..')],
    ['Harp', left('yyyy...|y.y.yy.|y.y.y.y|y.y.yy.|yy.yy..|.yyy...')],
    ['Rolling hills', put(3, 0, '....ggg.........gggg..|.ggggggg.....ggggggggg|gggggggggggggggggggggg')],
    ['Emerald', left('.ggggg.|ggwwwgg|gwgggwg|gwgggwg|ggwwwgg|.ggggg.')],
    ['Cottage', right('..yyyyy..|.yyyyyyy.|yyyyyyyyy|.wwwwwww.|.wbwgwbw.|.wwwgwww.')],
    ['Lucky ladybug', left('..kkk..|.rrkrr.|rkrkrkr|rrrkrrr|rkrkrkr|.rrkrr.')],
    ['Gold sash', pair(0, 0, 'gyyg..|.gyyg.|..gyyg|..gyyg|.gyyg.|gyyg..')],
    ['Clover patch', row(4, '.g..'), row(5, 'ggg.')],
    ['Claddagh', left('.y.y.y.|.yyyyy.|.rr.rr.|yrrrrry|y.rrr.y|.yyryy.')],
    ['Castle', low('g'), put(0, 12, 'w.w...w.w|www...www|wwwwwwwww|wwwkkkwww|wwwkkkwww')],
    ['Sheep on the green', low('g'), put(1, 1, '..wwww..|oowwwww.|oowwwww.|..o..o..')],
    ['Green door', all((r, c) => (r === 0 || c < 3 || c > 18 ? 'g' : '')), put(3, 18, 'y')],
    ['Rugby stripes', top('g'), row(1, 'w'), low('g')]
  ]],
  ['E', 'Easter', [
    ['Empty tomb', low('g'), put(0, 10, '....wwww....|..wwwwwwww..|.wwwkkkkwww.|.wwkkkkkwwww|.wwkkkkkwwww')],
    ['Three crosses', low('g'), put(0, 12, '....w....|...www...|.w..w..w.|www.w.www|.w..w..w.')],
    ['Lilies', pair(0, 1, 'w.w.w|.www.|..y..|..g..|g.g.g|.ggg.')],
    ['Painted egg', left('...vv...|..vvvv..|.yyyyyy.|vvvvvvvv|.yyyyyy.|..vvvv..')],
    ['Easter basket', right('..ooooo..|.o.....o.|o.vv.yy.o|ooooooooo|.ooooooo.|.ooooooo.')],
    ['Bunny', left('.w...w.|.w...w.|.wwwww.|wwkwkww|wwwrwww|.wwwww.')],
    ['Peeking ears', put(3, 2, '.w.w.|.w.w.|.www.'), put(3, 15, '.w.w.|.w.w.|.www.'), row(5, 'g'), put(5, 3, 'www'), put(5, 16, 'www')],
    ['Chick', right('...yyy..|.ookyy..|...yyyyy|..yyyyyy|...yyyy.|...o.o..')],
    ['Easter sunrise', low('v'), put(2, 5, 'y..y....y..y|...yyyyyy...|.yyyyyyyyyy.')],
    ['Egg hunt', row(5, 'g'), put(4, 0, 'g.vv.g.g..yy.g..g.ww.g')],
    ['Stained glass', left('..vvv..|.vybyv.|vkbkbkv|vybkbyv|vkbkbkv|vybkbyv')],
    ['Palm branches', pair(0, 1, '..g..|g.g.g|.ggg.|g.g.g|.ggg.|..g..')],
    ['Butterfly', left('vv...vv|vvv.vvv|.vvwvv.|..vwv..|.vvwvv.|.vv.vv.')],
    ['Carrots', pair(0, 1, 'g.g.g|.ggg.|.ooo.|.ooo.|..o..|..o..')],
    ['Daffodils', row(3, '.y..'), row(4, 'yoy.'), row(5, '.g..')],
    ['Dogwood', pair(0, 0, '.w...|wyw..|.w...|...w.|..wyw|...w.')],
    ['Purple drape', all((r, c) => (r < [6, 4, 3, 2, 2, 1, 1, 1, 1, 1, 1][Math.min(c, 21 - c)] ? 'v' : ''))],
    ['Robin\'s nest', right('..bb..bb..|.bbbbbbbb.|oooooooooo|.oooooooo.|..oooooo..')],
    ['Spring rain', put(0, 1, '...bbb...|.bbbbbbb.|bbbbbbbbb|....w....|....w....|..www....')],
    ['Yellow gingham', all((r, c) => (r < 1 || r > 4 || c < 2 || c > 19 ? ((r + (c >> 1)) % 2 ? 'y' : 'w') : ''))]
  ]],
  ['M', 'Mother\'s Day', [
    ['Bouquet', left('.r.v.r.|rrvvvrr|.rrvrr.|..ggg..|..www..|..g.g..')],
    ['Climbing roses', pair(0, 0, 'g...|grr.|.rr.|.gg.|rr.g|rrg.')],
    ['Cup of tea', left('.w..w....|..w..w...|bbbbbbb..|bbbbbbbbb|bbbbbbb.b|.bbbbbbb.')],
    ['Sunny side up', right('.wwwww..|wwwwwwww|wwyyyyww|wwyyyyww|.wwwwwww|..wwww..')],
    ['Pearls', all((r, c) => (c % 2 === (c > 10 ? 1 : 0) && r === Math.round(2.3 * Math.sin((Math.PI * Math.min(c, 21 - c)) / 21)) ? 'w' : ''))],
    ['Heart trim', ends('♥..')],
    ['Sunflower', left('.yyyyy.|yyoooyy|yyoooyy|.yyyyy.|..ggg..|...g...')],
    ['Little handprint', right('..r.r.r.|..r.r.r.|r.r.r.r.|rrrrrrr.|.rrrrrr.|..rrrr..')],
    ['Queen for a day', left('y...y...y|yy.yyy.yy|yyyyyyyyy|yryyryyry|yyyyyyyyy')],
    ['Picket fence', row(3, 'w.'), row(4, 'w'), row(5, 'w.')],
    ['Birdhouse', left('...r...|..rrr..|.rrrrr.|..wkw..|..www..|...o...')],
    ['Daisies', pair(0, 0, 'w.w|.y.|w.w'), pair(3, 1, 'w.w|.y.|w.w')],
    ['Potted plants', pair(0, 1, 'g.g.g|.ggg.|g.g.g|ooooo|.ooo.|.ooo.')],
    ['Violet ribbon', top('v'), put(1, 7, 'vvv..vvv|.vvvvvv.'), put(0, 7, 'vv....vv'), put(0, 9, '....')],
    ['Photo corners', corners('wwww|ww|w')],
    ['Cherry blossoms', put(0, 0, '.w....w..|wowoowow.|.w.o.woo.|...wo.w..|..wow....|...w.....')],
    ['Cupcake', right('...r...|..www..|.wwwww.|wwwwwww|.vovov.|.vovov.')],
    ['Cross-stitch', ring(() => 'X'), corners('♥')],
    ['Mama duck', low('b'), put(2, 1, '.yy....|oyy..y.|.yyyyy.'), put(3, 10, '.y...y...y.|yy..yy..yy.')],
    ['Scallops', ends('v'), row(1, 'vv..'), row(4, 'vv..')]
  ]],
  ['F', 'Father\'s Day', [
    ['Necktie', left('.bbbb.|..bb..|.bbww.|.wwbb.|.bbww.|..bb..')],
    ['Plaid', ring((r, c) => (c % 5 === 2 ? 'y' : r === 0 || r === 5 ? (c % 5 === 0 || c % 5 === 4 ? 'g' : 'b') : r % 2 ? 'g' : 'b'))],
    ['Toolbox', right('...www...|..w...w..|rrrrrrrrr|rrryyyrrr|rrrrrrrrr|rrrrrrrrr')],
    ['Hammer', left('.wwwww.|wwwwwww|...o...|...o...|...o...|...o...')],
    ['At the grill', right('..rrrrr..|.rrrrrrr.|wwwwwwwww|.rrrrrrr.|..w...w..|.w.....w.')],
    ['Gone fishing', low('b'), put(0, 11, '..oooo..o|.oooooooo|okoooooo.|.oooooooo|..oooo..o')],
    ['Pickup truck', put(2, 0, '.....rrrr......|....rwwrr......|rrrrrrrrrrrrrr.|r.ww.rrrrr.ww.r')],
    ['Open road', row(3, 'w'), row(4, 'yyy...'), row(5, 'w')],
    ['Mustache', put(3, 3, '..ooooo..ooooo..|oooooooooooooooo|ooo...oooo...ooo')],
    ['Number one', left('.b...b.|..b.b..|..yyy..|.yy1yy.|.yyyyy.|..yyy..')],
    ['Tee time', low('g'), put(0, 16, 'wrrr|wrrr|w...|w...|w...'), put(4, 11, 'w')],
    ['Baseball', pair(0, 0, 'wwwr|wwr.|wwr.|wwr.|wwr.|wwwr')],
    ['Campfire', left('...o...|..oo...|..oyo..|.oyyoo.|.oyyyo.|rrr.rrr')],
    ['Pine ridge', put(3, 0, '..g......g......g.....|.ggg.g..ggg.g..ggg.g..|gggggggggggggggggggggg')],
    ['Dad\'s chair', left('bb......|bbb.....|bbb...bb|bbbbbbbb|bbbbbbbb|.w....w.')],
    ['Racing stripes', put(0, 2, 'bb.ww|bb.ww|bb.ww|bb.ww|bb.ww|bb.ww')],
    ['Checkered flag', all((r, c) => (c > 15 ? ((r + c) % 2 ? 'w' : 'k') : ''))],
    ['Riveted steel', pair(0, 0, 'w+w|www|www|www|www|w+w')],
    ['Trophy', right('y.yyyyy.y|yyyyyyyyy|..yyyyy..|...yyy...|....y....|..yyyyy..')],
    ['Root beer', left('.wwwww..|wwwwwww.|.oooooww|.ooooo.w|.oooooww|.ooooo..')]
  ]],
  ['J', 'July 4', [
    ['The flag', put(0, 0, 'bwbwbrrrrr|wbwbwwwwww|bwbwbrrrrr|wwwwwwwwww|rrrrrrrrrr|wwwwwwwwww')],
    ['Bunting', top('b'), row(1, 'wwwww..'), row(2, '.rrr...')],
    ['Stars and stripes', top('bbw'), row(3, 'r'), row(4, 'w'), row(5, 'r')],
    ['Big firework', right('r...r...r|..r.w.r..|...www...|rrwwwwwrr|...www...|..r.w.r..')],
    ['Grand finale', put(0, 0, '.r...........|rwr..........|.r...........'), put(3, 2, '.b.|bwb|.b.'), put(0, 17, '.b.|bwb|.b.'), put(3, 19, '.r.|rwr|.r.')],
    ['Rockets', pair(0, 1, '..r..|.rrr.|.www.|.wbw.|rwwwr|.y.y.')],
    ['Liberty\'s torch', right('...y...|..yoy..|..yyy..|.ggggg.|..ggg..|...g...')],
    ['Firecrackers', row(2, '..y.'), row(3, '.y..'), row(4, 'rrr.'), row(5, 'rrr.')],
    ['Rosettes', pair(0, 0, '.bbb.|bwwwb|bwrwb|.bbb.|.r.r.|r...r')],
    ['Ice pops', pair(0, 1, '.rr.|rrrr|wwww|bbbb|bbbb|.oo.')],
    ['Watermelon', left('rrrrrrrrr|rkrrkrrkr|rrrrrrrrr|.rrkrkrr.|.wwwwwww.|..ggggg..')],
    ['Liberty Bell', left('..ooo..|.ooooo.|.ookoo.|.okooo.|ooooooo|...o...')],
    ['Uncle Sam\'s hat', right('..rwrwr..|..rwrwr..|..rwrwr..|..bwbwb..|wwwwwwwww')],
    ['Blue star', left('....b....|...bbb...|bbbbbbbbb|..bbbbb..|..bb.bb..|.b.....b.')],
    ['Picnic cloth', row(4, 'rrww'), row(5, 'wwrr')],
    ['Hot dog', put(3, 4, '.oooooooooooo.|rryrryrryrryrr|.oooooooooooo.')],
    ['Pinwheels', pair(0, 1, 'rr..b|.r.bb|..w..|bb.r.|b..rr|..w..')],
    ['Red, white and blue', pair(0, 0, 'rwb|rwb|rwb|rwb|rwb|rwb')],
    ['Thirteen stars', put(0, 0, 'bbwbwbwbb|bwbbbbbwb|wbbbbbbbw|bwbbbbbwb|bbwbwbwbb|bbbbwbbbb')],
    ['Over the rooftops', put(4, 0, '.bb...b..bbb..b...bbb.|bbbbbbbbbbbbbbbbbbbbbb'), pair(0, 0, 'r.r|.w.|r.r')]
  ]],
  ['H', 'Halloween', [
    ['Jack-o\'-lantern', left('....g....|.ooooooo.|ooyyoyyoo|ooooooooo|ooyoyoyoo|.oooyooo.')],
    ['Ghosts', pair(0, 1, '.www.|wwwww|wkwkw|wwwww|wwwww|w.w.w')],
    ['Bats', put(0, 0, 'v.....v|vvv.vvv|..vvv..'), put(1, 15, 'v.....v|vvv.vvv|..vvv..')],
    ['Cobweb', put(0, 0, 'wwwwwwww|w.w..w..|ww..w...|w..w....|w.w.....|ww......')],
    ['Spider', right('...w...|...w...|v.vvv.v|.vvvvv.|v.vvv.v|v.....v')],
    ['Candy corn', pair(0, 1, '..w..|.www.|.ooo.|ooooo|yyyyy|yyyyy')],
    ['Haunted house', right('....v....|.v.vvv.v.|vvvvvvvvv|vyvvvvvyv|vvvvyvvvv|vvvvyvvvv')],
    ['Witch\'s hat', left('.....vv..|....vv...|...vvvv..|...oooo..|.vvvvvvvv')],
    ['Cat in the moon', left('..ooooo..|.okoooko.|ookkkkkoo|ookykykoo|.okkkkko.|..ooooo..')],
    ['Graveyard', low('g'), put(3, 0, '..ww......ww......ww..|.wwww....wwww....wwww.')],
    ['Slime', all((r, c) => (r < [2, 1, 3, 2, 1, 1, 2, 1, 1, 2, 1, 1, 1, 2, 1, 1, 2, 1, 1, 3, 1, 2][c] ? 'g' : ''))],
    ['Eyes in the dark', put(0, 0, 'y.y....y.y......y.y...|......................|..................y.y.|'), put(5, 0, '.y.y.....y.y....y.y...'), put(3, 0, 'y.y')],
    ['Cauldron', right('.g...g..|...g..g.|vvvvvvvv|.vvvvvv.|.vvvvvv.|.o.oo.o.')],
    ['Skull', left('.wwwww.|wwwwwww|wkkwkkw|wwwkwww|.wwwww.|.w.w.w.')],
    ['Orange and black', ring((r, c) => ((r + c) % 6 < 3 ? 'o' : 'k'))],
    ['Monster', right('.kkkkkkk.|.gkgkgkg.|.ggggggg.|wggyggygw|.ggggggg.|.ggkkkgg.')],
    ['Mummy', left('wwwwwww|kkwwwww|wykkkyw|wwwwwkk|kwwwwww|wwwwkww')],
    ['Treat pails', pair(0, 1, '.www.|w...w|ooooo|okoko|ooooo|okkko')],
    ['Corn maze', row(2, '.y..'), row(3, 'gyg.'), row(4, 'ggg.'), row(5, '.g..')],
    ['Claw marks', all((r, c) => ([14, 17, 20].some(x => c === x + 1 - Math.floor(r / 2) || (r % 2 && c === x - Math.floor(r / 2))) ? 'r' : ''))]
  ]],
  ['T', 'Thanksgiving', [
    ['Turkey', left('.r.r.r.r.|ryryryryr|.yyoooyy.|..okoko..|..ooyoo..|...oro...')],
    ['Pumpkin pie', put(3, 5, '....wwww....|oooooooooooo|.yyyyyyyyyy.')],
    ['Horn of plenty', left('oo.......|ooo......|.oooo....|..ooooor.|...oooryg|....oogrv')],
    ['Falling leaves', put(0, 0, 'o..r....y.......o...r.|..y................o..|r....................y|.o..................r.|...y..............o...|r....o...r...y...r..o.')],
    ['Maple leaf', right('...r...|.r.r.r.|rrrrrrr|.rrrrr.|..rrr..|...o...')],
    ['Wheat', pair(0, 1, 'y.y|yyy|.y.|yyy|.y.|.y.')],
    ['Acorns', pair(0, 1, '..o..|ooooo|ooooo|.yyy.|.yyy.|..y..')],
    ['Pumpkin patch', put(3, 2, '..g......g......g.|oooo...oooo...oooo|oooo...oooo...oooo')],
    ['Place setting', put(0, 1, 'w.w|w.w|www|.w.|.w.|.w.'), put(0, 18, '.w.|ww.|ww.|ww.|.w.|.w.')],
    ['Harvest moon', low('y'), put(2, 6, '..oooooo..|.oooooooo.|oooooooooo')],
    ['Red barn', right('...rrr...|.rrrrrrr.|rrrrwrrrr|rrrrrrrrr|rrwwwwwrr|rrwrwrwrr')],
    ['Sweet corn', pair(0, 1, '..y..|.yyy.|.yyy.|gyyyg|ggygg|.ggg.')],
    ['Thankful hearts', pair(0, 0, 'o♥|♥o|o♥|♥o|o♥|♥o')],
    ['Patchwork', all((r, c) => (r < 1 || r > 4 || c < 2 || c > 19 ? 'roy'[(r + (c >> 1)) % 3] : ''))],
    ['Autumn branch', put(0, 13, '....r..o.|.r.oooooo|..ooor..o|.roo..r..|..r......')],
    ['Candles and greens', put(2, 6, 'y...yy...y|w...ww...w|w...ww...w'), put(5, 3, 'gggrgggrrgggrggg')],
    ['The big bird', put(2, 4, '....ooooo.....|..oooooooo....|.oooooooooooww|wwwwwwwwwwwwww')],
    ['Geese heading south', put(0, 13, '........|w.....w.|.w...w..|..w.w...|...w....')],
    ['Furrowed field', row(4, 'oy.'), row(5, 'yo')],
    ['Cozy scarf', put(0, 2, 'rryrr|rryrr|yyyyy|rryrr|rryrr|r.r.r')]
  ]],
  ['A', 'Everyday', [
    ['Birthday cake', left('.y.y.y.|.w.w.w.|rrrrrrr|wwwwwww|rrrrrrr|wwwwwww')],
    ['Party balloons', pair(0, 0, '.rr...|.rr.yy|..w.yy|..w.w.|...ww.|...w..')],
    ['Game day', put(0, 0, '...ooooo...|.ooooooooo.|oowwwwwwwoo|oooowowoooo|.ooooooooo.|...ooooo...')],
    ['Hoops', right('wwwwwww|wwrrrww|wwrrrww|.ooooo.|.w.w.w.|..w.w..')],
    ['Love note', pair(0, 0, '♥.♥|♥♥♥|.♥.|♥.♥|♥♥♥|.♥.')],
    ['Welcome home', left('....r....|..rrrrr..|rrrrrrrrr|.wwwwwww.|.wbwwoow.|.wwwwoow.')],
    ['Around the world', right('..bbbb..|.bggbbb.|bgggbggb|bbggbggb|.bbgbbb.|..bbbb..')],
    ['Airmail', ring((r, c) => 'rrwbbw'[(r + c) % 6])],
    ['Good news', left('y..y..y|.y...y.|..yyy..|y.yyy.y|..yyy..|.y...y.')],
    ['Caution tape', ends('yyykkk')],
    ['Do not forget', pair(0, 1, 'rr|rr|rr|rr|..|rr')],
    ['Pizza night', left('ooooooooo|yyryyyryy|.yyyryyy.|..yryyy..|...yyy...|....y....')],
    ['Good night', put(0, 0, '...yyy...+|.yyy......|yyy....+..|yyy.......|.yyy......|...yyy...+')],
    ['Good morning', put(0, 0, 'yyyy.y|yyyy..|yyy..y|y...y.|..y...|y....y')],
    ['School day', put(4, 1, 'rrwyyyyyyyyyyyyyyo..|rrwyyyyyyyyyyyyyyooo')],
    ['Graduate', right('....b....|..bbbbb..|bbbbbbbbb|..bbbbb.y|..bbbbb.y|........y')],
    ['Turn it up', pair(0, 1, '.vvvv|.v..v|.v..v|vv.vv|vv.vv')],
    ['Road trip', put(2, 11, '...bbbbb...|..bwwbwwb..|bbbbbbbbbbb|b.ww.b.ww.b')],
    ['Paw prints', pair(0, 1, 'o.o.o|o.o.o|.....|.ooo.|ooooo|ooooo')],
    ['Checklist', left('gg.wwwww|........|gg.wwwww|........|rr.wwwww')]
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

/* the open rectangles no other one contains, biggest first; among equals the one nearest the middle */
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
  const whole = out.filter(m => !out.some(q => q !== m && q.a <= m.a && q.b >= m.b && q.l <= m.l && q.r >= m.r))
  return (d.rooms = whole.sort((p, q) => size(q) - size(p) || off(p) - off(q)))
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
  const size = x => x.art.flat().filter(ch => ch !== '.').length
  const d = Object.values(ALL).filter(x => x.art.every((q, r) => q.every((ch, c) => ch === '.' || ch === grid[r][c]))).sort((a, b) => size(b) - size(a))[0]
  return d ? grid.map((q, r) => q.map((ch, c) => (d.art[r][c] === '.' ? ch : ' '))) : null
}

/* Everything the server needs to change borders by itself: each drawing and where words may go. The version changes when a drawing does. */
export function forServer(bars) {
  const plain = bars.filter(([, v]) => v).map(([title, v]) => {
    const bar = [...v.repeat(C).slice(0, C)], open = Array(C).fill('.')
    return { code: v, title, art: [bar, open, open, open, open, bar], rooms: [{ a: 1, b: 4, l: 0, r: C - 1 }] }
  })
  const designs = [...plain, ...Object.values(ALL)].map(d => ({ code: d.code, title: d.title, art: d.art.map(r => r.join('')).join('|'), rooms: rooms(d).map(m => [m.a, m.b, m.l, m.r]) }))
  let h = 7
  for (const ch of JSON.stringify(designs)) h = (h * 31 + ch.codePointAt(0)) >>> 0
  return { arts: h.toString(36), designs }
}
