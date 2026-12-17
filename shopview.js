/* Checked Twice shopping search, shared by the site (ct.js) and the shopping page the Gift List and Boys' list open (shop.html),
   so all three search and show results the same way (Jake, Dec 8: "Each of the versions of the app should be built exactly the same way").
   CTShop.run searches every present; CTShop.html draws the results. Dec 12 rebuild: the three cheapest online prices side by side,
   each with its store's link and seller, and a plain line when nothing was found. */
(function(){
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const usd=n=>'$'+Number(n).toFixed(2),slk=(o,t)=>/^https:\/\//.test(o.url||'')?`<a href="${esc(o.url)}" target="_blank" rel="noopener">${t}</a>`:t;
/* Serper search credits: $50 for 50,000 after the free 2,500 (serper.dev, as read Dec 9 2026). */
/* Only what is billed counts (Dec 17): searches inside the free allowance cost $0. An older server sends no serper_billed. */
const bill=j=>typeof j.serper_billed==='number'?j.serper_billed:(j.serper||0);
const SERPER=0.001,STOP=['busy_today','not_granted','session_expired'];
async function run(area,rows,call,tick){const list=rows.slice(0,25).map(r=>({...r}));const S={area,list,done:0,now:'',cost:0,fail:0,stop:'',where:{loc:'',zip:''},near:[],top:[]};
 const up=()=>tick&&tick(S);up();
 /* Reviewer (Dec 14): the last place this device found makes Google prefer nearby places with names used in more than one state */
 try{let near=null;try{near=JSON.parse(localStorage.getItem('ct-near')||'null')}catch(e){}
 S.where=await call({mode:'where',area,near})||S.where;if(S.where.near)try{localStorage.setItem('ct-near',JSON.stringify(S.where.near))}catch(e){}
 S.cost+=(S.where.cost||0)+bill(S.where)*SERPER}catch(e){if(STOP.includes(e.code))S.stop=e.code}
 let i=S.stop?list.length:0;
 const one=async r=>{S.now=r.name;up();
  /* Jake, Dec 14 ("Quarter-zip: Search failed"): a search that drops on the way (a phone's network, a slow reply) is tried twice more before it counts as failed */
  for(let k=0;k<3;k++){try{const j=await call({mode:'shop',area,loc:S.where.loc||'',zip:S.where.zip||'',facts:{name:r.name,brand:r.brand,color:r.color,size:r.size,store:r.store,link:r.link,notes:r.notes}});r.offers=Array.isArray(j.offers)?j.offers:[];S.cost+=(j.cost||0)+bill(j)*SERPER;r.generic=j.generic===true;if(j.serpapi_month&&j.serpapi_month.limit>0)S.month=j.serpapi_month;break}
  catch(e){r.offers=null;if(STOP.includes(e.code)){S.stop=e.code;i=list.length;break}if(k<2)await new Promise(f=>setTimeout(f,1500*(k+1)))}}
  if(!r.offers)S.fail++;
  S.done++;up()};
 await Promise.all([0,1,2,3].map(async()=>{while(i<list.length)await one(list[i++])}));S.now='';up();
 /* Similar items (no exact match, Dec 17) are listed as similar and never send anyone to a store. */
 for(const r of list){const rk=x=>x.warn?3:x.in_stock===false?2:x.unchecked?1:0,o=(r.offers||[]).slice().sort((a,b)=>rk(a)-rk(b)||a.price-b.price);r.sims=o.filter(x=>x.match==='similar').slice(0,3);const e=o.filter(x=>x.match!=='similar');r.loc=e.find(x=>x.in_store);r.webs=e.filter(x=>!x.in_store).slice(0,3);r.web=r.webs[0]}
 const cnt={};for(const r of list)if(r.loc)cnt[r.loc.store]=(cnt[r.loc.store]||0)+1;S.cnt=cnt;
 S.top=Object.keys(cnt).sort((a,b)=>cnt[b]-cnt[a]).slice(0,6);
 if(S.top.length)try{const j=await call({mode:'stores',area,stores:S.top});S.near=j.stores||[];S.cost+=bill(j)*SERPER}catch(e){}
 return S}
const seller=o=>(o.legit==='marketplace'?` <span class="tag warn">${esc(o.seller&&o.seller!==o.store?'Sold by '+o.seller:'Marketplace seller')}</span>`:'')+(o.warn?' <span class="tag warn">Unusually low, check the shop</span>':'');
/* I bought it here on each price (coordinator, Dec 16: Shop had no bought choice), the same as Find best price: the site opens Bought it
   with this store and price; shop.html can't write to the list, so it copies them for the Bought form's Store box. */
const ibh=(r,o)=>r.id?` <button type="button" class="ibh" data-sb="${esc(r.id)}" data-nm="${esc(r.name)}" data-st="${esc(o.store)}" data-pr="${Number(o.price)}" data-u="${/^https:\/\//.test(o.url||'')?esc(o.url):''}">I bought it here</button>`:'';
const bind=(root,fn)=>root.addEventListener('click',e=>{const b=e.target.closest('[data-sb]');if(!b)return;const d=b.dataset;fn({id:d.sb,name:d.nm},{store:d.st,price:+d.pr,url:d.u},b)});
const chip=(o,r)=>`<span class="ofr">${slk(o,`<b>${usd(o.price)}</b> ${esc(o.store)}`)}${seller(o)}${o.match==='likely'?' <span class="tag">Color not shown</span>':''}${o.match==='similar'?' <span class="tag warn">Similar item</span>':''}${o.in_stock===false?' <span class="tag warn">Out of stock</span>':o.unchecked?' <span class="tag warn">Couldn\'t check stock</span>':''}${ibh(r||{},o)}</span>`;
function line(r){const l=r.loc,w=r.web,b=[];
 if(l)b.push('<span class="ofl">In store:</span> '+slk(l,`<b>${esc(l.store)} ${usd(l.price)}</b>`)+(l.in_stock===false?' · Out of stock':'')+ibh(r,l));
 if(w)b.push('<span class="ofl">Online:</span> '+r.webs.map(o=>chip(o,r)).join(' '));
 if(l&&w&&Math.abs(l.price-w.price)>=0.01)b.push(l.price<w.price?`Store is ${usd(w.price-l.price)} less than online`:`Online is ${usd(l.price-w.price)} less than the store`);
 if(!l&&!w&&r.sims&&r.sims.length)b.push('<span class="ofl">No exact match. Similar:</span> '+r.sims.map(o=>chip(o,r)).join(' '));
 if(r.generic)b.push('<span data-generic>Results will be thin for a general name. Add a brand, like Nike, for exact prices.</span>');
 if(!b.length)b.push(r.offers?'No store or online price found'+(r.price!=null&&r.store?`. Your saved price: ${esc(r.store)} ${usd(r.price)}`:''):"This search didn't finish. Search again to retry it.");
 return `<li>${r.star?'<span aria-label="Favorite">&#9734;</span> ':''}<b>${esc(r.name)}</b><div class="m ofs">${b.join('<br>')}</div></li>`}
/* Reviewer (Dec 12): "Online prices are below" only when there are some. */
function html(S,MSG,total){const {area,list}=S;
 if(S.stop&&!list.some(r=>r.offers))return `<p class="err">${esc(MSG[S.stop]||'The search failed. Try again.')}</p>`;
 const anyWeb=list.some(r=>r.web);
 const by={};for(const r of list)for(const w of(r.who&&r.who.length?r.who:['Not assigned yet']))(by[w]=by[w]||[]).push(r);
 const per=Object.keys(by).map(n=>`<h3>${esc(n)}</h3><ul>${by[n].sort((a,b)=>(a.loc?0:1)-(b.loc?0:1)||a.r-b.r||(a.loc?a.loc.price:1e9)-(b.loc?b.loc.price:1e9)).map(line).join('')}</ul>`).join('');
 const st=S.top.map(c=>{const m=S.near.find(x=>x.store===c&&x.name);return `<li><b>${esc(c)}</b>: ${S.cnt[c]} present${S.cnt[c]===1?'':'s'}${m?`<br><span class="m">${esc(m.name)}, ${esc(m.address)}</span>`:''}</li>`}).join('');
 const placed=!!(S.where.loc||S.where.zip);
 const head=st?`<h2>Stores to hit</h2><ul>${st}</ul>`
  :!placed?`<p>I couldn't find ${esc(area)} on the map, so stores near you weren't checked. Type a ZIP code below to see what's in stock nearby.${anyWeb?' Online prices are below.':''}</p>`
  :anyWeb?`<p>No store near ${esc(area)} shows these presents in stock. Online prices are below.</p>`
  :`<p>No store near ${esc(area)} and no online store showed a price for ${list.length===1?'this present':'these presents'}.</p>`;
 return `${head}${per}<p class="m" style="margin-top:14px">${total>list.length?`Searched the first ${list.length} of ${total} presents, favorites first. `:''}${S.fail?S.fail+' search'+(S.fail===1?'':'es')+' failed. ':''}This search cost ${'$'+S.cost.toFixed(4)}, counting only what was billed: AI, plus searches past the free allowance.${S.month?` Nearby searches this month: ${Number(S.month.used)} of ${Number(S.month.limit)}.`:''}</p>`}
window.CTShop={run,html,bind,usd,slk,esc,SERPER};
})();
