const V='mislecturas-v6';
const SHELL=['./','index.html','decor.js','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png'];
const IMG='mislecturas-portadas';
const EXT=/(^|\.)(unpkg\.com|books\.google\.com|covers\.openlibrary\.org|archive\.org|mzstatic\.com|fonts\.googleapis\.com|fonts\.gstatic\.com)$/;
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V&&x!==IMG).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET')return;
  const u=new URL(r.url);
  if(u.origin===location.origin){
    // archivos de la app: responde desde la caché y actualiza en segundo plano
    e.respondWith(caches.open(V).then(async c=>{
      const hit=await c.match(r,{ignoreSearch:true})||(r.mode==='navigate'?await c.match('index.html'):null);
      const net=fetch(r).then(res=>{if(res.ok)c.put(r,res.clone());return res}).catch(()=>hit||Response.error());
      if(hit){e.waitUntil(net.catch(()=>{}));return hit}
      return net;
    }));
  }else if(EXT.test(u.hostname)){
    // tipografías, librería del escáner y portadas: quedan guardadas para usarlas sin conexión
    const name=/fonts|unpkg/.test(u.hostname)?V:IMG;
    e.respondWith(caches.open(name).then(async c=>{const hit=await c.match(r);if(hit)return hit;const res=await fetch(r);if(res.ok||res.type==='opaque')c.put(r,res.clone());return res}));
  }
});
