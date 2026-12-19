// Reportes sobre Supabase (public.reportes) con cola offline en localStorage.
// - La fuente de verdad es el servidor. Sin señal, las creaciones y ediciones se guardan en la cola
//   y se envían en orden (FIFO) al volver la conexión.
// - Las ediciones del mismo reporte se fusionan en una sola (cuenta como 1 edición en el servidor).
// - Prioridad, código y contadores de ediciones los fija el servidor (triggers SQL).
// - Evidencias (foto/video) se suben a Telegram vía /api/telegram/publicar-evidencia-reportes.
import { useSyncExternalStore } from 'react';
import { supabase } from './supabase.js';
import { calcularPrioridadPAS, META_PRIORIDAD } from './prioridad.js';
import { guardarFoto, leerFoto, borrarFoto, dataUrlABlob } from './fotosOffline.js';

const CLAVE_COLA = 'pas.cola.v1'; // NO se borra al cerrar sesión: son datos pendientes de enviar
const ENDPOINT_SUBIDA_TELEGRAM = '/api/telegram/publicar-evidencia-reportes';
const MSG_SIN_RED = 'Sin conexión. Inténtalo de nuevo cuando tengas señal.';
const TAMANO_LOTE = 1000;
const MAX_FILAS_LOTE = 10000;
const COOLDOWN_RECARGA_MS = 10000;
export const MAX_VIDEO_BYTES = 25 * 1024 * 1024; // 25 MB para cuidar cuotas en MVP

// camelCase (JS) -> snake_case (columnas de public.reportes). Solo campos de contenido.
const CAMPOS = {
  canton: 'canton',
  parroquia: 'parroquia',
  sector: 'sector',
  lat: 'lat',
  lon: 'lon',
  contacto: 'contacto',
  telefono: 'telefono',
  personas: 'personas',
  nivelAgua: 'nivel_agua',
  estadoVivienda: 'estado_vivienda',
  personasAtrapadas: 'personas_atrapadas',
  vulnerables: 'vulnerables',
  observaciones: 'observaciones',
};
const ORDEN_VULNERABLES = ['mayores', 'ninos', 'discapacidad', 'embarazadas'];

// Cache temporal en memoria para videos elegidos antes de sincronizar
const videosPendientes = new Map();

// ---------- Utilidades ----------
function uuid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const sinRed = () => typeof navigator !== 'undefined' && navigator.onLine === false;

function extVideo(archivo) {
  const mime = String(archivo?.type || '').toLowerCase();
  if (mime.includes('webm')) return 'webm';
  if (mime.includes('quicktime') || mime.includes('mov')) return 'mov';
  if (mime.includes('ogg')) return 'ogv';
  return 'mp4';
}

// 'red' (reintentar luego) | 'sesion' (reintentar luego) | 'rechazo' (el servidor dijo que no)
function clasificar(error, status) {
  const msg = String(error?.message || '');
  const code = String(error?.code || '');
  if (status === 401 || code === 'PGRST301' || /jwt/i.test(msg)) return 'sesion';
  if (sinRed() || status === 0 || status === 408 || status === 429 || status >= 500) return 'red';
  if (!code && /fetch|network|load failed|timeout|abort/i.test(msg)) return 'red';
  return 'rechazo';
}

function mensajeError(error, status) {
  const c = clasificar(error, status);
  if (c === 'red') return MSG_SIN_RED;
  if (c === 'sesion') return 'Tu sesión expiró. Vuelve a iniciar sesión.';
  const code = String(error?.code || '');
  const msg = String(error?.message || '');
  if (code === 'PGRST116') return 'El reporte no existe o ya no tienes permiso para modificarlo.';
  if (/row-level security|permission denied/i.test(msg)) return 'No tienes permiso para esta operación.';
  if (code === '23514') return 'Los datos del reporte no son válidos.';
  return msg || 'No se pudo completar la operación.';
}

export const normalizarVulnerables = (v) => ORDEN_VULNERABLES.filter((k) => (v || []).includes(k));

