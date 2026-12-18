// Expedientes familiares sobre Supabase (public.expedientes_familiares y public.integrantes_familiares)
// con cola offline en localStorage, siguiendo el patrón de reportes.js.
import { useSyncExternalStore } from 'react';
import { supabase } from './supabase.js';

const CLAVE_COLA = 'pas.expedientes.cola.v1'; // NO se borra al cerrar sesión: preserva datos en cola
const MSG_SIN_RED = 'Sin conexión. Inténtalo de nuevo cuando tengas señal.';
const COOLDOWN_RECARGA_MS = 10000;

export const TIPOS_DOCUMENTO = {
  cedula: 'Cédula',
  pasaporte: 'Pasaporte',
  partida_nacimiento: 'Partida de nacimiento',
  carnet_refugiado: 'Carnet de refugio / protección',
  otro: 'Otro documento',
  no_declara: 'No declara / sin documento',
};

export const SEXOS = {
  hombre: 'Hombre',
  mujer: 'Mujer',
  intersexual: 'Intersexual',
  no_declara: 'No declara',
};

export const PARENTESCOS = {
  jefe_hogar: 'Jefe/a de hogar',
  conyuge_pareja: 'Cónyuge / pareja',
  hijo_hija: 'Hijo/a',
  madre_padre: 'Madre / padre',
  hermano_hermana: 'Hermano/a',
  nieto_nieta: 'Nieto/a',
  abuelo_abuela: 'Abuelo/a',
  otro_familiar: 'Otro familiar',
  no_familiar: 'No familiar (conviviente)',
};

export const SITUACIONES_MIGRATORIAS = {
  regular: 'Regular',
  irregular: 'Irregular',
  no_declara: 'No declara',
};

export const MOVILIDADES = {
  autonoma: 'Autónoma (sin asistencia)',
  asistencia_leve: 'Requiere asistencia leve',
  silla_ruedas_camilla: 'Silla de ruedas / camilla',
  postrado: 'Postrado / encamado',
};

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
  if (code === '23505') return 'Ya existe un expediente familiar vinculado a este reporte.';
  if (/row-level security|permission denied/i.test(msg)) return 'No tienes permiso para esta operación.';
  if (code === '23514') return 'Revisa los datos del expediente o de los integrantes.';
  return msg || 'No se pudo completar la operación.';
}

