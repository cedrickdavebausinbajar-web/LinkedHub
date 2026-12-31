const CACHE='linkedhub-shell-v40';
const CORE=['./','./index.html','./styles.css','./supabase-client.js','./app.js','./manifest.webmanifest','./icon.svg'];
const SHELL_PATHS=CORE.map(path=>new URL(path,self.registration.scope).pathname);
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(CORE)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(Promise.all([self.clients.claim(),caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key))))])));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET'||new URL(event.request.url).origin!==self.location.origin)return;
  const requestUrl=new URL(event.request.url);
  const isShellAsset=event.request.mode==='navigate'||SHELL_PATHS.includes(requestUrl.pathname);
  if(isShellAsset){
    event.respondWith(fetch(event.request).then(response=>{
      if(!response||!response.ok)return caches.match(event.request).then(cached=>cached||response);
      const copy=response.clone();
      return caches.open(CACHE).then(cache=>cache.put(event.request,copy)).then(()=>response);
    }).catch(()=>caches.match(event.request).then(cached=>cached||caches.match('./index.html'))));
    return;
  }
  event.respondWith(caches.match(event.request).then(cached=>cached||fetch(event.request).then(response=>{
    if(response&&response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(event.request,copy));}
    return response;
  }).catch(()=>caches.match('./index.html'))));
});
