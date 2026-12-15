import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { MAPA_INICIAL } from '../lib/config.js';
import { nombreCanton } from '../lib/cantones.js';
import { META_PRIORIDAD } from '../lib/prioridad.js';
import { ETIQUETA_AGUA, ETIQUETA_ESTADO, ETIQUETA_VIVIENDA, ETIQUETA_VULNERABLE } from '../lib/reportes.js';
import { ETIQUETA_TIPO_PUNTO } from '../lib/puntosSeguros.js';
import { codigoPreAmenaza, ETIQUETA_NIVEL_RIESGO } from '../lib/preAmenazas.js';
import { dibujarLluvia } from './capaLluvia.js';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));

function iconoPin(prioridad, atendido) {
  const color = META_PRIORIDAD[prioridad]?.color || META_PRIORIDAD.verde.color;
  return L.divIcon({
    className: '',
    html: `<div class="pas-pin ${prioridad === 'rojo' && !atendido ? 'pas-pin-pulso' : ''}" style="background:${color};opacity:${atendido ? 0.45 : 1}"></div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    popupAnchor: [0, -12],
  });
}

function iconoPuntoSeguro(tipo) {
  const simbolo = tipo === 'acopio' ? '📦' : tipo === 'ambos' ? '🏠' : '⌂';
  return L.divIcon({
    className: '',
    html: `<div class="pas-albergue">${simbolo}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -12],
  });
}

function iconoPreAlerta(estado) {
  const opacidad = estado === 'en_triaje' ? '0.95' : '0.82';
  return L.divIcon({
    className: '',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:999px;background:#7C3AED;color:#fff;font-size:10px;font-weight:900;border:2px dashed #EDE9FE;box-shadow:0 2px 6px rgba(0,0,0,.35);opacity:${opacidad}">PRE</div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    popupAnchor: [0, -12],
  });
}

function iconoPreAmenaza(item) {
  const color = item.riesgo_brigadas || item.nivel_riesgo === 'critico' ? '#DC2626' : '#D97706';
  return L.divIcon({
    className: '',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:999px;background:${color};color:#fff;font-size:10px;font-weight:900;border:2px solid #FEF3C7;box-shadow:0 2px 6px rgba(0,0,0,.35)">AMN</div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    popupAnchor: [0, -12],
  });
}

function popupPuntoSeguro(p) {
  const tipoTexto = ETIQUETA_TIPO_PUNTO[p.tipo] || 'Punto seguro';
  return `
    <div style="min-width:200px;font-family:inherit">
      <div style="font-size:11px;font-weight:800;text-transform:uppercase;color:#0284C7;margin-bottom:2px">${esc(tipoTexto)}</div>
      <div style="font-size:14px;font-weight:800;margin-bottom:4px">${esc(p.nombre)}</div>
      <div style="font-size:12px;line-height:1.45">
        <b>${esc(p.canton)}</b> · ${esc(p.sector)}<br/>
        ${p.capacidad != null ? `Capacidad aprox.: <b>${esc(p.capacidad)}</b> personas<br/>` : ''}
        ${p.organizacion ? `Entidad: <b>${esc(p.organizacion)}</b><br/>` : ''}
        ${p.horario ? `Horario: ${esc(p.horario)}<br/>` : ''}
        ${p.contacto ? `Contacto: ${esc(p.contacto)}` : ''}
      </div>
    </div>`;
}

function popupPreAlerta(pa) {
  return `
    <div style="min-width:210px;font-family:inherit">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px">
        <span style="background:#7C3AED;color:#fff;font-weight:800;font-size:10px;padding:2px 8px;border-radius:999px">PRE-ALERTA TELEGRAM</span>
        <strong style="font-size:12px">${esc(pa.codigo || `PRE-${pa.id}`)}</strong>
      </div>
      <div style="font-size:12px;line-height:1.45">
        <b>${esc(pa.canton)}</b> · ${esc(pa.sector)}<br/>
        ${pa.referencia ? `Ref.: ${esc(pa.referencia)}<br/>` : ''}
        Estado revisión: <b>${esc(pa.estado === 'en_triaje' ? 'En triaje' : 'Pendiente de revisión')}</b><br/>
        ${pa.personas_estimadas ? `Personas estimadas: <b>${esc(pa.personas_estimadas)}</b><br/>` : ''}
        ${pa.personas_atrapadas ? `<b style="color:#DC2626">Posibles personas atrapadas</b><br/>` : ''}
        ${pa.relato ? `Relato: <i>"${esc(pa.relato)}"</i>` : ''}
      </div>
    </div>`;
}

