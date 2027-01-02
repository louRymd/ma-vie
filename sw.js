// L'appli s'ouvre même sans réseau : la dernière version est gardée, la nouvelle est prise dès qu'il y a du réseau.
const C='ma-vie-v80',F=['./','index.html','app.js?v=77','carte.js?v=77','signes.js?v=77','cycle-conseils.js?v=77','style.css?v=77','manifest.json','icone-180.png','https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.min.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(F)));self.skipWaiting()});
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{const L=F.map(f=>new URL(f,self.registration.scope).href),u=e.request.url.split('#')[0];if(e.request.method!=='GET'||!L.includes(u))return;
  e.respondWith(fetch(e.request,{cache:'no-cache'}).then(r=>{const k=r.clone();caches.open(C).then(c=>c.put(e.request,k));return r}).catch(()=>caches.match(e.request)))});
