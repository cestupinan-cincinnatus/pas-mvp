import { useEffect, useState } from 'react';
import { supabase } from './supabase.js';

const CLAVE_CACHE_PRE_ALERTAS = 'pas.pre_alertas.cache.v1';

export const ETIQUETA_ESTADO_PRE_ALERTA = {
  pendiente_revision: 'Pendiente de revisión',
  en_triaje: 'En triaje',
  confirmada: 'Confirmada',
  descartada: 'Descartada',
};

// Las pre-alertas traen datos personales (cédula, teléfono): NO se guardan en el navegador.
try {
  localStorage.removeItem(CLAVE_CACHE_PRE_ALERTAS);
} catch {
  /* sin acceso a localStorage */
}

let suscriptores = new Set();
let snapshot = [];

function emitir(nuevaLista) {
  snapshot = Array.isArray(nuevaLista) ? nuevaLista : [];
  suscriptores.forEach((fn) => fn(snapshot));
}

export function puedeRevertirPreAlerta(preAlerta, usuario) {
  if (!preAlerta || preAlerta.estado !== 'descartada' || !usuario?.id) {
    return false;
  }
  return usuario.rol === 'admin' || preAlerta.revisado_por === usuario.id;
}

/** Llamar al cerrar sesión para no dejar datos personales en memoria. */
export function limpiarPreAlertas() {
  emitir([]);
}

export async function cargarPreAlertas({ incluirCerradas = true } = {}) {
  try {
    let query = supabase
      .from('pre_alertas')
      .select(
        'id, id_cliente, codigo, telegram_chat_id, telegram_message_id, telegram_usuario, canton, sector, referencia, lat, lon, contacto, telefono, relato, foto_url, personas_estimadas, nivel_agua_estimado, estado_vivienda_estimado, personas_atrapadas, vulnerables_estimados, prioridad_sugerida, estado, motivo_descarte, revisado_por, revisado_en, reporte_id, creado, nombres, cedula, tipo_inmueble, tiene_mascotas, tiene_vulnerables, photo_file_id, video_file_id'
      )
      .order('creado', { ascending: false });

    if (!incluirCerradas) {
      query = query.in('estado', ['pendiente_revision', 'en_triaje']);
    }

    const { data, error } = await query;
    if (error) throw error;
    emitir(data || []);
    return data || [];
  } catch (err) {
    console.error('Error al cargar pre_alertas:', err);
    return snapshot;
  }
}