export function normalizarDatos(d) {
  return {
    canton: String(d.canton ?? '').trim(),
    parroquia: String(d.parroquia ?? '').trim().slice(0, 80) || null,
    sector: String(d.sector ?? '').trim(),
    lat: Number(d.lat),
    lon: Number(d.lon),
    contacto: String(d.contacto ?? '').trim(),
    telefono: String(d.telefono ?? '').trim(),
    personas: Math.trunc(Number(d.personas)),
    nivelAgua: d.nivelAgua,
    estadoVivienda: d.estadoVivienda,
    personasAtrapadas: d.personasAtrapadas === true,
    vulnerables: normalizarVulnerables(d.vulnerables),
    observaciones: String(d.observaciones ?? '').trim().slice(0, 500) || null,
  };
}

/** Campos que realmente cambian entre el reporte actual y los datos nuevos del formulario. */
export function diffContenido(actual, cambios) {
  const a = normalizarDatos(actual);
  const b = normalizarDatos(cambios);
  const patch = {};
  Object.keys(CAMPOS).forEach((k) => {
    const x = k === 'vulnerables' ? a[k].join('|') : a[k];
    const y = k === 'vulnerables' ? b[k].join('|') : b[k];
    if (x !== y) patch[k] = b[k];
  });
  return patch;
}

function aFila(obj) {
  const fila = {};
  Object.keys(obj).forEach((k) => {
    if (CAMPOS[k]) fila[CAMPOS[k]] = obj[k];
  });
  return fila;
}

function desdeFila(f) {
  return {
    id: f.id,
    codigo: f.codigo,
    canton: f.canton,
    parroquia: f.parroquia ?? null,
    sector: f.sector,
    lat: f.lat,
    lon: f.lon,
    contacto: f.contacto,
    telefono: f.telefono,
    personas: f.personas,
    nivelAgua: f.nivel_agua,
    estadoVivienda: f.estado_vivienda,
    personasAtrapadas: f.personas_atrapadas === true,
    vulnerables: f.vulnerables || [],
    observaciones: f.observaciones ?? null,
    prioridad: f.prioridad,
    estado: f.estado,
    fotoUrl: f.foto_url ?? null,
    videoUrl: f.video_url ?? null,
    telegramPhotoFileId: f.telegram_photo_file_id ?? null,
    telegramVideoFileId: f.telegram_video_file_id ?? null,
    telegramMessageId: f.telegram_message_id ?? null,
    creado: f.creado,
    creadoPor: f.creado_por,
    edicionHabilitada: f.edicion_habilitada,
    edicionesRealizadas: f.ediciones_realizadas,
    edicionesPermitidas: f.ediciones_permitidas,
    solicitudEdicion: f.solicitud_edicion,
    solicitudMotivo: f.solicitud_motivo,
    solicitudEn: f.solicitud_en,
    enAtencionEn: f.en_atencion_en ?? null,
    motivoCierre: f.motivo_cierre ?? null,
    cerradoEn: f.cerrado_en ?? null,
    cerradoPor: f.cerrado_por ?? null,
    idCliente: f.id_cliente,
    sincronizado: true,
  };
}

const prioridadDe = (d) => calcularPrioridadPAS({ ...d, tieneVulnerables: (d.vulnerables || []).length > 0 });

// ---------- Cola local ----------
function leerCola() {
  try {
    const p = JSON.parse(localStorage.getItem(CLAVE_COLA) || '[]');
    return Array.isArray(p) ? p : [];
  } catch {
    return [];
  }
}
const mutarCola = (fn) => localStorage.setItem(CLAVE_COLA, JSON.stringify(fn(leerCola())));
const quitarDeCola = (clave) => mutarCola((c) => c.filter((i) => i.clave !== clave));
const marcarError = (clave, error) => mutarCola((c) => c.map((i) => (i.clave === clave ? { ...i, error } : i)));

