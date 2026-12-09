// Webhook del bot de Telegram de PAS (pre-alertas ciudadanas).
// Variables de entorno (Vercel): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, TELEGRAM_BOT_TOKEN,
// TELEGRAM_WEBHOOK_SECRET (obligatoria), TELEGRAM_STAFF_CHAT_ID, PAS_INFO_URL, PAS_EMERGENCY_URL.
// La app web usa HashRouter: las URLs deben llevar "#/", p. ej. https://pas-mvp-eight.vercel.app/#/comunidad.
import { createClient } from '@supabase/supabase-js';
import { timingSafeEqual } from 'node:crypto';

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const TELEGRAM_WEBHOOK_SECRET = process.env.TELEGRAM_WEBHOOK_SECRET;
const TELEGRAM_STAFF_CHAT_ID = process.env.TELEGRAM_STAFF_CHAT_ID;
const INFO_URL = process.env.PAS_INFO_URL || '';
const EMERGENCY_URL = process.env.PAS_EMERGENCY_URL || INFO_URL;
const COOLDOWN_SECONDS = 45;

const supabase =
  SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;

// ---------- Utilidades ----------
const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const limpiar = (s, max) =>
  String(s ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .trim()
    .slice(0, max) || null;

const urlOk = (u) => typeof u === 'string' && /^https:\/\/\S+$/.test(u);

const NIVEL_TXT = {
  patio_calle: 'Agua en calle / patio',
  dentro_vivienda: 'Dentro de vivienda',
  mayor_1m: 'Desborde / nivel grave',
};

const NIVELES_AGUA = {
  agua_patio_calle: 'patio_calle',
  agua_dentro_vivienda: 'dentro_vivienda',
  agua_grave: 'mayor_1m',
};

const PERSONAS = { pers_2: 2, pers_6: 6, pers_15: 15, pers_none: null };
const RE_TEL = /^[0-9+\s-]{7,15}$/;

async function tg(method, payload, intento = 0) {
  if (!TELEGRAM_BOT_TOKEN) return null;
  try {
    const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.status === 429 && intento === 0) {
      const json = await res.json().catch(() => null);
      const espera = Math.min(Number(json?.parameters?.retry_after) || 1, 2);
      await new Promise((r) => setTimeout(r, espera * 1000));
      return tg(method, payload, 1);
    }
    if (!res.ok) {
      console.error(`Telegram ${method} HTTP ${res.status}`);
      return null;
    }
    return await res.json();
  } catch (err) {
    console.error(`Telegram ${method} error:`, err?.message || 'unknown');
    return null;
  }
}

const sendMsg = (chatId, text, extra = {}) =>
  chatId ? tg('sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', ...extra }) : null;

const ackCallback = (id) =>
  id ? tg('answerCallbackQuery', { callback_query_id: id, show_alert: false }) : null;

function secretoValido(recibido) {
  if (typeof recibido !== 'string') return false;
  const a = Buffer.from(recibido);
  const b = Buffer.from(TELEGRAM_WEBHOOK_SECRET);
  return a.length === b.length && timingSafeEqual(a, b);
}

// ---------- Teclados ----------
const menuInicio = () => {
  const filas = [[{ text: '🚨 Reportar inundación / afectación', callback_data: 'start_report' }]];
  if (urlOk(INFO_URL)) filas.push([{ text: '🌐 Página informativa', url: INFO_URL }]);
  if (urlOk(EMERGENCY_URL)) filas.push([{ text: '🆘 Directorio de emergencia', url: EMERGENCY_URL }]);
  return { inline_keyboard: filas };
};

const tecladoTipoAgua = () => ({
  inline_keyboard: [
    [
      { text: '🌊 Agua en calle / patio', callback_data: 'agua_patio_calle' },
      { text: '🏠 Dentro de vivienda', callback_data: 'agua_dentro_vivienda' },
    ],
    [{ text: '⚠️ Desborde / nivel grave', callback_data: 'agua_grave' }],
  ],
});

const tecladoPersonas = () => ({
  inline_keyboard: [
    [
      { text: '1–3 personas', callback_data: 'pers_2' },
      { text: '4–10 personas', callback_data: 'pers_6' },
    ],
    [
      { text: 'Más de 10', callback_data: 'pers_15' },
      { text: 'No estoy seguro', callback_data: 'pers_none' },
    ],
  ],
});

const tecladoAtrapados = () => ({
  inline_keyboard: [
    [
      { text: '⚠️ Sí, hay atrapados', callback_data: 'atrap_si' },
      { text: 'No hay atrapados', callback_data: 'atrap_no' },
    ],
  ],
});

const tecladoValidarCampo = (textoNo = '❌ No, corregir') => ({
  inline_keyboard: [
    [
      { text: '✅ Sí, es correcto', callback_data: 'campo_si' },
      { text: textoNo, callback_data: 'campo_no' },
    ],
  ],
});

const tecladoFoto = () => ({
  inline_keyboard: [[{ text: '⏭️ Omitir foto', callback_data: 'skip_photo' }]],
});

const tecladoAvisoSinFoto = () => ({
  inline_keyboard: [
    [{ text: '📷 Agregar foto ahora', callback_data: 'volver_foto' }],
    [{ text: '➡️ Continuar sin foto', callback_data: 'confirmar_sin_foto' }],
  ],
});

