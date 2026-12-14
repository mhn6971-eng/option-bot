/* App shell only. Market, credentials, ledger and cross-origin requests are never cached. */
const namePrefix='option-bot-static-'+self.registration.scope+'-';
const version=namePrefix+'debc7f837cb6ff27';
const pages=["_expo/static/css/base-4aa5e51fecbc16215bb8632b9917fa71.css","_expo/static/css/fonts-bb606e11e59aa92829e24dc5c77cd8c8.css","_expo/static/css/home-462c9f46ce8937e6f9d2fa44811901be.css","_expo/static/css/responsive-ea5101cb54c951cf126c7fa10afbb834.css","_expo/static/css/screens-e51d76f8eec1b3eb9e9479d41e63626e.css","_expo/static/js/web/entry-ae5f139a0746715837f38e112e4b60f1.js","_expo/static/js/web/excel-709f63f881b8cf6576a807bd1488a53e.js","_expo/static/js/web/pdf-e20fb051501a8855f37972f0cbfa6d20.js","_sitemap.html","icons/icon-180.png","icons/icon-192.png","icons/icon-32.png","icons/icon-512.png","icons/mark.svg","index.html","manifest.json","market.html","orders.html","positions.html","register.js","reports.html","risk.html","settings.html","signals.html","strategies.html"];
const allowed=new Set(pages.map(file=>new URL(file,self.registration.scope).href));
self.addEventListener('install',e=>e.waitUntil(caches.open(version).then(c=>c.addAll([...allowed]))));
self.addEventListener('message',e=>{if(e.data==='ACTIVATE_CONFIRMED')self.skipWaiting();});
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for (const key of await caches.keys()) if(key.startsWith(namePrefix)&&key!==version)await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
  const r=e.request;
  if(r.method!=='GET'||!r.url.startsWith(self.registration.scope)||r.headers.has('x-sync-token')||r.headers.has('authorization'))return;
  const file=new URL(r.url);file.search='';file.hash='';
  if(!allowed.has(file.href)&&r.mode!=='navigate')return;
  e.respondWith((async()=>{
    const cache=await caches.open(version);
    try{
      const response=await fetch(r);
      if(!response.ok)throw new Error('Unavailable');
      if(allowed.has(file.href))await cache.put(file.href,response.clone());
      return response;
    }catch{
      const candidates=[file.href,file.href.replace(/\/$/,'')+'.html',file.href+'index.html'];
      if(r.mode==='navigate')candidates.push(new URL('index.html',self.registration.scope).href);
      for(const key of candidates){const cached=await cache.match(key);if(cached)return cached;}
      return Response.error();
    }
  })());
});
