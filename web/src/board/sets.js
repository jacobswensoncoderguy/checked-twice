/* Year-round messages. Anything personal or for one occasion lives in the database, not here: this file is public. */
import { compose } from './grid.js'
const say = edge => ([title, text = title]) => { const c = compose(text, edge); return { title, f: c.f, n: c.n } }
const art = (title, f, n) => ({ title, f, n })
/* drawn for the large board only; the small one shows a greeting */
const card = (title, f) => art(title, f, 'rgrgrgrgrgrgrgr|MERRY CHRISTMAS|rgrgrgrgrgrgrgr')
/* drawn for the large board only; the small one shows the title */
const draw = (title, f) => art(title, f, compose(title, '').n)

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
    draw('Composition', 'rrrrrrrkwwwwwwkwwwwwww|rrrrrrrkwwwwwwkwwwwwww|rrrrrrrkwwwwwwkkkkkkkk|kkkkkkkkkkkkkkkwwwwwww|bbbkwwwwwwwwwwkyyyyyyy|bbbkwwwwwwwwwwkyyyyyyy'),
    draw('Safety in numbers 1', '                      |  r  rrrr             |  rrrrrkrr       y yy |  rrrrrr         yyyky|  r  rrrr        y yy |                      '),
    draw('Safety in numbers 2', '             y yy yyy | r  rrrr  y yy  y yy  | rrrrrkrr  yy y yy yyy| rrrrrr   yyy yy  y yy| r  rrrr   y yy yyy   |            yy  y yy  '),
    draw('Safety in numbers 3', '         yyyyyyy    yy|rr  r  yyyyyyyyyy  yyy|rrrrr yyykyyyyyyyyyyy |rrrrr    yyyyyyyyyyyy |rr  r  yyyyyyyyyy  yyy|         yyyyyyy    yy')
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
