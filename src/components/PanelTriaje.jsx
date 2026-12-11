import { useEffect, useMemo, useState } from 'react';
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
import { CANTONES_OPCIONES } from '../lib/cantones.js';
import { obtenerParroquiasCanton } from '../lib/parroquiasGuayaquil.js';

const TAMANO_PAGINA = 10;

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

const MOTIVOS_RAPIDOS = [
  'Ayuda entregada',
  'Sin necesidad de asistencia',
  'Derivado a otra institución',
  'Falsa alarma / duplicado',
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
  const [filtroParroquia, setFiltroParroquia] = useState('todas');
  const [busqueda, setBusqueda] = useState('');
  const [paginaActual, setPaginaActual] = useState(1);
  const [aviso, setAviso] = useState('');
  const [cerrando, setCerrando] = useState(null);
  const [motivo, setMotivo] = useState('');
  const [guardando, setGuardando] = useState(false);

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

  const inicioIdx = (paginaActual - 1) * TAMANO_PAGINA;
  const paginaLista = useMemo(
    () => lista.slice(inicioIdx, inicioIdx + TAMANO_PAGINA),
    [lista, inicioIdx]
  );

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

  return (
    <div className="flex h-full min-h-0 flex-col bg-pizarra text-humo">
      <div className="space-y-2.5 border-b border-white/10 p-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-lg font-black">
            {usuario?.rol === 'admin' ? 'Todos los reportes' : 'Mis reportes'}
          </h2>
          <span className="text-xs text-slate-400">
            {lista.length > 0
              ? `${inicioIdx + 1}–${Math.min(inicioIdx + TAMANO_PAGINA, lista.length)} de ${lista.length}`
              : `0 de ${reportes.length} casos`}
          </span>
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
            onChange={(e) => {
              setFiltroCanton(e.target.value);
              setFiltroParroquia('todas');
            }}
            aria-label="Filtrar por ubicación o cantón"
            className="min-h-[42px] w-full rounded-lg bg-pizarra-700 px-3 text-sm font-semibold text-humo focus:outline-none focus:ring-2 focus:ring-cian"
          >
            <option value="todos">Todos los cantones</option>
            {opcionesCanton.map((c) => (
              <option key={c.nombre} value={c.nombre} disabled={!c.habilitado}>
                {c.habilitado ? c.nombre : `${c.nombre} (Próximamente)`}
              </option>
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

        {(parroquiasFiltro.urbanas.length > 0 || parroquiasFiltro.rurales.length > 0) && (
          <select
            value={filtroParroquia}
            onChange={(e) => setFiltroParroquia(e.target.value)}
            aria-label="Filtrar por parroquia"
            className="min-h-[42px] w-full rounded-lg bg-pizarra-700 px-3 text-sm font-semibold text-humo focus:outline-none focus:ring-2 focus:ring-cian"
          >
            <option value="todas">Todas las parroquias ({filtroCanton})</option>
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

        <input
          type="search"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar por código (PAS-0001), parroquia o sector..."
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
        {paginaLista.map((r) => {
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
                {atendido && r.motivoCierre && (
                  <div className="mt-1.5 rounded bg-pizarra px-2 py-1 text-xs text-slate-300">
                    <b>Cierre:</b> {r.motivoCierre}
                  </div>
                )}
              </button>

              <div className="flex flex-wrap gap-2 px-3 pb-3">
                <button
                  type="button"
                  onClick={() => abrirEdicion(r)}
                  className="min-h-[42px] rounded-lg bg-white/10 px-3 text-xs font-extrabold text-humo hover:bg-white/20"
                >
                  ✎ Editar
                </button>

                <button
                  type="button"
                  onClick={() => nav(`/seguimiento/${r.id}`)}
                  disabled={r.pendienteCreacion}
                  className="min-h-[42px] rounded-lg bg-white/10 px-3 text-xs font-extrabold text-humo hover:bg-white/20 disabled:opacity-50"
                >
                  🤝 Seguimiento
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

      {totalPaginas > 1 && (
        <nav
          aria-label="Paginación de reportes"
          className="flex items-center justify-between gap-2 border-t border-white/10 bg-pizarra px-3 py-2 text-xs"
        >
          <button
            type="button"
            disabled={paginaActual <= 1}
            onClick={() => setPaginaActual((p) => Math.max(1, p - 1))}
            className="min-h-[36px] rounded-lg bg-pizarra-700 px-3 font-extrabold text-humo hover:bg-pizarra-600 disabled:cursor-not-allowed disabled:opacity-40"
          >
            ← Anterior
          </button>
          <span className="font-bold text-slate-300 tabular-nums">
            Pág. {paginaActual} / {totalPaginas}
          </span>
          <button
            type="button"
            disabled={paginaActual >= totalPaginas}
            onClick={() => setPaginaActual((p) => Math.min(totalPaginas, p + 1))}
            className="min-h-[36px] rounded-lg bg-pizarra-700 px-3 font-extrabold text-humo hover:bg-pizarra-600 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Siguiente →
          </button>
        </nav>
      )}

      {cerrando && (
        <div
          className="fixed inset-0 z-[1300] flex items-end justify-center bg-black/70 p-3 sm:items-center"
          role="dialog"
          aria-modal="true"
          onClick={() => !guardando && setCerrando(null)}
        >
          <form
            onSubmit={confirmarCierre}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-3 rounded-2xl bg-white p-4 text-pizarra shadow-xl"
          >
            <h3 className="text-lg font-black">Cerrar {etiquetaReporte(cerrando)}</h3>
            <p className="text-sm text-slate-600">
              Indica por qué se marca como atendido. Solo un administrador podrá reabrirlo.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {MOTIVOS_RAPIDOS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMotivo(m)}
                  className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-200"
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
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <p className="text-right text-xs text-slate-500">{motivo.length}/500</p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={guardando}
                onClick={() => setCerrando(null)}
                className="rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-bold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={guardando || motivo.trim().length < 3}
                className="rounded-xl bg-urgente px-4 py-2.5 text-sm font-extrabold text-white disabled:opacity-50"
              >
                {guardando ? 'Cerrando…' : 'Marcar atendido ✓'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}