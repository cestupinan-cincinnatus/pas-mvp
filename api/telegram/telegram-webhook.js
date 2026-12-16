// Webhook del bot de Telegram de PAS (pre-alertas ciudadanas y pre-amenazas en vía/entorno).
// Variables de entorno (Vercel): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, TELEGRAM_BOT_TOKEN,
// TELEGRAM_WEBHOOK_SECRET (obligatoria), TELEGRAM_STAFF_CHAT_ID, TELEGRAM_PUBLIC_CHANNEL_ID,
// PAS_INFO_URL, PAS_EMERGENCY_URL.
// La app web usa HashRouter: las URLs deben llevar "#/", p. ej. https://TU-DOMINIO/#/comunidad.
import { createClient } from '@supabase/supabase-js';
import { timingSafeEqual } from 'node:crypto';

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const TELEGRAM_WEBHOOK_SECRET = process.env.TELEGRAM_WEBHOOK_SECRET;
const TELEGRAM_STAFF_CHAT_ID = process.env.TELEGRAM_STAFF_CHAT_ID;
const TELEGRAM_PUBLIC_CHANNEL_ID = process.env.TELEGRAM_PUBLIC_CHANNEL_ID || '';
const INFO_URL = process.env.PAS_INFO_URL || '';
const EMERGENCY_URL = process.env.PAS_EMERGENCY_URL || INFO_URL;
const COOLDOWN_SECONDS = 45;
const MAX_PERSONAS_RAZONABLE = 200;
const MAX_VIDEO_BYTES = 20 * 1024 * 1024;
const MAX_VIDEO_SEG = 120;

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

const codigoPre = (a) => a.codigo || `PRE-${String(a.id).padStart(4, '0')}`;
const codigoAmenaza = (a) => a.codigo || `AMN-${String(a.id).padStart(4, '0')}`;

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

const INMUEBLES = {
  inm_casa: 'Casa',
  inm_departamento: 'Departamento',
  inm_edificio: 'Edificio',
  inm_otro: 'Otro / vía pública',
};

const VIVIENDAS = { viv_sin_dano: 'sin_dano', viv_dano_parcial: 'dano_parcial', viv_colapso: 'colapso' };
const VIVIENDA_TXT = { sin_dano: 'Sin daño visible', dano_parcial: 'Daño parcial', colapso: 'Colapso / destrucción' };
const GRUPOS = { vg_mayores: 'mayores', vg_ninos: 'ninos', vg_discapacidad: 'discapacidad', vg_embarazadas: 'embarazadas' };
const GRUPO_TXT = { mayores: 'Adultos mayores', ninos: 'Niños', discapacidad: 'Discapacidad', embarazadas: 'Embarazadas' };
const gruposValidos = (arr) => (Array.isArray(arr) ? [...new Set(arr)].filter((g) => Object.hasOwn(GRUPO_TXT, g)) : []);
const gruposTxt = (arr) => gruposValidos(arr).map((g) => GRUPO_TXT[g]).join(', ');

const RIESGO_AMENAZA_TXT = {
  riesgo_brigadas: 'Sí, riesgo para brigadas y ciudadanos',
  riesgo_vial: 'Riesgo vial o peatonal en la zona',
};

