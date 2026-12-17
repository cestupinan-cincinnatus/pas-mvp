import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { ALBERGUES, MAPA_INICIAL } from '../lib/config.js';
import { dibujarLluvia } from './capaLluvia.js';
import { valorCelda } from '../lib/wrf.js';
import { nombreCanton } from '../lib/cantones.js';
import {
  esPuntoTemporal,
  ETIQUETA_TIPO_PUNTO,
  resumenVigenciaPunto,
} from '../lib/puntosSeguros.js';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));

function maximosPorCelda(wrf) {
  const { filas, cols } = wrf.malla;
  const plano = new Array(filas * cols).fill(0);
  for (let p = 0; p < wrf.pasos.length; p++) {
    for (let f = 0; f < filas; f++) {
      for (let c = 0; c < cols; c++) {
        const v = valorCelda(wrf, p, f, c);
        if (typeof v === 'number' && v > plano[f * cols + c]) plano[f * cols + c] = v;
      }
    }
  }
  return { malla: wrf.malla, pasos: ['max'], valores: [plano] };
}

function iconoPunto(tipo) {
  const esTemp = esPuntoTemporal(tipo);
  const simbolo =
    tipo === 'entrega_insumos'
      ? '🩺'
      : tipo === 'brigada_medica'
        ? '✚'
        : tipo === 'acopio'
          ? '📦'
          : tipo === 'ambos'
            ? '🏠'
            : '⌂';
  const estilo = esTemp
    ? 'background:#059669;color:#fff;border-radius:9999px;width:28px;height:28px;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:900;box-shadow:0 2px 8px rgba(0,0,0,.45)'
    : 'background:#0284C7;color:#fff;border-radius:8px;width:28px;height:28px;display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:900;box-shadow:0 2px 8px rgba(0,0,0,.45)';
  return L.divIcon({
    className: '',
    html: `<div style="${estilo}">${simbolo}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

function popupPunto(p) {
  const tipoLabel = ETIQUETA_TIPO_PUNTO[p.tipo] || 'Albergue / punto seguro';
  const badgeColor = esPuntoTemporal(p.tipo) ? '#059669' : '#0284C7';
  const { etiqueta, valor, observacion } = resumenVigenciaPunto(p);
  return `
    <div style="font-family:inherit;line-height:1.4">
      <div style="font-size:11px;font-weight:800;color:${badgeColor};text-transform:uppercase">${esc(tipoLabel)}</div>
      <b>${esc(p.nombre)}</b><br/>
      ${p.canton || p.sector ? `${esc(p.canton || '')}${p.canton && p.sector ? ' · ' : ''}${esc(p.sector || '')}<br/>` : ''}
      ${valor ? `${esc(etiqueta)}: <b>${esc(valor)}</b><br/>` : ''}
      ${observacion ? `Observación: <b>${esc(observacion)}</b><br/>` : ''}
      ${p.capacidad != null ? `Capacidad aprox.: <b>${esc(p.capacidad)}</b> personas<br/>` : ''}
      ${p.organizacion ? `Entidad: ${esc(p.organizacion)}` : ''}
    </div>`;
}

/** Mapa público: SOLO zonas de alerta de lluvia y puntos seguros/albergues. Nunca muestra reportes de familias. */
export default function MapaPreventivo({ wrf, cantones, puntosSeguros, umbral }) {
  const el = useRef(null);
  const mapa = useRef(null);
  const g = useRef({});
  const renderer = useRef(null);

  useEffect(() => {
    const m = L.map(el.current, { preferCanvas: true }).setView(MAPA_INICIAL.centro, MAPA_INICIAL.zoom);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; Colaboradores de OpenStreetMap',
    }).addTo(m);
    m.attributionControl.addAttribution('Capa meteorológica referencial: Modelo WRF - INAMHI');
    renderer.current = L.canvas({ padding: 0.3 });
    g.current = {
      cant: L.layerGroup().addTo(m),
      lluvia: L.layerGroup().addTo(m),
      alb: L.layerGroup().addTo(m),
    };

    mapa.current = m;
    setTimeout(() => m.invalidateSize(), 200);
    return () => {
      m.remove();
      mapa.current = null;
    };
  }, []);

  useEffect(() => {
    if (!g.current.cant || !cantones) return;
    g.current.cant.clearLayers();
    L.geoJSON(cantones, {
      style: { color: '#0284C7', weight: 1, fillOpacity: 0.02 },
      onEachFeature: (f, l) => l.bindTooltip(nombreCanton(f.properties), { sticky: true, className: 'pas-tooltip' }),
    }).addTo(g.current.cant);
  }, [cantones]);

  useEffect(() => {
    if (!g.current.lluvia || !wrf) return;
    dibujarLluvia(g.current.lluvia, maximosPorCelda(wrf), 0, renderer.current, umbral);
  }, [wrf, umbral]);

  useEffect(() => {
    if (!g.current.alb) return;
    g.current.alb.clearLayers();
    const lista = Array.isArray(puntosSeguros) && puntosSeguros.length > 0 ? puntosSeguros : ALBERGUES;
    lista.forEach((p) => {
      if (!Number.isFinite(Number(p.lat)) || !Number.isFinite(Number(p.lon))) return;
      L.marker([Number(p.lat), Number(p.lon)], { icon: iconoPunto(p.tipo) })
        .bindPopup(popupPunto(p))
        .addTo(g.current.alb);
    });
  }, [puntosSeguros]);

  return <div ref={el} className="h-full w-full" aria-label="Mapa preventivo con zonas de alerta y puntos seguros" />;
}
