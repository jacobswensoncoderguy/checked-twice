/* Checked Twice: sign-in, households and saving, on Supabase.
   The page script calls window.claude.use('db' | 'user' | 'sample'); this file answers those calls.
   Only the public (publishable) key is here. Row level security on the server decides what each person can read or change. */
(()=>{
'use strict';
const SB_URL='https://jqnjkipqkijndesrhnxe.supabase.co';
const SB_KEY='sb_publishable_okQLpELx9FL4XGLVeP31PA_g--76o6H';
/* A password reset link comes back with ?code=... (or an error) to the same browser that asked for it. Read it before the client tidies the address. */
const RL=(()=>{const q=new URLSearchParams(location.search+'&'+location.hash.slice(1));let t=0;try{t=+localStorage.getItem('ct-reset')||0}catch(e){}
 const asked=t&&Date.now()-t<36e5;return{on:asked&&q.has('code'),bad:asked&&(q.has('error_code')||q.has('error'))}})();
const sb=supabase.createClient(SB_URL,SB_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'pkce'}});
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const HK='ct-household',IK='ct-invite';
let USER=null,HID=null,HH=[],ROLE='manager',AI=null;
/* Jake (Dec 18): "Add Canada". Price searches and store lookups use the account's country: the one picked at sign-up or in
   Household, else a guess from the phone's time zone, else the United States. */