const tecladoConfirmar = () => ({
  inline_keyboard: [
    [{ text: '✅ Confirmar y registrar alerta', callback_data: 'confirm_alert' }],
    [
      { text: '📍 Cambiar ubicación', callback_data: 'edit_loc' },
      { text: '📝 Editar relato', callback_data: 'edit_relato' },
    ],
    [{ text: '❌ Cancelar borrador', callback_data: 'cancel_draft' }],
  ],
});

const tecladoUbicacion = () => ({
  keyboard: [[{ text: '📍 Enviar mi ubicación GPS', request_location: true }]],
  resize_keyboard: true,
  one_time_keyboard: true,
});

// ---------- Borradores ----------
async function getDraft(chatId) {
  const { data, error } = await supabase
    .from('telegram_borradores')
    .select('paso, datos')
    .eq('telegram_chat_id', chatId)
    .maybeSingle();
  if (error) throw new Error(`getDraft: ${error.message}`);
  return data || { paso: 'inicio', datos: {} };
}

async function saveDraft(chatId, paso, patch = {}, reset = false) {
  const { data, error } = await supabase.rpc('guardar_borrador', {
    p_chat: chatId,
    p_paso: paso,
    p_patch: patch,
    p_reset: reset,
  });
  if (error) throw new Error(`saveDraft: ${error.message}`);
  return { paso, datos: data || patch };
}

async function enCooldown(chatId) {
  const { data, error } = await supabase
    .from('pre_alertas')
    .select('creado')
    .eq('telegram_chat_id', chatId)
    .order('creado', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data?.creado) return 0;
  const elapsedSec = (Date.now() - new Date(data.creado).getTime()) / 1000;
  return elapsedSec < COOLDOWN_SECONDS ? Math.ceil(COOLDOWN_SECONDS - elapsedSec) : 0;
}

