import { useEffect, useState } from 'react';
import { supabase } from './supabase.js';
import { ALBERGUES } from './config.js';

const CLAVE_CACHE = 'pas.puntos_seguros.cache.v1';
const CLAVE_COLA = 'pas.puntos_seguros.cola.v1';

export const ETIQUETA_TIPO_PUNTO = {
  albergue: 'Albergue temporal',
  acopio: 'Centro de acopio',
  ambos: 'Albergue y centro de acopio',
  brigada_medica: 'Brigada médica',
  entrega_insumos: 'Entrega de alimentos y medicinas',
};

function leerJson(clave, defecto) {
  try {
    const raw = localStorage.getItem(clave);
    return raw ? JSON.parse(raw) : defecto;
  } catch {
    return defecto;
  }
}

function guardarJson(clave, valor) {
  try {
    localStorage.setItem(clave, JSON.stringify(valor));
  } catch {
    /* ignora */
  }
}

function normalizarBase() {
  return (Array.isArray(ALBERGUES) ? ALBERGUES : []).map((a) => ({
    id: a.id,
    nombre: a.nombre,
    tipo: 'albergue',
    canton: 'Guayas',
    sector: 'Referencia base',
    lat: a.lat,
    lon: a.lon,
    capacidad: a.capacidad ?? null,
    organizacion: 'Red referencial PAS',
    contacto: '',
    horario: '24 horas',
    activo: true,
    esDemo: true,
  }));
}

let suscriptores = new Set();
let snapshot = [];
let ultimoError = null;

function emitir(errorMsg = null) {
  ultimoError = errorMsg;
  const remoto = leerJson(CLAVE_CACHE, []);
  const cola = leerJson(CLAVE_COLA, []);
  const reales = [...cola, ...remoto];
  snapshot = reales.length > 0 ? reales : normalizarBase();
  suscriptores.forEach((fn) => fn(snapshot, ultimoError));
}

emitir();

function validarYNormalizar(datos, usuario) {
  if (!usuario?.id) throw new Error('Sesión requerida para guardar puntos seguros.');

  const nombre = String(datos.nombre || '').trim();
  const tiposValidos = ['albergue', 'acopio', 'ambos', 'brigada_medica', 'entrega_insumos'];
  const tipo = tiposValidos.includes(datos.tipo) ? datos.tipo : 'albergue';
  const canton = String(datos.canton || '').trim();
  const sector = String(datos.sector || '').trim();
  const lat = Number(datos.lat);
  const lon = Number(datos.lon);
  const capacidadRaw = datos.capacidad === '' || datos.capacidad == null ? null : Number(datos.capacidad);
  const organizacion = String(datos.organizacion || '').trim() || null;
  const contacto = String(datos.contacto || '').trim() || null;
  const horario = String(datos.horario || '').trim() || null;

  if (nombre.length < 3 || nombre.length > 120) {
    throw new Error('El nombre debe tener entre 3 y 120 caracteres.');
  }
  if (canton.length < 2 || canton.length > 60) {
    throw new Error('El cantón debe tener entre 2 y 60 caracteres.');
  }
  if (sector.length < 2 || sector.length > 120) {
    throw new Error('El sector o dirección debe tener entre 2 y 120 caracteres.');
  }
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new Error('Latitud inválida (debe estar entre -90 y 90).');
  }
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
    throw new Error('Longitud inválida (debe estar entre -180 y 180).');
  }
  if (capacidadRaw !== null && (!Number.isInteger(capacidadRaw) || capacidadRaw < 0 || capacidadRaw > 50000)) {
    throw new Error('La capacidad debe ser un número entero entre 0 y 50000.');
  }
  if (organizacion && organizacion.length > 120) {
    throw new Error('La organización no puede superar los 120 caracteres.');
  }
  if (contacto && contacto.length > 120) {
    throw new Error('El contacto no puede superar los 120 caracteres.');
  }
  if (horario && horario.length > 120) {
    throw new Error('El horario no puede superar los 120 caracteres.');
  }

  return {
    nombre,
    tipo,
    canton,
    sector,
    lat,
    lon,
    capacidad: capacidadRaw,
    organizacion,
    contacto,
    horario,
    activo: datos.activo !== false,
    creado_por: usuario.id,
  };
}

export async function refrescarPuntosSeguros() {
  try {
    const { data, error } = await supabase
      .from('puntos_seguros')
      .select('id, nombre, tipo, canton, sector, lat, lon, capacidad, organizacion, contacto, horario, activo, creado_por, creado_en')
      .eq('activo', true)
      .order('creado_en', { ascending: false });

    if (error) throw error;
    guardarJson(CLAVE_CACHE, Array.isArray(data) ? data : []);
    emitir(null);
  } catch (err) {
    emitir(err?.message || 'No se pudieron cargar los puntos seguros desde Supabase.');
  }
}

export async function sincronizarColaPuntosSeguros() {
  const cola = leerJson(CLAVE_COLA, []);
  if (!Array.isArray(cola) || cola.length === 0) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

  const pendientes = [];
  let ultimoFallo = null;

  for (const item of cola) {
    const { id: _localId, pendienteSync: _ps, ...payload } = item;
    const { error } = await supabase.from('puntos_seguros').insert(payload);
    if (error) {
      ultimoFallo = error.message;
      pendientes.push(item);
    }
  }

  guardarJson(CLAVE_COLA, pendientes);
  await refrescarPuntosSeguros();
  if (ultimoFallo) {
    emitir(`Error al sincronizar cola: ${ultimoFallo}`);
  }
}