const CA_TZ=/^America\/(Toronto|Montreal|Vancouver|Edmonton|Winnipeg|Regina|Halifax|St_Johns|Moncton|Glace_Bay|Goose_Bay|Whitehorse|Dawson|Dawson_Creek|Yellowknife|Iqaluit|Rankin_Inlet|Cambridge_Bay|Swift_Current|Creston|Fort_Nelson|Atikokan|Blanc-Sablon|Inuvik|Resolute|Nipigon|Thunder_Bay|Rainy_River|Pangnirtung)$/;
const tzCC=()=>{try{return CA_TZ.test(Intl.DateTimeFormat().resolvedOptions().timeZone||'')?'ca':'us'}catch(e){return 'us'}};
const CC=window.ctCC=()=>{const c=USER&&USER.user_metadata&&USER.user_metadata.country;return c==='ca'||c==='us'?c:tzCC()};
const zipW=()=>CC()==='ca'?'postal code':'ZIP code';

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
 <p class="m" style="margin-top:-4px"><button type="button" class="lnk" id="ctShw">Show password</button></p>
 ${up?`<label>Country<select id="ctCc"><option value="us"${tzCC()==='us'?' selected':''}>United States</option><option value="ca"${tzCC()==='ca'?' selected':''}>Canada</option></select></label>`:''}
 <button class="btn" type="submit">${up?'Make my account':'Sign in'}</button><p class="err" role="alert" id="ctEr">${esc(msg||'')}</p></form>
 <p class="m">${up?'Already have an account?':'New here?'} <button type="button" class="lnk" id="ctSw">${up?'Sign in':'Make an account'}</button></p>
 ${up?'':'<p class="m"><button type="button" class="lnk" id="ctFg">Forgot your password?</button></p>'}`);
 const f=g.querySelector('#ctE'),em=g.querySelector('#ctEm'),pw=g.querySelector('#ctPw');let last='';try{last=localStorage.getItem('ct-email')||''}catch(e){}em.value=last;
 g.querySelector('#ctSw').onclick=()=>signInScreen('',up?'in':'up');
 /* Show password (testers, Dec 24) */g.querySelector('#ctShw').onclick=e=>{const v=pw.type==='password';pw.type=v?'text':'password';e.currentTarget.textContent=v?'Hide password':'Show password'};if(!up)g.querySelector('#ctFg').onclick=()=>forgotScreen(em.value.trim());
 f.addEventListener('submit',async e=>{e.preventDefault();const v=em.value.trim().toLowerCase(),p=pw.value,er=g.querySelector('#ctEr');
  const no=(el,t)=>{er.textContent=t;el.setAttribute('aria-invalid','true');el.focus();el.oninput=()=>{el.removeAttribute('aria-invalid');er.textContent=''}};
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))return no(em,'Type your whole email address, like name@gmail.com.');
  if(p.length<8)return no(pw,'Your password needs at least 8 characters. Add a few more.');
  const b=f.querySelector('button[type=submit]');b.disabled=true;er.textContent='';
  try{localStorage.setItem('ct-email',v)}catch(e){}
  if(up){
   const {data,error}=await sb.auth.signUp({email:v,password:p,options:{data:{country:g.querySelector('#ctCc').value==='ca'?'ca':'us'}}});b.disabled=false;
   if(error){const m=error.message||'';if(/registered|exists/i.test(m))return no(em,'That email already has an account. Tap Sign in below, or use another email.');if(/weak|pwned|password/i.test(m))return no(pw,'That password is too easy to guess. Use a longer one with a mix of words and numbers.');er.textContent=/rate|too many/i.test(m)?'Too many tries in a row. Wait a minute, then try again.':oops(error,'make the account');return}
   if(!data.session){er.textContent='Your account was made, but this list still needs email confirmation switched off before you can get in. Ask whoever runs it.';return}
  }else{
   const {error}=await sb.auth.signInWithPassword({email:v,password:p});b.disabled=false;
   if(error){const m=error.message||'';if(/invalid/i.test(m))return no(pw,'That email and password don\'t match. Check the email for typos and type the password again, or tap Make an account if you\'re new.');er.textContent=/confirm/i.test(m)?'This account still needs email confirmation switched off. Ask whoever runs the list.':/rate|too many/i.test(m)?'Too many tries in a row. Wait a minute, then try again.':oops(error,'sign in');return}
  }
  /* onAuthStateChange carries on from here */})}

function badField(er,el,t){er.textContent=t;el.setAttribute('aria-invalid','true');el.focus();el.oninput=()=>{el.removeAttribute('aria-invalid');er.textContent=''}}
/* Reset email needs an email sender (SMTP) on the Supabase project. Until one is set up the link only reaches the Supabase team,
   so the screen says so instead of promising an email (Dec 12). Once a sender is set up, make MAIL true; the real flow below is ready (previews turn it on with ?mail). */
const MAIL=window.CT_MAIL===true;
function forgotScreen(v){
 if(!MAIL){gate(`<h1>Reset your password</h1><p class="m">Password reset by email isn't set up yet, so we can't send you a link. For now, the only way back in is the password you made. Tap Show password on the sign-in page to check what you type.</p>
 <p class="m"><button type="button" class="lnk" id="ctBk">Back to sign in</button></p>`).querySelector('#ctBk').onclick=()=>signInScreen('','in');return}
 const g=gate(`<h1>Reset your password</h1><p class="m">Type the email you sign in with. We'll email you a link to set a new password. Open it on this phone, in this browser.</p>
 <form id="ctF" novalidate><label>Email<input id="ctEm" type="email" inputmode="email" autocomplete="email" required maxlength="200"></label>
 <button class="btn" type="submit">Email me a link</button><p class="err" role="alert" id="ctEr"></p></form>
 <p class="m"><button type="button" class="lnk" id="ctBk">Back to sign in</button></p>`);
 const f=g.querySelector('#ctF'),em=g.querySelector('#ctEm'),er=g.querySelector('#ctEr');em.value=v||'';
 g.querySelector('#ctBk').onclick=()=>signInScreen('','in');
 f.addEventListener('submit',async e=>{e.preventDefault();const v=em.value.trim().toLowerCase();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))return badField(er,em,'Type your whole email address, like name@gmail.com.');
  const b=f.querySelector('button');b.disabled=true;er.textContent='';
  try{localStorage.setItem('ct-reset',String(Date.now()));localStorage.setItem('ct-email',v)}catch(e){}
  const {error}=await sb.auth.resetPasswordForEmail(v,{redirectTo:location.origin+location.pathname});b.disabled=false;
  if(error){const m=(error.code||'')+' '+(error.message||'');
   er.textContent=/not_authorized|not authorized/i.test(m)?'This list can\'t send email yet, so the link didn\'t go out. Ask whoever runs your list to help you get back in.':/rate|too many|429/i.test(m)?'Too many tries in a row. Wait a few minutes, then try again.':oops(error,'send the link');return}
  gate(`<h1>Check your email</h1><p class="m">If ${esc(v)} has an account, a link to set a new password is on its way. Open it on this phone, in this browser. If it isn't there in a few minutes, look in spam.</p>
  <p class="m"><button type="button" class="lnk" id="ctBk">Back to sign in</button></p>`).querySelector('#ctBk').onclick=()=>signInScreen('','in')})}
function newPwScreen(session){
 const g=gate(`<h1>Set a new password</h1><p class="m">Pick a new password for ${esc(session.user?.email||'your account')}.</p>
 <form id="ctN" novalidate><label>New password<input id="ctP1" type="password" autocomplete="new-password" required minlength="8" maxlength="72"></label>
 <label>Type it again<input id="ctP2" type="password" autocomplete="new-password" required minlength="8" maxlength="72"></label>
 <button class="btn" type="submit">Save my new password</button><p class="err" role="alert" id="ctEr"></p></form>`);
 const f=g.querySelector('#ctN'),p1=g.querySelector('#ctP1'),p2=g.querySelector('#ctP2'),er=g.querySelector('#ctEr');p1.focus();
 f.addEventListener('submit',async e=>{e.preventDefault();
  if(p1.value.length<8)return badField(er,p1,'Your password needs at least 8 characters. Add a few more.');
  if(p2.value!==p1.value)return badField(er,p2,'The two passwords don\'t match. Type the same one in both boxes.');
  const b=f.querySelector('button');b.disabled=true;er.textContent='';
  const {error}=await sb.auth.updateUser({password:p1.value});b.disabled=false;
  if(error){const m=(error.code||'')+' '+(error.message||'');
   if(/same_password|different from the old/i.test(m))return badField(er,p1,'That\'s your old password. Pick a new one.');
   if(/weak|pwned/i.test(m))return badField(er,p1,'That password is too easy to guess. Use a longer one with a mix of words and numbers.');
   er.textContent=/session|expired|jwt/i.test(m)?'This reset link has run out. Go back and ask for a new one.':oops(error,'save your password');return}
  try{localStorage.removeItem('ct-reset')}catch(e){}
  started=true;start(session);setTimeout(()=>note('Your new password is saved.'),400)})}

/* ---------- households ---------- */
async function loadHouseholds(){
 const {data,error}=await sb.from('household_members').select('household_id,role,kind,households(name,kind,archived,bday_for,look,occasion,created_at)').eq('user_id',USER.id);
 if(error)throw error;
 /* a birthday list is hidden from its birthday person by the server (Dec 16), so it comes back with no list: leave it out */
 HH=(data||[]).filter(r=>r.households).map(r=>({id:r.household_id,role:r.role,me:r.kind||'parent',lk:r.households.kind||'family',arch:!!r.households.archived,name:r.households.name||'Gift list',bf:r.households.bday_for||'',look:r.households.look||'',occ:occOf(r.households)}));return HH}
/* The occasion a list belongs to (Jake, Dec 18: groups under one occasion). One set by whoever runs the list, else Christmas of the year it was made (one made after Christmas counts toward the next); a birthday list has none until one is set. */
function occOf(h){if(h.occasion)return h.occasion;if(h.bday_for)return'';const d=new Date(h.created_at||Date.now());return'Christmas '+(d.getFullYear()+(d.getMonth()===11&&d.getDate()>25?1:0))}
const cur=()=>HH.find(h=>h.id===HID)||{name:'Gift list',me:'parent',lk:'family',arch:false};
/* Runs the list (invites, settings): a Parent on a Family list, the organizer on a Friends or gift exchange list. The server checks the same. */
const runs=()=>{const h=cur();return h.lk==='family'?h.me==='parent':ROLE==='owner'};
async function pickHousehold(){
 const inv=pendingInvite();let joined=null,invErr='';
 if(inv){const {data,error}=await sb.rpc('accept_invite',{p_token:inv});clearInvite();
  if(error)invErr=/different email/i.test(error.message)?'That invite was sent to a different email address. Sign out and sign in with the invited email, or ask for a new invite.':'That invite link has already been used or has expired. Ask whoever sent it for a new link.';
  else joined=data}
 await loadHouseholds();
 /* a brand-new account has no list yet: close the opening screen now so the setup questions show (it otherwise waits up to 10 s) */
 if(!HH.length){window.ctSplash?.(false);await setupList(true);await loadHouseholds();try{HID=localStorage.getItem(HK)}catch(e){}}
 let saved=null;try{saved=localStorage.getItem(HK)}catch(e){}
 HID=joined&&HH.some(h=>h.id===joined)?joined:HH.some(h=>h.id===HID)?HID:HH.some(h=>h.id===saved)?saved:(HH.find(h=>!h.arch)||HH[0]).id;
 try{localStorage.setItem(HK,HID)}catch(e){}
 ROLE=HH.find(h=>h.id===HID)?.role||'manager';
 if(joined)note('You joined '+(HH.find(h=>h.id===joined)?.name||'the list')+'.');
 if(invErr)note(invErr,1)}
function note(t,help){const n=document.createElement('div');n.className='ctn';n.setAttribute('role',help?'alert':'status');n.textContent=t;if(help&&window.ctOops?.can()){const b=document.createElement('button');b.className='lnk';b.textContent='Still stuck? Tell us';b.onclick=()=>{n.remove();window.ctOops.tell(t)};n.append(' ',b)}document.body.append(n);setTimeout(()=>n.remove(),help?14000:9000)}
/* every error says what went wrong and how to fix it, in the same words as the app (oops.jsx) */
const oops=(e,w)=>window.ctOops?window.ctOops.say(e instanceof Error&&e.code?e:errOf(e),w):'Couldn\'t '+w+'. Check your connection, then try again.',bad=(e,w)=>note(oops(e,w),1);

/* ---------- data: profile (people and tax) ---------- */
const errOf=e=>{const m=String(e&&(e.message||e.msg)||e||'');const x=new Error(m);x.code=/fetch|network|Failed to|timeout|ECONN|5\d\d/i.test(m)?'unavailable':/JWT|token|session/i.test(m)?'session_expired':/row-level security|permission denied|archived|not allowed|only for me|unhide/i.test(m)?'refused':'failed';if(e&&e.code==='P0001')x.why=m;return x};
const cache={tax:null,ex:null,people:[],names:[],items:new Map(),mine:new Set()};
let MEM=[],MEMOK=false;/* other members of this list: {id,email,phones[]}; MEMOK once loaded */
const busy={prof:0,items:0};
/* One row per person. The server sends only the people this account may see:
   ones it added, and ones that are neither "only for me" nor hidden from it. */
/* Who can see a present (Dec 23): vs 'list' (the list's usual rule), 'all' (every member) or 'some' (only st); ad = 18+. */
const seeOf=r=>({vs:['all','some'].includes(r.vis)?r.vis:'list',st:Array.isArray(r.shown_to)?r.shown_to:[],ad:!!r.adult,...(r.adult&&r.adult_by?{adb:r.adult_by}:{})});
const seeRow=v=>({vis:['all','some'].includes(v.vs)?v.vs:'list',shown_to:Array.isArray(v.st)?v.st.filter(x=>typeof x==='string'):[],adult:!!v.ad});
const rowP=r=>({...(r.data||{}),id:r.id,pv:!!r.is_private,hf:r.hidden_from||[],hs:r.hides||{},by:r.created_by});
async function fetchProfile(){
 const [h,p]=await Promise.all([sb.from('households').select('profile,name,kind,archived,bday_for,look,bday_user').eq('id',HID).single(),sb.from('people').select('id,data,is_private,hides,hidden_from,created_by').eq('household_id',HID)]);
 if(h.error)throw errOf(h.error);if(p.error)throw errOf(p.error);
 cache.tax=h.data.profile?.tax??null;cache.ex=h.data.profile?.exchange||null;cache.people=(p.data||[]).map(rowP).sort((a,b)=>(a.ord??0)-(b.ord??0));
 const hh=HH.find(x=>x.id===HID);if(hh){hh.name=h.data.name||hh.name;if(h.data.kind)hh.lk=h.data.kind;hh.arch=!!h.data.archived;hh.bf=h.data.bday_for||'';hh.look=h.data.look||'';hh.bu=!!h.data.bday_user}
 if(hh&&hh.bf&&hh.look)document.documentElement.dataset.look=hh.look;else delete document.documentElement.dataset.look;
 /* Names the people rows don't show: for a Child, or anyone on a Friends list, everyone else; for everyone, their own
    entry (My wishes, Dec 9). Names only (list_names: no sizes, notes or presents), and they can't be changed from here. */
 cache.names=[];const hx=cur();{const {data}=await sb.rpc('list_names',{p_household:HID});
  const have=new Set(cache.people.map(p=>p.id));cache.names=(data||[]).filter(n=>!have.has(n.id)).map(n=>({id:n.id,name:n.name,grp:hx.lk==='family'?'family':'friends',...(n.me?{member:USER.id}:{}),...(n.me&&n.pic?{pic:n.pic}:{})}))}
 return merged()}
/* a birthday list shows only the birthday person (Jake, Dec 16): everyone else's rows stay, for the names on the presents they add, but are not shown or saved over */
const shown=p=>!cur()?.bf||p.id===cur().bf;
function merged(){return{v:2,people:[...cache.people.filter(shown).map(({hs,ord,...p})=>p),...cache.names.filter(shown)],tax:cache.tax}}
const nameOnly=id=>cache.names.some(n=>n.id===id);
/* Hides to send: the ones picked, plus ones other members set (only they or the owner can take those off). */
/* Jake (Dec 9): only the member who set a hide can take it off. The list owner can once that member has left the list. */
const locked=hs=>Object.entries(hs||{}).filter(([u,by])=>by!==USER.id&&!(ROLE==='owner'&&MEMOK&&!MEM.some(m=>m.id===by))).map(([u])=>u);
function hideMap(hf,hs){const o={};for(const u of [...(hf||[]),...locked(hs)])o[u]=true;return o}
/* Key order differs between what was sent and what the database hands back, so compare with sorted keys. */
const canon=v=>Array.isArray(v)?'['+v.map(canon).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+canon(v[k])).join(',')+'}':JSON.stringify(v);
const pdata=({id,pv,hf,hs,by,...r},i)=>({...r,ord:i});
async function writeProfile(d){await PK;
 const people=Array.isArray(d?.people)?d.people:[],was=new Map(cache.people.filter(shown).map(p=>[p.id,p]));
 busy.prof++;
 try{
  let ro=false;
  for(const [i,p] of people.entries()){if(nameOnly(p.id)){const n0=cache.names.find(n=>n.id===p.id);/* your own picture (Dec 16): your own row is hidden from you, so it goes through set_my_pic */if(n0.member===USER.id&&(p.pic||'')!==(n0.pic||'')){const {error}=await sb.rpc('set_my_pic',{p_household:HID,p_pic:p.pic||null});if(error)throw errOf(error)}ro=ro||p.name!==cache.names.find(n=>n.id===p.id).name||!!(p.age||p.note||Object.values(p.sizes||{}).some(Boolean));continue}
   const o=was.get(p.id),data=pdata(p,i),hf=[...new Set(p.hf||[])];
   if(!o){const {error}=await sb.from('people').insert({household_id:HID,id:p.id,data,is_private:!!p.pv,hides:hideMap(hf,{})});if(error)throw errOf(error);continue}
   const ch={};if(canon(pdata(o,o.ord??i))!==canon(data))ch.data=data;
   if(!!o.pv!==!!p.pv&&o.by===USER.id)ch.is_private=!!p.pv;
   if(canon([...o.hf].sort())!==canon([...hf].sort()))ch.hides=hideMap(hf,o.hs);
   if(Object.keys(ch).length){const {error}=await sb.from('people').update(ch).eq('household_id',HID).eq('id',p.id);if(error)throw errOf(error)}}
  const keep=new Set(people.map(p=>p.id));
  for(const id of was.keys())if(!keep.has(id)){const {data:gone,error}=await sb.from('people').delete().eq('household_id',HID).eq('id',id).select('id');if(error)throw errOf(error);
   if(!gone?.length)note('Someone else hid '+(was.get(id).name||'that person')+', so only they or the list owner can remove them.')}
  if(ro)note('Only a parent or the list organizer can change someone\'s details.');
  if((d?.tax??null)!==cache.tax){const {error}=await sb.from('households').update({profile:{v:2,tax:d?.tax??null,...(cache.ex?{exchange:cache.ex}:{})}}).eq('id',HID);if(error)throw errOf(error)}
  await fetchProfile();
 }finally{busy.prof--}}

/* ---------- members, for linking a person on the list to someone's account ---------- */
async function loadMembers(){
 const [m,i]=await Promise.all([sb.from('household_members').select('user_id,display_name,role,kind').eq('household_id',HID),sb.from('invites').select('accepted_by,email,phone').eq('household_id',HID).not('accepted_by','is',null)]);
 if(m.error)return MEM;MEMOK=true;
 const ph={};for(const r of (i.data||[])){if(r.phone)(ph[r.accepted_by]=ph[r.accepted_by]||[]).push(r.phone)}
 MEM=(m.data||[]).filter(r=>r.user_id!==USER.id).map(r=>({id:r.user_id,email:String(r.display_name||''),role:r.role,kind:r.kind==='child'?'child':'parent',phones:ph[r.user_id]||[]}));
 return MEM}
/* A short name for a member: the person linked to them on this list, or the start of their email. */
/* A member's name for people to read, never a raw username (Jake, Dec 18): their own person on the list, else the person whose name starts their email (kimlee -> Kim), else the first word of the email, capitalized (jane.doe -> Jane). */
const nameByEmail=(pp,e)=>{const u=String(e||'').split('@')[0].toLowerCase().replace(/[^a-z]/g,''),k=s=>String(s||'').toLowerCase().replace(/[^a-z]/g,'');return pp.filter(x=>!x.member&&k(x.name).length>=3&&u.startsWith(k(x.name))).sort((a,b)=>k(b.name).length-k(a.name).length)[0]?.name||''};
function memberName(uid){const p=cache.people.find(x=>x.member===uid);if(p)return p.name;const m=MEM.find(x=>x.id===uid);if(!m)return'a member';const u=m.email.split('@')[0].toLowerCase(),k=s=>String(s||'').toLowerCase().replace(/[^a-z]/g,'');
 const q=cache.people.filter(x=>!x.member&&k(x.name).length>=3&&u.replace(/[^a-z]/g,'').startsWith(k(x.name))).sort((a,b)=>k(b.name).length-k(a.name).length)[0];if(q)return q.name;
 const w=u.split(/[._\-+0-9]+/).filter(Boolean);return w[0]?w[0][0].toUpperCase()+w[0].slice(1):'a member'}

/* ---------- data: items ---------- */
/* Bought and won't buy on someone else's wish (Dec 9: any member's, not only a child's) go on a copy (id "w~" + the
   wish's id), so the wisher never sees them. The server shows the copy to everyone who sees the wish, except the wisher. */
const WP='w~',isPar=()=>{const h=cur();return h.lk==='family'&&h.me==='parent'};let KIDS=new Set();
async function fetchItems(){
 const [{data,error},k]=await Promise.all([sb.from('items').select('id,data,is_private,created_by,hides,hidden_from,vis,shown_to,adult,adult_by').eq('household_id',HID),
  isPar()?sb.from('household_members').select('user_id').eq('household_id',HID).eq('kind','child'):Promise.resolve({data:[]})]);
 if(error)throw errOf(error);
 KIDS=new Set((k.data||[]).map(r=>r.user_id));
 cache.items=new Map();cache.mine=new Set();cache.nobody=new Set();
 for(const r of data||[]){cache.items.set(r.id,{...(r.data||{}),pv:!!r.is_private,hx:r.hidden_from||[],hs:r.hides||{},...seeOf(r),mine:r.created_by===USER.id,cb:r.created_by||''});if(r.created_by===USER.id)cache.mine.add(r.id);else if(!r.created_by)cache.nobody.add(r.id)}
 return cache.items}
/* What the page sees: a child's wish shows bought or won't buy from its copy, and the copy itself stays out of sight
   while the wish is there. A copy whose wish was removed shows on its own, so the purchase isn't lost. */
/* Someone else's wish: added by a child (for a parent), or by anyone for the entry linked to them. On a Friends list, or
   for a child, anything not yours that the list shows you is a wish. A wish is for its wisher alone (Dec 9 review). Checked when shown and saved, so it is never
   decided before the people have loaded. */
function wishy(d){if(!d||d.mine||!d.cb)return false;if(!isPar())return true;if(KIDS.has(d.cb))return true;
 const f=Array.isArray(d.for)?d.for:[];return f.length===1&&[...cache.people,...cache.names].some(p=>p.id===f[0]&&p.member===d.cb)}
function viewItem(id){const d=cache.items.get(id);if(!d)return;const c=!id.startsWith(WP)&&wishy(d)&&cache.items.get(WP+id);if(!c)return d;return{...d,got:c.got||{},d:c.d||'will',gph:c.gph||0,star:c.star===true,tags:Array.isArray(c.tags)?c.tags:[],...(c.bp?{bp:c.bp}:{})}}
const viewIds=()=>[...cache.items.keys()].filter(id=>!(id.startsWith(WP)&&cache.items.has(id.slice(WP.length))));
/* True when nothing the page shows changed on the wish itself (empty and missing count as the same). */
const blank=v=>v==null||v===''||v===0||v===false||(Array.isArray(v)?!v.length:typeof v==='object'&&!Object.keys(v).length);
const sameWish=(a,b)=>[...new Set([...Object.keys(a),...Object.keys(b)])].every(k=>['id','pv','mine','hx','hs','kid','cb','ab','got','d','star','tags','bp'].includes(k)||(blank(a[k])&&blank(b[k]))||canon(a[k])===canon(b[k]));
async function writeItem(id,d){await PK;
 busy.items++;
 try{
  if(d===null){const ids=cache.items.has(WP+id)?[id,WP+id]:[id],was=cache.items.get(id),{data:gone,error}=await sb.from('items').delete().eq('household_id',HID).in('id',ids).select('id');if(error)throw errOf(error);
   /* Dec 9 review: a delete the database refuses removes nothing and returns no error, so say so instead of looking saved. */
   if(!gone?.some(r=>r.id===id)&&cache.items.has(id))throw Object.assign(new Error('refused'),{code:'refused'});for(const r of gone||[])cache.items.delete(r.id);cache.items.delete(id);
   /* Dec 9: the present is gone first, then its photo and its shared receipts (the list allows that once it is gone). */
   if(was)filesGone(id,was);return}
  const {pv,mine,hx,hs,kid,cb,ab,vs,st,ad,adb,...data}=d,old=cache.items.get(id);
  if(wishy(old)&&!id.startsWith(WP)){
   /* Bought, won't buy, the photo of what was bought (gph, Dec 9), Favorite and tags (Dec 9), and a price check (bp, reviewer Dec 18: a member's Find best price on a friend's wish was refused) go on the copy, so the wisher never sees them; anything else (name, price, link) goes on the wish itself. */
   const v=viewItem(id),secret=x=>JSON.stringify([x.got||{},x.d||'will',x.gph||0,x.star===true,x.tags||[],x.bp||null]);
   if(secret(data)!==secret(v)){const c=cache.items.get(WP+id),{pv:_a,mine:_b,hx:_c,hs:_d,kid:_e,cb:_f,...base}=old;
    const cd={...base,...data,wish:id};const {data:up,error}=await sb.from('items').upsert({household_id:HID,id:WP+id,data:cd},{onConflict:'household_id,id'}).select('id');
    /* Someone else already marked this wish, and only they (or a parent) can change their mark. */
    if(error||!up?.length){const e=error?errOf(error):Object.assign(new Error('refused'),{code:'refused'});if(e.code==='refused')e.why='Someone else on this list already marked that wish, so only they can change it.';throw e}
    cache.items.set(WP+id,{...cd,pv:false,hx:c?.hx||old.hx||[],hs:c?.hs||{},mine:!c||!!c.mine,cb:c?.cb||USER.id});if(!c)cache.mine.add(WP+id)}
   data.got=old.got||{};data.d=old.d||'will';data.gph=old.gph;data.star=old.star;data.tags=old.tags;data.bp=old.bp;
   if(sameWish(data,old))return}
  const exists=!!old,isMine=!exists||cache.mine.has(id);
  const row={household_id:HID,id,data};
  /* Only the member who added a present chooses who sees it; the server refuses anyone else. */
  if(isMine){row.is_private=!!pv;row.hides=hideMap(Array.isArray(hx)?hx:[],old?.hs)}
  /* someone else may hide it from more people (Dec 23); only whoever set a hide can take it off, which the server checks */
  else if(Array.isArray(hx)&&hx.some(u=>!(old?.hx||[]).includes(u)))row.hides=hideMap([...new Set([...(old?.hx||[]),...hx])],old?.hs);
  /* Who can see it (Dec 23): the adder sets it; anyone else may only narrow it, which the server checks. */
  const vw=seeRow({vs,st,ad});if(isMine||JSON.stringify(vw)!==JSON.stringify(seeRow(old||{})))Object.assign(row,vw);
  if(JSON.stringify(data).length>190000)throw Object.assign(new Error('too big'),{code:'quota_exceeded'});
  const {error}=await sb.from('items').upsert(row,{onConflict:'household_id,id'});
  if(error)throw errOf(error);
  cache.items.set(id,{...data,pv:isMine?row.is_private:!!old?.pv,hx:row.hides?Object.keys(row.hides):old?.hx||[],hs:row.hides||old?.hs||{},...seeOf(row.vis?{...row,adult_by:row.adult?(old?.ad?old.adb:USER.id):null}:{vis:old?.vs,shown_to:old?.st,adult:old?.ad,adult_by:old?.adb}),mine:isMine,cb:old?old.cb:USER.id});if(!exists){cache.mine.add(id);/* the page drew it before the save; draw it again so its + Photo shows */setTimeout(emitItems,0)}
 }finally{busy.items--}}

/* ---------- live updates ---------- */
const subs={prof:new Set(),items:new Set()};let chan=null;const tm={};
function later(kind,fn,ms=350){clearTimeout(tm[kind]);tm[kind]=setTimeout(async()=>{if(busy[kind==='items'?'items':'prof']){later(kind,fn,500);return}try{await fn()}catch(e){}},ms)}
const emitProf=()=>{const d=merged();for(const s of subs.prof)s.cb({exists:true,data:()=>JSON.parse(JSON.stringify(d)),metadata:{fromCache:false}})};
/* Birthday lists (Jake, Dec 16) are one list for the birthday person: a present someone else added shows their name (ab), for the page only. */
const byOf=d=>{const n=cur()?.bf&&d&&!d.mine&&d.cb?memberName(d.cb):'';return n&&n[0].toUpperCase()+n.slice(1)};
const emitItems=()=>{const docs=viewIds().map(id=>({id,data:()=>{const v=viewItem(id),ab=byOf(v);return JSON.parse(JSON.stringify(ab?{...v,ab}:v))}}));for(const s of subs.items)s.cb({docs,metadata:{fromCache:false}})};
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
/* A receipt photo opens only for the person who saved it (server rule, Dec 24): the photo can show other presents. */
async function rcSet(key,d){const id=key.split('.')[0],it=cache.items.get(id),folder=(it&&it.pv)||d.own?USER.id:'shared';
 const blob=await (await fetch(d.img)).blob();
 const {error}=await sb.storage.from('receipts').upload(`${HID}/${folder}/${rcName(key)}`,blob,{upsert:true,contentType:blob.type||'image/jpeg'});
 if(error){const x=errOf(error);/* a receipt opens and changes only for whoever saved it (Dec 24) */if(x.code==='refused')x.why='Only the person who saved this receipt photo can replace it';throw x}}
const asData=b=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(b)});
async function rcGet(key){for(const folder of ['shared',USER.id]){const {data,error}=await sb.storage.from('receipts').download(`${HID}/${folder}/${rcName(key)}`);
  if(!error&&data){const img=await asData(data);return{exists:true,data:()=>({img})}}}
 /* moved to another person by someone who didn't save it (Dec 24): the saver's receipt for this present is still under its old name, and only they can list it */
 try{const id=key.split('.')[0],{data:ls}=await sb.storage.from('receipts').list(`${HID}/shared`,{search:rcName(id+'.').replace(/\.jpg$/,'')});
  const f=(ls||[]).find(o=>o.name.startsWith(rcName(id+'.').replace(/\.jpg$/,'')));
  if(f){const {data,error}=await sb.storage.from('receipts').download(`${HID}/shared/${f.name}`);if(!error&&data){const img=await asData(data);return{exists:true,data:()=>({img})}}}}catch(e){}
 return{exists:false,data:()=>null}}

/* ---------- present photos (Dec 9): bucket "photos", one per present at <list>/<present id>.jpg, shrunk on the phone first.
   Whoever sees the present sees its photo; whoever may change the present may change or remove it. ---------- */
const phPath=id=>`${HID}/${String(id).replace(/[^\w.~-]/g,'_')}.jpg`;
async function phSet(id,d){const blob=await (await fetch(d.img)).blob();
 const {error}=await sb.storage.from('photos').upload(phPath(id),blob,{upsert:true,contentType:'image/jpeg'});if(error)throw errOf(error)}
async function phGet(id){const {data,error}=await sb.storage.from('photos').download(phPath(id));
 if(error||!data)return{exists:false,data:()=>null};const img=await asData(data);return{exists:true,data:()=>({img})}}
/* After a present is deleted for good: its photo and receipts. A receipt in another member's own folder stays (only they can reach it). */
function filesGone(id,was){const k=Object.keys(was.got||{});sb.storage.from('photos').remove([phPath(id),phPath(WP+id)]).catch(()=>{});
 if(k.length)sb.storage.from('receipts').remove(k.flatMap(x=>['shared',USER.id].map(f=>`${HID}/${f}/${rcName(id+'.'+x)}`))).catch(()=>{})}

/* ---------- Move a present to another of your lists (Jake, Dec 11) ----------
   It goes with its price, bought marks, photo, receipts, category and notes. The people it's for are matched by name on that list,
   and added there when missing. The copy is made first; if this list then won't let you take it off, the copy is taken back. */
async function moveItem(id,toHid,who,fresh){
 const d=viewItem(id),to=HH.find(h=>h.id===toHid)||fresh; // as you see it: on someone else's wish, your bought marks and photo
 if(!d||id.startsWith(WP)||!to||to.arch||toHid===HID)throw Object.assign(new Error('move'),{code:'failed'});
 const {pv,mine,hx,hs,kid,cb,ab,vs,st,ad,adb,...data}=d,key=v=>String(v||'').trim().toLowerCase();
 /* a receipt photo opens only for whoever saved it (Dec 24): if someone else saved one here, only they can carry it to another list, so stop before it's lost */
 {const rk=Object.keys(data.got||{}).filter(k=>data.got[k]?.rc).map(k=>`${HID}/shared/${rcName(id+'.'+k)}`);
  if(rk.length){const {data:os,error}=await sb.rpc('receipts_of_others',{p_names:rk});if(!error&&os?.length)throw Object.assign(new Error('receipt'),{code:'refused',why:'This present has a receipt photo someone else saved. Only they can move it to another list, so the photo goes with it'})}}
 const {data:tp,error:pe}=await sb.from('people').select('id,data').eq('household_id',toHid);if(pe)throw errOf(pe);
 const map={},add=[];let ord=(tp||[]).length+1;
 for(const p of (Array.isArray(who)?who:[])){if(!p||!p.id||!p.name)continue;const hit=(tp||[]).find(r=>key(r.data?.name)===key(p.name));
  if(hit){map[p.id]=hit.id;continue}
  const nid='p'+Date.now().toString(36)+Math.random().toString(36).slice(2,8);map[p.id]=nid;
  add.push({household_id:toHid,id:nid,data:{name:String(p.name).slice(0,40),grp:to.lk==='family'?'family':'friends',ord:ord++,...(p.sizes?{sizes:p.sizes}:{}),...(/^(\d{4}-)?\d\d-\d\d$/.test(p.bd||'')?{bd:p.bd,bl:p.bl||'y'}:{})}})}
 const got={};for(const k of Object.keys(data.got||{}))got[k==='_'?'_':map[k]||k]=data.got[k];
 const row={household_id:toHid,id,data:{...data,for:(data.for||[]).map(x=>map[x]).filter(Boolean), got,lt:'',lb:'',lk:{},ph:data.ph||data.gph||0,gph:0}};if(mine)row.is_private=!!pv;
 /* who can see it moves with it, never wider: 18+ stays, picked people stay where they're on that list too, and everyone becomes the list's usual rule */
 Object.assign(row,seeRow({vs:vs==='all'?'list':vs,st,ad}));
 if(add.length){const {error}=await sb.from('people').insert(add);if(error)throw errOf(error)}
 {const {error}=await sb.from('items').upsert(row,{onConflict:'household_id,id'});if(error)throw errOf(error)}
 /* photo and receipts: copied under the other list's folder (best effort) */
 const safe=x=>String(x).replace(/[^\w.~-]/g,'_');
 const src=data.ph?id:data.gph?WP+id:'';
 if(src)try{const {data:b}=await sb.storage.from('photos').download(phPath(src));if(b)await sb.storage.from('photos').upload(`${toHid}/${safe(id)}.jpg`,b,{upsert:true,contentType:'image/jpeg'})}catch(e){}
 for(const k of Object.keys(data.got||{}))for(const f of ['shared',USER.id]){try{const {data:b}=await sb.storage.from('receipts').download(`${HID}/${f}/${rcName(id+'.'+k)}`);
  if(b)await sb.storage.from('receipts').upload(`${toHid}/${f}/${rcName(id+'.'+(k==='_'?'_':map[k]||k))}`,b,{upsert:true,contentType:b.type||'image/jpeg'})}catch(e){}}
 const {data:gone,error}=await sb.from('items').delete().eq('household_id',HID).in('id',[id,WP+id]).select('id');
 if(error||!gone?.some(r=>r.id===id)){await sb.from('items').delete().eq('household_id',toHid).eq('id',id).then(()=>{},()=>{});throw error?errOf(error):Object.assign(new Error('refused'),{code:'refused'})}
 filesGone(id,d);for(const r of gone)cache.items.delete(r.id);cache.mine.delete(id);emitItems();return to.name}

/* ---------- the db object the page expects ---------- */
function docRef(path){
 if(/\/ph\/[^/]+$/.test(path)){const id=path.split('/').pop();return{path,set:d=>phSet(id,d),get:()=>phGet(id),delete:async()=>{const {error}=await sb.storage.from('photos').remove([phPath(id)]);if(error)throw errOf(error)}}}
 if(/\/rc\/[^/]+$/.test(path)){const key=path.split('/').pop();return{path,set:d=>rcSet(key,d),get:()=>rcGet(key),delete:()=>sb.storage.from('receipts').remove(['shared',USER.id].map(f=>`${HID}/${f}/${rcName(key)}`))}}
 if(/\/items\/[^/]+$/.test(path)){const id=path.split('/').pop();return{path,set:d=>writeItem(id,d),delete:()=>writeItem(id,null),get:async()=>({exists:cache.items.has(id),data:()=>viewItem(id)})}}
 return{path,set:async d=>{await writeProfile(d);emitProf()},/* emit what was saved (Dec 16): a present added right after Add person landed in Assign, because the app still held the people from before */delete:async()=>{},get:async()=>({exists:true,data:()=>merged()}),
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
 let r;try{r=await fetch(SB_URL+'/functions/v1/ai'+(CC()==='ca'?'?cc=ca':''),{method:'POST',signal,headers:{'Content-Type':'application/json',apikey:SB_KEY,Authorization:'Bearer '+tok},body:JSON.stringify(body)})}
 catch(e){throw Object.assign(new Error('network'),{code:e&&e.name==='AbortError'?'cancelled':'unavailable'})}
 let j=null;try{j=await r.json()}catch(e){}
 if(!r.ok||!j||j.error){const c=j&&j.error||'failed';if(c==='sampling_disabled')AI=null;throw Object.assign(new Error(c),{code:c})}
 return j.result}
const SAMPLE={
 limits:async()=>({images:{maxCount:5,mediaTypes:['image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif']}}),
 read:async({text,images,hint,strong,people,forced,def,signal})=>{const imgs=images?await Promise.all([...images].slice(0,5).map(f=>shrinkImg(f,strong===true))):undefined;
  return callAI({mode:'read',text:text||undefined,images:imgs,hint:hint||'',strong:strong===true,people:people||[],forced:forced||'',def:def||''},signal)},
 best:facts=>callAI({mode:'best',facts}),
 price:(facts,fresh)=>callAI({mode:'price',facts,fresh:fresh===true}),
 link:(url,signal)=>callAI({mode:'link',url},signal),
 ideas:(o,signal)=>callAI({mode:'ideas',desc:o.desc,budget:o.budget,age:o.age,have:o.have},signal)};
async function aiStatus(){try{const r=await fetch(SB_URL+'/functions/v1/ai',{method:'POST',headers:{'Content-Type':'application/json',apikey:SB_KEY},body:JSON.stringify({mode:'status'})});const j=await r.json();return !!(j&&j.ok)}catch(e){return false}}

/* ---------- household panel ---------- */
const shareUrl=()=>location.origin+location.pathname;
function sheet(html,lock,pg){let s=$('#cth');if(!s){s=document.createElement('div');s.id='cth';s.addEventListener('click',e=>{if(!s.dataset.lock&&(e.target===s||e.target.closest('[data-cthx]')))s.hidden=true});document.body.append(s)}
 s.className='shs'+(pg?' pg':'');s.dataset.lock=lock?'1':'';s.innerHTML=`<div class="shp" role="dialog" aria-modal="true" aria-labelledby="cthT">${lock||pg?'':'<button type="button" class="shx" data-cthx aria-label="Close">&#10005;</button>'}${html}</div>`;s.scrollTop=0;s.firstChild.scrollTop=0;s.hidden=false;return s}
const X='<button type="button" class="shx" data-cthx aria-label="Close">&#10005;</button>';
/* A mobile number or an email, typed in one box. */
function contact(v){v=String(v||'').trim();if(!v)return{email:null,phone:null,ok:true};
 if(v.includes('@')){const e=v.toLowerCase();return{email:e,phone:null,ok:/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)}}
 const ph=(v.startsWith('+')?'+':'')+v.replace(/\D/g,'');return{email:null,phone:ph,ok:/^\+?[0-9]{7,15}$/.test(ph)}}
const ios=()=>/iPhone|iPad|Macintosh/.test(navigator.userAgent);
const invMsg=(name,link,ex)=>`Join our list "${name}" on Checked Twice.${ex?' It\'s a gift exchange: add your wishes, then draw a name. You only see the wishes of the person you drew.':''} Open this link and make an account with your email and a password: ${link}`;

/* ---------- set up a new list (Jake, Dec 9): Family or Friends, its name, who's on it,
   an optional gift exchange, then one invite per person. Nothing is sent from here: each
   invite opens the phone's own Messages, Mail or share sheet. ---------- */
/* Dec 11 (Jake): "Start a birthday list?" opens this already filled in: a Family list named for them, with them on it as a Child and their birthday kept. */
/* Birthday on step 3 rows (Dec 11 review): month and day, year if known, like the app's own Birthday field. r.bp keeps a half-picked date while they choose. */
const MON3=['January','February','March','April','May','June','July','August','September','October','November','December'],two=n=>String(n).padStart(2,'0');
function bdParts(bd){const v=/^(\d{4}-)?\d\d-\d\d$/.test(bd||'')?bd:'';return{by:v.length>5?v.slice(0,4):'',bm:v.slice(-5,-3),bdd:v.slice(-2)}}
function bdSel(r,w){const b=r.bp||bdParts(r.bd);return `<span class="bdr"><select data-s="bm" aria-label="Birthday month for ${w}"><option value="">Birthday month</option>${MON3.map((l,i)=>`<option value="${two(i+1)}"${b.bm===two(i+1)?' selected':''}>${l}</option>`).join('')}</select><select data-s="bdd" aria-label="Birthday day for ${w}"><option value="">Day</option>${Array.from({length:31},(_,i)=>`<option value="${two(i+1)}"${b.bdd===two(i+1)?' selected':''}>${i+1}</option>`).join('')}</select><input data-s="by" inputmode="numeric" maxlength="4" value="${esc(b.by)}" placeholder="Year" aria-label="Birth year for ${w}, optional" autocomplete="off"></span>`}
function setupList(first,bl){return new Promise(done=>{
 const W={st:1,lk:'',name:'',me:cache.people.find(p=>p.member===USER.id)?.name||'',rows:[{name:'',to:'',k:'child'}],ex:{ss:false,we:false,budget:'',date:''}};
 if(bl&&bl.name)Object.assign(W,{st:2,lk:'family',name:(bl.name+"'s birthday").slice(0,60),me:cache.people.find(p=>p.member===USER.id)?.name||'',rows:[{name:bl.name.slice(0,40),to:'',k:'child',bd:bl.bd,bday:true}],look:'',bu:(bl.pid&&cache.people.find(p=>p.id===bl.pid)?.member)||''});
 /* + New list from Move (Dec 11): the people the present is for start on the new list, and the present moves there once it's made */
 if(bl&&bl.mv){const me=cache.people.find(p=>p.member===USER.id)?.name||'';W.me=me;W.rows=(bl.who||[]).filter(p=>p&&p.name&&p.name!==me).map(p=>({name:p.name.slice(0,40),to:'',k:'child',bd:p.bd||''}));if(!W.rows.length)W.rows=[{name:'',to:'',k:'child'}]}
 const s=sheet('',first);
 const draw=()=>{const fam=W.lk==='family',xl=W.lk==='exchange',who=r=>esc(r.name||'this person');let h=`<p class="m">Step ${W.st} of 4</p>`;
  if(W.st===1)h+=`<h2 id="cthT">${first?'Welcome to Checked Twice. ':''}Who's this list for?</h2><div class="wopts"><button type="button" class="tile" data-k="family"><b>A family</b><span>Parents and children. Parents see every present. Children see everyone's wishes and only the presents they add.</span></button><button type="button" class="tile" data-k="friends"><b>A group of friends</b><span>Everyone is equal, with no parents or children. You each see everyone's wishes and only the presents you add.</span></button><button type="button" class="tile" data-k="exchange"><b>A gift exchange</b><span>Everyone adds their wishes, then draws one name. You only see the wishes of the person you drew, and nobody sees who drew whom.</span></button></div>`;
  if(W.st===2)h+=`<h2 id="cthT">Name this list</h2><form id="stF" class="ctrow"><input id="stN" data-s="name" maxlength="60" value="${esc(W.name)}" placeholder="e.g. Xmas 2026, New Year 2026, Anniversary 2027" aria-label="List name" autocomplete="off"></form>${W.rows[0]?.bday?`<p class="m">Colors for this birthday list</p><div class="ctrow" role="group" aria-label="Colors">${[['girl','Girl: pinks and purples'],['boy','Boy: blues and greens']].map(([v,t])=>`<button type="button" class="lnk" data-s="look" data-v="${v}" aria-pressed="${W.look===v}">${t}</button>`).join('')}</div>`:''}`;
  const bd=W.rows[0]?.bday;
  if(W.st===3&&bd)h+=`<h2 id="cthT">Who's it for?</h2><p class="m">One list for the birthday person. Invite people from Household and sharing once it's made: they don't get their own rows, and each present they add shows their name.</p>
   ${W.rows.map((r,i)=>`<div class="strow" data-i="${i}"><input data-s="rn" maxlength="40" value="${esc(r.name)}" placeholder="Name" aria-label="Name" autocomplete="off"><input data-s="to" type="email" maxlength="200" value="${esc(r.to)}" placeholder="Their email${W.bu?' (optional)':''}" aria-label="Email for ${who(r)}, to keep them out" autocomplete="off"><span class="m">Birthday person: this list stays hidden from them. Their email keeps them out even if they get a link.</span>${bdSel(r,who(r))}</div>`).join('')}`;
  else if(W.st===3)h+=`<h2 id="cthT">Who's on it?</h2><p class="m">Add each person with their mobile number or email. Each one gets their own invite link.${fam?' Parents see every present. Children see everyone\'s wishes and only the presents they add.':''}</p>
   <div class="strow"><input data-s="me" maxlength="40" value="${esc(W.me)}" placeholder="Your name" aria-label="Your name" autocomplete="given-name"><span class="m">You, ${fam?'Parent':'owner'}</span></div>
   ${W.rows.map((r,i)=>`<div class="strow" data-i="${i}"><input data-s="rn" maxlength="40" value="${esc(r.name)}" placeholder="Name" aria-label="Name" autocomplete="off">${r.bday?`<span class="m">Birthday person: this list stays hidden from them, so they get no invite.</span>`:`<input data-s="to" maxlength="200" value="${esc(r.to)}" placeholder="Mobile or email" aria-label="Mobile number or email for ${who(r)}" autocomplete="off">`}${fam?`<select data-s="k" aria-label="Role for ${who(r)}"><option value="child"${r.k==='child'?' selected':''}>Child (sees only their own)</option><option value="parent"${r.k==='parent'?' selected':''}>Parent (sees everything)</option></select>`:''}${bdSel(r,who(r))}<button type="button" class="lnk" data-s="rm" aria-label="Remove ${who(r)}">Remove</button></div>`).join('')}
   <p><button type="button" class="lnk" data-s="add">+ Add another person</button></p>`;
  if(W.st===4&&xl)h+=`<h2 id="cthT">Budget and date (optional)</h2><p class="m">Everyone on the list sees these. Once everyone is on, tap Draw names on the list.</p>
   <div class="ctrow"><input data-s="budget" inputmode="decimal" maxlength="8" value="${esc(W.ex.budget)}" placeholder="Budget per gift ($)" aria-label="Budget per gift in dollars"><input data-s="date" type="date" value="${esc(W.ex.date)}" aria-label="Exchange date"></div>`;
  else if(W.st===4)h+=`<h2 id="cthT">Gift exchange (optional)</h2><p class="m">Everyone on the list sees these. Skip this if you're not doing one.</p>
   <label class="stck"><input type="checkbox" data-s="ss"${W.ex.ss?' checked':''}> Secret Santa</label><label class="stck"><input type="checkbox" data-s="we"${W.ex.we?' checked':''}> White Elephant</label>
   <div class="ctrow"><input data-s="budget" inputmode="decimal" maxlength="8" value="${esc(W.ex.budget)}" placeholder="Budget per gift ($)" aria-label="Budget per gift in dollars"><input data-s="date" type="date" value="${esc(W.ex.date)}" aria-label="Exchange date"></div>`;
  h+=`<p class="err" id="stE" role="alert"></p><div class="shr">${W.st>1?'<button type="button" data-s="back">Back</button>':first?'':'<button type="button" data-cthx>Cancel</button>'}<span></span>${W.st>1?`<button type="button" class="shc" data-s="next">${W.st===4?'Make the list':'Next'}</button>`:''}</div>`;
  s.querySelector('.shp').innerHTML=(first?'':X)+h;
  const f=s.querySelector('input:not([type=checkbox])');if(f&&!f.value)setTimeout(()=>f.focus(),30)};
 const err=t=>{s.querySelector('#stE').textContent=t};
 const shp=s.querySelector('.shp');
 shp.oninput=e=>{const t=e.target,k=t.dataset.s,r=W.rows[+t.closest('[data-i]')?.dataset.i];
  if(k==='name')W.name=t.value;else if(k==='me')W.me=t.value;else if(k==='rn')r.name=t.value;else if(k==='to')r.to=t.value;else if(k==='k')r.k=t.value;else if(k==='bm'||k==='bdd'||k==='by'){const b=r.bp||bdParts(r.bd);b[k]=t.value.trim();r.bd=b.bm&&b.bdd?(/^\d{4}$/.test(b.by)?b.by+'-':'')+b.bm+'-'+b.bdd:'';r.bp=b}
  else if(k==='ss'||k==='we')W.ex[k]=t.checked;else if(k==='budget'||k==='date')W.ex[k]=t.value};
 shp.onchange=shp.oninput;
 shp.onsubmit=e=>{e.preventDefault();next()};
 shp.onclick=e=>{const b=e.target.closest('[data-k],[data-s]');if(!b||b.tagName==='INPUT'||b.tagName==='SELECT')return;
  if(b.dataset.k){W.lk=b.dataset.k;W.st=2;draw();return}
  const k=b.dataset.s;if(k==='look'){W.look=b.dataset.v;draw();return}if(k==='back'){W.st--;draw()}else if(k==='next')next();
  else if(k==='add'){W.rows.push({name:'',to:'',k:'child'});draw();const ins=s.querySelectorAll('[data-s=rn]');ins[ins.length-1].focus()}
  else if(k==='rm'){W.rows.splice(+b.closest('[data-i]').dataset.i,1);if(!W.rows.length)W.rows.push({name:'',to:'',k:'child'});draw()}};
 function next(){
  if(W.st===2){W.name=W.name.trim().slice(0,60);if(!W.name){err('Give the list a name, like Xmas 2026.');return}if(W.rows[0]?.bday&&!W.look){err('Pick the colors for this birthday list: Girl or Boy.');return}}
  if(W.st===3&&W.rows[0]?.bday){if(!W.rows[0].name.trim()){err('Add the birthday person\'s name.');return}const be=W.rows[0].to.trim();if(!be&&!W.bu){err('Add the birthday person\'s email, so this list stays hidden from them.');return}if(be&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(be)){err('That email doesn\'t look right.');return}W.rows=W.rows.slice(0,1)}
  else if(W.st===3){if(!W.me.trim()){err('Add your own name first.');return}
   /* Dec 11 (a new user's phone): AutoFill can put your own email in a person row. You're already on the list, so that row is dropped, and so is any row left empty. */
   const mine=r=>{const x=contact(r.to);return(x.email&&x.email===String(USER&&USER.email||'').toLowerCase())||(x.phone&&x.phone===contact(USER&&USER.phone).phone)};
   const n=W.rows.length;W.rows=W.rows.filter(r=>(r.name.trim()||r.to.trim())&&!(mine(r)&&(!r.name.trim()||r.name.trim()===W.me.trim())));if(!W.rows.length)W.rows.push({name:'',to:'',k:'child'});
   const ask=(i,f,t)=>{if(W.rows.length!==n)draw();const el=s.querySelectorAll(`[data-i="${i}"] [data-s=${f}]`)[0];if(el){el.classList.add('bad');el.focus()}err(t)};
   const bi=W.rows.findIndex(r=>r.name.trim()&&!contact(r.to).ok);if(bi>=0){ask(bi,'to',`The mobile number or email for ${W.rows[bi].name.trim()} doesn't look right.`);return}
   const ni=W.rows.findIndex(r=>!r.name.trim()&&r.to.trim());if(ni>=0){ask(ni,'rn',`Add a name for ${W.rows[ni].to.trim()}, or tap Remove.`);return}
   /* two people with one name can't be told apart later, e.g. on a drawn name (testers, Dec 24) */
   const lc=x=>x.trim().toLowerCase(),di=W.rows.findIndex((r,i)=>r.name.trim()&&(lc(r.name)===lc(W.me)||W.rows.some((q,j)=>j<i&&lc(q.name)===lc(r.name))));if(di>=0){const nn=W.rows[di].name.trim();ask(di,'rn',`Two people are named ${nn}. Add a last initial, like ${nn} R.`);return}}
  if(W.st===4){const dt=W.ex.date;if(/^\d{4}-\d{2}-\d{2}$/.test(dt||'')&&new Date(dt+'T23:59:59')<new Date()){const el=s.querySelector('[data-s=date]');if(el){el.classList.add('bad');el.focus()}err('That date has already gone. Pick a date coming up, or leave it empty.');return}make();return}
  W.st++;draw()}
 async function make(){const b=s.querySelector('[data-s=next]');b.disabled=true;err('Making your list…');
  const {data:hid,error}=await sb.rpc('create_household',{p_name:W.name,p_kind:W.lk});
  if(error){b.disabled=false;err(/open lists|10/i.test(error.message||'')?'You have 10 open lists. Archive one you are done with, in Lists, then start this one.':oops(error,'make the list'));return}
  const grp=W.lk==='family'?'family':'friends',id=()=>'p'+Date.now().toString(36)+Math.random().toString(36).slice(2,8);
  const rows=W.rows.filter(r=>r.name.trim()).map(r=>({...r,pid:id()}));
  const pe=await sb.from('people').insert([...(W.rows[0]?.bday?[]:[{household_id:hid,id:id(),data:{name:W.me.trim().slice(0,40),grp,member:USER.id,ord:0}}]),...rows.map((r,i)=>({household_id:hid,id:r.pid,data:{name:r.name.trim().slice(0,40),grp,ord:i+1,...(/^(\d{4}-)?\d\d-\d\d$/.test(r.bd||'')?{bd:r.bd,bl:'y'}:{})}}))]);
  const bud=parseFloat(String(W.ex.budget).replace(/[^0-9.]/g,'')),ex=W.ex.ss||W.ex.we||bud>0||W.ex.date?{ss:!!W.ex.ss,we:!!W.ex.we,budget:bud>0?Math.round(bud*100)/100:null,date:/^\d{4}-\d{2}-\d{2}$/.test(W.ex.date)?W.ex.date:null}:null;
  const bp=rows.find(r=>r.bday),hu={...(ex?{profile:{v:2,tax:null,exchange:ex}}:{}),...(bp?{look:W.look||null,...(W.bu?{bday_user:W.bu}:{})}:{})},xe=(Object.keys(hu).length?(await sb.from('households').update(hu).eq('id',hid)).error:null)||(bp?(await sb.rpc('set_bday',{p_household:hid,p_for:bp.pid,p_email:bp.to.trim()||null})).error:null);
  /* Dec 9 review: an invite is made only when you tap Text, Email or Share for that person, so a child with no phone, or anyone you never send to, has no open invite. */
  let mvBad='';if(bl&&bl.mv){try{await moveItem(bl.mv,hid,bl.who,{id:hid,name:W.name,lk:W.lk,arch:false})}catch(e){mvBad=e&&e.code==='refused'?'The present stayed on your other list: that list doesn\'t let you take it off.':'The present couldn\'t be moved. It is still on your other list.'}}
  const inv=rows.filter(r=>!r.bday).map(r=>({r,c:contact(r.to),link:''}));
  const mk=async x=>{if(x.link)return x.link;const {data,error}=await sb.from('invites').insert({household_id:hid,email:x.c.email,phone:x.c.phone,role:'manager',kind:W.lk==='family'?x.r.k:'parent',person_id:x.r.pid,created_by:USER.id}).select('token').single();if(error)throw error;return x.link=shareUrl()+'?invite='+data.token};
  try{localStorage.setItem(HK,hid)}catch(e){}
  sendInvites(s,W.name,inv,[(pe.error||xe)?'Some details didn\'t save. Check the people and settings once the list opens.':'',mvBad].filter(Boolean).join(' '),()=>{s.dataset.lock='';s.hidden=true;done(hid);location.reload()},mk,W.lk==='exchange')}
 draw()})}
