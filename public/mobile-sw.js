const CACHE='growth-os-mobile-rc5-phone-complete-v1';
const STATIC=['/mobile.webmanifest','/offline-mobile.html','/icons/growth-os-192.png','/icons/growth-os-512.png','/favicon.svg'];
self.addEventListener('install',(event)=>event.waitUntil(caches.open(CACHE).then((cache)=>cache.addAll(STATIC)).then(()=>self.skipWaiting())));
self.addEventListener('activate',(event)=>event.waitUntil(caches.keys().then((keys)=>Promise.all(keys.filter((key)=>key.startsWith('growth-os-mobile-')&&key!==CACHE).map((key)=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',(event)=>{
  const request=event.request;
  if(request.method!=='GET') return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin) return;
  if(url.pathname.startsWith('/api/')) return;
  if(request.mode==='navigate' && url.pathname.startsWith('/mobile')){
    event.respondWith(fetch(request).catch(()=>caches.match('/offline-mobile.html')));
    return;
  }
  const cacheable=url.pathname.startsWith('/_next/')||url.pathname.startsWith('/icons/')||url.pathname==='/mobile.webmanifest'||url.pathname==='/favicon.svg';
  if(!cacheable) return;
  event.respondWith(caches.match(request).then((cached)=>cached||fetch(request).then((response)=>{
    if(response.ok){const clone=response.clone();caches.open(CACHE).then((cache)=>cache.put(request,clone));}
    return response;
  })));
});
self.addEventListener('notificationclick',(event)=>{
  event.notification.close();
  const target=event.notification?.data?.url||'/mobile';
  event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then((clients)=>{
    const existing=clients.find((client)=>new URL(client.url).pathname.startsWith('/mobile'));
    if(existing){existing.focus(); if('navigate' in existing) return existing.navigate(target); return existing;}
    return self.clients.openWindow(target);
  }));
});