export function calcularEdad(fechaNacimiento) {
  if (!fechaNacimiento) return null;
  const f = new Date(`${String(fechaNacimiento).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(f.getTime())) return null;
  const hoy = new Date();
  let edad = hoy.getFullYear() - f.getFullYear();
  const m = hoy.getMonth() - f.getMonth();
  if (m < 0 || (m === 0 && hoy.getDate() < f.getDate())) edad -= 1;
  return edad >= 0 ? edad : null;
}

const textoLimpio = (v, max) => {
  const t = String(v ?? '').trim().replace(/\s+/g, ' ');
  if (!t) return null;
  return max ? t.slice(0, max) : t;
};

export function normalizarIntegrante(raw, idx = 0) {
  const nombresApellidos = String(raw?.nombresApellidos ?? raw?.nombres_apellidos ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 160);
  const esJefeHogar = Boolean(raw?.esJefeHogar ?? raw?.es_jefe_hogar ?? idx === 0);
  const parentesco = PARENTESCOS[raw?.parentesco]
    ? raw.parentesco
    : esJefeHogar
      ? 'jefe_hogar'
      : 'otro_familiar';
  const tipoDocumento = TIPOS_DOCUMENTO[raw?.tipoDocumento ?? raw?.tipo_documento]
    ? (raw?.tipoDocumento ?? raw?.tipo_documento)
    : 'no_declara';
  const sexo = SEXOS[raw?.sexo] ? raw.sexo : 'no_declara';
  const situacionMigratoria = SITUACIONES_MIGRATORIAS[
    raw?.situacionMigratoria ?? raw?.situacion_migratoria
  ]
    ? (raw?.situacionMigratoria ?? raw?.situacion_migratoria)
    : 'no_declara';
  const movilidad = MOVILIDADES[raw?.movilidad] ? raw.movilidad : 'autonoma';
  const fechaRaw = String(raw?.fechaNacimiento ?? raw?.fecha_nacimiento ?? '').trim();
  const fechaNacimiento = /^\d{4}-\d{2}-\d{2}$/.test(fechaRaw) ? fechaRaw : null;
  const tieneDiscapacidad = Boolean(raw?.tieneDiscapacidad ?? raw?.tiene_discapacidad);

  return {
    id: raw?.id ?? null,
    orden: idx + 1,
    esJefeHogar,
    nombresApellidos,
    tipoDocumento,
    numeroDocumento: textoLimpio(raw?.numeroDocumento ?? raw?.numero_documento, 40),
    fechaNacimiento,
    sexo,
    parentesco,
    nacionalidad: textoLimpio(raw?.nacionalidad, 80) || 'Ecuatoriana',
    situacionMigratoria,
    tieneDiscapacidad,
    detalleDiscapacidad: tieneDiscapacidad
      ? textoLimpio(raw?.detalleDiscapacidad ?? raw?.detalle_discapacidad, 400)
      : null,
    alergias: textoLimpio(raw?.alergias, 400),
    condicionesSalud: textoLimpio(raw?.condicionesSalud ?? raw?.condiciones_salud, 500),
    medicacion: textoLimpio(raw?.medicacion, 400),
    movilidad,
    observaciones: textoLimpio(raw?.observaciones, 500),
  };
}

export function normalizarExpediente(d) {
  const integrantesRaw = Array.isArray(d?.integrantes) ? d.integrantes : [];
  const integrantes = integrantesRaw
    .map((it, i) => normalizarIntegrante(it, i))
    .filter((it) => it.nombresApellidos.length > 0);

  const jefe = integrantes.find((i) => i.esJefeHogar) || integrantes[0] || null;
  const jefeNombresApellidos = String(
    d?.jefeNombresApellidos ?? d?.jefe_nombres_apellidos ?? jefe?.nombresApellidos ?? ''
  )
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 160);

  return {
    reporteId: d?.reporteId ?? d?.reporte_id ?? null,
    reporteIdCliente: d?.reporteIdCliente ?? d?.reporte_id_cliente ?? null,
    jefeNombresApellidos,
    jefeTelefono: textoLimpio(d?.jefeTelefono ?? d?.jefe_telefono, 15),
    emergenciaNombre: textoLimpio(d?.emergenciaNombre ?? d?.emergencia_nombre, 160),
    emergenciaParentesco: textoLimpio(d?.emergenciaParentesco ?? d?.emergencia_parentesco, 60),
    emergenciaTelefono: textoLimpio(d?.emergenciaTelefono ?? d?.emergencia_telefono, 15),
    necesidadesAlimentarias: textoLimpio(
      d?.necesidadesAlimentarias ?? d?.necesidades_alimentarias,
      500
    ),
    necesidadesHigiene: textoLimpio(d?.necesidadesHigiene ?? d?.necesidades_higiene, 500),
    requerimientosMedicos: textoLimpio(
      d?.requerimientosMedicos ?? d?.requerimientos_medicos,
      500
    ),
    necesidadesProteccion: textoLimpio(
      d?.necesidadesProteccion ?? d?.necesidades_proteccion,
      500
    ),
    observaciones: textoLimpio(d?.observaciones, 1000),
    integrantes,
  };
}

export function validarExpediente(datos) {
  const n = normalizarExpediente(datos);
  if (n.jefeNombresApellidos.length < 2) {
    return { error: 'Indica el nombre y apellido del jefe de hogar o responsable de contacto.' };
  }
  if (n.jefeTelefono && !/^[0-9+\s-]{7,15}$/.test(n.jefeTelefono)) {
    return { error: 'El teléfono del jefe de hogar no es válido.' };
  }
  if (n.emergenciaTelefono && !/^[0-9+\s-]{7,15}$/.test(n.emergenciaTelefono)) {
    return { error: 'El teléfono de contacto de emergencia no es válido.' };
  }
  if (n.integrantes.length === 0) {
    return { error: 'Registra al menos un integrante en el núcleo familiar.' };
  }
  for (const it of n.integrantes) {
    if (it.nombresApellidos.length < 2) {
      return { error: `El integrante #${it.orden} requiere nombres y apellidos.` };
    }
  }
  return { datos: n };
}

