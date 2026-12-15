import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth, ETIQUETA_ROL } from '../lib/auth.js';
import {
  calcularKpis,
  reintentarRechazados,
  sincronizarCola,
  useEstadoReportes,
  useReportes,
} from '../lib/reportes.js';
import { usePuntosSeguros } from '../lib/puntosSeguros.js';
import { usePreAlertas } from '../lib/preAlertas.js';
import { usePreAmenazas } from '../lib/preAmenazas.js';
import { useDatosClima } from '../lib/useDatosClima.js';
import { useUmbral } from '../lib/umbral.js';
import { maximoPaso } from '../lib/wrf.js';
import { LogoPAS, NombrePAS, InsigniaModoDatos } from '../components/Marca.jsx';
import MapaMonitoreo from '../components/MapaMonitoreo.jsx';
import TimelineWRF from '../components/TimelineWRF.jsx';
import PanelTriaje from '../components/PanelTriaje.jsx';
import Icono from '../components/Iconos.jsx';

const CLASE_FOCO =
  'transition focus:outline-none focus-visible:ring-2 focus-visible:ring-cian-claro focus-visible:ring-offset-2 focus-visible:ring-offset-pizarra active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50';

const KPIS = [
  { clave: 'rojo', campo: 'criticos', titulo: 'Críticos', sub: 'Atención inmediata', color: '#EF4444', texto: 'text-red-400', fondoActivo: 'bg-red-500/10' },
  { clave: 'amarillo', campo: 'urgentes', titulo: 'Urgentes', sub: 'Atención prioritaria', color: '#F59E0B', texto: 'text-amber-400', fondoActivo: 'bg-amber-500/10' },
  { clave: 'verde', campo: 'preventivos', titulo: 'Preventivos', sub: 'Monitoreo', color: '#22C55E', texto: 'text-emerald-400', fondoActivo: 'bg-emerald-500/10' },
  { clave: 'atendido', campo: 'atendidos', titulo: 'Atendidos', sub: 'Casos cerrados', color: '#38BDF8', texto: 'text-sky-400', fondoActivo: 'bg-sky-500/10' },
];

const ITEMS_NUEVO = [
  { to: '/reportar', icono: 'flag', titulo: 'Nuevo reporte', desc: 'Registrar una emergencia con ubicación y personas afectadas' },
  { to: '/pre-amenazas', icono: 'alert', titulo: 'Nueva pre-amenaza', desc: 'Registrar poste, cable, hueco o riesgo externo en vía' },
  { to: '/puntos-seguros', icono: 'home', titulo: 'Nuevo punto seguro', desc: 'Agregar un albergue o centro de acopio al mapa' },
  { to: '/entidades', icono: 'building', titulo: 'Nueva entidad', desc: 'Dar de alta una institución de respuesta', soloAdmin: true },
];

const TONO_SYNC = {
  rojo: { caja: 'border-red-500/50 bg-red-500/15 text-red-200', punto: 'bg-red-400', hover: 'hover:bg-red-500/25' },
  ambar: { caja: 'border-amber-500/50 bg-amber-500/15 text-amber-200', punto: 'bg-amber-400', hover: 'hover:bg-amber-500/25' },
  ok: { caja: 'border-white/10 bg-slate-900 text-slate-300', punto: 'bg-emerald-400', hover: '' },
};

const iniciales = (nombre = '') =>
  nombre
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || '?';

function useCierreExterno(abierto, cerrar, nombre) {
  useEffect(() => {
    if (!abierto) return undefined;
    const fuera = (e) => {
      if (!e.target.closest?.(`[data-menu="${nombre}"]`)) cerrar();
    };
    const esc = (e) => {
      if (e.key === 'Escape') cerrar();
    };
    document.addEventListener('pointerdown', fuera);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', fuera);
      document.removeEventListener('keydown', esc);
    };
  }, [abierto, cerrar, nombre]);
}