function itemAReporte(i) {
  return {
    id: `tmp-${i.idCliente}`,
    codigo: null,
    parroquia: null,
    ...i.datos,
    prioridad: prioridadDe(i.datos),
    estado: 'pendiente',
    fotoUrl: null,
    videoUrl: null,
    telegramPhotoFileId: null,
    telegramVideoFileId: null,
    telegramMessageId: null,
    tieneFotoLocal: i.tieneFoto,
    tieneVideoLocal: i.tieneVideo,
    creado: i.ts,
    creadoPor: i.uid,
    edicionHabilitada: true,
    edicionesRealizadas: 0,
    edicionesPermitidas: 3,
    solicitudEdicion: false,
    solicitudMotivo: null,
    solicitudEn: null,
    enAtencionEn: null,
    motivoCierre: null,
    cerradoEn: null,
    cerradoPor: null,
    idCliente: i.idCliente,
    sincronizado: false,
    pendienteCreacion: true,
  };
}

function conParche(r, patch) {
  const m = { ...r, ...patch };
  m.prioridad = prioridadDe(m);
  m.sincronizado = false;
  return m;
}

// ---------- Estado del almacén ----------
const listeners = new Set();
let usuarioActual = null;
let servidor = [];
let cargando = false;
let listo = false;
let errorCarga = '';
let sincronizando = false;
let recargaEnCurso = null;
let ultimaRecargaTs = 0;
let snapLista = [];
let snapCola = [];
let snapEstado = { listo: false, cargando: false, error: '', sincronizando: false, pendientes: 0, rechazadas: 0 };

function emitir() {
  const uid = usuarioActual?.id;
  const cola = uid ? leerCola().filter((i) => i.uid === uid) : [];
  const activos = cola.filter((i) => !i.error);
  const parches = new Map();
  for (const item of activos) {
    if (item.tipo !== 'editar') continue;
    const key = String(item.reporteId);
    parches.set(key, { ...(parches.get(key) || {}), ...(item.patch || {}) });
  }
  const base = servidor.map((r) => (parches.has(String(r.id)) ? conParche(r, parches.get(String(r.id))) : r));
  const yaEnServidor = new Set(servidor.map((r) => r.idCliente));
  const nuevos = activos
    .filter((i) => i.tipo === 'crear' && !yaEnServidor.has(i.idCliente))
    .map(itemAReporte)
    .reverse();
  snapLista = [...nuevos, ...base];
  snapCola = cola;
  snapEstado = {
    listo,
    cargando,
    error: errorCarga,
    sincronizando,
    pendientes: activos.length,
    rechazadas: cola.length - activos.length,
  };
  listeners.forEach((l) => l());
}

