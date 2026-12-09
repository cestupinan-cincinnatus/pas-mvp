// Catálogo oficial de parroquias del cantón Guayaquil (16 urbanas y 5 rurales).
// Diseñado para escalar agregando los archivos de otros cantones del Guayas en PARROQUIAS_POR_CANTON.

export const PARROQUIAS_GUAYAQUIL = {
  urbanas: [
    'Ayacucho',
    'Bolívar (Sagrario)',
    'Carbo (Concepción)',
    'Chongón',
    'Febres Cordero',
    'García Moreno',
    'Letamendi',
    'Nueve de Octubre',
    'Olmedo (San Alejo)',
    'Pascuales',
    'Roca',
    'Rocafuerte',
    'Sucre',
    'Tarqui',
    'Urdaneta',
    'Ximena',
  ],
  rurales: [
    'Juan Gómez Rendón (Progreso)',
    'Morro',
    'Posorja',
    'Puná',
    'Tenguel',
  ],
};

// Lista plana para validaciones o búsquedas rápidas
export const PARROQUIAS_GUAYAQUIL_LISTA = [
  ...PARROQUIAS_GUAYAQUIL.urbanas,
  ...PARROQUIAS_GUAYAQUIL.rurales,
];

// Registro central por cantón: cuando vayas creando parroquiasDuran.js, parroquiasSamborondon.js, etc.,
// los importas y los registras aquí sin modificar los componentes.
export const PARROQUIAS_POR_CANTON = {
  Guayaquil: PARROQUIAS_GUAYAQUIL,
};

export function obtenerParroquiasCanton(canton) {
  return PARROQUIAS_POR_CANTON[canton] || { urbanas: [], rurales: [] };
}