/* One row per person: Text, Email and Share open the phone's own apps with the message filled in. */
function sendInvites(s,name,inv,warn,fin,mk,ex){
 s.querySelector('.shp').innerHTML=`<h2 id="cthT">Send each person their invite</h2><p class="m">Tap Text, Email or Share for each person who'll use the list. Their link is made when you tap, works once and ends in 14 days. A link made with an email works only for that email. Skip anyone who won't use it, like a child without a phone: you can invite them later from Household and sharing.</p>
 <ul class="ctul">${inv.map((x,i)=>`<li><span>${esc(x.r.name)} <span class="m" data-st="${i}"></span></span><span class="strow">${x.c.phone?`<button type="button" class="lnk" data-sv="sms" data-i="${i}">Text</button>`:''}${x.c.email?`<button type="button" class="lnk" data-sv="mail" data-i="${i}">Email</button>`:''}<button type="button" class="lnk" data-sv="sh" data-i="${i}">${navigator.share?'Share':'Copy link'}</button></span></li>`).join('')||'<li><span class="m">No one else yet. Invite people any time from Household and sharing.</span></li>'}</ul>
 ${warn?`<p class="err">${esc(warn)}</p>`:''}<div class="shr"><span></span><span></span><button type="button" class="shc" id="stDone">Open the list</button></div>`;
 s.querySelectorAll('[data-sv]').forEach(b=>b.onclick=async()=>{const i=+b.dataset.i,x=inv[i],st=s.querySelector(`[data-st="${i}"]`),had=!!x.link;
  b.disabled=true;try{await mk(x)}catch(e){b.disabled=false;st.textContent='';bad(e,'make the invite');return}b.disabled=false;st.textContent='link made';
  const m=invMsg(name,x.link,ex),v=b.dataset.sv;
  if(v==='sms'){location.href=`sms:${x.c.phone}${ios()?'&':'?'}body=${encodeURIComponent(m)}`;return}
  if(v==='mail'){location.href=`mailto:${x.c.email}?subject=${encodeURIComponent(name)}&body=${encodeURIComponent(m)}`;return}
  if(navigator.share){try{await navigator.share({title:name,text:m})}catch(e){if(e&&e.name==='NotAllowedError'&&!had)b.textContent='Tap again to share'}return}
  try{await navigator.clipboard.writeText(x.link);note('Link for '+x.r.name+' copied.')}catch(e){prompt('Copy this link for '+x.r.name,x.link)}});
 s.querySelector('#stDone').onclick=fin}