function suscribir(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const useReportes = () => useSyncExternalStore(suscribir, () => snapLista, () => snapLista);
export const useEstadoReportes = () => useSyncExternalStore(suscribir, () => snapEstado, () => snapEstado);
export const useCola = () => useSyncExternalStore(suscribir, () => snapCola, () => snapCola);

function reemplazar(fila) {
  const n = desdeFila(fila);
  servidor = servidor.some((r) => r.id === n.id) ? servidor.map((r) => (r.id === n.id ? n : r)) : [n, ...servidor];
  emitir();
}

async function refrescarUno(id) {
  if (!id) return null;
  const { data } = await supabase.from('reportes').select('*').eq('id', id).maybeSingle();
  if (data) {
    reemplazar(data);
    return desdeFila(data);
  }
  return null;
}

export const refrescarReporte = refrescarUno;

// ---------- Carga desde Supabase (deduplicada y con cooldown) ----------
export async function recargar({ forzar = false } = {}) {
  if (!usuarioActual || sinRed()) return;
  if (recargaEnCurso) return recargaEnCurso;

  const ahora = Date.now();
  if (!forzar && listo && ahora - ultimaRecargaTs < COOLDOWN_RECARGA_MS) {
    return;
  }

  const uid = usuarioActual.id;
  recargaEnCurso = (async () => {
    if (!listo) {
      cargando = true;
      emitir();
    }
    const filas = [];
    let fallo = null;
    for (let desde = 0; desde < MAX_FILAS_LOTE; desde += TAMANO_LOTE) {
      const r = await supabase
        .from('reportes')
        .select('*')
        .order('creado', { ascending: false })
        .range(desde, desde + TAMANO_LOTE - 1);
      if (r.error) {
        fallo = r;
        break;
      }
      filas.push(...r.data);
      if (r.data.length < TAMANO_LOTE) break;
    }
    if (usuarioActual?.id !== uid) return;
    cargando = false;
    ultimaRecargaTs = Date.now();
    const nuevoError = fallo ? mensajeError(fallo.error, fallo.status) : '';
    const nuevos = fallo ? servidor : filas.map(desdeFila);
    const cambio = !listo || errorCarga !== nuevoError || JSON.stringify(nuevos) !== JSON.stringify(servidor);
    listo = true;
    errorCarga = nuevoError;
    servidor = nuevos;
    if (cambio) emitir();
  })();

  try {
    await recargaEnCurso;
  } finally {
    recargaEnCurso = null;
  }
}

// ---------- Subida de evidencia a Telegram (sala de staff) ----------
async function subirEvidenciaTelegram(item) {
  const fotoLocal = item.tieneFoto ? await leerFoto(item.idCliente) : null;
  const videoArchivo = videosPendientes.get(item.idCliente) || null;
  if (!fotoLocal?.dataUrl && !videoArchivo) {
    return { photo_file_id: null, video_file_id: null, telegram_message_id: null };
  }

  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) {
    return { error: { message: 'Tu sesión expiró. Vuelve a iniciar sesión.' }, status: 401 };
  }

  const form = new FormData();
  const ubicacionCaption = item.datos.parroquia
    ? `${item.datos.canton} · ${item.datos.parroquia} · ${item.datos.sector}`
    : `${item.datos.canton} · ${item.datos.sector}`;
  form.append('caption', `Reporte ${ubicacionCaption} (${item.idCliente.slice(0, 8)})`);

  if (fotoLocal?.dataUrl) {
    const { blob, ext } = dataUrlABlob(fotoLocal.dataUrl);
    form.append('foto', blob, `${item.idCliente}.${ext || 'jpg'}`);
  }

  if (videoArchivo) {
    const ext = extVideo(videoArchivo);
    form.append('video', videoArchivo, videoArchivo.name || `${item.idCliente}-video.${ext}`);
  }

  let res;
  try {
    res = await fetch(ENDPOINT_SUBIDA_TELEGRAM, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
  } catch (err) {
    return { error: err || { message: MSG_SIN_RED }, status: 0 };
  }

  if (!res.ok) {
    const errJson = await res.json().catch(() => null);
    return {
      error: { message: errJson?.error || 'No se pudo subir la evidencia a Telegram.' },
      status: res.status,
    };
  }

  return res.json();
}

// ---------- Sincronización de la cola (FIFO) ----------
async function enviarCrear(item, uid) {
  const subida = await subirEvidenciaTelegram(item);
  if (subida?.error) {
    return { error: subida.error, status: subida.status ?? 0 };
  }

  const fila = {
    ...aFila(item.datos),
    foto_url: null,
    telegram_photo_file_id: subida?.photo_file_id || null,
    telegram_video_file_id: subida?.video_file_id || null,
    telegram_message_id: subida?.telegram_message_id ?? null,
    creado: item.ts,
    creado_por: uid,
    id_cliente: item.idCliente,
  };
  let r = await supabase.from('reportes').insert(fila).select().single();
  if (r.error?.code === '23505') {
    const previo = await supabase.from('reportes').select('*').eq('id_cliente', item.idCliente).maybeSingle();
    if (previo.data) r = { data: previo.data, error: null };
  }
  return r;
}

async function enviar(item, uid) {
  const r =
    item.tipo === 'crear'
      ? await enviarCrear(item, uid)
      : await supabase.from('reportes').update(aFila(item.patch)).eq('id', item.reporteId).select().single();
  if (r.error) {
    if (clasificar(r.error, r.status) !== 'rechazo') return 'detener';
    marcarError(item.clave, mensajeError(r.error, r.status));
    return 'seguir';
  }
  quitarDeCola(item.clave);
  if (item.tipo === 'crear') {
    borrarFoto(item.idCliente);
    videosPendientes.delete(item.idCliente);
  }
  reemplazar(r.data);
  return 'seguir';
}

export async function sincronizarCola() {
  if (!usuarioActual || sincronizando || sinRed()) return;
  if (!leerCola().some((i) => i.uid === usuarioActual.id && !i.error)) return;
  sincronizando = true;
  emitir();
  let enviados = 0;
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data?.user || data.user.id !== usuarioActual.id) return;
    const uid = data.user.id;
    const { data: perfil } = await supabase.from('perfiles').select('activo').eq('id', uid).maybeSingle();
    if (perfil?.activo !== true) return;
    for (let n = 0; n < 500; n += 1) {
      const item = leerCola().find((i) => i.uid === uid && !i.error);
      if (!item) break;
      const estadoPaso = await enviar(item, uid);
      if (estadoPaso === 'detener') break;
      enviados += 1;
    }
  } finally {
    sincronizando = false;
    emitir();
  }
  if (enviados === 0 && !listo) {
    await recargar({ forzar: true });
  }
}

