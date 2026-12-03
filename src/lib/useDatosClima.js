//Push para eliminar inconsistencias
import { useCallback, useEffect, useState } from 'react';
import { cargarWRF, obtenerHistoricoWRF } from './wrf.js';
import { cargarCantones } from './cantones.js';

let promesa = null;

function cargarTodo(forzar = false) {
  if (!promesa || forzar) {
    promesa = Promise.all([cargarWRF(), cargarCantones()]).then(([wrf, cant]) => ({
      wrf: wrf.datos,
      modoWrf: wrf.modo,
      cantones: cant.datos,
      modoCantones: cant.modo,
      historicoWrf: obtenerHistoricoWRF(),
    }));
  }
  return promesa;
}

export function useDatosClima() {
  const [estado, setEstado] = useState({
    wrf: null,
    cantones: null,
    modo: 'cargando',
    historicoWrf: [],
  });

  const aplicarResultado = useCallback((r) => {
    const modo = r.modoWrf === 'vivo' && r.modoCantones === 'vivo' ? 'vivo' : 'simulacion';
    setEstado({
      wrf: r.wrf,
      cantones: r.cantones,
      modo,
      modoWrf: r.modoWrf,
      modoCantones: r.modoCantones,
      historicoWrf: r.historicoWrf || obtenerHistoricoWRF(),
    });
  }, []);

  const refrescar = useCallback(() => {
    return cargarTodo(true).then(aplicarResultado);
  }, [aplicarResultado]);

  useEffect(() => {
    let vivo = true;
    cargarTodo(false).then((r) => {
      if (vivo) aplicarResultado(r);
    });

    // Actualiza en segundo plano cada 10 min si hay conexión, sin borrar datos si falla.
    const intervalo = setInterval(() => {
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        cargarTodo(true).then((r) => {
          if (vivo) aplicarResultado(r);
        });
      }
    }, 10 * 60 * 1000);

    return () => {
      vivo = false;
      clearInterval(intervalo);
    };
  }, [aplicarResultado]);

  return { ...estado, refrescar };
}
