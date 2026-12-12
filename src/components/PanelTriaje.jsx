import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { META_PRIORIDAD } from '../lib/prioridad.js';
import {
  ETIQUETA_AGUA,
  ETIQUETA_ESTADO,
  avanzarEstado,
  etiquetaReporte,
  ordenarPorGravedad,
  siguienteEstado,
} from '../lib/reportes.js';
import { CANTONES_OPCIONES } from '../lib/cantones.js';
import { obtenerParroquiasCanton } from '../lib/parroquiasGuayaquil.js';
import Icono from './Iconos.jsx';

const TAMANO_PAGINA = 10;

const CLASE_FOCO =
  'transition focus:outline-none focus-visible:ring-2 focus-visible:ring-cian-claro focus-visible:ring-offset-2 focus-visible:ring-offset-pizarra active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50';
const CLASE_CAMPO = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-cian-claro';

const FILTROS_ESTADO = [
  ['todos', 'Todos'],
  ['pendiente', 'Pendiente'],
  ['en_atencion', 'En atención'],
  ['atendido', 'Atendido'],
];

const FILTROS_SEMAFORO = [
  ['rojo', 'Rojo'],
  ['amarillo', 'Amarillo'],
  ['verde', 'Verde'],
];

const MOTIVOS_RAPIDOS = [
  'Ayuda entregada',
  'Sin necesidad de asistencia',
  'Derivado a otra institución',
  'Falsa alarma / duplicado',
];

const ACCION = {
  pendiente: { texto: 'Iniciar atención', icono: null, clase: 'bg-sky-500 text-slate-950 hover:bg-sky-400' },
  en_atencion: { texto: 'Marcar atendido', icono: 'check', clase: 'bg-emerald-500 text-slate-950 hover:bg-emerald-400' },
  atendido: { texto: 'Reabrir', icono: 'undo', clase: 'border border-white/15 text-slate-200 hover:bg-white/10' },
};

const PUNTO_ESTADO = {
  pendiente: 'bg-slate-400',
  en_atencion: 'bg-sky-400',
  atendido: 'bg-emerald-400',
};

function haceCuanto(iso) {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (min < 1) return 'justo ahora';
  if (min < 60) return `hace ${min} min`;
  return `hace ${Math.floor(min / 60)} h ${min % 60} min`;
}

/**
 * Los filtros de estado y semáforo viven en Dashboard para que las tarjetas
 * de indicadores (Críticos, Urgentes, Preventivos, Atendidos) puedan activarlos.
 */