async function household(){
 const s=sheet('<h2 id="cthT">Household</h2><p class="m">Loading…</p>');
 const [m,inv]=await Promise.all([sb.from('household_members').select('user_id,role,display_name,kind').eq('household_id',HID),sb.from('invites').select('id,email,phone,expires_at,accepted_at').eq('household_id',HID).is('accepted_at',null)]);
 const hh=cur(),owner=ROLE==='owner',people=merged().people,fam=hh.lk==='family',run=runs()&&!hh.arch;
 const kindOf=r=>!fam?(r.role==='owner'?'owner':'co-manager'):owner&&r.role!=='owner'?`<select class="ctvs" data-mk="${esc(r.user_id)}" aria-label="Role for ${esc(r.display_name||'this member')}"><option value="parent"${r.kind!=='child'?' selected':''}>Parent (sees everything)</option><option value="child"${r.kind==='child'?' selected':''}>Child (sees only their own)</option></select>`:(r.role==='owner'?'owner, Parent':r.kind==='child'?'Child':'Parent');
 const lk=uid=>{const p=people.find(x=>x.member===uid);return p?' <span class="m">is '+esc(p.name)+' on this list</span>':''};
 const mem=(m.data||[]).map(r=>`<li><span>${esc(r.display_name||'Someone')}${r.user_id===USER.id?' (you)':lk(r.user_id)} <span class="m">${kindOf(r)}</span></span>${owner&&r.user_id!==USER.id?`<button type="button" class="lnk" data-rm="${esc(r.user_id)}">Remove</button>`:''}</li>`).join('');
 const pend=(inv.data||[]).filter(i=>new Date(i.expires_at)>new Date()).map(i=>`<li><span>Invite ${i.email?'for '+esc(i.email):i.phone?'for '+esc(i.phone):'link'} <span class="m">unused, ends ${esc(new Date(i.expires_at).toLocaleDateString())}</span></span><button type="button" class="lnk" data-cancel="${esc(i.id)}">Cancel</button></li>`).join('');
 await loadMembers();
 s.querySelector('.shp').innerHTML=`<button type="button" class="shx" data-cthx aria-label="Close">&#10005;</button>
 <h2 id="cthT">${esc(hh.name)}</h2>
 ${hh.arch?'<p class="m"><b>This list is archived.</b> Everything stays as it was, and nothing can be changed. Its owner can bring it back from Your lists.</p>':''}
 <h3>List type: ${fam?'Family':hh.lk==='exchange'?'Gift exchange':'Friends'}</h3><p class="m">${hh.lk==='exchange'?'Everyone adds their wishes, then draws one name. You only see the wishes of the person you drew, and nobody sees who drew whom. The owner runs the list and sees everyone\'s wishes, never who drew whom or who bought what.':fam?'For parents and children. Parents see every present. Children see everyone\'s wishes and only the presents they add. A parent can hide a present from another parent.':'For friends or grown-ups. Everyone is equal, with no parents or children: you each see everyone\'s wishes and only the presents you add. The owner runs the list.'} No one ever sees the presents other people add for them.</p>
 ${owner&&fam&&!hh.arch?`<p class="m">Is this really a group of friends or grown-ups? Switch it so everyone is equal and no one sees the presents other people add.</p><div class="shr"><span></span><span></span><button type="button" id="ctKind">Switch to a Friends list</button></div>`:''}
 ${owner&&!fam&&!hh.arch?'<p class="m">To have parents and children instead, start a new Family list from Your lists.</p>':''}
 ${hh.bf?`<h3>Birthday list</h3><p class="m">${esc(people.find(p=>p.id===hh.bf)?.name||'The birthday person')} can't see this list, even if invited.</p>${run&&!hh.arch?`<div class="ctrow" role="group" aria-label="Colors">${[['girl','Girl: pinks and purples'],['boy','Boy: blues and greens']].map(([v,t])=>`<button type="button" class="lnk" data-look="${v}" aria-pressed="${hh.look===v}">${t}</button>`).join('')}</div>`:''}${owner&&!hh.arch?`<form id="ctBe" class="ctrow"><input id="ctBeE" type="email" inputmode="email" maxlength="200" placeholder="${hh.bu?'Their email (optional)':'Their email is saved. Type a new one to change it'}" aria-label="Birthday person's email, to keep them out"><button class="shc" type="submit">Save</button></form><p class="m">Their email keeps them out even if they get a link.</p>`:''}`:''}
${owner&&!hh.bf&&!hh.arch&&run&&hh.lk!=='exchange'?`<h3>Make this a birthday list</h3><p class="m">The birthday person can't see a birthday list, even if invited. Everyone adds presents to their one list, and the list gets birthday colors.</p><form id="ctBd" class="ctrow" style="flex-wrap:wrap"><select id="ctBdP" aria-label="Whose birthday is it?"><option value="">Whose birthday is it?</option>${people.filter(p=>p.member!==USER.id).map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select><input id="ctBdE" type="email" inputmode="email" maxlength="200" placeholder="Their email" aria-label="Birthday person's email, to keep them out"><div class="ctrow" role="group" aria-label="Colors">${[['girl','Girl: pinks and purples'],['boy','Boy: blues and greens']].map(([v,t])=>`<button type="button" class="lnk" data-bdlook="${v}" aria-pressed="false">${t}</button>`).join('')}</div><button class="shc" type="submit">Make it a birthday list</button></form><p class="m" id="ctBdN">Invite links that anyone could open won't work any more, because on a birthday list each invite is for one email address.</p>`:''}
 <h3>Who's on this list</h3><ul class="ctul">${mem}${run?pend:''}</ul>
 ${run?`<h3>Invite someone</h3><p class="m">They open the link and make an account with their email and a password. ${hh.bf?'On a birthday list each invite is for one email, so no one else can use it.':'Adding their mobile number or email helps the app tell you when someone you add to the list is them.'}</p>
 <form id="ctIv" class="ctrow" style="flex-wrap:wrap"><input id="ctIvP" type="tel" inputmode="tel" maxlength="20" placeholder="Their mobile number (optional)" aria-label="Their mobile number" autocomplete="off"><input id="ctIvE" type="email" inputmode="email" maxlength="200" placeholder="Their email${hh.bf?'':' (optional)'}" aria-label="Their email"${hh.bf?' required':''}>${fam?'<select id="ctIvK" aria-label="Their role"><option value="">Their role</option><option value="parent">Parent (sees everything)</option><option value="child">Child (sees only their own)</option></select>':''}<button class="shc" type="submit">Make invite link</button></form>
 <div id="ctIvOut"></div>`:''}
 <p class="m"><button type="button" class="lnk" data-ct="who">Who sees what</button> · <button type="button" class="lnk" data-ct="lists">Your lists</button>${ADMIN?' · <button type="button" class="lnk" data-ct="act">Usage</button>':''}</p>
 <h3>Reminders</h3><div id="ctPushRow"><p class="m">Checking…</p></div>
 <h3>Account</h3><p class="m">Signed in as ${esc(USER.email||'')}</p>
 <label class="m">Country for prices and stores <select id="ctCc2">${[['us','United States'],['ca','Canada']].map(([v,l])=>`<option value="${v}"${CC()===v?' selected':''}>${l}</option>`).join('')}</select></label> <span class="m" id="ctCcM" role="status"></span>
 <div class="shr"><button type="button" id="ctOut">Sign out</button></div>
 ${!owner?'<p class="m"><button type="button" class="lnk" id="ctLeave">Leave this list</button></p>':''}`;

 s.querySelectorAll('[data-look]').forEach(b=>b.onclick=async()=>{const {error}=await sb.from('households').update({look:b.dataset.look}).eq('id',HID);if(error){bad(error,'change the colors');return}location.reload()});
 const bf=s.querySelector('#ctBe');if(bf)bf.onsubmit=async e=>{e.preventDefault();const v=s.querySelector('#ctBeE').value.trim();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)){note('That email doesn\'t look right.');return}
  const {error}=await sb.rpc('set_bday',{p_household:HID,p_for:null,p_email:v});if(error){bad(error,'save their email');return}note('Saved. That email can\'t open this list.');household()};
 /* an existing list becomes a birthday list (Jake, Dec 16): pick the birthday person, their email (not needed when their account is on the list) and the colors */
 const bd=s.querySelector('#ctBd');if(bd){let lk='';bd.querySelectorAll('[data-bdlook]').forEach(b=>b.onclick=()=>{lk=b.dataset.bdlook;bd.querySelectorAll('[data-bdlook]').forEach(x=>x.setAttribute('aria-pressed',x===b))});
  bd.onsubmit=async e=>{e.preventDefault();const pid=s.querySelector('#ctBdP').value,p=cache.people.find(x=>x.id===pid),em=s.querySelector('#ctBdE').value.trim();
   if(!p){note('Pick whose birthday it is.');return}if(!lk){note('Pick the colors for this birthday list: Girl or Boy.');return}
   if(!em&&!p.member){note('Add the birthday person\'s email, so this list stays hidden from them.');return}if(em&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)){note('That email doesn\'t look right.');return}
   const ids=new Set([...cache.people,...cache.names].map(x=>x.id)),oth=[...new Set([...cache.items.values()].filter(it=>!it.gone).flatMap(it=>(it.for||[]).filter(id=>id!==pid&&ids.has(id))))].map(id=>[...cache.people,...cache.names].find(x=>x.id===id)?.name).filter(Boolean);
   if(oth.length){note('Presents here are for '+oth.join(', ')+'. A birthday list is only for '+p.name+', so move or remove those presents first.');return}
   const {error}=await sb.rpc('set_bday',{p_household:HID,p_for:pid,p_email:em||null,p_look:lk});if(error){bad(error,'make it a birthday list');return}location.reload()}}
 const kb=s.querySelector('#ctKind');if(kb)kb.onclick=async()=>{if(!confirm(`Switch "${hh.name}" to a Friends list? Everyone on it becomes equal: parents stop seeing the presents other people add, and the Parent and Child roles go away. Wishes stay visible to everyone. This can't be switched back.`))return;
  const {error}=await sb.from('households').update({kind:'friends'}).eq('id',HID);if(error){bad(error,'switch it to Friends');return}location.reload()};
 pushRow(s.querySelector('#ctPushRow')).catch(()=>{});
 s.querySelectorAll('[data-mk]').forEach(c=>c.onchange=async()=>{const {error}=await sb.rpc('set_member_kind',{p_household:HID,p_user:c.dataset.mk,p_kind:c.value});error?bad(error,'change that role'):note('Role changed. They see the list that way the next time it loads.');household()});
 const ivf=s.querySelector('#ctIv');if(ivf)ivf.onsubmit=async e=>{e.preventDefault();const em=s.querySelector('#ctIvE').value.trim().toLowerCase(),out=s.querySelector('#ctIvOut');
  if(hh.bf&&!em){out.innerHTML='<p class="err">On a birthday list, each invite is for one email. Add their email.</p>';return}
  if(em&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)){out.innerHTML='<p class="err">That email doesn\'t look right.</p>';return}
  const pr=s.querySelector('#ctIvP').value.trim(),ph=pr?(pr.startsWith('+')?'+':'')+pr.replace(/\D/g,''):'';
  if(ph&&!/^\+?[0-9]{7,15}$/.test(ph)){out.innerHTML='<p class="err">That mobile number doesn\'t look right.</p>';return}
  /* pick the role first (testers, Dec 24: it started on Parent, so one quick tap could give a child everything) */
  const kd=s.querySelector('#ctIvK');if(kd&&!kd.value){out.innerHTML='<p class="err">Pick their role: Parent or Child.</p>';kd.focus();return}
  const {data,error}=await sb.from('invites').insert({household_id:HID,email:em||null,phone:ph||null,role:'manager',kind:kd?.value||'parent',created_by:USER.id}).select('token').single();
  if(error){out.innerHTML='<p class="err" role="alert"></p>';out.firstChild.textContent=oops(error,'make the invite');return}
  const link=shareUrl()+'?invite='+data.token,msg=invMsg(hh.name,link,hh.lk==='exchange');
  out.innerHTML=`<div class="shu"><input readonly value="${esc(link)}" aria-label="Invite link"><button type="button" class="shc" id="ctCp">Copy</button></div>
  <div class="shr"><button type="button" id="ctSh">More…</button><a href="sms:${esc(ph)}${ios()?'&':'?'}body=${encodeURIComponent(msg)}">Text</a><a href="mailto:${esc(em)}?subject=${encodeURIComponent(hh.name)}&body=${encodeURIComponent(msg)}">Email</a></div>
  <p class="m">The link works once and ends in 14 days.${em?' Only '+esc(em)+' can use it.':' Anyone who has it can join, so send it only to the person you mean.'}</p>`;
  out.querySelector('#ctCp').onclick=async()=>{try{await navigator.clipboard.writeText(link);note('Link copied.')}catch(x){out.querySelector('input').select()}};
  out.querySelector('#ctSh').hidden=!navigator.share;out.querySelector('#ctSh').onclick=()=>navigator.share({title:hh.name,text:msg}).catch(()=>{})};
 s.querySelectorAll('[data-rm]').forEach(b=>b.onclick=async()=>{if(!confirm('Remove this person from the list? They will no longer see it.'))return;const {error}=await sb.from('household_members').delete().eq('household_id',HID).eq('user_id',b.dataset.rm);error?bad(error,'remove them'):note('Removed.');household()});
 s.querySelectorAll('[data-cancel]').forEach(b=>b.onclick=async()=>{await sb.from('invites').delete().eq('id',b.dataset.cancel);household()});
 s.querySelector('#ctCc2').onchange=async e=>{const v=e.target.value==='ca'?'ca':'us',m=s.querySelector('#ctCcM');m.textContent='Saving…';
  const {data,error}=await sb.auth.updateUser({data:{country:v}});if(error){m.textContent='Couldn\'t save that. Check your connection and pick it again.';e.target.value=CC();return}
  if(data&&data.user)USER=data.user;m.textContent='Saved. Prices and stores now search '+(v==='ca'?'Canada':'the United States')+'.'};
 s.querySelector('#ctOut').onclick=async()=>{await sb.auth.signOut();try{localStorage.removeItem(HK)}catch(e){}location.reload()};
 const lv=s.querySelector('#ctLeave');if(lv)lv.onclick=async()=>{if(!confirm('Leave this list? You will need a new invite to come back.'))return;const {error}=await sb.from('household_members').delete().eq('household_id',HID).eq('user_id',USER.id);if(error){bad(error,'leave the list');return}try{localStorage.removeItem(HK)}catch(e){}location.reload()}}

