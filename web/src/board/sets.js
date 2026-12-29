/* Year-round messages. Anything personal or for one occasion lives in the database, not here: this file is public. */
import { compose } from './grid.js'
const say = edge => ([title, text = title]) => { const c = compose(text, edge); return { title, f: c.f, n: c.n } }
const art = (title, f, n) => ({ title, f, n })
/* drawn for the large board only; the small one shows a greeting */
const card = (title, f) => art(title, f, 'rgrgrgrgrgrgrgr|MERRY CHRISTMAS|rgrgrgrgrgrgrgr')
/* drawn for the large board only; the small one shows the title */
const draw = (title, f) => art(title, f, compose(title, '').n)
/* boards that play in order, a minute apart; the one numbered in sweep goes up column by column, left to right */
const story = (title, boards, sweep) => ({ ...draw(title, boards[0]), frames: boards.map((f, i) => (i + 1 === sweep ? { f, sweep: true } : { f })) })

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
  { name: 'Tile art pictures', items: [
    draw('Umbrella', '/  /  / rrrrr  /  /  /|  /  /rrrrrrrrr  /  / | /  /rrrrrrrrrrr/  /  |/  /    w I       /  /|  /     b J w    /  / | /  /   b   y   /  /  '),
    draw('Bookshelf', 'rr  w  P  bb       gT |rrbMwggO rbbHw  g  gAr|rrbAwggEyrbbOw ggg gLr|rrbPwggMyrbbMw  g  gEr|rrbSwggSyrbbEw www gSr|oooooooooooooooooooooo'),
    draw('Piano', 'ww  w  wwww  w  w  www|ww  w  wwww  w  w  www|ww  w  wwww  w  w  www|ww  w  wwww  w  w  www|rrrwwwrrrwwwrrrwwwwwww|rrrwwwrrrwwwrrrwwwwwww'),
    draw('Double helix', '  rr   bb    rr   bb  | r Cr bA b  rG r b Ab |rT   r   Cbr   ArC   b|bA   b   Grb   TbG   r| b Gb rT r  bC b r Tr |  bb   rr    bb   rr  '),
    draw('Great Wave', '    wwwwww            |  wwbbbbwww           | wbbbbb  w w    ww    |wbbbbb    w    wbbw   |bbbbbbb   yyy bbbbbb w|bbbbbbbwwbbbbbbbbbbwwb'),
    draw('Big Dipper', '    ..w.              | w..    .w.      ...w |           ..w...   . |              .     . |              w.....w |                      '),
    draw('Whale', '   w w          bb bb |    w            bbb  |  bbbbbbbbb       bb  | bbbbbbbbbbbbb   bbb  | bkbbbbbbbbbbbbbbbbb  |  wwwwwwwwbbbbbbbb    '),
    draw('Mountain at dawn', 'ooooooowwwoooooooooooo|oooooowwwwwooooooooooo|ooooowwvwvwwooowwwoooo|yyoovvvvvvvvvovvvvvooo|yyyvvvvvvvvvvvvvvvvvoo|gggggggggggggggggggggg'),
    draw('Mountain at noon', 'bbbbbbbwwwbbbbbbbbyybb|bbbbbbwwwwwbbbbbbbyybb|bbbbbwwvwvwwbbbwwwbbbb|bbbbvvvvvvvvvbvvvvvbbb|bbbvvvvvvvvvvvvvvvvvbb|gggggggggggggggggggggg'),
    draw('Mountain at dusk', 'bbbbbbbwwwbbbbbbbbbbbb|bbbbbbwwwwwbbbbbbbbbbb|bbbbbwwvwvwwbbbwwwbbbb|oooovvvvvvvvvovvvvvoyy|ooovvvvvvvvvvvvvvvvvyy|gggggggggggggggggggggg'),
    draw('Mountain at night', ' .     www   .    ww  |    . wwwww    .  ww  | +   wwvwvww   www    |    vvvvvvvvv vvvvv   |   vvvvvvvvvvvvvvvvv  |gggggggggggggggggggggg'),
    draw('Composition', 'rrrrrrrkwwwwwwkwwwwwww|rrrrrrrkwwwwwwkwwwwwww|rrrrrrrkwwwwwwkkkkkkkk|kkkkkkkkkkkkkkkwwwwwww|bbbkwwwwwwwwwwkyyyyyyy|bbbkwwwwwwwwwwkyyyyyyy')
  ] },
  { name: 'Story pictures', items: [
    story('Safety in numbers', [
      '                      |  r  rrrr             |  rrrrrkrr       y yy |  rrrrrr         yyyky|  r  rrrr        y yy |                      ',
      '             y yy yyy | r  rrrr  y yy  y yy  | rrrrrkrr  yy y yy yyy| rrrrrr   yyy yy  y yy| r  rrrr   y yy yyy   |            yy  y yy  ',
      '         yyyyyyy    yy|rr  r  yyyyyyyyyy  yyy|rrrrr yyykyyyyyyyyyyy |rrrrr    yyyyyyyyyyyy |rr  r  yyyyyyyyyy  yyy|         yyyyyyy    yy'
    ]),
    story('Snowball', [
      '                      |  w                   |gggg                  |gggggggg              |gggggggggggg          |gggggggggggggggggggggg',
      '                      |        ww            |gggg   wwww           |ggggggggww            |gggggggggggg          |gggggggggggggggggggggg',
      '                www   |               wkwkw  |gggg            wow   |gggggggg      owwwwwo |gggggggggggg   wwwww  |gggggggggggggggggggggg'
    ]),
    story('Blue meets yellow', [
      '                      |                      | bbbb            yyyy |bkbbkb          ykyyky|bbbbbb          yyyyyy|bb  bb          yy  yy',
      '                      |                      |      bbbb  yyyy      |     bkbbkbykyyky     |     bbbbbbyyyyyy     |     bb  bbyy  yy     ',
      '                      |                      |  bbbb          yyyy  | bkbbkb  gggg  ykyyky | bbbbbb gkggkg yyyyyy | bb  bb gg  gg yy  yy '
    ]),
    story('Magic trick', [
      '                      |                    y |    vvvvvvvvvvv    w  |      rrrrrrr     w   |      vvvvvvv         |      vvvvvvv         ',
      '       ww ww          |       ww ww        y |    vvvvvvvvvvv    w  |      rrrrrrr     w   |      vvvvvvv         |      vvvvvvv         ',
      '    www  vvv  www     |    www  vvv  www     |    www vvvvv www     |    wwwkwwwwwkwww     |    wwwwwwowwwwww     |      wwwkwkwww       '
    ]),
    story('Midnight snack', [
      '    yyyy    .         |   yyyyyy         .   |  yyyyyyyy    . w   w |  yyyyyyyy      wwwww |   yyyyyy       wkwkw |    yyyy        wwwww ',
      '    yy      .         |   yyyy       w   . w |  yyyy        ww   ww |  yyyyy       wwwwwww |   yyyy       wkwwwkw |    yyy        wwwww  ',
      '    yy   . w       w  |   yy      www   www  |  yy       wwwwwwwww  |  yy     . wwkwwwkww  |   yy      wwwwwwwww  |    yy      wwwwwww   '
    ]),
    story('Not a hill', [
      '          r           |         rrr          |         www          |  ggg    ggg    ggg   | ggggg  ggggg  ggggg  |bbbbbbbbbbbbbbbbbbbbbb',
      '          r           |         rrr          |         www    ggg   |  ggg    ggg    gkgg  | ggggg  ggggg  ggggg  |bbbbbbbbbbbbbbbbbbbbbb',
      '          r    ggggg  |         rrr   ggkggg |         www   gggrr  |  ggg    ggg   ggg    | ggggg  ggggg  ggg    |bbbbbbbbbbbbbbbbbbbbbb'
    ]),
    story('The big one', [
      '    w  /              |  ooooo I             |bbbbbbbbbbbbbbbbbbbbbb|        I   yy y      |        J  ykyyy      |            yy y      ',
      '    w  /              |  ooooo I             |bbbbbbbbbbbbbbbbbbbbbb|        I   rrrrrr  rr|        J  rrkrrrrrrr |              rrrrr rr',
      '           r   rrrr   |           rr rrrrrr  |           rrrrrrrkrr |  w        rr rrrrr   |ooooo----- r   rrrr   |bbbbbbbbbbbbbbbbbbbbbb'
    ]),
    story('Room for two', [
      '/  rrr   /  /  /  /  /| rrrrrrr/  /  /  /  / |          /  /  /  /  |/   w    /  /  / w/  /|    b   /  /  /  y  / |    b     /  /  /y /  ',
      '/  /  /  rrr   /  /  /|  /  / rrrrrrr/  /  / | /  /           /  /  |/  /  /   w    / w/  /|  /  /    b   /  y  / | /  /     b     /y /  ',
      '/  /  /  /    rrr    /|  /  /  /  /rrrrrrr / | /  /  /  /        /  |/  /  /  /    w w    /|  /  /  /  /  b y   / | /  /  /  /   b y  /  '
    ]),
    story('Lights out', [
      '          gg          |       oooooooo       |      oooooooooo      |     oooooooooooo     |      oooooooooo      |       oooooooo       ',
      '          gg          |       okooooko       |      okkkookkko      |     oooookkooooo     |      okkokkokko      |       okkkkkko       ',
      '                      |        y    y        |       yyy  yyy       |          yy          |       yy yy yy       |        yyyyyy        '
    ]),
    story('Planted', [
      '                      |                      |                      |     w                |     b   g            |oooooooooooooooooooooo',
      '                      |          ggg         |     w   ggggg        |     b     o          |     b     o          |oooooooooooooooooooooo',
      '          ggggggg     |         ggggrgggg    |   w    ggrggggggrg   |   b  w     ooo       |   b  r     ooo     g |oooooooooooooooooooooo'
    ]),
    story('The cloud that gave', [
      '       wwwwwww        |     wwwwwwwwwwww     |    wwwwwwwwwwwwww    |                      |           g          |oooooooooooooooooooooo',
      '         wwwww        |       wwwwwwwww      |       / / / /        |        /  g  /       |       / / g  / /     |oooooooooooooooooooooo',
      '          rrr         |         rryrr        |          rrr         |           g          |         ggggg        |oooooooooooooooooooooo'
    ]),
    story('The hat', [
      '          rrr         |         rrrrr        |         wkwkw        |         wwoww        |        wwwwwww       |       wwwwwwwww      ',
      '                  yyy |                 yyyyy|          rrr     yyy |         rrrrr        |         wkwkw        |       bbwwowwbb      ',
      '          rrr     yyy |         rrrrr   yyyyy|         vvyvv    yyy |           g          |         g g          |gggggggggggggggggggggg'
    ]),
    story('Slow and steady', [
      ' w w                 w| w w                 k| www                 w|  ggg                k| gggggo              w|  o o                k',
      '              w w    w|              w w    k|              www    w|      ggg            k|     gggggo          w|      o o            k',
      '                Z    w|            wwwZ Z   k|          wwwww      w|                 ggg k|                gggggw|                 o o k'
    ]),
    story('A boost', [
      '           gggrggggrgg|           rggggggggrg|            ggrgggrgg |                oo    |   w            oo    |   b            oo    ',
      '           gggrggggrgg|           rggggggggrg|            ggrgggrgg |                oo    |    w   w       oo    |    y   b       oo    ',
      '           gggrggggrgg|           rggggggggrg|           wggrgggrgg |           b    oo    |           w    oo    |           y    oo    '
    ]),
    story('Dominoes', [
      '                      | w  w  w  w  w   r    | w  w  w  w  w   r    | w  w  w  w  w   r    | w  w  w  w  w   r    | w  w  w  w  w   r    ',
      '                      |                wr    |               w r    |              w  r    |             w   r    | wwwwwwwwwwww    r    '
    ], 2),
    story('Pass it on', [
      '                      |  y                   |  yy                  |  ww  ww  ww  ww  ww  |  ww  ww  ww  ww  ww  |  ww  ww  ww  ww  ww  ',
      '                      |  y   y   y           |  yy  yy  yy          |  ww  ww  ww  ww  ww  |  ww  ww  ww  ww  ww  |  ww  ww  ww  ww  ww  ',
      'yyyyyyyyyyyyyyyyyyyyyy|yyoyyyoyyyoyyyoyyyoyyy|yyooyyooyyooyyooyyooyy|yywwyywwyywwyywwyywwyy|yywwyywwyywwyywwyywwyy|yywwyywwyywwyywwyywwyy'
    ]),
    story('Wings', [
      '                      |               ggggggg|                ggggg |    gg gg gk          |   gggggggg           |oooooooooooooooooooooo',
      'oooooooooooooooooooooo|          gg          |          gg          |          gg          |          gg          |                      ',
      '   ooo  k  k  ooo     |   oyyoo kk ooyyo     |   oyyoookkoooyyo     |    oooookkooooo      |     oyookkooyo       |      oo kk oo        '
    ]),
    story('Not her egg', [
      '                      |   r          ww      |   wwo       wwww     |   www      wwwwww    |  wwww      wwwwww    |   o o       wwww     ',
      '                      |   r          ww      |   wwo       wwkw     |   www      wwkkww    |  wwww      wkwwkw    |   o o       wwww     ',
      '             ggggg    |   r         ggkgg    |   wwo       gg       |   www      wggw w    |  wwww      wwwwww    |   o o       wwww     '
    ]),
    story('Looking back', [
      'bbb                ww |bbggb              ww |bggggb  r             |bbggbb ywww           |bbbgb   r             |bbb                   ',
      'bg     .           www|ggb               wwww|bg        r       wwww|        yywwww     www|          r           |    .         .       ',
      '  bg    .             |  gb           w   .  |     .  rr     w      |        w     rwr     |  wwwwwwwwwwwwwwwwww  |wwwwwwwwwwwwwwwwwwwwww'
    ]),
    story('Meet in the middle', [
      '                      |  w                w  |  r                y  |gggggg          gggggg|gggggg          gggggg|ggggggbbbbbbbbbbgggggg',
      '                      |     w          w     |     r          y     |ggggggooo    ooogggggg|gggggg          gggggg|ggggggbbbbbbbbbbgggggg',
      '                      |          ww          |          ry          |ggggggoooooooooogggggg|gggggg          gggggg|ggggggbbbbbbbbbbgggggg'
    ])
  ] },
  { name: 'Arcade pictures', items: [
    story('Invasion', [
      '  g g    g g    g g   | ggggg  ggggg  ggggg  | gkgkg  gkgkg  gkgkg  | g g g  g g g  g g g  |      w               |     www              ',
      '  g g   r y r   g g   | ggggg   yry   ggggg  | gkgkg  yr ry  gkgkg  | g g g  r y r  g g g  |          w           |         www          ',
      '       v      v       |      vvvvvvvvvv      |     vvkkvvvvkkvv     |    v  vv    vv  v    |           w          |          www         '
    ]),
    story('Big air', [
      '    ww                |   rrr            oo  |   rrbbb        oooo  |  bbbbb       oooooo  | ww    ww   oooooooo  |oooooooooooooooooooooo',
      '               ww ww  |     ooo      rrr ww  |   ooooo     rrrbbb   | ooooooo   wwbbbb     |oooooooo   ww         |oooooooo              ',
      '         ww      wkwk |        rrr      kwkw |  - -   rrbbb    w    |       bbbbb     w    | - -  ww    ww   w    |oooooooooooooooooooooo'
    ]),
    story('One more coin', [
      '                      |        o?o           |  rrrr         gggggg |   ww           gggg  |  bbbb          gggg  |oooooooooooooooooooooo',
      '         yyy          |         yyy          |       oo?oo          |        rrrr          |         ww           |        bbbb          ',
      '        wgggg  o o o  |        wggg   ooooo  |        wrrrr  ooooo  |        w ww   ookoo  |        wbbbb  ookoo  |oooooooooooooooooooooo'
    ]),
    story('Tables turned', [
      ' rrr   ooo   yyy      |rwrwr owowo yykyy     |rrrrr ooooo yyy   . w |rrrrr ooooo yyyyy     |r r r o o o  yyy      |                      ',
      ' bbb   bbb      yyy   |bwbwb bwbwb    yykyy  |bbbbb bbbbb    yyy    |bbbbb bbbbb    yyyyy  |b b b b b b     yyy   |                      ',
      ' bbb     yyy          |bwbwb   yykyy         |bbbbb     yyy  . . . .|bbbbb   yyyyy         |b b b    yyy          |                      '
    ]),
    story('The long one', [
      '             w        |             w        |             w        |oobbbbggggvvv rrrrooyy|oyyrrbgggvvvb oorrbbyy|yyrrbbvvooobb ooggggrr',
      '                      |                      |                      |oobbbbggggvvvwrrrrooyy|oyyrrbgggvvvbwoorrbbyy|yyrrbbvvooobbwooggggrr',
      '                      |                      |       3 LINES        |                      |                      |oo      gg         yy '
    ]),
    story('Missed it', [
      '       2  I  2        |w         I           |w    w    I          w|w         I          w|          I          w|          I           ',
      '       2  I  2       w|          I          w|w         I          w|w         I           |w         I      w    |          I           ',
      '       3  I  2       w|          I          w|w         I  MISS    w|w         I           |w         I           |          I           '
    ]),
    story('Why did the frog', [
      ' rrr     yyy     rrr  |rrrrrr  yyyyyy  rrrrrr| w  w    w  w    w  w |                      |          w w         |         ggggg        ',
      '                      |  yyy           rrr   | yyyyyy   w w  rrrrrr |  w  w   ggggg  w  w  |                      |                      ',
      'bbbbbbbbbbwbwbbbbbbbbb|bbbbbbbbbgggggbbbbbbbb|                      | rrr     yyy     rrr  |rrrrrr  yyyyyy  rrrrrr| w  w    w  w    w  w '
    ]),
    story('Barrel jump', [
      ' ooooo                |ookokoo  yy           |oowwwoo  yy     rr    |rrrrrrrrrrrrHH  ww    |            HH  bb    |rrrrrrrrrrrrrrrrrrrrrr',
      ' ooooo                |ookokoo        rr     |oowwwoo        ww     |rrrrrrrrrrrrHH bb     |            HH yy     |rrrrrrrrrrrrrrrrrrrrrr',
      '  rr ♥ yy             |  ww   ww             |  bb   vv             |rrrrrrrrrrrrHH        |            HH        |rrrrrrrrrrrrrrrrrrrrrr'
    ]),
    story('Still hungry', [
      '                      |                      |   ggggw      r       |                      |                      |                      ',
      '                      |   ggggggggggg        |   g         g        |   g         g        |   g         w    r   |                      ',
      'g ggg ggg ggg ggg ggg |g g g g g g g g g g w |g g g g g g g g g g   |g g g g g g g g g g   |g g g g g g g g g g   |ggg ggg ggg ggg ggg  r'
    ])
  ] },
  { name: 'Puzzle pictures', items: [
    draw('Family night', 'WHOMERRTDZSJLNDDMNBTFG|KSLFBCVWHEYJVXIJGTRSFR|TNJABLZMMBJHRQNZFCGTJV|LOBQUNMARDDDJZNKBQPOPQ|VWGZWGGZGRHGMKEQKJHRYJ|MUSICRHWPIZZAQRDTCFYFC'),
    draw('Family night answer', ' HOME     S   D       | SL      E    I    S  | N A    M     N    T  | O  U  A      N    O  | W   GG       E    R  |MUSIC H PIZZA R    Y  '),
    draw('Breakfast', 'BSVWTKJKTJHHMLDHNHKCKH|CWKSJSUSVPANCAKEMMMWKC|RCAHHMIBMPCEREALRSNIWC|XOZWLYCVLXBWJYEGGSCYLP|TMFCYWEXYBACONWAFFLEBK| FIND 8 AT BREAKFAST  '),
    draw('Breakfast answer', '    T J               |   S  U  PANCAKE  M   |  A   I   CEREAL   I  | O    C       EGGS  L |T     E  BACONWAFFLE K| FIND 8 AT BREAKFAST  '),
    draw('Animals', 'GKCFCTROUTLLEXWNZBWRDF|OTTERYRFOXMNRAMOOSENRG|MVHMJYKHBEAVERGWMTKARC|THHPPLGNGVHHYSVLTMENPS|YJNBEBHFFXMNDDWGEBYLLS|yyy FIND 8 ANIMALS yyy'),
    draw('Animals answer', '     TROUT  E         |OTTER  FOX   AMOOSE R |      K BEAVERG    A  |     L         L  E   |    E           EB    |yyy FIND 8 ANIMALS yyy'),
    draw('Camping', 'MBMTCPRJBEVYCOOLERKSCH|MGBPDSBCOFDVLPBKKMPTXI|YZPTENTNOGSNVCHLVFYAWK|SRHBSNAKTKJFIREVMKJRME|YMFPRCFMSHXVLANTERNSPZ|y FIND 8 CAMP THINGS y'),
    draw('Camping answer', '        BE  COOLER S H|        O          T I|   TENTNO          A K|      A T  FIRE    R E|     C  S   LANTERNS  |y FIND 8 CAMP THINGS y'),
    draw('Movie night', 'MZFKCCCPKTRDYZXZXKTRBS|STNMOAHCMTVPOPCORNHHVB|OTMZUNDKXCFXNNSCREENMN|DVTXCDVJYKBLANKETVXRLH|AHZFHYGWNBJYTICKETWGVD|y FIND 7 FOR A MOVIE y'),
    draw('Movie night answer', '    CC                |S   OA     POPCORN    |O   UN        SCREEN  |D   CD    BLANKET     |A   HY      TICKET    |y FIND 7 FOR A MOVIE y'),
    draw('Winter', 'CVXHZKSCARFXSVCKBCMGYC|YVZZMITTENSTKGBPPOZZSM|JJICICLEHJOPZDSBWCXZLZ|DGVZMFHNCOFROSTNXOKKEH|NSKISDMJBFXHRRLPLAYHDX| FIND 8 WINTER WORDS  '),
    draw('Winter answer', '      SCARF S    C    |    MITTENST     O  S |  ICICLE  O      C  L |         OFROST  O  E | SKIS   B        A  D | FIND 8 WINTER WORDS  '),
    draw('Idaho', 'NFFGSERBKSHHPOTATOLZKL|JDTEDACOCANYONGYPSZSBH|FLHMDGNIJVFSAWTOOTHZYF|HHYWNLGSHVWTXLZRIVERMJ|FTDXPECEXCYCSSCKVJTHGT|y FIND 7 IDAHO WORDS y'),
    draw('Idaho answer', '   G E B    POTATO    |   E A OCANYON        |   M G I   SAWTOOTH   |     L S       RIVER  |     E E              |y FIND 7 IDAHO WORDS y'),
    draw('Space', 'MORLKRLSATURNGRXPLANET|ACRFGALAXYMNMDTTFGLMDH|RBYBYGVPMRXKBOLHGBBTJM|SNHMIBKCOMETDROCKETPZW|TBMBFTXCDDHSFYJNRKRVMN|yy FIND 8 IN SPACE  yy'),
    draw('Space answer', 'MO     SATURN   PLANET|A R GALAXY  M         |R  B         O        |S   I  COMET ROCKET   |     T         N      |yy FIND 8 IN SPACE  yy'),
    draw('Band', 'WLNCRMSVDOPOZBANJOGJGY|LZGHJMCBLSNBVIOLINJLSH|DHCDUGXLFAXHFWJFYNFFWP|ZFYRMTECIVCFLUTEYPFCLF|GDDBCCDPGUITARFTHBFZJL|y FIND 7 INSTRUMENTS y'),
    draw('Band answer', '      S  O O BANJO    |     M  L N VIOLIN    |    U  L A            |   R  E I  FLUTE      |  D  C PGUITAR        |y FIND 7 INSTRUMENTS y'),
    draw('Sports', 'GTENNISJFVKTCRBHOCKEYX|OCRBFSOCCERRZUSHBOXING|LVRXWSKIINGAKGLNTSFTGD|FFTBGHRSVRXCPBJZWVTGNG|SDVFRPCNBKNKYYLWPTSXND|yyy FIND 8 SPORTS  yyy'),
    draw('Sports answer', 'GTENNIS    T R HOCKEY |O    SOCCERR U  BOXING|L    SKIINGA G        |F          C B        |           K Y        |yyy FIND 8 SPORTS  yyy'),
    draw('Dessert', 'CNDFVBSUNDAEYWJGZHVYVM|PNOZUYVGHVCOOKIEMKGXYM|IMNVPDCBKBNGBROWNIEZMC|EBUJRGGZLVDDFSMCAKEPSB|FSTTMSHESPWJKBLSORBETR|yy FIND 8 DESSERTS  yy'),
    draw('Dessert answer', '  DF  SUNDAE          |P O U     COOKIE      |I N  D      BROWNIE   |E U   G        CAKE   |  T    E       SORBET |yy FIND 8 DESSERTS  yy'),
    draw('Mini sudoku', ' b2bw46      SUDOKU   | 43bwww               | ww165b    EVERY ROW  | 6wwb1b    COLUMN AND | b6b43w   COLOR BLOCK | 3bbwww   USES 1 TO 6 '),
    draw('Mini sudoku answer', ' 125346      SUDOKU   | 436125      ANSWER   | 241653               | 653214               | 562431               | 314562               ')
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
/* a story can't stand for itself as one picture, so the rotation and the schedule leave it out */
export const still = m => !m.frames

/* what takes turns with the feeds by itself; the mountain is left out, because it follows the sun */
export const TURNS = ['Tile art', 'Story', 'Arcade', 'Puzzle'].flatMap(shelf => {
  const items = SETS.find(s => s.name === shelf + ' pictures').items
  return items.filter(x => !/^Mountain at |( answer)$/.test(x.title)).map(x => ({ shelf, title: x.title, frames: x.frames || [x, ...items.filter(y => y.title === x.title + ' answer')].map(y => (y.sweep ? { f: y.f, sweep: true } : { f: y.f })) }))
})