export default function PanelTriaje({
  usuario,
  reportes,
  seleccionId,
  onSeleccion,
  filtroEstado,
  setFiltroEstado,
  filtroSemaforo,
  setFiltroSemaforo,
}) {
  const nav = useNavigate();
  const [filtroCanton, setFiltroCanton] = useState('todos');
  const [filtroParroquia, setFiltroParroquia] = useState('todas');
  const [busqueda, setBusqueda] = useState('');
  const [paginaActual, setPaginaActual] = useState(1);
  const [aviso, setAviso] = useState('');
  const [cerrando, setCerrando] = useState(null);
  const [motivo, setMotivo] = useState('');
  const [guardando, setGuardando] = useState(false);
  const listaRef = useRef(null);

  const opcionesCanton = useMemo(() => {
    const mapa = new Map(CANTONES_OPCIONES.map((c) => [c.nombre, c]));
    reportes.forEach((r) => {
      if (r.canton && !mapa.has(r.canton)) {
        mapa.set(r.canton, { nombre: r.canton, habilitado: false });
      }
    });
    return Array.from(mapa.values());
  }, [reportes]);

  const parroquiasFiltro = useMemo(
    () => (filtroCanton === 'todos' ? { urbanas: [], rurales: [] } : obtenerParroquiasCanton(filtroCanton)),
    [filtroCanton]
  );
  const hayParroquias = parroquiasFiltro.urbanas.length > 0 || parroquiasFiltro.rurales.length > 0;

  const lista = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const filtrada = reportes.filter((r) => {
      if (filtroEstado !== 'todos' && r.estado !== filtroEstado) return false;
      if (filtroSemaforo !== 'todos' && r.prioridad !== filtroSemaforo) return false;
      if (filtroCanton !== 'todos' && r.canton !== filtroCanton) return false;
      if (filtroParroquia !== 'todas') {
        const ubicacion = `${r.parroquia || ''} ${r.sector || ''}`.toLowerCase();
        if (!ubicacion.includes(filtroParroquia.toLowerCase())) return false;
      }
      if (!q) return true;
      const codigoTexto = String(etiquetaReporte(r) || r.id || '').toLowerCase();
      const ubicacionTexto = `${r.canton || ''} ${r.parroquia || ''} ${r.sector || ''}`.toLowerCase();
      return codigoTexto.includes(q) || ubicacionTexto.includes(q);
    });
    return ordenarPorGravedad(filtrada).sort((a, b) => (a.estado === 'atendido') - (b.estado === 'atendido'));
  }, [reportes, filtroEstado, filtroSemaforo, filtroCanton, filtroParroquia, busqueda]);

  const totalPaginas = Math.max(1, Math.ceil(lista.length / TAMANO_PAGINA));

  useEffect(() => {
    setPaginaActual(1);
  }, [filtroEstado, filtroSemaforo, filtroCanton, filtroParroquia, busqueda]);

  useEffect(() => {
    if (paginaActual > totalPaginas) {
      setPaginaActual(totalPaginas);
    }
  }, [paginaActual, totalPaginas]);

  // Al elegir un reporte desde el mapa, salta a la página donde está su tarjeta.
  useEffect(() => {
    if (!seleccionId) return;
    const idx = lista.findIndex((r) => r.id === seleccionId);
    if (idx >= 0) setPaginaActual(Math.floor(idx / TAMANO_PAGINA) + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seleccionId]);

  // Al cambiar de página vuelve arriba; luego deja visible la tarjeta seleccionada.
  useEffect(() => {
    listaRef.current?.scrollTo?.({ top: 0 });
  }, [paginaActual]);

  useEffect(() => {
    if (!seleccionId) return;
    document
      .getElementById(`reporte-${seleccionId}`)
      ?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [seleccionId, paginaActual]);

  const inicioIdx = (paginaActual - 1) * TAMANO_PAGINA;
  const paginaLista = useMemo(
    () => lista.slice(inicioIdx, inicioIdx + TAMANO_PAGINA),
    [lista, inicioIdx]
  );

  const limpiarFiltros = () => {
    setFiltroEstado('todos');
    setFiltroSemaforo('todos');
    setFiltroCanton('todos');
    setFiltroParroquia('todas');
    setBusqueda('');
  };

  const alAvanzar = async (r) => {
    setAviso('');
    if (siguienteEstado(usuario?.rol, r.estado) === 'atendido') {
      setMotivo('');
      setCerrando(r);
      return;
    }
    const res = await avanzarEstado(usuario, r);
    if (!res?.ok && res?.error) setAviso(res.error);
  };

  const confirmarCierre = async (e) => {
    e.preventDefault();
    if (!cerrando || guardando) return;
    setGuardando(true);
    try {
      const res = await avanzarEstado(usuario, cerrando, motivo);
      if (!res?.ok) setAviso(res?.error || 'No se pudo cerrar el reporte.');
      setCerrando(null);
      setMotivo('');
    } finally {
      setGuardando(false);
    }
  };

  const abrirEdicion = (r) => {
    nav('/reportar', { state: { reporte: r } });
  };

  const claseSelect = `h-9 w-full min-w-0 rounded-md border border-white/10 bg-slate-900 px-2 text-xs font-medium text-humo lg:h-8 ${CLASE_CAMPO}`;

  return (
    <div className="flex h-full min-h-0 flex-col bg-slate-950 text-humo">
      <div className="space-y-2 border-b border-white/10 px-3 pb-3 pt-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-base font-extrabold">
            {usuario?.rol === 'admin' ? 'Todos los reportes' : 'Mis reportes'}
          </h2>
          <span className="text-xs tabular-nums text-slate-400">
            {lista.length > 0
              ? `${inicioIdx + 1}–${Math.min(inicioIdx + TAMANO_PAGINA, lista.length)} de ${lista.length} casos`
              : `0 de ${reportes.length} casos`}
          </span>
        </div>

        <div
          className="flex gap-0.5 rounded-lg border border-white/10 bg-slate-900 p-0.5"
          role="group"
          aria-label="Filtrar por estado"
        >
          {FILTROS_ESTADO.map(([k, t]) => (
            <button
              key={k}
              type="button"
              aria-pressed={filtroEstado === k}
              onClick={() => setFiltroEstado(k)}
              className={`h-8 flex-1 rounded-md px-1 text-xs font-semibold lg:h-7 ${CLASE_FOCO} ${
                filtroEstado === k
                  ? 'bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className={`grid gap-2 ${hayParroquias ? 'grid-cols-2' : 'grid-cols-1'}`}>
          <select
            value={filtroCanton}
            onChange={(e) => {
              setFiltroCanton(e.target.value);
              setFiltroParroquia('todas');
            }}
            aria-label="Filtrar por ubicación o cantón"
            className={claseSelect}
          >
            <option value="todos">Todos los cantones</option>
            {opcionesCanton.map((c) => (
              <option key={c.nombre} value={c.nombre} disabled={!c.habilitado}>
                {c.habilitado ? c.nombre : `${c.nombre} (Próximamente)`}
              </option>
            ))}
          </select>

          {hayParroquias && (
            <select
              value={filtroParroquia}
              onChange={(e) => setFiltroParroquia(e.target.value)}
              aria-label="Filtrar por parroquia"
              className={claseSelect}
            >
              <option value="todas">Todas las parroquias</option>
              {parroquiasFiltro.urbanas.length > 0 && (
                <optgroup label="Parroquias Urbanas (16)">
                  {parroquiasFiltro.urbanas.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </optgroup>
              )}
              {parroquiasFiltro.rurales.length > 0 && (
                <optgroup label="Parroquias Rurales (5)">
                  {parroquiasFiltro.rurales.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </optgroup>
              )}
            </select>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <label className="relative min-w-0 flex-1">
            <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500">
              <Icono n="search" size={14} />
            </span>
            <input
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Código, parroquia o sector"
              aria-label="Buscar por código o ubicación"
              className={`h-9 w-full rounded-md border border-white/10 bg-slate-900 pl-8 pr-2 text-xs text-humo placeholder:text-slate-500 lg:h-8 ${CLASE_CAMPO}`}
            />
          </label>

          <div className="flex shrink-0 gap-1" role="group" aria-label="Filtrar por semáforo">
            {FILTROS_SEMAFORO.map(([k, t]) => {
              const activo = filtroSemaforo === k;
              return (
                <button
                  key={k}
                  type="button"
                  title={t}
                  aria-label={`Semáforo ${t}`}
                  aria-pressed={activo}
                  onClick={() => setFiltroSemaforo(activo ? 'todos' : k)}
                  className={`grid h-9 w-9 place-items-center rounded-md border lg:h-8 lg:w-8 ${CLASE_FOCO} ${
                    activo ? 'border-white/40 bg-white/10' : 'border-white/10 bg-slate-900 hover:bg-slate-800'
                  } ${filtroSemaforo !== 'todos' && !activo ? 'opacity-50' : ''}`}
                >
                  <i className="h-3 w-3 rounded-full" style={{ background: META_PRIORIDAD[k]?.color }} />
                </button>
              );
            })}
          </div>
        </div>

        {aviso && (
          <div
            role="status"
            className="rounded-md bg-amber-950 px-2.5 py-1.5 text-xs font-semibold text-amber-200 ring-1 ring-amber-500/40"
          >
            {aviso}
          </div>
        )}
      </div>

      <ul ref={listaRef} className="scroll-fino min-h-0 flex-1 space-y-2 overflow-y-auto p-2.5 pb-24 lg:pb-2.5">
        {lista.length === 0 && (
          <li className="rounded-lg border border-dashed border-white/15 p-6 text-center text-sm text-slate-400">
            No hay reportes con estos filtros.
            <button
              type="button"
              onClick={limpiarFiltros}
              className={`mt-2 block w-full rounded-md py-1 text-xs font-bold text-cian-claro hover:text-white ${CLASE_FOCO}`}
            >
              Limpiar filtros
            </button>
          </li>
        )}
        {paginaLista.map((r) => {
          const meta = META_PRIORIDAD[r.prioridad] || META_PRIORIDAD.verde;
          const acc = ACCION[r.estado];
          const puedeAvanzar = Boolean(siguienteEstado(usuario?.rol, r.estado)) && !r.pendienteCreacion;
          const atendido = r.estado === 'atendido';
          const codigoMostrado = etiquetaReporte(r);
          const usadas = r.edicionesRealizadas ?? 0;
          const permitidas = r.edicionesPermitidas ?? 3;
          const detalle = [
            r.parroquia,
            `${r.personas} ${r.personas === 1 ? 'persona' : 'personas'}`,
            ETIQUETA_AGUA[r.nivelAgua] || r.nivelAgua,
          ]
            .filter(Boolean)
            .join(' · ');

          return (
            <li
              key={r.id}
              id={`reporte-${r.id}`}
              className={`overflow-hidden rounded-lg border bg-slate-900/70 transition ${
                seleccionId === r.id ? 'border-sky-400/70 ring-1 ring-sky-400/50' : 'border-white/10'
              } ${atendido ? 'opacity-70' : ''}`}
              style={{ boxShadow: `inset 3px 0 0 ${meta.color}` }}
            >
              <button
                type="button"
                onClick={() => onSeleccion(r.id)}
                aria-current={seleccionId === r.id}
                className={`block w-full px-3.5 pb-2 pt-2.5 text-left ${CLASE_CAMPO}`}
              >
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded bg-white/10 px-1.5 py-0.5 text-[11px] font-bold text-slate-100">
                    <i className="h-2 w-2 rounded-full" style={{ background: meta.color }} />
                    {meta.etiqueta}
                  </span>
                  <span className="text-sm font-extrabold">{codigoMostrado}</span>
                  <span className="ml-auto text-[11px] tabular-nums text-slate-400">{haceCuanto(r.creado)}</span>
                </div>

                <div className="mt-1.5 text-[15px] font-bold leading-snug text-slate-50">
                  {r.canton} · {r.sector}
                </div>
                <div className="mt-0.5 text-xs text-slate-400">
                  {detalle}
                  {r.personasAtrapadas && <b className="text-red-400"> · ATRAPADAS</b>}
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                  <span className="inline-flex items-center gap-1.5 rounded bg-slate-800 px-2 py-0.5 text-slate-200">
                    <i className={`h-1.5 w-1.5 rounded-full ${PUNTO_ESTADO[r.estado] || 'bg-slate-400'}`} />
                    {ETIQUETA_ESTADO[r.estado] || r.estado}
                  </span>
                  {usuario?.rol !== 'admin' && (
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-slate-300">
                      Ediciones: {usadas}/{permitidas}
                    </span>
                  )}
                  {r.solicitudEdicion && (
                    <span className="rounded bg-violet-500/15 px-2 py-0.5 text-violet-300">Solicitud pendiente</span>
                  )}
                  {!r.sincronizado && (
                    <span className="rounded bg-amber-500/15 px-2 py-0.5 text-amber-300">
                      Pendiente de sincronizar
                    </span>
                  )}
                </div>
                {atendido && r.motivoCierre && (
                  <div className="mt-2 rounded bg-slate-800 px-2 py-1 text-xs text-slate-300">
                    <b>Cierre:</b> {r.motivoCierre}
                  </div>
                )}
              </button>

              <div className="flex items-center gap-1.5 border-t border-white/5 bg-black/20 px-2.5 py-2">
                <button
                  type="button"
                  onClick={() => abrirEdicion(r)}
                  aria-label={`Editar ${codigoMostrado}`}
                  title="Editar"
                  className={`flex h-9 w-9 items-center justify-center gap-1.5 rounded-md text-xs font-semibold text-slate-300 hover:bg-white/10 hover:text-white lg:h-8 lg:w-auto lg:px-2.5 ${CLASE_FOCO}`}
                >
                  <Icono n="edit" size={15} />
                  <span className="hidden lg:inline">Editar</span>
                </button>

                <button
                  type="button"
                  onClick={() => nav(`/seguimiento/${r.id}`)}
                  disabled={r.pendienteCreacion}
                  aria-label={`Seguimiento de ${codigoMostrado}`}
                  title="Seguimiento"
                  className={`flex h-9 w-9 items-center justify-center gap-1.5 rounded-md text-xs font-semibold text-slate-300 hover:bg-white/10 hover:text-white lg:h-8 lg:w-auto lg:px-2.5 ${CLASE_FOCO}`}
                >
                  <Icono n="activity" size={15} />
                  <span className="hidden lg:inline">Seguimiento</span>
                </button>

                {r.telefono && (
                  <a
                    href={`tel:${r.telefono}`}
                    aria-label={`Llamar a ${r.contacto || codigoMostrado}`}
                    title={`Llamar · ${r.telefono}`}
                    className={`flex h-9 w-9 items-center justify-center rounded-md text-slate-300 hover:bg-white/10 hover:text-white lg:h-8 lg:w-8 ${CLASE_FOCO}`}
                  >
                    <Icono n="phone" size={15} />
                  </a>
                )}

                {acc && puedeAvanzar ? (
                  <button
                    type="button"
                    onClick={() => alAvanzar(r)}
                    className={`flex h-9 flex-1 items-center justify-center gap-1.5 rounded-md px-3 text-xs font-bold lg:ml-auto lg:h-8 lg:flex-none ${CLASE_FOCO} ${acc.clase}`}
                  >
                    {acc.icono && <Icono n={acc.icono} size={14} />}
                    {acc.texto}
                  </button>
                ) : (
                  <span className="flex h-9 flex-1 items-center justify-center rounded-md bg-slate-800 px-2 text-xs font-semibold text-slate-400 lg:ml-auto lg:h-8 lg:flex-none">
                    {r.pendienteCreacion ? 'Sincroniza para estado' : 'Cerrado (solo admin reabre)'}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {totalPaginas > 1 && (
        <nav
          aria-label="Paginación de reportes"
          className="flex items-center justify-between gap-2 border-t border-white/10 bg-slate-950 px-3 py-2"
        >
          <button
            type="button"
            disabled={paginaActual <= 1}
            onClick={() => setPaginaActual((p) => Math.max(1, p - 1))}
            className={`flex h-9 items-center gap-1 rounded-md border border-white/10 bg-slate-900 pl-2 pr-3 text-xs font-semibold text-slate-200 hover:bg-slate-800 lg:h-8 ${CLASE_FOCO}`}
          >
            <Icono n="chev" size={14} className="rotate-90" />
            Anterior
          </button>
          <span className="text-xs font-semibold tabular-nums text-slate-400">
            Pág. {paginaActual} / {totalPaginas}
          </span>
          <button
            type="button"
            disabled={paginaActual >= totalPaginas}
            onClick={() => setPaginaActual((p) => Math.min(totalPaginas, p + 1))}
            className={`flex h-9 items-center gap-1 rounded-md border border-white/10 bg-slate-900 pl-3 pr-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 lg:h-8 ${CLASE_FOCO}`}
          >
            Siguiente
            <Icono n="chev" size={14} className="-rotate-90" />
          </button>
        </nav>
      )}

      {cerrando && (
        <div
          className="fixed inset-0 z-[1300] flex items-end justify-center bg-black/70 p-3 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="titulo-cerrar-reporte"
          onClick={() => !guardando && setCerrando(null)}
        >
          <form
            onSubmit={confirmarCierre}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-3 rounded-2xl border border-white/10 bg-slate-900 p-4 text-humo shadow-2xl"
          >
            <h3 id="titulo-cerrar-reporte" className="text-lg font-black">
              Cerrar {etiquetaReporte(cerrando)}
            </h3>
            <p className="text-sm text-slate-400">
              Indica por qué se marca como atendido. Solo un administrador podrá reabrirlo.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {MOTIVOS_RAPIDOS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMotivo(m)}
                  className={`rounded-md bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 ${CLASE_FOCO}`}
                >
                  {m}
                </button>
              ))}
            </div>
            <div>
              <textarea
                required
                autoFocus
                rows={3}
                minLength={3}
                maxLength={500}
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                placeholder="Motivo de cierre (obligatorio)"
                aria-label="Motivo de cierre"
                className={`w-full rounded-lg border border-white/15 bg-slate-950 px-3 py-2 text-sm text-humo placeholder:text-slate-500 ${CLASE_CAMPO}`}
              />
              <p className="text-right text-xs tabular-nums text-slate-500">{motivo.length}/500</p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={guardando}
                onClick={() => setCerrando(null)}
                className={`h-10 rounded-lg bg-slate-800 px-4 text-sm font-semibold text-slate-200 hover:bg-slate-700 ${CLASE_FOCO}`}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={guardando || motivo.trim().length < 3}
                className={`flex h-10 items-center gap-1.5 rounded-lg bg-emerald-500 px-4 text-sm font-bold text-slate-950 hover:bg-emerald-400 ${CLASE_FOCO}`}
              >
                {guardando ? (
                  'Cerrando…'
                ) : (
                  <>
                    <Icono n="check" size={15} />
                    Marcar atendido
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}