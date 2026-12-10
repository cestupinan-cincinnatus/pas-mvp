import { supabase } from './supabase.js';
import { refrescarReporte } from './reportes.js';

const MSG_SIN_RED = 'Sin conexión. Inténtalo de nuevo cuando tengas señal.';
const sinRed = () => typeof navigator !== 'undefined' && navigator.onLine === false;

export const TIPOS_AYUDA = {
  alimentos: 'Alimentos',
  agua: 'Agua',
  abrigo: 'Abrigo / enseres',
  salud: 'Salud',
  higiene: 'Higiene',
  evacuacion: 'Evacuación',
  otro: 'Otro',
};

function mensajeError(error, status) {
  const msg = String(error?.message || '');
  const code = String(error?.code || '');
  if (status === 401 || code === 'PGRST301' || /jwt/i.test(msg)) {
    return 'Tu sesión expiró. Vuelve a iniciar sesión.';
  }
  if (
    sinRed() ||
    status === 0 ||
    status === 408 ||
    status === 429 ||
    status >= 500 ||
    (!code && /fetch|network|load failed|timeout|abort/i.test(msg))
  ) {
    return MSG_SIN_RED;
  }
  if (/row-level security|permission denied/i.test(msg)) {
    return 'No tienes permiso para registrar entregas en este caso.';
  }
  if (code === '23514') return 'Los datos de la entrega no son válidos.';
  return msg || 'No se pudo completar la operación.';
}

/** Entregas de ayuda de un reporte (más recientes primero). */
export async function listarAyudas(reporteId) {
  if (sinRed()) return { ok: false, error: MSG_SIN_RED, ayudas: [] };
  const { data, error, status } = await supabase
    .from('ayudas')
    .select('id, tipo_ayuda, detalle, beneficiarios, observaciones, entregado_en, entidad_id, entidades_ayuda(nombre, tipo)')
    .eq('reporte_id', reporteId)
    .order('entregado_en', { ascending: false });

  if (error) return { ok: false, error: mensajeError(error, status), ayudas: [] };

  return {
    ok: true,
    ayudas: (data || []).map((a) => ({
      id: a.id,
      tipoAyuda: a.tipo_ayuda,
      detalle: a.detalle,
      beneficiarios: a.beneficiarios,
      observaciones: a.observaciones,
      entregadoEn: a.entregado_en,
      entidadId: a.entidad_id,
      entidad: a.entidades_ayuda?.nombre || '—',
      entidadTipo: a.entidades_ayuda?.tipo || null,
    })),
  };
}

/** Registra una entrega de ayuda. El trigger SQL pasa el reporte a "en_atencion" si estaba pendiente. */
export async function registrarAyuda(reporte, d) {
  if (reporte.pendienteCreacion) {
    return { ok: false, error: 'Este caso aún no se ha sincronizado.' };
  }
  if (reporte.estado === 'atendido') {
    return { ok: false, error: 'El reporte está cerrado: un administrador debe reabrirlo.' };
  }

  const detalle = String(d.detalle || '').trim();
  const obs = String(d.observaciones || '').trim();
  const benef = d.beneficiarios === '' || d.beneficiarios == null ? null : Number(d.beneficiarios);

  if (!d.entidadId) return { ok: false, error: 'Elige quién prestó la ayuda.' };
  if (!TIPOS_AYUDA[d.tipoAyuda]) return { ok: false, error: 'Elige el tipo de ayuda.' };
  if (detalle.length < 3 || detalle.length > 500) {
    return { ok: false, error: 'El detalle debe tener entre 3 y 500 caracteres.' };
  }
  if (benef !== null && (!Number.isInteger(benef) || benef < 0)) {
    return { ok: false, error: 'Los beneficiarios deben ser un número entero.' };
  }
  if (obs.length > 500) {
    return { ok: false, error: 'Las observaciones admiten hasta 500 caracteres.' };
  }
  if (sinRed()) return { ok: false, error: MSG_SIN_RED };

  const fila = {
    reporte_id: reporte.id,
    entidad_id: Number(d.entidadId),
    tipo_ayuda: d.tipoAyuda,
    detalle,
    beneficiarios: benef,
    observaciones: obs || null,
  };

  if (d.entregadoEn) {
    const t = new Date(d.entregadoEn);
    if (!Number.isNaN(t.getTime())) fila.entregado_en = t.toISOString();
  }

  const { error, status } = await supabase.from('ayudas').insert(fila);
  if (error) return { ok: false, error: mensajeError(error, status) };

  await refrescarReporte(reporte.id);
  return { ok: true };
}