/* Another list's people and presents, read the way they'd load if it were open, then put back (Jake, Dec 18: All Christmas 2026).
   Only lists you're on: the server shows nothing else. Saves wait (PK) until this list is back, so nothing lands on the wrong list. */
let PK=Promise.resolve();
function peek(hid){const run=PK.then(async()=>{while(busy.items||busy.prof)await new Promise(r=>setTimeout(r,100));
  const sv={HID,ROLE,K:KIDS,c:{...cache}};busy.items++;busy.prof++;
  try{HID=hid;ROLE=HH.find(h=>h.id===hid)?.role||ROLE;await fetchProfile();await fetchItems();
   return{prof:merged(),docs:viewIds().map(id=>({id,v:JSON.parse(JSON.stringify(viewItem(id)))}))}}
  finally{HID=sv.HID;ROLE=sv.ROLE;KIDS=sv.K;Object.assign(cache,sv.c);busy.items--;busy.prof--;
   const h=cur();if(h.bf&&h.look)document.documentElement.dataset.look=h.look;else delete document.documentElement.dataset.look}});
 PK=run.then(()=>{},()=>{});return run}
/* All <occasion>: one row per list you're on, read only. Tap a row to open that list. */
/* a list put away still counts toward its occasion (testers, Dec 24: putting one away took its spending out) */
async function occView(o){const hs=HH.filter(h=>h.occ===o);
 const s=sheet(`<div class="lph"><button type="button" class="lpbk" id="ctOb" aria-label="Back to your lists">${ico('back')}</button></div><h2 id="cthT" class="lpttl">All ${esc(o)}</h2><p class="lpsub">Totals only. Each list's people and presents stay on that list. Tap a list to open it.</p><ul class="lpc ctocc"><li class="lpr"><span class="m">Adding up ${hs.length} lists…</span></li></ul>`,false,true);
 s.querySelector('#ctOb').onclick=lists;
 const R=[];for(const h of hs){let t=null;try{const x=await peek(h.id);t=window.ctTally?.(x.prof,x.docs,USER.id)||null}catch(e){}R.push([h,t])}
 const ul=s.querySelector('.ctocc');if(!ul||!ul.isConnected)return;
 const ok=R.filter(r=>r[1]),m=ok[0]?.[1].m||(n=>'$'+n.toFixed(2)),sum=k=>ok.reduce((a,r)=>a+r[1][k],0);
 const row=(n,t,id)=>`<li${id?'':' class="ctoct"'}>${id?`<button type="button" class="ctocr" data-sw="${esc(id)}">`:'<div class="ctocr">'}<span class="ctoc1"><span>${esc(n)}</span><span>${t?m(t.spent)+' spent':''}</span></span><span class="ctoc2">${t?`<span>${t.got} of ${t.will} bought</span> <span>· ${m(t.plan)} to buy</span>`:'<span>Couldn\'t add this list up just now.</span>'}</span>${id?'</button>':'</div>'}</li>`;
 ul.innerHTML=R.map(([h,t])=>row(h.name+(h.arch?' (put away)':''),t,h.id)).join('')+(ok.length>1?row('All lists',{spent:sum('spent'),plan:sum('plan'),got:sum('got'),will:sum('will')}):'');
 ul.querySelectorAll('[data-sw]').forEach(b=>b.onclick=()=>goList(b.dataset.sw))}

/* Lists: each has its own members, invites, people and presents. An invite opens only its own list.
   Archived lists (Jake, Dec 9: "archive lists for later review") stay readable and can't be changed. Only the owner archives or brings one back. */
/* Your lists, a full page (Jake, Dec 18, picked option 1 of 4): lists by occasion, the All totals at the top of each, a pencil for a list's settings, lists put away at the bottom. */
const ico=n=>`<span class="lpi" aria-hidden="true">${window.ctSvg?.(n)||''}</span>`;
const KN={friends:'Friends',exchange:'Gift exchange'},kindOf=h=>KN[h.lk]||'Family';
const icoOf=h=>h.bf?'cake':h.lk==='exchange'?'gift':h.lk==='friends'?'friends':/christmas/i.test(h.occ)?'tree':'lists';
const runsH=h=>h.lk==='family'?h.me==='parent':h.role==='owner';
const goList=id=>{try{localStorage.setItem(HK,id)}catch(e){}location.reload()};
function lists(){const open=HH.filter(h=>!h.arch),arch=HH.filter(h=>h.arch);
 const g=new Map();for(const h of open){const k=h.occ||(h.bf?'Birthdays':'Other lists');if(!g.has(k))g.set(k,{o:h.occ,hs:[]});g.get(k).hs.push(h)}
 const grp=[...g].sort((a,b)=>(!a[1].o)-(!b[1].o));
 const row=h=>`<li class="lpr${h.arch?' lpaw':''}"><button type="button" class="lpm" data-sw="${esc(h.id)}" aria-label="${esc('Open '+h.name)}">${ico(icoOf(h))}<span class="lpt"><b>${esc(h.name)}</b><span>${kindOf(h)}${h.arch?' · put away':''}</span></span></button>${h.id===HID&&!h.arch?'<span class="lpnow">Open now</span>':''}${h.arch?(h.role==='owner'?`<button type="button" class="lpbb" data-back="${esc(h.id)}">Bring back</button>`:''):runsH(h)||h.role==='owner'?`<button type="button" class="lped" data-ed="${esc(h.id)}" aria-label="${esc('Change '+h.name)}">${ico('pencil')}</button>`:''}</li>`;
 const s=sheet(`<div class="lph"><button type="button" class="lpbk" data-cthx aria-label="Back">${ico('back')}</button></div>
 <div class="lptop"><h2 id="cthT">Your lists</h2><button type="button" class="lpnew" id="ctNw"><svg class="lpi" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>New list</button></div><p class="lpsub">${open.length} of 10 open lists</p><p class="err" id="ctLe" role="alert"></p>
 ${grp.map(([k,{o,hs}])=>`<h3 class="lpg">${ico(/birthday/i.test(k)?'cake':/christmas/i.test(k)?'tree':'gift')}${esc(k)}</h3><ul class="lpc">${o&&hs.length>1?`<li class="lpr lpall"><button type="button" class="lpm" data-occ="${esc(o)}">${ico('receipt')}<span class="lpt"><b>All ${esc(o)}</b><span data-tot="${esc(o)}">${hs.length} lists</span></span>${ico('right')}</button></li>`:''}${hs.map(row).join('')}</ul>`).join('')||'<p class="m">No open lists.</p>'}
 ${arch.length?`<h3 class="lpg">${ico('lock')}Put away</h3><ul class="lpc">${arch.map(row).join('')}</ul>`:''}`,false,true);
 s.querySelectorAll('[data-sw]').forEach(b=>b.onclick=()=>goList(b.dataset.sw));
 s.querySelectorAll('[data-ed]').forEach(b=>b.onclick=()=>listSet(b.dataset.ed));
 s.querySelectorAll('[data-occ]').forEach(b=>b.onclick=()=>occView(b.dataset.occ));
 s.querySelectorAll('[data-back]').forEach(b=>b.onclick=()=>archive(HH.find(h=>h.id===b.dataset.back),s.querySelector('#ctLe')));
 s.querySelector('#ctNw').onclick=()=>{if(open.length>=10){s.querySelector('#ctLe').textContent='You have 10 open lists. Put one away to start another.';return}setupList(false)};
 /* the All rows' totals fill in once each list is added up */
 (async()=>{for(const [k,{o,hs}] of grp){if(!o||hs.length<2)continue;const all=HH.filter(x=>x.occ===o),t=await occTot(all);const el=s.querySelector(`[data-tot="${CSS.escape(o)}"]`);if(el&&el.isConnected&&t)el.textContent=`${all.length} lists · ${t.m(t.spent)} spent · ${t.will-t.got} to buy`}})().catch(()=>{})}
async function occTot(hs){const R=[];for(const h of hs){try{const x=await peek(h.id);const t=window.ctTally?.(x.prof,x.docs,USER.id);if(t)R.push(t)}catch(e){}}
 if(!R.length)return null;const sum=k=>R.reduce((a,t)=>a+t[k],0);return{m:R[0].m,spent:sum('spent'),plan:sum('plan'),got:sum('got'),will:sum('will')}}
async function archive(h,err){if(!h)return;if(!h.arch&&!confirm(`Put "${h.name}" away? Everyone on it can still see it, but nothing can change until you bring it back.`))return;
 const {error}=await sb.from('households').update({archived:!h.arch}).eq('id',h.id);if(error){if(err)err.textContent=oops(error,'change that');return}
 if(h.id===HID)location.reload();else{await loadHouseholds();lists()}}
