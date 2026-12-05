import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const TELEGRAM_WEBHOOK_SECRET = process.env.TELEGRAM_WEBHOOK_SECRET;

const supabase =
  SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;

async function enviarMensajeTelegram(chatId, texto) {
  if (!TELEGRAM_BOT_TOKEN || !chatId) {
    console.error('[TG] Falta TELEGRAM_BOT_TOKEN o chatId', {
      hasToken: Boolean(TELEGRAM_BOT_TOKEN),
      chatId,
    });
    return;
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: texto,
        parse_mode: 'HTML',
      }),
    });
    const data = await res.json().catch(() => null);
    console.log('[TG] sendMessage respuesta:', {
      httpStatus: res.status,
      ok: data?.ok,
      description: data?.description || null,
      errorCode: data?.error_code || null,
    });
  } catch (err) {
    console.error('[TG] Error de red en sendMessage:', err?.message || err);
  }
}

async function obtenerUrlFotoTelegram(fileId) {
  if (!TELEGRAM_BOT_TOKEN || !fileId) return null;
  try {
    const res = await fetch(
      `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getFile?file_id=${encodeURIComponent(fileId)}`
    );
    const json = await res.json();
    const filePath = json?.result?.file_path;
    if (!filePath) return null;
    return `https://api.telegram.org/file/bot${TELEGRAM_BOT_TOKEN}/${filePath}`;
  } catch (err) {
    console.error('[TG] Error obteniendo URL de foto:', err?.message || err);
    return null;
  }
}

/**
- Extrae datos estructurados opcionales si el vecino envía líneas como:
- Canton: Guayaquil
- Sector: Pascuales
- Personas: 4
- Tel: 0999999999
- Atrapados: si
 */
