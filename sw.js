const V='mislecturas-v3';
const SHELL=['./','index.html','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png'];
const IMG='mislecturas-portadas';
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
  }else if(u.hostname==='unpkg.com'||u.hostname==='books.google.com'||u.hostname==='covers.openlibrary.org'||u.hostname.endsWith('.mzstatic.com')||u.hostname.endsWith('archive.org')){
    // librería del escáner y portadas descargadas: quedan guardadas para usarlas sin conexión
    const name=u.hostname==='unpkg.com'?V:IMG;
    e.respondWith(caches.open(name).then(async c=>(await c.match(r))||fetch(r).then(res=>{if(res.ok||res.type==='opaque')c.put(r,res.clone());return res})));
  }
});
