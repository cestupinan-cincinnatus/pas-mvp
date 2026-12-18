// POST /api/telegram/subir-evidencia-reportes
// Sube foto y/o video de un reporte a TELEGRAM_REPORTES_STAFF_CHAT_ID.
// Acepta multipart/form-data (campos: foto?, video?, caption?) o JSON de respaldo.
// Devuelve { ok: true, photo_file_id, video_file_id, telegram_message_id }.
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ANON_KEY = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const STAFF_CHAT_ID = process.env.TELEGRAM_REPORTES_STAFF_CHAT_ID;

const MAX_FOTO_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_BYTES = 25 * 1024 * 1024;

function parseMultipart(buffer, contentType) {
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || '');
  if (!match) return { fields: {}, files: {} };
  const boundary = match[1] || match[2];
  const sep = Buffer.from(`--${boundary}`);
  const fields = {};
  const files = {};

  let pos = buffer.indexOf(sep);
  while (pos !== -1) {
    pos += sep.length;
    if (buffer.slice(pos, pos + 2).equals(Buffer.from('--'))) break;
    if (buffer.slice(pos, pos + 2).equals(Buffer.from('\r\n'))) pos += 2;

    const nextBoundary = buffer.indexOf(sep, pos);
    if (nextBoundary === -1) break;

    let part = buffer.slice(pos, nextBoundary);
    if (part.slice(-2).equals(Buffer.from('\r\n'))) part = part.slice(0, -2);

    const headerEnd = part.indexOf(Buffer.from('\r\n\r\n'));
    if (headerEnd === -1) {
      pos = nextBoundary;
      continue;
    }

    const headerText = part.slice(0, headerEnd).toString('utf8');
    const body = part.slice(headerEnd + 4);

    const nameMatch = /name="([^"]+)"/i.exec(headerText);
    if (!nameMatch) {
      pos = nextBoundary;
      continue;
    }
    const fieldName = nameMatch[1];
    const fileMatch = /filename="([^"]*)"/i.exec(headerText);

    if (fileMatch) {
      const mimeMatch = /Content-Type:\s*([^\r\n]+)/i.exec(headerText);
      files[fieldName] = {
        filename: fileMatch[1] || `${fieldName}.bin`,
        mime: (mimeMatch?.[1] || 'application/octet-stream').trim(),
        buffer: body,
      };
    } else {
      fields[fieldName] = body.toString('utf8');
    }

    pos = nextBoundary;
  }

  return { fields, files };
}

async function leerCuerpo(req) {
  const ct = String(req.headers['content-type'] || '');
  if (ct.includes('multipart/form-data')) {
    const chunks = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const raw = Buffer.concat(chunks);
    const { fields, files } = parseMultipart(raw, ct);
    return {
      caption: String(fields.caption || 'Evidencia de reporte PAS').slice(0, 900),
      foto: files.foto || null,
      video: files.video || null,
    };
  }

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  const foto = body.fotoFile?.base64
    ? {
        filename: body.fotoFile.name || 'evidencia.jpg',
        mime: body.fotoFile.mime || 'image/jpeg',
        buffer: Buffer.from(body.fotoFile.base64, 'base64'),
      }
    : null;
  const video = body.videoFile?.base64
    ? {
        filename: body.videoFile.name || 'evidencia.mp4',
        mime: body.videoFile.mime || 'video/mp4',
        buffer: Buffer.from(body.videoFile.base64, 'base64'),
      }
    : null;

  return {
    caption: String(body.caption || 'Evidencia de reporte PAS').slice(0, 900),
    foto,
    video,
  };
}

async function enviarTelegramArchivo(endpoint, campo, archivo, caption) {
  const fd = new FormData();
  fd.append('chat_id', String(STAFF_CHAT_ID));
  fd.append('caption', caption);
  fd.append(campo, new Blob([archivo.buffer], { type: archivo.mime }), archivo.filename);

  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${endpoint}`, {
    method: 'POST',
    body: fd,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    throw new Error(json?.description || `Telegram ${endpoint} falló`);
  }
  return json.result;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido' });
  }
  if (!SUPABASE_URL || !SERVICE_KEY || !ANON_KEY || !BOT_TOKEN || !STAFF_CHAT_ID) {
    return res.status(500).json({ error: 'Faltan variables de entorno en el servidor.' });
  }

  const authMatch = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  if (!authMatch) {
    return res.status(401).json({ error: 'Sin sesión' });
  }

  try {
    // 1) Validar usuario y perfil activo
    const clienteUsuario = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${authMatch[1]}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authErr } = await clienteUsuario.auth.getUser();
    if (authErr || !authData?.user) {
      return res.status(401).json({ error: 'Sesión inválida o expirada.' });
    }

    const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: perfil } = await admin
      .from('perfiles')
      .select('activo, rol')
      .eq('id', authData.user.id)
      .maybeSingle();

    if (perfil?.activo !== true) {
      return res.status(403).json({ error: 'Usuario inactivo o sin permiso.' });
    }

    // 2) Leer y validar archivos
    const { caption, foto, video } = await leerCuerpo(req);
    if (!foto?.buffer?.length && !video?.buffer?.length) {
      return res.status(400).json({ error: 'No se recibió foto ni video.' });
    }
    if (foto && foto.buffer.length > MAX_FOTO_BYTES) {
      return res.status(413).json({ error: 'La foto supera el límite permitido.' });
    }
    if (video && video.buffer.length > MAX_VIDEO_BYTES) {
      return res.status(413).json({ error: 'El video supera los 25 MB.' });
    }

    let photo_file_id = null;
    let video_file_id = null;
    let telegram_message_id = null;

    if (foto?.buffer?.length) {
      const rFoto = await enviarTelegramArchivo('sendPhoto', 'photo', foto, caption);
      const sizes = rFoto?.photo || [];
      photo_file_id = sizes[sizes.length - 1]?.file_id || null;
      telegram_message_id = rFoto?.message_id ?? null;
    }

    if (video?.buffer?.length) {
      const rVideo = await enviarTelegramArchivo('sendVideo', 'video', video, caption);
      video_file_id = rVideo?.video?.file_id || null;
      telegram_message_id = rVideo?.message_id ?? telegram_message_id;
    }

    return res.status(200).json({
      ok: true,
      photo_file_id,
      video_file_id,
      telegram_message_id,
    });
  } catch (err) {
    console.error('subir-evidencia-reportes error:', err?.message || 'unknown');
    return res.status(502).json({ error: err?.message || 'Error al subir evidencia a Telegram.' });
  }
}
