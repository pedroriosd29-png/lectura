// Ex Libris: buscador de librerías en español (versión 3.2). Guarda cada búsqueda 5 minutos. El parámetro v que manda la app separa la caché entre versiones.
// Recibe /buscar?q=texto y devuelve una lista en JSON con título, autor, páginas,
// ISBN, editorial y portada, leída de Agapea y Todos tus libros.
// /diag?q=texto revisa qué responde cada librería.
// /img?u=URL devuelve una portada de esas librerías con permiso para que la app la guarde.
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,OPTIONS' };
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
const json = (d, cache) => new Response(JSON.stringify(d), { headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache ? 'public, max-age=300' : 'no-store' } });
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
