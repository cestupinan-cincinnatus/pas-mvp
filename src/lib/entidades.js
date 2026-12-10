import { supabase } from './supabase.js';

const MSG_SIN_RED = 'Sin conexión. Inténtalo de nuevo cuando tengas señal.';
const sinRed = () => typeof navigator !== 'undefined' && navigator.onLine === false;

export const TIPOS_ENTIDAD = {
  natural: 'Persona natural',
  juridica: 'Persona jurídica / organización',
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
    return 'Solo un administrador puede gestionar entidades cooperantes.';
  }
  if (code === '23505') return 'Ya existe una entidad registrada con esa cédula o RUC.';
  if (code === '23503') return 'No se puede eliminar esta entidad porque ya tiene entregas de ayuda asociadas.';
  if (code === '23514') return 'Los datos de la entidad no cumplen con el formato requerido.';
  return msg || 'No se pudo completar la operación.';
}

function validarDatos({ tipo, nombre, documento, contacto }) {
  const n = String(nombre || '').trim();
  const doc = String(documento || '').trim();
  const c = String(contacto || '').trim();

  if (!TIPOS_ENTIDAD[tipo]) return { error: 'Elige si es persona natural o jurídica.' };
  if (n.length < 2 || n.length > 150) return { error: 'El nombre debe tener entre 2 y 150 caracteres.' };
  if (doc && !/^[0-9]{10,13}$/.test(doc)) {
    return { error: 'La cédula o RUC debe tener entre 10 y 13 dígitos.' };
  }
  if (c.length > 100) return { error: 'El contacto admite hasta 100 caracteres.' };

  return {
    fila: {
      tipo,
      nombre: n,
      documento: doc || null,
      contacto: c || null,
    },
  };
}

/** Lista todas las entidades cooperantes ordenadas alfabéticamente. */
export async function listarEntidades() {
  if (sinRed()) return { ok: false, error: MSG_SIN_RED, entidades: [] };
  const { data, error, status } = await supabase
    .from('entidades_ayuda')
    .select('id, tipo, nombre, documento, contacto, creado')
    .order('nombre', { ascending: true });

  if (error) return { ok: false, error: mensajeError(error, status), entidades: [] };
  return { ok: true, entidades: data || [] };
}

/** Da de alta una nueva entidad cooperante (solo administradores). */
export async function crearEntidad(datos) {
  const { fila, error: errVal } = validarDatos(datos);
  if (errVal) return { ok: false, error: errVal };
  if (sinRed()) return { ok: false, error: MSG_SIN_RED };

  const { data, error, status } = await supabase
    .from('entidades_ayuda')
    .insert(fila)
    .select('id, tipo, nombre, documento, contacto, creado')
    .single();

  if (error) return { ok: false, error: mensajeError(error, status) };
  return { ok: true, entidad: data };
}

/** Actualiza una entidad cooperante existente (solo administradores). */
export async function actualizarEntidad(id, datos) {
  const { fila, error: errVal } = validarDatos(datos);
  if (errVal) return { ok: false, error: errVal };
  if (sinRed()) return { ok: false, error: MSG_SIN_RED };

  const { data, error, status } = await supabase
    .from('entidades_ayuda')
    .update(fila)
    .eq('id', id)
    .select('id, tipo, nombre, documento, contacto, creado')
    .single();

  if (error) return { ok: false, error: mensajeError(error, status) };
  return { ok: true, entidad: data };
}

/** Elimina una entidad cooperante si no tiene entregas asociadas (solo administradores). */
export async function eliminarEntidad(id) {
  if (sinRed()) return { ok: false, error: MSG_SIN_RED };
  const { error, status } = await supabase.from('entidades_ayuda').delete().eq('id', id);
  if (error) return { ok: false, error: mensajeError(error, status) };
  return { ok: true };
}