// Ex Libris: buscador de librerías en español (versión 3.2). Guarda cada búsqueda 5 minutos. El parámetro v que manda la app separa la caché entre versiones.
// Recibe /buscar?q=texto y devuelve una lista en JSON con título, autor, páginas,
// ISBN, editorial y portada, leída de Agapea y Todos tus libros.
// /diag?q=texto revisa qué responde cada librería.
// /img?u=URL devuelve una portada de esas librerías con permiso para que la app la guarde.
// /lectura guarda (POST desde la app) y entrega (GET para el widget de Claude) los libros en curso.
// /portada?id=ID&v=HUELLA entrega la miniatura de la portada del libro en curso.
// Necesita un espacio Workers KV enlazado con el nombre de variable EXLIBRIS. El primer equipo que envía queda enlazado por su clave.
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type,X-Clave' };
const UA = { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', 'Accept-Language': 'es-ES,es;q=0.9' };
const IMG_OK = /^https:\/\/(cdn\.agapea\.com|static\.cegal\.es|www\.todostuslibros\.com)\//;

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', ntilde: 'ñ', Ntilde: 'Ñ', uuml: 'ü', Uuml: 'Ü', iexcl: '¡', iquest: '¿', ordf: 'ª', ordm: 'º', euro: '€', laquo: '«', raquo: '»' };
const dec = s => String(s || '').replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENT[e] ?? m));
const fixM = s => { if (!/Ã[\x80-\xbf¡-¿]|Â/.test(s)) return s; try { return decodeURIComponent(escape(s)); } catch { return s; } };
const txt = s => fixM(dec(String(s || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim());
const isbn13 = s => (String(s || '').replace(/[^0-9Xx]/g, '').match(/97[89]\d{10}/) || [''])[0];

export function parseAgapea(html) {
  const out = [];
  const parts = html.split('class=" resumen-mini"').slice(1);
  for (const p of parts) {
    const h = p.slice(0, 4000);
    const href = (h.match(/<h4><a href="([^"]+)"/) || [])[1] || '';
    const title = txt((h.match(/<h4><a [^>]*>([\s\S]*?)<\/a><\/h4>/) || [])[1]);
    if (!title) continue;
    const lis = [...((h.match(/<\/h4><ul>([\s\S]*?)<\/ul>/) || [])[1] || '').matchAll(/<li>([\s\S]*?)<\/li>/g)].map(m => txt(m[1]));
    const pagesLi = lis.find(x => /p[aá]ginas/i.test(x)) || '';
    const author = lis[0] && !/p[aá]ginas|entrega/i.test(lis[0]) ? lis[0] : '';
    const pub = lis.find(x => x !== author && x !== pagesLi && !/entrega|disponib/i.test(x)) || '';
    const img = (h.match(/src="(https:\/\/cdn\.agapea\.com\/[^"\s]+)/) || [])[1] || '';
    out.push({ title, author, pages: +(pagesLi.match(/\d+/) || [0])[0] || '', isbn: isbn13(href), pub, img, src: 'Agapea' });
  }
  return out;
}

export function parseTTL(html) {
  const out = [];
  const parts = html.split('class="book-col"').slice(1);
  for (const p of parts) {
    const h = p.slice(0, 5000);
    const g = k => dec((h.match(new RegExp('data-gtm-' + k + '="([^"]*)"')) || [])[1] || '').trim();
    const title = g('titulo');
    if (!title) continue;
    const sub = txt((h.match(/<p class="subtitle">([\s\S]*?)<\/p>/) || [])[1]);
    const author = txt((h.match(/<p class="author">([\s\S]*?)<\/p>/) || [])[1]);
    const img = (h.match(/<img src="(https:\/\/static\.cegal\.es\/[^"]+)"/) || [])[1] || '';
    out.push({ title, sub, author, pages: '', isbn: isbn13(g('isbn')), pub: g('editorial'), img, src: 'Todos tus libros' });
  }
  return out;
}