export async function crearPuntoSeguro(datos, usuario) {
  const registro = validarYNormalizar(datos, usuario);
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;

  if (!offline) {
    const { data, error } = await supabase
      .from('puntos_seguros')
      .insert(registro)
      .select('id, nombre, tipo, canton, sector, lat, lon, capacidad, organizacion, contacto, horario, activo, creado_por, creado_en')
      .single();

    if (!error && data) {
      const cacheActual = leerJson(CLAVE_CACHE, []).filter((x) => x.id !== data.id);
      guardarJson(CLAVE_CACHE, [data, ...cacheActual]);
      emitir(null);
      await refrescarPuntosSeguros();
      return { ok: true, offline: false, data };
    }

    if (error) {
      const msg = error.message || 'Error al guardar en Supabase.';
      const esRed = /fetch|network|failed to fetch|offline/i.test(msg);
      if (!esRed) {
        throw new Error(`No se guardó en Supabase: ${msg}`);
      }
    }
  }

  const cola = leerJson(CLAVE_COLA, []);
  const itemLocal = {
    ...registro,
    id: `local-${Date.now()}`,
    pendienteSync: true,
    creado_en: new Date().toISOString(),
  };
  cola.unshift(itemLocal);
  guardarJson(CLAVE_COLA, cola);
  emitir(null);
  return { ok: true, offline: true, data: itemLocal };
}

export async function actualizarPuntoSeguro(id, datos, usuario) {
  if (!id) throw new Error('ID de punto seguro inválido.');
  if (String(id).startsWith('local-')) {
    const validado = validarYNormalizar(datos, usuario);
    const cola = leerJson(CLAVE_COLA, []);
    const actualizada = cola.map((item) =>
      item.id === id ? { ...item, ...validado } : item
    );
    guardarJson(CLAVE_COLA, actualizada);
    emitir(null);
    return { ok: true, offline: true };
  }

  const validado = validarYNormalizar(datos, usuario);
  const { creado_por: _cp, ...cambios } = validado;

  const { data, error } = await supabase
    .from('puntos_seguros')
    .update(cambios)
    .eq('id', id)
    .select('id, nombre, tipo, canton, sector, lat, lon, capacidad, organizacion, contacto, horario, activo, creado_por, creado_en')
    .single();

  if (error) {
    throw new Error(`No se pudo actualizar: ${error.message}`);
  }

  const cacheActual = leerJson(CLAVE_CACHE, []);
  const nuevaCache = cacheActual.some((x) => x.id === id)
    ? cacheActual.map((x) => (x.id === id ? data : x))
    : [data, ...cacheActual];
  guardarJson(CLAVE_CACHE, nuevaCache);
  emitir(null);
  await refrescarPuntosSeguros();
  return { ok: true, offline: false, data };
}

export async function desactivarPuntoSeguro(id) {
  if (String(id).startsWith('local-')) {
    const cola = leerJson(CLAVE_COLA, []);
    guardarJson(CLAVE_COLA, cola.filter((x) => x.id !== id));
    emitir(null);
    return;
  }

  const { error } = await supabase
    .from('puntos_seguros')
    .update({ activo: false })
    .eq('id', id);

  if (error) {
    throw new Error(`No se pudo cerrar el punto: ${error.message}`);
  }

  const cacheActual = leerJson(CLAVE_CACHE, []).filter((x) => x.id !== id);
  guardarJson(CLAVE_CACHE, cacheActual);
  emitir(null);
  await refrescarPuntosSeguros();
}

export async function eliminarPuntoSeguro(id) {
  if (String(id).startsWith('local-')) {
    const cola = leerJson(CLAVE_COLA, []);
    guardarJson(CLAVE_COLA, cola.filter((x) => x.id !== id));
    emitir(null);
    return;
  }

  const { data, error } = await supabase
    .from('puntos_seguros')
    .delete()
    .eq('id', id)
    .select('id');

  if (error) {
    throw new Error(`No se pudo eliminar: ${error.message}`);
  }
  if (!data || data.length === 0) {
    throw new Error('No se eliminó ningún registro (revisa la política RLS de DELETE en Supabase).');
  }

  const cacheActual = leerJson(CLAVE_CACHE, []).filter((x) => x.id !== id);
  guardarJson(CLAVE_CACHE, cacheActual);
  emitir(null);
  await refrescarPuntosSeguros();
}

export function usePuntosSeguros() {
  const [estado, setEstado] = useState({ lista: snapshot, error: ultimoError });

  useEffect(() => {
    const listener = (lista, error) => setEstado({ lista, error });
    suscriptores.add(listener);
    refrescarPuntosSeguros();
    sincronizarColaPuntosSeguros();

    const onOnline = () => sincronizarColaPuntosSeguros();
    window.addEventListener('online', onOnline);
    return () => {
      suscriptores.delete(listener);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  return estado.lista;
}