/* Checked Twice: sign-in, households and saving, on Supabase.
   The page script calls window.claude.use('db' | 'user' | 'sample'); this file answers those calls.
   Only the public (publishable) key is here. Row level security on the server decides what each person can read or change. */
(()=>{
'use strict';
const SB_URL='https://jqnjkipqkijndesrhnxe.supabase.co';
const SB_KEY='sb_publishable_okQLpELx9FL4XGLVeP31PA_g--76o6H';
const sb=supabase.createClient(SB_URL,SB_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'pkce'}});
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const HK='ct-household',IK='ct-invite';
let USER=null,HID=null,HH=[],ROLE='manager',AI=null;

/* ---------- invite link: keep the token until sign-in is done ---------- */
(()=>{const u=new URL(location.href),t=u.searchParams.get('invite');
 if(t&&/^[0-9a-f]{20,80}$/i.test(t)){try{sessionStorage.setItem(IK,t);localStorage.setItem(IK,t)}catch(e){}}
 if(t){u.searchParams.delete('invite');history.replaceState(null,'',u.pathname+(u.search||'')+u.hash)}})();
const pendingInvite=()=>{try{return sessionStorage.getItem(IK)||localStorage.getItem(IK)}catch(e){return null}};
const clearInvite=()=>{try{sessionStorage.removeItem(IK);localStorage.removeItem(IK)}catch(e){}};

/* ---------- sign-in screen ---------- */
function gate(html){let g=$('#ctg');if(!g){g=document.createElement('div');g.id='ctg';g.className='ctg';document.body.append(g)}g.innerHTML=`<div class="ctp"><span class="logo ctl" aria-hidden="true"></span>${html}</div>`;g.hidden=false;return g}
function ungate(){const g=$('#ctg');if(g)g.hidden=true}
function signInScreen(msg,mode){
 const inv=pendingInvite();mode=mode||(inv?'up':'in');const up=mode==='up';
 const g=gate(`<h1>Checked Twice</h1><p class="m">${inv?'You were invited to help with a gift list. ':''}${up?'Make an account with your email and a password.':'Sign in with your email and password.'}</p>
 <form id="ctE" novalidate><label>Email<input id="ctEm" type="email" inputmode="email" autocomplete="${up?'username':'email'}" required maxlength="200"></label>
 <label>Password<input id="ctPw" type="password" autocomplete="${up?'new-password':'current-password'}" required minlength="8" maxlength="72"></label>
 <button class="btn" type="submit">${up?'Make my account':'Sign in'}</button><p class="err" role="alert" id="ctEr">${esc(msg||'')}</p></form>
 <p class="m">${up?'Already have an account?':'New here?'} <button type="button" class="lnk" id="ctSw">${up?'Sign in':'Make an account'}</button></p>
 ${up?'':'<p class="m">Forgot your password? Ask whoever runs your list to remove you, then make a new account from a fresh invite link.</p>'}`);
 const f=g.querySelector('#ctE'),em=g.querySelector('#ctEm'),pw=g.querySelector('#ctPw');let last='';try{last=localStorage.getItem('ct-email')||''}catch(e){}em.value=last;
 g.querySelector('#ctSw').onclick=()=>signInScreen('',up?'in':'up');
 f.addEventListener('submit',async e=>{e.preventDefault();const v=em.value.trim().toLowerCase(),p=pw.value,er=g.querySelector('#ctEr');
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)){er.textContent='Enter your email address.';return}
  if(p.length<8){er.textContent='Use a password of at least 8 characters.';return}
  const b=f.querySelector('button[type=submit]');b.disabled=true;er.textContent='';
  try{localStorage.setItem('ct-email',v)}catch(e){}
  if(up){
   const {data,error}=await sb.auth.signUp({email:v,password:p});b.disabled=false;
   if(error){er.textContent=/registered|exists/i.test(error.message)?'That email already has an account. Tap Sign in below.':/password/i.test(error.message)?'That password won\'t work: '+error.message:'Couldn\'t make the account: '+error.message;return}
   if(!data.session){er.textContent='Your account was made, but this list still needs email confirmation switched off before you can get in. Ask whoever runs it.';return}
  }else{
   const {error}=await sb.auth.signInWithPassword({email:v,password:p});b.disabled=false;
   if(error){er.textContent=/invalid/i.test(error.message)?'That email and password don\'t match. Check them, or make an account.':/confirm/i.test(error.message)?'This account still needs email confirmation switched off. Ask whoever runs the list.':'Couldn\'t sign in: '+error.message;return}
  }
  /* onAuthStateChange carries on from here */})}

