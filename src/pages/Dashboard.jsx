import { useEffect, useMemo, useRef, useState } from 'react';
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
import { useDatosClima } from '../lib/useDatosClima.js';
import { useUmbral } from '../lib/umbral.js';
import { maximoPaso } from '../lib/wrf.js';
import { LogoPAS, NombrePAS, InsigniaModoDatos } from '../components/Marca.jsx';
import MapaMonitoreo from '../components/MapaMonitoreo.jsx';
import TimelineWRF from '../components/TimelineWRF.jsx';
import PanelTriaje from '../components/PanelTriaje.jsx';

function Kpi({ titulo, valor, color, texto = 'text-white', sub }) {
  return (
    <div
      className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-3 py-2 ring-1 ring-white/10"
      style={{ background: color }}
    >
      <div className={`text-2xl font-black leading-none tabular-nums sm:text-4xl ${texto}`}>
        {valor}
      </div>
      <div className={`min-w-0 leading-tight ${texto}`}>
        <div className="truncate text-xs font-extrabold uppercase tracking-wide sm:text-sm">
          {titulo}
        </div>
        <div className="hidden truncate text-[11px] opacity-90 sm:block">{sub}</div>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { usuario, cerrarSesion, requiereConfirmacion, confirmarContinuidad } = useAuth();
  const nav = useNavigate();
  const reportes = useReportes();
  const puntosSeguros = usePuntosSeguros();
  const preAlertas = usePreAlertas();
  const estadoSync = useEstadoReportes();
  const clima = useDatosClima();
  const [umbral] = useUmbral();

  const [paso, setPaso] = useState(0);
  const [capas, setCapas] = useState({
    cantones: true,
    lluvia: true,
    puntosSeguros: true,
    preAlertas: true,
    reportes: true,
  });
  const [capasAbiertas, setCapasAbiertas] = useState(false);
  const [timelineAbierto, setTimelineAbierto] = useState(true);
  const [mapaPantallaCompleta, setMapaPantallaCompleta] = useState(false);
  const [seleccionId, setSeleccionId] = useState(null);
  const [vistaMovil, setVistaMovil] = useState('mapa'); // mapa | reportes
  const [enLinea, setEnLinea] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [menuCrearAbierto, setMenuCrearAbierto] = useState(false);
  const menuCrearRef = useRef(null);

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

  useEffect(() => {
    if (!menuCrearAbierto) return;
    const onClickFuera = (e) => {
      if (menuCrearRef.current && !menuCrearRef.current.contains(e.target)) {
        setMenuCrearAbierto(false);
      }
    };
    const onEsc = (e) => {
      if (e.key === 'Escape') setMenuCrearAbierto(false);
    };
    document.addEventListener('mousedown', onClickFuera);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onClickFuera);
      document.removeEventListener('keydown', onEsc);
    };
  }, [menuCrearAbierto]);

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
                <b>{usuario?.nombre}</b> ·{' '}
                <span className="text-cian-claro">{ETIQUETA_ROL[usuario?.rol]}</span>
              </span>

              {esAdmin && (
                <Link
                  to="/admin"
                  className="inline-flex min-h-[36px] items-center rounded-xl bg-pizarra-700 px-3 text-xs font-bold hover:bg-pizarra-600 sm:text-sm"
                >
                  ⚙ Administración
                </Link>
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

          <div className="flex flex-col gap-2 px-3 pb-2.5 xl:flex-row xl:items-stretch">
            <div className="grid min-w-0 flex-1 grid-cols-2 gap-1.5 sm:gap-2 lg:grid-cols-4">
              <Kpi titulo="Críticos" valor={kpis.criticos} color="#DC2626" sub="Atención inmediata" />
              <Kpi titulo="Urgentes" valor={kpis.urgentes} color="#D97706" sub="Atención prioritaria" />
              <Kpi titulo="Preventivos" valor={kpis.preventivos} color="#16A34A" sub="Monitoreo" />
              <Kpi titulo="Atendidos" valor={kpis.atendidos} color="#0284C7" sub="Casos cerrados" />
            </div>

            <div className="flex flex-wrap items-center gap-2 xl:shrink-0 xl:flex-nowrap">
              <div ref={menuCrearRef} className="relative flex-1 sm:flex-initial">
                <button
                  type="button"
                  onClick={() => setMenuCrearAbierto((v) => !v)}
                  aria-expanded={menuCrearAbierto}
                  aria-haspopup="menu"
                  className="btn-primario w-full !min-h-[44px] !px-4 !text-sm sm:w-auto sm:!min-h-[50px]"
                >
                  <span>＋ Nuevo</span>
                  <span aria-hidden="true">{menuCrearAbierto ? '▴' : '▾'}</span>
                </button>

                {menuCrearAbierto && (
                  <div
                    role="menu"
                    aria-label="Opciones para crear o registrar"
                    className="absolute right-0 z-[1100] mt-1.5 w-60 rounded-xl bg-pizarra-700 p-1.5 text-humo shadow-2xl ring-1 ring-white/15"
                  >
                    <Link
                      to="/reportar"
                      role="menuitem"
                      onClick={() => setMenuCrearAbierto(false)}
                      className="flex min-h-[42px] items-center gap-2 rounded-lg px-3 py-2 text-sm font-bold text-humo hover:bg-pizarra-600 focus:bg-pizarra-600 focus:outline-none"
                    >
                      <span>📝</span>
                      <span>Nuevo reporte</span>
                    </Link>
                    <Link
                      to="/puntos-seguros"
                      role="menuitem"
                      onClick={() => setMenuCrearAbierto(false)}
                      className="flex min-h-[42px] items-center gap-2 rounded-lg px-3 py-2 text-sm font-bold text-humo hover:bg-pizarra-600 focus:bg-pizarra-600 focus:outline-none"
                    >
                      <span>🛡</span>
                      <span>Nuevo punto seguro</span>
                    </Link>
                    {esAdmin && (
                      <Link
                        to="/entidades"
                        role="menuitem"
                        onClick={() => setMenuCrearAbierto(false)}
                        className="flex min-h-[42px] items-center gap-2 rounded-lg px-3 py-2 text-sm font-bold text-humo hover:bg-pizarra-600 focus:bg-pizarra-600 focus:outline-none"
                      >
                        <span>🏢</span>
                        <span>Nueva Entidad</span>
                      </Link>
                    )}
                  </div>
                )}
              </div>

              <Link
                to="/pre-alertas"
                className="btn-claro flex-1 !min-h-[44px] !px-3 !text-sm sm:flex-initial sm:!min-h-[50px]"
              >
                Pre-alertas ({preAlertas.length})
              </Link>

              <button
                type="button"
                onClick={() => setVistaMovil('reportes')}
                className="btn-claro flex-1 !min-h-[44px] !px-3 !text-sm sm:flex-initial lg:hidden"
              >
                {esAdmin ? `Reportes (${reportes.length})` : `Mis reportes (${reportes.length})`}
              </button>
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
            puntosSeguros={puntosSeguros}
            preAlertas={preAlertas}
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
              <div className="mt-1.5 w-52 rounded-xl bg-pizarra/95 p-2.5 text-humo shadow-2xl ring-1 ring-white/10 sm:w-56 sm:p-3">
                {[
                  ['cantones', 'Límites cantonales'],
                  ['lluvia', 'Pronóstico WRF'],
                  ['puntosSeguros', 'Puntos seguros / acopio'],
                  ['preAlertas', `Pre-alertas Telegram (${preAlertas.length})`],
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
          className={`min-h-0 w-full flex-1 border-t border-white/10 lg:block lg:w-auto lg:flex-none lg:basis-[30%] lg:min-w-[340px] lg:max-w-[460px] lg:border-l lg:border-t-0 ${
            vistaMovil === 'reportes' ? 'flex flex-col' : 'hidden'
          }`}
        >
          <PanelTriaje
            usuario={usuario}
            reportes={reportes}
            seleccionId={seleccionId}
            onSeleccion={seleccionar}
          />
        </aside>
      </main>

      {requiereConfirmacion && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="titulo-confirmar-sesion"
          className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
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
                className="min-h-[40px] rounded-xl bg-slate-200 px-4 text-sm font-bold text-slate-800 hover:bg-slate-300"
              >
                Cerrar sesión
              </button>
              <button
                type="button"
                onClick={confirmarContinuidad}
                className="btn-primario !min-h-[40px] !px-4 !text-sm"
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