/* One list's settings: name, kind, what it's for, put away. Whoever runs the list changes the first three (the server checks the same); the owner puts it away. */
function listSet(id){const h=HH.find(x=>x.id===id);if(!h)return lists();const mine=h.id===HID,can=runsH(h)&&!h.arch,own=h.role==='owner';
 const os=[...new Set([...HH.map(x=>x.occ).filter(Boolean),'Christmas '+new Date().getFullYear(),'Birthday'])],other=!!h.occ&&!os.includes(h.occ);
 const kindTap=mine&&own&&h.lk==='family'&&!h.bf&&!h.arch;
 const s=sheet(`<div class="lph"><button type="button" class="lpbk" id="ctLb" aria-label="Back to your lists">${ico('back')}</button></div>
 <h2 id="cthT" class="lpttl">${esc(h.name)}</h2><p class="lpsub">${kindOf(h)} list${mine?' · open now':''}${h.arch?' · put away':''}</p><p class="err" id="ctLe" role="alert"></p>
 <ul class="lpc"><li class="lpr"><button type="button" class="lpm lpkv" id="ctNm"${can?'':' disabled'}><span>List name</span><span>${esc(h.name)}</span>${can?ico('right'):''}</button></li>
 <li class="lpr lped2" id="ctNmF" hidden><form class="ctrow lpf"><input id="ctRnI" maxlength="60" value="${esc(h.name)}" aria-label="List name"><button class="shc" type="submit">Save</button></form></li>
 <li class="lpr"><button type="button" class="lpm lpkv" id="ctKd"${kindTap?'':' disabled'}><span>Kind</span><span>${kindOf(h)}</span>${kindTap?ico('right'):''}</button></li></ul>
 ${can?`<h3 class="lpq">What's it for?</h3><ul class="lpc" id="ctOcS">${os.map(o=>`<li class="lpr"><button type="button" class="lpm lpop" data-o="${esc(o)}" aria-pressed="${o===h.occ}"><span>${esc(o)}</span>${o===h.occ?ico('check'):''}</button></li>`).join('')}<li class="lpr"><button type="button" class="lpm lpop" data-o="" aria-pressed="${other}"><span>${other?esc(h.occ):'Something else'}</span>${other?ico('check'):''}</button></li>
 <li class="lpr lped2" id="ctOcF" hidden><form class="ctrow lpf"><input id="ctOcI" maxlength="60" placeholder="Like Grandma's 80th" aria-label="What else is it for?" value="${other?esc(h.occ):''}"><button class="shc" type="submit">Save</button></form></li></ul>
 ${h.occ?`<p class="lpnote">These add up together under All ${esc(h.occ)}.</p>`:''}`:''}
 ${own?`<ul class="lpc lpaway"><li class="lpr"><button type="button" class="lpm" id="ctAr">${ico('lock')}<span>${h.arch?'Bring this list back':'Put this list away'}</span></button></li></ul><p class="lpnote">${h.arch?'Everyone on it can make changes again.':'Everyone can still see it. Nothing can change until you bring it back.'}</p>`:''}`,false,true);
 const err=s.querySelector('#ctLe'),save=async(ch,what)=>{const {error}=await sb.from('households').update(ch).eq('id',h.id);if(error){err.textContent=oops(error,what);return false}await loadHouseholds();if(mine)emitProf();note('Saved.');listSet(h.id);return true};
 s.querySelector('#ctLb').onclick=lists;
 s.querySelector('#ctNm').onclick=()=>{const f=s.querySelector('#ctNmF');f.hidden=!f.hidden;if(!f.hidden)s.querySelector('#ctRnI').focus()};
 const nf=s.querySelector('#ctNmF form');nf.onsubmit=e=>{e.preventDefault();const n=s.querySelector('#ctRnI').value.trim().slice(0,60);if(n)save({name:n},'rename it')};
 s.querySelector('#ctKd').onclick=()=>{if(kindTap)household()};
 s.querySelectorAll('.lpop').forEach(b=>b.onclick=()=>{if(b.dataset.o){if(b.dataset.o!==h.occ)save({occasion:b.dataset.o},'save what it\'s for');return}const f=s.querySelector('#ctOcF');f.hidden=false;s.querySelector('#ctOcI').focus()});
 const of=s.querySelector('#ctOcF form');if(of)of.onsubmit=e=>{e.preventDefault();const v=s.querySelector('#ctOcI').value.trim().slice(0,60);if(v)save({occasion:v},'save what it\'s for')};
 const ar=s.querySelector('#ctAr');if(ar)ar.onclick=()=>archive(h,err)}

/* Who sees what on this list, from this account's view. Hides other members set from you never reach this device. */
async function whoSees(){const s=sheet('<h2 id="cthT">Who sees what</h2><p class="m">Loading…</p>');await loadMembers();await fetchProfile();
 const people=cache.people;
 const ppl=people.map(p=>`<li><span>${esc(p.name)}${hideLine(p)}</span>${picker(p,'data-vis="'+esc(p.id)+'"')}</li>`).join('');
 const pm=Object.fromEntries(people.map(p=>[p.id,p.name])),its=[...cache.items.values()].filter(it=>it.mine&&!it.gone&&(it.pv||(it.hx||[]).length||it.ad||it.vs==='some'));
 const itl=its.map(it=>`<li><span><b>${esc(it.name)}</b> <span class="m">for ${esc((it.for||[]).map(x=>pm[x]).filter(Boolean).join(', ')||'no one yet')}</span></span><span class="m">${/* 18+ and Only people I pick count too (testers, Dec 24) */[it.pv?'Only me':'',(it.hx||[]).length?'Hidden from '+esc(it.hx.map(memberName).join(', ')):'',!it.pv&&it.vs==='some'?'Only '+esc((it.st||[]).map(memberName).join(', ')||'you'):'',it.ad?'18 and over only':''].filter(Boolean).join(' · ')}</span></li>`).join('');
 s.querySelector('.shp').innerHTML=`<button type="button" class="shx" data-cthx aria-label="Close">&#10005;</button><h2 id="cthT">Who sees what</h2>
 <p class="m">${/* one wording for kids on every page (testers, Dec 24) */cur().lk==='family'?'Parents see every present. Children see everyone\'s wishes and only the presents they add. ':''}Your wishes (the presents you add for yourself) show to everyone on this list under your name, and you never see what anyone buys or adds for you. Everyone on this list sees each person and present unless it says otherwise here. A person you link to someone's account is always hidden from that account. Only the member who hid something, or the list owner, can unhide it, and the people it's hidden from never see it, its presents, its receipts or its cost in any total.</p>
 <h3>People</h3>${ppl?`<ul class="ctul">${ppl}</ul>`:'<p class="m">No people yet.</p>'}
 <h3>Presents you hid</h3>${itl?`<ul class="ctul">${itl}</ul>`:'<p class="m">None. To hide one present, open it and tap Who can see it.</p>'}`;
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
 try{await writeProfile(d)}catch(e){note(/unhide|only for me/i.test(e.message)?e.message:oops(e,'change who sees them'),1);await fetchProfile();emitProf();return}
 await fetchItems();emitItems();emitProf();
 note(v.pv?`${p.name} and their presents are now only for your eyes.`:v.hf.length?`${p.name} and their presents are now hidden from ${memberName(v.hf[0])}. Everyone else on the list still sees them.`:`${p.name} is shared with the list.`)}

/* ---------- public surface for the page ---------- */
let ok;const ready=new Promise(r=>ok=r);
const rpcOf=async(n,a)=>{const {data,error}=await sb.rpc(n,a);if(error)throw errOf(error);return data};
window.CT={ready,household,admin:()=>ADMIN,me:()=>USER&&USER.id,members:loadMembers,mem:()=>MEM,memberName,
 othersOf:pid=>locked(cache.people.find(p=>p.id===pid)?.hs),
 hidChanged:async()=>{await fetchItems();emitItems()},
 /* Dec 9 (Jake): where a photo of what was bought goes. Someone else's wish keeps it on the wish's copy, which the wisher never gets,
    so only whoever may change that copy (its buyer, or a parent) may add it. No copy yet means this person's own mark is still saving. Anything else keeps it on the present itself. '' = can't. */
 photoSpot:id=>{const d=cache.items.get(id);if(!d||id.startsWith(WP))return'';if(!wishy(d))return id;const c=cache.items.get(WP+id);return !c||c.mine||isPar()?WP+id:''},
 listName:()=>cur().name||'',
 otherLists:()=>HH.filter(h=>!h.arch&&h.id!==HID).map(h=>({id:h.id,name:h.name||'Gift list'})),
 moveItem,
 /* Email updates (Jake, Dec 22): connected addresses and orders found in them, the people on any of your lists, and the mail function. */
 mail:{list:()=>rpcOf('mail_list'),open:()=>rpcOf('mail_open'),never:()=>rpcOf('mail_never'),remove:id=>rpcOf('mail_remove',{p_id:id}),read:ids=>mailFn({action:'read',ids}),set:(id,st)=>rpcOf('mail_find_set',{p_id:id,p_state:st}),call:mailFn,link:(id,i,item,hid)=>rpcOf('mail_find_link',{p_id:id,p_i:i,p_hid:hid||HID,p_item:item}),
  presents:async hid=>{const {data,error}=await sb.from('items').select('id,data').eq('household_id',hid);if(error)throw errOf(error);return(data||[]).filter(r=>!String(r.id).startsWith(WP)&&!r.data?.gone&&r.data?.name).map(r=>({id:r.id,name:String(r.data.name),for:Array.isArray(r.data.for)?r.data.for:[],bought:!!Object.keys(r.data.got||{}).length,price:typeof r.data.price==='number'?r.data.price:null,cat:r.data.cat||''}))},seen:id=>rpcOf('mail_news_seen',{p_id:id}),picDone:(id,i)=>rpcOf('mail_photo_done',{p_id:id,p_i:i}),back:(id,days)=>rpcOf('mail_set_back',{p_id:id,p_days:days}),
  hid:()=>HID,lists:()=>HH.filter(h=>!h.arch).map(h=>({id:h.id,name:h.name||'Gift list'})),go:goList,
  people:async hid=>{const {data,error}=await sb.from('people').select('id,data').eq('household_id',hid);if(error)throw errOf(error);return(data||[]).map(r=>({id:r.id,name:String(r.data?.name||'')})).filter(p=>p.name)},
  /* Add a person from an order (Jake, Dec 23): a list's other members, your own entry and who it's hidden from, a new person with
     the members hidden from them and whether they see their own list, and who can see your own entry. Same rules as everywhere. */
  members:async hid=>{const {data,error}=await sb.from('household_members').select('user_id,display_name').eq('household_id',hid);if(error)throw errOf(error);
   /* the name they go by on that list, or on this one; never a name built from their sign-in email (Jake, Dec 18). em is only for matching a typed name. */
   const pp=hid===HID?cache.people.map(p=>({name:p.name,member:p.member||''})):((await sb.from('people').select('data').eq('household_id',hid)).data||[]).map(r=>({name:String(r.data?.name||''),member:r.data?.member||''})).filter(p=>p.name);let n=0;
   return(data||[]).filter(r=>r.user_id!==USER.id).map(r=>{const d=String(r.display_name||'');return{id:r.user_id,em:d.split('@')[0].toLowerCase().replace(/[^a-z]/g,''),
    name:pp.find(p=>p.member===r.user_id)?.name||cache.people.find(p=>p.member===r.user_id)?.name||nameByEmail(pp,d)||(d&&!/@/.test(d)?d:'')||('A member'+(++n>1?' '+n:''))}})},
  me:async hid=>{const {data,error}=await sb.rpc('list_names',{p_household:hid});if(error)throw errOf(error);const m=(data||[]).find(n=>n.me);if(!m)return null;
   const h=await rpcOf('my_entry_hides',{p_household:hid});return{id:m.id,name:String(m.name||''),hides:h||[]}},
  addPerson:async(hid,p)=>{const id='p'+Date.now().toString(36)+Math.random().toString(36).slice(2,8),n=String(p.name||'').trim().slice(0,40);if(!n)throw Object.assign(new Error('name'),{code:'failed'});
   const data={name:n,grp:HH.find(h=>h.id===hid)?.lk==='family'?'family':'friends',ord:999,...(p.me?{member:USER.id}:p.own?{own:true}:{})};
   const {error}=await sb.from('people').insert({household_id:hid,id,data,hides:Object.fromEntries((p.hide||[]).map(u=>[u,USER.id]))});if(error)throw errOf(error);
   if(hid===HID){await fetchProfile();emitProf()}return id},
  myHides:async(hid,hide)=>{await rpcOf('set_my_entry_hides',{p_household:hid,p_hide:hide||[]});if(hid===HID){await fetchProfile();emitProf()}}},
 newList:bl=>{if(HH.filter(h=>!h.arch).length>=10)return 'You have 10 open lists. Archive one to start another.';setupList(false,bl);return ''},
 /* Dec 9 review: the gift exchange setup saves (Secret Santa, White Elephant, budget, date), for the page to show. */
 exchange:()=>{const x=cache.ex;return x&&typeof x==='object'?{ss:x.ss===true,we:x.we===true,budget:typeof x.budget==='number'&&x.budget>0?x.budget:null,date:typeof x.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x.date)?x.date:null}:null},
 kid:()=>{const h=cur();return h.lk==='family'&&h.me==='child'},
 /* Secret Santa draw (Dec 11): the server keeps who drew whom; this only asks for the state and your own name. */
 exState:()=>rpcOf('ex_state',{p_household:HID}),
 ss:{state:()=>rpcOf('ss_state',{p_household:HID}),start:ids=>rpcOf('ss_start',{p_household:HID,p_people:ids}),stop:()=>rpcOf('ss_stop',{p_household:HID}),draw:(pid,code)=>rpcOf('ss_draw',{p_household:HID,p_person:pid,p_code:code||null})},
 /* Start over may remove: presents you added, plus, for the list's owner, early presents saved before creators were recorded. */
 mayClear:id=>cache.mine.has(id)||(ROLE==='owner'&&!!cache.nobody?.has(id)),
 /* Who is signed in, so a deleted present records who deleted it. Delete forever needs no check here: the list's rules decide (a child sees and removes only their own presents; parents may remove anything they see, a child's wish included). */
 uid:()=>USER?.id||'',
 where:()=>{const hh=cur(),n=hh.name||'your list';
  if(hh.arch)return{h:'Archived list: '+n,m:'Kept for review. Nothing on it can be changed. Its owner can bring it back from Your lists.'};
  return{h:({friends:'Friends list: ',exchange:'Gift exchange: '}[hh.lk]||'Family list: ')+n,m:hh.lk==='exchange'?'Saved online. You only see your own wishes and the wishes of the person you drew. Nobody sees who drew whom.':hh.lk==='friends'?'Saved online. Everyone on this list is equal: you each see everyone\'s wishes and only the presents you add.':hh.me==='child'?'Saved online. You see everyone\'s wishes and the presents you add. Parents on this list see your presents too.':'Saved online, so it\'s on any device you sign in on. Parents see everything on this list, except anything another parent hid from them or marked Only me, and presents other people add for them.'}},
 list:()=>{const h=cur();return{kind:h.lk,me:h.me,archived:h.arch,runs:runs(),bday:h.bf||'',look:h.look||''}},
 /* Feedback bubble (Dec 11): add one row; nobody can read the table from the page. */
 feedback:async f=>{const {error}=await sb.from('feedback').insert({household:HID||null,name:f.name||null,kind:f.kind,body:f.body,page:f.page,version:f.version,shot:f.shot||null});if(error)throw errOf(error)},
 /* My wishes (Dec 9): add the entry linked to this account when the list has none, and invite people to the list. */
 addMe:async name=>{const n=String(name||'').trim().slice(0,40);if(!n)throw Object.assign(new Error('name'),{code:'failed'});
  const id='p'+Date.now().toString(36)+Math.random().toString(36).slice(2,8);
  const {error}=await sb.from('people').insert({household_id:HID,id,data:{name:n,grp:cur().lk==='family'?'family':'friends',member:USER.id,ord:999}});if(error)throw errOf(error);
  await fetchProfile();emitProf();return id},
 invite:async()=>{if(!runs()||cur().arch)return false;await household();const i=document.querySelector('#ctIvP');if(i){i.scrollIntoView({block:'center'});i.focus()}return true},
 owner:()=>{const o=MEM.find(m=>m.role==='owner');return o?memberName(o.id):''},
 /* Who can see a present (Dec 23). The server works out the names with the list's real rule (present_seers); birthdays for 18+ are
    set by the owner or a parent and never read back, only whether each member has one and is 18 or over. */
 see:{
  seers:(id,v)=>rpcOf('present_seers',{p_household:HID,p_item:id&&cache.items.has(id)?id:null,p_for:Array.isArray(v.for)?v.for:null,
   p_private:!!v.pv,p_hidden:Array.isArray(v.hx)?v.hx:[],p_vis:['all','some'].includes(v.vs)?v.vs:'list',p_shown:Array.isArray(v.st)?v.st:[],p_adult:!!v.ad}),
  births:()=>rpcOf('member_births',{p_household:HID}),
  setBirth:(u,d)=>rpcOf('set_member_birthday',{p_household:HID,p_user:u,p_born:d||null}),
  canBirth:()=>ROLE==='owner'||isPar(),
  setters:()=>[...(ROLE==='owner'||isPar()?[USER.id]:[]),...MEM.filter(m=>m.role==='owner'||(cur().lk==='family'&&m.kind==='parent')).map(m=>m.id)],
  kind:u=>u===USER?.id?(cur().lk==='family'&&cur().me==='child'?'child':'parent'):(MEM.find(m=>m.id===u)?.kind||'parent'),
  fam:()=>cur().lk==='family',
  locked:id=>locked(cache.items.get(id)?.hs),
  /* the 18+ word check (Dec 23): only the matched words come back; a slow or failed check just asks nothing */
  adult:texts=>Promise.race([rpcOf('adult_check',{p_household:HID,p_texts:texts.map(t=>String(t||'').slice(0,600))}),new Promise(r=>setTimeout(()=>r([]),4000))]).catch(()=>[]),
  hid:()=>HID,
  bd:u=>cache.people.find(p=>p.member===u)?.bd||''}};
window.claude={use:async k=>{await ready;
 if(k==='user')return{id:async()=>USER.id+'.'+HID,can:async()=>true};
 if(k==='db')return DB;
 if(k==='sample')return AI;
 return null}};

/* Push reminders (Jake, Dec 10): a fun nudge every few days until Christmas Eve. Turned on only by a tap, never on load.
   iPhones show them only once Checked Twice is on the Home Screen. Texts carry names and counts, never present names. */
const pushOK=()=>'serviceWorker' in navigator&&typeof PushManager!=='undefined'&&typeof Notification!=='undefined';
const pushSub=async()=>pushOK()?(await navigator.serviceWorker.ready).pushManager.getSubscription():null;
async function mailFn(body){const {data:s}=await sb.auth.getSession();const tok=s?.session?.access_token;if(!tok)return{error:'sign_in'};
 try{const r=await fetch(SB_URL+'/functions/v1/mail',{method:'POST',headers:{'Content-Type':'application/json',apikey:SB_KEY,Authorization:'Bearer '+tok},body:JSON.stringify(body)});return await r.json()}catch(e){return{error:'offline'}}}