/* ---------- households ---------- */
async function loadHouseholds(){
 const {data,error}=await sb.from('household_members').select('household_id,role,households(name)').eq('user_id',USER.id);
 if(error)throw error;
 HH=(data||[]).map(r=>({id:r.household_id,role:r.role,name:r.households?.name||'Gift list'}));return HH}
async function pickHousehold(){
 const inv=pendingInvite();let joined=null,invErr='';
 if(inv){const {data,error}=await sb.rpc('accept_invite',{p_token:inv});clearInvite();
  if(error)invErr=/different email/i.test(error.message)?'That invite was sent to a different email address. Sign out and sign in with the invited email, or ask for a new invite.':'That invite link has already been used or has expired. Ask for a new one.';
  else joined=data}
 await loadHouseholds();
 if(!HH.length){const {data,error}=await sb.rpc('create_household',{p_name:'Our family'});if(error)throw error;await loadHouseholds();HID=data}
 let saved=null;try{saved=localStorage.getItem(HK)}catch(e){}
 HID=joined&&HH.some(h=>h.id===joined)?joined:HH.some(h=>h.id===HID)?HID:HH.some(h=>h.id===saved)?saved:HH[0].id;
 try{localStorage.setItem(HK,HID)}catch(e){}
 ROLE=HH.find(h=>h.id===HID)?.role||'manager';
 if(joined)note('You joined '+(HH.find(h=>h.id===joined)?.name||'the list')+'.');
 if(invErr)note(invErr)}
function note(t){const n=document.createElement('div');n.className='ctn';n.setAttribute('role','status');n.textContent=t;document.body.append(n);setTimeout(()=>n.remove(),9000)}

/* ---------- data: profile (people and tax) ---------- */
const errOf=e=>{const m=String(e&&(e.message||e.msg)||e||'');const x=new Error(m);x.code=/fetch|network|Failed to|timeout|ECONN|5\d\d/i.test(m)?'unavailable':/JWT|token|session/i.test(m)?'session_expired':'failed';return x};
const cache={tax:null,people:[],items:new Map(),mine:new Set()};
let MEM=[],MEMOK=false;/* other members of this list: {id,email,phones[]}; MEMOK once loaded */
const busy={prof:0,items:0};
/* One row per person. The server sends only the people this account may see:
   ones it added, and ones that are neither "only for me" nor hidden from it. */
const rowP=r=>({...(r.data||{}),id:r.id,pv:!!r.is_private,hf:r.hidden_from||[],hs:r.hides||{},by:r.created_by});
async function fetchProfile(){
 const [h,p]=await Promise.all([sb.from('households').select('profile,name').eq('id',HID).single(),sb.from('people').select('id,data,is_private,hides,hidden_from,created_by').eq('household_id',HID)]);
 if(h.error)throw errOf(h.error);if(p.error)throw errOf(p.error);
 cache.tax=h.data.profile?.tax??null;cache.people=(p.data||[]).map(rowP).sort((a,b)=>(a.ord??0)-(b.ord??0));
 const hh=HH.find(x=>x.id===HID);if(hh)hh.name=h.data.name||hh.name;
 return merged()}
