import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { MAPA_INICIAL } from '../lib/config.js';
import { nombreCanton } from '../lib/cantones.js';
import { dibujarLluvia } from './capaLluvia.js';
import { META_PRIORIDAD } from '../lib/prioridad.js';
import { ETIQUETA_AGUA, ETIQUETA_ESTADO, ETIQUETA_VIVIENDA, ETIQUETA_VULNERABLE } from '../lib/reportes.js';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));

function iconoPin(prioridad, atendido) {
  const color = META_PRIORIDAD[prioridad].color;
  return L.divIcon({
    className: '',
    html: `<div class="pas-pin ${prioridad === 'rojo' && !atendido ? 'pas-pin-pulso' : ''}" style="background:${color};opacity:${atendido ? 0.45 : 1}"></div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    popupAnchor: [0, -12],
  });
}

export function popupReporte(r) {
  const meta = META_PRIORIDAD[r.prioridad];
  const vul = (r.vulnerables || []).map((v) => ETIQUETA_VULNERABLE[v]).join(', ') || 'Ninguno';
  return `
    <div style="min-width:210px;font-family:inherit">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">
        <span style="background:${meta.color};color:#fff;font-weight:800;font-size:11px;padding:2px 8px;border-radius:999px">${meta.etiqueta}</span>
        <strong style="font-size:13px">${esc(r.id)}</strong>
      </div>
      <div style="font-size:13px;line-height:1.45">
        <b>${esc(r.canton)}</b> · ${esc(r.sector)}<br/>
        ${esc(r.contacto)} · <a href="tel:${esc(r.telefono)}">${esc(r.telefono)}</a><br/>
        Personas afectadas: <b>${esc(r.personas)}</b><br/>
        Agua: ${esc(ETIQUETA_AGUA[r.nivelAgua])}<br/>
        Vivienda: ${esc(ETIQUETA_VIVIENDA[r.estadoVivienda])}${r.personasAtrapadas ? ' · <b style="color:#DC2626">Personas atrapadas</b>' : ''}<br/>
        Vulnerables: ${esc(vul)}<br/>
        Estado: <b>${esc(ETIQUETA_ESTADO[r.estado])}</b>
      </div>
      ${r.foto ? `<img src="${r.foto}" alt="Evidencia" style="margin-top:6px;width:100%;border-radius:6px"/>` : ''}
    </div>`;
}

export default function MapaMonitoreo({
  wrf,
  cantones,
  reportes,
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
  const marcadores = useRef({});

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
      window.removeEventListener('resize', refrescarTamano);
      observer?.disconnect();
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
    ['cantones', 'lluvia', 'reportes'].forEach((k) => {
      const g = grupos.current[k];
      if (capas[k] && !m.hasLayer(g)) g.addTo(m);
      if (!capas[k] && m.hasLayer(g)) m.removeLayer(g);
    });
    grupos.current.reportes.eachLayer((l) => l.bringToFront && l.bringToFront());
  }, [capas, cantones, wrf]);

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
    const g = grupos.current.reportes;
    if (!g) return;
    g.clearLayers();
    marcadores.current = {};
    reportes.forEach((r) => {
      const mk = L.marker([r.lat, r.lon], { icon: iconoPin(r.prioridad, r.estado === 'atendido'), riseOnHover: true })
        .bindPopup(popupReporte(r))
        .on('click', () => onSeleccion && onSeleccion(r.id))
        .addTo(g);
      marcadores.current[r.id] = mk;
    });
  }, [reportes, onSeleccion]);

  useEffect(() => {
    const m = mapa.current;
    if (!m || !seleccionId) return;
    const r = reportes.find((x) => x.id === seleccionId);
    const mk = marcadores.current[seleccionId];
    if (r && mk) {
      m.flyTo([r.lat, r.lon], Math.max(m.getZoom(), 11), { duration: 0.6 });
      setTimeout(() => mk.openPopup(), 650);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seleccionId]);

  return <div ref={contenedor} className="h-full w-full flex-1" aria-label="Mapa interactivo de monitoreo" />;
}
```[cite: 13]

---

### 2. `src/pages/Dashboard.jsx`

```jsx
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth, ETIQUETA_ROL } from '../lib/auth.js';
import {
  calcularKpis,
  reintentarRechazados,
  sincronizarCola,
  useEstadoReportes,
  useReportes,
} from '../lib/reportes.js';
import { useDatosClima } from '../lib/useDatosClima.js';
import { useUmbral } from '../lib/umbral.js';
import { maximoPaso } from '../lib/wrf.js';
import { LogoPAS, NombrePAS, InsigniaModoDatos } from '../components/Marca.jsx';
import MapaMonitoreo from '../components/MapaMonitoreo.jsx';
import TimelineWRF from '../components/TimelineWRF.jsx';
import PanelTriaje from '../components/PanelTriaje.jsx';
import PanelAdmin from '../components/PanelAdmin.jsx';

function Kpi({ titulo, valor, color, texto = 'text-white', sub }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-3 py-2" style={{ background: color }}>
      <div className={`text-2xl font-black leading-none tabular-nums sm:text-4xl ${texto}`}>{valor}</div>
      <div className={`min-w-0 leading-tight ${texto}`}>
        <div className="truncate text-xs font-extrabold uppercase tracking-wide sm:text-sm">{titulo}</div>
        <div className="hidden truncate text-[11px] opacity-90 sm:block">{sub}</div>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { usuario, cerrarSesion } = useAuth();
  const nav = useNavigate();
  const reportes = useReportes();
  const estadoSync = useEstadoReportes();
  const clima = useDatosClima();
  const [umbral, setUmbral] = useUmbral();

  const [paso, setPaso] = useState(0);
  const [capas, setCapas] = useState({ cantones: true, lluvia: true, reportes: true });
  const [capasAbiertas, setCapasAbiertas] = useState(false);
  const [timelineAbierto, setTimelineAbierto] = useState(true);
  const [mapaPantallaCompleta, setMapaPantallaCompleta] = useState(false);
  const [seleccionId, setSeleccionId] = useState(null);
  const [adminAbierto, setAdminAbierto] = useState(false);
  const [vistaMovil, setVistaMovil] = useState('mapa'); // mapa | reportes
  const [enLinea, setEnLinea] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);

  const kpis = useMemo(() => calcularKpis(reportes), [reportes]);
  const esAdmin = usuario?.rol === 'admin';
  const totalPendientes = estadoSync.pendientes + estadoSync.rechazadas;

  useEffect(() => {
    const on = () => setEnLinea(true);
    const off = () => setEnLinea(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  const maxMm = useMemo(() => (clima.wrf ? maximoPaso(clima.wrf, paso) : 0), [clima.wrf, paso]);

  const alternarCapa = (k) => setCapas((c) => ({ ...c, [k]: !c[k] }));

  const salir = async () => {
    await cerrarSesion();
    nav('/login', { replace: true });
  };

  const seleccionar = (id) => {
    setSeleccionId(id);
    setMapaPantallaCompleta(false);
    setVistaMovil('mapa');
  };

  const manejarSincronizar = async () => {
    if (estadoSync.rechazadas > 0) {
      await reintentarRechazados();
      return;
    }
    await sincronizarCola();
  };

  const enPantallaCompletaMovil = vistaMovil === 'mapa' && mapaPantallaCompleta;

  return (
    <div className="flex min-h-dvh flex-col bg-pizarra text-humo lg:h-dvh lg:overflow-hidden">
      {!enPantallaCompletaMovil && (
        <header className="shrink-0 border-b border-white/10 bg-pizarra">
          <div className="flex flex-wrap items-center gap-2 px-3 py-2">
            <div className="flex items-center gap-2">
              <LogoPAS tamano={34} />
              <NombrePAS subtitulo={false} />
            </div>
            <div className="hidden text-xs font-semibold uppercase tracking-widest text-cian-claro md:block">
              Centro de Monitoreo
            </div>

            <div className="ml-auto flex flex-wrap items-center gap-1.5 sm:gap-2">
              <InsigniaModoDatos modo={clima.modo} />

              <span
                className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                  enLinea ? 'bg-slate-700 text-slate-200' : 'bg-amber-900 text-amber-200'
                }`}
              >
                {enLinea ? 'En línea' : 'Sin conexión'}
              </span>

              <button
                type="button"
                onClick={manejarSincronizar}
                disabled={estadoSync.sincronizando || !enLinea || totalPendientes === 0}
                className={`min-h-[36px] rounded-xl px-3 text-xs font-extrabold transition sm:text-sm ${
                  estadoSync.rechazadas > 0
                    ? 'bg-critico text-white hover:brightness-110'
                    : totalPendientes > 0
                      ? 'bg-urgente text-white hover:brightness-110'
                      : 'bg-pizarra-700 text-slate-300 disabled:opacity-60'
                }`}
              >
                {estadoSync.sincronizando
                  ? 'Sincronizando…'
                  : estadoSync.rechazadas > 0
                    ? `Reintentar (${estadoSync.rechazadas})`
                    : estadoSync.pendientes > 0
                      ? `Sincronizar (${estadoSync.pendientes})`
                      : 'Sincronizado'}
              </button>

              <span className="rounded-lg bg-pizarra-700 px-2.5 py-1 text-xs sm:text-sm">
                <b>{usuario?.nombre}</b> · <span className="text-cian-claro">{ETIQUETA_ROL[usuario?.rol]}</span>
              </span>

              {esAdmin && (
                <button
                  type="button"
                  onClick={() => setAdminAbierto(true)}
                  className="min-h-[36px] rounded-xl bg-pizarra-700 px-3 text-xs font-bold hover:bg-pizarra-600 sm:text-sm"
                >
                  ⚙ Administración
                </button>
              )}

              <button
                type="button"
                onClick={salir}
                className="min-h-[36px] rounded-xl bg-white/10 px-3 text-xs font-bold hover:bg-white/20 sm:text-sm"
              >
                Cerrar sesión
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-stretch gap-2 px-3 pb-2.5">
            <div className="grid min-w-0 flex-1 grid-cols-2 gap-1.5 sm:gap-2 lg:grid-cols-4">
              <Kpi titulo="Críticos" valor={kpis.criticos} color="#DC2626" sub="Atención inmediata" />
              <Kpi titulo="Urgentes" valor={kpis.urgentes} color="#D97706" sub="Atención prioritaria" />
              <Kpi titulo="Preventivos" valor={kpis.preventivos} color="#16A34A" sub="Monitoreo" />
              <Kpi titulo="Atendidos" valor={kpis.atendidos} color="#0284C7" sub="Casos cerrados" />
            </div>

            <div className="grid w-full grid-cols-2 gap-1.5 sm:flex sm:w-auto sm:gap-2">
              <Link to="/reportar" className="btn-primario !min-h-[44px] !px-3 !text-sm sm:!min-h-[50px]">
                ＋ Nuevo reporte
              </Link>
              <button
                type="button"
                onClick={() => setVistaMovil('reportes')}
                className="btn-claro !min-h-[44px] !px-3 !text-sm lg:hidden"
              >
                {esAdmin ? `Todos los reportes (${reportes.length})` : `Mis reportes (${reportes.length})`}
              </button>
              <Link
                to="/comunidad"
                className="btn-claro col-span-2 !min-h-[42px] !px-3 !text-sm sm:col-span-1 sm:!min-h-[50px]"
              >
                Hub Ciudadano
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1 border-t border-white/10 p-1.5 lg:hidden">
            {[
              ['mapa', '🗺 Mapa'],
              ['reportes', `${esAdmin ? '📋 Reportes' : '📋 Mis reportes'} (${reportes.length})`],
            ].map(([k, t]) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setVistaMovil(k);
                  if (k !== 'mapa') setMapaPantallaCompleta(false);
                }}
                className={`min-h-[40px] rounded-lg text-sm font-bold ${
                  vistaMovil === k ? 'bg-cian text-white' : 'bg-pizarra-700 text-slate-300'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </header>
      )}

      <main className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <section
          className={`relative min-w-0 flex-1 lg:min-h-0 lg:basis-[70%] ${
            vistaMovil === 'mapa'
              ? enPantallaCompletaMovil
                ? 'fixed inset-0 z-[1050] flex h-dvh w-screen flex-col bg-pizarra'
                : 'flex h-[74dvh] flex-col'
              : 'hidden'
          } lg:block`}
        >
          <MapaMonitoreo
            wrf={clima.wrf}
            cantones={clima.cantones}
            reportes={reportes}
            paso={paso}
            capas={capas}
            seleccionId={seleccionId}
            onSeleccion={setSeleccionId}
            visible={vistaMovil === 'mapa'}
            pantallaCompleta={enPantallaCompletaMovil}
          />

          <div className="absolute right-2.5 top-2.5 z-[1000] lg:hidden">
            <button
              type="button"
              onClick={() => setMapaPantallaCompleta((v) => !v)}
              className="min-h-[38px] rounded-xl bg-pizarra/95 px-3 text-xs font-extrabold text-humo shadow-xl ring-1 ring-white/15 active:scale-[0.98]"
            >
              {mapaPantallaCompleta ? '↙ Salir pantalla completa' : '⛶ Pantalla completa'}
            </button>
          </div>

          <div className="absolute left-2.5 top-2.5 z-[1000] sm:left-3 sm:top-3">
            <button
              type="button"
              onClick={() => setCapasAbiertas((v) => !v)}
              aria-expanded={capasAbiertas}
              className="flex min-h-[38px] items-center gap-2 rounded-xl bg-pizarra/95 px-3 text-xs font-extrabold uppercase tracking-wider text-cian-claro shadow-xl ring-1 ring-white/15"
            >
              <span>Capas</span>
              <span>{capasAbiertas ? '▴' : '▾'}</span>
            </button>

            {capasAbiertas && (
              <div className="mt-1.5 w-48 rounded-xl bg-pizarra/95 p-2.5 text-humo shadow-2xl ring-1 ring-white/10 sm:w-52 sm:p-3">
                {[
                  ['cantones', 'Límites cantonales'],
                  ['lluvia', 'Pronóstico WRF'],
                  ['reportes', 'Reportes PAS'],
                ].map(([k, t]) => (
                  <label
                    key={k}
                    className="flex min-h-[36px] cursor-pointer items-center gap-2 text-xs font-semibold sm:min-h-[40px] sm:text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={capas[k]}
                      onChange={() => alternarCapa(k)}
                      className="h-4 w-4 accent-sky-500 sm:h-5 sm:w-5"
                    />
                    {t}
                  </label>
                ))}
                {clima.wrf && capas.lluvia && (
                  <div
                    className={`mt-1.5 rounded-lg px-2 py-1 text-xs font-bold ${
                      maxMm >= umbral ? 'bg-critico text-white' : 'bg-pizarra-700 text-slate-200'
                    }`}
                  >
                    Máx. del bloque: {maxMm.toFixed(1)} mm/3 h{maxMm >= umbral ? ' · ALERTA' : ''}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="pointer-events-none absolute inset-x-2.5 bottom-4 z-[1000] mx-auto max-w-3xl sm:inset-x-3 sm:bottom-6">
            <div className="pointer-events-auto mb-1.5 flex justify-center">
              <button
                type="button"
                onClick={() => setTimelineAbierto((v) => !v)}
                aria-expanded={timelineAbierto}
                className="flex min-h-[32px] items-center gap-1.5 rounded-full bg-pizarra/95 px-3 text-xs font-extrabold uppercase tracking-wider text-cian-claro shadow-lg ring-1 ring-white/15"
              >
                <span>Pronóstico</span>
                <span>{timelineAbierto ? '▾' : '▴'}</span>
              </button>
            </div>
            {timelineAbierto && (
              <div className="pointer-events-auto">
                <TimelineWRF pasos={clima.wrf?.pasos} paso={paso} setPaso={setPaso} deshabilitado={!clima.wrf} />
              </div>
            )}
          </div>
        </section>

        <aside
          className={`min-h-0 w-full flex-1 border-t border-white/10 lg:block lg:w-auto lg:flex-none lg:basis-[30%] lg:min-w-[340px] lg:max-w-[460px] lg:border-l lg:border-t-0 ${
            vistaMovil === 'reportes' ? 'flex flex-col' : 'hidden'
          }`}
        >
          <PanelTriaje usuario={usuario} reportes={reportes} seleccionId={seleccionId} onSeleccion={seleccionar} />
        </aside>
      </main>

      {esAdmin && (
        <PanelAdmin
          abierto={adminAbierto}
          onCerrar={() => setAdminAbierto(false)}
          umbral={umbral}
          setUmbral={setUmbral}
        />
      )}
    </div>
  );
}
```[cite: 12]

---

### 3. `src/index.css`

```css
@tailwind base;
@tailwind components;
@tailwind utilities;

html, body, #root { height: 100%; }
body {
  margin: 0;
  background: #F8FAFC;
  color: #0F172A;
  font-family: "Segoe UI", system-ui, -apple-system, Roboto, Helvetica, Arial, sans-serif;
  -webkit-tap-highlight-color: transparent;
}

/* Botones y campos grandes para uso bajo estrés */
@layer components {
  .btn {
    @apply inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-5 py-3 text-base font-bold transition active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-cyan-300 disabled:cursor-not-allowed disabled:opacity-50;
  }
  .btn-primario { @apply btn bg-cian text-white hover:brightness-110; }
  .btn-oscuro { @apply btn bg-pizarra text-humo hover:bg-pizarra-700; }
  .btn-claro { @apply btn bg-white text-pizarra ring-2 ring-slate-300 hover:bg-slate-100; }
  .campo {
    @apply min-h-[48px] w-full rounded-xl border-2 border-slate-300 bg-white px-4 py-3 text-base text-pizarra placeholder:text-slate-400 focus:border-cian focus:outline-none focus:ring-4 focus:ring-cyan-200;
  }
  .etiqueta { @apply mb-1.5 block text-sm font-bold text-pizarra; }
}

/* Pines del mapa */
.pas-pin {
  width: 26px; height: 26px; border-radius: 50% 50% 50% 0; transform: rotate(-45deg);
  border: 3px solid #fff; box-shadow: 0 2px 8px rgba(0,0,0,.45);
}
.pas-pin-pulso { animation: pas-pulso 1.6s ease-out infinite; }
@keyframes pas-pulso {
  0% { box-shadow: 0 0 0 0 rgba(220,38,38,.65), 0 2px 8px rgba(0,0,0,.45); }
  100% { box-shadow: 0 0 0 16px rgba(220,38,38,0), 0 2px 8px rgba(0,0,0,.45); }
}
.pas-albergue {
  width: 28px; height: 28px; border-radius: 8px; background: #0284C7; color: #fff; border: 3px solid #fff;
  display: flex; align-items: center; justify-content: center; font-weight: 900; font-size: 15px; box-shadow: 0 2px 8px rgba(0,0,0,.4);
}
.pas-tooltip { font-weight: 700; font-size: 13px; }

/* Leaflet: atribución discreta y tamaño completo */
.leaflet-control-attribution { font-size: 10px !important; background: rgba(15,23,42,.78) !important; color: #E2E8F0 !important; }
.leaflet-control-attribution a { color: #7DD3FC !important; }
.leaflet-container { width: 100%; height: 100%; font-family: inherit; }

/* Scroll del panel de triaje */
.scroll-fino::-webkit-scrollbar { width: 8px; }
.scroll-fino::-webkit-scrollbar-thumb { background: #475569; border-radius: 8px; }