async function pushFn(body){const {data:s}=await sb.auth.getSession();const tok=s?.session?.access_token||SB_KEY;
 const r=await fetch(SB_URL+'/functions/v1/push',{method:'POST',headers:{'Content-Type':'application/json',apikey:SB_KEY,Authorization:'Bearer '+tok},body:JSON.stringify(body)});return r.json().catch(()=>({}))}
async function pushOn(){const fail='Couldn\'t turn reminders on. Check your connection, close the app all the way, open it again, then tap Turn on reminders in Household.';
 if(Notification.permission!=='granted'&&await Notification.requestPermission()!=='granted')return 'Your phone didn\'t allow notifications. You can allow them for Checked Twice in your phone\'s Settings, then try again.';
 const {key}=await pushFn({action:'key'});if(!key)return fail;
 const k=Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-key.length%4)%4)),c=>c.charCodeAt(0));
 const s=await(await navigator.serviceWorker.ready).pushManager.subscribe({userVisibleOnly:true,applicationServerKey:k}).catch(()=>null);if(!s)return fail;
 const j=s.toJSON(),{data}=await sb.rpc('push_on',{p_endpoint:j.endpoint,p_p256dh:j.keys.p256dh,p_auth:j.keys.auth,p_tz:Intl.DateTimeFormat().resolvedOptions().timeZone});return data?'':fail}
async function pushOff(){const s=await pushSub().catch(()=>null);await sb.rpc('push_off',{p_endpoint:s?s.endpoint:null});if(s)await s.unsubscribe().catch(()=>{})}
async function pushIsOn(){const s=await pushSub().catch(()=>null);if(!s)return false;const {data}=await sb.rpc('push_is_on',{p_endpoint:s.endpoint});return !!data}
const PUSH_TXT='A fun nudge every few days until Christmas Eve about presents you still need to add or check off, and a heads-up a month before each birthday on your lists. It never shows what the presents are.';
/* The Reminders part of Household: fills itself in once it knows whether this phone can get them. */
async function pushRow(el){if(!el)return;
 if(!pushOK()||isIOS()&&!installed()){el.innerHTML=`<p class="m">${isIOS()?'To get reminders on an iPhone, add Checked Twice to your Home Screen first, open it from there and turn them on here.':'This browser can\'t show reminders.'}</p>${isIOS()?'<div class="shr"><span></span><span></span><button type="button" id="ctAdd">Show me how</button></div>':''}`;const ab=el.querySelector('#ctAdd');if(ab)ab.onclick=setupStart;return}
 const on=await pushIsOn();
 el.innerHTML=`<p class="m">${on?'On for this device. ':''}${PUSH_TXT}</p><div class="shr"><span></span><span></span><button type="button" id="ctPush">${on?'Turn off':'Turn on reminders'}</button></div>`;
 el.querySelector('#ctPush').onclick=async e=>{e.target.disabled=true;if(on){ls('ct-push-off','1');await pushOff();note('Reminders are off.')}else{ls('ct-push-off',null);const m=await pushOn().catch(()=>'Couldn\'t turn reminders on. Check your connection, then try again.');note(m||'Reminders are on. The first one comes within a few days.',!!m)}pushRow(el)}}
/* Phone setup (Jake, Dec 10): after sign-in, a few simple steps put Checked Twice on the Home Screen, tailored to the device
   they pick, then reminders get turned on from the installed app. Reminders are on by default; they turn them off in Household. */
const isIOS=()=>/iPhone|iPad|iPod/.test(navigator.userAgent)||(/Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>1);
const isAndroid=()=>/Android/.test(navigator.userAgent);
const installed=()=>!!(window.matchMedia&&matchMedia('(display-mode: standalone)').matches)||navigator.standalone===true;
const ls=(k,v)=>{try{if(v===undefined)return localStorage.getItem(k);if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v)}catch(e){return null}};
let BIP=null;addEventListener('beforeinstallprompt',e=>{e.preventDefault();BIP=e});
const svg=p=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const OI={phone:svg('<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/>'),droid:svg('<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M9 5h6"/>'),pc:svg('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>'),
 share:svg('<path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/>'),add:svg('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/>'),
 dots:svg('<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>'),tap:svg('<path d="M9 11V5a2 2 0 0 1 4 0v6"/><path d="M13 9a2 2 0 0 1 4 0v3a7 7 0 0 1-7 7h-.5A5.5 5.5 0 0 1 5 14l-1-2a1.5 1.5 0 0 1 2.6-1.5L9 13"/>'),
 home:svg('<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>'),bell:svg('<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21a2 2 0 0 0 4 0"/>'),globe:svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'),compass:svg('<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>'),lines:svg('<path d="M4 7h16M4 12h16M4 17h16"/>'),link:svg('<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1"/><path d="M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>')};
function obCSS(){if($('#obCss'))return;const st=document.createElement('style');st.id='obCss';st.textContent=`.ob{text-align:center}.ob h2{font:800 24px/1.15 Archivo,Inter,sans-serif;color:var(--head);margin:6px 0 8px}.ob>p{margin:0 auto 14px;max-width:34ch;color:var(--mute)}
.obdots{display:flex;gap:6px;justify-content:center;margin:2px 0 6px}.obdots i{width:7px;height:7px;border-radius:50%;background:var(--line)}.obdots i.on{background:var(--cran)}
.obd{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:8px 0 4px}.obd button{all:unset;box-sizing:border-box;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:8px;padding:16px 6px;border:1.5px solid var(--line);border-radius:14px;background:var(--card);font:600 15px Inter,sans-serif;color:var(--ink)}.obd button:focus-visible,.obd button:hover{border-color:var(--pine)}.obd svg{width:30px;height:30px;color:var(--pine)}
.ob ol{list-style:none;padding:0;margin:6px 0 14px;display:grid;gap:10px;text-align:left}.ob li{display:flex;gap:12px;align-items:center;border:1px solid var(--line);border-radius:12px;padding:12px;background:var(--card);font-size:15px;line-height:1.35}.ob li svg{flex:none;width:28px;height:28px;color:var(--pine)}.ob li b{color:var(--ink)}.ob li .n{flex:none;font:800 13px Archivo,sans-serif;color:#fff;background:var(--cran);width:22px;height:22px;border-radius:50%;display:grid;place-items:center}
.obgo{all:unset;box-sizing:border-box;cursor:pointer;display:block;width:100%;min-height:50px;line-height:50px;border-radius:12px;background:var(--pine);color:#fff;font:700 16px Inter,sans-serif;text-align:center}.oblater{all:unset;cursor:pointer;display:inline-block;margin:12px auto 0;color:var(--mute);font-size:14px;text-decoration:underline}.obbig{width:56px;height:56px;color:var(--gold);margin:4px auto 0;display:block}.obu{word-break:break-all;font-weight:600;color:var(--ink)}`;document.head.append(st)}
function obShow(h){obCSS();const s=sheet(`<div class="ob">${h}</div>`,true);return s.querySelector('.ob')}
const obDots=(n,of)=>`<div class="obdots" aria-hidden="true">${Array.from({length:of},(_,i)=>`<i class="${i<n?'on':''}"></i>`).join('')}</div>`;
const obClose=()=>{const s=$('#cth');if(s)s.hidden=true};
/* Step 1: which device. Step 2 on a phone: which browser they use (Jake, Dec 10: ask, don't steer to Safari). Step 3: that browser's own steps. */
window.ctSetup=()=>setupStart();
const brNow=()=>{const u=navigator.userAgent;if(isIOS())return /CriOS/.test(u)?'chrome':/FxiOS|EdgiOS|OPiOS|GSA\/|FBAN|FBAV|Instagram/.test(u)?'other':'safari';
 if(isAndroid())return /SamsungBrowser/.test(u)?'samsung':/Firefox|EdgA|OPR|FBAN|FBAV|Instagram|; wv\)/.test(u)?'other':'chrome';return ''};
const BR={chrome:'Chrome',safari:'Safari',samsung:'Samsung Internet',other:'your browser'};
const obTiles=(a,k)=>`<div class="obd">${a.map(([v,ic,t])=>`<button type="button" data-${k}="${v}">${ic}${t}</button>`).join('')}</div>`;
function setupStart(){const o=obShow(`${obDots(1,4)}<h2 id="cthT">Put Checked Twice on your phone</h2><p>It opens like an app and gives you ${cur()?.bf?'a heads-up before the birthday':'a reminder before Christmas'}. Which device are you using?</p>
 ${obTiles([['ios',OI.phone,'iPhone'],['android',OI.droid,'Android'],['pc',OI.pc,'Computer']],'dv')}<button type="button" class="oblater" data-ob="later">Maybe later</button>`);
 o.onclick=e=>{const b=e.target.closest('[data-dv],[data-ob]');if(!b)return;if(b.dataset.ob){TOUR=0;return obClose()}const dv=b.dataset.dv;dv==='pc'||installed()&&(dv==='ios'?isIOS():isAndroid())?setupSteps(dv,''):setupBrowser(dv)}}
function setupBrowser(dv){const now=(dv==='ios'?isIOS():isAndroid())&&brNow(),bs=[['chrome',OI.globe,'Chrome'],dv==='ios'?['safari',OI.compass,'Safari']:['samsung',OI.globe,'Samsung Internet'],['other',OI.dots,'Something else']].sort((a,b)=>(b[0]===now)-(a[0]===now));/* the one they're in first, then Chrome */
 const o=obShow(`${obDots(2,4)}<h2 id="cthT">Which browser do you use?</h2><p>The steps are a little different in each one.</p>
 ${obTiles(bs,'br')}<button type="button" class="oblater" data-ob="back">Pick another device</button>`);
 o.onclick=e=>{const b=e.target.closest('[data-br],[data-ob]');if(!b)return;if(b.dataset.ob)return setupStart();setupSteps(dv,b.dataset.br)}}
function setupSteps(dv,br){const url=location.origin+location.pathname,dvHere=dv==='ios'?isIOS():dv==='android'?isAndroid():!isIOS()&&!isAndroid(),have=dvHere&&installed(),here=dvHere&&(dv==='pc'||have||br===brNow());
 const li=(i,ic,t)=>`<li><span class="n">${i}</span>${ic}<span>${t}</span></li>`,ol=a=>`<ol>${a.map((x,i)=>li(i+1,x[0],x[1])).join('')}</ol>`;let h,go='Done';
 const open=[OI.home,'Open <b>Checked Twice</b> from your Home Screen. Sign in once more if it asks.'],add=[OI.tap,'If you see <b>Open as Web App</b>, leave it on. Then tap <b>Add</b>.'];
 const name=BR[br],where=!here&&dv!=='pc'?`<p>${br==='other'?'Open this page':`Open this page in <b>${name}</b>`}${dvHere?'':` on your ${dv==='ios'?'iPhone':'Android phone'}`}:<br><span class="obu">${esc(url)}</span></p>`:'';
 const other='<p class="m">Don\'t see <b>Add to Home Screen</b>? Some browsers can\'t do it. Open this page in Chrome'+(dv==='ios'?' or Safari':'')+' and try there.</p>';
 if(dv==='pc')h=`<h2 id="cthT">You're set on this computer</h2><p>Checked Twice works right here in your browser.${TOUR&&pushOK()?'':' To get reminders, open it on your phone and add it to your Home Screen.'}</p>`;
 else if(have)h=`<h2 id="cthT">You already have it</h2><p>Checked Twice is on your Home Screen, and that's where you're using it now.</p>`;
 else if(dv==='ios')h=`<h2 id="cthT">Add it to your Home Screen</h2>${where}${ol(br==='chrome'?[[OI.share,'Tap the <b>Share</b> button in the address bar at the top of Chrome.'],[OI.add,'Tap <b>Add to Home Screen</b>. Scroll down if you don\'t see it.'],add,open]
  :br==='safari'?[[OI.share,'Tap the <b>Share</b> button at the bottom of Safari. Don\'t see it? Tap the <b>&middot;&middot;&middot;</b> button first.'],[OI.add,'Tap <b>Add to Home Screen</b>. Scroll down if you don\'t see it.'],add,open]
  :[[OI.share,'Tap your browser\'s <b>Share</b> button. It may be inside its menu.'],[OI.add,'Tap <b>Add to Home Screen</b>.'],[OI.tap,'Tap <b>Add</b>.'],open])}${br==='other'?other:''}`;
 else{h=`<h2 id="cthT">Add it to your Home Screen</h2>${where}${here&&br==='chrome'&&BIP?'':ol(br==='chrome'?[[OI.dots,'Tap the <b>menu</b> (three dots) at the top right of Chrome.'],[OI.add,'Tap <b>Add to Home screen</b> or <b>Install app</b>.'],[OI.tap,'Tap <b>Install</b>.'],open]
  :br==='samsung'?[[OI.lines,'Tap the <b>menu</b> (three lines) at the bottom of Samsung Internet.'],[OI.add,'Tap <b>Add page to</b>, then <b>Home screen</b>.'],[OI.tap,'Tap <b>Add</b>.'],open]
  :[[OI.dots,'Open your browser\'s <b>menu</b>.'],[OI.add,'Tap <b>Add to Home screen</b> or <b>Install</b>.'],[OI.tap,'Tap <b>Add</b>.'],open])}${br==='other'?other:''}`;if(here&&br==='chrome'&&BIP)go='Install Checked Twice'}
 if(where&&dvHere)go='Copy link';
 const o=obShow(`${obDots(3,4)}${h}<button type="button" class="obgo" data-ob="go">${go}</button><button type="button" class="oblater" data-ob="back">${!br?'Pick another device':'Pick another browser'}</button>`);
 o.onclick=async e=>{const b=e.target.closest('[data-ob]');if(!b)return;if(b.dataset.ob==='back')return br?setupBrowser(dv):setupStart();
  if(go==='Copy link'){try{await navigator.clipboard.writeText(url);b.textContent='Copied. Now open '+(br==='other'?'your browser':name)}catch(x){b.textContent=url}go='Done';return}
  if(BIP&&go!=='Done'){BIP.prompt();const r=await BIP.userChoice.catch(()=>({}));BIP=null;if(r.outcome==='accepted'){ls('ct-a2hs','done');obClose();note('Added. Open Checked Twice from your Home Screen.');return}return setupSteps(dv,br)}
  if(TOUR){TOUR=0;if(pushOK()&&!ls('ct-push-off'))return remindStep()}obClose()}}
/* Step 3, in the installed app: reminders are on by default, and the phone needs one tap to allow them. */
function remindStep(){const o=obShow(`${obDots(4,4)}${OI.bell.replace('<svg','<svg class="obbig"')}<h2 id="cthT">One tap for reminders</h2><p>${PUSH_TXT}</p><button type="button" class="obgo" data-ob="go">Allow reminders</button><p class="m" style="margin:8px 0 0">${isIOS()||isAndroid()?'Your phone':'Your browser'} will ask you to allow notifications. You can turn reminders off any time in Household.</p><button type="button" class="oblater" data-ob="later">Not now</button>`);
 o.onclick=async e=>{const b=e.target.closest('[data-ob]');if(!b)return;if(b.dataset.ob==='later'){obClose();return}b.disabled=true;const m=await pushOn().catch(()=>'Couldn\'t turn reminders on. Check your connection, then tap Turn on reminders in Household.');obClose();note(m||'All set. Your first reminder comes within a few days.',!!m)}}
const askAdd=()=>{const o=obShow(`${OI.home.replace('<svg','<svg class="obbig"')}<h2 id="cthT">Add Checked Twice to your Home Screen?</h2><p>Would you like to add Checked Twice as an app on your phone's Home Screen? It takes a few taps.</p><button type="button" class="obgo" data-ob="go">Yes, show me how</button><button type="button" class="oblater" data-ob="later">Not now</button>`);
 o.onclick=e=>{const b=e.target.closest('[data-ob]');if(!b)return;if(b.dataset.ob==='later')obClose();else setupStart()}};
/* Runs once per app open, after the list shows. */
/* The guided tour no longer opens by itself, here either (Jake's list C20; reviewer, Dec 12): Take the tour in How this page works starts it. */
const setupCheck=()=>setupRun();
async function setupRun(){const sh=$('#cth');if(sh&&!sh.hidden){setTimeout(()=>setupCheck().catch(()=>{}),3000);return 'wait'}/* wait for list setup or any open sheet */
 if(ADMIN&&!ls('ct-setup2')){ls('ct-setup2','1');ls('ct-tour:seen',null);if(!ls('ct-a2hs'))ls('ct-a2hs',installed()?'done':'1');TOUR=1;setupStart();return}/* the owner sees the whole setup once (Jake, Dec 10) */
 if(installed()){ls('ct-a2hs','done');
  if(!pushOK()||ls('ct-push-off'))return;
  if(Notification.permission==='granted'){if(!(await pushIsOn().catch(()=>true)))pushOn().catch(()=>{});return}
  if(Notification.permission==='default'){const n=+(ls('ct-push-n')||0);if(n<3){ls('ct-push-n',String(n+1));remindStep()}}return}
 if(pushOK()&&Notification.permission==='granted'&&!ls('ct-push-off')&&!(await pushIsOn().catch(()=>true)))pushOn().catch(()=>{});
 const st=ls('ct-a2hs');if(st==='done')return;const n=+(st||0),phone=isIOS()||isAndroid();
 if(n===0){ls('ct-a2hs','1');setupStart();return}
 if(phone&&n<4){ls('ct-a2hs',String(n+1));askAdd()}}