function merged(){return{v:2,people:cache.people.map(({hs,ord,...p})=>p),tax:cache.tax}}
/* Hides to send: the ones picked, plus ones other members set (only they or the owner can take those off). */
/* Jake (Dec 9): only the member who set a hide can take it off. The list owner can once that member has left the list. */
const locked=hs=>Object.entries(hs||{}).filter(([u,by])=>by!==USER.id&&!(ROLE==='owner'&&MEMOK&&!MEM.some(m=>m.id===by))).map(([u])=>u);
function hideMap(hf,hs){const o={};for(const u of [...(hf||[]),...locked(hs)])o[u]=true;return o}
/* Key order differs between what was sent and what the database hands back, so compare with sorted keys. */
const canon=v=>Array.isArray(v)?'['+v.map(canon).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+canon(v[k])).join(',')+'}':JSON.stringify(v);
const pdata=({id,pv,hf,hs,by,...r},i)=>({...r,ord:i});
async function writeProfile(d){
 const people=Array.isArray(d?.people)?d.people:[],was=new Map(cache.people.map(p=>[p.id,p]));
 busy.prof++;
 try{
  for(const [i,p] of people.entries()){const o=was.get(p.id),data=pdata(p,i),hf=[...new Set(p.hf||[])];
   if(!o){const {error}=await sb.from('people').insert({household_id:HID,id:p.id,data,is_private:!!p.pv,hides:hideMap(hf,{})});if(error)throw errOf(error);continue}
   const ch={};if(canon(pdata(o,o.ord??i))!==canon(data))ch.data=data;
   if(!!o.pv!==!!p.pv&&o.by===USER.id)ch.is_private=!!p.pv;
   if(canon([...o.hf].sort())!==canon([...hf].sort()))ch.hides=hideMap(hf,o.hs);
   if(Object.keys(ch).length){const {error}=await sb.from('people').update(ch).eq('household_id',HID).eq('id',p.id);if(error)throw errOf(error)}}
  const keep=new Set(people.map(p=>p.id));
  for(const id of was.keys())if(!keep.has(id)){const {data:gone,error}=await sb.from('people').delete().eq('household_id',HID).eq('id',id).select('id');if(error)throw errOf(error);
   if(!gone?.length)note('Someone else hid '+(was.get(id).name||'that person')+', so only they or the list owner can remove them.')}
  if((d?.tax??null)!==cache.tax){const {error}=await sb.from('households').update({profile:{v:2,tax:d?.tax??null}}).eq('id',HID);if(error)throw errOf(error)}
  await fetchProfile();
 }finally{busy.prof--}}

/* ---------- members, for linking a person on the list to someone's account ---------- */
async function loadMembers(){
 const [m,i]=await Promise.all([sb.from('household_members').select('user_id,display_name,role').eq('household_id',HID),sb.from('invites').select('accepted_by,email,phone').eq('household_id',HID).not('accepted_by','is',null)]);
 if(m.error)return MEM;MEMOK=true;
 const ph={};for(const r of (i.data||[])){if(r.phone)(ph[r.accepted_by]=ph[r.accepted_by]||[]).push(r.phone)}
 MEM=(m.data||[]).filter(r=>r.user_id!==USER.id).map(r=>({id:r.user_id,email:String(r.display_name||''),role:r.role,phones:ph[r.user_id]||[]}));
 return MEM}
/* A short name for a member: the person linked to them on this list, or the start of their email. */
function memberName(uid){const p=cache.people.find(x=>x.member===uid);if(p)return p.name;const m=MEM.find(x=>x.id===uid);return m?(m.email.split('@')[0]||'a member'):'a member'}

/* ---------- data: items ---------- */
async function fetchItems(){
 const {data,error}=await sb.from('items').select('id,data,is_private,created_by,hides,hidden_from').eq('household_id',HID);
 if(error)throw errOf(error);
 cache.items=new Map();cache.mine=new Set();
 for(const r of data||[]){cache.items.set(r.id,{...(r.data||{}),pv:!!r.is_private,hx:r.hidden_from||[],hs:r.hides||{},mine:r.created_by===USER.id});if(r.created_by===USER.id)cache.mine.add(r.id)}
 return cache.items}
async function writeItem(id,d){
 busy.items++;
 try{
  if(d===null){const {error}=await sb.from('items').delete().eq('household_id',HID).eq('id',id);if(error)throw errOf(error);cache.items.delete(id);return}
  const {pv,mine,hx,hs,...data}=d,old=cache.items.get(id);
  const exists=!!old,isMine=!exists||cache.mine.has(id);
  const row={household_id:HID,id,data};
  /* Only the member who added a present chooses who sees it; the server refuses anyone else. */
  if(isMine){row.is_private=!!pv;row.hides=hideMap(Array.isArray(hx)?hx:[],old?.hs)}
  if(JSON.stringify(data).length>190000)throw Object.assign(new Error('too big'),{code:'quota_exceeded'});
  const {error}=await sb.from('items').upsert(row,{onConflict:'household_id,id'});
  if(error)throw errOf(error);
  cache.items.set(id,{...data,pv:isMine?row.is_private:!!old?.pv,hx:isMine?Object.keys(row.hides):old?.hx||[],hs:old?.hs||{},mine:isMine});if(!exists)cache.mine.add(id)
 }finally{busy.items--}}

