// POST /api/telegram/respaldar-amenaza
// Recibe archivo (foto o video) de un operador/admin autenticado,
// lo envía a la Sala de Evidencias de Amenazas (-1006043491074) con protect_content: true,
// y guarda photo_file_id / video_file_id y staff_message_id en pre_amenazas.
import { createClient } from '@supabase/supabase-js';

export const config = {
  api: {
    bodyParser: false,
  },
};

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ANON_KEY = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const AMENAZAS_STAFF_CHAT_ID =
  process.env.TELEGRAM_AMENAZAS_STAFF_CHAT_ID || process.env.TELEGRAM_STAFF_CHAT_ID || '';

const MAX_BYTES = 20 * 1024 * 1024; // 20 MB

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const codigoAmenaza = (a) => a.codigo || `AMN-${String(a.id).padStart(4, '0')}`;

async function leerCuerpoRaw(req, maxBytes = MAX_BYTES + 256 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      throw new Error('El archivo supera el límite permitido de 20 MB.');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido' });
  }
  if (!SUPABASE_URL || !SERVICE_KEY || !ANON_KEY || !BOT_TOKEN) {
    return res.status(500).json({ error: 'Servidor mal configurado' });
  }
  if (!AMENAZAS_STAFF_CHAT_ID) {
    return res.status(400).json({ error: 'Falta TELEGRAM_AMENAZAS_STAFF_CHAT_ID' });
  }

  const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  if (!m) {
    return res.status(401).json({ error: 'Sin sesión activa' });
  }

  try {
    const usuarioClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${m[1]}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: authData, error: eUser } = await usuarioClient.auth.getUser();
    if (eUser || !authData?.user?.id) {
      return res.status(401).json({ error: 'Sesión inválida' });
    }

    const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: perfil, error: ePerfil } = await admin
      .from('perfiles')
      .select('nombre, rol, activo')
      .eq('id', authData.user.id)
      .maybeSingle();

    if (ePerfil || !perfil || perfil.activo === false) {
      return res.status(403).json({ error: 'Usuario sin permiso' });
    }

    const rawBuffer = await leerCuerpoRaw(req);
    const contentType = req.headers['content-type'] || '';
    const webReq = new Request('http://localhost/upload', {
      method: 'POST',
      headers: { 'content-type': contentType },
      body: rawBuffer,
    });
    const formData = await webReq.formData();

    const id = Number(formData.get('id'));
    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({ error: 'ID de amenaza inválido' });
    }

    const archivo = formData.get('archivo');
    if (!archivo || typeof archivo === 'string' || typeof archivo.arrayBuffer !== 'function') {
      return res.status(400).json({ error: 'No se recibió ningún archivo' });
    }
    if (archivo.size > MAX_BYTES) {
      return res.status(413).json({ error: 'El archivo supera los 20 MB permitidos' });
    }

    const mime = String(archivo.type || '');
    const esVideo = mime.startsWith('video/');
    const esImagen = mime.startsWith('image/');
    if (!esVideo && !esImagen) {
      return res.status(400).json({ error: 'Solo se permiten fotos o videos' });
    }

    const { data: fila, error: eFila } = await admin
      .from('pre_amenazas')
      .select(
        'id, codigo, canton, sector, referencia, lat, lon, afectacion, nivel_riesgo, riesgo_brigadas, contacto, telefono, relato, prioridad_sugerida'
      )
      .eq('id', id)
      .maybeSingle();

    if (eFila) throw new Error('Error consultando pre_amenazas');
    if (!fila) return res.status(404).json({ error: 'Amenaza no encontrada' });

    const cod = codigoAmenaza(fila);
    const mapaUrl = `https://maps.google.com/?q=${fila.lat},${fila.lon}`;

    const captionLines = [
      `⚠️ <b>Amenaza confirmada (Operador web) · ${esc(cod)}</b>`,
      `• <b>Operador:</b> ${esc(perfil.nombre || 'Staff PAS')}`,
      `• <b>Afectación:</b> ${esc(fila.afectacion)}`,
      `• <b>Sector:</b> ${esc(fila.canton)} / ${esc(fila.sector)}${fila.referencia ? ` (${esc(fila.referencia)})` : ''}`,
      fila.contacto ? `• <b>Contacto:</b> ${esc(fila.contacto)}${fila.telefono ? ` (${esc(fila.telefono)})` : ''}` : null,
      fila.relato ? `• <b>Relato:</b> ${esc(fila.relato)}` : null,
      `• <b>Mapa:</b> ${mapaUrl}`,
    ]
      .filter(Boolean)
      .join('\n');

    const tgForm = new FormData();
    tgForm.append('chat_id', AMENAZAS_STAFF_CHAT_ID);
    tgForm.append('caption', captionLines.slice(0, 1020));
    tgForm.append('parse_mode', 'HTML');
    tgForm.append('protect_content', 'true');

    const nombreArchivo = archivo.name || (esVideo ? `${cod}.mp4` : `${cod}.jpg`);
    const blob = new Blob([await archivo.arrayBuffer()], { type: mime });
    tgForm.append(esVideo ? 'video' : 'photo', blob, nombreArchivo);

    const metodo = esVideo ? 'sendVideo' : 'sendPhoto';
    const tgRes = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${metodo}`, {
      method: 'POST',
      body: tgForm,
    });
    const tgJson = await tgRes.json().catch(() => null);
    if (!tgRes.ok || !tgJson?.ok) {
      throw new Error(tgJson?.description || `Error Telegram ${metodo}`);
    }

    const result = tgJson.result || {};
    const staffMessageId = result.message_id || null;
    const videoFileId = esVideo ? result.video?.file_id || result.document?.file_id || null : null;
    const photoFileId = !esVideo
      ? Array.isArray(result.photo) && result.photo.length > 0
        ? result.photo[result.photo.length - 1].file_id
        : null
      : null;

    const updates = {};
    if (staffMessageId) updates.staff_message_id = staffMessageId;
    if (videoFileId) updates.video_file_id = videoFileId;
    if (photoFileId) updates.photo_file_id = photoFileId;

    if (Object.keys(updates).length > 0) {
      await admin.from('pre_amenazas').update(updates).eq('id', fila.id);
    }

    return res.status(200).json({
      ok: true,
      codigo: cod,
      staff_message_id: staffMessageId,
      photo_file_id: photoFileId,
      video_file_id: videoFileId,
    });
  } catch (err) {
    console.error('respaldar-amenaza error:', err?.message || 'unknown');
    return res.status(502).json({
      error: err?.message || 'No se pudo respaldar la evidencia en Telegram',
    });
  }
}