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

// Lista cerrada: así los informes pueden sumar (2 kg + 3 kg) sin textos distintos.
export const UNIDADES = {
  unidad: 'unidades',
  kg: 'kg',
  lb: 'libras',
  g: 'gramos',
  l: 'litros',
  ml: 'ml',
  galon: 'galones',
  botella: 'botellas',
  botellon: 'botellones',
  paquete: 'paquetes',
  funda: 'fundas',
  caja: 'cajas',
  lata: 'latas',
  saco: 'sacos',
  kit: 'kits',
  par: 'pares',
};

// Atajos para llenar rápido: [producto, unidad por defecto]
export const SUGERENCIAS = {
  alimentos: [['Arroz', 'kg'], ['Tallarines', 'paquete'], ['Atún', 'lata'], ['Aceite', 'botella'], ['Azúcar', 'kg'], ['Menestras', 'kg'], ['Kit de alimentos', 'kit']],
  agua: [['Agua embotellada', 'botellon'], ['Agua en botellas', 'botella'], ['Agua potable', 'l']],
  abrigo: [['Cobijas', 'unidad'], ['Colchonetas', 'unidad'], ['Ropa', 'funda'], ['Carpas / plásticos', 'unidad']],
  salud: [['Botiquín', 'kit'], ['Suero oral', 'unidad'], ['Mascarillas', 'caja'], ['Medicinas', 'caja']],
  higiene: [['Kit de higiene', 'kit'], ['Jabón', 'unidad'], ['Papel higiénico', 'paquete'], ['Cloro', 'botella']],
  evacuacion: [['Traslado de personas', 'unidad'], ['Traslado de enseres', 'unidad']],
  otro: [],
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
  if (code === '23514') return msg && !/violates check/i.test(msg) ? msg : 'Los datos de la entrega no son válidos.';
  return msg || 'No se pudo completar la operación.';
}

/** Entregas de ayuda de un reporte (más recientes primero), con sus productos. */
export async function listarAyudas(reporteId) {
  if (sinRed()) return { ok: false, error: MSG_SIN_RED, ayudas: [] };
  const { data, error, status } = await supabase
    .from('ayudas')
    .select(
      'id, detalle, beneficiarios, observaciones, entregado_en, entidad_id, registrado_por, entidades_ayuda(nombre, tipo), ayuda_items(id, categoria, producto, cantidad, unidad, presentacion)'
    )
    .eq('reporte_id', reporteId)
    .order('entregado_en', { ascending: false });

  if (error) return { ok: false, error: mensajeError(error, status), ayudas: [] };

  return {
    ok: true,
    ayudas: (data || []).map((a) => ({
      id: a.id,
      detalle: a.detalle,
      beneficiarios: a.beneficiarios,
      observaciones: a.observaciones,
      entregadoEn: a.entregado_en,
      entidadId: a.entidad_id,
      registradoPor: a.registrado_por,
      entidad: a.entidades_ayuda?.nombre || '—',
      entidadTipo: a.entidades_ayuda?.tipo || null,
      items: (a.ayuda_items || []).map((i) => ({
        id: i.id,
        categoria: i.categoria,
        producto: i.producto,
        cantidad: Number(i.cantidad),
        unidad: i.unidad,
        presentacion: i.presentacion,
      })),
    })),
  };
}

/** Limpia y valida una lista de productos del formulario. Devuelve { items } o { error }. */
export function normalizarItems(lista) {
  const items = [];
  for (const it of lista || []) {
    const producto = String(it.producto || '').trim().replace(/\s+/g, ' ');
    const textoCant = String(it.cantidad ?? '').trim().replace(',', '.');
    const vacia = !producto && !textoCant;
    if (vacia) continue; // fila en blanco: se ignora
    const cantidad = Number(textoCant);
    const presentacion = String(it.presentacion || '').trim();
    if (producto.length < 2 || producto.length > 100) {
      return { error: 'Cada producto necesita un nombre (2 a 100 caracteres).' };
    }
    if (!textoCant || !Number.isFinite(cantidad) || cantidad <= 0 || cantidad > 1000000) {
      return { error: `Indica una cantidad válida para «${producto}».` };
    }
    if (!UNIDADES[it.unidad]) return { error: `Elige la unidad de «${producto}».` };
    if (!TIPOS_AYUDA[it.categoria]) return { error: `Elige la categoría de «${producto}».` };
    if (presentacion.length > 60) return { error: 'La presentación admite hasta 60 caracteres.' };
    items.push({
      categoria: it.categoria,
      producto,
      cantidad: Math.round(cantidad * 100) / 100,
      unidad: it.unidad,
      presentacion: presentacion || null,
    });
  }
  if (items.length === 0) return { error: 'Añade al menos un producto con su cantidad.' };
  if (items.length > 30) return { error: 'Máximo 30 productos por entrega.' };
  return { items };
}

/**
 * Registra una entrega con sus productos (todo o nada).
 * El trigger SQL pasa el reporte a "en_atencion" si estaba pendiente.
 * d = { entidadId, entregadoEn, beneficiarios, observaciones, items: [{ categoria, producto, cantidad, unidad, presentacion }] }
 */