/* ---------- live updates ---------- */
const subs={prof:new Set(),items:new Set()};let chan=null;const tm={};
function later(kind,fn,ms=350){clearTimeout(tm[kind]);tm[kind]=setTimeout(async()=>{if(busy[kind==='items'?'items':'prof']){later(kind,fn,500);return}try{await fn()}catch(e){}},ms)}
const emitProf=()=>{const d=merged();for(const s of subs.prof)s.cb({exists:true,data:()=>JSON.parse(JSON.stringify(d)),metadata:{fromCache:false}})};
const emitItems=()=>{const docs=[...cache.items].map(([id,d])=>({id,data:()=>JSON.parse(JSON.stringify(d))}));for(const s of subs.items)s.cb({docs,metadata:{fromCache:false}})};
const refetchProf=()=>later('prof',async()=>{await fetchProfile();emitProf()});
const refetchItems=()=>later('items',async()=>{await fetchItems();emitItems()});
function live(){if(chan)return;
 chan=sb.channel('hh-'+HID)
  .on('postgres_changes',{event:'*',schema:'public',table:'items',filter:'household_id=eq.'+HID},refetchItems)
  .on('postgres_changes',{event:'*',schema:'public',table:'households',filter:'id=eq.'+HID},()=>{refetchProf();refetchItems()})
  /* A change to a person can change which presents this account sees. */
  .on('postgres_changes',{event:'*',schema:'public',table:'people',filter:'household_id=eq.'+HID},()=>{refetchProf();refetchItems()})
  .subscribe();
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){refetchProf();refetchItems()}})}

/* ---------- receipts (storage bucket "receipts", one folder per household) ---------- */
const rcName=key=>key.replace(/[^\w.-]/g,'_')+'.jpg';
/* A receipt for one present opens for whoever can see that present. A receipt that lists several presents
   could show one someone isn't meant to see, so it stays in the uploader's own folder. */
async function rcSet(key,d){const id=key.split('.')[0],it=cache.items.get(id),folder=(it&&it.pv)||d.own?USER.id:'shared';
 const blob=await (await fetch(d.img)).blob();
 const {error}=await sb.storage.from('receipts').upload(`${HID}/${folder}/${rcName(key)}`,blob,{upsert:true,contentType:blob.type||'image/jpeg'});if(error)throw errOf(error)}
async function rcGet(key){for(const folder of ['shared',USER.id]){const {data,error}=await sb.storage.from('receipts').download(`${HID}/${folder}/${rcName(key)}`);
  if(!error&&data){const img=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(data)});return{exists:true,data:()=>({img})}}}
 return{exists:false,data:()=>null}}

/* ---------- the db object the page expects ---------- */
function docRef(path){
 if(/\/rc\/[^/]+$/.test(path)){const key=path.split('/').pop();return{path,set:d=>rcSet(key,d),get:()=>rcGet(key),delete:async()=>{}}}
 if(/\/items\/[^/]+$/.test(path)){const id=path.split('/').pop();return{path,set:d=>writeItem(id,d),delete:()=>writeItem(id,null),get:async()=>({exists:cache.items.has(id),data:()=>cache.items.get(id)})}}
 return{path,set:d=>writeProfile(d),delete:async()=>{},get:async()=>({exists:true,data:()=>merged()}),
  collection:name=>({path:path+'/'+name,doc:id=>docRef(path+'/'+name+'/'+id),onSnapshot:(cb,err)=>{if(name!=='items')return()=>{};const s={cb,err};subs.items.add(s);fetchItems().then(emitItems,err);live();return()=>subs.items.delete(s)}}),
  onSnapshot:(cb,err)=>{const s={cb,err};subs.prof.add(s);fetchProfile().then(emitProf,err);live();return()=>subs.prof.delete(s)}}}
const DB={doc:docRef};

/* ---------- Claude: photo reading and Find best price, through the "ai" edge function ---------- */
/* Photos go up at about 1,000 px, which reads labels fine and costs less; a re-read (strong) sends full size. */
async function shrinkImg(file,big){
 const max=big?1568:1000;let bmp;try{bmp=await createImageBitmap(file)}catch(e){throw Object.assign(new Error('bad image'),{code:'image_rejected'})}
 const k=Math.min(1,max/Math.max(bmp.width,bmp.height)),c=document.createElement('canvas');c.width=Math.round(bmp.width*k);c.height=Math.round(bmp.height*k);
 c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);const u=c.toDataURL('image/jpeg',0.85);return{media_type:'image/jpeg',data:u.slice(u.indexOf(',')+1)}}
