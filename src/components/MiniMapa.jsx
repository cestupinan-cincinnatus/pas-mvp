import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { MAPA_INICIAL } from '../lib/config.js';

// Mini-mapa reutilizable para elegir ubicación con un clic (Reportar y Puntos Seguros).
export default function MiniMapa({
  posicion,
  onElegir,
  titulo = 'Seleccionar ubicación',
  permitirPantallaCompleta = true,
}) {
  const el = useRef(null);
  const mapa = useRef(null);
  const marcador = useRef(null);
  const cb = useRef(onElegir);
  const [pantallaCompleta, setPantallaCompleta] = useState(false);
  cb.current = onElegir;

  useEffect(() => {
    const contenedor = el.current;
    if (!contenedor) return;

    const valida =
      Array.isArray(posicion) &&
      posicion.length === 2 &&
      Number.isFinite(Number(posicion[0])) &&
      Number.isFinite(Number(posicion[1]));

    const centro = valida ? [Number(posicion[0]), Number(posicion[1])] : MAPA_INICIAL.centro;
    const zoom = valida ? 15 : (MAPA_INICIAL.zoom ?? 9);

    const m = L.map(contenedor, { zoomControl: true }).setView(centro, zoom);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; OpenStreetMap',
    }).addTo(m);

    m.on('click', (e) => {
      if (typeof cb.current === 'function') {
        cb.current([e.latlng.lat, e.latlng.lng]);
      }
    });

    mapa.current = m;

    const refrescar = () => {
      if (mapa.current) {
        mapa.current.invalidateSize();
      }
    };

    const t1 = setTimeout(refrescar, 120);
    const t2 = setTimeout(refrescar, 400);
    window.addEventListener('resize', refrescar);

    let observer;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(refrescar);
      observer.observe(contenedor);
    }

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      window.removeEventListener('resize', refrescar);
      observer?.disconnect();
      m.remove();
      mapa.current = null;
      marcador.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const m = mapa.current;
    if (!m) return;

    const valida =
      Array.isArray(posicion) &&
      posicion.length === 2 &&
      Number.isFinite(Number(posicion[0])) &&
      Number.isFinite(Number(posicion[1]));

    if (!valida) {
      if (marcador.current) {
        m.removeLayer(marcador.current);
        marcador.current = null;
      }
      return;
    }

    const coords = [Number(posicion[0]), Number(posicion[1])];

    if (!marcador.current) {
      marcador.current = L.marker(coords, {
        icon: L.divIcon({
          className: '',
          html: '<div class="pas-pin" style="background:#0284C7"></div>',
          iconSize: [26, 26],
          iconAnchor: [13, 13],
        }),
      }).addTo(m);
    } else {
      marcador.current.setLatLng(coords);
    }

    m.setView(coords, Math.max(m.getZoom(), 14));
  }, [posicion]);

  useEffect(() => {
    if (!pantallaCompleta) {
      const t = setTimeout(() => mapa.current?.invalidateSize(), 80);
      return () => clearTimeout(t);
    }

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (e) => {
      if (e.key === 'Escape') setPantallaCompleta(false);
    };
    window.addEventListener('keydown', onKey);

    const t1 = setTimeout(() => mapa.current?.invalidateSize(), 60);
    const t2 = setTimeout(() => mapa.current?.invalidateSize(), 250);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [pantallaCompleta]);

  return (
    <div
      className={
        pantallaCompleta
          ? 'fixed inset-0 z-[2500] flex h-dvh w-screen flex-col bg-pizarra text-humo'
          : 'relative h-56 w-full overflow-hidden rounded-xl border-2 border-slate-300 bg-slate-100'
      }
    >
      {pantallaCompleta && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-pizarra px-3 py-2.5">
          <div className="min-w-0">
            <div className="truncate text-sm font-black">{titulo}</div>
            <div className="truncate text-xs text-slate-300">
              Toca el mapa para marcar el punto exacto
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPantallaCompleta(false)}
            className="min-h-[40px] shrink-0 rounded-xl bg-cian px-3.5 text-xs font-extrabold text-white shadow"
          >
            ↙ Listo / Salir
          </button>
        </div>
      )}

      <div className="relative min-h-0 flex-1 h-full w-full">
        <div ref={el} className="h-full w-full" aria-label="Mini-mapa para seleccionar ubicación" />

        {permitirPantallaCompleta && !pantallaCompleta && (
          <button
            type="button"
            onClick={() => setPantallaCompleta(true)}
            className="absolute right-2.5 top-2.5 z-[1000] min-h-[36px] rounded-xl bg-pizarra/95 px-3 text-xs font-extrabold text-humo shadow-lg ring-1 ring-white/15 active:scale-[0.98]"
          >
            ⛶ Pantalla completa
          </button>
        )}

        {pantallaCompleta && Array.isArray(posicion) && posicion.length === 2 && (
          <div className="pointer-events-none absolute inset-x-3 bottom-3 z-[1000] flex justify-center">
            <div className="rounded-full bg-pizarra/95 px-4 py-1.5 text-xs font-bold text-humo shadow-xl ring-1 ring-white/15">
              Lat {Number(posicion[0]).toFixed(5)} · Lon {Number(posicion[1]).toFixed(5)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}