async function sincronizarYEsperar() {
  for (let n = 0; n < 50 && sincronizando; n += 1) await new Promise((r) => setTimeout(r, 200));
  await sincronizarCola();
}

export function fijarUsuario(u) {
  const nuevo = u ? { id: u.id, rol: u.rol } : null;
  const cambioId = (nuevo?.id ?? null) !== (usuarioActual?.id ?? null);
  usuarioActual = nuevo;
  if (cambioId) {
    servidor = [];
    listo = false;
    cargando = false;
    errorCarga = '';
    ultimaRecargaTs = 0;
  }
  emitir();
  if (nuevo && cambioId) {
    recargar({ forzar: true });
    sincronizarCola();
  }
}

/** Úsala una sola vez (App.jsx). Devuelve la función de limpieza. */
export function iniciarSincronizacion(u) {
  fijarUsuario(u);
  if (!u || typeof window === 'undefined') return () => {};
  const ciclo = () => {
    sincronizarCola();
    recargar();
  };
  window.addEventListener('online', ciclo);
  const t = setInterval(() => {
    if (document.visibilityState === 'visible') ciclo();
  }, 60000);
  return () => {
    window.removeEventListener('online', ciclo);
    clearInterval(t);
  };
}

// ---------- Operaciones ----------
export async function crearReporte(usuario, datos, evidencia) {
  const uid = usuario?.id;
  if (!uid) return { ok: false, error: 'Sesión no válida. Inicia sesión de nuevo.' };

  const foto = evidencia?.foto || (evidencia?.dataUrl ? evidencia : null);
  const video = evidencia?.video || null;

  if (video && sinRed()) {
    return { ok: false, error: 'Subir videos requiere conexión a internet. Guarda el reporte con foto sin conexión.' };
  }

  const idCliente = uuid();
  const ts = new Date().toISOString();
  const tieneFoto = Boolean(foto?.dataUrl);
  const tieneVideo = Boolean(video?.file);
  if (tieneFoto) await guardarFoto(idCliente, uid, foto.dataUrl);
  if (tieneVideo) videosPendientes.set(idCliente, video.file);

  try {
    mutarCola((c) => [
      ...c,
      {
        clave: idCliente,
        tipo: 'crear',
        uid,
        idCliente,
        datos: normalizarDatos(datos),
        tieneFoto,
        tieneVideo,
        ts,
        error: '',
      },
    ]);
  } catch {
    borrarFoto(idCliente);
    videosPendientes.delete(idCliente);
    return { ok: false, error: 'No hay espacio en el dispositivo para guardar el reporte.' };
  }
  emitir();
  await sincronizarYEsperar();
  const item = leerCola().find((i) => i.clave === idCliente);
  if (!item) return { ok: true, estado: 'sincronizado', reporte: servidor.find((r) => r.idCliente === idCliente) };
  if (item.error) return { ok: false, estado: 'rechazado', error: item.error };
  return { ok: true, estado: 'en_cola', reporte: itemAReporte(item) };
}

