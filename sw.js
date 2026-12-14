const V='mislecturas-v25';
const ML='mislecturas-ml-1';
const SHELL=['./','index.html','decor.js','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png'];
const IMG='mislecturas-portadas';
const EXT=/(^|\.)(unpkg\.com|books\.google\.com|covers\.openlibrary\.org|archive\.org|mzstatic\.com|fonts\.googleapis\.com|fonts\.gstatic\.com)$/;
// al instalar se piden los archivos directo al servidor, sin pasar por la caché del navegador
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V&&x!==IMG&&x!==ML).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
const net=(r,c)=>fetch(r,{cache:'no-cache'}).then(res=>{if(res.ok)c.put(r,res.clone());return res});
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET')return;
  const u=new URL(r.url);
  if(u.origin===location.origin&&u.pathname.includes('/ml/')){
    // detector de figuras y lomos: se descarga una vez y queda guardado aunque la app se actualice
    e.respondWith(caches.open(ML).then(async c=>{const hit=await c.match(r);if(hit)return hit;const res=await fetch(r);if(res.ok)c.put(r,res.clone());return res}));
    return;
  }
  if(u.origin===location.origin){
    const page=r.mode==='navigate'||u.pathname.endsWith('/')||u.pathname.endsWith('.html')||u.pathname.includes('/buscador/');
    e.respondWith(caches.open(V).then(async c=>{
      const hit=await c.match(r,{ignoreSearch:true})||(r.mode==='navigate'?await c.match('index.html'):null);
      if(page){
        // la página: primero el servidor (máximo 4 s); sin conexión, la copia guardada
        const live=net(r,c);
        const t=new Promise(ok=>setTimeout(()=>ok(null),4000));
        const res=await Promise.race([live.catch(()=>null),t]);
        if(res)return res;
        if(hit){e.waitUntil(live.catch(()=>{}));return hit}
        return live.catch(()=>Response.error());
      }
      const live=net(r,c).catch(()=>hit||Response.error());
      if(hit){e.waitUntil(live.catch(()=>{}));return hit}
      return live;
    }));
  }else if(EXT.test(u.hostname)){
    // tipografías, librería del escáner y portadas: quedan guardadas para usarlas sin conexión
    const name=/fonts|unpkg/.test(u.hostname)?V:IMG;
    e.respondWith(caches.open(name).then(async c=>{const hit=await c.match(r);if(hit)return hit;const res=await fetch(r);if(res.ok||res.type==='opaque')c.put(r,res.clone());return res}));
  }
});
