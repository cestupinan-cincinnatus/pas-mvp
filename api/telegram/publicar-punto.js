const TIPO_ETIQUETA = {
  albergue: 'Albergue temporal',
  acopio: 'Centro de acopio',
  ambos: 'Albergue y centro de acopio',
  brigada_medica: 'Brigada médica',
  entrega_insumos: 'Entrega de alimentos y medicinas',
};

const TIPOS_TEMPORALES = new Set(['brigada_medica', 'entrega_insumos']);

function escapeHtml(texto) {
  return String(texto ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatearFechaEc(iso) {
  if (!iso) return '';
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return String(iso);
  return fecha.toLocaleString('es-EC', {
    timeZone: 'America/Guayaquil',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function armarTextoMensaje(punto, accion = 'publicar') {
  const esTemp = TIPOS_TEMPORALES.has(punto.tipo);
  const tipoLabel = TIPO_ETIQUETA[punto.tipo] || 'Punto seguro';
  const ahoraEc = formatearFechaEc(new Date().toISOString());

  let encabezado = esTemp
    ? `🚨 <b>JORNADA TEMPORAL: ${escapeHtml(tipoLabel.toUpperCase())}</b>`
    : `🏠 <b>PUNTO SEGURO: ${escapeHtml(tipoLabel.toUpperCase())}</b>`;

  if (accion === 'actualizar') {
    encabezado = `✏️ <b>[ACTUALIZADO · ${escapeHtml(ahoraEc)}] ${escapeHtml(tipoLabel.toUpperCase())}</b>`;
  } else if (accion === 'cerrar') {
    encabezado = `⛔ <b>[CERRADO · ${escapeHtml(ahoraEc)}] ${escapeHtml(tipoLabel.toUpperCase())}</b>`;
  }

  const lineas = [encabezado, `📍 <b>${escapeHtml(punto.nombre)}</b>`];

  const ubicacion = [punto.canton, punto.sector].filter(Boolean).join(' · ');
  if (ubicacion) {
    lineas.push(`📌 Ubicación: ${escapeHtml(ubicacion)}`);
  }

  if (esTemp) {
    const inicio = formatearFechaEc(punto.inicia_en);
    const fin = formatearFechaEc(punto.finaliza_en);
    const vigencia =
      inicio && fin
        ? `Del ${inicio} al ${fin}`
        : inicio
          ? `Desde ${inicio}`
          : fin
            ? `Hasta ${fin}`
            : null;
    if (vigencia) {
      lineas.push(`🕒 Vigencia: <b>${escapeHtml(vigencia)}</b>`);
    }
    if (punto.horario) {
      lineas.push(`ℹ️ Observación: ${escapeHtml(punto.horario)}`);
    }
  } else {
    if (punto.horario) {
      lineas.push(`🕒 Horario: <b>${escapeHtml(punto.horario)}</b>`);
    }
    if (punto.capacidad != null && punto.capacidad !== '') {
      lineas.push(`👥 Capacidad aprox.: <b>${escapeHtml(punto.capacidad)}</b> personas`);
    }
  }

  if (punto.organizacion) {
    lineas.push(`🏢 Organiza: ${escapeHtml(punto.organizacion)}`);
  }
  if (punto.contacto) {
    lineas.push(`📞 Contacto: ${escapeHtml(punto.contacto)}`);
  }

  const lat = Number(punto.lat);
  const lon = Number(punto.lon);
  if (Number.isFinite(lat) && Number.isFinite(lon)) {
    lineas.push(`🗺 <a href="https://maps.google.com/?q=${lat},${lon}">Ver ubicación en mapa</a>`);
  }

  return lineas.join('\n');
}

function esMensajeInexistente(errorMsg = '') {
  return /message to edit not found|message not found|message_id_invalid|chat not found/i.test(
    String(errorMsg)
  );
}

async function llamarTelegram(token, metodo, body) {
  const resp = await fetch(`https://api.telegram.org/bot${token}/${metodo}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data.ok) {
    throw new Error(data.description || `Error de Telegram en ${metodo} (HTTP ${resp.status})`);
  }
  return data.result;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Método no permitido' });
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const canalId = process.env.TELEGRAM_PUBLIC_CHANNEL_ID || process.env.TELEGRAM_CANAL_ID;

  if (!botToken || !canalId) {
    return res.status(500).json({
      ok: false,
      error: 'Falta configurar TELEGRAM_BOT_TOKEN o TELEGRAM_PUBLIC_CHANNEL_ID en el servidor.',
    });
  }

  const { accion = 'publicar', punto, messageId } = req.body || {};

  if (!punto || !punto.nombre) {
    return res.status(400).json({ ok: false, error: 'Faltan los datos del punto seguro.' });
  }

  try {
    const idExistente = messageId ?? punto.telegram_message_id ?? null;

    if ((accion === 'actualizar' || accion === 'cerrar') && idExistente) {
      const text = armarTextoMensaje(punto, accion);
      try {
        const editado = await llamarTelegram(botToken, 'editMessageText', {
          chat_id: canalId,
          message_id: Number(idExistente),
          text,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
        });

        return res.status(200).json({
          ok: true,
          accion,
          message_id: editado?.message_id ?? Number(idExistente),
          publicado_en: new Date().toISOString(),
        });
      } catch (errEdit) {
        if (esMensajeInexistente(errEdit?.message)) {
          if (accion === 'cerrar') {
            return res.status(200).json({
              ok: true,
              accion: 'cerrar',
              omitido: true,
              message_id: null,
              publicado_en: new Date().toISOString(),
            });
          }

          const textoNuevo = armarTextoMensaje(punto, 'publicar');
          const reenviado = await llamarTelegram(botToken, 'sendMessage', {
            chat_id: canalId,
            text: textoNuevo,
            parse_mode: 'HTML',
            disable_web_page_preview: true,
          });

          return res.status(200).json({
            ok: true,
            accion: 'republicado',
            message_id: reenviado?.message_id ?? null,
            publicado_en: new Date().toISOString(),
          });
        }
        throw errEdit;
      }
    }

    if (accion === 'cerrar' && !idExistente) {
      return res.status(200).json({
        ok: true,
        accion: 'cerrar',
        omitido: true,
        message_id: null,
        publicado_en: new Date().toISOString(),
      });
    }

    const text = armarTextoMensaje(punto, 'publicar');
    const enviado = await llamarTelegram(botToken, 'sendMessage', {
      chat_id: canalId,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    });

    return res.status(200).json({
      ok: true,
      accion: 'publicar',
      message_id: enviado?.message_id ?? null,
      publicado_en: new Date().toISOString(),
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err?.message || 'No se pudo publicar en el canal de Telegram.',
    });
  }
}
