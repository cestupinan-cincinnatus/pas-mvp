import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  aprobarEdicion,
  etiquetaReporte,
  rechazarEdicion,
  useReportes,
} from '../lib/reportes.js';
import { LogoPAS, NombrePAS } from '../components/Marca.jsx';

const POR_PAGINA = 15;

export default function SolicitudesEdicion() {
  const reportes = useReportes();
  const [pagina, setPagina] = useState(1);
  const [seleccionados, setSeleccionados] = useState(() => new Set());
  const [procesandoId, setProcesandoId] = useState(null);
  const [loteActivo, setLoteActivo] = useState(false);
  const [progresoLote, setProgresoLote] = useState('');
  const [aviso, setAviso] = useState('');
  const [error, setError] = useState('');

  const solicitudes = useMemo(
    () => reportes.filter((r) => r.solicitudEdicion === true && !r.pendienteCreacion),
    [reportes]
  );

  const totalPaginas = Math.max(1, Math.ceil(solicitudes.length / POR_PAGINA));

  useEffect(() => {
    if (pagina > totalPaginas) setPagina(totalPaginas);
  }, [pagina, totalPaginas]);

  useEffect(() => {
    const vigentes = new Set(solicitudes.map((r) => r.id));
    setSeleccionados((prev) => {
      const siguiente = new Set([...prev].filter((id) => vigentes.has(id)));
      return siguiente.size === prev.size ? prev : siguiente;
    });
  }, [solicitudes]);

  const filasPagina = useMemo(() => {
    const inicio = (pagina - 1) * POR_PAGINA;
    return solicitudes.slice(inicio, inicio + POR_PAGINA);
  }, [solicitudes, pagina]);

  const todosEnPaginaMarcados =
    filasPagina.length > 0 && filasPagina.every((r) => seleccionados.has(r.id));

  const alternarFila = (id) => {
    if (loteActivo || procesandoId) return;
    setSeleccionados((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const alternarPagina = () => {
    if (loteActivo || procesandoId) return;
    setSeleccionados((prev) => {
      const next = new Set(prev);
      if (todosEnPaginaMarcados) {
        filasPagina.forEach((r) => next.delete(r.id));
      } else {
        filasPagina.forEach((r) => next.add(r.id));
      }
      return next;
    });
  };

  const resolverUno = async (r, aprobar) => {
    if (loteActivo || procesandoId === r.id) return;
    setProcesandoId(r.id);
    setError('');
    setAviso('');
    try {
      const res = aprobar ? await aprobarEdicion(r.id) : await rechazarEdicion(r.id);
      if (!res?.ok) {
        setError(res?.error || 'No se pudo procesar la solicitud.');
      } else {
        setSeleccionados((prev) => {
          const next = new Set(prev);
          next.delete(r.id);
          return next;
        });
        setAviso(
          aprobar
            ? `Se otorgó 1 edición extra para ${etiquetaReporte(r)}.`
            : `Se rechazó la solicitud de ${etiquetaReporte(r)}.`
        );
      }
    } finally {
      setProcesandoId(null);
    }
  };

  const ejecutarAprobacionMasiva = async (listaObjetivo, etiquetaModo) => {
    if (loteActivo || listaObjetivo.length === 0) return;
    setLoteActivo(true);
    setError('');
    setAviso('');

    let aprobadas = 0;
    let fallidas = 0;

    for (let i = 0; i < listaObjetivo.length; i += 1) {
      const item = listaObjetivo[i];
      setProgresoLote(`${etiquetaModo}: ${i + 1} de ${listaObjetivo.length}…`);
      const res = await aprobarEdicion(item.id);
      if (res?.ok) {
        aprobadas += 1;
        setSeleccionados((prev) => {
          const next = new Set(prev);
          next.delete(item.id);
          return next;
        });
      } else {
        fallidas += 1;
      }
    }

    setLoteActivo(false);
    setProgresoLote('');
    if (aprobadas > 0) {
      setAviso(`Se aprobaron ${aprobadas} solicitud(es) de edición.`);
    }
    if (fallidas > 0) {
      setError(`${fallidas} solicitud(es) no pudieron aprobarse; revisa su estado.`);
    }
  };

  const ocupadaGeneral = loteActivo || Boolean(procesandoId);

  return (
    <div className="min-h-dvh bg-pizarra text-humo">
      <header className="border-b border-white/10 bg-pizarra px-4 py-3">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <LogoPAS tamano={32} />
            <NombrePAS subtitulo={false} />
            <span className="rounded-lg bg-pizarra-700 px-2.5 py-1 text-xs font-bold text-cian-claro">
              Solicitudes de edición
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link to="/admin" className="btn-claro !min-h-[38px] !px-3 !text-xs sm:!text-sm">
              ← Administración
            </Link>
            <Link to="/dashboard" className="btn-claro !min-h-[38px] !px-3 !text-xs sm:!text-sm">
              Monitoreo
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 text-pizarra">
        <section className="rounded-2xl bg-humo p-5 shadow-xl">
          <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 md:flex-row md:items-center">
            <div>
              <h1 className="text-xl font-black">Solicitudes de edición de reportes</h1>
              <p className="mt-1 text-sm text-slate-600">
                Aprobar habilita el reporte y otorga 1 edición adicional. Pendientes totales:{' '}
                <b>{solicitudes.length}</b>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={ocupadaGeneral || seleccionados.size === 0}
                onClick={() =>
                  ejecutarAprobacionMasiva(
                    solicitudes.filter((r) => seleccionados.has(r.id)),
                    'Aprobando seleccionadas'
                  )
                }
                className="min-h-[40px] rounded-xl bg-emerald-600 px-3.5 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50 sm:text-sm"
              >
                Aceptar seleccionadas ({seleccionados.size})
              </button>

              <button
                type="button"
                disabled={ocupadaGeneral || solicitudes.length === 0}
                onClick={() => ejecutarAprobacionMasiva(solicitudes, 'Aceptando todas')}
                className="min-h-[40px] rounded-xl bg-pizarra px-3.5 text-xs font-extrabold text-humo hover:opacity-90 disabled:opacity-50 sm:text-sm"
              >
                Aceptar todas ({solicitudes.length})
              </button>
            </div>
          </div>

          {progresoLote && (
            <div role="status" className="mt-3 rounded-xl bg-sky-50 px-3.5 py-2 text-sm font-bold text-sky-900">
              {progresoLote}
            </div>
          )}

          {aviso && (
            <div role="status" className="mt-3 rounded-xl bg-emerald-50 px-3.5 py-2 text-sm font-semibold text-emerald-800">
              {aviso}
            </div>
          )}

          {error && (
            <div role="alert" className="mt-3 rounded-xl bg-red-50 px-3.5 py-2 text-sm font-semibold text-critico">
              {error}
            </div>
          )}

          {solicitudes.length === 0 ? (
            <p className="mt-4 rounded-xl border border-slate-200 bg-white p-5 text-center text-sm text-slate-600">
              No hay solicitudes de edición pendientes.
            </p>
          ) : (
            <>
              <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full border-collapse text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-600">
                    <tr>
                      <th className="w-10 px-3 py-3">
                        <input
                          type="checkbox"
                          checked={todosEnPaginaMarcados}
                          onChange={alternarPagina}
                          disabled={ocupadaGeneral}
                          aria-label="Seleccionar todas las solicitudes de esta página"
                          className="h-4 w-4 accent-emerald-600"
                        />
                      </th>
                      <th className="px-3 py-3">Reporte / Ubicación</th>
                      <th className="px-3 py-3">Motivo</th>
                      <th className="px-3 py-3">Ediciones</th>
                      <th className="px-3 py-3 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filasPagina.map((r) => {
                      const marcada = seleccionados.has(r.id);
                      const filaOcupada = loteActivo || procesandoId === r.id;
                      return (
                        <tr key={r.id} className={marcada ? 'bg-emerald-50/40' : ''}>
                          <td className="px-3 py-3 align-top">
                            <input
                              type="checkbox"
                              checked={marcada}
                              onChange={() => alternarFila(r.id)}
                              disabled={ocupadaGeneral}
                              aria-label={`Seleccionar ${etiquetaReporte(r)}`}
                              className="h-4 w-4 accent-emerald-600"
                            />
                          </td>
                          <td className="px-3 py-3 align-top">
                            <div className="font-black text-pizarra">{etiquetaReporte(r)}</div>
                            <div className="text-xs text-slate-600">
                              {r.canton} · {r.sector}
                            </div>
                          </td>
                          <td className="max-w-md px-3 py-3 align-top text-slate-700">
                            {r.solicitudMotivo || 'Sin motivo especificado'}
                          </td>
                          <td className="px-3 py-3 align-top whitespace-nowrap">
                            <span className="rounded bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700">
                              {r.edicionesRealizadas ?? 0}/{r.edicionesPermitidas ?? 3}
                            </span>
                          </td>
                          <td className="px-3 py-3 align-top text-right whitespace-nowrap">
                            <div className="inline-flex gap-2">
                              <button
                                type="button"
                                disabled={filaOcupada}
                                onClick={() => resolverUno(r, true)}
                                className="min-h-[36px] rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                              >
                                {procesandoId === r.id ? 'Procesando…' : 'Aprobar (+1)'}
                              </button>
                              <button
                                type="button"
                                disabled={filaOcupada}
                                onClick={() => resolverUno(r, false)}
                                className="min-h-[36px] rounded-lg bg-slate-200 px-3 text-xs font-bold text-slate-800 hover:bg-slate-300 disabled:opacity-50"
                              >
                                Rechazar
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-700">
                <span>
                  Página <b>{pagina}</b> de <b>{totalPaginas}</b> ({POR_PAGINA} por página)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={pagina <= 1 || ocupadaGeneral}
                    onClick={() => setPagina((p) => Math.max(1, p - 1))}
                    className="btn-claro !min-h-[36px] !px-3 !text-xs disabled:opacity-50"
                  >
                    ← Anterior
                  </button>
                  <button
                    type="button"
                    disabled={pagina >= totalPaginas || ocupadaGeneral}
                    onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))}
                    className="btn-claro !min-h-[36px] !px-3 !text-xs disabled:opacity-50"
                  >
                    Siguiente →
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      </main>
    </div>
  );
}