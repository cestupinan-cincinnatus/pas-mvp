/// POST /api/telegram/publicar-amenaza
// Publica amenazas con estado = 'confirmada' o actualiza/avisa estado = 'resuelta'
// en el canal informativo ciudadano sin datos personales (sin cédula, teléfono, nombres ni @usuario).
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ANON_KEY = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const PUBLIC_CHANNEL_ID = process.env.TELEGRAM_PUBLIC_CHANNEL_ID || '';

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const codigoAmenaza = (a) => a.codigo || `AMN-${String(a.id).padStart(4, '0')}`;

function esMensajeInexistente(errorMsg = '') {
  return /message to edit not found|message not found|message_id_invalid/i.test(
    String(errorMsg)
  );
}

async function tg(method, payload) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      throw new Error(json?.description || `Telegram ${method} HTTP ${res.status}`);
    }
    return json.result;
  } finally {
    clearTimeout(timer);
  }
}

function armarTextoResuelta(fila, cod, motivo) {
  const mapaUrl = `https://maps.google.com/?q=${fila.lat},${fila.lon}`;
  return [
    `✅ <b>Amenaza controlada · ${esc(cod)}</b>`,
    `• <b>Situación:</b> ${esc(fila.afectacion)}`,
    `• <b>Sector:</b> ${esc(fila.canton)} · ${esc(fila.sector)}${fila.referencia ? ` (${esc(fila.referencia)})` : ''}`,
    `• <b>Resolución:</b> <b>${esc(motivo)}</b>`,
    `• <b>Ubicación:</b> <a href="${esc(mapaUrl)}">Ver en Google Maps</a>`,
    '',
    '<i>Situación reportada como controlada/resuelta por el equipo de monitoreo. Mantén precaución al transitar.</i>',
  ].join('\n');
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
  if (!PUBLIC_CHANNEL_ID) {
    return res.status(400).json({ error: 'Falta configurar TELEGRAM_PUBLIC_CHANNEL_ID' });
  }

  const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  if (!m) {
    return res.status(401).json({ error: 'Sin sesión activa' });
  }

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  const id = Number(body?.id);
  if (!Number.isSafeInteger(id) || id < 1) {
    return res.status(400).json({ error: 'id inválido' });
  }

  const accionSolicitada = body?.accion === 'resuelta' ? 'resuelta' : 'publicar';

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
      .select('rol, activo')
      .eq('id', authData.user.id)
      .maybeSingle();

    if (ePerfil || !perfil || perfil.activo === false) {
      return res.status(403).json({ error: 'Usuario sin permiso para publicar' });
    }

    const { data: fila, error: eFila } = await admin
      .from('pre_amenazas')
      .select(
        'id, codigo, estado, canton, sector, referencia, lat, lon, afectacion, nivel_riesgo, riesgo_brigadas, relato, motivo_resolucion, photo_file_id, video_file_id, canal_publico_message_id'
      )
      .eq('id', id)
      .maybeSingle();

    if (eFila) throw new Error('Error consultando pre_amenazas');
    if (!fila) return res.status(404).json({ error: 'Pre-amenaza no encontrada' });

    const cod = codigoAmenaza(fila);

    if (accionSolicitada === 'resuelta' || fila.estado === 'resuelta') {
      if (fila.estado !== 'resuelta') {
        return res.status(409).json({
          error: 'Solo se puede notificar resolución para amenazas en estado resuelta.',
        });
      }

      const motivo = String(body?.motivo_resolucion || fila.motivo_resolucion || '').trim();
      if (motivo.length < 3) {
        return res.status(400).json({ error: 'Falta un motivo de resolución válido.' });
      }

      const textoResuelta = armarTextoResuelta(fila, cod, motivo);
      const msgExistente = fila.canal_publico_message_id || body?.canal_publico_message_id || null;

      if (msgExistente) {
        try {
          await tg('editMessageText', {
            chat_id: PUBLIC_CHANNEL_ID,
            message_id: Number(msgExistente),
            text: textoResuelta,
            parse_mode: 'HTML',
            disable_web_page_preview: true,
          });

          return res.status(200).json({
            ok: true,
            accion: 'resuelta',
            codigo: cod,
            canal_publico_message_id: Number(msgExistente),
          });
        } catch (errEdit) {
          if (!esMensajeInexistente(errEdit?.message)) {
            throw errEdit;
          }
        }
      }

      const msgNuevo = await tg('sendMessage', {
        chat_id: PUBLIC_CHANNEL_ID,
        text: textoResuelta,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      });

      const nuevoId = msgNuevo?.message_id || null;
      if (nuevoId) {
        await admin
          .from('pre_amenazas')
          .update({ canal_publico_message_id: nuevoId })
          .eq('id', fila.id);
      }

      return res.status(200).json({
        ok: true,
        accion: 'resuelta',
        codigo: cod,
        canal_publico_message_id: nuevoId,
      });
    }

    // Regla estricta: solo se difunde al canal público si ya está confirmada
    if (fila.estado !== 'confirmada') {
      return res.status(409).json({
        error: 'Solo se pueden publicar en el canal informativo las amenazas confirmadas.',
      });
    }

    if (fila.canal_publico_message_id) {
      return res.status(200).json({
        ok: true,
        yaPublicada: true,
        codigo: cod,
        canal_publico_message_id: fila.canal_publico_message_id,
      });
    }

    const mapaUrl = `https://maps.google.com/?q=${fila.lat},${fila.lon}`;
    const precaucion = fila.riesgo_brigadas
      ? 'Riesgo para brigadas en campo y ciudadanos'
      : 'Riesgo vial o peatonal en la zona';

    const lines = [
      `⚠️ <b>Amenaza confirmada · ${esc(cod)}</b>`,
      `• <b>Situación:</b> <b>${esc(fila.afectacion)}</b>`,
      `• <b>Sector:</b> ${esc(fila.canton)} · ${esc(fila.sector)}${fila.referencia ? ` (${esc(fila.referencia)})` : ''}`,
      `• <b>Precaución:</b> ${esc(precaucion)}`,
      fila.relato ? `• <b>Detalle:</b> ${esc(fila.relato)}` : null,
      `• <b>Ubicación:</b> <a href="${esc(mapaUrl)}">Ver en Google Maps</a>`,
      '',
      '<i>Información confirmada por el equipo de monitoreo. Mantén distancia de la zona y ante emergencia inmediata llama al 911.</i>',
    ]
      .filter(Boolean)
      .join('\n');

    const msgPublico = await tg('sendMessage', {
      chat_id: PUBLIC_CHANNEL_ID,
      text: lines,
      parse_mode: 'HTML',
      disable_web_page_preview: false,
    });

    if (fila.video_file_id) {
      await tg('sendVideo', {
        chat_id: PUBLIC_CHANNEL_ID,
        video: fila.video_file_id,
        caption: `🎥 Evidencia · ${cod}`,
      });
    } else if (fila.photo_file_id) {
      await tg('sendPhoto', {
        chat_id: PUBLIC_CHANNEL_ID,
        photo: fila.photo_file_id,
        caption: `📷 Evidencia · ${cod}`,
      });
    }

    const messageId = msgPublico?.message_id || null;
    if (messageId) {
      await admin
        .from('pre_amenazas')
        .update({ canal_publico_message_id: messageId })
        .eq('id', fila.id);
    }

    return res.status(200).json({
      ok: true,
      codigo: cod,
      canal_publico_message_id: messageId,
    });
  } catch (err) {
    console.error('publicar-amenaza error:', err?.message || 'unknown');
    return res.status(502).json({
      error: err?.message || 'No se pudo publicar en el canal comunitario',
    });
  }
}
