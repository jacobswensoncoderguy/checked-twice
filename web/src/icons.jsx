/* Jake's own icons (Dec 13: "my own custom icons made for everything", sticker style, Figma "Redesign (Dec 13)").
   Every icon in the app comes from here. A sticker SVG in ./stickers/<name>.svg replaces the stand-in outline
   of the same name; until a file is there, the outline shows, so swapping the set is a matter of dropping files in. */
import { Mail as LMail, Hourglass as LHourglass, Settings as LSettings, RotateCcw as LRotateCcw, Puzzle as LPz, Headphones as LHp, BookOpen as LBk, Dumbbell as LDumbbell, Droplet as LDroplet, CreditCard as LCreditCard, Watch as LWatch, ArrowDownWideNarrow as LArrowDownWideNarrow, BarChart3 as LBarChart3, Bell as LBell, Cake as LCake, Camera as LCamera, Check as LCheck, ChevronDown as LChevronDown, ChevronLeft as LChevronLeft, ChevronRight as LChevronRight, CircleDollarSign as LCircleDollarSign, CircleHelp as LCircleHelp, CircleUser as LCircleUser, ClipboardList as LClipboardList, Clock as LClock, Copy as LCopy, Ellipsis as LEllipsis, Eye as LEye, FileText as LFileText, Flag as LFlag, Footprints as LFootprints, Gift as LGift, Heart as LHeart, House as LHouse, ImagePlus as LImagePlus, Images as LImages, Info as LInfo, Lightbulb as LLightbulb, Link2 as LLink2, List as LList, Lock as LLock, MapPin as LMapPin, MessageSquarePlus as LMessageSquarePlus, PawPrint as LPawPrint, PenLine as LPenLine, Plus as LPlus, Receipt as LReceipt, Ribbon as LRibbon, Ruler as LRuler, Search as LSearch, Share as LShare, Share2 as LShare2, Shirt as LShirt, ShoppingBag as LShoppingBag, SlidersHorizontal as LSlidersHorizontal, Star as LStar, Tag as LTag, Trash2 as LTrash2, TreePine as LTreePine, TrendingDown as LTrendingDown, Undo2 as LUndo2, Users as LUsers, X as LX } from 'lucide-react'
const RAW = import.meta.glob('./stickers/*.svg', { query: '?raw', import: 'default', eager: true })
/* ct.js draws the Your lists page in plain HTML with the same stickers. */
window.ctSvg = n => RAW['./stickers/' + n + '.svg'] || ''
const mk = (n, Fb) => { const raw = RAW['./stickers/' + n + '.svg']
  const C = raw ? ({ size, className, style }) => <span aria-hidden="true" className={'stk' + (className ? ' ' + className : '')} style={size ? { width: size, height: size, ...style } : style} dangerouslySetInnerHTML={{ __html: raw }} /> : Fb
  return C }
export const Mail = mk('mail', LMail)
export const X = mk('close', LX), Plus = mk('plus', LPlus), Link2 = mk('link', LLink2), Camera = mk('camera', LCamera), Gift = mk('gift', LGift)
export const ClipboardList = mk('review', LClipboardList), Star = mk('star', LStar), Search = mk('search', LSearch), Lightbulb = mk('sparkle', LLightbulb)
export const ImagePlus = mk('photos', LImagePlus), Images = mk('photos', LImages), ChevronDown = mk('down', LChevronDown), ChevronRight = mk('right', LChevronRight)
export const ChevronLeft = mk('back', LChevronLeft), Check = mk('check', LCheck), Users = mk('friends', LUsers), Undo2 = mk('restart', LUndo2), Trash2 = mk('trash', LTrash2)
export const Tag = mk('tag', LTag), SlidersHorizontal = mk('eye', LSlidersHorizontal), ShoppingBag = mk('bag', LShoppingBag), Shirt = mk('shirt', LShirt)
export const Share2 = mk('share', LShare2), Share = mk('share', LShare), Receipt = mk('receipt', LReceipt), PenLine = mk('pencil', LPenLine), MessageSquarePlus = mk('feedback', LMessageSquarePlus)
export const List = mk('lists', LList), Info = mk('info', LInfo), House = mk('homescreen', LHouse), Footprints = mk('shoe', LFootprints), FileText = mk('notes', LFileText)
export const CircleHelp = mk('tour', LCircleHelp), Cake = mk('cake', LCake), BarChart3 = mk('activity', LBarChart3), ArrowDownWideNarrow = mk('sort', LArrowDownWideNarrow)
export const Hidden = mk('hidden', LEye), Copy = mk('copy', LCopy), Bell = mk('bell', LBell), Hourglass = mk('hourglass', LHourglass), Bulb = mk('bulb', LLightbulb), Gear = mk('gear', LSettings), Refresh = mk('restart', LRotateCcw), Lock = mk('lock', LLock), Eye = mk('eye', LEye), More = mk('more', LEllipsis), Heart = mk('heart', LHeart)
export const Tree = mk('tree', LTreePine), Santa = mk('santa', LGift), Elephant = mk('elephant', LPawPrint), Later = mk('later', LClock), NoPrice = mk('noprice', LCircleDollarSign)
export const Pants = mk('pants', LRuler), Bow = mk('bow', LRibbon), PriceDrop = mk('price-drop', LTrendingDown), Pin = mk('pin', LMapPin), Account = mk('account', LCircleUser), Flag = mk('tour', LFlag)
export const Puzzle = mk('puzzle', LPz), Headphones = mk('headphones', LHp), BookOpen = mk('books', LBk), Shoe = mk('sneaker', LFootprints)
/* no drawing for these yet, so they keep the outline */
export const Droplet = mk('lotion', LDroplet), Dumbbell = mk('dumbbell', LDumbbell), Watch = mk('watch', LWatch), CreditCard = mk('giftcard', LCreditCard)
/* the product drawings (Figma CT/p-*) and the big gift on the home card */
export const PROD = Object.fromEntries(['books', 'headphones', 'paint', 'puzzle', 'skateboard', 'sketchbook', 'slippers', 'sneaker'].map(n => [n, mk(n, LGift)]))
export const HeroGift = mk('hero-gift', LGift)
