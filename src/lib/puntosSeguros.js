import { useEffect, useState } from 'react';
import { supabase } from './supabase.js';
import { ALBERGUES } from './config.js';

const CLAVE_CACHE = 'pas.puntos_seguros.cache.v1';
const CLAVE_COLA = 'pas.puntos_seguros.cola.v1';

export const ETIQUETA_TIPO_PUNTO = {
  albergue: 'Albergue temporal',
  acopio: 'Centro de acopio',
  ambos: 'Albergue y centro de acopio',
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
  return ALBERGUES.map((a) => ({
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

function emitir() {
  const remoto = leerJson(CLAVE_CACHE, []);
  const cola = leerJson(CLAVE_COLA, []);
  const reales = [...cola, ...remoto];
  snapshot = reales.length > 0 ? reales : normalizarBase();
  suscriptores.forEach((fn) => fn(snapshot));
}

emitir();

export async function refrescarPuntosSeguros() {
  try {
    const { data, error } = await supabase
      .from('puntos_seguros')
      .select('id, nombre, tipo, canton, sector, lat, lon, capacidad, organizacion, contacto, horario, activo, creado_por, creado_en')
      .eq('activo', true)
      .order('creado_en', { ascending: false });
    if (error) throw error;
    guardarJson(CLAVE_CACHE, Array.isArray(data) ? data : []);
    emitir();
  } catch {
    emitir();
  }
}

export async function sincronizarColaPuntosSeguros() {
  const cola = leerJson(CLAVE_COLA, []);
  if (!Array.isArray(cola) || cola.length === 0) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

  const pendientes = [];
  for (const item of cola) {
    const { tempId, pendienteSync, ...payload } = item;
    const { error } = await supabase.from('puntos_seguros').insert(payload);
    if (error) {
      pendientes.push(item);
    }
  }
  guardarJson(CLAVE_COLA, pendientes);
  await refrescarPuntosSeguros();
}

export async function crearPuntoSeguro(datos, usuario) {
  if (!usuario?.id) throw new Error('Sesión requerida.');
  const registro = {
    nombre: String(datos.nombre || '').trim(),
    tipo: datos.tipo || 'albergue',
    canton: String(datos.canton || '').trim(),
    sector: String(datos.sector || '').trim(),
    lat: Number(datos.lat),
    lon: Number(datos.lon),
    capacidad: datos.capacidad === '' || datos.capacidad == null ? null : Number(datos.capacidad),
    organizacion: String(datos.organizacion || '').trim() || null,
    contacto: String(datos.contacto || '').trim() || null,
    horario: String(datos.horario || '').trim() || null,
    activo: true,
    creado_por: usuario.id,
  };

  if (registro.nombre.length < 3) throw new Error('El nombre debe tener al menos 3 caracteres.');
  if (registro.canton.length < 2) throw new Error('Indica el cantón.');
  if (registro.sector.length < 2) throw new Error('Indica el sector o referencia.');
  if (!Number.isFinite(registro.lat) || !Number.isFinite(registro.lon)) {
    throw new Error('Coordenadas inválidas.');
  }

  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (!offline) {
    const { error } = await supabase.from('puntos_seguros').insert(registro);
    if (!error) {
      await refrescarPuntosSeguros();
      return { ok: true, offline: false };
    }
  }

  const cola = leerJson(CLAVE_COLA, []);
  cola.unshift({
    ...registro,
    id: `local-${Date.now()}`,
    pendienteSync: true,
    creado_en: new Date().toISOString(),
  });
  guardarJson(CLAVE_COLA, cola);
  emitir();
  return { ok: true, offline: true };
}

export async function desactivarPuntoSeguro(id) {
  const cola = leerJson(CLAVE_COLA, []);
  if (String(id).startsWith('local-')) {
    guardarJson(CLAVE_COLA, cola.filter((x) => x.id !== id));
    emitir();
    return;
  }
  const { error } = await supabase.from('puntos_seguros').update({ activo: false }).eq('id', id);
  if (error) throw error;
  await refrescarPuntosSeguros();
}

export function usePuntosSeguros() {
  const [lista, setLista] = useState(snapshot);

  useEffect(() => {
    suscriptores.add(setLista);
    refrescarPuntosSeguros();
    sincronizarColaPuntosSeguros();

    const onOnline = () => sincronizarColaPuntosSeguros();
    window.addEventListener('online', onOnline);
    return () => {
      suscriptores.delete(setLista);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  return lista;
}