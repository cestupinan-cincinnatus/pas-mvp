// Límites cantonales: intenta vía servidor (/api/inamhi) y, si acaso falla o no hay señal, usa respaldo de Guayas.

const poli = (nombre, coords) => ({
  type: 'Feature',
  properties: { nombre, provincia: 'Guayas', respaldo: true },
  geometry: { type: 'Polygon', coordinates: [[...coords, coords[0]]] },
});

// Polígonos aproximados [lon, lat] de los 25 cantones de la provincia del Guayas (respaldo offline/contingencia).
export const CANTONES_RESPALDO = {
  type: 'FeatureCollection',
  features: [
    poli('Guayaquil', [[-80.28, -2.02], [-80.02, -1.96], [-79.86, -2.10], [-79.82, -2.30], [-79.95, -2.52], [-80.18, -2.55], [-80.35, -2.35], [-80.32, -2.15]]),
    poli('Durán', [[-79.86, -2.10], [-79.74, -2.10], [-79.70, -2.20], [-79.78, -2.25], [-79.86, -2.20]]),
    poli('Samborondón', [[-79.92, -1.94], [-79.75, -1.88], [-79.68, -2.02], [-79.74, -2.10], [-79.86, -2.10], [-80.02, -1.96]]),
    poli('Daule', [[-80.15, -1.72], [-79.92, -1.70], [-79.90, -1.94], [-80.02, -1.96], [-80.22, -1.98], [-80.24, -1.82]]),
    poli('Nobol', [[-80.12, -1.84], [-79.98, -1.84], [-79.98, -1.96], [-80.12, -1.96]]),
    poli('Isidro Ayora', [[-80.30, -1.76], [-80.15, -1.76], [-80.15, -1.94], [-80.30, -1.94]]),
    poli('Pedro Carbo', [[-80.36, -1.66], [-80.14, -1.66], [-80.14, -1.86], [-80.36, -1.86]]),
    poli('Lomas de Sargentillo', [[-80.24, -1.82], [-80.14, -1.82], [-80.14, -1.92], [-80.24, -1.92]]),
    poli('Salitre', [[-79.92, -1.68], [-79.72, -1.68], [-79.72, -1.88], [-79.92, -1.88]]),
    poli('Palestina', [[-79.82, -1.66], [-79.68, -1.66], [-79.68, -1.78], [-79.82, -1.78]]),
    poli('Santa Lucía', [[-79.92, -1.60], [-79.76, -1.60], [-79.76, -1.74], [-79.92, -1.74]]),
    poli('Colimes', [[-80.12, -1.46], [-79.92, -1.46], [-79.92, -1.66], [-80.12, -1.66]]),
    poli('Balzar', [[-80.05, -1.24], [-79.82, -1.24], [-79.82, -1.50], [-80.05, -1.50]]),
    poli('El Empalme', [[-79.82, -1.04], [-79.56, -1.04], [-79.56, -1.32], [-79.82, -1.32]]),
    poli('Yaguachi', [[-79.75, -1.88], [-79.58, -1.88], [-79.58, -2.06], [-79.75, -2.06]]),
    poli('Milagro', [[-79.68, -2.04], [-79.50, -2.04], [-79.50, -2.20], [-79.68, -2.20]]),
    poli('Simón Bolívar', [[-79.56, -1.96], [-79.42, -1.96], [-79.42, -2.10], [-79.56, -2.10]]),
    poli('Alfredo Baquerizo Moreno', [[-79.60, -1.74], [-79.44, -1.74], [-79.44, -1.92], [-79.60, -1.92]]),
    poli('Naranjito', [[-79.54, -2.10], [-79.38, -2.10], [-79.38, -2.24], [-79.54, -2.24]]),
    poli('General Antonio Elizalde', [[-79.22, -2.10], [-79.04, -2.10], [-79.04, -2.24], [-79.22, -2.24]]),
    poli('Coronel Marcelino Maridueña', [[-79.52, -2.18], [-79.36, -2.18], [-79.36, -2.30], [-79.52, -2.30]]),
    poli('El Triunfo', [[-79.72, -2.20], [-79.50, -2.20], [-79.50, -2.38], [-79.72, -2.38]]),
    poli('Naranjal', [[-79.82, -2.34], [-79.46, -2.34], [-79.46, -2.74], [-79.82, -2.74]]),
    poli('Balao', [[-79.92, -2.62], [-79.72, -2.62], [-79.72, -2.92], [-79.92, -2.92]]),
    poli('Playas', [[-80.62, -2.42], [-80.28, -2.42], [-80.28, -2.72], [-80.62, -2.72]]),
  ],
};

// Lista completa de los 25 cantones (se conserva intacta para el mapa y futuras expansiones)
export const CANTONES_LISTA = CANTONES_RESPALDO.features.map((f) => f.properties.nombre);

// Alcance operativo actual: cuando habilites otro cantón, solo agrégalo a este arreglo.
export const CANTON_POR_DEFECTO = 'Guayaquil';
export const CANTONES_HABILITADOS = ['Guayaquil'];

// Opciones listas para alimentar cualquier <select> manteniendo visibles pero bloqueados los demás cantones
export const CANTONES_OPCIONES = CANTONES_LISTA.map((nombre) => ({
  nombre,
  habilitado: CANTONES_HABILITADOS.includes(nombre),
}));

export function nombreCanton(props = {}) {
  const claves = ['nombre', 'NOMBRE', 'canton', 'CANTON', 'dpa_descan', 'DPA_DESCAN', 'name', 'NAME', 'cantón'];
  for (const k of claves) if (props[k]) return String(props[k]);
  const primera = Object.values(props).find((v) => typeof v === 'string');
  return primera || 'Cantón';
}

function esGeoJsonValido(json) {
  return Boolean(json && (json.type === 'FeatureCollection' || json.type === 'Feature' || Array.isArray(json.features)));
}

async function conTimeout(url, ms = 8000) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('SIN_RED');
  }
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

export async function cargarCantones() {
  const rutas = import.meta.env.DEV
    ? ['/api/inamhi/inamhi?tipo=cantones', '/proxy-inamhi/wp-content/plugins/inamhi-mapa-pronostico/assets/data/cantones.json?ver=1.0.2']
    : ['/api/inamhi/inamhi?tipo=cantones'];

  for (const url of rutas) {
    try {
      const json = await conTimeout(url);
      if (esGeoJsonValido(json)) {
        return { datos: json, modo: 'vivo' };
      }
    } catch (_) {
      /* silencioso */
    }
  }
  return { datos: CANTONES_RESPALDO, modo: 'simulacion' };
}