function popupPreAmenaza(item) {
  const cod = codigoPreAmenaza(item);
  const riesgoTxt = ETIQUETA_NIVEL_RIESGO[item.nivel_riesgo] || item.nivel_riesgo || 'Medio';
  return `
    <div style="min-width:215px;font-family:inherit">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px">
        <span style="background:#D97706;color:#fff;font-weight:800;font-size:10px;padding:2px 8px;border-radius:999px">PRE-AMENAZA</span>
        <strong style="font-size:12px">${esc(cod)}</strong>
      </div>
      <div style="font-size:12px;font-weight:800;margin-bottom:4px">${esc(item.afectacion)}</div>
      <div style="font-size:12px;line-height:1.45">
        <b>${esc(item.canton)}</b> · ${esc(item.sector)}<br/>
        ${item.referencia ? `Ref.: ${esc(item.referencia)}<br/>` : ''}
        Riesgo: <b>${esc(riesgoTxt)}</b>${item.riesgo_brigadas ? ' · <b style="color:#DC2626">Riesgo brigadas</b>' : ''}<br/>
        ${item.relato ? `Detalle: <i>"${esc(item.relato)}"</i><br/>` : ''}
        <a href="https://maps.google.com/?q=${Number(item.lat)},${Number(item.lon)}" target="_blank" rel="noreferrer">Abrir en Google Maps ↗</a>
      </div>
    </div>`;
}

export function popupReporte(r) {
  const meta = META_PRIORIDAD[r.prioridad] || META_PRIORIDAD.verde;
  const vul = (r.vulnerables || []).map((v) => ETIQUETA_VULNERABLE[v]).join(', ') || 'Ninguno';
  return `
    <div style="min-width:210px;font-family:inherit">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">
        <span style="background:${meta.color};color:#fff;font-weight:800;font-size:11px;padding:2px 8px;border-radius:999px">${meta.etiqueta}</span>
        <strong style="font-size:13px">${esc(r.codigo || r.id)}</strong>
      </div>
      <div style="font-size:13px;line-height:1.45">
        <b>${esc(r.canton)}</b> · ${esc(r.sector)}<br/>
        ${esc(r.contacto)} · <a href="tel:${esc(r.telefono)}">${esc(r.telefono)}</a><br/>
        Personas afectadas: <b>${esc(r.personas)}</b><br/>
        Agua: ${esc(ETIQUETA_AGUA[r.nivelAgua] || r.nivelAgua)}<br/>
        Vivienda: ${esc(ETIQUETA_VIVIENDA[r.estadoVivienda] || r.estadoVivienda)}${r.personasAtrapadas ? ' · <b style="color:#DC2626">Personas atrapadas</b>' : ''}<br/>
        Vulnerables: ${esc(vul)}<br/>
        Estado: <b>${esc(ETIQUETA_ESTADO[r.estado] || r.estado)}</b>
      </div>
      ${r.foto ? `<img src="${r.foto}" alt="Evidencia" style="margin-top:6px;width:100%;border-radius:6px"/>` : ''}
    </div>`;
}

function huellaReporte(r) {
  return [
    r.lat,
    r.lon,
    r.prioridad,
    r.estado,
    r.codigo || '',
    r.canton || '',
    r.sector || '',
    r.contacto || '',
    r.telefono || '',
    r.personas ?? '',
    r.nivelAgua || '',
    r.estadoVivienda || '',
    r.personasAtrapadas ? 1 : 0,
    (r.vulnerables || []).join(','),
    r.foto || '',
  ].join('|');
}