async function callAI(body,signal){
 const {data:s}=await sb.auth.getSession();const tok=s?.session?.access_token;if(!tok)throw Object.assign(new Error('signed out'),{code:'session_expired'});
 let r;try{r=await fetch(SB_URL+'/functions/v1/ai',{method:'POST',signal,headers:{'Content-Type':'application/json',apikey:SB_KEY,Authorization:'Bearer '+tok},body:JSON.stringify(body)})}
 catch(e){throw Object.assign(new Error('network'),{code:e&&e.name==='AbortError'?'cancelled':'unavailable'})}
 let j=null;try{j=await r.json()}catch(e){}
 if(!r.ok||!j||j.error){const c=j&&j.error||'failed';if(c==='sampling_disabled')AI=null;throw Object.assign(new Error(c),{code:c})}
 return j.result}
const SAMPLE={
 limits:async()=>({images:{maxCount:5,mediaTypes:['image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif']}}),
 read:async({text,images,hint,strong,people,forced,def,signal})=>{const imgs=images?await Promise.all([...images].slice(0,5).map(f=>shrinkImg(f,strong===true))):undefined;
  return callAI({mode:'read',text:text||undefined,images:imgs,hint:hint||'',strong:strong===true,people:people||[],forced:forced||'',def:def||''},signal)},
 best:facts=>callAI({mode:'best',facts}),
 price:(facts,fresh)=>callAI({mode:'price',facts,fresh:fresh===true})};
async function aiStatus(){try{const r=await fetch(SB_URL+'/functions/v1/ai',{method:'POST',headers:{'Content-Type':'application/json',apikey:SB_KEY},body:JSON.stringify({mode:'status'})});const j=await r.json();return !!(j&&j.ok)}catch(e){return false}}

/* ---------- household panel ---------- */
const shareUrl=()=>location.origin+location.pathname;
function sheet(html){let s=$('#cth');if(!s){s=document.createElement('div');s.id='cth';s.className='shs';s.addEventListener('click',e=>{if(e.target===s||e.target.closest('[data-cthx]'))s.hidden=true});document.body.append(s)}
 s.innerHTML=`<div class="shp" role="dialog" aria-modal="true" aria-labelledby="cthT"><button type="button" class="shx" data-cthx aria-label="Close">&#10005;</button>${html}</div>`;s.hidden=false;return s}