/* Owner-only Activity page. The server answers only the app's owner; everyone else never sees the button. */
let TOUR=0,ADMIN=false,SHOP=false;
/* Jake (Dec 10): "I'm going out shopping", for every member of a list (public.can_shop(), widened Dec 12). Asks where (a ZIP code or a place in town), searches every present
   still to buy, and gives each person a short list: favorites first, then the best store price nearby, with the best online price
   beside it, and the stores worth a stop. Every price shows its store and links to its listing; nothing is guessed. */
function shopBtn(n=0){if(!SHOP||$('#shopGo'))return;const h=$('header .hd');if(!h){if(n<40)setTimeout(()=>shopBtn(n+1),250);return}
 h.insertAdjacentHTML('afterend','<button type="button" id="shopGo" class="cthb" data-ct="shop"><svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-2px;margin-right:6px"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18M16 10a4 4 0 0 1-8 0"/></svg><span id="shopGoT"></span></button>');shopLbl(SL)}
/* One search at a time. While it runs, the wheel can be hidden and the search keeps going; the button shows its progress. */
let SJ=null,SRES='';
let SL='';const shopLbl=t=>{SL=t||'';const b=$('#shopGoT');if(b)b.textContent=SL||"I'm going out shopping"};
function shopWheel(show){let w=$('#shopW');
 if(!w){w=document.createElement('div');w.id='shopW';w.className='shs';w.setAttribute('role','dialog');w.setAttribute('aria-label','Shopping search');
  w.innerHTML='<div class="shp shwb"><div class="shwr"><svg viewBox="0 0 100 100" width="132" height="132" aria-hidden="true"><circle cx="50" cy="50" r="44" fill="none" stroke="var(--line,#e5ddd5)" stroke-width="8"/><circle id="shopArc" cx="50" cy="50" r="44" fill="none" stroke="#1E4A38" stroke-width="8" stroke-linecap="round" stroke-dasharray="276.5" stroke-dashoffset="276.5" transform="rotate(-90 50 50)" style="transition:stroke-dashoffset .4s"/></svg><b id="shopWN"></b></div><p id="shopWA" class="m"></p><p id="shopWT" aria-live="polite"></p><button type="button" class="btn ghost" id="shopWH">Hide, keep searching</button></div>';
  w.addEventListener('click',e=>{if(e.target===w||e.target.id==='shopWH')shopWheel(false)});document.body.append(w)}
 if(show!==undefined){w.hidden=!show;if(SJ)SJ.hid=!show}shopTick()}
function shopTick(){if(!SJ)return;const w=$('#shopW'),k=`${SJ.done} of ${SJ.n}`;shopLbl('Searching '+k+'…');if(!w)return;
 w.querySelector('#shopWN').textContent=k;w.querySelector('#shopWA').textContent='Shopping near '+SJ.area;
 w.querySelector('#shopWT').textContent=SJ.now?'Checking '+SJ.now:'Finding stores';w.querySelector('#shopArc').setAttribute('stroke-dashoffset',String(276.5*(1-SJ.done/Math.max(1,SJ.n))))}
function shopping(){if(SJ)return shopWheel(true);if(SRES){const h=SRES;SRES='';shopLbl();return shopSheet(h)}const a=ls('ct.shopArea')||'';
 const s=sheet(`<h2 id="cthT">Where are you shopping?</h2><p class="m">A ${zipW()} or a place in town.</p><form class="shu" id="shopF"><input id="shopA" maxlength="80" autocomplete="postal-code" placeholder="${CC()==='ca'?'Postal code, or a place in town':'ZIP code, or a place like The Village Meridian'}" value="${esc(a)}" required><button class="shc"${shopAll().length?'':' disabled aria-disabled="true"'}>Go</button></form>${shopAll().length?'':`<p class="m" role="status">${esc(shopEmpty())}</p>`}${shopPicker()}${shopLoc()?'<p class="m">Store prices from your last search are marked on your list. <button type="button" class="lnk" id="shopClr">Clear them</button></p>':''}`);
 shopPickWire(s);s.querySelector('#shopF').addEventListener('submit',e=>{e.preventDefault();const v=s.querySelector('#shopA').value.trim();if(!v)return;if(!shopTodo().length){s.querySelector('#spkE').hidden=false;return}ls('ct.shopArea',v);$('#cth').hidden=true;shopRun(v)});
 const c=s.querySelector('#shopClr');if(c)c.onclick=()=>{ls('ct.shopLoc',null);dispatchEvent(new Event('ct-shop'));$('#cth').hidden=true};
 setTimeout(()=>s.querySelector('#shopA').focus(),50)}
/* Jake (Dec 11): presents with a store price near him are marked on the list (Best when the store beats online and the
   saved price). Each list keeps the order picked on its sort button. Kept on this device for 12 hours; only the person who searched sees them. */
const shopLoc=()=>{try{const d=JSON.parse(ls('ct.shopLoc')||'null');return d&&Date.now()-d.at<432e5?d:null}catch(e){return null}};
const usd=n=>'$'+Number(n).toFixed(2),slk=(o,t)=>/^https:\/\//.test(o.url||'')?`<a href="${esc(o.url)}" target="_blank" rel="noopener">${t}</a>`:t;
/* Best is worked out when the card draws, against the price saved on the present now, so an edited price or an older search never shows a wrong Best. */
const shopBest=(m,p)=>!!m.web&&m.loc.price<m.web.price&&(typeof p!=='number'||!(p>0)||m.loc.price<p);
window.shopOffer=id=>{const d=shopLoc(),m=d&&d.items[id];return m?m.loc:null};
window.shopMark=(id,p)=>{const d=shopLoc(),m=d&&d.items[id];if(!m)return'';const bt=shopBest(m,p);
 return `<div class="shm${bt?' best':''}"><span class="shmt">${bt?'Best: ':''}<b>${usd(m.loc.price)}</b> at ${slk(m.loc,esc(m.loc.store))}, in store near you${bt?`, saves ${usd((p>0?p:m.web.price)-m.loc.price)}`:''}</span><button type="button" class="ibh" data-act="buyat" data-i="loc">I bought it here</button></div>`};
/* The search and its results are shared with shop.html (shopview.js), so the site and the two lists show the same thing. */
const SMSG={busy_today:'Today\'s store searches are used up. Try again tomorrow.',not_granted:'Store searches aren\'t switched on for this list yet. Ask the list\'s owner to turn them on.',session_expired:'You were signed out. Sign in again, then search again.'};
/* Jake (Dec 12): "I'm going out shopping should give the option to select specific presents (or, not)". Every present still to
   get starts ticked, so Go without opening Pick presents searches them all, as before. Unticked ones stay unticked until the page reloads. */
const SKIP=window.shopSkip=window.shopSkip||new Set(),shopAll=()=>window.shopRows?window.shopRows():[],shopEmpty=()=>window.shopEmpty?window.shopEmpty():'Nothing left to buy.',shopTodo=()=>shopAll().filter(r=>!SKIP.has(r.id));
const spkN=()=>{const n=shopAll().length,k=shopTodo().length;return k===n?`all ${n}`:`${k} of ${n}`};
function shopPicker(){const R=shopAll();if(R.length<2)return'';return `<details class="spk"><summary>Pick presents <span id="spkN">(${spkN()})</span></summary><p class="m"><button type="button" class="lnk" data-sa="1">Select all</button> · <button type="button" class="lnk" data-sa="0">Select none</button></p><div class="spl">${R.map(r=>`<label><input type="checkbox" value="${esc(r.id)}"${SKIP.has(r.id)?'':' checked'}><span><b>${esc(r.name)}</b> <small>for ${esc(r.who.join(', '))}</small></span></label>`).join('')}</div></details><p class="err" id="spkE" hidden>Tick at least one present, or tap Select all.</p>`}
function shopPickWire(s){const d=s.querySelector('.spk');if(!d)return;const upd=()=>{s.querySelector('#spkN').textContent=`(${spkN()})`;s.querySelector('#spkE').hidden=true};
 d.addEventListener('change',e=>{const c=e.target;if(c.type!=='checkbox')return;c.checked?SKIP.delete(c.value):SKIP.add(c.value);upd()});
 d.addEventListener('click',e=>{const b=e.target.closest('[data-sa]');if(!b)return;const on=b.dataset.sa==='1';d.querySelectorAll('input[type=checkbox]').forEach(c=>{c.checked=on;on?SKIP.delete(c.value):SKIP.add(c.value)});upd()})}
async function shopRun(area){if(SJ)return shopWheel(true);const todo=shopTodo();
 if(!todo.length){sheet(shopAll().length?'<h2 id="cthT">No presents picked</h2><p>Tap I\'m going out shopping, open Pick presents and tick at least one.</p>':`<h2 id="cthT">Nothing left to buy</h2><p>${esc(shopEmpty())}</p>`);return}
 SJ={area,done:0,n:Math.min(25,todo.length),now:'',hid:false};SRES='';shopWheel(true);
 const S=await CTShop.run(area,todo,callAI,x=>{SJ.done=x.done;SJ.now=x.now;shopTick()});
 /* Reviewer (Dec 11): Best only when it beats both the lowest online price and the price saved on the present. */
 const items={};for(const r of S.list)if(r.loc&&r.id)items[r.id]={loc:r.loc,web:r.web||null};
 ls('ct.shopLoc',JSON.stringify({area,at:Date.now(),items}));dispatchEvent(new Event('ct-shop'));
 const nl=Object.keys(items).length;
 const html=`<div class="rs"><h2 id="cthT">Shopping near ${esc(area)}</h2>${nl?`<p>${nl===1?'1 present has a store price near you. It\'s marked on your list.':`${nl} presents have a store price near you. They\'re marked on your list.`}</p>`:''}${CTShop.html(S,SMSG,todo.length)}</div>
  <form class="shu" id="shopF2"><input id="shopA2" maxlength="80" autocomplete="postal-code" aria-label="${zipW()} or a place in town" placeholder="${CC()==='ca'?'Postal code':'ZIP code'}, or a place in town"><button class="shc">Search another area</button></form>`;
 SJ=null;const w=$('#shopW');if(w)w.hidden=true;
 const c=$('#cth');if(c&&!c.hidden){SRES=html;shopLbl('Shopping results are ready')}else{shopLbl();shopSheet(html)}}
/* I bought it here on a result (coordinator, Dec 16): close the results and open Bought it with that store and price. */
function shopSheet(h){const s=sheet(h),f=s.querySelector('#shopF2');if(!s.dataset.sbound){s.dataset.sbound=1;CTShop.bind(s,(r,o)=>{if(!s.querySelector('.rs'))return;s.hidden=true;window.ctBuyAt?.(r.id,o)})}if(f)f.addEventListener('submit',e=>{e.preventDefault();const v=f.querySelector('input').value.trim();if(v){ls('ct.shopArea',v);$('#cth').hidden=true;shopRun(v)}})}
/* Usage (Jake, Dec 19: "Build the usage page"). Owner only: the server refuses anyone else (activity_report checks app_admins).
   One row per person and per list. The app doesn't record who tapped bought, so bought means presents marked bought on that list, by anyone. */
async function activity(){const hd=`<div class="lph"><button type="button" class="lpbk" data-cthx aria-label="Back">${ico('back')}</button></div><h2 id="cthT" class="lpttl">Usage</h2>`;
 const s=sheet(hd+'<p class="lpsub">Loading…</p>',false,true).querySelector('.shp');
 const {data:d,error}=await sb.rpc('activity_report');
 if(error||!d){s.innerHTML=hd+'<p class="err" role="alert">Couldn\'t load usage. Check your connection, then go back and open Usage again.</p>';return}
 const day=t=>t?new Date(t).toLocaleDateString([],{month:'short',day:'numeric'}):'never',usd=n=>'$'+Number(n||0).toFixed(2),pl=(n,w)=>n+' '+(n===1?w:{person:'people',search:'searches'}[w]||w+'s');
 const first=e=>{const w=String(e||'').split('@')[0].split(/[._\-+0-9]+/).filter(Boolean)[0];return w?w[0].toUpperCase()+w.slice(1):'No name yet'},who=p=>p.name||first(p.email),T=(d.people||[]).filter(p=>p.test).length;
 const tile=(v,l)=>`<div class="ustile"><b>${v}</b><span>${l}</span></div>`;
 const when=t=>t?new Date(t).toLocaleString([],{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'never';
 const person=p=>`<li class="lpr usr${p.test?' ust':''}"><div class="lpt"><b>${esc(who(p))}${p.test?' <i>test</i>':''}</b><span>Last active ${when(p.last_active||p.last_in)} · ${pl(p.signins||0,'sign-in')}</span><span>Joined ${day(p.joined)} · ${p.last_in?'last sign-in '+day(p.last_in):'never signed in'} · used ${pl(p.days||0,'day')}</span><span>${pl(p.presents,'present')} added · ${p.bought} bought on their lists · on ${pl(p.lists,'list')}</span>${p.last_change||p.ai_calls?`<span>${[p.last_change?'last change '+day(p.last_change):'',p.ai_calls?pl(p.ai_calls,'search')+', '+usd(p.ai_cost):''].filter(Boolean).join(' · ').replace(/^l/,'L')}</span>`:''}</div></li>`;
 const list=l=>`<li class="lpr usr${l.test?' ust':''}"><div class="lpt"><b>${esc(l.name||'Gift list')}${l.archived?' <i>put away</i>':''}${l.test?' <i>test</i>':''}</b><span>Owner ${esc(l.owner?(/[.@_\-+0-9]/.test(l.owner)||l.owner===l.owner.toLowerCase()?first(l.owner):l.owner):'unknown')} · ${pl(l.members,'person')}</span><span>${pl(l.presents,'present')} · ${l.bought} bought${l.last_change?' · last change '+day(l.last_change):''}</span></div></li>`;
 s.innerHTML=`${hd}<p class="lpsub">Only you can see this page.</p>
 <div class="usg">${tile(d.signups-(d.tests||0),'accounts')}${tile(d.active_week,'active this week')}${tile(d.empty,'haven\'t added anything')}${tile(usd(d.ai_cost),'search cost, '+usd(d.ai_cost_week)+' this week')}</div>
 ${T?`<label class="ustog"><input type="checkbox" id="ctUt"> Show ${pl(T,'test account')}</label>`:''}
 <h3 class="lpg">People</h3><ul class="lpc us" id="ctUp">${(d.people||[]).map(person).join('')}</ul>
 <p class="lpnote">Last active updates while the app is open. Sign-ins counts each phone or computer someone signed in on and hasn't signed out of. Bought counts presents marked bought on lists they own, by anyone; the app doesn't record who tapped bought.</p>
 <h3 class="lpg">Lists</h3><ul class="lpc us">${(d.lists||[]).map(list).join('')}</ul>
 ${Number(d.ai_cost_anon)>0?`<p class="lpnote">People not signed in, or since removed: ${usd(d.ai_cost_anon)} of search cost.</p>`:''}
 <h3 class="lpg">Reminders</h3><p class="lpnote">Sends this phone the reminder you would get now, if reminders are on for it.</p><div class="ctend"><button type="button" class="shc" id="ctPt">Send test reminder</button></div>`;
 const ut=s.querySelector('#ctUt');if(ut)ut.onchange=()=>s.classList.toggle('usall',ut.checked);s.classList.remove('usall');
 s.querySelector('#ctPt').onclick=async e=>{e.target.disabled=true;const r=await pushFn({action:'test'}).catch(()=>({}));e.target.disabled=false;
  note(r.sent?'Sent. It should show on this phone in a moment.':r.none?'Turn reminders on for this phone first, in Household, then try again.':r.gone?'This phone stopped accepting reminders. Turn them on again in Household.':'Couldn\'t send it. Check your connection, then try again.')}}

async function start(session){
 USER=session.user;ungate();
 try{await pickHousehold()}catch(e){gate(`<h1>Checked Twice</h1><p>${esc(oops(e,'open your list'))} If it keeps happening, sign out and sign in again.</p><button class="btn" onclick="location.reload()">Try again</button> <button class="btn ghost" id="ctSo">Sign out</button>`);$('#ctSo').onclick=async()=>{await sb.auth.signOut();location.reload()};return}
 AI=await aiStatus()?SAMPLE:null;
 loadMembers().then(()=>{if(cur()?.bf)emitItems()},()=>{});
 sb.rpc('is_app_admin').then(r=>{ADMIN=!!r.data},()=>{}).then(()=>sb.rpc('can_shop')).then(r=>{SHOP=ADMIN||!!(r&&r.data);shopBtn();if(SHOP)new MutationObserver(()=>shopBtn(40)).observe(document.body,{childList:true,subtree:true})},()=>{}).then(()=>setTimeout(()=>setupCheck().catch(()=>{}),1500));
 ok()}
let started=false;
let resetting=false;
sb.auth.onAuthStateChange((ev,session)=>{
 if(session&&!started&&!resetting&&(ev==='PASSWORD_RECOVERY'||RL.on)){resetting=true;newPwScreen(session);return}
 if(session&&!started&&!resetting){started=true;setTimeout(()=>start(session),0)}
 else if(!session&&started&&ev==='SIGNED_OUT'){location.reload()}});
sb.auth.getSession().then(({data})=>{if(!data.session&&!started&&!resetting)signInScreen(RL.on||RL.bad?'That reset link has run out or was already used. Tap Forgot your password? to get a new one.':'')});
document.addEventListener('click',e=>{const t=e.target.closest&&e.target.closest('[data-ct]');if(!t)return;e.preventDefault();({hh:household,lists,who:whoSees,act:activity,shop:shopping})[t.dataset.ct]?.()});
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
})();