export default function MapaMonitoreo({
  wrf,
  cantones,
  reportes,
  puntosSeguros = [],
  preAlertas = [],
  preAmenazas = [],
  paso,
  capas,
  seleccionId,
  onSeleccion,
  visible = true,
  pantallaCompleta = false,
}) {
  const contenedor = useRef(null);
  const mapa = useRef(null);
  const grupos = useRef({});
  const renderer = useRef(null);
  const marcadores = useRef(new Map());
  const reportesRef = useRef(reportes);
  const onSeleccionRef = useRef(onSeleccion);
  const popupTimerRef = useRef(null);

  reportesRef.current = reportes;
  onSeleccionRef.current = onSeleccion;

  useEffect(() => {
    const m = L.map(contenedor.current, { preferCanvas: true, zoomControl: true }).setView(
      MAPA_INICIAL.centro,
      MAPA_INICIAL.zoom
    );
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; Colaboradores de OpenStreetMap',
    }).addTo(m);
    m.attributionControl.addAttribution('Capa meteorológica referencial: Modelo WRF - INAMHI');
    renderer.current = L.canvas({ padding: 0.3 });
    grupos.current = {
      cantones: L.layerGroup(),
      lluvia: L.layerGroup(),
      puntosSeguros: L.layerGroup(),
      preAlertas: L.layerGroup(),
      preAmenazas: L.layerGroup(),
      reportes: L.layerGroup(),
    };
    mapa.current = m;

    const refrescarTamano = () => {
      if (!mapa.current) return;
      mapa.current.invalidateSize();
    };

    const t1 = setTimeout(refrescarTamano, 150);
    const t2 = setTimeout(refrescarTamano, 450);
    window.addEventListener('resize', refrescarTamano);

    let observer;
    if (typeof ResizeObserver !== 'undefined' && contenedor.current) {
      observer = new ResizeObserver(refrescarTamano);
      observer.observe(contenedor.current);
    }

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      if (popupTimerRef.current) clearTimeout(popupTimerRef.current);
      window.removeEventListener('resize', refrescarTamano);
      observer?.disconnect();
      marcadores.current.clear();
      m.remove();
      mapa.current = null;
    };
  }, []);

  useEffect(() => {
    if (!visible || !mapa.current) return;
    const t1 = setTimeout(() => mapa.current?.invalidateSize(), 60);
    const t2 = setTimeout(() => mapa.current?.invalidateSize(), 250);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [visible, pantallaCompleta]);

  useEffect(() => {
    const m = mapa.current;
    if (!m) return;
    ['cantones', 'lluvia', 'puntosSeguros', 'preAlertas', 'preAmenazas', 'reportes'].forEach((k) => {
      const g = grupos.current[k];
      if (!g) return;
      if (capas[k] && !m.hasLayer(g)) g.addTo(m);
      if (!capas[k] && m.hasLayer(g)) m.removeLayer(g);
    });
    grupos.current.puntosSeguros?.eachLayer((l) => l.bringToFront && l.bringToFront());
    grupos.current.preAlertas?.eachLayer((l) => l.bringToFront && l.bringToFront());
    grupos.current.preAmenazas?.eachLayer((l) => l.bringToFront && l.bringToFront());
    grupos.current.reportes?.eachLayer((l) => l.bringToFront && l.bringToFront());
  }, [capas, cantones, wrf, puntosSeguros, preAlertas, preAmenazas]);

  useEffect(() => {
    const g = grupos.current.cantones;
    if (!g || !cantones) return;
    g.clearLayers();
    L.geoJSON(cantones, {
      style: { color: '#0284C7', weight: 1.2, fillColor: '#0284C7', fillOpacity: 0.04 },
      onEachFeature: (f, layer) => {
        layer.bindTooltip(nombreCanton(f.properties), { sticky: true, className: 'pas-tooltip' });
        layer.on({
          mouseover: (e) => e.target.setStyle({ weight: 2.5, fillOpacity: 0.18 }),
          mouseout: (e) => e.target.setStyle({ weight: 1.2, fillOpacity: 0.04 }),
        });
      },
    }).addTo(g);
  }, [cantones]);

  useEffect(() => {
    const g = grupos.current.lluvia;
    if (!g || !wrf) return;
    dibujarLluvia(g, wrf, paso, renderer.current);
  }, [wrf, paso]);

  useEffect(() => {
    const g = grupos.current.puntosSeguros;
    if (!g) return;
    g.clearLayers();
    (puntosSeguros || []).forEach((p) => {
      if (!Number.isFinite(Number(p.lat)) || !Number.isFinite(Number(p.lon))) return;
      L.marker([Number(p.lat), Number(p.lon)], {
        icon: iconoPuntoSeguro(p.tipo),
        riseOnHover: true,
      })
        .bindPopup(popupPuntoSeguro(p))
        .addTo(g);
    });
  }, [puntosSeguros]);

  useEffect(() => {
    const g = grupos.current.preAlertas;
    if (!g) return;
    g.clearLayers();
    (preAlertas || []).forEach((pa) => {
      if (!Number.isFinite(Number(pa.lat)) || !Number.isFinite(Number(pa.lon))) return;
      L.marker([Number(pa.lat), Number(pa.lon)], {
        icon: iconoPreAlerta(pa.estado),
        riseOnHover: true,
      })
        .bindPopup(popupPreAlerta(pa))
        .addTo(g);
    });
  }, [preAlertas]);

  useEffect(() => {
    const g = grupos.current.preAmenazas;
    if (!g) return;
    g.clearLayers();
    (preAmenazas || []).forEach((item) => {
      if (!Number.isFinite(Number(item.lat)) || !Number.isFinite(Number(item.lon))) return;
      L.marker([Number(item.lat), Number(item.lon)], {
        icon: iconoPreAmenaza(item),
        riseOnHover: true,
      })
        .bindPopup(popupPreAmenaza(item))
        .addTo(g);
    });
  }, [preAmenazas]);

  useEffect(() => {
    const g = grupos.current.reportes;
    if (!g) return;

    const vigentes = new Set();
    (reportes || []).forEach((r) => {
      const lat = Number(r.lat);
      const lon = Number(r.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;

      vigentes.add(r.id);
      const nuevaHuella = huellaReporte(r);
      const entrada = marcadores.current.get(r.id);

      if (!entrada) {
        const mk = L.marker([lat, lon], {
          icon: iconoPin(r.prioridad, r.estado === 'atendido'),
          riseOnHover: true,
        })
          .bindPopup(popupReporte(r))
          .on('click', () => onSeleccionRef.current && onSeleccionRef.current(r.id))
          .addTo(g);
        marcadores.current.set(r.id, { marker: mk, huella: nuevaHuella });
      } else if (entrada.huella !== nuevaHuella) {
        entrada.marker.setLatLng([lat, lon]);
        entrada.marker.setIcon(iconoPin(r.prioridad, r.estado === 'atendido'));
        entrada.marker.setPopupContent(popupReporte(r));
        entrada.huella = nuevaHuella;
      }
    });

    for (const [id, entrada] of marcadores.current.entries()) {
      if (!vigentes.has(id)) {
        g.removeLayer(entrada.marker);
        marcadores.current.delete(id);
      }
    }
  }, [reportes]);

  useEffect(() => {
    const m = mapa.current;
    if (!m || !seleccionId) return;
    const r = (reportesRef.current || []).find((x) => x.id === seleccionId);
    const entrada = marcadores.current.get(seleccionId);
    const lat = Number(r?.lat);
    const lon = Number(r?.lon);
    if (r && entrada?.marker && Number.isFinite(lat) && Number.isFinite(lon)) {
      m.flyTo([lat, lon], Math.max(m.getZoom(), 11), { duration: 0.6 });
      if (popupTimerRef.current) clearTimeout(popupTimerRef.current);
      popupTimerRef.current = setTimeout(() => {
        entrada.marker.openPopup();
      }, 650);
    }
  }, [seleccionId]);

  return <div ref={contenedor} className="h-full w-full flex-1" aria-label="Mapa interactivo de monitoreo" />;
}