async function household(){
 const s=sheet('<h2 id="cthT">Household</h2><p class="m">Loading…</p>');
 const [m,inv]=await Promise.all([sb.from('household_members').select('user_id,role,display_name').eq('household_id',HID),sb.from('invites').select('id,email,phone,expires_at,accepted_at').eq('household_id',HID).is('accepted_at',null)]);
 const hh=HH.find(h=>h.id===HID)||{name:'Gift list'},owner=ROLE==='owner',people=merged().people;
 const lk=uid=>{const p=people.find(x=>x.member===uid);return p?' <span class="m">is '+esc(p.name)+' on this list</span>':''};
 const mem=(m.data||[]).map(r=>`<li><span>${esc(r.display_name||'Someone')}${r.user_id===USER.id?' (you)':lk(r.user_id)} <span class="m">${r.role==='owner'?'owner':'can edit'}</span></span>${owner&&r.user_id!==USER.id?`<button type="button" class="lnk" data-rm="${esc(r.user_id)}">Remove</button>`:''}</li>`).join('');
 const pend=(inv.data||[]).filter(i=>new Date(i.expires_at)>new Date()).map(i=>`<li><span>Invite ${i.email?'for '+esc(i.email):i.phone?'for '+esc(i.phone):'link'} <span class="m">unused, ends ${esc(new Date(i.expires_at).toLocaleDateString())}</span></span><button type="button" class="lnk" data-cancel="${esc(i.id)}">Cancel</button></li>`).join('');
 await loadMembers();
 s.querySelector('.shp').innerHTML=`<button type="button" class="shx" data-cthx aria-label="Close">&#10005;</button>
 <h2 id="cthT">${esc(hh.name)}</h2>
 <h3>Who can see and edit this list</h3><ul class="ctul">${mem}${pend}</ul>
 <h3>Invite someone to help</h3><p class="m">They open the link, make an account with their email and a password, and see the same list. Presents and people you mark Only for my eyes stay hidden from them. Adding their mobile number or email helps the app tell you when someone you add to the list is them.</p>
 <form id="ctIv" class="ctrow" style="flex-wrap:wrap"><input id="ctIvP" type="tel" inputmode="tel" maxlength="20" placeholder="Their mobile number (optional)" aria-label="Their mobile number" autocomplete="off"><input id="ctIvE" type="email" inputmode="email" maxlength="200" placeholder="Their email (optional)" aria-label="Their email"><button class="shc" type="submit">Make invite link</button></form>
 <div id="ctIvOut"></div>
 <p class="m"><button type="button" class="lnk" data-ct="who">Who sees what</button> · <button type="button" class="lnk" data-ct="lists">Your lists</button></p>
 <h3>Account</h3><p class="m">Signed in as ${esc(USER.email||'')}</p>
 <div class="shr"><button type="button" id="ctOut">Sign out</button></div>
 ${!owner?'<p class="m"><button type="button" class="lnk" id="ctLeave">Leave this list</button></p>':''}`;
 s.querySelector('#ctIv').onsubmit=async e=>{e.preventDefault();const em=s.querySelector('#ctIvE').value.trim().toLowerCase(),out=s.querySelector('#ctIvOut');
  if(em&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)){out.innerHTML='<p class="err">That email doesn\'t look right.</p>';return}
  const pr=s.querySelector('#ctIvP').value.trim(),ph=pr?(pr.startsWith('+')?'+':'')+pr.replace(/\D/g,''):'';
  if(ph&&!/^\+?[0-9]{7,15}$/.test(ph)){out.innerHTML='<p class="err">That mobile number doesn\'t look right.</p>';return}
  const {data,error}=await sb.from('invites').insert({household_id:HID,email:em||null,phone:ph||null,role:'manager',created_by:USER.id}).select('token').single();
  if(error){out.innerHTML='<p class="err">Couldn\'t make the invite. Try again.</p>';return}
  const link=shareUrl()+'?invite='+data.token,msg='Help me keep our Christmas gift list on Checked Twice. Open this link and make an account with your email and a password: '+link;
  out.innerHTML=`<div class="shu"><input readonly value="${esc(link)}" aria-label="Invite link"><button type="button" class="shc" id="ctCp">Copy</button></div>
  <div class="shr"><button type="button" id="ctSh">More…</button><a href="sms:${esc(ph)}${/iPhone|iPad|Macintosh/.test(navigator.userAgent)?'&':'?'}body=${encodeURIComponent(msg)}">Text</a><a href="mailto:${esc(em)}?subject=${encodeURIComponent('Our gift list')}&body=${encodeURIComponent(msg)}">Email</a></div>
  <p class="m">The link works once and ends in 14 days.${em?' Only '+esc(em)+' can use it.':' Anyone who has it can join, so send it only to the person you mean.'}</p>`;
  out.querySelector('#ctCp').onclick=async()=>{try{await navigator.clipboard.writeText(link);note('Link copied.')}catch(x){out.querySelector('input').select()}};
  out.querySelector('#ctSh').hidden=!navigator.share;out.querySelector('#ctSh').onclick=()=>navigator.share({title:'Our gift list',text:msg}).catch(()=>{})};
 s.querySelectorAll('[data-rm]').forEach(b=>b.onclick=async()=>{if(!confirm('Remove this person from the list? They will no longer see it.'))return;const {error}=await sb.from('household_members').delete().eq('household_id',HID).eq('user_id',b.dataset.rm);note(error?'Couldn\'t remove them.':'Removed.');household()});
 s.querySelectorAll('[data-cancel]').forEach(b=>b.onclick=async()=>{await sb.from('invites').delete().eq('id',b.dataset.cancel);household()});
 s.querySelector('#ctOut').onclick=async()=>{await sb.auth.signOut();try{localStorage.removeItem(HK)}catch(e){}location.reload()};
 const lv=s.querySelector('#ctLeave');if(lv)lv.onclick=async()=>{if(!confirm('Leave this list? You will need a new invite to come back.'))return;const {error}=await sb.from('household_members').delete().eq('household_id',HID).eq('user_id',USER.id);if(error){note('Couldn\'t leave it.');return}try{localStorage.removeItem(HK)}catch(e){}location.reload()}}