export async function pasarPreAlertaATriaje(id, usuario = null) {
  const payload = {
    estado: 'en_triaje',
    revisado_por: usuario?.id ?? null,
    revisado_en: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from('pre_alertas')
    .update(payload)
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  await cargarPreAlertas({ incluirCerradas: true });
  return data;
}

export async function descartarPreAlerta(id, motivo, usuario = null) {
  const limpio = String(motivo || '').trim();
  if (limpio.length < 3) {
    throw new Error('Escribe un motivo de descarte de al menos 3 caracteres.');
  }

  const payload = {
    estado: 'descartada',
    motivo_descarte: limpio,
    revisado_por: usuario?.id ?? null,
    revisado_en: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from('pre_alertas')
    .update(payload)
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  await cargarPreAlertas({ incluirCerradas: true });
  return data;
}

/** Revierte una pre-alerta descartada a pendiente_revision (solo admin o quien la descartó). */
export async function revertirPreAlertaAPendiente(id, usuario = null, preAlertaActual = null) {
  if (!usuario?.id) {
    throw new Error('Debes tener una sesión activa para restablecer una pre-alerta.');
  }

  const registro = preAlertaActual || snapshot.find((x) => x.id === id) || null;
  if (registro && !puedeRevertirPreAlerta(registro, usuario)) {
    throw new Error(
      'Solo el administrador o el operador que descartó esta pre-alerta puede restablecerla.'
    );
  }

  let query = supabase
    .from('pre_alertas')
    .update({
      estado: 'pendiente_revision',
      motivo_descarte: null,
      revisado_por: null,
      revisado_en: null,
    })
    .eq('id', id)
    .eq('estado', 'descartada');

  if (usuario.rol !== 'admin') {
    query = query.eq('revisado_por', usuario.id);
  }

  const { data, error } = await query.select().single();

  if (error) throw error;
  await cargarPreAlertas({ incluirCerradas: true });
  return data;
}

/** Borra definitivamente una pre-alerta falsa (no se permite si ya fue confirmada). */
export async function eliminarPreAlerta(id) {
  const { data, error } = await supabase.from('pre_alertas').delete().eq('id', id).select('id');
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error('No se pudo eliminar (¿ya fue confirmada o no tienes permiso?).');
  }
  await cargarPreAlertas({ incluirCerradas: true });
  return true;
}

/**
 * Promueve una pre-alerta validada a reporte oficial en public.reportes
 * y vincula el reporte_id resultante en public.pre_alertas.
 */
export async function confirmarPreAlertaComoReporte(preAlerta, datosTriaje, usuario) {
  if (!usuario?.id) {
    throw new Error('Debes tener una sesión activa para confirmar pre-alertas.');
  }

  const personas = Number(datosTriaje.personas ?? preAlerta.personas_estimadas ?? 1);
  if (!Number.isInteger(personas) || personas < 1) {
    throw new Error('La cantidad de personas debe ser un número entero mayor o igual a 1.');
  }

  const nuevoReporte = {
    canton: String(datosTriaje.canton ?? preAlerta.canton ?? '').trim(),
    sector: String(datosTriaje.sector ?? preAlerta.sector ?? '').trim(),
    lat: Number(datosTriaje.lat ?? preAlerta.lat),
    lon: Number(datosTriaje.lon ?? preAlerta.lon),
    contacto: String(
      datosTriaje.contacto ?? preAlerta.contacto ?? preAlerta.telegram_usuario ?? 'Vecino Telegram'
    ).trim(),
    telefono: String(datosTriaje.telefono ?? preAlerta.telefono ?? 'Sin teléfono').trim(),
    personas,
    nivel_agua: datosTriaje.nivel_agua ?? preAlerta.nivel_agua_estimado ?? 'patio_calle',
    estado_vivienda: datosTriaje.estado_vivienda ?? preAlerta.estado_vivienda_estimado ?? 'sin_dano',
    personas_atrapadas: Boolean(datosTriaje.personas_atrapadas ?? preAlerta.personas_atrapadas ?? false),
    vulnerables: Array.isArray(datosTriaje.vulnerables)
      ? datosTriaje.vulnerables
      : preAlerta.vulnerables_estimados || [],
    prioridad: datosTriaje.prioridad ?? preAlerta.prioridad_sugerida ?? 'amarillo',
    estado: 'pendiente',
    foto_url: null,
    observaciones:
      typeof datosTriaje.observaciones === 'string' && datosTriaje.observaciones.trim()
        ? datosTriaje.observaciones.trim().slice(0, 500)
        : null,
    tipo_inmueble: preAlerta.tipo_inmueble || null,
    tiene_mascotas: preAlerta.tiene_mascotas === true,
    creado_por: usuario.id,
  };

  if (!nuevoReporte.canton || !nuevoReporte.sector) {
    throw new Error('Cantón y sector son obligatorios para generar el reporte oficial.');
  }

  const { data: reporteCreado, error: errReporte } = await supabase
    .from('reportes')
    .insert(nuevoReporte)
    .select('id, codigo')
    .single();

  if (errReporte) throw errReporte;

  const { data: preActualizada, error: errPre } = await supabase
    .from('pre_alertas')
    .update({
      estado: 'confirmada',
      reporte_id: reporteCreado.id,
      revisado_por: usuario.id,
      revisado_en: new Date().toISOString(),
    })
    .eq('id', preAlerta.id)
    .select()
    .single();

  if (errPre) throw errPre;

  await cargarPreAlertas({ incluirCerradas: true });
  return { reporte: reporteCreado, preAlerta: preActualizada };
}

export function usePreAlertas({ incluirCerradas = true } = {}) {
  const [lista, setLista] = useState(snapshot);

  useEffect(() => {
    suscriptores.add(setLista);
    cargarPreAlertas({ incluirCerradas });

    const onOnline = () => cargarPreAlertas({ incluirCerradas });
    window.addEventListener('online', onOnline);

    return () => {
      suscriptores.delete(setLista);
      window.removeEventListener('online', onOnline);
    };
  }, [incluirCerradas]);

  return lista;
}