function analizarTextoCiudadano(texto) {
  const limpio = String(texto || '').trim();
  const lineas = limpio.split('\n').map((l) => l.trim()).filter(Boolean);

  let canton = 'Guayaquil';
  let sector = 'Sector reportado por Telegram';
  let referencia = null;
  let telefono = null;
  let personas = null;
  let atrapados = false;
  const relatoLibre = [];

  for (const linea of lineas) {
    const mCanton = linea.match(/^cant[oó]n\s*:\s*(.+)$/i);
    if (mCanton) {
      canton = mCanton[1].trim();
      continue;
    }
    const mSector = linea.match(/^sector\s*:\s*(.+)$/i);
    if (mSector) {
      sector = mSector[1].trim();
      continue;
    }
    const mRef = linea.match(/^ref(?:erencia)?\s*:\s*(.+)$/i);
    if (mRef) {
      referencia = mRef[1].trim();
      continue;
    }
    const mTel = linea.match(/^tel(?:[eé]fono)?\s*:\s*(.+)$/i);
    if (mTel) {
      telefono = mTel[1].trim();
      continue;
    }
    const mPers = linea.match(/^personas?\s*:\s*(\d+)/i);
    if (mPers) {
      const n = parseInt(mPers[1], 10);
      if (n >= 1) personas = n;
      continue;
    }
    const mAtrap = linea.match(/^atrapados?\s*:\s*(s[ií]|true|1)/i);
    if (mAtrap) {
      atrapados = true;
      continue;
    }
    relatoLibre.push(linea);
  }

  const relato = relatoLibre.join(' ').trim() || limpio || null;
  if (/atrapad[oa]s?|no podemos salir|agua al pecho|techo/i.test(limpio)) {
    atrapados = true;
  }

  return { canton, sector, referencia, telefono, personas, atrapados, relato };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Método no permitido' });
  }

  if (TELEGRAM_WEBHOOK_SECRET) {
    const headerSecret = req.headers['x-telegram-bot-api-secret-token'];
    if (headerSecret !== TELEGRAM_WEBHOOK_SECRET) {
      console.error('[TG] 401 secret mismatch:', {
        hasHeader: Boolean(headerSecret),
        lenHeader: headerSecret ? headerSecret.length : 0,
        lenEnv: TELEGRAM_WEBHOOK_SECRET.length,
      });
      return res.status(401).json({ ok: false, error: 'Token secreto inválido' });
    }
  }

  if (!supabase) {
    console.error('[SB] Cliente Supabase no inicializado:', {
      hasUrl: Boolean(SUPABASE_URL),
      hasServiceKey: Boolean(SUPABASE_SERVICE_ROLE_KEY),
    });
    return res.status(500).json({ ok: false, error: 'Faltan variables de Supabase en el servidor' });
  }

  try {
    const update = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const msg = update?.message || update?.edited_message;

    if (!msg || !msg.chat?.id) {
      console.log('[TG] Update ignorado sin msg.chat.id:', { updateId: update?.update_id });
      return res.status(200).json({ ok: true, ignorado: true });
    }

    const chatId = msg.chat.id;
    const messageId = msg.message_id;
    const texto = msg.text || msg.caption || '';

    console.log('[TG] Mensaje recibido:', {
      chatId,
      messageId,
      hasLocation: Boolean(msg.location),
      hasPhoto: Array.isArray(msg.photo) && msg.photo.length > 0,
      textoPreview: texto.slice(0, 60),
    });

    // Comando de bienvenida / instrucciones
    if (/^\/start\b|^\/ayuda\b/i.test(texto.trim())) {
      console.log('[TG] Ejecutando /start o /ayuda');
      await enviarMensajeTelegram(
        chatId,
        [
          '🛡 <b>Sistema PAS · Pre-alertas Ciudadanas</b>',
          '',
          'Para reportar una inundación o afectación en tu sector:',
          '1️⃣ Envía tu <b>Ubicación GPS</b> (clip 📎 → Ubicación).',
          '2️⃣ En el mensaje o foto indica tu <b>Sector</b>, qué ocurre y cuántas personas están afectadas.',
          '',
          'Ejemplo:',
          '<code>Sector: Mucho Lote 2\nPersonas: 4\nTel: 0991234567\nAgua entrando a la vivienda.</code>',
          '',
          '🚨 <i>Si hay peligro inmediato para la vida, llama directo al <b>911</b>.</i>',
        ].join('\n')
      );
      return res.status(200).json({ ok: true });
    }

    // Requerimos coordenadas GPS de Telegram para ubicar la pre-alerta en el mapa
    const loc = msg.location;
    if (!loc || typeof loc.latitude !== 'number' || typeof loc.longitude !== 'number') {
      console.log('[TG] Falta ubicación GPS, enviando aviso');
      await enviarMensajeTelegram(
        chatId,
        [
          '📍 Para registrar tu pre-alerta en el mapa necesitamos tu <b>ubicación GPS</b>.',
          'Toca el ícono del clip (📎) → <b>Ubicación</b> → <b>Enviar mi ubicación actual</b>, y luego escribe el sector y lo que sucede.',
          '',
          '🚨 Ante emergencia grave, llama al <b>911</b>.',
        ].join('\n')
      );
      return res.status(200).json({ ok: true, falta_ubicacion: true });
    }

    const parsed = analizarTextoCiudadano(texto);
    const nombreContacto = [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(' ').trim() || null;
    const username = msg.from?.username ? `@${msg.from.username}` : null;

    let fotoUrl = null;
    if (Array.isArray(msg.photo) && msg.photo.length > 0) {
      const mejorFoto = msg.photo[msg.photo.length - 1];
      fotoUrl = await obtenerUrlFotoTelegram(mejorFoto.file_id);
    }

    const fila = {
      telegram_chat_id: chatId,
      telegram_message_id: messageId,
      telegram_usuario: username,
      canton: parsed.canton,
      sector: parsed.sector,
      referencia: parsed.referencia,
      lat: loc.latitude,
      lon: loc.longitude,
      contacto: nombreContacto,
      telefono: parsed.telefono,
      relato: parsed.relato,
      foto_url: fotoUrl,
      personas_estimadas: parsed.personas,
      personas_atrapadas: parsed.atrapados,
      prioridad_sugerida: parsed.atrapados ? 'rojo' : 'amarillo',
    };

    console.log('[SB] Insertando en pre_alertas:', {
      chatId,
      messageId,
      canton: fila.canton,
      sector: fila.sector,
      lat: fila.lat,
      lon: fila.lon,
    });

    const { data, error } = await supabase
      .from('pre_alertas')
      .insert(fila)
      .select('id, codigo')
      .single();

    if (error) {
      console.error('[SB] Error insertando en pre_alertas:', {
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
      });
      // Código 23505 = mensaje ya procesado previamente (idempotencia)
      if (error.code === '23505') {
        return res.status(200).json({ ok: true, duplicado: true });
      }
      throw error;
    }

    console.log('[SB] Insertado correctamente:', data);

    await enviarMensajeTelegram(
      chatId,
      [
        `✅ <b>Pre-alerta recibida (${data.codigo || `PRE-${data.id}`})</b>`,
        `📍 Coordenadas registradas: ${loc.latitude.toFixed(5)}, ${loc.longitude.toFixed(5)}`,
        'Un operador de monitoreo revisará tu reporte para validación.',
        '',
        '🚨 <i>Si la situación empeora o hay personas en riesgo inmediato, llama al <b>911</b>.</i>',
      ].join('\n')
    );

    return res.status(200).json({ ok: true, codigo: data.codigo });
  } catch (err) {
    console.error('Error en webhook Telegram:', {
      message: err?.message || String(err),
      code: err?.code || null,
      details: err?.details || null,
    });
    return res.status(500).json({ ok: false, error: 'Error interno procesando pre-alerta' });
  }
}