/* Lists: each has its own members, invites, people and presents. An invite opens only its own list. */
function lists(){const cur=HH.find(h=>h.id===HID)||{name:'Gift list'};
 const s=sheet(`<h2 id="cthT">Your lists</h2>
 <ul class="ctul">${HH.map(h=>`<li><span>${esc(h.name)}${h.id===HID?' <span class="m">open now</span>':''}</span>${h.id===HID?'':`<button type="button" class="lnk" data-sw="${esc(h.id)}">Open</button>`}</li>`).join('')}</ul>
 <h3>Rename "${esc(cur.name)}"</h3><form id="ctRn" class="ctrow"><input id="ctRnI" maxlength="60" value="${esc(cur.name)}" aria-label="List name"><button class="shc" type="submit">Rename</button></form>
 <h3>+ New list</h3><p class="m">A new list starts empty, with only you on it. Invite people to it from Household and sharing.</p>
 <form id="ctNw" class="ctrow"><input id="ctNwI" maxlength="60" placeholder="e.g. Extended family" aria-label="New list name"><button class="shc" type="submit">Start it</button></form><p class="err" id="ctLe" role="alert"></p>`);
 s.querySelectorAll('[data-sw]').forEach(b=>b.onclick=()=>{try{localStorage.setItem(HK,b.dataset.sw)}catch(e){}location.reload()});
 s.querySelector('#ctRn').onsubmit=async e=>{e.preventDefault();const n=s.querySelector('#ctRnI').value.trim().slice(0,60);if(!n)return;const {error}=await sb.from('households').update({name:n}).eq('id',HID);if(error){s.querySelector('#ctLe').textContent='Couldn\'t rename it.';return}cur.name=n;note('Renamed.');lists();emitProf()};
 s.querySelector('#ctNw').onsubmit=async e=>{e.preventDefault();const n=s.querySelector('#ctNwI').value.trim().slice(0,60);if(!n){s.querySelector('#ctNwI').focus();return}
  const {data,error}=await sb.rpc('create_household',{p_name:n});if(error){s.querySelector('#ctLe').textContent=/10|limit/i.test(error.message||'')?'You can have up to 10 lists.':'Couldn\'t start a new list. Try again.';return}try{localStorage.setItem(HK,data)}catch(e){}location.reload()}}

/* Who sees what on this list, from this account's view. Hides other members set from you never reach this device. */
async function whoSees(){const s=sheet('<h2 id="cthT">Who sees what</h2><p class="m">Loading…</p>');await loadMembers();await fetchProfile();
 const people=cache.people;
 const ppl=people.map(p=>`<li><span>${esc(p.name)}${hideLine(p)}</span>${picker(p,'data-vis="'+esc(p.id)+'"')}</li>`).join('');
 const pm=Object.fromEntries(people.map(p=>[p.id,p.name])),its=[...cache.items.values()].filter(it=>it.mine&&!it.gone&&(it.pv||(it.hx||[]).length));
 const itl=its.map(it=>`<li><span>${esc(it.name)} <span class="m">for ${esc((it.for||[]).map(x=>pm[x]).filter(Boolean).join(', ')||'no one yet')}</span></span><span class="m">${it.pv?'Only me':'Hidden from '+esc(it.hx.map(memberName).join(', '))}</span></li>`).join('');
 s.querySelector('.shp').innerHTML=`<button type="button" class="shx" data-cthx aria-label="Close">&#10005;</button><h2 id="cthT">Who sees what</h2>
 <p class="m">Everyone on this list sees each person and present unless it says otherwise here. A person you link to someone's account is always hidden from that account. Only the member who hid something, or the list owner, can unhide it, and the people it's hidden from never see it, its presents, its receipts or its cost in any total.</p>
 <h3>People</h3>${ppl?`<ul class="ctul">${ppl}</ul>`:'<p class="m">No people yet.</p>'}
 <h3>Presents you hid</h3>${itl?`<ul class="ctul">${itl}</ul>`:'<p class="m">None. To hide one present, open Edit details on it and use Who can see this present.</p>'}`;
 s.querySelectorAll('[data-vis]').forEach(c=>c.onchange=()=>setVis(c.dataset.vis,pick(c.value)).then(()=>whoSees()))}
/* The one hide picker, used here and in the person form: Everyone / Hidden from [member] / Only me.
   "Only me" is for the member who added the row. Hides other members set stay (see locked). */
