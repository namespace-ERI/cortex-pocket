const prefix='cortex-pocket-';
const version=prefix+'v1';
const base=self.registration.scope;
const files=['index.html','open.js','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png','pocket.bin'];
const urls=files.map(path=>new URL(path,base).href);
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(version);
  await cache.addAll(urls.map(url=>new Request(url,{cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  await Promise.all((await caches.keys()).filter(k=>k.startsWith(prefix)&&k!==version).map(k=>caches.delete(k)));
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return;
  const url=new URL(event.request.url);
  url.search='';url.hash='';
  const key=url.href===base?urls[0]:url.href;
  if(!urls.includes(key))return;
  event.respondWith((async()=>{
    const cache=await caches.open(version);
    const hit=await cache.match(key);
    if(hit)return hit;
    const response=await fetch(event.request);
    if(response.ok)await cache.put(key,response.clone());
    return response;
  })());
});
