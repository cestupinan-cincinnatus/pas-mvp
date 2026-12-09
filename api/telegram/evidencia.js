// GET /api/telegram/evidencia?id=<pre_alerta_id>
// Sirve la foto/video de una pre-alerta SOLO a usuarios autenticados y activos.
//// GET /api/telegram/evidencia?id=<pre_alerta_id>
// Sirve la foto/video de una pre-alerta SOLO a usuarios autenticados y activos.
// Nunca expone la URL de Telegram (contiene el token del bot).
// Variables: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY (o VITE_SUPABASE_ANON_KEY), TELEGRAM_BOT_TOKEN
import { createClient } from '@supabase/supabase-js';
import { Readable } from 'node:stream';

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ANON_KEY = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;

const MIME = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', m4v: 'video/mp4',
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

  try {
    // 1) Quién llama: cliente con el JWT del usuario + helper de la BD
    const usuario = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${m[1]}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    // Si la RLS de pre_alertas deja ver la fila, el usuario (operador/admin activo) está autorizado.
    const { data: visible, error: eAuth } = await usuario
      .from('pre_alertas').select('id').eq('id', id).maybeSingle();
    if (eAuth) return res.status(401).json({ error: 'Sesión inválida' });
    if (!visible) return res.status(404).json({ error: 'No encontrado' });

    // 2) file_id sale de la BD, nunca del cliente
    const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: fila, error: eDb } = await admin
      .from('pre_alertas').select('photo_file_id, video_file_id').eq('id', id).maybeSingle();
    if (eDb) throw new Error('db');
    const fileId = fila?.video_file_id || fila?.photo_file_id;
    if (!fileId) return res.status(404).json({ error: 'Sin evidencia' });

    // 3) Telegram: file_id -> file_path -> bytes
    const g = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/getFile`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ file_id: fileId }),
    });
    const gj = await g.json().catch(() => null);
    if (!g.ok || !gj?.result?.file_path) {
      const grande = /too big/i.test(gj?.description || '');
      return res.status(grande ? 413 : 502).json({ error: grande ? 'Archivo demasiado grande' : 'No se pudo obtener el archivo' });
    }
    const ruta = gj.result.file_path;
    const f = await fetch(`https://api.telegram.org/file/bot${BOT_TOKEN}/${ruta}`);
    if (!f.ok || !f.body) return res.status(502).json({ error: 'No se pudo descargar el archivo' });

    const ext = String(ruta.split('.').pop() || '').toLowerCase();
    res.setHeader('Content-Type', MIME[ext] || (fila.video_file_id ? 'video/mp4' : 'image/jpeg'));
    res.setHeader('Content-Disposition', 'inline');
    res.status(200);
    Readable.fromWeb(f.body).pipe(res);
  } catch (err) {
    console.error('evidencia error:', err?.message || 'unknown');
    if (!res.headersSent) res.status(500).json({ error: 'Error interno' });
  }
}