// Cuando se busca un ISBN, las dos librerías saltan directo a la ficha del libro.
const fila = (h, re) => { const o = {}; for (const m of h.matchAll(re)) o[txt(m[1]).replace(/:$/, '').toLowerCase()] = txt(m[2]); return o; };
const ogImg = h => (h.match(/og:image" content="([^"]+)"/) || [])[1] || '';
export function parseAgapeaFicha(html) {
  const title = txt((html.match(/<h1>([\s\S]*?)<\/h1>/) || [])[1]);
  if (!title) return [];
  const author = txt((html.match(/<h2 class="visible-phone">([\s\S]*?)<\/h2>/) || [])[1]);
  const d = fila((html.match(/class="detalles-libro">([\s\S]*?)<\/table>/) || [])[1] || '', /<th>([\s\S]*?)<\/th><td>([\s\S]*?)(?=<\/td>|<tr>)/g);
  return [{ title, author, pages: +(d['páginas'] || '').replace(/\D/g, '') || '', isbn: isbn13(d.isbn), pub: d.editorial || '', img: ogImg(html), bind: d['encuadernación'] || '', src: 'Agapea' }];
}
export function parseTTLFicha(html) {
  const title = txt((html.match(/<h1 class="title">([\s\S]*?)<\/h1>/) || [])[1]);
  if (!title) return [];
  const tras = html.slice(html.indexOf('<h1 class="title">'));
  const author = txt((tras.match(/<h2 class="author">\s*<a\s[^>]*>([\s\S]*?)<\/a>/) || [])[1]);
  const dl = [...html.matchAll(/<dl class="datos-tecnicos">([\s\S]*?)<\/dl>/g)].map(m => m[1]).join('');
  const d = fila(dl, /<dt>([\s\S]*?)<\/dt>\s*<dd>([\s\S]*?)<\/dd>/g);
  const desc = txt((html.match(/class="synopsis-short">([\s\S]*?)<\/div>/) || [])[1]).slice(0, 2000);
  return [{ title, author, pages: +(d['nº páginas'] || '').replace(/\D/g, '') || '', isbn: isbn13(d.isbn || d.ean), pub: d.editorial || '', img: ogImg(html), bind: d['encuadernación'] || '', desc, src: 'Todos tus libros' }];
}
const agapea = h => /class="detalles-libro"/.test(h) ? parseAgapeaFicha(h) : parseAgapea(h);
const ttl = h => /class="datos-tecnicos"/.test(h) ? parseTTLFicha(h) : parseTTL(h);

async function get(url) {
  const r = await fetch(url, { headers: UA, redirect: 'follow' });
  const t = await r.text();
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return t;
}
const json = (d, cache, status = 200) => new Response(JSON.stringify(d), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache ? 'public, max-age=300' : 'no-store' } });
const limpia = (s, n) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
async function sha(s) { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, '0')).join(''); }
async function lectura(req, kv) {
  if (req.method === 'GET') {
    if (!kv) return json({ at: '', libros: [], falta: 'kv' }, false);
    const t = await kv.get('lectura');
    return json(t ? JSON.parse(t) : { at: '', libros: [] }, false);
  }
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, false, 405);
  if (!kv) return json({ error: 'Falta enlazar el espacio KV con el nombre EXLIBRIS' }, false, 501);
  const clave = req.headers.get('X-Clave') || '';
  if (clave.length < 20) return json({ error: 'Falta la clave' }, false, 401);
  const h = await sha(clave), guardada = await kv.get('clave');
  if (guardada && guardada !== h) return json({ error: 'Otro equipo ya está enlazado' }, false, 403);
  const body = await req.text();
  if (body.length > 300000) return json({ error: 'Demasiado grande' }, false, 413);
  let j; try { j = JSON.parse(body); } catch { return json({ error: 'JSON inválido' }, false, 400); }
  const libros = (Array.isArray(j.libros) ? j.libros : []).slice(0, 12).map(b => {
    const tot = Math.max(0, Math.round(+b.tot || 0));
    return { id: limpia(b.id, 40), t: limpia(b.t, 120), a: limpia(b.a, 80), pg: Math.min(tot || 1e6, Math.max(0, Math.round(+b.pg || 0))), tot, pct: Math.min(100, Math.max(0, Math.round(+b.pct || 0))), u: /^\d{4}-\d{2}-\d{2}$/.test(b.u) ? b.u : '', ch: /^[0-9a-z]{1,16}$/.test(b.ch) ? b.ch : '', cc: /^#[0-9a-f]{6}$/i.test(b.cc) ? b.cc : '' };
  }).filter(b => b.t);
  if (!guardada) await kv.put('clave', h);
  // La portada del primer libro llega en un segundo envío, solo cuando el buscador no tiene esa misma versión.
  const first = libros[0], cov = j.cov;
  let portada = false;
  if (first && first.ch) {
    if (cov && cov.id === first.id && cov.ch === first.ch && typeof cov.data === 'string' && cov.data.length < 280000 && /^[A-Za-z0-9+/=]+$/.test(cov.data)) {
      const bytes = Uint8Array.from(atob(cov.data), c => c.charCodeAt(0));
      if (bytes[0] === 0xff && bytes[1] === 0xd8) await kv.put('cov:' + first.id, bytes, { metadata: { ch: first.ch } });
      else first.ch = '';
    } else {
      const m = await kv.getWithMetadata('cov:' + first.id, 'stream');
      if (!m.metadata || m.metadata.ch !== first.ch) { portada = true; first.ch = m.metadata && m.metadata.ch ? m.metadata.ch : ''; }
    }
  }
  // Las portadas de libros que salieron de la lista se borran.
  const antes = JSON.parse((await kv.get('lectura')) || '{"libros":[]}');
  const ahora = new Set(libros.map(b => b.id));
  for (const b of antes.libros || []) if (b.ch && !ahora.has(b.id)) await kv.delete('cov:' + b.id);
  for (const b of libros.slice(1)) b.ch = (antes.libros || []).find(x => x.id === b.id)?.ch || '';
  const out = { at: new Date().toISOString(), libros };
  await kv.put('lectura', JSON.stringify(out));
  return json({ ok: true, libros: libros.length, portada }, false);
}
const AG = e => 'https://www.agapea.com/buscar/buscador.php?texto=' + e;
const TTL = e => 'https://www.todostuslibros.com/busquedas?keyword=' + e;