function aFilaExpediente(n, extra = {}) {
  return {
    jefe_nombres_apellidos: n.jefeNombresApellidos,
    jefe_telefono: n.jefeTelefono,
    emergencia_nombre: n.emergenciaNombre,
    emergencia_parentesco: n.emergenciaParentesco,
    emergencia_telefono: n.emergenciaTelefono,
    necesidades_alimentarias: n.necesidadesAlimentarias,
    necesidades_higiene: n.necesidadesHigiene,
    requerimientos_medicos: n.requerimientosMedicos,
    necesidades_proteccion: n.necesidadesProteccion,
    observaciones: n.observaciones,
    ...extra,
  };
}

function aFilasIntegrantes(expedienteId, integrantes) {
  return (integrantes || []).map((it, idx) => {
    const m = normalizarIntegrante(it, idx);
    return {
      expediente_id: expedienteId,
      orden: m.orden,
      es_jefe_hogar: m.esJefeHogar,
      nombres_apellidos: m.nombresApellidos,
      tipo_documento: m.tipoDocumento,
      numero_documento: m.numeroDocumento,
      fecha_nacimiento: m.fechaNacimiento,
      sexo: m.sexo,
      parentesco: m.parentesco,
      nacionalidad: m.nacionalidad,
      situacion_migratoria: m.situacionMigratoria,
      tiene_discapacidad: m.tieneDiscapacidad,
      detalle_discapacidad: m.detalleDiscapacidad,
      alergias: m.alergias,
      condiciones_salud: m.condicionesSalud,
      medicacion: m.medicacion,
      movilidad: m.movilidad,
      observaciones: m.observaciones,
    };
  });
}

function desdeFila(f) {
  const integrantes = [...(f.integrantes_familiares || [])]
    .sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0) || a.id - b.id)
    .map((i, idx) => normalizarIntegrante(i, idx));

  return {
    id: f.id,
    codigo: f.codigo,
    reporteId: f.reporte_id,
    reporteIdCliente: f.reporte_id_cliente ?? null,
    idCliente: f.id_cliente,
    jefeNombresApellidos: f.jefe_nombres_apellidos,
    jefeTelefono: f.jefe_telefono ?? null,
    emergenciaNombre: f.emergencia_nombre ?? null,
    emergenciaParentesco: f.emergencia_parentesco ?? null,
    emergenciaTelefono: f.emergencia_telefono ?? null,
    necesidadesAlimentarias: f.necesidades_alimentarias ?? null,
    necesidadesHigiene: f.necesidades_higiene ?? null,
    requerimientosMedicos: f.requerimientos_medicos ?? null,
    necesidadesProteccion: f.necesidades_proteccion ?? null,
    observaciones: f.observaciones ?? null,
    integrantes,
    creadoPor: f.creado_por,
    creado: f.creado,
    actualizadoEn: f.actualizado_en,
    sincronizado: true,
    pendienteCreacion: false,
  };
}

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
const marcarError = (clave, error) =>
  mutarCola((c) => c.map((i) => (i.clave === clave ? { ...i, error } : i)));

