const V='mislecturas-v1';
const SHELL=['./','index.html','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET')return;
  const u=new URL(r.url);
  if(u.origin===location.origin){
    // archivos de la app: responde desde caché y actualiza en segundo plano
    e.respondWith(caches.open(V).then(async c=>{
      const hit=await c.match(r,{ignoreSearch:true})||(r.mode==='navigate'?await c.match('index.html'):null);
      const net=fetch(r).then(res=>{if(res.ok)c.put(r,res.clone());return res}).catch(()=>hit);
      return hit||net;
    }));
  }else if(u.hostname==='unpkg.com'){
    // librería del escáner: se guarda la primera vez que se usa
    e.respondWith(caches.open(V).then(async c=>(await c.match(r))||fetch(r).then(res=>{c.put(r,res.clone());return res})));
  }
});
