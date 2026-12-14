// Ex Libris: buscador de librerías en español.
// Recibe /buscar?q=texto y devuelve una lista en JSON con título, autor, páginas,
// ISBN, editorial y portada, leída de Agapea y Todos tus libros.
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

async function get(url) {
  const r = await fetch(url, { headers: UA, cf: { cacheTtl: 3600, cacheEverything: true } });
  if (!r.ok) throw new Error(r.status);
  return await r.text();
}
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });

export default {
  async fetch(req) {
    const u = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    if (u.pathname === '/img') {
      const t = u.searchParams.get('u') || '';
      if (!IMG_OK.test(t)) return new Response('Imagen no permitida', { status: 400, headers: CORS });
      const r = await fetch(t, { headers: UA, cf: { cacheTtl: 86400, cacheEverything: true } });
      return new Response(r.body, { status: r.status, headers: { ...CORS, 'Content-Type': r.headers.get('Content-Type') || 'image/jpeg', 'Cache-Control': 'public, max-age=86400' } });
    }
    if (u.pathname === '/buscar') {
      const q = (u.searchParams.get('q') || '').trim().slice(0, 120);
      if (!q) return json([]);
      const e = encodeURIComponent(q);
      const [a, b] = await Promise.allSettled([
        get('https://www.agapea.com/buscar/buscador.php?texto=' + e).then(parseAgapea),
        get('https://www.todostuslibros.com/busquedas?keyword=' + e).then(parseTTL)
      ]);
      const list = [...(a.value || []).slice(0, 15), ...(b.value || []).slice(0, 15)];
      return json({ q, fuentes: { agapea: a.status === 'fulfilled', todostuslibros: b.status === 'fulfilled' }, libros: list });
    }
    return new Response('Ex Libris: el buscador está funcionando.', { headers: { ...CORS, 'Content-Type': 'text/plain; charset=utf-8' } });
  }
};