// ---------- Texto y validación de ítems ----------
function parseTextoOpcional(texto) {
  const lineas = String(texto || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  let sector = null;
  let referencia = null;
  let telefono = null;
  const libres = [];
  for (const l of lineas) {
    const mSec = l.match(/^sector\s*:\s*(.+)$/i);
    const mRef = l.match(/^ref(?:erencia)?\s*:\s*(.+)$/i);
    const mTel = l.match(/^tel(?:[eé]fono)?\s*:\s*(.+)$/i);
    if (mSec) sector = mSec[1].trim();
    else if (mRef) referencia = mRef[1].trim();
    else if (mTel) telefono = mTel[1].trim();
    else libres.push(l);
  }
  return {
    sector: limpiar(sector, 100),
    referencia: limpiar(referencia, 150),
    telefono: telefono && RE_TEL.test(telefono) ? telefono : null,
    relato: limpiar(libres.join(' ') || texto, 1000),
  };
}

function mensajeValidacionCampo(d) {
  const pend = d?.pendiente_campo;
  if (!pend) return '¿Es correcta esta información?';

  switch (pend.tipo) {
    case 'tipo_agua':
      return [
        '🔎 <b>Confirmación de tipo de afectación</b>',
        `Seleccionaste: <b>${esc(NIVEL_TXT[pend.nivel_agua_estimado] || 'No indicado')}</b>`,
        '',
        '¿Es correcta esta información?',
      ].join('\n');

    case 'ubicacion':
      return [
        '🔎 <b>Confirmación de ubicación GPS</b>',
        `Coordenadas: <b>${Number(pend.lat).toFixed(5)}, ${Number(pend.lon).toFixed(5)}</b>`,
        '',
        '¿Es correcta esta información?',
      ].join('\n');

    case 'sector':
      return [
        '🔎 <b>Confirmación de sector</b>',
        `Sector: <b>${esc(pend.sector)}</b>`,
        pend.referencia ? `Referencia: <b>${esc(pend.referencia)}</b>` : null,
        pend.telefono ? `Teléfono: <b>${esc(pend.telefono)}</b>` : null,
        '',
        '¿Es correcta esta información?',
      ]
        .filter(Boolean)
        .join('\n');

    case 'personas':
      return [
        '🔎 <b>Confirmación de personas afectadas</b>',
        `Cantidad estimada: <b>${pend.personas_estimadas ?? 'No estoy seguro'}</b>`,
        '',
        '¿Es correcta esta información?',
      ].join('\n');

    case 'atrapados':
      return [
        '🔎 <b>Confirmación de personas atrapadas / riesgo</b>',
        `Estado: <b>${pend.personas_atrapadas ? 'Sí, hay atrapados 🔴' : 'No hay atrapados'}</b>`,
        '',
        '¿Es correcta esta información?',
      ].join('\n');

    case 'relato':
      return [
        '🔎 <b>Confirmación de relato</b>',
        `Relato: <i>"${esc(pend.relato)}"</i>`,
        '',
        '¿Es correcta esta información?',
      ].join('\n');

    case 'foto':
      return [
        '🔎 <b>Confirmación de fotografía</b>',
        'Se recibió la foto de evidencia.',
        '',
        '¿Es correcta esta información?',
      ].join('\n');

    default:
      return '¿Es correcta esta información?';
  }
}

function resumenBorrador(d) {
  const gps =
    typeof d.lat === 'number' && typeof d.lon === 'number'
      ? `${d.lat.toFixed(5)}, ${d.lon.toFixed(5)}`
      : 'Pendiente';
  return [
    '📋 <b>Revisa tu pre-alerta antes de enviar</b>',
    '',
    `• <b>Tipo / Nivel:</b> ${esc(NIVEL_TXT[d.nivel_agua_estimado] || 'No indicado')}`,
    `• <b>Sector:</b> ${esc(d.sector || 'No indicado')}${d.referencia ? ` (${esc(d.referencia)})` : ''}`,
    `• <b>GPS:</b> ${gps}`,
    `• <b>Personas:</b> ${d.personas_estimadas ?? 'No especificado'}`,
    `• <b>Atrapados:</b> ${d.personas_atrapadas ? 'Sí 🔴' : 'No'}`,
    `• <b>Relato:</b> ${d.relato ? esc(d.relato) : 'No indicado'}`,
    `• <b>Foto:</b> ${d.photo_file_id ? 'Adjunta 📷' : 'Sin foto (menor prioridad / mayor validación)'}`,
  ].join('\n');
}

async function reenviarPaso(chatId, draft, avisoPrevio = null) {
  const prefijo = avisoPrevio ? `${avisoPrevio}\n\n` : '';
  const d = draft.datos || {};

  switch (draft.paso) {
    case 'esperando_tipo':
      return sendMsg(chatId, `${prefijo}🔎 <b>Paso 1:</b> Elige el tipo de afectación con los botones:`, {
        reply_markup: tecladoTipoAgua(),
      });
    case 'validando_tipo':
      return sendMsg(chatId, `${prefijo}${mensajeValidacionCampo(d)}`, {
        reply_markup: tecladoValidarCampo(),
      });
    case 'esperando_ubicacion':
    case 'editando_ubicacion':
      return sendMsg(
        chatId,
        `${prefijo}📍 <b>Paso 2:</b> Envía tu <b>ubicación GPS</b> usando el botón o el clip (📎 → Ubicación).`,
        { reply_markup: tecladoUbicacion() }
      );
    case 'validando_ubicacion':
      return sendMsg(chatId, `${prefijo}${mensajeValidacionCampo(d)}`, {
        reply_markup: tecladoValidarCampo(),
      });
    case 'esperando_sector':
      return sendMsg(
        chatId,
        `${prefijo}🏘 <b>Paso 3:</b> Escribe el <b>sector</b> o referencia (ej. Pascuales, Mucho Lote 2):`,
        { reply_markup: { remove_keyboard: true } }
      );
    case 'validando_sector':
      return sendMsg(chatId, `${prefijo}${mensajeValidacionCampo(d)}`, {
        reply_markup: tecladoValidarCampo(),
      });
    case 'esperando_personas':
      return sendMsg(
        chatId,
        `${prefijo}👥 <b>Paso 4:</b> Selecciona cuántas personas están afectadas usando los botones:`,
        { reply_markup: tecladoPersonas() }
      );
    case 'validando_personas':
      return sendMsg(chatId, `${prefijo}${mensajeValidacionCampo(d)}`, {
        reply_markup: tecladoValidarCampo(),
      });
    case 'esperando_atrapados':
      return sendMsg(
        chatId,
        `${prefijo}⚠️ <b>Paso 5:</b> Indica con los botones si hay personas atrapadas o en peligro inmediato:`,
        { reply_markup: tecladoAtrapados() }
      );
    case 'validando_atrapados':
      return sendMsg(chatId, `${prefijo}${mensajeValidacionCampo(d)}`, {
        reply_markup: tecladoValidarCampo(),
      });
    case 'esperando_relato':
    case 'editando_relato':
      return sendMsg(
        chatId,
        `${prefijo}📝 <b>Paso 6:</b> Escribe un relato breve en texto de lo que está ocurriendo:`,
        { reply_markup: { remove_keyboard: true } }
      );
    case 'validando_relato':
      return sendMsg(chatId, `${prefijo}${mensajeValidacionCampo(d)}`, {
        reply_markup: tecladoValidarCampo(),
      });
    case 'esperando_foto':
      return sendMsg(
        chatId,
        `${prefijo}📷 <b>Paso 7 (opcional):</b> Agrega una foto como evidencia o pulsa <b>Omitir foto</b>.`,
        { reply_markup: tecladoFoto() }
      );
    case 'validando_foto':
      return sendMsg(chatId, `${prefijo}${mensajeValidacionCampo(d)}`, {
        reply_markup: tecladoValidarCampo('❌ No, cambiar foto'),
      });
    case 'confirmando_sin_foto':
      return sendMsg(
        chatId,
        `${prefijo}⚠️ <b>Aviso importante:</b> En caso de no adjuntar una foto o una evidencia válida de la situación, su alerta va a perder prioridad o va a tardar más en ser validada.\n\n¿Deseas agregar una foto o continuar sin foto?`,
        { reply_markup: tecladoAvisoSinFoto() }
      );
    case 'confirmando':
      return sendMsg(chatId, `${prefijo}${resumenBorrador(d)}`, {
        reply_markup: tecladoConfirmar(),
      });
    default:
      return sendMsg(
        chatId,
        `${prefijo}🛡 <b>Sistema PAS · Pre-alertas Ciudadanas</b>\nElige una opción:`,
        { reply_markup: menuInicio() }
      );
  }
}

// ---------- Sala situacional ----------
async function notificarSalaSituacional(alerta, d, chatId) {
  if (!TELEGRAM_STAFF_CHAT_ID) {
    console.error('Falta TELEGRAM_STAFF_CHAT_ID: no se avisó al staff');
    return null;
  }
  const code = esc(alerta.codigo || `PRE-${alerta.id}`);
  const lines = [
    `🚨 <b>Pre-alerta ${code}</b> · Prioridad: <b>${esc(String(alerta.prioridad_sugerida || 'amarillo').toUpperCase())}</b>`,
    `• <b>Sector:</b> ${esc(d.canton || 'Guayaquil')} / ${esc(d.sector || 'Sin sector')}${d.referencia ? ` (${esc(d.referencia)})` : ''}`,
    `• <b>Nivel agua:</b> ${esc(NIVEL_TXT[d.nivel_agua_estimado] || 'N/D')} · <b>Personas:</b> ${d.personas_estimadas ?? 'N/D'} · <b>Atrapados:</b> ${d.personas_atrapadas ? 'SÍ' : 'No'}`,
    `• <b>Vecino:</b> ${esc(d.contacto || 'N/D')} (${esc(d.telefono || 'Sin tel')}) · ${esc(d.telegram_usuario || chatId)}`,
    `• <b>Relato:</b> ${d.relato ? esc(d.relato) : 'Sin relato'}`,
    `• <b>Evidencia foto:</b> ${d.photo_file_id ? 'Sí' : 'No (menor prioridad / mayor validación)'}`,
    `• <b>Mapa:</b> https://maps.google.com/?q=${d.lat},${d.lon}`,
  ];
  const msgRes = await sendMsg(TELEGRAM_STAFF_CHAT_ID, lines.join('\n'));
  if (d.photo_file_id) {
    await tg('sendPhoto', {
      chat_id: TELEGRAM_STAFF_CHAT_ID,
      photo: d.photo_file_id,
      caption: `📷 ${alerta.codigo || `PRE-${alerta.id}`}`,
    });
  }
  return msgRes?.result?.message_id || null;
}

// ---------- Confirmar alerta final ----------
async function confirmarAlerta(cq, chatId, contacto, telegram_usuario) {
  const { data: reclamado, error: eClaim } = await supabase
    .from('telegram_borradores')
    .delete()
    .eq('telegram_chat_id', chatId)
    .eq('paso', 'confirmando')
    .select('datos')
    .maybeSingle();
  if (eClaim) throw new Error(`claim: ${eClaim.message}`);
  if (!reclamado) {
    await sendMsg(chatId, 'No hay un borrador listo para confirmar.', { reply_markup: menuInicio() });
    return;
  }

  const d = reclamado.datos || {};
  if (typeof d.lat !== 'number' || typeof d.lon !== 'number') {
    await saveDraft(chatId, 'esperando_ubicacion', d, true);
    await sendMsg(chatId, '📍 Falta tu ubicación GPS antes de confirmar.', { reply_markup: tecladoUbicacion() });
    return;
  }

  const atrapados = d.personas_atrapadas === true;
  const sinEvidenciaFoto = !d.photo_file_id;
  const prioridad = atrapados
    ? 'rojo'
    : sinEvidenciaFoto
      ? 'amarillo'
      : d.nivel_agua_estimado === 'mayor_1m'
        ? 'rojo'
        : 'amarillo';

  const fila = {
    telegram_chat_id: chatId,
    telegram_message_id: cq.message?.message_id || null,
    telegram_usuario: d.telegram_usuario || telegram_usuario,
    canton: d.canton || 'Guayaquil',
    sector: d.sector || 'Sector reportado por Telegram',
    referencia: d.referencia || null,
    lat: d.lat,
    lon: d.lon,
    contacto: d.contacto || contacto,
    telefono: d.telefono || null,
    relato: d.relato || null,
    photo_file_id: d.photo_file_id || null,
    personas_estimadas: d.personas_estimadas ?? null,
    nivel_agua_estimado: d.nivel_agua_estimado || 'patio_calle',
    estado_vivienda_estimado: d.estado_vivienda_estimado || 'sin_dano',
    personas_atrapadas: atrapados,
    vulnerables_estimados: d.vulnerables_estimados || [],
    prioridad_sugerida: prioridad,
  };

  const { data: insertada, error } = await supabase
    .from('pre_alertas')
    .insert(fila)
    .select('id, codigo, estado, canton, sector, lat, lon, creado, prioridad_sugerida')
    .single();

  if (error) {
    console.error('Insert pre_alertas error:', error.code || error.message);
    await saveDraft(chatId, 'confirmando', d, true);
    await sendMsg(chatId, '❌ No se pudo guardar la alerta. Toca de nuevo <b>Confirmar</b>.', {
      reply_markup: tecladoConfirmar(),
    });
    return;
  }

  const staffMsgId = await notificarSalaSituacional(insertada, { ...d, ...fila }, chatId);
  await Promise.all([
    staffMsgId ? supabase.from('pre_alertas').update({ staff_message_id: staffMsgId }).eq('id', insertada.id) : null,
    sendMsg(
      chatId,
      [
        `✅ <b>Pre-alerta registrada (${esc(insertada.codigo || `PRE-${insertada.id}`)})</b>`,
        `📍 ${d.lat.toFixed(5)}, ${d.lon.toFixed(5)} · Sector: ${esc(fila.sector)}`,
        'Enviada para validación del equipo de monitoreo.',
        '',
        '🚨 <i>Si hay peligro inmediato para la vida, llama al 911.</i>',
      ].join('\n'),
      { reply_markup: menuInicio() }
    ),
  ]);
}

// ---------- Aplicar confirmación Sí de cualquier ítem ----------
async function aplicarCampoSi(chatId, draft) {
  const pend = draft.datos?.pendiente_campo;
  if (!pend) {
    await reenviarPaso(chatId, draft, '⚠️ No hay ningún ítem pendiente de confirmar.');
    return;
  }

  if (draft.paso === 'validando_tipo' && pend.tipo === 'tipo_agua') {
    await saveDraft(chatId, 'esperando_ubicacion', {
      nivel_agua_estimado: pend.nivel_agua_estimado,
      pendiente_campo: null,
    });
    await sendMsg(
      chatId,
      '📍 <b>Paso 2:</b> Envía tu <b>ubicación GPS</b> con el botón o el clip (📎 → Ubicación).',
      { reply_markup: tecladoUbicacion() }
    );
    return;
  }

  if (draft.paso === 'validando_ubicacion' && pend.tipo === 'ubicacion') {
    const siguiente = pend.editando ? 'confirmando' : 'esperando_sector';
    const updated = await saveDraft(chatId, siguiente, {
      lat: pend.lat,
      lon: pend.lon,
      pendiente_campo: null,
    });
    if (siguiente === 'confirmando') {
      await sendMsg(chatId, resumenBorrador(updated.datos), { reply_markup: tecladoConfirmar() });
    } else {
      await sendMsg(
        chatId,
        '🏘 <b>Paso 3:</b> Escribe el <b>sector</b> o referencia (ej. Pascuales, Mucho Lote 2):',
        { reply_markup: { remove_keyboard: true } }
      );
    }
    return;
  }

  if (draft.paso === 'validando_sector' && pend.tipo === 'sector') {
    await saveDraft(chatId, 'esperando_personas', {
      sector: pend.sector,
      referencia: pend.referencia || null,
      telefono: pend.telefono || null,
      pendiente_campo: null,
    });
    await sendMsg(chatId, '👥 <b>Paso 4:</b> ¿Cuántas personas están afectadas aproximadamente?', {
      reply_markup: tecladoPersonas(),
    });
    return;
  }

  if (draft.paso === 'validando_personas' && pend.tipo === 'personas') {
    await saveDraft(chatId, 'esperando_atrapados', {
      personas_estimadas: pend.personas_estimadas,
      pendiente_campo: null,
    });
    await sendMsg(chatId, '⚠️ <b>Paso 5:</b> ¿Hay personas atrapadas o en peligro inmediato?', {
      reply_markup: tecladoAtrapados(),
    });
    return;
  }

  if (draft.paso === 'validando_atrapados' && pend.tipo === 'atrapados') {
    await saveDraft(chatId, 'esperando_relato', {
      personas_atrapadas: pend.personas_atrapadas,
      pendiente_campo: null,
    });
    await sendMsg(chatId, '📝 <b>Paso 6:</b> Escribe un relato breve en texto de lo que ocurre:', {
      reply_markup: { remove_keyboard: true },
    });
    return;
  }

  if (draft.paso === 'validando_relato' && pend.tipo === 'relato') {
    const siguiente = pend.editando ? 'confirmando' : 'esperando_foto';
    const updated = await saveDraft(chatId, siguiente, {
      relato: pend.relato,
      sector: pend.sector || draft.datos?.sector || null,
      referencia: pend.referencia || draft.datos?.referencia || null,
      telefono: pend.telefono || draft.datos?.telefono || null,
      pendiente_campo: null,
    });
    if (siguiente === 'confirmando') {
      await sendMsg(chatId, resumenBorrador(updated.datos), { reply_markup: tecladoConfirmar() });
    } else {
      await sendMsg(
        chatId,
        '📷 <b>Paso 7 (opcional):</b> Agrega una foto como evidencia o pulsa <b>Omitir foto</b>.',
        { reply_markup: tecladoFoto() }
      );
    }
    return;
  }

  if (draft.paso === 'validando_foto' && pend.tipo === 'foto') {
    const updated = await saveDraft(chatId, 'confirmando', {
      photo_file_id: pend.photo_file_id,
      pendiente_campo: null,
    });
    await sendMsg(chatId, resumenBorrador(updated.datos), { reply_markup: tecladoConfirmar() });
    return;
  }

  await reenviarPaso(chatId, draft, '⚠️ Estado de validación no válido para este paso.');
}

// ---------- Aplicar corrección No (pausa y pide corregir) ----------
async function aplicarCampoNo(chatId, draft) {
  const pend = draft.datos?.pendiente_campo;
  if (!pend) {
    await reenviarPaso(chatId, draft, '⚠️ No hay ningún ítem pendiente de corregir.');
    return;
  }

  if (draft.paso === 'validando_tipo' && pend.tipo === 'tipo_agua') {
    await saveDraft(chatId, 'esperando_tipo', { pendiente_campo: null });
    await sendMsg(chatId, '⏸ Operación pausada para corrección. Elige nuevamente el tipo de afectación:', {
      reply_markup: tecladoTipoAgua(),
    });
    return;
  }

  if (draft.paso === 'validando_ubicacion' && pend.tipo === 'ubicacion') {
    const pasoLoc = pend.editando ? 'editando_ubicacion' : 'esperando_ubicacion';
    await saveDraft(chatId, pasoLoc, { pendiente_campo: null });
    await sendMsg(chatId, '⏸ Operación pausada para corrección. Envía nuevamente tu <b>ubicación GPS</b>:', {
      reply_markup: tecladoUbicacion(),
    });
    return;
  }

  if (draft.paso === 'validando_sector' && pend.tipo === 'sector') {
    await saveDraft(chatId, 'esperando_sector', { pendiente_campo: null });
    await sendMsg(chatId, '⏸ Operación pausada para corrección. Escribe nuevamente el <b>sector</b>:', {
      reply_markup: { remove_keyboard: true },
    });
    return;
  }

  if (draft.paso === 'validando_personas' && pend.tipo === 'personas') {
    await saveDraft(chatId, 'esperando_personas', { pendiente_campo: null });
    await sendMsg(
      chatId,
      '⏸ Operación pausada para corrección. Selecciona nuevamente cuántas personas están afectadas:',
      { reply_markup: tecladoPersonas() }
    );
    return;
  }

  if (draft.paso === 'validando_atrapados' && pend.tipo === 'atrapados') {
    await saveDraft(chatId, 'esperando_atrapados', { pendiente_campo: null });
    await sendMsg(
      chatId,
      '⏸ Operación pausada para corrección. Indica nuevamente si hay personas atrapadas:',
      { reply_markup: tecladoAtrapados() }
    );
    return;
  }

  if (draft.paso === 'validando_relato' && pend.tipo === 'relato') {
    const pasoRel = pend.editando ? 'editando_relato' : 'esperando_relato';
    await saveDraft(chatId, pasoRel, { pendiente_campo: null });
    await sendMsg(chatId, '⏸ Operación pausada para corrección. Escribe nuevamente el <b>relato</b>:', {
      reply_markup: { remove_keyboard: true },
    });
    return;
  }

  if (draft.paso === 'validando_foto' && pend.tipo === 'foto') {
    await saveDraft(chatId, 'esperando_foto', { pendiente_campo: null });
    await sendMsg(
      chatId,
      '⏸ Operación pausada para corrección. Agrega una foto como evidencia o pulsa <b>Omitir foto</b>:',
      { reply_markup: tecladoFoto() }
    );
    return;
  }

  await reenviarPaso(chatId, draft, '⚠️ No se pudo pausar este paso.');
}

// ---------- Botones ----------
async function manejarCallback(cq, draft) {
  const chatId = cq.message.chat.id;
  const action = String(cq.data || '').slice(0, 40);
  const contacto = limpiar([cq.from?.first_name, cq.from?.last_name].filter(Boolean).join(' '), 80);
  const telegram_usuario = cq.from?.username ? `@${cq.from.username}` : null;

  if (action === 'start_report') {
    const waitSec = await enCooldown(chatId);
    if (waitSec > 0) {
      await sendMsg(chatId, `⏳ Espera ${waitSec}s antes de registrar otro reporte.`, {
        reply_markup: menuInicio(),
      });
      return;
    }
    await saveDraft(chatId, 'esperando_tipo', { canton: 'Guayaquil', contacto, telegram_usuario }, true);
    await sendMsg(chatId, '🔎 <b>Paso 1:</b> ¿Qué tipo de afectación estás viendo?', {
      reply_markup: tecladoTipoAgua(),
    });
    return;
  }

  if (Object.hasOwn(NIVELES_AGUA, action)) {
    if (draft.paso !== 'esperando_tipo') {
      await reenviarPaso(chatId, draft, '⚠️ Ese botón no corresponde al paso actual.');
      return;
    }
    const updated = await saveDraft(chatId, 'validando_tipo', {
      pendiente_campo: {
        tipo: 'tipo_agua',
        nivel_agua_estimado: NIVELES_AGUA[action],
      },
    });
    await sendMsg(chatId, mensajeValidacionCampo(updated.datos), {
      reply_markup: tecladoValidarCampo(),
    });
    return;
  }

  if (Object.hasOwn(PERSONAS, action)) {
    if (draft.paso !== 'esperando_personas') {
      await reenviarPaso(chatId, draft, '⚠️ Ese botón no corresponde al paso actual.');
      return;
    }
    const updated = await saveDraft(chatId, 'validando_personas', {
      pendiente_campo: {
        tipo: 'personas',
        personas_estimadas: PERSONAS[action],
      },
    });
    await sendMsg(chatId, mensajeValidacionCampo(updated.datos), {
      reply_markup: tecladoValidarCampo(),
    });
    return;
  }

  if (action === 'atrap_si' || action === 'atrap_no') {
    if (draft.paso !== 'esperando_atrapados') {
      await reenviarPaso(chatId, draft, '⚠️ Ese botón no corresponde al paso actual.');
      return;
    }
    const updated = await saveDraft(chatId, 'validando_atrapados', {
      pendiente_campo: {
        tipo: 'atrapados',
        personas_atrapadas: action === 'atrap_si',
      },
    });
    await sendMsg(chatId, mensajeValidacionCampo(updated.datos), {
      reply_markup: tecladoValidarCampo(),
    });
    return;
  }

  if (action === 'campo_si') {
    await aplicarCampoSi(chatId, draft);
    return;
  }

  if (action === 'campo_no') {
    await aplicarCampoNo(chatId, draft);
    return;
  }

  if (action === 'skip_photo') {
    if (draft.paso !== 'esperando_foto') {
      await reenviarPaso(chatId, draft, '⚠️ Ya pasaste o aún no llegas al paso de foto.');
      return;
    }
    await saveDraft(chatId, 'confirmando_sin_foto', { photo_file_id: null });
    await sendMsg(
      chatId,
      '⚠️ <b>Aviso:</b> En caso de no adjuntar una foto o una evidencia válida de la situación, su alerta va a perder prioridad o va a tardar más en ser validada.\n\n¿Deseas agregar una foto o continuar sin foto?',
      { reply_markup: tecladoAvisoSinFoto() }
    );
    return;
  }

  if (action === 'volver_foto') {
    if (draft.paso !== 'confirmando_sin_foto') {
      await reenviarPaso(chatId, draft, '⚠️ Ese botón no corresponde al paso actual.');
      return;
    }
    await saveDraft(chatId, 'esperando_foto', {});
    await sendMsg(chatId, '📷 Agrega una foto como evidencia o pulsa <b>Omitir foto</b>:', {
      reply_markup: tecladoFoto(),
    });
    return;
  }

  if (action === 'confirmar_sin_foto') {
    if (draft.paso !== 'confirmando_sin_foto') {
      await reenviarPaso(chatId, draft, '⚠️ Ese botón no corresponde al paso actual.');
      return;
    }
    const updated = await saveDraft(chatId, 'confirmando', { photo_file_id: null });
    await sendMsg(chatId, resumenBorrador(updated.datos), { reply_markup: tecladoConfirmar() });
    return;
  }

  if (action === 'edit_loc') {
    if (draft.paso !== 'confirmando') {
      await reenviarPaso(chatId, draft, '⚠️ Completa el reporte primero para editar la ubicación.');
      return;
    }
    await saveDraft(chatId, 'editando_ubicacion', {});
    await sendMsg(chatId, '📍 Envía la nueva <b>ubicación GPS</b>:', { reply_markup: tecladoUbicacion() });
    return;
  }

  if (action === 'edit_relato') {
    if (draft.paso !== 'confirmando') {
      await reenviarPaso(chatId, draft, '⚠️ Completa el reporte primero para editar el relato.');
      return;
    }
    await saveDraft(chatId, 'editando_relato', {});
    await sendMsg(chatId, '📝 Escribe el nuevo relato en texto:', {
      reply_markup: { remove_keyboard: true },
    });
    return;
  }

  if (action === 'cancel_draft') {
    const { error } = await supabase.from('telegram_borradores').delete().eq('telegram_chat_id', chatId);
    if (error) throw new Error(`cancel: ${error.message}`);
    await sendMsg(chatId, '🗑 Borrador cancelado.', { reply_markup: menuInicio() });
    return;
  }

  if (action === 'confirm_alert') {
    if (draft.paso !== 'confirmando') {
      await reenviarPaso(chatId, draft, '⚠️ Aún no llegas al resumen final.');
      return;
    }
    await confirmarAlerta(cq, chatId, contacto, telegram_usuario);
    return;
  }

  await reenviarPaso(chatId, draft, '⚠️ Acción no reconocida para este paso.');
}

// ---------- Mensajes y validación estricta por paso ----------
async function manejarMensaje(msg, draft) {
  const chatId = msg.chat.id;
  const texto = String(msg.text || msg.caption || '').trim().slice(0, 2000);
  const contacto = limpiar([msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(' '), 80);
  const telegram_usuario = msg.from?.username ? `@${msg.from.username}` : null;

  if (/^\/start\b|^\/ayuda\b/i.test(texto)) {
    await sendMsg(chatId, '🛡 <b>Sistema PAS · Pre-alertas Ciudadanas</b>\nSelecciona una opción:', {
      reply_markup: menuInicio(),
    });
    return;
  }

  const tieneFoto = Array.isArray(msg.photo) && msg.photo.length > 0;
  const tieneUbicacion =
    msg.location &&
    Number.isFinite(msg.location.latitude) &&
    Number.isFinite(msg.location.longitude) &&
    Math.abs(msg.location.latitude) <= 90 &&
    Math.abs(msg.location.longitude) <= 180;
  const tieneOtroArchivo = Boolean(
    msg.voice || msg.audio || msg.document || msg.video || msg.video_note || msg.sticker || msg.animation
  );

  switch (draft.paso) {
    case 'esperando_ubicacion':
    case 'editando_ubicacion': {
      if (!tieneUbicacion) {
        await reenviarPaso(
          chatId,
          draft,
          '⚠️ En este paso solo se acepta <b>ubicación GPS</b> (no texto ni archivos).'
        );
        return;
      }
      const updated = await saveDraft(chatId, 'validando_ubicacion', {
        contacto: draft.datos?.contacto || contacto,
        telegram_usuario: draft.datos?.telegram_usuario || telegram_usuario,
        pendiente_campo: {
          tipo: 'ubicacion',
          editando: draft.paso === 'editando_ubicacion',
          lat: msg.location.latitude,
          lon: msg.location.longitude,
        },
      });
      await sendMsg(chatId, mensajeValidacionCampo(updated.datos), {
        reply_markup: tecladoValidarCampo(),
      });
      return;
    }

    case 'esperando_sector': {
      if (!texto || tieneUbicacion || tieneFoto || tieneOtroArchivo) {
        await reenviarPaso(
          chatId,
          draft,
          '⚠️ En este paso escribe el <b>sector</b> en texto (no envíes ubicación, fotos ni archivos).'
        );
        return;
      }
      const parsed = parseTextoOpcional(texto);
      const sectorFinal = parsed.sector || limpiar(texto, 100);
      if (!sectorFinal) {
        await reenviarPaso(chatId, draft, '⚠️ Escribe un nombre de sector válido.');
        return;
      }
      const updated = await saveDraft(chatId, 'validando_sector', {
        pendiente_campo: {
          tipo: 'sector',
          sector: sectorFinal,
          referencia: parsed.referencia || draft.datos?.referencia || null,
          telefono: parsed.telefono || draft.datos?.telefono || null,
        },
      });
      await sendMsg(chatId, mensajeValidacionCampo(updated.datos), {
        reply_markup: tecladoValidarCampo(),
      });
      return;
    }

    case 'esperando_relato':
    case 'editando_relato': {
      if (!texto || tieneUbicacion || tieneFoto || tieneOtroArchivo) {
        await reenviarPaso(
          chatId,
          draft,
          '⚠️ En este paso solo se recibe <b>texto</b> (no fotos, ubicaciones ni archivos).'
        );
        return;
      }
      const parsed = parseTextoOpcional(texto);
      if (!parsed.relato) {
        await reenviarPaso(chatId, draft, '⚠️ Escribe un relato corto de lo que está ocurriendo.');
        return;
      }
      const updated = await saveDraft(chatId, 'validando_relato', {
        pendiente_campo: {
          tipo: 'relato',
          editando: draft.paso === 'editando_relato',
          relato: parsed.relato,
          sector: parsed.sector || draft.datos?.sector || null,
          referencia: parsed.referencia || draft.datos?.referencia || null,
          telefono: parsed.telefono || draft.datos?.telefono || null,
        },
      });
      await sendMsg(chatId, mensajeValidacionCampo(updated.datos), {
        reply_markup: tecladoValidarCampo(),
      });
      return;
    }

    case 'esperando_foto': {
      if (tieneFoto) {
        const best = msg.photo[msg.photo.length - 1];
        const updated = await saveDraft(chatId, 'validando_foto', {
          pendiente_campo: {
            tipo: 'foto',
            photo_file_id: best.file_id,
          },
        });
        await sendMsg(chatId, mensajeValidacionCampo(updated.datos), {
          reply_markup: tecladoValidarCampo('❌ No, cambiar foto'),
        });
        return;
      }
      const tipoRecibido = tieneUbicacion
        ? 'una ubicación'
        : tieneOtroArchivo
          ? 'un archivo no compatible'
          : 'un texto';
      await reenviarPaso(
        chatId,
        draft,
        `⚠️ Recibí ${tipoRecibido}, pero en este paso debes agregar una foto como evidencia o pulsar <b>Omitir foto</b>.`
      );
      return;
    }

    default: {
      const tipoRecibido = tieneFoto
        ? 'una foto'
        : tieneUbicacion
          ? 'una ubicación'
          : tieneOtroArchivo
            ? 'un archivo'
            : 'un mensaje';
      await reenviarPaso(
        chatId,
        draft,
        `⚠️ Recibí ${tipoRecibido}, pero este paso requiere usar las opciones indicadas.`
      );
    }
  }
}

// ---------- Handler ----------
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Método no permitido' });
  }
  if (!TELEGRAM_WEBHOOK_SECRET) {
    console.error('Falta TELEGRAM_WEBHOOK_SECRET');
    return res.status(500).json({ ok: false, error: 'Servidor mal configurado' });
  }
  if (!secretoValido(req.headers['x-telegram-bot-api-secret-token'])) {
    return res.status(401).json({ ok: false, error: 'Token secreto inválido' });
  }
  if (!supabase) {
    return res.status(500).json({ ok: false, error: 'Faltan variables de Supabase' });
  }

  let chatIdError = null;
  try {
    const update = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const cq = update?.callback_query;
    const msg = update?.message;
    const chat = cq ? cq.message?.chat : msg?.chat;

    if (!chat?.id || chat.type !== 'private') {
      return res.status(200).json({ ok: true, ignorado: true });
    }
    chatIdError = chat.id;

    const draft = await getDraft(chat.id);
    if (cq) {
      await Promise.all([ackCallback(cq.id), manejarCallback(cq, draft)]);
    } else {
      await manejarMensaje(msg, draft);
    }
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('Webhook error:', err?.code || err?.message || 'unknown');
    if (chatIdError) {
      await sendMsg(chatIdError, '⚠️ Ocurrió un error. Intenta de nuevo o escribe /start.');
    }
    return res.status(200).json({ ok: true, error: 'interno' });
  }
}