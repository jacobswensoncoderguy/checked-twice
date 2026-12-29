// node scripts/board-app-test.mjs : builds the Board app and clicks through it in headless Chrome at iPhone size.
// Its answers come from the database code on a local copy (scripts/board-test.sh). It has no way to reach the real board.
// SHOT=file.png saves a picture of the tab named in TAB (Create, Library, Play or Schedule).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { TURNS } from '../web/src/board/sets.js';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const root = new URL('..', import.meta.url).pathname, tmp = mkdtempSync(join(tmpdir(), 'board-')), run = (c, a, o = {}) => execFileSync(c, a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...o });
const chrome = process.env.CHROME || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
try {
  run('sh', ['scripts/board-test.sh'], { env: { ...process.env, APP: join(tmp, 'state.json') } });
  if (!existsSync(join(root, 'web/node_modules'))) run('npm', ['ci', '--silent'], { cwd: join(root, 'web') });
  run('npx', ['vite', 'build', '--mode', 'board'], { cwd: join(root, 'web') });
  const state = readFileSync(join(tmp, 'state.json'), 'utf8').trim().replace(/</g, '\\u003c');
  const same = JSON.parse(readFileSync(join(tmp, 'state.json'), 'utf8')).board_art, key = x => x.shelf + '/' + x.title;
  console.log((JSON.stringify(same.map(key)) === JSON.stringify(TURNS.map(key)) ? 'PASS' : 'FAIL') + ' the database and the Library hold the same pictures');
  /* runs inside the page, before the app */
  const fake = `const S=${state}, out=[], calls=[]; const say=(ok,w)=>out.push((ok?'PASS ':'FAIL ')+w);
addEventListener('error',e=>say(false,'error: '+e.message)); addEventListener('unhandledrejection',e=>say(false,'error: '+e.reason));
window.__sb={auth:{getSession:async()=>({data:{session:{}}})},rpc:async(n,a)=>{calls.push([n,a]);return{data:n==='board'?(a.p_do==='lib'?S.lib:S.board):S[n],error:null}},functions:{invoke:async(n,o)=>{calls.push([n,o.body]);return{data:o.body.do==='begin'?{till:'t',ago:9}:{ok:true,forced:false},error:null}}}};`;
  const steps = `const wait=ms=>new Promise(r=>setTimeout(r,ms)), $=s=>[...document.querySelectorAll(s)], btn=t=>$('button').find(b=>b.textContent.trim()===t);
addEventListener('load',async()=>{ try{ await wait(300); say(!!$('nav button').length,'the app opens for the owner');
 const nav=async t=>{$('nav button').find(b=>b.textContent===t).click(); await wait(100)}, seg=async t=>{$('.seg button').find(b=>b.textContent===t).click(); await wait(100)}, fits=w=>say(document.documentElement.scrollWidth<=innerWidth,w+' fits the width of the phone'), title=()=>$('h1')[0]?.textContent;
 for(const [t,parts] of [['Create',['Draw','Words']],['Library',['Pictures','Messages']],['Play',[]],['Schedule',[]]]){ await nav(t); say(title()===t,t+' opens'); fits(t); for(const x of parts){ await seg(x); say($('.seg button[aria-pressed=true]')[0].textContent===x,t+' > '+x+' opens'); fits(t+' > '+x); } }
 /* every row of Schedule and every game with its own screen opens, and the back button returns to the list */
 for(const [t,sel,pages] of [['Schedule','.go',['Your messages','Lineup','Feeds','Borders and pictures','Quiet hours']],['Play','.game',['Pick someone','Countdown','Flip to a song']]]){ await nav(t); for(const x of pages){ $(sel).find(b=>b.querySelector('b').textContent===x).click(); await wait(100); say(title()===x&&$('main')[0].textContent.length>x.length+10,x+' opens'); fits(x); $('[aria-label^="Back to"]')[0].click(); await wait(150); say(title()===t,x+' goes back to '+t); } }
 await nav('Schedule'); say(document.documentElement.scrollHeight<=innerHeight,'Schedule fits on one screen'); say($('select[aria-label="Put up a new message"]').length===1&&$('select[aria-label="Board model"]').length===1,'the message pace and board model are on the list');
 $('.go').find(b=>b.querySelector('b').textContent==='Feeds').click(); await wait(100); $('.switch[aria-label=Facts]')[0].click(); await wait(100); say(calls.some(c=>c[0]==='board_feeds'&&c[1].p.id==='facts'&&c[1].p.on===true),'a switch turns a feed on');
 btn('Choose').click(); await wait(100); say(title()==='Pictures in the mix'&&$('.design').length===8,'the pictures in the mix open'); fits('Pictures in the mix'); btn('Arcade \u00b7 8').click(); await wait(100); $('.design').find(b=>b.textContent==='Big air').click(); await wait(100); say(calls.some(c=>c[0]==='board_art'&&c[1].p.title==='Big air'&&c[1].p.on===false),'one picture can be left out'); $('[aria-label="Back to Feeds"]')[0].click(); await wait(150); say(title()==='Feeds','and back goes to Feeds');
 btn('Mute').click(); await wait(50); $('[aria-label="Mute for 30 minutes"]')[0].click(); await wait(100); say(calls.some(c=>c[0]==='board'&&c[1].p_do==='pause'&&c[1].p.minutes===30),'Mute asks for how long and sends it');
 await nav('Library'); await seg('Pictures'); btn('Story').click(); await wait(100); $('.design').find(b=>/^Dominoes/.test(b.textContent)).click(); await wait(100); say(/Board 1 of 2/.test(document.body.textContent),'a story shows its boards in the draft'); btn('Send').click(); await wait(200); const st=calls.find(c=>c[0]==='board_story'&&c[1].p.frames); say(st&&st[1].p.title==='Dominoes'&&st[1].p.frames.length===2&&st[1].p.frames[1].sweep===true&&st[1].p.frames.every(x=>/^([^|]{22}[|]){5}[^|]{22}$/.test(x.f)),'Send plays the whole story');
 await nav('Create');
 const box=$('textarea')[0]; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(box,'Taco night at 6'); box.dispatchEvent(new Event('input',{bubbles:true})); await wait(100);
 say(!!btn('Send'),'typing makes a draft'); btn('Send')?.click(); await wait(200);
 const sent=calls.find(c=>c[0]==='board'&&c[1].p_do==='text'); say(/TACO NIGHT AT 6/.test(sent?.[1].p.f),'Send sends what was typed');
 await nav('Play'); $('.game').find(b=>b.querySelector('b').textContent==='Flip to a song').click(); await wait(100); btn('My own song').click(); await wait(50); $('button').find(b=>b.className==='ink full'&&b.textContent==='Play').click(); await wait(300);
 const did=()=>calls.filter(c=>c[0]==='song').map(c=>c[1].do).join(); say(did()==='begin'&&!!btn('Stop')&&/5\\d seconds/.test(document.body.textContent),'the song waits for the tiles to rest'); btn('Stop').click(); await wait(100); say(did()==='begin,end'&&$('button').some(b=>b.className==='ink full'&&b.textContent==='Play'),'cancel lets the other messages go on');
 $('nav button').find(b=>b.textContent===${JSON.stringify(process.env.TAB || 'Create')}).click(); await wait(100);
 }catch(e){say(false,'stopped: '+e.message)} parent.postMessage(out.join('\\n'),'*'); });`;
  const page = readFileSync(join(root, 'web/dist-board/board.html'), 'utf8').replace('<script src="supabase.js"></script>', '').replace(/<link[^>]*fonts\.g[^>]*>/g, '').replace('<head>', () => `<head><script>${fake}${steps}</script>`);
  writeFileSync(join(tmp, 'board.html'), page);
  /* Chrome won't make a window this narrow, so the app sits in a frame the size of an iPhone */
  writeFileSync(join(tmp, 'phone.html'), `<body style="margin:0"><iframe src="board.html" style="border:0;width:390px;height:844px"></iframe><script>addEventListener('message',e=>{const p=document.createElement('pre');p.id='result';p.hidden=true;p.textContent=e.data;document.body.append(p)})</script>`);
  const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--host-resolver-rules=MAP * ~NOTFOUND', '--user-data-dir=' + join(tmp, 'c'), '--window-size=500,900', '--virtual-time-budget=12000'];
  const dom = run(chrome, [...args, '--dump-dom', 'file://' + join(tmp, 'phone.html')]);
  if (process.env.SHOT) run(chrome, [...args, '--screenshot=' + process.env.SHOT, 'file://' + join(tmp, 'phone.html')]);
  const r = dom.match(/<pre id="result"[^>]*>([^<]*)</)?.[1] || 'FAIL the app never finished loading';
  console.log(r); process.exitCode = /FAIL/.test(r) ? 1 : 0;
} catch (e) { console.log('FAIL', e.stderr || e.message); process.exitCode = 1; } finally { rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); }
