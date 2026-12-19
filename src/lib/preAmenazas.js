import { useEffect, useState } from 'react';
import { supabase } from './supabase.js';

const CLAVE_CACHE_PRE_AMENAZAS = 'pas.pre_amenazas.cache.v1';

export const ETIQUETA_ESTADO_PRE_AMENAZA = {
  pendiente_revision: 'Pendiente de revisión',
  en_triaje: 'En verificación',
  confirmada: 'Confirmada',
  resuelta: 'Resuelta',
  descartada: 'Descartada',
};

export const MOTIVOS_RESOLUCION_AMENAZA = [
  'Peligro retirado y vía despejada',
  'Atendido por empresa eléctrica / servicios básicos',
  'Drenaje / alcantarillado habilitado',
  'Zona señalizada y controlada',
];

export const ETIQUETA_NIVEL_RIESGO = {
  bajo: 'Bajo',
  medio: 'Medio',
  alto: 'Alto',
  critico: 'Crítico',
};

export const EJEMPLOS_AFECTACION_AMENAZA = [
  'Poste de luz caído',
  'Cable eléctrico suelto / caído',
  'Explosión o chispas en transformador',
  'Hueco / socavón en la vía',
  'Árbol o escombros bloqueando vía',
];

// Por privacidad de datos de contacto, no se persiste caché en localStorage.
try {
  localStorage.removeItem(CLAVE_CACHE_PRE_AMENAZAS);
} catch {
  /* sin acceso a localStorage */
}

let suscriptores = new Set();
let snapshot = [];

function emitir(nuevaLista) {
  snapshot = Array.isArray(nuevaLista) ? nuevaLista : [];
  suscriptores.forEach((fn) => fn(snapshot));
}

export function codigoPreAmenaza(item) {
  if (!item) return 'AMN-0000';
  return item.codigo || `AMN-${String(item.id).padStart(4, '0')}`;
}

export function puedeRevertirPreAmenaza(item, usuario) {
  if (!item || item.estado !== 'descartada' || !usuario?.id) {
    return false;
  }
  return usuario.rol === 'admin' || item.revisado_por === usuario.id;
}

export function limpiarPreAmenazas() {
  emitir([]);
}

export async function cargarPreAmenazas({ incluirCerradas = true } = {}) {
  try {
    let query = supabase
      .from('pre_amenazas')
      .select(
        'id, id_cliente, codigo, origen, telegram_chat_id, telegram_message_id, telegram_usuario, canal_publico_message_id, staff_message_id, canton, parroquia, sector, referencia, lat, lon, afectacion, nivel_riesgo, riesgo_brigadas, nombres, cedula, contacto, telefono, relato, foto_url, photo_file_id, video_file_id, prioridad_sugerida, estado, motivo_descarte, revisado_por, revisado_en, creado_por, creado'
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
    console.error('Error al cargar pre_amenazas:', err);
    return snapshot;
  }
}

export async function crearPreAmenazaOperador(datos, usuario, archivo = null) {
  if (!usuario?.id) {
    throw new Error('Debes tener una sesión activa para registrar una amenaza.');
  }

  const afectacion = String(datos.afectacion || '').trim().slice(0, 180);
  const canton = String(datos.canton || 'Guayaquil').trim().slice(0, 60);
  const parroquia = String(datos.parroquia || '').trim().slice(0, 80) || null;
  const sector = String(datos.sector || '').trim().slice(0, 150);
  const referencia = String(datos.referencia || '').trim().slice(0, 150) || null;
  const lat = Number(datos.lat);
  const lon = Number(datos.lon);
  const nivelRiesgo = ['bajo', 'medio', 'alto', 'critico'].includes(datos.nivel_riesgo)
    ? datos.nivel_riesgo
    : 'medio';
  const riesgoBrigadas = Boolean(datos.riesgo_brigadas);

  if (afectacion.length < 3) {
    throw new Error('Describe la afectación o peligro externo (mínimo 3 caracteres).');
  }
  if (!canton || sector.length < 2) {
    throw new Error('Cantón y sector son obligatorios.');
  }
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
    throw new Error('Ingresa coordenadas válidas de latitud y longitud.');
  }

  const cedulaLimpia = String(datos.cedula || '').trim();
  if (cedulaLimpia && !/^\d{10}$/.test(cedulaLimpia)) {
    throw new Error('La cédula debe tener exactamente 10 dígitos numéricos.');
  }

  const telLimpio = String(datos.telefono || '').trim();
  if (telLimpio && !/^\+?\d{7,15}$/.test(telLimpio)) {
    throw new Error('El teléfono debe tener entre 7 y 15 dígitos.');
  }

  const contactoLimpio = String(datos.contacto || '').trim().slice(0, 120) || null;
  const relatoLimpio = String(datos.relato || '').trim().slice(0, 1000) || null;
  const prioridad =
    riesgoBrigadas || nivelRiesgo === 'critico'
      ? 'rojo'
      : nivelRiesgo === 'alto' || nivelRiesgo === 'medio'
        ? 'amarillo'
        : 'verde';

  const ahoraIso = new Date().toISOString();
  const fila = {
    origen: 'operador_web',
    canton,
    parroquia,
    sector,
    referencia,
    lat,
    lon,
    afectacion,
    nivel_riesgo: nivelRiesgo,
    riesgo_brigadas: riesgoBrigadas,
    nombres: contactoLimpio,
    cedula: cedulaLimpia || null,
    contacto: contactoLimpio,
    telefono: telLimpio || null,
    relato: relatoLimpio,
    prioridad_sugerida: prioridad,
    estado: 'confirmada',
    revisado_por: usuario.id,
    revisado_en: ahoraIso,
    creado_por: usuario.id,
  };

  const { data, error } = await supabase
    .from('pre_amenazas')
    .insert(fila)
    .select()
    .single();

  if (error) throw error;

  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData?.session?.access_token;

  let evidenciaRespaldada = false;
  if (archivo && token) {
    try {
      const fd = new FormData();
      fd.append('id', String(data.id));
      fd.append('archivo', archivo);
      const resEv = await fetch('/api/telegram/respaldar-amenaza', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      evidenciaRespaldada = resEv.ok;
    } catch {
      evidenciaRespaldada = false;
    }
  }

  let publicadoCanal = false;
  if (datos.publicarCanal && token) {
    try {
      const res = await fetch('/api/telegram/publicar-amenaza', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ id: data.id }),
      });
      publicadoCanal = res.ok;
    } catch {
      publicadoCanal = false;
    }
  }

  await cargarPreAmenazas({ incluirCerradas: true });
  return { amenaza: data, evidenciaRespaldada, publicadoCanal };
}