// Validadores estrictos
function validarNombresCompletos(texto) {
  const limpio = limpiar(texto, 120);
  if (!limpio) return null;
  if (!/^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ'\-\s]+$/.test(limpio)) return null;
  const partes = limpio.split(/\s+/).filter((p) => p.length >= 2);
  if (partes.length < 4) return null;
  return partes.join(' ');
}

function validarCedula(texto) {
  const limpio = String(texto ?? '').trim();
  if (!/^\d{10}$/.test(limpio)) return null;
  const prov = Number(limpio.slice(0, 2));
  if (!((prov >= 1 && prov <= 24) || prov === 30)) return null;
  if (Number(limpio[2]) >= 6) return null;
  let suma = 0;
  for (let i = 0; i < 9; i += 1) {
    let v = Number(limpio[i]) * (i % 2 === 0 ? 2 : 1);
    if (v > 9) v -= 9;
    suma += v;
  }
  const verificador = (10 - (suma % 10)) % 10;
  return verificador === Number(limpio[9]) ? limpio : null;
}

function validarTelefono(texto) {
  const limpio = String(texto ?? '').trim();
  if (!/^\+?\d{7,15}$/.test(limpio)) return null;
  const digitos = limpio.replace(/\D/g, '');
  if (digitos.length < 7 || digitos.length > 15) return null;
  return limpio;
}

function validarCantidadPersonas(texto) {
  const limpio = String(texto ?? '').trim();
  if (!/^\d+$/.test(limpio)) return { ok: false, motivo: 'solo_numeros' };
  const n = Number.parseInt(limpio, 10);
  if (!Number.isSafeInteger(n) || n < 1) {
    return { ok: false, motivo: 'minimo' };
  }
  if (n > MAX_PERSONAS_RAZONABLE) {
    return { ok: false, motivo: 'excesivo' };
  }
  return { ok: true, valor: n };
}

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

const NOTA_INICIAL_REPORTE = [
  '📌 <b>Nota importante antes de reportar:</b>',
  '• La información que ingreses es para registrar <b>pre-alertas</b> y será verificada posteriormente.',
  '• Proporcionar <b>información falsa</b> puede acarrear las <b>sanciones respectivas</b>.',
  '• Realiza este reporte desde un <b>lugar seguro</b>.',
  '• Ingresa un <b>número de teléfono válido</b>, ya que por ese canal te llamarán para verificar los datos.',
  '',
  '🔎 <b>Paso 1:</b> ¿Qué tipo de afectación estás viendo?',
].join('\n');

const NOTA_INICIAL_AMENAZA = [
  '⚠️ <b>Reporte de Pre-amenaza (Peligro externo / en vía)</b>',
  '• Sirve para alertar peligros en calle o entorno que amenazan a vecinos y brigadas en campo.',
  '• Proporcionar <b>información falsa</b> puede acarrear <b>sanciones</b>.',
  '• Hazlo desde un <b>lugar seguro</b> (aléjate de cables, postes o transformadores).',
  '• Los datos de contacto se usan para verificación interna; el aviso comunitario solo publica la ubicación y el riesgo.',
  '',
  '🔎 <b>Paso 1:</b> Escribe con tus palabras <b>qué peligro o afectación externa estás viendo</b> (mín. 3 caracteres).',
  '<i>Ejemplos: poste de luz caído, cable eléctrico suelto, explosión o chispas en transformador, hueco o socavón profundo en la vía, árbol caído bloqueando el paso.</i>',
].join('\n');

// ---------- Teclados ----------
const menuInicio = () => {
  const filas = [
    [{ text: '🚨 Reportar inundación / afectación', callback_data: 'start_report' }],
    [{ text: '⚠️ Reportar pre-amenaza (poste, cable, hueco)', callback_data: 'start_amenaza' }],
  ];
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

const tecladoInmueble = () => ({
  inline_keyboard: [
    [
      { text: '🏠 Casa', callback_data: 'inm_casa' },
      { text: '🏢 Departamento', callback_data: 'inm_departamento' },
    ],
    [
      { text: '🏬 Edificio', callback_data: 'inm_edificio' },
      { text: '🛣 Otro / vía pública', callback_data: 'inm_otro' },
    ],
  ],
});

const tecladoVivienda = () => ({
  inline_keyboard: [
    [{ text: '✅ Sin daño visible', callback_data: 'viv_sin_dano' }],
    [{ text: '🧱 Daño parcial', callback_data: 'viv_dano_parcial' }],
    [{ text: '🏚 Colapso / destrucción', callback_data: 'viv_colapso' }],
  ],
});

const tecladoGrupos = (sel = []) => ({
  inline_keyboard: [
    ...Object.entries(GRUPOS).map(([cb, g]) => [
      { text: `${sel.includes(g) ? '✅' : '▫️'} ${GRUPO_TXT[g]}`, callback_data: cb },
    ]),
    [{ text: '➡️ Listo', callback_data: 'vg_listo' }],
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

const tecladoMascotas = () => ({
  inline_keyboard: [
    [
      { text: '🐾 Sí hay mascotas', callback_data: 'masc_si' },
      { text: 'No hay mascotas', callback_data: 'masc_no' },
    ],
  ],
});

const tecladoVulnerables = () => ({
  inline_keyboard: [
    [
      { text: '🩺 Sí (grupo vulnerable)', callback_data: 'vuln_si' },
      { text: 'No', callback_data: 'vuln_no' },
    ],
  ],
});

const tecladoRiesgoAmenaza = () => ({
  inline_keyboard: [
    [{ text: '🦺 Sí, riesgo para brigadas y ciudadanos', callback_data: 'amn_riesgo_brigadas' }],
    [{ text: '🚧 Riesgo vial o peatonal en la zona', callback_data: 'amn_riesgo_vial' }],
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

const tecladoConfirmar = (esAmenaza = false) => ({
  inline_keyboard: [
    [{ text: esAmenaza ? '✅ Confirmar y publicar pre-amenaza' : '✅ Confirmar y registrar alerta', callback_data: 'confirm_alert' }],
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
  const [preRes, amnRes] = await Promise.all([
    supabase
      .from('pre_alertas')
      .select('creado')
      .eq('telegram_chat_id', chatId)
      .order('creado', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('pre_amenazas')
      .select('creado')
      .eq('telegram_chat_id', chatId)
      .order('creado', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const times = [preRes?.data?.creado, amnRes?.data?.creado]
    .filter(Boolean)
    .map((t) => new Date(t).getTime())
    .filter((ms) => Number.isFinite(ms));

  if (times.length === 0) return 0;
  const ultimoMs = Math.max(...times);
  const elapsedSec = (Date.now() - ultimoMs) / 1000;
  return elapsedSec < COOLDOWN_SECONDS ? Math.ceil(COOLDOWN_SECONDS - elapsedSec) : 0;
}

// ---------- Mensajes de validación por ítem ----------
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

    case 'afectacion_amenaza':
      return [
        '🔎 <b>Confirmación de afectación / peligro externo</b>',
        `Afectación: <b>${esc(pend.afectacion)}</b>`,
        '',
        '¿Es correcta esta información?',
      ].join('\n');

    case 'riesgo_amenaza':
      return [
        '🔎 <b>Confirmación de nivel de riesgo</b>',
        `Evaluación: <b>${esc(RIESGO_AMENAZA_TXT[pend.riesgo_clave] || 'Riesgo externo')}</b>`,
        '',
        '¿Es correcta esta información?',
      ].join('\n');

    case 'nombres':
      return [
        '🔎 <b>Confirmación de nombres y apellidos</b>',
        `Nombres completos: <b>${esc(pend.nombres)}</b>`,
        '',
        '¿Es correcta esta información?',
      ].join('\n');

    case 'cedula':
      return [
        '🔎 <b>Confirmación de cédula</b>',
        `Cédula: <b>${esc(pend.cedula)}</b>`,
        '',
        '¿Es correcta esta información?',
      ].join('\n');

    case 'telefono':
      return [
        '🔎 <b>Confirmación de teléfono de contacto</b>',
        `Teléfono: <b>${esc(pend.telefono)}</b>`,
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
        '',
        '¿Es correcta esta información?',
      ]
        .filter(Boolean)
        .join('\n');

    case 'inmueble':
      return [
        '🔎 <b>Confirmación de tipo de lugar / inmueble</b>',
        `Lugar: <b>${esc(INMUEBLES[pend.tipo_inmueble] || 'No indicado')}</b>`,
        '',
        '¿Es correcta esta información?',
      ].join('\n');

    case 'vivienda':
      return [
        '🔎 <b>Confirmación del estado de la vivienda</b>',
        `Estado: <b>${esc(VIVIENDA_TXT[pend.estado_vivienda_estimado] || 'No indicado')}</b>`,
        '',
        '¿Es correcta esta información?',
      ].join('\n');

    case 'personas':
      return [
        '🔎 <b>Confirmación de personas afectadas</b>',
        `Cantidad ingresada: <b>${pend.personas_estimadas}</b>`,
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

    case 'mascotas':
      return [
        '🔎 <b>Confirmación de mascotas</b>',
        `Mascotas: <b>${pend.tiene_mascotas ? 'Sí hay mascotas 🐾' : 'No hay mascotas'}</b>`,
        '',
        '¿Es correcta esta información?',
      ].join('\n');

    case 'vulnerables':
      return [
        '🔎 <b>Confirmación de grupo vulnerable</b>',
        `Grupo vulnerable: <b>${
          pend.tiene_vulnerables ? esc(gruposTxt(pend.vulnerables_estimados) || 'Sí') : 'No'
        }</b>`,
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
        '🔎 <b>Confirmación de video o fotografía</b>',
        pend.video_file_id ? 'Se recibió el video de evidencia.' : 'Se recibió la foto de evidencia.',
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

  if (d.flujo === 'amenaza') {
    const riesgoLabel = d.riesgo_brigadas ? RIESGO_AMENAZA_TXT.riesgo_brigadas : RIESGO_AMENAZA_TXT.riesgo_vial;
    return [
      '📋 <b>Revisa tu pre-amenaza antes de enviar</b>',
      '',
      `• <b>Afectación / peligro:</b> ${esc(d.afectacion || 'No indicado')}`,
      `• <b>Nombres y apellidos:</b> ${esc(d.nombres || 'No indicado')}`,
      `• <b>Cédula:</b> ${esc(d.cedula || 'No indicado')}`,
      `• <b>Teléfono:</b> ${esc(d.telefono || 'No indicado')}`,
      `• <b>GPS:</b> ${gps}`,
      `• <b>Sector:</b> ${esc(d.sector || 'No indicado')}${d.referencia ? ` (${esc(d.referencia)})` : ''}`,
      `• <b>Riesgo:</b> ${esc(riesgoLabel)}`,
      `• <b>Relato:</b> ${d.relato ? esc(d.relato) : 'No indicado'}`,
      `• <b>Evidencia:</b> ${d.video_file_id ? 'Video adjunto 🎥' : d.photo_file_id ? 'Foto adjunta 📷' : 'Sin evidencia (menor prioridad / mayor validación)'}`,
    ].join('\n');
  }

  return [
    '📋 <b>Revisa tu pre-alerta antes de enviar</b>',
    '',
    `• <b>Nombres y apellidos:</b> ${esc(d.nombres || 'No indicado')}`,
    `• <b>Cédula:</b> ${esc(d.cedula || 'No indicado')}`,
    `• <b>Teléfono:</b> ${esc(d.telefono || 'No indicado')}`,
    `• <b>Tipo / Nivel:</b> ${esc(NIVEL_TXT[d.nivel_agua_estimado] || 'No indicado')}`,
    `• <b>GPS:</b> ${gps}`,
    `• <b>Sector:</b> ${esc(d.sector || 'No indicado')}${d.referencia ? ` (${esc(d.referencia)})` : ''}`,
    `• <b>Lugar:</b> ${esc(INMUEBLES[d.tipo_inmueble] || d.tipo_inmueble || 'No indicado')}`,
    `• <b>Estado de la vivienda:</b> ${esc(VIVIENDA_TXT[d.estado_vivienda_estimado] || 'No indicado')}`,
    `• <b>Personas afectadas:</b> ${d.personas_estimadas ?? 'No indicado'}`,
    `• <b>Atrapados:</b> ${d.personas_atrapadas ? 'Sí 🔴' : 'No'}`,
    `• <b>Mascotas:</b> ${d.tiene_mascotas ? 'Sí' : 'No'}`,
    `• <b>Grupo vulnerable:</b> ${d.tiene_vulnerables ? esc(gruposTxt(d.vulnerables_estimados) || 'Sí') : 'No'}`,
    `• <b>Relato:</b> ${d.relato ? esc(d.relato) : 'No indicado'}`,
    `• <b>Evidencia:</b> ${d.video_file_id ? 'Video adjunto 🎥' : d.photo_file_id ? 'Foto adjunta 📷' : 'Sin evidencia (menor prioridad / mayor validación)'}`,
  ].join('\n');
}

async function reenviarPaso(chatId, draft, avisoPrevio = null) {
  const prefijo = avisoPrevio ? `${avisoPrevio}\n\n` : '';
  const d = draft.datos || {};

  switch (draft.paso) {
    case 'esperando_tipo':
      return sendMsg(chatId, `${prefijo}🔎 Elige el tipo de afectación con los botones:`, {
        reply_markup: tecladoTipoAgua(),
      });
    case 'validando_tipo':
      return sendMsg(chatId, `${prefijo}${mensajeValidacionCampo(d)}`, {
        reply_markup: tecladoValidarCampo(),
      });
    case 'esperando_afectacion_amenaza':
      return sendMsg(
        chatId,
        `${prefijo}⚠️ Escribe con tus palabras <b>qué peligro o afectación externa estás viendo</b> (mín. 3 caracteres).\n<i>Ejemplos: poste de luz caído, cable eléctrico suelto, explosión o chispas en transformador, hueco o socavón en la vía, árbol caído.</i>`,
        { reply_markup: { remove_keyboard: true } }
      );
    case 'validando_afectacion_amenaza':
      return sendMsg(chatId, `${prefijo}${mensajeValidacionCampo(d)}`, {
        reply_markup: tecladoValidarCampo(),
      });
    case 'esperando_riesgo_amenaza':
      return sendMsg(
        chatId,
        `${prefijo}🦺 Indica con los botones si representa <b>riesgo para brigadas y ciudadanos</b> o <b>riesgo vial/peatonal</b>:`,
        { reply_markup: tecladoRiesgoAmenaza() }
      );
    case 'validando_riesgo_amenaza':
      return sendMsg(chatId, `${prefijo}${mensajeValidacionCampo(d)}`, {
        reply_markup: tecladoValidarCampo(),
      });
    case 'esperando_nombres':
      return sendMsg(
        chatId,
        `${prefijo}🪪 Ingresa tus <b>2 nombres y 2 apellidos</b> completos (ej. Carlos Andrés Mendoza Vera):`,
        { reply_markup: { remove_keyboard: true } }
      );
    case 'validando_nombres':
      return sendMsg(chatId, `${prefijo}${mensajeValidacionCampo(d)}`, {
        reply_markup: tecladoValidarCampo(),
      });
    case 'esperando_cedula':
      return sendMsg(chatId, `${prefijo}🔢 Ingresa tu <b>número de cédula</b> (10 dígitos, solo números):`, {
        reply_markup: { remove_keyboard: true },
      });
    case 'validando_cedula':
      return sendMsg(chatId, `${prefijo}${mensajeValidacionCampo(d)}`, {
        reply_markup: tecladoValidarCampo(),
      });
    case 'esperando_telefono':
      return sendMsg(
        chatId,
        `${prefijo}📞 Ingresa un <b>número de teléfono de contacto válido</b> (por aquí te llamarán para verificar los datos):`,
        { reply_markup: { remove_keyboard: true } }
      );
    case 'validando_telefono':
      return sendMsg(chatId, `${prefijo}${mensajeValidacionCampo(d)}`, {
        reply_markup: tecladoValidarCampo(),
      });
    case 'esperando_ubicacion':
    case 'editando_ubicacion':
      return sendMsg(
        chatId,
        `${prefijo}📍 Envía tu <b>ubicación GPS</b> desde un lugar seguro usando el botón o el clip (📎 → Ubicación).`,
        { reply_markup: tecladoUbicacion() }
      );
    case 'validando_ubicacion':
      return sendMsg(chatId, `${prefijo}${mensajeValidacionCampo(d)}`, {
        reply_markup: tecladoValidarCampo(),
      });
    case 'esperando_sector':
      return sendMsg(
        chatId,
        `${prefijo}🏘 Escribe el <b>sector</b> y referencia (ej. Pascuales, Mucho Lote 2):`,
        { reply_markup: { remove_keyboard: true } }
      );
    case 'validando_sector':
      return sendMsg(chatId, `${prefijo}${mensajeValidacionCampo(d)}`, {
        reply_markup: tecladoValidarCampo(),
      });
    case 'esperando_inmueble':
      return sendMsg(chatId, `${prefijo}🏠 Selecciona el <b>tipo de lugar</b> donde ocurre la afectación:`, {
        reply_markup: tecladoInmueble(),
      });
    case 'validando_inmueble':
      return sendMsg(chatId, `${prefijo}${mensajeValidacionCampo(d)}`, {
        reply_markup: tecladoValidarCampo(),
      });
    case 'esperando_vivienda':
      return sendMsg(chatId, `${prefijo}🏚 Indica el <b>estado de la vivienda</b>:`, { reply_markup: tecladoVivienda() });
    case 'validando_vivienda':
      return sendMsg(chatId, `${prefijo}${mensajeValidacionCampo(d)}`, { reply_markup: tecladoValidarCampo() });
    case 'esperando_grupos':
      return sendMsg(chatId, `${prefijo}🩺 Marca los grupos vulnerables presentes y pulsa <b>Listo</b>:`, {
        reply_markup: tecladoGrupos(gruposValidos(d.grupos_tmp)),
      });
    case 'esperando_personas':
      return sendMsg(
        chatId,
        `${prefijo}👥 Escribe manualmente el <b>número de personas afectadas</b> en ese lugar (solo números, ej. 4):`,
        { reply_markup: { remove_keyboard: true } }
      );
    case 'validando_personas':
      return sendMsg(chatId, `${prefijo}${mensajeValidacionCampo(d)}`, {
        reply_markup: tecladoValidarCampo(),
      });
    case 'esperando_atrapados':
      return sendMsg(chatId, `${prefijo}⚠️ Indica con los botones si hay <b>personas atrapadas</b> o en riesgo inmediato:`, {
        reply_markup: tecladoAtrapados(),
      });
    case 'validando_atrapados':
      return sendMsg(chatId, `${prefijo}${mensajeValidacionCampo(d)}`, {
        reply_markup: tecladoValidarCampo(),
      });
    case 'esperando_mascotas':
      return sendMsg(chatId, `${prefijo}🐾 Indica si <b>hay mascotas</b> en el lugar (solo sí o no):`, {
        reply_markup: tecladoMascotas(),
      });
    case 'validando_mascotas':
      return sendMsg(chatId, `${prefijo}${mensajeValidacionCampo(d)}`, {
        reply_markup: tecladoValidarCampo(),
      });
    case 'esperando_vulnerables':
      return sendMsg(
        chatId,
        `${prefijo}🩺 Indica si hay personas de <b>grupo vulnerable</b> (3ra edad, embarazadas, niños o discapacidad):`,
        { reply_markup: tecladoVulnerables() }
      );
    case 'validando_vulnerables':
      return sendMsg(chatId, `${prefijo}${mensajeValidacionCampo(d)}`, {
        reply_markup: tecladoValidarCampo(),
      });
    case 'esperando_relato':
    case 'editando_relato':
      return sendMsg(chatId, `${prefijo}📝 Escribe un <b>relato breve</b> en texto de lo que está ocurriendo:`, {
        reply_markup: { remove_keyboard: true },
      });
    case 'validando_relato':
      return sendMsg(chatId, `${prefijo}${mensajeValidacionCampo(d)}`, {
        reply_markup: tecladoValidarCampo(),
      });
    case 'esperando_foto':
      return sendMsg(chatId, `${prefijo}📷 Agrega una <b>foto o video como evidencia</b> o pulsa <b>Omitir foto</b>.`, {
        reply_markup: tecladoFoto(),
      });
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
        reply_markup: tecladoConfirmar(d.flujo === 'amenaza'),
      });
    default:
      return sendMsg(chatId, `${prefijo}🛡 <b>Sistema PAS · Pre-alertas y Pre-amenazas</b>\nElige una opción:`, {
        reply_markup: menuInicio(),
      });
  }
}

// ---------- Canal de alertas ciudadanas / Sala situacional ----------
async function notificarSalaSituacional(alerta, d, chatId) {
  if (!TELEGRAM_STAFF_CHAT_ID) {
    console.error('Falta TELEGRAM_STAFF_CHAT_ID: no se avisó al staff');
    return null;
  }
  const code = esc(codigoPre(alerta));
  const lines = [
    `🚨 <b>Canal de alertas ciudadanas · ${code}</b>`,
    `• <b>Prioridad:</b> <b>${esc(String(alerta.prioridad_sugerida || 'amarillo').toUpperCase())}</b>`,
    `• <b>Nombres:</b> ${esc(d.nombres || 'No indicado')}`,
    `• <b>Cédula:</b> ${esc(d.cedula || 'No indicado')} · <b>Teléfono:</b> ${esc(d.telefono || 'No indicado')}`,
    `• <b>Usuario Telegram:</b> ${esc(d.telegram_usuario || 'Sin @usuario')} · <b>ID:</b> <code>${chatId}</code>`,
    `• <b>Nivel agua:</b> ${esc(NIVEL_TXT[d.nivel_agua_estimado] || 'N/D')} · <b>Lugar:</b> ${esc(INMUEBLES[d.tipo_inmueble] || d.tipo_inmueble || 'N/D')}`,
    `• <b>Sector:</b> ${esc(d.canton || 'Guayaquil')} / ${esc(d.sector || 'Sin sector')}${d.referencia ? ` (${esc(d.referencia)})` : ''}`,
    `• <b>Vivienda:</b> ${esc(VIVIENDA_TXT[d.estado_vivienda_estimado] || 'N/D')}`,
    `• <b>Personas afectadas:</b> ${d.personas_estimadas ?? 'N/D'} · <b>Atrapados:</b> ${d.personas_atrapadas ? 'SÍ' : 'No'}`,
    `• <b>Mascotas:</b> ${d.tiene_mascotas ? 'Sí' : 'No'} · <b>Grupo vulnerable:</b> ${d.tiene_vulnerables ? esc(gruposTxt(d.vulnerables_estimados) || 'Sí') : 'No'}`,
    `• <b>Relato:</b> ${d.relato ? esc(d.relato) : 'Sin relato'}`,
    `• <b>Evidencia:</b> ${d.video_file_id ? 'Video' : d.photo_file_id ? 'Foto' : 'No (menor prioridad / mayor validación)'}`,
    `• <b>Mapa:</b> https://maps.google.com/?q=${d.lat},${d.lon}`,
  ];
  const msgRes = await sendMsg(TELEGRAM_STAFF_CHAT_ID, lines.join('\n'), { protect_content: true });
  const cod = codigoPre(alerta);
  if (d.video_file_id) {
    await tg('sendVideo', { chat_id: TELEGRAM_STAFF_CHAT_ID, video: d.video_file_id, caption: `🎥 ${cod}`, protect_content: true });
  } else if (d.photo_file_id) {
    await tg('sendPhoto', { chat_id: TELEGRAM_STAFF_CHAT_ID, photo: d.photo_file_id, caption: `📷 ${cod}`, protect_content: true });
  }
  return msgRes?.result?.message_id || null;
}

// ---------- Notificación interna de Pre-amenaza (sin publicar al canal público) ----------
async function notificarPreAmenaza(amenaza, d, chatId) {
  const cod = codigoAmenaza(amenaza);
  const codEsc = esc(cod);
  const riesgoLabel = d.riesgo_brigadas ? RIESGO_AMENAZA_TXT.riesgo_brigadas : RIESGO_AMENAZA_TXT.riesgo_vial;
  const mapaUrl = `https://maps.google.com/?q=${d.lat},${d.lon}`;

  let staffMsgId = null;
  if (TELEGRAM_STAFF_CHAT_ID) {
    const staffLines = [
      `⚠️ <b>Pre-amenaza reportada (Pendiente de verificación) · ${codEsc}</b>`,
      `• <b>Prioridad:</b> <b>${esc(String(amenaza.prioridad_sugerida || 'amarillo').toUpperCase())}</b>`,
      `• <b>Afectación / peligro:</b> <b>${esc(d.afectacion || 'No indicado')}</b>`,
      `• <b>Riesgo:</b> ${esc(riesgoLabel)}`,
      `• <b>Reportante:</b> ${esc(d.nombres || 'No indicado')}`,
      `• <b>Cédula:</b> ${esc(d.cedula || 'No indicado')} · <b>Teléfono:</b> ${esc(d.telefono || 'No indicado')}`,
      `• <b>Usuario Telegram:</b> ${esc(d.telegram_usuario || 'Sin @usuario')} · <b>ID:</b> <code>${chatId}</code>`,
      `• <b>Sector:</b> ${esc(d.canton || 'Guayaquil')} / ${esc(d.sector || 'Sin sector')}${d.referencia ? ` (${esc(d.referencia)})` : ''}`,
      `• <b>Relato:</b> ${d.relato ? esc(d.relato) : 'Sin relato'}`,
      `• <b>Evidencia:</b> ${d.video_file_id ? 'Video' : d.photo_file_id ? 'Foto' : 'No (menor prioridad / mayor validación)'}`,
      `• <b>Mapa:</b> ${mapaUrl}`,
    ];
    const staffRes = await sendMsg(TELEGRAM_STAFF_CHAT_ID, staffLines.join('\n'), { protect_content: true });
    staffMsgId = staffRes?.result?.message_id || null;
    if (d.video_file_id) {
      await tg('sendVideo', { chat_id: TELEGRAM_STAFF_CHAT_ID, video: d.video_file_id, caption: `🎥 ${cod}`, protect_content: true });
    } else if (d.photo_file_id) {
      await tg('sendPhoto', { chat_id: TELEGRAM_STAFF_CHAT_ID, photo: d.photo_file_id, caption: `📷 ${cod}`, protect_content: true });
    }
  } else {
    console.error('Falta TELEGRAM_STAFF_CHAT_ID: no se avisó al staff de pre-amenaza');
  }

  return { staffMsgId };
}

  // Canal/grupo ciudadano abierto: SIN datos personales (sin cédula, teléfono, nombres ni @usuario)
  let publicMsgId = null;
  if (TELEGRAM_PUBLIC_CHANNEL_ID) {
    const publicLines = [
      `⚠️ <b>Aviso comunitario de riesgo · ${codEsc}</b>`,
      `• <b>Situación reportada:</b> <b>${esc(d.afectacion || 'Peligro en vía / entorno')}</b>`,
      `• <b>Sector:</b> ${esc(d.canton || 'Guayaquil')} · ${esc(d.sector || 'Sector reportado')}${d.referencia ? ` (${esc(d.referencia)})` : ''}`,
      `• <b>Precaución:</b> ${esc(riesgoLabel)}`,
      d.relato ? `• <b>Detalle:</b> ${esc(d.relato)}` : null,
      `• <b>Ubicación:</b> <a href="${esc(mapaUrl)}">Ver en Google Maps</a>`,
      '',
      '<i>Reporte ciudadano preliminar sujeto a verificación en campo. Mantén distancia de zonas de riesgo y llama al 911 ante emergencia inmediata.</i>',
    ]
      .filter(Boolean)
      .join('\n');

    const pubRes = await sendMsg(TELEGRAM_PUBLIC_CHANNEL_ID, publicLines, {
      disable_web_page_preview: false,
    });
    publicMsgId = pubRes?.result?.message_id || null;
    if (pubRes?.ok) {
      if (d.video_file_id) {
        await tg('sendVideo', {
          chat_id: TELEGRAM_PUBLIC_CHANNEL_ID,
          video: d.video_file_id,
          caption: `🎥 Evidencia · ${cod}`,
        });
      } else if (d.photo_file_id) {
        await tg('sendPhoto', {
          chat_id: TELEGRAM_PUBLIC_CHANNEL_ID,
          photo: d.photo_file_id,
          caption: `📷 Evidencia · ${cod}`,
        });
      }
    }
  }

  return { staffMsgId, publicMsgId };
}

// ---------- Confirmar alerta o pre-amenaza final ----------
async function confirmarAlerta(cq, chatId, telegram_usuario) {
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

  if (d.flujo === 'amenaza') {
    const sinEvidencia = !d.photo_file_id && !d.video_file_id;
    const riesgoBrigadas = d.riesgo_brigadas === true;
    const prioridad = riesgoBrigadas ? 'rojo' : sinEvidencia ? 'verde' : 'amarillo';
    const nivelRiesgo = riesgoBrigadas ? 'critico' : sinEvidencia ? 'bajo' : 'alto';

    const filaAmenaza = {
      origen: 'telegram',
      telegram_chat_id: chatId,
      telegram_message_id: cq.message?.message_id || null,
      telegram_usuario: d.telegram_usuario || telegram_usuario,
      canton: d.canton || 'Guayaquil',
      sector: d.sector || 'Sector reportado por Telegram',
      referencia: d.referencia || null,
      lat: d.lat,
      lon: d.lon,
      afectacion: d.afectacion || 'Peligro externo en vía / entorno',
      nivel_riesgo: nivelRiesgo,
      riesgo_brigadas: riesgoBrigadas,
      nombres: d.nombres || null,
      cedula: d.cedula || null,
      contacto: d.nombres || null,
      telefono: d.telefono || null,
      relato: d.relato || null,
      photo_file_id: d.video_file_id ? null : d.photo_file_id || null,
      video_file_id: d.video_file_id || null,
      prioridad_sugerida: prioridad,
      estado: 'pendiente_revision',
    };

    const { data: insertada, error } = await supabase
      .from('pre_amenazas')
      .insert(filaAmenaza)
      .select('id, codigo, estado, canton, sector, lat, lon, creado, prioridad_sugerida')
      .single();

    if (error) {
      console.error('Insert pre_amenazas error:', error.code || error.message);
      await saveDraft(chatId, 'confirmando', d, true);
      await sendMsg(chatId, '❌ No se pudo guardar la pre-amenaza. Toca de nuevo <b>Confirmar</b>.', {
        reply_markup: tecladoConfirmar(true),
      });
      return;
    }

    const { staffMsgId, publicMsgId } = await notificarPreAmenaza(insertada, { ...d, ...filaAmenaza }, chatId);
    const updates = {};
    if (staffMsgId) updates.staff_message_id = staffMsgId;
    if (publicMsgId) updates.canal_publico_message_id = publicMsgId;
    if (Object.keys(updates).length > 0) {
      await supabase.from('pre_amenazas').update(updates).eq('id', insertada.id);
    }

    await sendMsg(
      chatId,
      [
        `✅ <b>Pre-amenaza registrada (${esc(codigoAmenaza(insertada))})</b>`,
        `⚠️ ${esc(filaAmenaza.afectacion)}`,
        `📍 ${d.lat.toFixed(5)}, ${d.lon.toFixed(5)} · Sector: ${esc(filaAmenaza.sector)}`,
        publicMsgId
          ? 'Se notificó al equipo de monitoreo y se publicó el aviso preventivo en el canal comunitario.'
          : 'Queda registrada y pendiente de verificación por el equipo de monitoreo.',
        '',
        '🚨 <i>Si hay peligro eléctrico o riesgo vital inmediato, llama al 911.</i>',
      ].join('\n'),
      { reply_markup: menuInicio() }
    );
    return;
  }

  // Flujo estándar de pre-alertas (afectación / inundación)
  const atrapados = d.personas_atrapadas === true;
  const sinEvidenciaFoto = !d.photo_file_id && !d.video_file_id;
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
    estado: 'pendiente_revision',
    nombres: d.nombres || null,
    cedula: d.cedula || null,
    contacto: d.nombres || null,
    telefono: d.telefono || null,
    canton: d.canton || 'Guayaquil',
    sector: d.sector || 'Sector reportado por Telegram',
    referencia: d.referencia || null,
    lat: d.lat,
    lon: d.lon,
    tipo_inmueble: d.tipo_inmueble || null,
    personas_estimadas: d.personas_estimadas ?? null,
    nivel_agua_estimado: d.nivel_agua_estimado || 'patio_calle',
    estado_vivienda_estimado: Object.hasOwn(VIVIENDA_TXT, d.estado_vivienda_estimado) ? d.estado_vivienda_estimado : 'sin_dano',
    personas_atrapadas: atrapados,
    tiene_mascotas: d.tiene_mascotas === true,
    tiene_vulnerables: d.tiene_vulnerables === true || gruposValidos(d.vulnerables_estimados).length > 0,
    vulnerables_estimados: gruposValidos(d.vulnerables_estimados),
    relato: d.relato || null,
    photo_file_id: d.video_file_id ? null : d.photo_file_id || null,
    video_file_id: d.video_file_id || null,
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
      reply_markup: tecladoConfirmar(false),
    });
    return;
  }

  const staffMsgId = await notificarSalaSituacional(insertada, { ...d, ...fila }, chatId);
  await Promise.all([
    staffMsgId ? supabase.from('pre_alertas').update({ staff_message_id: staffMsgId }).eq('id', insertada.id) : null,
    sendMsg(
      chatId,
      [
        `✅ <b>Pre-alerta registrada (${esc(codigoPre(insertada))})</b>`,
        `📍 ${d.lat.toFixed(5)}, ${d.lon.toFixed(5)} · Sector: ${esc(fila.sector)}`,
        'Queda pendiente de verificación por el equipo de monitoreo.',
        '',
        '🚨 <i>Si hay peligro inmediato para la vida, llama al 911.</i>',
      ].join('\n'),
      { reply_markup: menuInicio() }
    ),
  ]);
}

// ---------- Confirmar ítem (Sí) ----------
async function aplicarCampoSi(chatId, draft) {
  const pend = draft.datos?.pendiente_campo;
  if (!pend) {
    await reenviarPaso(chatId, draft, '⚠️ No hay ningún ítem pendiente de confirmar.');
    return;
  }

  switch (pend.tipo) {
    case 'tipo_agua': {
      if (draft.paso !== 'validando_tipo') break;
      await saveDraft(chatId, 'esperando_nombres', {
        nivel_agua_estimado: pend.nivel_agua_estimado,
        pendiente_campo: null,
      });
      await sendMsg(chatId, '🪪 Ingresa tus <b>2 nombres y 2 apellidos</b> completos:', {
        reply_markup: { remove_keyboard: true },
      });
      return;
    }

    case 'afectacion_amenaza': {
      if (draft.paso !== 'validando_afectacion_amenaza') break;
      await saveDraft(chatId, 'esperando_nombres', {
        afectacion: pend.afectacion,
        pendiente_campo: null,
      });
      await sendMsg(chatId, '🪪 Ingresa tus <b>2 nombres y 2 apellidos</b> completos:', {
        reply_markup: { remove_keyboard: true },
      });
      return;
    }

    case 'nombres': {
      if (draft.paso !== 'validando_nombres') break;
      await saveDraft(chatId, 'esperando_cedula', {
        nombres: pend.nombres,
        contacto: pend.nombres,
        pendiente_campo: null,
      });
      await sendMsg(chatId, '🔢 Ingresa tu <b>número de cédula</b> (10 dígitos, solo números):', {
        reply_markup: { remove_keyboard: true },
      });
      return;
    }

    case 'cedula': {
      if (draft.paso !== 'validando_cedula') break;
      await saveDraft(chatId, 'esperando_telefono', {
        cedula: pend.cedula,
        pendiente_campo: null,
      });
      await sendMsg(
        chatId,
        '📞 Ingresa un <b>número de teléfono de contacto válido</b> (por aquí te llamarán para verificar los datos):',
        { reply_markup: { remove_keyboard: true } }
      );
      return;
    }

    case 'telefono': {
      if (draft.paso !== 'validando_telefono') break;
      await saveDraft(chatId, 'esperando_ubicacion', {
        telefono: pend.telefono,
        pendiente_campo: null,
      });
      await sendMsg(
        chatId,
        '📍 Envía tu <b>ubicación GPS</b> desde un lugar seguro usando el botón o el clip (📎 → Ubicación).',
        { reply_markup: tecladoUbicacion() }
      );
      return;
    }

    case 'ubicacion': {
      if (draft.paso !== 'validando_ubicacion') break;
      const siguiente = pend.editando ? 'confirmando' : 'esperando_sector';
      const updated = await saveDraft(chatId, siguiente, {
        lat: pend.lat,
        lon: pend.lon,
        pendiente_campo: null,
      });
      if (siguiente === 'confirmando') {
        await sendMsg(chatId, resumenBorrador(updated.datos), {
          reply_markup: tecladoConfirmar(updated.datos.flujo === 'amenaza'),
        });
      } else {
        await sendMsg(chatId, '🏘 Escribe el <b>sector</b> y referencia (ej. Pascuales, Mucho Lote 2):', {
          reply_markup: { remove_keyboard: true },
        });
      }
      return;
    }

    case 'sector': {
      if (draft.paso !== 'validando_sector') break;
      if (draft.datos?.flujo === 'amenaza') {
        await saveDraft(chatId, 'esperando_riesgo_amenaza', {
          sector: pend.sector,
          referencia: pend.referencia || null,
          pendiente_campo: null,
        });
        await sendMsg(
          chatId,
          '🦺 Indica con los botones si representa <b>riesgo para brigadas y ciudadanos</b> o <b>riesgo vial/peatonal</b>:',
          { reply_markup: tecladoRiesgoAmenaza() }
        );
        return;
      }
      await saveDraft(chatId, 'esperando_inmueble', {
        sector: pend.sector,
        referencia: pend.referencia || null,
        pendiente_campo: null,
      });
      await sendMsg(chatId, '🏠 Selecciona el <b>tipo de lugar</b> donde ocurre la afectación:', {
        reply_markup: tecladoInmueble(),
      });
      return;
    }

    case 'riesgo_amenaza': {
      if (draft.paso !== 'validando_riesgo_amenaza') break;
      await saveDraft(chatId, 'esperando_relato', {
        riesgo_brigadas: pend.riesgo_brigadas === true,
        pendiente_campo: null,
      });
      await sendMsg(chatId, '📝 Escribe un <b>relato breve</b> en texto de lo que está ocurriendo:', {
        reply_markup: { remove_keyboard: true },
      });
      return;
    }

    case 'inmueble': {
      if (draft.paso !== 'validando_inmueble') break;
      await saveDraft(chatId, 'esperando_vivienda', {
        tipo_inmueble: pend.tipo_inmueble,
        pendiente_campo: null,
      });
      await sendMsg(chatId, '🏚 Indica el <b>estado de la vivienda</b>:', { reply_markup: tecladoVivienda() });
      return;
    }

    case 'vivienda': {
      if (draft.paso !== 'validando_vivienda') break;
      await saveDraft(chatId, 'esperando_personas', {
        estado_vivienda_estimado: pend.estado_vivienda_estimado,
        pendiente_campo: null,
      });
      await sendMsg(
        chatId,
        '👥 Escribe manualmente el <b>número de personas afectadas</b> en ese lugar (solo números, ej. 4):',
        { reply_markup: { remove_keyboard: true } }
      );
      return;
    }

    case 'personas': {
      if (draft.paso !== 'validando_personas') break;
      await saveDraft(chatId, 'esperando_atrapados', {
        personas_estimadas: pend.personas_estimadas,
        pendiente_campo: null,
      });
      await sendMsg(chatId, '⚠️ Indica con los botones si hay <b>personas atrapadas</b> o en riesgo inmediato:', {
        reply_markup: tecladoAtrapados(),
      });
      return;
    }

    case 'atrapados': {
      if (draft.paso !== 'validando_atrapados') break;
      await saveDraft(chatId, 'esperando_mascotas', {
        personas_atrapadas: pend.personas_atrapadas,
        pendiente_campo: null,
      });
      await sendMsg(chatId, '🐾 Indica si <b>hay mascotas</b> en el lugar (solo sí o no):', {
        reply_markup: tecladoMascotas(),
      });
      return;
    }

    case 'mascotas': {
      if (draft.paso !== 'validando_mascotas') break;
      await saveDraft(chatId, 'esperando_vulnerables', {
        tiene_mascotas: pend.tiene_mascotas,
        pendiente_campo: null,
      });
      await sendMsg(
        chatId,
        '🩺 Indica si hay personas de <b>grupo vulnerable</b> (3ra edad, embarazadas, niños o discapacidad):',
        { reply_markup: tecladoVulnerables() }
      );
      return;
    }

    case 'vulnerables': {
      if (draft.paso !== 'validando_vulnerables') break;
      await saveDraft(chatId, 'esperando_relato', {
        tiene_vulnerables: pend.tiene_vulnerables === true,
        vulnerables_estimados: gruposValidos(pend.vulnerables_estimados),
        grupos_tmp: null,
        pendiente_campo: null,
      });
      await sendMsg(chatId, '📝 Escribe un <b>relato breve</b> en texto de lo que está ocurriendo:', {
        reply_markup: { remove_keyboard: true },
      });
      return;
    }

    case 'relato': {
      if (draft.paso !== 'validando_relato') break;
      const siguiente = pend.editando ? 'confirmando' : 'esperando_foto';
      const updated = await saveDraft(chatId, siguiente, {
        relato: pend.relato,
        pendiente_campo: null,
      });
      if (siguiente === 'confirmando') {
        await sendMsg(chatId, resumenBorrador(updated.datos), {
          reply_markup: tecladoConfirmar(updated.datos.flujo === 'amenaza'),
        });
      } else {
        await sendMsg(chatId, '📷 Agrega una <b>foto o video como evidencia</b> o pulsa <b>Omitir foto</b>.', {
          reply_markup: tecladoFoto(),
        });
      }
      return;
    }

    case 'foto': {
      if (draft.paso !== 'validando_foto') break;
      const updated = await saveDraft(chatId, 'confirmando', {
        photo_file_id: pend.photo_file_id || null,
        video_file_id: pend.video_file_id || null,
        pendiente_campo: null,
      });
      await sendMsg(chatId, resumenBorrador(updated.datos), {
        reply_markup: tecladoConfirmar(updated.datos.flujo === 'amenaza'),
      });
      return;
    }
  }

  await reenviarPaso(chatId, draft, '⚠️ Estado de validación no válido para este paso.');
}

// ---------- Corregir ítem (No -> pausa y pide corregir) ----------
async function aplicarCampoNo(chatId, draft) {
  const pend = draft.datos?.pendiente_campo;
  if (!pend) {
    await reenviarPaso(chatId, draft, '⚠️ No hay ningún ítem pendiente de corregir.');
    return;
  }

  switch (pend.tipo) {
    case 'tipo_agua':
      await saveDraft(chatId, 'esperando_tipo', { pendiente_campo: null });
      await sendMsg(chatId, '⏸ Operación pausada para corrección. Elige nuevamente el tipo de afectación:', {
        reply_markup: tecladoTipoAgua(),
      });
      return;
    case 'afectacion_amenaza':
      await saveDraft(chatId, 'esperando_afectacion_amenaza', { pendiente_campo: null });
      await sendMsg(
        chatId,
        '⏸ Operación pausada para corrección. Escribe nuevamente <b>qué peligro o afectación externa ves</b> (ej. poste caído, cable suelto, transformador, hueco en la vía):',
        { reply_markup: { remove_keyboard: true } }
      );
      return;
    case 'riesgo_amenaza':
      await saveDraft(chatId, 'esperando_riesgo_amenaza', { pendiente_campo: null });
      await sendMsg(chatId, '⏸ Operación pausada para corrección. Indica nuevamente el nivel de riesgo:', {
        reply_markup: tecladoRiesgoAmenaza(),
      });
      return;
    case 'nombres':
      await saveDraft(chatId, 'esperando_nombres', { pendiente_campo: null });
      await sendMsg(chatId, '⏸ Operación pausada para corrección. Escribe nuevamente tus <b>2 nombres y 2 apellidos</b>:', {
        reply_markup: { remove_keyboard: true },
      });
      return;
    case 'cedula':
      await saveDraft(chatId, 'esperando_cedula', { pendiente_campo: null });
      await sendMsg(chatId, '⏸ Operación pausada para corrección. Escribe nuevamente tu <b>cédula</b> (10 dígitos):', {
        reply_markup: { remove_keyboard: true },
      });
      return;
    case 'telefono':
      await saveDraft(chatId, 'esperando_telefono', { pendiente_campo: null });
      await sendMsg(chatId, '⏸ Operación pausada para corrección. Escribe nuevamente un <b>teléfono válido</b>:', {
        reply_markup: { remove_keyboard: true },
      });
      return;
    case 'ubicacion':
      await saveDraft(chatId, pend.editando ? 'editando_ubicacion' : 'esperando_ubicacion', {
        pendiente_campo: null,
      });
      await sendMsg(chatId, '⏸ Operación pausada para corrección. Envía nuevamente tu <b>ubicación GPS</b>:', {
        reply_markup: tecladoUbicacion(),
      });
      return;
    case 'sector':
      await saveDraft(chatId, 'esperando_sector', { pendiente_campo: null });
      await sendMsg(chatId, '⏸ Operación pausada para corrección. Escribe nuevamente el <b>sector</b> y referencia:', {
        reply_markup: { remove_keyboard: true },
      });
      return;
    case 'inmueble':
      await saveDraft(chatId, 'esperando_inmueble', { pendiente_campo: null });
      await sendMsg(chatId, '⏸ Operación pausada para corrección. Selecciona nuevamente el <b>tipo de lugar</b>:', {
        reply_markup: tecladoInmueble(),
      });
      return;
    case 'vivienda':
      await saveDraft(chatId, 'esperando_vivienda', { pendiente_campo: null });
      await sendMsg(chatId, '⏸ Operación pausada para corrección. Indica nuevamente el <b>estado de la vivienda</b>:', {
        reply_markup: tecladoVivienda(),
      });
      return;
    case 'personas':
      await saveDraft(chatId, 'esperando_personas', { pendiente_campo: null });
      await sendMsg(
        chatId,
        '⏸ Operación pausada para corrección. Escribe nuevamente el <b>número de personas afectadas</b> (solo números):',
        { reply_markup: { remove_keyboard: true } }
      );
      return;
    case 'atrapados':
      await saveDraft(chatId, 'esperando_atrapados', { pendiente_campo: null });
      await sendMsg(chatId, '⏸ Operación pausada para corrección. Indica nuevamente si hay <b>personas atrapadas</b>:', {
        reply_markup: tecladoAtrapados(),
      });
      return;
    case 'mascotas':
      await saveDraft(chatId, 'esperando_mascotas', { pendiente_campo: null });
      await sendMsg(chatId, '⏸ Operación pausada para corrección. Indica nuevamente si <b>hay mascotas</b>:', {
        reply_markup: tecladoMascotas(),
      });
      return;
    case 'vulnerables':
      await saveDraft(chatId, 'esperando_vulnerables', { pendiente_campo: null });
      await sendMsg(
        chatId,
        '⏸ Operación pausada para corrección. Indica nuevamente si hay <b>grupo vulnerable</b>:',
        { reply_markup: tecladoVulnerables() }
      );
      return;
    case 'relato':
      await saveDraft(chatId, pend.editando ? 'editando_relato' : 'esperando_relato', {
        pendiente_campo: null,
      });
      await sendMsg(chatId, '⏸ Operación pausada para corrección. Escribe nuevamente el <b>relato</b>:', {
        reply_markup: { remove_keyboard: true },
      });
      return;
    case 'foto':
      await saveDraft(chatId, 'esperando_foto', { pendiente_campo: null });
      await sendMsg(
        chatId,
        '⏸ Operación pausada para corrección. Agrega una foto o video como evidencia o pulsa <b>Omitir foto</b>:',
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
  const telegram_usuario = cq.from?.username ? `@${cq.from.username}` : null;

  if (action === 'start_report') {
    const waitSec = await enCooldown(chatId);
    if (waitSec > 0) {
      await sendMsg(chatId, `⏳ Espera ${waitSec}s antes de registrar otro reporte.`, {
        reply_markup: menuInicio(),
      });
      return;
    }
    await saveDraft(chatId, 'esperando_tipo', { flujo: 'alerta', canton: 'Guayaquil', telegram_usuario }, true);
    await sendMsg(chatId, NOTA_INICIAL_REPORTE, {
      reply_markup: tecladoTipoAgua(),
    });
    return;
  }

  if (action === 'start_amenaza') {
    const waitSec = await enCooldown(chatId);
    if (waitSec > 0) {
      await sendMsg(chatId, `⏳ Espera ${waitSec}s antes de registrar otro reporte.`, {
        reply_markup: menuInicio(),
      });
      return;
    }
    await saveDraft(
      chatId,
      'esperando_afectacion_amenaza',
      { flujo: 'amenaza', canton: 'Guayaquil', telegram_usuario },
      true
    );
    await sendMsg(chatId, NOTA_INICIAL_AMENAZA, {
      reply_markup: { remove_keyboard: true },
    });
    return;
  }

  if (action === 'amn_riesgo_brigadas' || action === 'amn_riesgo_vial') {
    if (draft.paso !== 'esperando_riesgo_amenaza') {
      await reenviarPaso(chatId, draft, '⚠️ Ese botón no corresponde al paso actual.');
      return;
    }
    const updated = await saveDraft(chatId, 'validando_riesgo_amenaza', {
      pendiente_campo: {
        tipo: 'riesgo_amenaza',
        riesgo_clave: action,
        riesgo_brigadas: action === 'amn_riesgo_brigadas',
      },
    });
    await sendMsg(chatId, mensajeValidacionCampo(updated.datos), { reply_markup: tecladoValidarCampo() });
    return;
  }

  if (Object.hasOwn(NIVELES_AGUA, action)) {
    if (draft.paso !== 'esperando_tipo') {
      await reenviarPaso(chatId, draft, '⚠️ Ese botón no corresponde al paso actual.');
      return;
    }
    const updated = await saveDraft(chatId, 'validando_tipo', {
      pendiente_campo: { tipo: 'tipo_agua', nivel_agua_estimado: NIVELES_AGUA[action] },
    });
    await sendMsg(chatId, mensajeValidacionCampo(updated.datos), { reply_markup: tecladoValidarCampo() });
    return;
  }

  if (Object.hasOwn(INMUEBLES, action)) {
    if (draft.paso !== 'esperando_inmueble') {
      await reenviarPaso(chatId, draft, '⚠️ Ese botón no corresponde al paso actual.');
      return;
    }
    const updated = await saveDraft(chatId, 'validando_inmueble', {
      pendiente_campo: { tipo: 'inmueble', tipo_inmueble: action },
    });
    await sendMsg(chatId, mensajeValidacionCampo(updated.datos), { reply_markup: tecladoValidarCampo() });
    return;
  }

  if (action === 'atrap_si' || action === 'atrap_no') {
    if (draft.paso !== 'esperando_atrapados') {
      await reenviarPaso(chatId, draft, '⚠️ Ese botón no corresponde al paso actual.');
      return;
    }
    const updated = await saveDraft(chatId, 'validando_atrapados', {
      pendiente_campo: { tipo: 'atrapados', personas_atrapadas: action === 'atrap_si' },
    });
    await sendMsg(chatId, mensajeValidacionCampo(updated.datos), { reply_markup: tecladoValidarCampo() });
    return;
  }

  if (action === 'masc_si' || action === 'masc_no') {
    if (draft.paso !== 'esperando_mascotas') {
      await reenviarPaso(chatId, draft, '⚠️ Ese botón no corresponde al paso actual.');
      return;
    }
    const updated = await saveDraft(chatId, 'validando_mascotas', {
      pendiente_campo: { tipo: 'mascotas', tiene_mascotas: action === 'masc_si' },
    });
    await sendMsg(chatId, mensajeValidacionCampo(updated.datos), { reply_markup: tecladoValidarCampo() });
    return;
  }

  if (Object.hasOwn(VIVIENDAS, action)) {
    if (draft.paso !== 'esperando_vivienda') {
      await reenviarPaso(chatId, draft, '⚠️ Ese botón no corresponde al paso actual.');
      return;
    }
    const updated = await saveDraft(chatId, 'validando_vivienda', {
      pendiente_campo: { tipo: 'vivienda', estado_vivienda_estimado: VIVIENDAS[action] },
    });
    await sendMsg(chatId, mensajeValidacionCampo(updated.datos), { reply_markup: tecladoValidarCampo() });
    return;
  }

  if (action === 'vuln_si' || action === 'vuln_no') {
    if (draft.paso !== 'esperando_vulnerables') {
      await reenviarPaso(chatId, draft, '⚠️ Ese botón no corresponde al paso actual.');
      return;
    }
    if (action === 'vuln_si') {
      await saveDraft(chatId, 'esperando_grupos', { grupos_tmp: [] });
      await sendMsg(chatId, '🩺 Marca los grupos vulnerables presentes y pulsa <b>Listo</b>:', {
        reply_markup: tecladoGrupos([]),
      });
      return;
    }
    const updated = await saveDraft(chatId, 'validando_vulnerables', {
      pendiente_campo: { tipo: 'vulnerables', tiene_vulnerables: false, vulnerables_estimados: [] },
    });
    await sendMsg(chatId, mensajeValidacionCampo(updated.datos), { reply_markup: tecladoValidarCampo() });
    return;
  }

  if (Object.hasOwn(GRUPOS, action)) {
    if (draft.paso !== 'esperando_grupos') {
      await reenviarPaso(chatId, draft, '⚠️ Ese botón no corresponde al paso actual.');
      return;
    }
    const g = GRUPOS[action];
    const actuales = gruposValidos(draft.datos?.grupos_tmp);
    const nuevos = actuales.includes(g) ? actuales.filter((x) => x !== g) : [...actuales, g];
    await saveDraft(chatId, 'esperando_grupos', { grupos_tmp: nuevos });
    if (cq.message?.message_id) {
      await tg('editMessageReplyMarkup', {
        chat_id: chatId,
        message_id: cq.message.message_id,
        reply_markup: tecladoGrupos(nuevos),
      });
    }
    return;
  }

  if (action === 'vg_listo') {
    if (draft.paso !== 'esperando_grupos') {
      await reenviarPaso(chatId, draft, '⚠️ Ese botón no corresponde al paso actual.');
      return;
    }
    const sel = gruposValidos(draft.datos?.grupos_tmp);
    if (sel.length === 0) {
      await reenviarPaso(chatId, draft, '⚠️ Marca al menos un grupo, o vuelve atrás con /start si no hay ninguno.');
      return;
    }
    const updated = await saveDraft(chatId, 'validando_vulnerables', {
      pendiente_campo: { tipo: 'vulnerables', tiene_vulnerables: true, vulnerables_estimados: sel },
    });
    await sendMsg(chatId, mensajeValidacionCampo(updated.datos), { reply_markup: tecladoValidarCampo() });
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
    await saveDraft(chatId, 'confirmando_sin_foto', { photo_file_id: null, video_file_id: null });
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
    await sendMsg(chatId, '📷 Agrega una foto o video como evidencia o pulsa <b>Omitir foto</b>:', {
      reply_markup: tecladoFoto(),
    });
    return;
  }

  if (action === 'confirmar_sin_foto') {
    if (draft.paso !== 'confirmando_sin_foto') {
      await reenviarPaso(chatId, draft, '⚠️ Ese botón no corresponde al paso actual.');
      return;
    }
    const updated = await saveDraft(chatId, 'confirmando', { photo_file_id: null, video_file_id: null });
    await sendMsg(chatId, resumenBorrador(updated.datos), {
      reply_markup: tecladoConfirmar(updated.datos.flujo === 'amenaza'),
    });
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
    await sendMsg(chatId, '📝 Escribe el nuevo <b>relato</b> en texto:', {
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
    await confirmarAlerta(cq, chatId, telegram_usuario);
    return;
  }

  await reenviarPaso(chatId, draft, '⚠️ Acción no reconocida para este paso.');
}

// ---------- Mensajes y validación estricta por paso ----------
async function manejarMensaje(msg, draft) {
  const chatId = msg.chat.id;
  const texto = String(msg.text || msg.caption || '').trim().slice(0, 2000);
  const telegram_usuario = msg.from?.username ? `@${msg.from.username}` : null;

  if (/^\/start\b|^\/ayuda\b/i.test(texto)) {
    await sendMsg(chatId, '🛡 <b>Sistema PAS · Pre-alertas y Pre-amenazas</b>\nSelecciona una opción:', {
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
    case 'esperando_afectacion_amenaza': {
      if (!texto || tieneUbicacion || tieneFoto || tieneOtroArchivo) {
        await reenviarPaso(
          chatId,
          draft,
          '⚠️ Escribe en texto <b>qué peligro o afectación externa ves</b> (ej. poste caído, cable suelto, transformador, hueco en la vía).'
        );
        return;
      }
      const afectacionLimpia = limpiar(texto, 180);
      if (!afectacionLimpia || afectacionLimpia.length < 3) {
        await reenviarPaso(
          chatId,
          draft,
          '⚠️ Describe brevemente la afectación (mínimo 3 caracteres). Ej. <i>cable eléctrico caído</i> o <i>hueco profundo en la calle</i>.'
        );
        return;
      }
      const updated = await saveDraft(chatId, 'validando_afectacion_amenaza', {
        telegram_usuario: draft.datos?.telegram_usuario || telegram_usuario,
        pendiente_campo: { tipo: 'afectacion_amenaza', afectacion: afectacionLimpia },
      });
      await sendMsg(chatId, mensajeValidacionCampo(updated.datos), { reply_markup: tecladoValidarCampo() });
      return;
    }

    case 'esperando_nombres': {
      if (!texto || tieneUbicacion || tieneFoto || tieneOtroArchivo) {
        await reenviarPaso(chatId, draft, '⚠️ Escribe tus <b>2 nombres y 2 apellidos</b> en texto.');
        return;
      }
      const nombresValidos = validarNombresCompletos(texto);
      if (!nombresValidos) {
        await reenviarPaso(
          chatId,
          draft,
          '⚠️ Ingresa al menos <b>2 nombres y 2 apellidos</b> (solo letras, sin números ni símbolos).'
        );
        return;
      }
      const updated = await saveDraft(chatId, 'validando_nombres', {
        telegram_usuario: draft.datos?.telegram_usuario || telegram_usuario,
        pendiente_campo: { tipo: 'nombres', nombres: nombresValidos },
      });
      await sendMsg(chatId, mensajeValidacionCampo(updated.datos), { reply_markup: tecladoValidarCampo() });
      return;
    }

    case 'esperando_cedula': {
      if (!texto || tieneUbicacion || tieneFoto || tieneOtroArchivo) {
        await reenviarPaso(chatId, draft, '⚠️ Escribe tu <b>número de cédula</b> en texto (10 dígitos).');
        return;
      }
      const cedulaValida = validarCedula(texto);
      if (!cedulaValida) {
        await reenviarPaso(
          chatId,
          draft,
          '⚠️ La cédula no es válida. Debe tener <b>10 dígitos</b> y un número verificador correcto (sin letras ni guiones). Revísala e inténtalo de nuevo.'
        );
        return;
      }
      const updated = await saveDraft(chatId, 'validando_cedula', {
        pendiente_campo: { tipo: 'cedula', cedula: cedulaValida },
      });
      await sendMsg(chatId, mensajeValidacionCampo(updated.datos), { reply_markup: tecladoValidarCampo() });
      return;
    }

    case 'esperando_telefono': {
      if (!texto || tieneUbicacion || tieneFoto || tieneOtroArchivo) {
        await reenviarPaso(chatId, draft, '⚠️ Escribe un <b>número de teléfono válido</b> en texto.');
        return;
      }
      const telValido = validarTelefono(texto);
      if (!telValido) {
        await reenviarPaso(
          chatId,
          draft,
          '⚠️ Ingresa un <b>teléfono válido</b> (7 a 15 dígitos, sin letras ni símbolos raros) para poder verificarte.'
        );
        return;
      }
      const updated = await saveDraft(chatId, 'validando_telefono', {
        pendiente_campo: { tipo: 'telefono', telefono: telValido },
      });
      await sendMsg(chatId, mensajeValidacionCampo(updated.datos), { reply_markup: tecladoValidarCampo() });
      return;
    }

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
        telegram_usuario: draft.datos?.telegram_usuario || telegram_usuario,
        pendiente_campo: {
          tipo: 'ubicacion',
          editando: draft.paso === 'editando_ubicacion',
          lat: msg.location.latitude,
          lon: msg.location.longitude,
        },
      });
      await sendMsg(chatId, mensajeValidacionCampo(updated.datos), { reply_markup: tecladoValidarCampo() });
      return;
    }

    case 'esperando_sector': {
      if (!texto || tieneUbicacion || tieneFoto || tieneOtroArchivo) {
        await reenviarPaso(
          chatId,
          draft,
          '⚠️ En este paso escribe el <b>sector</b> y referencia en texto (no envíes ubicación, fotos ni archivos).'
        );
        return;
      }
      const sectorFinal = limpiar(texto, 150);
      if (!sectorFinal) {
        await reenviarPaso(chatId, draft, '⚠️ Escribe un sector o referencia válido.');
        return;
      }
      const updated = await saveDraft(chatId, 'validando_sector', {
        pendiente_campo: { tipo: 'sector', sector: sectorFinal },
      });
      await sendMsg(chatId, mensajeValidacionCampo(updated.datos), { reply_markup: tecladoValidarCampo() });
      return;
    }

    case 'esperando_personas': {
      if (!texto || tieneUbicacion || tieneFoto || tieneOtroArchivo) {
        await reenviarPaso(
          chatId,
          draft,
          '⚠️ Escribe solo el <b>número de personas afectadas</b> (sin letras, símbolos ni archivos).'
        );
        return;
      }
      const resCant = validarCantidadPersonas(texto);
      if (!resCant.ok) {
        const msgError =
          resCant.motivo === 'excesivo'
            ? `⚠️ La cantidad <b>${esc(texto)}</b> supera el límite razonable (${MAX_PERSONAS_RAZONABLE} para un punto/inmueble). Ingresa un número realista:`
            : '⚠️ Ingresa solo un <b>número entero positivo</b> (sin letras, espacios ni caracteres especiales, ej. 4):';
        await reenviarPaso(chatId, draft, msgError);
        return;
      }
      const updated = await saveDraft(chatId, 'validando_personas', {
        pendiente_campo: { tipo: 'personas', personas_estimadas: resCant.valor },
      });
      await sendMsg(chatId, mensajeValidacionCampo(updated.datos), { reply_markup: tecladoValidarCampo() });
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
      const relatoLimpio = limpiar(texto, 1000);
      if (!relatoLimpio) {
        await reenviarPaso(chatId, draft, '⚠️ Escribe un relato corto de lo que está ocurriendo.');
        return;
      }
      const updated = await saveDraft(chatId, 'validando_relato', {
        pendiente_campo: {
          tipo: 'relato',
          editando: draft.paso === 'editando_relato',
          relato: relatoLimpio,
        },
      });
      await sendMsg(chatId, mensajeValidacionCampo(updated.datos), { reply_markup: tecladoValidarCampo() });
      return;
    }

    case 'esperando_foto': {
      const video = msg.video;
      if (video?.file_id) {
        if (Number(video.file_size) > MAX_VIDEO_BYTES || Number(video.duration) > MAX_VIDEO_SEG) {
          await reenviarPaso(chatId, draft, '⚠️ El video es muy pesado o largo (máx. 20 MB y 2 min). Envía uno más corto o una foto.');
          return;
        }
      }
      if (tieneFoto || video?.file_id) {
        const pend = video?.file_id
          ? { tipo: 'foto', video_file_id: video.file_id }
          : { tipo: 'foto', photo_file_id: msg.photo[msg.photo.length - 1].file_id };
        const updated = await saveDraft(chatId, 'validando_foto', { pendiente_campo: pend });
        await sendMsg(chatId, mensajeValidacionCampo(updated.datos), {
          reply_markup: tecladoValidarCampo('❌ No, cambiar foto'),
        });
        return;
      }
      const tipoRecibido = tieneUbicacion
        ? 'una ubicación'
        : tieneOtroArchivo
          ? 'un archivo no compatible (solo foto o video)'
          : 'un texto';
      await reenviarPaso(
        chatId,
        draft,
        `⚠️ Recibí ${tipoRecibido}, pero en este paso debes agregar una foto o video como evidencia o pulsar <b>Omitir foto</b>.`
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