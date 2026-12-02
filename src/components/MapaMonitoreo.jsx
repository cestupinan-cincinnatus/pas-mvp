import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { MAPA_INICIAL } from '../lib/config.js';
import { nombreCanton } from '../lib/cantones.js';
import { dibujarLluvia } from './capaLluvia.js';
import { META_PRIORIDAD } from '../lib/prioridad.js';
import { ETIQUETA_AGUA, ETIQUETA_ESTADO, ETIQUETA_VIVIENDA, ETIQUETA_VULNERABLE } from '../lib/reportes.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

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

export default function MapaMonitoreo({ wrf, cantones, reportes, paso, capas, seleccionId, onSeleccion, visible = true }) {
  const contenedor = useRef(null);
  const mapa = useRef(null);
  const grupos = useRef({});
  const renderer = useRef(null);
  const marcadores = useRef({});

  useEffect(() => {
    const m = L.map(contenedor.current, { preferCanvas: true, zoomControl: true }).setView(MAPA_INICIAL.centro, MAPA_INICIAL.zoom);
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
    const t = setTimeout(() => mapa.current?.invalidateSize(), 60);
    return () => clearTimeout(t);
  }, [visible]);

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

  return <div ref={contenedor} className="h-full min-h-[340px] w-full" aria-label="Mapa interactivo de monitoreo" />;
}
```[cite: 17]

---

### 2. `src/components/PanelTriaje.jsx` (botón **Editar** por reporte + navegación a `/reportar` con el reporte)

```jsx
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { InsigniaPrioridad } from './Marca.jsx';
import { META_PRIORIDAD } from '../lib/prioridad.js';
import {
  ETIQUETA_AGUA,
  ETIQUETA_ESTADO,
  avanzarEstado,
  etiquetaReporte,
  ordenarPorGravedad,
  siguienteEstado,
} from '../lib/reportes.js';
import { CANTONES_LISTA } from '../lib/config.js';

const FILTROS_ESTADO = [
  ['todos', 'Todos'],
  ['pendiente', 'Pendiente'],
  ['en_atencion', 'En atención'],
  ['atendido', 'Atendido'],
];

const FILTROS_SEMAFORO = [
  ['todos', 'Todo semáforo'],
  ['rojo', 'Rojo'],
  ['amarillo', 'Amarillo'],
  ['verde', 'Verde'],
];

const ACCION = {
  pendiente: { texto: 'Iniciar atención →', clase: 'bg-critico text-white' },
  en_atencion: { texto: 'Marcar atendido ✓', clase: 'bg-urgente text-white' },
  atendido: { texto: 'Reabrir ↺', clase: 'bg-slate-600 text-white' },
};

function haceCuanto(iso) {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (min < 1) return 'justo ahora';
  if (min < 60) return `hace ${min} min`;
  return `hace ${Math.floor(min / 60)} h ${min % 60} min`;
}

