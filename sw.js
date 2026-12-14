/* Keeps the app shell available offline. Pages and scripts load from the network first, so updates show at once; the saved copy is used only when offline. Supabase calls are never cached. */
const C='ct-shell-v50',SHELL=['./','index.html','shopview.js','ct.js','ct.css','supabase.js','manifest.webmanifest','icons/icon-192.png','icons/touch-180.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
 // Pages are revalidated too, so a new version shows on the next open, not up to 10 minutes later.
 e.respondWith((e.request.mode==='navigate'?fetch(e.request.url,{cache:'no-cache',credentials:'same-origin'}).then(r=>r.redirected?Response.redirect(r.url,302):r):fetch(e.request,{cache:'no-cache'})).then(r=>{if(r.ok){const cp=r.clone();caches.open(C).then(c=>c.put(e.request,cp))}return r}).catch(()=>caches.match(e.request,{ignoreSearch:true}).then(r=>r||caches.match('index.html'))))});
/* Reminders (opt-in): show the push, and open the app when it's tapped. */
self.addEventListener('push',e=>{let d={};try{d=e.data.json()}catch(x){}e.waitUntil(self.registration.showNotification(d.title||'Checked Twice',{body:d.body||'',icon:'icons/icon-192.png',badge:'icons/icon-192.png',tag:'ct-reminder'}))});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(w=>{const c=w.find(x=>'focus' in x);return c?c.focus():clients.openWindow('./')}))});