export const edicionesRestantes = (r) => Math.max(0, (r.edicionesPermitidas ?? 3) - (r.edicionesRealizadas ?? 0));

export function puedeEditar(r, usuario) {
  if (usuario?.rol === 'admin' || r.pendienteCreacion) return true;
  return r.edicionHabilitada === true && edicionesRestantes(r) > 0;
}

export async function editarReporte(usuario, reporte, cambios) {
  const uid = usuario?.id;
  if (!uid) return { ok: false, error: 'Sesión no válida. Inicia sesión de nuevo.' };
  const actual = snapLista.find((r) => r.id === reporte.id || (reporte.idCliente && r.idCliente === reporte.idCliente)) || reporte;
  if (!puedeEditar(actual, usuario)) {
    return { ok: false, bloqueado: true, error: 'Edición bloqueada. Solicita permiso a un administrador.' };
  }
  const patch = diffContenido(actual, cambios);
  if (Object.keys(patch).length === 0) return { ok: true, sinCambios: true };

  let clave;
  try {
    if (actual.pendienteCreacion) {
      clave = actual.idCliente;
      mutarCola((c) => c.map((i) => (i.clave === clave ? { ...i, datos: { ...i.datos, ...patch } } : i)));
    } else {
      const previo = leerCola().find((i) => i.tipo === 'editar' && i.uid === uid && i.reporteId === actual.id && !i.error);
      clave = previo ? previo.clave : uuid();
      mutarCola((c) =>
        previo
          ? c.map((i) => (i.clave === clave ? { ...i, patch: { ...i.patch, ...patch } } : i))
          : [...c, { clave, tipo: 'editar', uid, reporteId: actual.id, idCliente: actual.idCliente, patch, ts: new Date().toISOString(), error: '' }]
      );
    }
  } catch {
    return { ok: false, error: 'No hay espacio en el dispositivo para guardar los cambios.' };
  }
  emitir();
  await sincronizarYEsperar();
  const item = leerCola().find((i) => i.clave === clave);
  if (!item) return { ok: true, estado: 'sincronizado' };
  if (item.error) return { ok: false, estado: 'rechazado', error: item.error };
  return { ok: true, estado: 'en_cola' };
}

export const SIGUIENTE_ESTADO = { pendiente: 'en_atencion', en_atencion: 'atendido', atendido: 'pendiente' };
export const siguienteEstado = (rol, estado) => (estado === 'atendido' && rol !== 'admin' ? null : SIGUIENTE_ESTADO[estado] || null);

export async function avanzarEstado(usuario, reporte, motivoCierre = '') {
  if (reporte.pendienteCreacion) return { ok: false, error: 'Este caso aún no se ha sincronizado.' };
  const siguiente = siguienteEstado(usuario?.rol, reporte.estado);
  if (!siguiente) return { ok: false, error: 'Solo un administrador puede reabrir un caso atendido.' };
  if (sinRed()) return { ok: false, error: MSG_SIN_RED };
  const cambio = { estado: siguiente };
  if (siguiente === 'atendido') {
    const motivo = String(motivoCierre || '').trim();
    if (motivo.length < 3 || motivo.length > 500) {
      return { ok: false, error: 'Indica el motivo de cierre (3 a 500 caracteres).' };
    }
    cambio.motivo_cierre = motivo;
  }
  const { data, error, status } = await supabase.from('reportes').update(cambio).eq('id', reporte.id).select().single();
  if (error) return { ok: false, error: mensajeError(error, status) };
  reemplazar(data);
  return { ok: true };
}