function Kpi({ def, valor, activo, onClick, compacto = false }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activo}
      aria-label={`${def.titulo}: ${valor}. ${activo ? 'Quitar filtro' : 'Filtrar la lista'}`}
      className={`relative flex min-w-0 items-center rounded-lg border text-left ${CLASE_FOCO} ${
        compacto ? 'shrink-0 snap-start gap-2 py-1.5 pl-3 pr-3.5' : 'gap-3.5 px-4 py-2'
      } ${activo ? `${def.fondoActivo} border-white/30` : 'border-white/10 bg-slate-900/70 hover:bg-slate-900'}`}
      style={{ boxShadow: `inset 3px 0 0 ${def.color}${activo ? `, 0 0 0 1px ${def.color}66` : ''}` }}
    >
      <span
        className={`font-black leading-none tabular-nums ${def.texto} ${compacto ? 'text-2xl' : 'text-3xl xl:text-4xl'}`}
      >
        {valor}
      </span>
      <span className="min-w-0 leading-tight">
        <span className={`block truncate font-semibold text-slate-100 ${compacto ? 'text-xs' : 'text-sm'}`}>
          {def.titulo}
        </span>
        {!compacto && <span className="block truncate text-xs text-slate-400">{def.sub}</span>}
      </span>
      {def.clave === 'rojo' && valor > 0 && (
        <i
          aria-hidden="true"
          className={`absolute h-2 w-2 animate-pulse rounded-full bg-red-500 motion-reduce:animate-none ${
            compacto ? 'right-1.5 top-1.5' : 'right-3 top-3'
          }`}
        />
      )}
      {activo && !compacto && (
        <span className="absolute bottom-1.5 right-3 text-[10px] font-semibold text-slate-300">Filtrando</span>
      )}
    </button>
  );
}

function MenuUsuario({ usuario, esAdmin, modo, movil, onCerrar, onSalir }) {
  const claseItem = `flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm font-medium text-slate-200 hover:bg-white/10 focus:bg-white/10 focus:outline-none`;
  return (
    <div
      role="menu"
      aria-label="Cuenta"
      className="absolute right-0 top-full z-[1100] mt-2 w-60 rounded-xl border border-white/10 bg-slate-900 p-1.5 text-humo shadow-2xl"
    >
      <div className="px-2.5 pb-2 pt-1.5">
        <div className="text-sm font-semibold">{usuario?.nombre}</div>
        <div className="text-xs text-cian-claro">{ETIQUETA_ROL[usuario?.rol]}</div>
        {movil && (
          <div className="mt-2">
            <InsigniaModoDatos modo={modo} />
          </div>
        )}
      </div>
      <div className="border-t border-white/10 pt-1">
        {esAdmin && (
          <Link to="/admin" role="menuitem" onClick={onCerrar} className={claseItem}>
            <Icono n="sliders" size={16} />
            Administración
          </Link>
        )}
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onCerrar();
            onSalir();
          }}
          className={`${claseItem} text-red-300`}
        >
          <Icono n="logout" size={16} />
          Cerrar sesión
        </button>
      </div>
    </div>
  );
}

function FabNuevo({ abierto, setAbierto, items }) {
  return (
    <div className="relative">
      {abierto && (
        <div
          role="menu"
          aria-label="Opciones para crear o registrar"
          className="absolute bottom-full right-0 mb-2 flex flex-col items-end gap-2"
        >
          {[...items].reverse().map((i) => (
            <Link
              key={i.to}
              to={i.to}
              role="menuitem"
              onClick={() => setAbierto(false)}
              className={`flex h-11 items-center gap-2.5 whitespace-nowrap rounded-full border border-white/15 bg-slate-900 pl-3 pr-4 text-sm font-semibold text-humo shadow-xl ${CLASE_FOCO}`}
            >
              <span className="text-sky-300">
                <Icono n={i.icono} size={18} />
              </span>
              {i.titulo}
            </Link>
          ))}
        </div>
      )}
      <button
        type="button"
        onClick={() => setAbierto(!abierto)}
        aria-expanded={abierto}
        aria-haspopup="menu"
        aria-label="Nuevo: crear un registro"
        className={`flex h-12 items-center gap-2 rounded-full bg-sky-500 pl-4 pr-5 text-sm font-bold text-slate-950 shadow-xl shadow-sky-500/30 hover:bg-sky-400 ${CLASE_FOCO}`}
      >
        <Icono n="plus" size={20} className={`transition ${abierto ? 'rotate-45' : ''}`} />
        Nuevo
      </button>
    </div>
  );
}