export default function PanelTriaje({ usuario, reportes, seleccionId, onSeleccion }) {
  const nav = useNavigate();
  const [filtroEstado, setFiltroEstado] = useState('todos');
  const [filtroSemaforo, setFiltroSemaforo] = useState('todos');
  const [filtroCanton, setFiltroCanton] = useState('todos');
  const [busqueda, setBusqueda] = useState('');
  const [aviso, setAviso] = useState('');

  const cantones = useMemo(
    () => Array.from(new Set([...CANTONES_LISTA, ...reportes.map((r) => r.canton).filter(Boolean)])).sort((a, b) => a.localeCompare(b, 'es')),
    [reportes]
  );

  const lista = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const filtrada = reportes.filter((r) => {
      if (filtroEstado !== 'todos' && r.estado !== filtroEstado) return false;
      if (filtroSemaforo !== 'todos' && r.prioridad !== filtroSemaforo) return false;
      if (filtroCanton !== 'todos' && r.canton !== filtroCanton) return false;
      if (!q) return true;
      const codigoTexto = String(etiquetaReporte(r) || r.id || '').toLowerCase();
      const ubicacionTexto = `${r.canton || ''} ${r.sector || ''}`.toLowerCase();
      return codigoTexto.includes(q) || ubicacionTexto.includes(q);
    });
    return ordenarPorGravedad(filtrada).sort((a, b) => (a.estado === 'atendido') - (b.estado === 'atendido'));
  }, [reportes, filtroEstado, filtroSemaforo, filtroCanton, busqueda]);

  const alAvanzar = async (r) => {
    setAviso('');
    const res = await avanzarEstado(usuario, r);
    if (!res?.ok && res?.error) setAviso(res.error);
  };

  const abrirEdicion = (r) => {
    nav('/reportar', { state: { reporte: r } });
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-pizarra text-humo">
      <div className="space-y-2.5 border-b border-white/10 p-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-lg font-black">
            {usuario?.rol === 'admin' ? 'Todos los reportes' : 'Mis reportes'}
          </h2>
          <span className="text-xs text-slate-400">{lista.length} de {reportes.length} casos</span>
        </div>

        <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Filtrar por estado">
          {FILTROS_ESTADO.map(([k, t]) => (
            <button
              key={k}
              type="button"
              onClick={() => setFiltroEstado(k)}
              className={`min-h-[40px] rounded-lg px-1 text-xs font-bold transition ${
                filtroEstado === k ? 'bg-cian text-white' : 'bg-pizarra-700 text-slate-300 hover:bg-pizarra-600'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <select
            value={filtroCanton}
            onChange={(e) => setFiltroCanton(e.target.value)}
            aria-label="Filtrar por ubicación o cantón"
            className="min-h-[42px] w-full rounded-lg bg-pizarra-700 px-3 text-sm font-semibold text-humo focus:outline-none focus:ring-2 focus:ring-cian"
          >
            <option value="todos">Todas las ubicaciones</option>
            {cantones.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <select
            value={filtroSemaforo}
            onChange={(e) => setFiltroSemaforo(e.target.value)}
            aria-label="Filtrar por código de semaforización"
            className="min-h-[42px] w-full rounded-lg bg-pizarra-700 px-3 text-sm font-semibold text-humo focus:outline-none focus:ring-2 focus:ring-cian"
          >
            {FILTROS_SEMAFORO.map(([k, t]) => (
              <option key={k} value={k}>{t}</option>
            ))}
          </select>
        </div>

        <input
          type="search"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar por código (PAS-0001) o sector..."
          aria-label="Buscar por código o ubicación"
          className="min-h-[42px] w-full rounded-lg bg-pizarra-700 px-3 text-sm text-humo placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cian"
        />

        {aviso && (
          <div role="status" className="rounded-lg bg-amber-950 px-3 py-2 text-xs font-semibold text-amber-200 ring-1 ring-amber-500/40">
            {aviso}
          </div>
        )}
      </div>

      <ul className="scroll-fino min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3">
        {lista.length === 0 && (
          <li className="rounded-xl bg-pizarra-700 p-6 text-center text-sm text-slate-300">
            No hay reportes con estos filtros.
          </li>
        )}
        {lista.map((r) => {
          const meta = META_PRIORIDAD[r.prioridad] || META_PRIORIDAD.verde;
          const acc = ACCION[r.estado];
          const puedeAvanzar = Boolean(siguienteEstado(usuario?.rol, r.estado)) && !r.pendienteCreacion;
          const atendido = r.estado === 'atendido';
          const codigoMostrado = etiquetaReporte(r);
          const usadas = r.edicionesRealizadas ?? 0;
          const permitidas = r.edicionesPermitidas ?? 3;

          return (
            <li
              key={r.id}
              className={`overflow-hidden rounded-xl bg-pizarra-700 transition ${
                seleccionId === r.id ? 'ring-2 ring-cian-claro' : ''
              } ${atendido ? 'opacity-65' : ''}`}
              style={{ borderLeft: `6px solid ${meta.color}` }}
            >
              <button type="button" onClick={() => onSeleccion(r.id)} className="block w-full p-3 text-left">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <InsigniaPrioridad prioridad={r.prioridad} />
                    <span className="text-sm font-bold">{codigoMostrado}</span>
                  </div>
                  <span className="text-[11px] text-slate-400">{haceCuanto(r.creado)}</span>
                </div>
                <div className="mt-1.5 text-base font-bold leading-tight">
                  {r.canton} · {r.sector}
                </div>
                <div className="mt-1 text-xs text-slate-300">
                  {r.personas} {r.personas === 1 ? 'persona' : 'personas'} · {ETIQUETA_AGUA[r.nivelAgua] || r.nivelAgua}
                  {r.personasAtrapadas && <b className="text-red-400"> · ATRAPADAS</b>}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded bg-pizarra px-2 py-0.5 font-semibold text-slate-200">
                    {ETIQUETA_ESTADO[r.estado] || r.estado}
                  </span>
                  {usuario?.rol !== 'admin' && (
                    <span className="rounded bg-pizarra px-2 py-0.5 font-semibold text-slate-300">
                      Ediciones: {usadas}/{permitidas}
                    </span>
                  )}
                  {r.solicitudEdicion && (
                    <span className="rounded bg-amber-900 px-2 py-0.5 font-semibold text-amber-200">
                      Solicitud pendiente
                    </span>
                  )}
                  {!r.sincronizado && (
                    <span className="rounded bg-amber-900 px-2 py-0.5 font-semibold text-amber-300">
                      Pendiente de sincronizar
                    </span>
                  )}
                </div>
              </button>

              <div className="flex flex-wrap gap-2 px-3 pb-3">
                <button
                  type="button"
                  onClick={() => abrirEdicion(r)}
                  className="min-h-[42px] rounded-lg bg-white/10 px-3 text-xs font-extrabold text-humo hover:bg-white/20"
                >
                  ✎ Editar
                </button>

                {acc && puedeAvanzar ? (
                  <button
                    type="button"
                    onClick={() => alAvanzar(r)}
                    className={`min-h-[42px] flex-1 rounded-lg px-3 text-xs font-extrabold transition hover:brightness-110 active:scale-[0.98] sm:text-sm ${acc.clase}`}
                  >
                    {acc.texto}
                  </button>
                ) : (
                  <span className="flex min-h-[42px] flex-1 items-center justify-center rounded-lg bg-pizarra px-2 text-xs font-semibold text-slate-400">
                    {r.pendienteCreacion ? 'Sincroniza para estado' : 'Cerrado (solo admin reabre)'}
                  </span>
                )}

                {r.telefono && (
                  <a
                    href={`tel:${r.telefono}`}
                    aria-label={`Llamar a ${r.contacto || codigoMostrado}`}
                    className="flex min-h-[42px] w-11 items-center justify-center rounded-lg bg-pizarra text-base hover:bg-pizarra-600"
                  >
                    📞
                  </a>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
```[cite: 18]

---

### 3. `src/pages/Dashboard.jsx` (botón para colapsar/ocultar KPIs y cabecera en móvil + `visible={vistaMovil === 'mapa'}`)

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
  const [seleccionId, setSeleccionId] = useState(null);
  const [adminAbierto, setAdminAbierto] = useState(false);
  const [vistaMovil, setVistaMovil] = useState('mapa'); // mapa | reportes
  const [ocultarPanelSuperior, setOcultarPanelSuperior] = useState(false);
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
    setVistaMovil('mapa');
  };

  const manejarSincronizar = async () => {
    if (estadoSync.rechazadas > 0) {
      await reintentarRechazados();
      return;
    }
    await sincronizarCola();
  };

  return (
    <div className="flex min-h-dvh flex-col bg-pizarra text-humo lg:h-dvh lg:overflow-hidden">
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
            <button
              type="button"
              onClick={() => setOcultarPanelSuperior((v) => !v)}
              className="min-h-[36px] rounded-xl bg-pizarra-700 px-2.5 text-xs font-bold text-cian-claro hover:bg-pizarra-600 lg:hidden"
            >
              {ocultarPanelSuperior ? '▾ Mostrar indicadores' : '▴ Ocultar indicadores'}
            </button>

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

            {!ocultarPanelSuperior && (
              <>
                <InsigniaModoDatos modo={clima.modo} />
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
              </>
            )}
          </div>
        </div>

        {!ocultarPanelSuperior && (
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
              <Link to="/comunidad" className="btn-claro col-span-2 !min-h-[42px] !px-3 !text-sm sm:col-span-1 sm:!min-h-[50px]">
                Hub Ciudadano
              </Link>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-1 border-t border-white/10 p-1.5 lg:hidden">
          {[
            ['mapa', '🗺 Mapa'],
            ['reportes', `${esAdmin ? '📋 Reportes' : '📋 Mis reportes'} (${reportes.length})`],
          ].map(([k, t]) => (
            <button
              key={k}
              type="button"
              onClick={() => setVistaMovil(k)}
              className={`min-h-[40px] rounded-lg text-sm font-bold ${
                vistaMovil === k ? 'bg-cian text-white' : 'bg-pizarra-700 text-slate-300'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </header>

      <main className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <section
          className={`relative min-h-[70dvh] min-w-0 flex-1 lg:min-h-0 lg:basis-[70%] ${
            vistaMovil === 'mapa' ? 'flex flex-col' : 'hidden'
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
          />

          <div className="absolute left-2.5 top-2.5 z-[1000] w-48 rounded-xl bg-pizarra/95 p-2.5 text-humo shadow-2xl ring-1 ring-white/10 sm:left-3 sm:top-3 sm:w-52 sm:p-3">
            <div className="mb-1 text-xs font-extrabold uppercase tracking-widest text-cian-claro">Capas</div>
            {[
              ['cantones', 'Límites cantonales'],
              ['lluvia', 'Pronóstico WRF'],
              ['reportes', 'Reportes PAS'],
            ].map(([k, t]) => (
              <label key={k} className="flex min-h-[36px] cursor-pointer items-center gap-2 text-xs font-semibold sm:min-h-[40px] sm:text-sm">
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

          <div className="pointer-events-none absolute inset-x-2.5 bottom-6 z-[1000] mx-auto max-w-3xl sm:inset-x-3 sm:bottom-8">
            <TimelineWRF pasos={clima.wrf?.pasos} paso={paso} setPaso={setPaso} deshabilitado={!clima.wrf} />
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
```[cite: 19]

---

### Flujo completo ahora

1. En **Mis reportes** / **Todos los reportes**, cada tarjeta tiene su botón **`✎ Editar`** y muestra `Ediciones: usadas/permitidas` para el operador[cite: 18].
2. Al pulsar **`✎ Editar`**, navega a `/reportar` cargando ese reporte: si aún tiene cupo (o es `admin`), guarda y suma `+1` edición; si ya llegó al límite, bloquea la edición y muestra el formulario para solicitar permiso al administrador[cite: 18].
3. En el celular, **▴ Ocultar indicadores** pliega los bloques superiores para dejar más espacio al mapa o a la lista de reportes[cite: 19].

---

### Estado del Listado Maestro

* [x] **Tarea 1 — SQL y RLS base:** Cerrada.
* [x] **Tarea 2 — Autenticación y sesión con Supabase Auth:** Cerrada.
* [x] **Tarea 3 — Asignación masiva, roles y permisos:** Cerrada.
* [~] **Tarea 4 — Auditoría de endpoints/funciones y pruebas de privilegios:** En curso — `MapaMonitoreo.jsx`, `PanelTriaje.jsx` y `Dashboard.jsx` actualizados con redibujado del mapa en móvil, colapso de indicadores y botón **Editar** por reporte; pendiente aplicar el SQL en Supabase y probar el flujo completo.
* [ ] **Tarea 5 — Seguridad HTTP, DNS, entorno, validación y rate limiting**