async function rpc(nombre, args, id) {
  if (sinRed()) return { ok: false, error: MSG_SIN_RED };
  const { error, status } = await supabase.rpc(nombre, args);
  if (error) return { ok: false, error: mensajeError(error, status) };
  await refrescarUno(id);
  return { ok: true };
}

export function solicitarEdicion(id, motivo) {
  const texto = String(motivo || '').trim();
  if (texto.length < 5 || texto.length > 500) return Promise.resolve({ ok: false, error: 'El motivo debe tener entre 5 y 500 caracteres.' });
  return rpc('solicitar_edicion_reporte', { p_id: id, p_motivo: texto }, id);
}
export const aprobarEdicion = (id) => rpc('aprobar_edicion_reporte', { p_id: id }, id);
export const rechazarEdicion = (id) => rpc('rechazar_edicion_reporte', { p_id: id }, id);

export function descartarItem(clave) {
  const item = leerCola().find((i) => i.clave === clave && i.error);
  if (!item) return;
  quitarDeCola(clave);
  if (item.tipo === 'crear') {
    borrarFoto(item.idCliente);
    videosPendientes.delete(item.idCliente);
  }
  emitir();
}

export function reintentarRechazados() {
  const uid = usuarioActual?.id;
  mutarCola((c) => c.map((i) => (i.uid === uid && i.error ? { ...i, error: '' } : i)));
  emitir();
  return sincronizarCola();
}

export const tieneEvidenciaReporte = (r) =>
  Boolean(
    r?.telegramPhotoFileId ||
      r?.telegramVideoFileId ||
      r?.telegram_photo_file_id ||
      r?.telegram_video_file_id ||
      r?.fotoUrl ||
      r?.videoUrl
  );

export async function urlFoto(r) {
  try {
    if (r?.pendienteCreacion) return r.tieneFotoLocal ? (await leerFoto(r.idCliente))?.dataUrl || null : null;
    return null;
  } catch {
    return null;
  }
}

export async function urlVideo() {
  return null;
}

export const etiquetaReporte = (r) => r.codigo || `TMP-${String(r.idCliente || r.id).replace(/^tmp-/, '').slice(0, 8).toUpperCase()}`;

export function calcularKpis(lista) {
  const activos = lista.filter((r) => r.estado !== 'atendido');
  return {
    criticos: activos.filter((r) => r.prioridad === 'rojo').length,
    urgentes: activos.filter((r) => r.prioridad === 'amarillo').length,
    preventivos: activos.filter((r) => r.prioridad === 'verde').length,
    atendidos: lista.filter((r) => r.estado === 'atendido').length,
  };
}

export function ordenarPorGravedad(lista) {
  return [...lista].sort(
    (a, b) =>
      (META_PRIORIDAD[a.prioridad]?.orden ?? 99) - (META_PRIORIDAD[b.prioridad]?.orden ?? 99) ||
      new Date(a.creado) - new Date(b.creado)
  );
}

export const ETIQUETA_ESTADO = { pendiente: 'Pendiente', en_atencion: 'En atención', atendido: 'Atendido' };
export const ETIQUETA_AGUA = {
  patio_calle: 'Patio/calle (< 20 cm)',
  dentro_vivienda: 'Dentro de vivienda (20 cm – 1 m)',
  mayor_1m: 'Inundación severa (> 1 m)',
};
export const ETIQUETA_VIVIENDA = {
  sin_dano: 'Sin daño estructural',
  dano_parcial: 'Daño parcial / enseres perdidos',
  colapso: 'Colapso / pérdida total',
};
export const ETIQUETA_VULNERABLE = {
  mayores: 'Adultos mayores',
  ninos: 'Niños menores de 5 años',
  discapacidad: 'Personas con discapacidad',
  embarazadas: 'Embarazadas',
};