export async function registrarAyuda(reporte, d) {
  if (reporte.pendienteCreacion) {
    return { ok: false, error: 'Este caso aún no se ha sincronizado.' };
  }
  if (reporte.estado === 'atendido') {
    return { ok: false, error: 'El reporte está cerrado: un administrador debe reabrirlo.' };
  }

  const obs = String(d.observaciones || '').trim();
  const benef = d.beneficiarios === '' || d.beneficiarios == null ? null : Number(d.beneficiarios);

  if (!d.entidadId) return { ok: false, error: 'Elige quién prestó la ayuda.' };
  const n = normalizarItems(d.items);
  if (n.error) return { ok: false, error: n.error };
  if (benef !== null && (!Number.isInteger(benef) || benef < 0)) {
    return { ok: false, error: 'Los beneficiarios deben ser un número entero.' };
  }
  if (obs.length > 500) {
    return { ok: false, error: 'Las observaciones admiten hasta 500 caracteres.' };
  }
  if (sinRed()) return { ok: false, error: MSG_SIN_RED };

  let entregadoEn = null;
  if (d.entregadoEn) {
    const t = new Date(d.entregadoEn);
    if (!Number.isNaN(t.getTime())) entregadoEn = t.toISOString();
  }

  const { error, status } = await supabase.rpc('registrar_entrega', {
    p_reporte_id: reporte.id,
    p_entidad_id: Number(d.entidadId),
    p_entregado_en: entregadoEn,
    p_beneficiarios: benef,
    p_observaciones: obs || null,
    p_items: n.items,
  });
  if (error) return { ok: false, error: mensajeError(error, status) };

  await refrescarReporte(reporte.id);
  return { ok: true };
}

function armarResumenDetalle(items) {
  return items
    .map((i) => {
      const uni = UNIDADES[i.unidad] || i.unidad;
      const pres = i.presentacion ? ` (${i.presentacion})` : '';
      return `${fmtCantidadSimple(i.cantidad)} ${uni} de ${i.producto}${pres}`;
    })
    .join(', ')
    .slice(0, 500);
}

function fmtCantidadSimple(n) {
  const num = Number(n);
  return Number.isInteger(num) ? String(num) : String(num).replace('.', ',');
}

/**
 * Actualiza una entrega existente y reemplaza sus ítems en ayuda_items.
 * d = { entidadId, entregadoEn, beneficiarios, observaciones, items }
 */
export async function actualizarAyuda(ayudaId, reporteId, d) {
  if (!ayudaId) return { ok: false, error: 'Entrega inválida.' };

  const obs = String(d.observaciones || '').trim();
  const benef = d.beneficiarios === '' || d.beneficiarios == null ? null : Number(d.beneficiarios);

  if (!d.entidadId) return { ok: false, error: 'Elige quién prestó la ayuda.' };
  const n = normalizarItems(d.items);
  if (n.error) return { ok: false, error: n.error };
  if (benef !== null && (!Number.isInteger(benef) || benef < 0)) {
    return { ok: false, error: 'Los beneficiarios deben ser un número entero.' };
  }
  if (obs.length > 500) {
    return { ok: false, error: 'Las observaciones admiten hasta 500 caracteres.' };
  }
  if (sinRed()) return { ok: false, error: MSG_SIN_RED };

  let entregadoEn = undefined;
  if (d.entregadoEn) {
    const t = new Date(d.entregadoEn);
    if (!Number.isNaN(t.getTime())) entregadoEn = t.toISOString();
  }

  const detalle = armarResumenDetalle(n.items) || 'Entrega actualizada';
  const tipoAyudaPrincipal = n.items[0]?.categoria || null;

  const cambios = {
    entidad_id: Number(d.entidadId),
    tipo_ayuda: tipoAyudaPrincipal,
    detalle,
    beneficiarios: benef,
    observaciones: obs || null,
  };
  if (entregadoEn) cambios.entregado_en = entregadoEn;

  const { error: errCab, status: stCab } = await supabase
    .from('ayudas')
    .update(cambios)
    .eq('id', ayudaId);

  if (errCab) return { ok: false, error: mensajeError(errCab, stCab) };

  const { error: errDel, status: stDel } = await supabase
    .from('ayuda_items')
    .delete()
    .eq('ayuda_id', ayudaId);

  if (errDel) return { ok: false, error: mensajeError(errDel, stDel) };

  const filasItems = n.items.map((it) => ({
    ayuda_id: ayudaId,
    categoria: it.categoria,
    producto: it.producto,
    cantidad: it.cantidad,
    unidad: it.unidad,
    presentacion: it.presentacion,
  }));

  const { error: errIns, status: stIns } = await supabase
    .from('ayuda_items')
    .insert(filasItems);

  if (errIns) return { ok: false, error: mensajeError(errIns, stIns) };

  if (reporteId) {
    await refrescarReporte(reporteId);
  }
  return { ok: true };
}

/** Elimina una entrega (y sus ítems por ON DELETE CASCADE). */
export async function eliminarAyuda(ayudaId, reporteId) {
  if (!ayudaId) return { ok: false, error: 'Entrega inválida.' };
  if (sinRed()) return { ok: false, error: MSG_SIN_RED };

  const { data, error, status } = await supabase
    .from('ayudas')
    .delete()
    .eq('id', ayudaId)
    .select('id');

  if (error) return { ok: false, error: mensajeError(error, status) };
  if (!data || data.length === 0) {
    return { ok: false, error: 'No se eliminó la entrega (revisa permisos o el registro ya no existe).' };
  }

  if (reporteId) {
    await refrescarReporte(reporteId);
  }
  return { ok: true };
}