// /diag?q=texto muestra qué responde cada librería, para revisar si alguna cambió o bloquea.
async function diag(url, marca) {
  try {
    const r = await fetch(url, { headers: UA, redirect: 'follow' });
    const t = await r.text();
    return { estado: r.status, url: r.url, bytes: t.length, marcas: t.split(marca).length - 1, titulo: txt((t.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]).slice(0, 120), muestra: txt(t.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')).slice(0, 300) };
  } catch (e) { return { error: String(e) }; }
}

export default {
  async fetch(req, env, ctx) {
    const u = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    if (u.pathname === '/lectura') return lectura(req, env && env.EXLIBRIS);
    if (u.pathname === '/portada') {
      const kv = env && env.EXLIBRIS, id = (u.searchParams.get('id') || '').slice(0, 40);
      const b = kv && id ? await kv.get('cov:' + id, 'arrayBuffer') : null;
      if (b) return new Response(b, { headers: { ...CORS, 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' } });
      // Sin portada guardada responde un punto transparente, para que el widget no falle.
      return new Response(Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='), c => c.charCodeAt(0)), { headers: { ...CORS, 'Content-Type': 'image/png', 'Cache-Control': 'no-store' } });
    }
    if (u.pathname === '/img') {
      const t = u.searchParams.get('u') || '';
      if (!IMG_OK.test(t)) return new Response('Imagen no permitida', { status: 400, headers: CORS });
      const r = await fetch(t, { headers: UA, cf: { cacheTtlByStatus: { '200-299': 86400, '404': 60, '500-599': 0 } } });
      return new Response(r.body, { status: r.status, headers: { ...CORS, 'Content-Type': r.headers.get('Content-Type') || 'image/jpeg', 'Cache-Control': 'public, max-age=86400' } });
    }
    if (u.pathname === '/diag') {
      const e = encodeURIComponent((u.searchParams.get('q') || 'dune').slice(0, 120));
      return json({ agapea: await diag(AG(e), 'class=" resumen-mini"'), todostuslibros: await diag(TTL(e), 'class="book-col"') }, false);
    }
    if (u.pathname === '/buscar') {
      const q = (u.searchParams.get('q') || '').trim().slice(0, 120);
      if (!q) return json({ q, fuentes: {}, libros: [] }, false);
      const cache = caches.default, key = new Request('https://exlibris.cache/' + (u.searchParams.get('v') || '0').replace(/\W/g, '') + '/buscar?q=' + encodeURIComponent(q.toLowerCase()));
      const hit = await cache.match(key);
      if (hit) return new Response(hit.body, { headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=300' } });
      const e = encodeURIComponent(q);
      // Agapea cambia el orden en cada búsqueda, así que se piden tres páginas para no perder ediciones.
      // Con un ISBN las dos librerías saltan a la ficha y basta con la primera página.
      const isbn = /^(97[89])?\d{9}[\dXx]$/.test(q.replace(/[-\s]/g, ''));
      const pags = isbn ? [1] : [1, 2, 3];
      const r = await Promise.allSettled([
        ...pags.map(p => get(AG(e) + (p > 1 ? '&p=' + p : '')).then(agapea)),
        ...pags.map(p => get(TTL(e) + (p > 1 ? '&page=' + p : '')).then(ttl))
      ]);
      const unicos = L => { const vistos = new Set(); return L.filter(x => { const k = x.isbn || x.title + '|' + x.author; if (vistos.has(k)) return false; vistos.add(k); return true; }); };
      const la = unicos(r.slice(0, pags.length).flatMap(x => x.value || []));
      const lb = unicos(r.slice(pags.length).flatMap(x => x.value || []));
      const list = [...la.slice(0, 60), ...lb.slice(0, 36)];
      const res = json({ q, fuentes: { agapea: la.length, todostuslibros: lb.length }, libros: list }, list.length > 0);
      // Solo se guarda en caché una búsqueda con resultados, para no repetir una respuesta vacía.
      if (list.length) ctx.waitUntil(cache.put(key, res.clone()));
      return res;
    }
    return new Response('Ex Libris: el buscador está funcionando.', { headers: { ...CORS, 'Content-Type': 'text/plain; charset=utf-8' } });
  }
};