function itemAExpediente(item) {
  const d = normalizarExpediente(item.datos);
  return {
    id: item.expedienteId ?? `tmp-ef-${item.idCliente}`,
    codigo: item.codigo || `EF-TMP-${String(item.idCliente).slice(0, 6).toUpperCase()}`,
    reporteId: item.reporteId ?? null,
    reporteIdCliente: item.reporteIdCliente ?? null,
    idCliente: item.idCliente,
    ...d,
    creadoPor: item.uid,
    creado: item.ts,
    actualizadoEn: item.ts,
    sincronizado: false,
    pendienteCreacion: item.tipo === 'crear' && !item.expedienteId,
  };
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
let snapEstado = {
  listo: false,
  cargando: false,
  error: '',
  sincronizando: false,
  pendientes: 0,
  rechazadas: 0,
};

function emitir() {
  const uid = usuarioActual?.id;
  const cola = uid ? leerCola().filter((i) => i.uid === uid) : [];
  const activos = cola.filter((i) => !i.error);

  const porCliente = new Map();
  for (const r of servidor) {
    if (r.idCliente) porCliente.set(r.idCliente, r);
  }

  const base = servidor.map((r) => {
    const editPendiente = activos.find(
      (i) => i.tipo === 'editar' && (i.expedienteId === r.id || i.idCliente === r.idCliente)
    );
    return editPendiente ? itemAExpediente({ ...editPendiente, expedienteId: r.id, codigo: r.codigo }) : r;
  });

  const nuevos = activos
    .filter((i) => i.tipo === 'crear' && !porCliente.has(i.idCliente))
    .map(itemAExpediente)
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

export const useExpedientes = () =>
  useSyncExternalStore(suscribir, () => snapLista, () => snapLista);
export const useEstadoExpedientes = () =>
  useSyncExternalStore(suscribir, () => snapEstado, () => snapEstado);
export const useColaExpedientes = () =>
  useSyncExternalStore(suscribir, () => snapCola, () => snapCola);

export function buscarExpedientePorReporte(reporte) {
  if (!reporte) return null;
  return (
    snapLista.find(
      (e) =>
        (reporte.id && e.reporteId === reporte.id) ||
        (reporte.idCliente && e.reporteIdCliente === reporte.idCliente)
    ) || null
  );
}

function reemplazarExpediente(exp) {
  servidor = servidor.some((x) => x.id === exp.id)
    ? servidor.map((x) => (x.id === exp.id ? exp : x))
    : [exp, ...servidor];
  emitir();
}

export async function refrescarExpediente(id) {
  if (!id || sinRed()) return null;
  const { data, error } = await supabase
    .from('expedientes_familiares')
    .select('*, integrantes_familiares(*)')
    .eq('id', id)
    .maybeSingle();
  if (!error && data) {
    const exp = desdeFila(data);
    reemplazarExpediente(exp);
    return exp;
  }
  return null;
}

export async function recargarExpedientes({ forzar = false } = {}) {
  if (!usuarioActual || sinRed()) return;
  if (recargaEnCurso) return recargaEnCurso;

  const ahora = Date.now();
  if (!forzar && listo && ahora - ultimaRecargaTs < COOLDOWN_RECARGA_MS) return;

  const uid = usuarioActual.id;
  recargaEnCurso = (async () => {
    if (!listo) {
      cargando = true;
      emitir();
    }
    const { data, error, status } = await supabase
      .from('expedientes_familiares')
      .select('*, integrantes_familiares(*)')
      .order('creado', { ascending: false });

    if (usuarioActual?.id !== uid) return;
    cargando = false;
    ultimaRecargaTs = Date.now();
    const nuevoError = error ? mensajeError(error, status) : '';
    const nuevos = error ? servidor : (data || []).map(desdeFila);
    const cambio =
      !listo || errorCarga !== nuevoError || JSON.stringify(nuevos) !== JSON.stringify(servidor);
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

async function resolverReporteId(item) {
  if (item.reporteId && !String(item.reporteId).startsWith('tmp-')) {
    return item.reporteId;
  }
  if (!item.reporteIdCliente) return null;
  const { data, error } = await supabase
    .from('reportes')
    .select('id')
    .eq('id_cliente', item.reporteIdCliente)
    .maybeSingle();
  if (error || !data?.id) return null;
  return data.id;
}

async function guardarIntegrantesEnServidor(expedienteId, integrantes) {
  const { error: errDel, status: stDel } = await supabase
    .from('integrantes_familiares')
    .delete()
    .eq('expediente_id', expedienteId);
  if (errDel) return { error: errDel, status: stDel };

  const filas = aFilasIntegrantes(expedienteId, integrantes);
  if (filas.length === 0) return { error: null, status: 200 };

  const { error: errIns, status: stIns } = await supabase
    .from('integrantes_familiares')
    .insert(filas);
  return { error: errIns, status: stIns };
}

async function enviarItem(item, uid) {
  const n = normalizarExpediente(item.datos);

  if (item.tipo === 'crear') {
    const reporteIdReal = await resolverReporteId(item);
    if (!reporteIdReal) {
      // El reporte padre aún no se sincroniza; reintentar en el siguiente ciclo
      return { error: { message: 'Reporte padre pendiente' }, status: 0 };
    }

    const fila = aFilaExpediente(n, {
      reporte_id: reporteIdReal,
      reporte_id_cliente: item.reporteIdCliente || null,
      id_cliente: item.idCliente,
      creado_por: uid,
      creado: item.ts,
    });

    let { data, error, status } = await supabase
      .from('expedientes_familiares')
      .insert(fila)
      .select('*, integrantes_familiares(*)')
      .single();

    if (error?.code === '23505') {
      const previo = await supabase
        .from('expedientes_familiares')
        .select('*, integrantes_familiares(*)')
        .eq('id_cliente', item.idCliente)
        .maybeSingle();
      if (previo.data) {
        data = previo.data;
        error = null;
      }
    }

    if (error) return { error, status };

    const resItems = await guardarIntegrantesEnServidor(data.id, n.integrantes);
    if (resItems.error) return resItems;

    const actualizado = await refrescarExpediente(data.id);
    return { data: actualizado || desdeFila(data), error: null, status: 200 };
  }

  // item.tipo === 'editar'
  let expedienteIdReal = item.expedienteId;
  if (!expedienteIdReal && item.idCliente) {
    const { data: prev } = await supabase
      .from('expedientes_familiares')
      .select('id')
      .eq('id_cliente', item.idCliente)
      .maybeSingle();
    expedienteIdReal = prev?.id || null;
  }
  if (!expedienteIdReal) {
    return { error: { message: 'Expediente aún no sincronizado' }, status: 0 };
  }

  const { error: errUpd, status: stUpd } = await supabase
    .from('expedientes_familiares')
    .update(aFilaExpediente(n))
    .eq('id', expedienteIdReal);

  if (errUpd) return { error: errUpd, status: stUpd };

  const resItems = await guardarIntegrantesEnServidor(expedienteIdReal, n.integrantes);
  if (resItems.error) return resItems;

  const actualizado = await refrescarExpediente(expedienteIdReal);
  return { data: actualizado, error: null, status: 200 };
}

export async function sincronizarColaExpedientes() {
  if (!usuarioActual || sincronizando || sinRed()) return;
  if (!leerCola().some((i) => i.uid === usuarioActual.id && !i.error)) return;

  sincronizando = true;
  emitir();
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data?.user || data.user.id !== usuarioActual.id) return;
    const uid = data.user.id;
    const { data: perfil } = await supabase
      .from('perfiles')
      .select('activo')
      .eq('id', uid)
      .maybeSingle();
    if (perfil?.activo !== true) return;

    for (let pasos = 0; pasos < 300; pasos += 1) {
      const item = leerCola().find((i) => i.uid === uid && !i.error);
      if (!item) break;
      const res = await enviarItem(item, uid);
      if (res.error) {
        if (clasificar(res.error, res.status) !== 'rechazo') break;
        marcarError(item.clave, mensajeError(res.error, res.status));
      } else {
        quitarDeCola(item.clave);
        if (res.data) reemplazarExpediente(res.data);
      }
    }
  } finally {
    sincronizando = false;
    emitir();
  }
}

async function sincronizarYEsperar() {
  for (let n = 0; n < 50 && sincronizando; n += 1) {
    await new Promise((r) => setTimeout(r, 200));
  }
  await sincronizarColaExpedientes();
}

export function fijarUsuarioExpedientes(u) {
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
    recargarExpedientes({ forzar: true });
    sincronizarColaExpedientes();
  }
}

export function iniciarSincronizacionExpedientes(u) {
  fijarUsuarioExpedientes(u);
  if (!u || typeof window === 'undefined') return () => {};
  const ciclo = () => {
    sincronizarColaExpedientes();
    recargarExpedientes();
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

export async function guardarExpediente(usuario, reporte, datos, existente = null) {
  const uid = usuario?.id;
  if (!uid) return { ok: false, error: 'Sesión no válida. Inicia sesión de nuevo.' };

  const validado = validarExpediente(datos);
  if (validado.error) return { ok: false, error: validado.error };

  const datosLimpios = {
    ...validado.datos,
    reporteId: reporte?.id && !String(reporte.id).startsWith('tmp-') ? reporte.id : existente?.reporteId ?? null,
    reporteIdCliente: reporte?.idCliente ?? existente?.reporteIdCliente ?? null,
  };

  if (existente?.pendienteCreacion) {
    mutarCola((c) =>
      c.map((i) =>
        i.clave === existente.idCliente ? { ...i, datos: datosLimpios, error: '' } : i
      )
    );
    emitir();
    await sincronizarYEsperar();
    const item = leerCola().find((i) => i.clave === existente.idCliente);
    if (!item) {
      return {
        ok: true,
        estado: 'sincronizado',
        expediente: servidor.find((x) => x.idCliente === existente.idCliente),
      };
    }
    if (item.error) return { ok: false, estado: 'rechazado', error: item.error };
    return { ok: true, estado: 'en_cola', expediente: itemAExpediente(item) };
  }

  if (existente?.id && !String(existente.id).startsWith('tmp-')) {
    const prev = leerCola().find(
      (i) => i.tipo === 'editar' && i.uid === uid && i.expedienteId === existente.id && !i.error
    );
    const clave = prev ? prev.clave : uuid();
    mutarCola((c) =>
      prev
        ? c.map((i) => (i.clave === clave ? { ...i, datos: datosLimpios, error: '' } : i))
        : [
            ...c,
            {
              clave,
              tipo: 'editar',
              uid,
              expedienteId: existente.id,
              codigo: existente.codigo,
              idCliente: existente.idCliente,
              datos: datosLimpios,
              ts: new Date().toISOString(),
              error: '',
            },
          ]
    );
    emitir();
    await sincronizarYEsperar();
    const item = leerCola().find((i) => i.clave === clave);
    if (!item) {
      return {
        ok: true,
        estado: 'sincronizado',
        expediente: servidor.find((x) => x.id === existente.id) || { ...existente, ...datosLimpios },
      };
    }
    if (item.error) return { ok: false, estado: 'rechazado', error: item.error };
    return { ok: true, estado: 'en_cola', expediente: itemAExpediente(item) };
  }

  // Crear nuevo expediente
  const idCliente = uuid();
  const ts = new Date().toISOString();
  mutarCola((c) => [
    ...c,
    {
      clave: idCliente,
      tipo: 'crear',
      uid,
      idCliente,
      reporteId: datosLimpios.reporteId,
      reporteIdCliente: datosLimpios.reporteIdCliente,
      datos: datosLimpios,
      ts,
      error: '',
    },
  ]);
  emitir();
  await sincronizarYEsperar();

  const item = leerCola().find((i) => i.clave === idCliente);
  if (!item) {
    return {
      ok: true,
      estado: 'sincronizado',
      expediente: servidor.find((x) => x.idCliente === idCliente),
    };
  }
  if (item.error) return { ok: false, estado: 'rechazado', error: item.error };
  return { ok: true, estado: 'en_cola', expediente: itemAExpediente(item) };
}

export async function eliminarExpediente(expediente) {
  if (!expediente) return { ok: false, error: 'Expediente no válido.' };

  if (expediente.pendienteCreacion || String(expediente.id || '').startsWith('tmp-')) {
    quitarDeCola(expediente.idCliente);
    emitir();
    return { ok: true };
  }

  if (sinRed()) return { ok: false, error: MSG_SIN_RED };

  const { data, error, status } = await supabase
    .from('expedientes_familiares')
    .delete()
    .eq('id', expediente.id)
    .select('id');

  if (error) return { ok: false, error: mensajeError(error, status) };
  if (!data || data.length === 0) {
    return { ok: false, error: 'No se pudo eliminar el expediente (revisa permisos).' };
  }

  servidor = servidor.filter((x) => x.id !== expediente.id);
  mutarCola((c) => c.filter((i) => i.expedienteId !== expediente.id));
  emitir();
  return { ok: true };
}
