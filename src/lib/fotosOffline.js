// Fotos pendientes de subir (modo offline). Se guardan en IndexedDB y no en localStorage,
// porque localStorage tiene una cuota de ~5 MB y una sola foto la puede llenar.
// Cada foto va ligada al reporte pendiente por su clave (el id_cliente del reporte).
// Si IndexedDB no está disponible (p. ej. navegación privada), se conserva en memoria
// mientras la pestaña siga abierta y guardarFoto() avisa devolviendo false.

const DB_NOMBRE = 'pas-fotos-offline';
const ALMACEN = 'fotos';
const memoria = new Map();

function abrir() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible'));
      return;
    }
    let req;
    try {
      req = indexedDB.open(DB_NOMBRE, 1);
    } catch (e) {
      reject(e);
      return;
    }
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(ALMACEN)) {
        req.result.createObjectStore(ALMACEN, { keyPath: 'clave' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('IndexedDB bloqueada'));
  });
}

async function conDb(modo, accion) {
  const db = await abrir();
  try {
    return await new Promise((resolve, reject) => {
      let t;
      try {
        t = db.transaction(ALMACEN, modo);
      } catch (e) {
        reject(e);
        return;
      }
      const req = accion(t.objectStore(ALMACEN));
      t.oncomplete = () => resolve(req.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

/** Guarda la foto. Devuelve true si quedó guardada de forma persistente (sobrevive a cerrar la app). */
export async function guardarFoto(clave, uid, dataUrl) {
  const registro = { clave, uid, dataUrl, guardado: new Date().toISOString() };
  try {
    await conDb('readwrite', (s) => s.put(registro));
    memoria.delete(clave);
    return true;
  } catch {
    memoria.set(clave, registro);
    return false;
  }
}

/** Devuelve { clave, uid, dataUrl } o null si no existe. */
export async function leerFoto(clave) {
  if (memoria.has(clave)) return memoria.get(clave);
  try {
    return (await conDb('readonly', (s) => s.get(clave))) || null;
  } catch {
    return null;
  }
}

export async function borrarFoto(clave) {
  memoria.delete(clave);
  try {
    await conDb('readwrite', (s) => s.delete(clave));
  } catch {
    /* ignora */
  }
}

/** Convierte un data URL en Blob y deduce la extensión del archivo. */
export function dataUrlABlob(dataUrl) {
  const m = /^data:([^;,]+)(;base64)?,([\s\S]*)$/.exec(String(dataUrl || ''));
  if (!m) throw new Error('Imagen no válida');
  const mime = m[1];
  const crudo = m[2] ? atob(m[3]) : decodeURIComponent(m[3]);
  const bytes = new Uint8Array(crudo.length);
  for (let i = 0; i < crudo.length; i += 1) bytes[i] = crudo.charCodeAt(i);
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  return { blob: new Blob([bytes], { type: mime }), mime, ext };
}