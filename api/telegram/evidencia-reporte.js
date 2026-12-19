// GET /api/telegram/evidencia-reporte?id=<reporte_id>&tipo=foto|video
// Sirve foto/video de un reporte SOLO a usuarios autenticados y autorizados por RLS.
import { createClient } from '@supabase/supabase-js';
import { Readable } from 'node:stream';

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ANON_KEY = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;

const MIME = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  m4v: 'video/mp4',
};

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Método no permitido' });
  if (!SUPABASE_URL || !SERVICE_KEY || !ANON_KEY || !BOT_TOKEN) {
    return res.status(500).json({ error: 'Servidor mal configurado' });
  }

  const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  if (!m) return res.status(401).json({ error: 'Sin sesión' });

  const id = Number(req.query?.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'id inválido' });

  const tipo = req.query?.tipo === 'foto' || req.query?.tipo === 'video' ? req.query.tipo : null;

  try {
    // 1) Autorización vía RLS del usuario
    const usuario = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${m[1]}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: visible, error: eAuth } = await usuario
      .from('reportes')
      .select('id')
      .eq('id', id)
      .maybeSingle();
    if (eAuth) {
      console.error('evidencia-reporte auth error:', eAuth.code, eAuth.message);
      return res.status(401).json({ error: 'Sesión inválida' });
    }
    if (!visible) return res.status(404).json({ error: 'No encontrado' });

    // 2) file_id desde BD con service role
    const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: fila, error: eDb } = await admin
      .from('reportes')
      .select('telegram_photo_file_id, telegram_video_file_id')
      .eq('id', id)
      .maybeSingle();
    if (eDb) {
      console.error('evidencia-reporte db error:', eDb.code, eDb.message, eDb.details || '');
      return res.status(500).json({
        error: `db (${eDb.code || 'err'}): ${eDb.message || 'error consultando reportes'}`,
      });
    }

    const fileId =
      tipo === 'foto'
        ? fila?.telegram_photo_file_id
        : tipo === 'video'
          ? fila?.telegram_video_file_id
          : fila?.telegram_video_file_id || fila?.telegram_photo_file_id;

    if (!fileId) return res.status(404).json({ error: 'Sin evidencia' });

    // 3) Telegram: file_id -> file_path -> bytes
    const g = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/getFile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ file_id: fileId }),
    });
    const gj = await g.json().catch(() => null);
    if (!g.ok || !gj?.result?.file_path) {
      const grande = /too big/i.test(gj?.description || '');
      return res
        .status(grande ? 413 : 502)
        .json({ error: grande ? 'Archivo demasiado grande' : 'No se pudo obtener el archivo' });
    }

    const ruta = gj.result.file_path;
    const f = await fetch(`https://api.telegram.org/file/bot${BOT_TOKEN}/${ruta}`);
    if (!f.ok || !f.body) return res.status(502).json({ error: 'No se pudo descargar el archivo' });

    const ext = String(ruta.split('.').pop() || '').toLowerCase();
    const esVideo =
      tipo === 'video' || (!tipo && Boolean(fila?.telegram_video_file_id) && fileId === fila.telegram_video_file_id);
    res.setHeader('Content-Type', MIME[ext] || (esVideo ? 'video/mp4' : 'image/jpeg'));
    res.setHeader('Content-Disposition', 'inline');
    res.status(200);

    const stream = Readable.fromWeb(f.body);
    stream.on('error', (errStream) => {
      console.error('evidencia-reporte stream error:', errStream?.message || 'stream');
      if (!res.headersSent) res.status(502).json({ error: 'Error transmitiendo evidencia' });
      else res.destroy(errStream);
    });
    stream.pipe(res);
  } catch (err) {
    console.error('evidencia-reporte error:', err?.code || '', err?.message || 'unknown');
    if (!res.headersSent) {
      res.status(500).json({ error: `Error interno: ${err?.message || 'unknown'}` });
    }
  }
}

