// Vercel Serverless Function: consulta datos del INAMHI desde servidor para evitar CORS en navegador.
// Uso: GET /api/inamhi/inamhi?tipo=cantones | wrf

const REFERER_INAMHI = 'https://servicios.inamhi.gob.ec/pronostico/';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

const FUENTES = {
  cantones: 'https://servicios.inamhi.gob.ec/wp-content/plugins/inamhi-mapa-pronostico/assets/data/cantones.json?ver=1.0.2',
  wrf: 'https://servicios.inamhi.gob.ec/wp-json/inamhi-mapa/v1/wrf-malla',
};

const CACHE_MS = 5 * 60 * 1000;
const cache = new Map();

async function pedirConTimeout(url, ms = 9000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(url, {
      signal: ctl.signal,
      headers: {
        Accept: 'application/json, text/plain, */*',
        'Accept-Language': 'es-EC,es;q=0.9,en;q=0.8',
        Referer: REFERER_INAMHI,
        Origin: 'https://servicios.inamhi.gob.ec',
        'User-Agent': USER_AGENT,
      },
    });
    return res;
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Método no permitido.' });
  }

  const tipo = String(req.query?.tipo || '').trim().toLowerCase();
  const urlObjetivo = FUENTES[tipo];
  if (!urlObjetivo) {
    return res.status(400).json({ error: 'Parámetro tipo inválido. Usa cantones o wrf.' });
  }

  const ahora = Date.now();
  const cached = cache.get(tipo);
  if (cached && ahora < cached.expira) {
    res.setHeader('Cache-Control', 'public, max-age=120');
    return res.status(200).json(cached.payload);
  }

  try {
    const upstream = await pedirConTimeout(urlObjetivo);
    if (!upstream.ok) {
      return res.status(upstream.status === 403 ? 502 : upstream.status).json({
        error: 'No se pudo obtener información del INAMHI en este momento.',
      });
    }

    const texto = await upstream.text();
    let datos;
    try {
      datos = JSON.parse(texto);
    } catch {
      return res.status(502).json({ error: 'Respuesta no válida del servicio del INAMHI.' });
    }

    cache.set(tipo, { expira: ahora + CACHE_MS, payload: datos });
    res.setHeader('Cache-Control', 'public, max-age=120');
    return res.status(200).json(datos);
  } catch (err) {
    console.error(`[api/inamhi] ${tipo}:`, err?.name === 'AbortError' ? 'timeout' : err?.message || err);
    return res.status(502).json({ error: 'Tiempo de espera agotado o error al consultar INAMHI.' });
  }
}