export default function Dashboard() {
  const { usuario, cerrarSesion, requiereConfirmacion, confirmarContinuidad } = useAuth();
  const nav = useNavigate();
  const reportes = useReportes();
  const puntosSeguros = usePuntosSeguros();
  const preAlertas = usePreAlertas();
  const preAmenazas = usePreAmenazas();
  const estadoSync = useEstadoReportes();
  const clima = useDatosClima();
  const [umbral] = useUmbral();

  const [paso, setPaso] = useState(0);
  const [capas, setCapas] = useState({
    cantones: true,
    lluvia: true,
    puntosSeguros: true,
    preAlertas: true,
    preAmenazas: true,
    reportes: true,
  });
  const [capasAbiertas, setCapasAbiertas] = useState(false);
  const [timelineAbierto, setTimelineAbierto] = useState(true);
  const [mapaPantallaCompleta, setMapaPantallaCompleta] = useState(false);
  const [seleccionId, setSeleccionId] = useState(null);
  const [vistaMovil, setVistaMovil] = useState('mapa');
  const [enLinea, setEnLinea] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [menuCrearAbierto, setMenuCrearAbierto] = useState(false);
  const [menuUsuarioAbierto, setMenuUsuarioAbierto] = useState(false);
  const [filtroEstado, setFiltroEstado] = useState('todos');
  const [filtroSemaforo, setFiltroSemaforo] = useState('todos');

  const kpis = useMemo(() => calcularKpis(reportes), [reportes]);
  const esAdmin = usuario?.rol === 'admin';
  const totalPendientes = estadoSync.pendientes + estadoSync.rechazadas;
  const itemsNuevo = ITEMS_NUEVO.filter((i) => !i.soloAdmin || esAdmin);

  const cerrarCrear = useCallback(() => setMenuCrearAbierto(false), []);
  const cerrarUsuario = useCallback(() => setMenuUsuarioAbierto(false), []);
  useCierreExterno(menuCrearAbierto, cerrarCrear, 'crear');
  useCierreExterno(menuUsuarioAbierto, cerrarUsuario, 'usuario');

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

  const kpiActivo = (k) =>
    k === 'atendido'
      ? filtroEstado === 'atendido' && filtroSemaforo === 'todos'
      : filtroSemaforo === k && filtroEstado === 'todos';

  const alternarKpi = (k) => {
    if (kpiActivo(k)) {
      setFiltroEstado('todos');
      setFiltroSemaforo('todos');
      return;
    }
    if (k === 'atendido') {
      setFiltroEstado('atendido');
      setFiltroSemaforo('todos');
    } else {
      setFiltroEstado('todos');
      setFiltroSemaforo(k);
    }
    setMapaPantallaCompleta(false);
    setVistaMovil('reportes');
  };

  const textoSync = estadoSync.sincronizando
    ? 'Sincronizando…'
    : estadoSync.rechazadas > 0
      ? `Reintentar (${estadoSync.rechazadas})`
      : estadoSync.pendientes > 0
        ? `Sincronizar (${estadoSync.pendientes})`
        : 'Sincronizado';

  const mostrarBotonSync = enLinea && (totalPendientes > 0 || estadoSync.sincronizando);
  const etiquetaEstado = !enLinea
    ? totalPendientes > 0
      ? `Sin conexión · ${totalPendientes} en cola`
      : 'Sin conexión'
    : mostrarBotonSync
      ? textoSync
      : 'En línea · Sincronizado';
  const etiquetaCorta = !enLinea ? 'Sin conexión' : mostrarBotonSync ? textoSync : 'En línea';
  const tono =
    enLinea && estadoSync.rechazadas > 0 ? 'rojo' : !enLinea || totalPendientes > 0 ? 'ambar' : 'ok';

  const pastillaSync = (compacta) => {
    const t = TONO_SYNC[tono];
    const contenido = (
      <>
        <i className={`h-2 w-2 shrink-0 rounded-full ${t.punto}`} />
        <span className="truncate">{compacta ? etiquetaCorta : etiquetaEstado}</span>
      </>
    );
    const base = `flex h-9 items-center gap-2 rounded-md border px-3 text-xs font-semibold ${t.caja} ${
      compacta ? 'max-w-[9.5rem]' : ''
    }`;
    return mostrarBotonSync ? (
      <button
        type="button"
        onClick={manejarSincronizar}
        disabled={estadoSync.sincronizando}
        aria-label={`Estado de sincronización: ${etiquetaEstado}`}
        className={`${base} ${t.hover} ${CLASE_FOCO}`}
      >
        {contenido}
      </button>
    ) : (
      <span className={base}>{contenido}</span>
    );
  };

  const enPantallaCompletaMovil = vistaMovil === 'mapa' && mapaPantallaCompleta;

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-slate-950 text-humo">
      <span role="status" aria-live="polite" className="sr-only">
        {etiquetaEstado}
      </span>

      {/* ───── Cabecera de escritorio ───── */}
      <header className="relative z-[1100] hidden shrink-0 border-b border-white/10 bg-slate-950 lg:block">
        <div className="flex h-14 items-stretch gap-6 px-4">
          <div className="flex items-center gap-2.5">
            <LogoPAS tamano={32} />
            <NombrePAS subtitulo={false} />
            <span className="hidden text-xs font-medium text-cian-claro xl:block">Centro de monitoreo</span>
          </div>

          <nav aria-label="Principal" className="flex items-stretch gap-1">
            <span
              aria-current="page"
              className="flex items-center gap-2 border-b-2 border-sky-400 px-3 text-sm font-semibold text-white"
            >
              <Icono n="map" size={16} />
              Monitoreo
            </span>
            <Link
              to="/pre-alertas"
              aria-label={`Pre-alertas (${preAlertas.length})`}
              className={`flex items-center gap-2 border-b-2 border-transparent px-3 text-sm font-semibold text-slate-300 hover:text-white ${CLASE_FOCO}`}
            >
              <Icono n="bell" size={16} />
              Pre-alertas
              {preAlertas.length > 0 && (
                <span className="grid h-5 min-w-5 place-items-center rounded-full bg-violet-500 px-1.5 text-[11px] font-bold tabular-nums text-white">
                  {preAlertas.length}
                </span>
              )}
            </Link>
            <Link
              to="/pre-amenazas"
              aria-label={`Pre-amenazas (${preAmenazas.length})`}
              className={`flex items-center gap-2 border-b-2 border-transparent px-3 text-sm font-semibold text-slate-300 hover:text-white ${CLASE_FOCO}`}
            >
              <Icono n="alert" size={16} />
              Pre-amenazas
              {preAmenazas.length > 0 && (
                <span className="grid h-5 min-w-5 place-items-center rounded-full bg-amber-500 px-1.5 text-[11px] font-bold tabular-nums text-slate-950">
                  {preAmenazas.length}
                </span>
              )}
            </Link>
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <div className="hidden xl:block">
              <InsigniaModoDatos modo={clima.modo} />
            </div>

            {pastillaSync(false)}

            <div data-menu="crear" className="relative">
              <button
                type="button"
                onClick={() => setMenuCrearAbierto((v) => !v)}
                aria-expanded={menuCrearAbierto}
                aria-haspopup="menu"
                aria-label="Nuevo: crear un registro"
                className={`flex h-9 items-center gap-1.5 rounded-md bg-sky-500 pl-3 pr-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-sky-500/20 hover:bg-sky-400 ${CLASE_FOCO}`}
              >
                <Icono n="plus" size={16} />
                Nuevo
                <Icono n="chev" size={15} className={`transition ${menuCrearAbierto ? 'rotate-180' : ''}`} />
              </button>

              {menuCrearAbierto && (
                <div
                  role="menu"
                  aria-label="Opciones para crear o registrar"
                  className="absolute right-0 top-full z-[1100] mt-2 w-72 rounded-xl border border-white/10 bg-slate-900 p-1.5 text-humo shadow-2xl"
                >
                  {itemsNuevo.map((i) => (
                    <Link
                      key={i.to}
                      to={i.to}
                      role="menuitem"
                      onClick={cerrarCrear}
                      className="flex items-start gap-3 rounded-lg p-2.5 hover:bg-white/10 focus:bg-white/10 focus:outline-none"
                    >
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-sky-500/15 text-sky-300">
                        <Icono n={i.icono} size={18} />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-slate-50">{i.titulo}</span>
                        <span className="block text-xs leading-snug text-slate-400">{i.desc}</span>
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>

            <div data-menu="usuario" className="relative">
              <button
                type="button"
                onClick={() => setMenuUsuarioAbierto((v) => !v)}
                aria-expanded={menuUsuarioAbierto}
                aria-haspopup="menu"
                aria-label={`Cuenta de ${usuario?.nombre ?? 'usuario'}`}
                className={`flex h-9 items-center gap-2 rounded-md border border-white/10 bg-slate-900 pl-1.5 pr-2 hover:bg-slate-800 ${CLASE_FOCO}`}
              >
                <span className="grid h-6 w-6 place-items-center rounded-full bg-sky-500/20 text-[11px] font-bold text-sky-200">
                  {iniciales(usuario?.nombre)}
                </span>
                <span className="hidden text-left leading-tight xl:block">
                  <span className="block text-xs font-semibold">{usuario?.nombre}</span>
                  <span className="block text-[10px] text-cian-claro">{ETIQUETA_ROL[usuario?.rol]}</span>
                </span>
                <Icono n="chev" size={14} />
              </button>
              {menuUsuarioAbierto && (
                <MenuUsuario
                  usuario={usuario}
                  esAdmin={esAdmin}
                  modo={clima.modo}
                  onCerrar={cerrarUsuario}
                  onSalir={salir}
                />
              )}
            </div>
          </div>
        </div>

        <div
          role="group"
          aria-label="Indicadores de reportes"
          className="grid grid-cols-4 gap-3 px-4 pb-3 pt-1"
        >
          {KPIS.map((def) => (
            <Kpi
              key={def.clave}
              def={def}
              valor={kpis[def.campo]}
              activo={kpiActivo(def.clave)}
              onClick={() => alternarKpi(def.clave)}
            />
          ))}
        </div>
      </header>

      {/* ───── Cabecera móvil ───── */}
      {!enPantallaCompletaMovil && (
        <header className="relative z-[1100] shrink-0 border-b border-white/10 bg-slate-950 lg:hidden">
          <div className="flex h-12 items-center gap-2 px-4">
            <LogoPAS tamano={28} />
            <NombrePAS subtitulo={false} />
            {pastillaSync(true)}

            <div className="ml-auto flex items-center gap-1">
              <Link
                to="/pre-alertas"
                aria-label={`Pre-alertas (${preAlertas.length})`}
                className={`relative grid h-10 w-10 place-items-center rounded-lg text-slate-200 hover:bg-white/10 ${CLASE_FOCO}`}
              >
                <Icono n="bell" size={20} />
                {preAlertas.length > 0 && (
                  <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-violet-500 px-1 text-[10px] font-bold tabular-nums text-white">
                    {preAlertas.length}
                  </span>
                )}
              </Link>

              <Link
                to="/pre-amenazas"
                aria-label={`Pre-amenazas (${preAmenazas.length})`}
                className={`relative grid h-10 w-10 place-items-center rounded-lg text-slate-200 hover:bg-white/10 ${CLASE_FOCO}`}
              >
                <Icono n="alert" size={20} />
                {preAmenazas.length > 0 && (
                  <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-amber-500 px-1 text-[10px] font-bold tabular-nums text-slate-950">
                    {preAmenazas.length}
                  </span>
                )}
              </Link>

              <div data-menu="usuario" className="relative">
                <button
                  type="button"
                  onClick={() => setMenuUsuarioAbierto((v) => !v)}
                  aria-expanded={menuUsuarioAbierto}
                  aria-haspopup="menu"
                  aria-label="Menú de cuenta"
                  className={`grid h-10 w-10 place-items-center rounded-lg text-slate-200 hover:bg-white/10 ${CLASE_FOCO}`}
                >
                  <Icono n="menu" size={20} />
                </button>
                {menuUsuarioAbierto && (
                  <MenuUsuario
                    movil
                    usuario={usuario}
                    esAdmin={esAdmin}
                    modo={clima.modo}
                    onCerrar={cerrarUsuario}
                    onSalir={salir}
                  />
                )}
              </div>
            </div>
          </div>

          <div
            role="group"
            aria-label="Indicadores de reportes"
            className="flex snap-x snap-mandatory gap-2 overflow-x-auto px-4 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {KPIS.map((def) => (
              <Kpi
                key={def.clave}
                compacto
                def={def}
                valor={kpis[def.campo]}
                activo={kpiActivo(def.clave)}
                onClick={() => alternarKpi(def.clave)}
              />
            ))}
          </div>

          <div className="px-4 pb-2">
            <div
              role="tablist"
              aria-label="Cambiar vista en móvil"
              className="grid grid-cols-2 gap-0.5 rounded-xl border border-white/10 bg-slate-900 p-0.5"
            >
              {[
                ['mapa', 'map', 'Mapa'],
                ['reportes', 'list', `${esAdmin ? 'Reportes' : 'Mis reportes'} (${reportes.length})`],
              ].map(([k, icono, t]) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={vistaMovil === k}
                  onClick={() => {
                    setVistaMovil(k);
                    if (k !== 'mapa') setMapaPantallaCompleta(false);
                  }}
                  className={`flex h-9 items-center justify-center gap-2 rounded-[10px] text-sm font-semibold ${CLASE_FOCO} ${
                    vistaMovil === k
                      ? 'bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icono n={icono} size={16} />
                  {t}
                </button>
              ))}
            </div>
          </div>
        </header>
      )}

      <main className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <section
          aria-label="Mapa de monitoreo"
          className={`relative min-w-0 flex-1 flex-col lg:min-h-0 lg:basis-[70%] ${
            vistaMovil === 'mapa' ? 'flex min-h-0' : 'hidden'
          } lg:block`}
        >
          <MapaMonitoreo
            wrf={clima.wrf}
            cantones={clima.cantones}
            reportes={reportes}
            puntosSeguros={puntosSeguros}
            preAlertas={preAlertas}
            preAmenazas={preAmenazas}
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
              aria-pressed={mapaPantallaCompleta}
              aria-label={mapaPantallaCompleta ? 'Salir de pantalla completa' : 'Mapa en pantalla completa'}
              title={mapaPantallaCompleta ? 'Salir de pantalla completa' : 'Pantalla completa'}
              className={`grid h-10 w-10 place-items-center rounded-xl bg-slate-950/95 text-humo shadow-xl ring-1 ring-white/15 hover:bg-slate-900 ${CLASE_FOCO}`}
            >
              <Icono n={mapaPantallaCompleta ? 'collapse' : 'expand'} size={18} />
            </button>
          </div>

          <div className="absolute left-2.5 top-2.5 z-[1000] sm:left-3 sm:top-3">
            <button
              type="button"
              onClick={() => setCapasAbiertas((v) => !v)}
              aria-expanded={capasAbiertas}
              aria-label="Alternar capas del mapa"
              className={`flex h-10 items-center gap-2 rounded-xl bg-slate-950/95 px-3 text-xs font-semibold text-cian-claro shadow-xl ring-1 ring-white/15 hover:bg-slate-900 lg:h-9 ${CLASE_FOCO}`}
            >
              <Icono n="layers" size={15} />
              <span>Capas</span>
              <Icono n="chev" size={13} className={`transition ${capasAbiertas ? 'rotate-180' : ''}`} />
            </button>

            {capasAbiertas && (
              <div
                role="group"
                aria-label="Capas visibles en el mapa"
                className="mt-1.5 w-60 rounded-xl bg-slate-950/95 p-2.5 text-humo shadow-2xl ring-1 ring-white/10"
              >
                {[
                  ['cantones', 'Límites cantonales'],
                  ['lluvia', 'Pronóstico WRF'],
                  ['puntosSeguros', 'Puntos seguros / acopio'],
                  ['preAlertas', `Pre-alertas Telegram (${preAlertas.length})`],
                  ['preAmenazas', `Pre-amenazas (${preAmenazas.length})`],
                  ['reportes', 'Reportes PAS'],
                ].map(([k, t]) => (
                  <label
                    key={k}
                    className="flex min-h-[36px] cursor-pointer items-center gap-2.5 rounded-lg px-1 text-sm font-medium hover:bg-white/5"
                  >
                    <input
                      type="checkbox"
                      checked={capas[k]}
                      onChange={() => alternarCapa(k)}
                      className="h-4 w-4 accent-sky-500 focus-visible:ring-2 focus-visible:ring-cian-claro"
                    />
                    {t}
                  </label>
                ))}
                {clima.wrf && capas.lluvia && (
                  <div
                    className={`mt-1.5 rounded-lg px-2 py-1 text-xs font-bold ${
                      maxMm >= umbral ? 'bg-red-500/20 text-red-200' : 'bg-slate-800 text-slate-200'
                    }`}
                  >
                    Máx. del bloque: {maxMm.toFixed(1)} mm/3 h{maxMm >= umbral ? ' · Alerta' : ''}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="pointer-events-none absolute inset-x-2.5 bottom-4 z-[1000] mx-auto flex max-w-3xl flex-col sm:inset-x-3 sm:bottom-6">
            <div data-menu="crear" className="pointer-events-auto mb-2 flex justify-end lg:hidden">
              <FabNuevo abierto={menuCrearAbierto} setAbierto={setMenuCrearAbierto} items={itemsNuevo} />
            </div>

            <div className="pointer-events-auto mb-1.5 flex justify-center">
              <button
                type="button"
                onClick={() => setTimelineAbierto((v) => !v)}
                aria-expanded={timelineAbierto}
                aria-label="Alternar línea de tiempo del pronóstico"
                className={`flex h-8 items-center gap-1.5 rounded-full bg-slate-950/95 px-3 text-xs font-semibold text-cian-claro shadow-lg ring-1 ring-white/15 hover:bg-slate-900 ${CLASE_FOCO}`}
              >
                <span>Pronóstico</span>
                <Icono n="chev" size={14} className={`transition ${timelineAbierto ? '' : 'rotate-180'}`} />
              </button>
            </div>
            {timelineAbierto && (
              <div className="pointer-events-auto">
                <TimelineWRF
                  pasos={clima.wrf?.pasos}
                  paso={paso}
                  setPaso={setPaso}
                  deshabilitado={!clima.wrf}
                />
              </div>
            )}
          </div>
        </section>

        <aside
          aria-label="Panel de triaje y reportes"
          className={`relative min-h-0 w-full flex-1 border-t border-white/10 lg:block lg:w-auto lg:flex-none lg:basis-[30%] lg:min-w-[340px] lg:max-w-[460px] lg:border-l lg:border-t-0 ${
            vistaMovil === 'reportes' ? 'flex flex-col' : 'hidden'
          }`}
        >
          <PanelTriaje
            usuario={usuario}
            reportes={reportes}
            seleccionId={seleccionId}
            onSeleccion={seleccionar}
            filtroEstado={filtroEstado}
            setFiltroEstado={setFiltroEstado}
            filtroSemaforo={filtroSemaforo}
            setFiltroSemaforo={setFiltroSemaforo}
          />

          <div data-menu="crear" className="absolute bottom-4 right-4 z-10 lg:hidden">
            <FabNuevo abierto={menuCrearAbierto} setAbierto={setMenuCrearAbierto} items={itemsNuevo} />
          </div>
        </aside>
      </main>

      {requiereConfirmacion && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="titulo-confirmar-sesion"
          className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl bg-humo p-5 text-pizarra shadow-2xl">
            <h2 id="titulo-confirmar-sesion" className="text-lg font-black">
              Confirmar sesión activa
            </h2>
            <p className="mt-2 text-sm text-slate-700">
              Se detectó inactividad en el equipo. Confirma para continuar trabajando como{' '}
              <b>{usuario?.nombre}</b>. Tus reportes pendientes en cola se conservan intactos, tengas o no señal.
            </p>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={salir}
                className="min-h-[40px] rounded-xl bg-slate-200 px-4 text-sm font-bold text-slate-800 transition hover:bg-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-pizarra active:scale-[0.98]"
              >
                Cerrar sesión
              </button>
              <button
                type="button"
                onClick={confirmarContinuidad}
                className="btn-primario !min-h-[40px] !px-4 !text-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-cian active:scale-[0.98]"
              >
                Continuar sesión
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}