export async function pasarPreAmenazaATriaje(id, usuario = null) {
  const payload = {
    estado: 'en_triaje',
    revisado_por: usuario?.id ?? null,
    revisado_en: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from('pre_amenazas')
    .update(payload)
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  await cargarPreAmenazas({ incluirCerradas: true });
  return data;
}

export async function confirmarPreAmenaza(id, usuario = null) {
  const payload = {
    estado: 'confirmada',
    revisado_por: usuario?.id ?? null,
    revisado_en: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from('pre_amenazas')
    .update(payload)
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  await cargarPreAmenazas({ incluirCerradas: true });
  return data;
}

export async function descartarPreAmenaza(id, motivo, usuario = null) {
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
    .from('pre_amenazas')
    .update(payload)
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  await cargarPreAmenazas({ incluirCerradas: true });
  return data;
}

export async function revertirPreAmenazaAPendiente(id, usuario = null, itemActual = null) {
  if (!usuario?.id) {
    throw new Error('Debes tener una sesión activa para restablecer una pre-amenaza.');
  }

  const registro = itemActual || snapshot.find((x) => x.id === id) || null;
  if (registro && !puedeRevertirPreAmenaza(registro, usuario)) {
    throw new Error(
      'Solo el administrador o el operador que descartó esta pre-amenaza puede restablecerla.'
    );
  }

  let query = supabase
    .from('pre_amenazas')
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
  await cargarPreAmenazas({ incluirCerradas: true });
  return data;
}

export async function eliminarPreAmenaza(id) {
  const { data, error } = await supabase.from('pre_amenazas').delete().eq('id', id).select('id');
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error('No se pudo eliminar (¿ya fue confirmada o no tienes permiso?).');
  }
  await cargarPreAmenazas({ incluirCerradas: true });
  return true;
}

export function usePreAmenazas({ incluirCerradas = true } = {}) {
  const [lista, setLista] = useState(snapshot);

  useEffect(() => {
    suscriptores.add(setLista);
    cargarPreAmenazas({ incluirCerradas });

    const onOnline = () => cargarPreAmenazas({ incluirCerradas });
    window.addEventListener('online', onOnline);

    return () => {
      suscriptores.delete(setLista);
      window.removeEventListener('online', onOnline);
    };
  }, [incluirCerradas]);

  return lista;
}

export async function resolverPreAmenaza(
  id,
  motivo,
  usuario = null,
  { avisarCanal = false } = {}
) {
  if (!usuario?.id) {
    throw new Error('Debes tener una sesión activa para resolver una amenaza.');
  }

  const limpio = String(motivo || '').trim().slice(0, 300);
  if (limpio.length < 3) {
    throw new Error('Escribe el motivo de resolución (mínimo 3 caracteres).');
  }

  const previo = snapshot.find((x) => x.id === id) || null;
  const ahoraIso = new Date().toISOString();

  const { data, error } = await supabase
    .from('pre_amenazas')
    .update({
      estado: 'resuelta',
      motivo_resolucion: limpio,
      resuelta_en: ahoraIso,
      revisado_por: usuario.id,
      revisado_en: ahoraIso,
    })
    .eq('id', id)
    .eq('estado', 'confirmada')
    .select()
    .single();

  if (error) throw error;

  let canalActualizado = false;
  let canalError = null;
  const tieneMensajePrevio = Boolean(data?.canal_publico_message_id || previo?.canal_publico_message_id);

  if (tieneMensajePrevio || avisarCanal) {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (!token) {
        throw new Error('Sesión sin token para notificar al canal.');
      }

      const res = await fetch('/api/telegram/publicar-amenaza', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          id: data.id,
          accion: 'resuelta',
          motivo_resolucion: limpio,
          canal_publico_message_id:
            data?.canal_publico_message_id || previo?.canal_publico_message_id || null,
        }),
      });

      const body = await res.json().catch(() => ({}));
      if (!res.ok || body?.ok === false) {
        canalError = body?.error || 'No se pudo actualizar el aviso en Telegram.';
      } else {
        canalActualizado = true;
      }
    } catch (err) {
      canalError = err?.message || 'Falló la conexión con Telegram.';
    }
  }

  await cargarPreAmenazas({ incluirCerradas: true });
  return { amenaza: data, canalActualizado, canalError };
}
