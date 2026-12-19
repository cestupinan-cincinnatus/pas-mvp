import { useEffect, useState } from 'react';
import { supabase } from './supabase.js';

const CLAVE_CACHE_PRE_ALERTAS = 'pas.pre_alertas.cache.v1';

export const ETIQUETA_ESTADO_PRE_ALERTA = {
  pendiente_revision: 'Pendiente de revisión',
  en_triaje: 'En verificación',
  confirmada: 'Confirmada como reporte',
  descartada: 'Descartada',
};

// Por privacidad de datos de contacto, no se persiste caché en localStorage.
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

export function puedeRevertirPreAlerta(item, usuario) {
  if (!item || item.estado !== 'descartada' || !usuario?.id) {
    return false;
  }
  return usuario.rol === 'admin' || item.revisado_por === usuario.id;
}

export function limpiarPreAlertas() {
  emitir([]);
}

export async function cargarPreAlertas({ incluirCerradas = true } = {}) {
  try {
    let query = supabase
      .from('pre_alertas')
      .select(
        'id, id_cliente, codigo, origen, telegram_chat_id, telegram_message_id, telegram_usuario, canton, parroquia, sector, referencia, lat, lon, nombres, cedula, contacto, telefono, personas_estimadas, nivel_agua_estimado, estado_vivienda_estimado, personas_atrapadas, vulnerables_estimados, tipo_inmueble, tiene_mascotas, relato, foto_url, photo_file_id, video_file_id, prioridad_sugerida, estado, motivo_descarte, revisado_por, revisado_en, reporte_id, creado'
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

export async function revertirPreAlertaAPendiente(id, usuario = null, itemActual = null) {
  if (!usuario?.id) {
    throw new Error('Debes tener una sesión activa para restablecer una pre-alerta.');
  }

  const registro = itemActual || snapshot.find((x) => x.id === id) || null;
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

export async function eliminarPreAlerta(id) {
  const { data, error } = await supabase
    .from('pre_alertas')
    .delete()
    .eq('id', id)
    .eq('estado', 'descartada')
    .select('id');

  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error('Solo se pueden eliminar pre-alertas descartadas (o sin permiso).');
  }
  await cargarPreAlertas({ incluirCerradas: true });
  return true;
}

export async function confirmarPreAlertaComoReporte(preAlerta, datosTriaje, usuario) {
  if (!usuario?.id) {
    throw new Error('Debes tener una sesión activa para confirmar una pre-alerta.');
  }

  const idCliente =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `pre-${preAlerta.id}-${Date.now()}`;

  const parroquiaResuelta =
    String(datosTriaje?.parroquia ?? preAlerta?.parroquia ?? '')
      .trim()
      .slice(0, 80) || null;

  const sectorLimpio = String(datosTriaje.sector || preAlerta.sector || '').trim();
  const sectorConParroquia =
    parroquiaResuelta && !sectorLimpio.startsWith(`${parroquiaResuelta} · `)
      ? `${parroquiaResuelta} · ${sectorLimpio}`
      : sectorLimpio;

  const nuevoReporte = {
    canton: String(datosTriaje.canton || preAlerta.canton || 'Guayaquil').trim(),
    parroquia: parroquiaResuelta,
    sector: sectorConParroquia,
    lat: Number(datosTriaje.lat ?? preAlerta.lat),
    lon: Number(datosTriaje.lon ?? preAlerta.lon),
    contacto: String(datosTriaje.contacto || preAlerta.contacto || 'Vecino Telegram').trim(),
    telefono: String(datosTriaje.telefono || preAlerta.telefono || 'Sin teléfono').trim(),
    personas: Math.max(1, Number(datosTriaje.personas ?? preAlerta.personas_estimadas ?? 1)),
    nivel_agua: datosTriaje.nivel_agua || preAlerta.nivel_agua_estimado || 'patio_calle',
    estado_vivienda: datosTriaje.estado_vivienda || preAlerta.estado_vivienda_estimado || 'sin_dano',
    personas_atrapadas: Boolean(datosTriaje.personas_atrapadas),
    vulnerables: Array.isArray(datosTriaje.vulnerables) ? datosTriaje.vulnerables : [],
    observaciones: datosTriaje.observaciones
      ? String(datosTriaje.observaciones).trim().slice(0, 500)
      : preAlerta.relato
        ? `Pre-alerta Telegram: ${String(preAlerta.relato).slice(0, 440)}`
        : null,
    estado: 'pendiente',
    foto_url: preAlerta.foto_url || null,
    telegram_photo_file_id: preAlerta.photo_file_id || null,
    telegram_video_file_id: preAlerta.video_file_id || null,
    telegram_message_id: preAlerta.telegram_message_id ?? null,
    creado_por: usuario.id,
    id_cliente: idCliente,
  };

  const { data: reporteCreado, error: errReporte } = await supabase
    .from('reportes')
    .insert(nuevoReporte)
    .select()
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