const visOf=p=>{if(p.pv)return'eyes';const h=(p.hf||[]).find(u=>!locked(p.hs).includes(u));return h?'hide:'+h:'all'};
const pick=v=>v==='eyes'?{pv:true,hf:[]}:v.startsWith('hide:')?{pv:false,hf:[v.slice(5)]}:{pv:false,hf:[]};
function picker(p,attr){const v=visOf(p),mine=!p.by||p.by===USER.id,o=(val,t,dis)=>`<option value="${val}"${v===val?' selected':''}${dis?' disabled':''}>${t}</option>`;
 return`<select class="ctvs" ${attr} aria-label="Who can see ${esc(p.name||'this')}">${o('all',locked(p.hs).length?'Everyone else':'Everyone')}${MEM.map(m=>o('hide:'+m.id,'Hidden from '+esc(memberName(m.id)))).join('')}${o('eyes','Only me',!mine)}</select>`}
function hideLine(p){const o=locked(p.hs);return o.length?` <span class="m">also hidden from ${esc(o.map(memberName).join(', '))} by another member</span>`:''}

/* A new version of the app: reload when nothing is being edited, otherwise say so. */
const BUILD=document.querySelector('meta[name="ct-build"]')?.content||'';let NEWV=false;
async function checkBuild(){if(!BUILD||NEWV)return;try{const t=await (await fetch(location.pathname+'?v='+Date.now(),{cache:'no-store'})).text(),m=t.match(/<meta name="ct-build" content="([^"]+)"/);
 if(!m||m[1]===BUILD)return;NEWV=true;const editing=busy.items||busy.prof||!$('#ov')?.hidden||/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName||'');
 if(!editing)location.reload();else note('A new version of Checked Twice is ready. It loads the next time you open the app.')}catch(e){}}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkBuild();else if(NEWV&&!busy.items&&!busy.prof)location.reload()});setTimeout(checkBuild,4000);
async function setVis(pid,v){
 await fetchProfile();const d=merged(),p=d.people.find(x=>x.id===pid);if(!p)return;
 if(!!p.pv===v.pv&&canon(p.hf||[])===canon(v.hf))return;
 p.pv=v.pv;p.hf=v.hf;
 try{await writeProfile(d)}catch(e){note(/unhide|only for me/i.test(e.message)?e.message:'Couldn\'t change that. Try again.');await fetchProfile();emitProf();return}
 await fetchItems();emitItems();emitProf();
 note(v.pv?`${p.name} and their presents are now only for your eyes.`:v.hf.length?`${p.name} and their presents are now hidden from ${memberName(v.hf[0])}. Everyone else on the list still sees them.`:`${p.name} is shared with the list.`)}

/* ---------- public surface for the page ---------- */
let ok;const ready=new Promise(r=>ok=r);
window.CT={ready,household,me:()=>USER&&USER.id,members:loadMembers,mem:()=>MEM,memberName,
 othersOf:pid=>locked(cache.people.find(p=>p.id===pid)?.hs),
 hidChanged:async()=>{await fetchItems();emitItems()},
 where:()=>{const hh=HH.find(h=>h.id===HID),n=(hh&&hh.name)||'your list';return{h:'Shared list: '+n,m:'Saved online, so it\'s on any device you sign in on. Everyone on this list sees and edits the presents, except anything hidden from them or marked Only for my eyes.'}}};
window.claude={use:async k=>{await ready;
 if(k==='user')return{id:async()=>USER.id+'.'+HID,can:async()=>true};
 if(k==='db')return DB;
 if(k==='sample')return AI;
 return null}};

async function start(session){
 USER=session.user;ungate();
 try{await pickHousehold()}catch(e){gate(`<h1>Checked Twice</h1><p>Couldn't open your list: ${esc(e.message||e)}.</p><button class="btn" onclick="location.reload()">Try again</button> <button class="btn ghost" id="ctSo">Sign out</button>`);$('#ctSo').onclick=async()=>{await sb.auth.signOut();location.reload()};return}
 AI=await aiStatus()?SAMPLE:null;
 loadMembers().catch(()=>{});
 ok()}
let started=false;
sb.auth.onAuthStateChange((ev,session)=>{
 if(session&&!started){started=true;setTimeout(()=>start(session),0)}
 else if(!session&&started&&ev==='SIGNED_OUT'){location.reload()}});
sb.auth.getSession().then(({data})=>{if(!data.session&&!started)signInScreen()});
document.addEventListener('click',e=>{const t=e.target.closest&&e.target.closest('[data-ct]');if(!t)return;e.preventDefault();({hh:household,lists,who:whoSees})[t.dataset.ct]?.()});
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
})();
