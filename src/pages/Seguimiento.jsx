import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { LogoPAS, NombrePAS, InsigniaPrioridad } from '../components/Marca.jsx';
import ModalEvidencia from '../components/ModalEvidencia.jsx';
import { META_PRIORIDAD } from '../lib/prioridad.js';
import { useAuth } from '../lib/auth.js';
import {
  ETIQUETA_AGUA,
  ETIQUETA_ESTADO,
  ETIQUETA_VIVIENDA,
  ETIQUETA_VULNERABLE,
  etiquetaReporte,
  tieneEvidenciaReporte,
  useEstadoReportes,
  useReportes,
} from '../lib/reportes.js';
import {
  actualizarAyuda,
  eliminarAyuda,
  listarAyudas,
  registrarAyuda,
  SUGERENCIAS,
  TIPOS_AYUDA,
  UNIDADES,
} from '../lib/ayudas.js';
import { buscarExpedientePorReporte } from '../lib/expedientes.js';
import { TIPOS_ENTIDAD, listarEntidades } from '../lib/entidades.js';

const aInputLocal = (d) => {
  const fecha = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(fecha.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${fecha.getFullYear()}-${p(fecha.getMonth() + 1)}-${p(fecha.getDate())}T${p(fecha.getHours())}:${p(fecha.getMinutes())}`;
};

const formatoFecha = (iso) =>
  new Date(iso).toLocaleString('es-EC', { dateStyle: 'short', timeStyle: 'short' });

const FORM_VACIO = () => ({
  beneficiarios: '',
  entidadId: '',
  observaciones: '',
  entregadoEn: aInputLocal(new Date()),
});

let contadorFila = 0;
const filaVacia = (extra = {}) => ({
  key: ++contadorFila,
  categoria: 'alimentos',
  producto: '',
  cantidad: '',
  unidad: 'unidad',
  presentacion: '',
  ...extra,
});

const fmtNum = (n) => new Intl.NumberFormat('es-EC', { maximumFractionDigits: 2 }).format(n);

function Dato({ etiqueta, children }) {
  return (
    <div>
      <span className="block text-xs font-bold uppercase text-slate-500">{etiqueta}</span>
      <span className="font-semibold text-slate-800">{children}</span>
    </div>
  );
}

export default function Seguimiento() {
  const { id } = useParams();
  const { usuario } = useAuth();
  const reportes = useReportes();
  const { listo } = useEstadoReportes();
  const reporte = reportes.find((r) => String(r.id) === String(id)) || null;

  const [ayudas, setAyudas] = useState([]);
  const [entidades, setEntidades] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [f, setF] = useState(FORM_VACIO);
  const [filas, setFilas] = useState(() => [filaVacia()]);
  const [editandoAyudaId, setEditandoAyudaId] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [eliminandoId, setEliminandoId] = useState(null);
  const [verEvidencia, setVerEvidencia] = useState(false);

  const idReporte = reporte?.id;
  const sinSincronizar = Boolean(reporte?.pendienteCreacion);
  const cerrado = reporte?.estado === 'atendido';
  const puedeRegistrar = Boolean(reporte) && !cerrado && !sinSincronizar;
  const expedienteActual = buscarExpedientePorReporte(reporte);

  const cargar = useCallback(async () => {
    if (!idReporte || sinSincronizar) {
      setCargando(false);
      return;
    }
    setCargando(true);
    const [a, e] = await Promise.all([listarAyudas(idReporte), listarEntidades()]);
    setAyudas(a.ayudas);
    setEntidades(e.entidades);
    setError(a.ok && e.ok ? '' : a.error || e.error || '');
    setCargando(false);
  }, [idReporte, sinSincronizar]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));

  const cambiarFila = (key, k, v) =>
    setFilas((p) => p.map((x) => (x.key === key ? { ...x, [k]: v } : x)));
  const quitarFila = (key) =>
    setFilas((p) => (p.length > 1 ? p.filter((x) => x.key !== key) : [filaVacia()]));
  const agregarFila = (extra = {}) =>
    setFilas((p) => {
      const ult = p[p.length - 1];
      if (ult && !ult.producto && !ult.cantidad) {
        return [...p.slice(0, -1), { ...ult, ...extra }];
      }
      return [...p, filaVacia(extra)];
    });

  const cancelarEdicion = () => {
    setEditandoAyudaId(null);
    setF((prev) => ({ ...FORM_VACIO(), entidadId: prev.entidadId }));
    setFilas([filaVacia()]);
  };

  const iniciarEdicionAyuda = (ayuda) => {
    setError('');
    setOk('');
    setEditandoAyudaId(ayuda.id);
    setF({
      beneficiarios: ayuda.beneficiarios != null ? String(ayuda.beneficiarios) : '',
      entidadId: ayuda.entidadId ? String(ayuda.entidadId) : '',
      observaciones: ayuda.observaciones || '',
      entregadoEn: ayuda.entregadoEn ? aInputLocal(ayuda.entregadoEn) : aInputLocal(new Date()),
    });
    if (ayuda.items?.length) {
      setFilas(
        ayuda.items.map((i) =>
          filaVacia({
            categoria: i.categoria || 'alimentos',
            producto: i.producto || '',
            cantidad: i.cantidad != null ? String(i.cantidad) : '',
            unidad: i.unidad || 'unidad',
            presentacion: i.presentacion || '',
          })
        )
      );
    } else {
      setFilas([filaVacia({ producto: ayuda.detalle || '' })]);
    }
    window.scrollTo({ top: 180, behavior: 'smooth' });
  };

  const manejarEliminarAyuda = async (ayuda) => {
    if (eliminandoId || !reporte) return;
    if (
      !window.confirm(
        `¿Eliminar la entrega de ${ayuda.entidad} (${formatoFecha(ayuda.entregadoEn)})? Esta acción no se puede deshacer.`
      )
    ) {
      return;
    }
    setEliminandoId(ayuda.id);
    setError('');
    setOk('');
    const r = await eliminarAyuda(ayuda.id, reporte.id);
    setEliminandoId(null);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    if (editandoAyudaId === ayuda.id) cancelarEdicion();
    setOk('Entrega eliminada.');
    cargar();
  };

  const guardar = async (e) => {
    e.preventDefault();
    if (guardando || !reporte) return;
    setGuardando(true);
    setError('');
    setOk('');

    const payload = {
      ...f,
      entidadId: f.entidadId ? Number(f.entidadId) : null,
      items: filas,
    };

    const r = editandoAyudaId
      ? await actualizarAyuda(editandoAyudaId, reporte.id, payload)
      : await registrarAyuda(reporte, payload);

    setGuardando(false);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    const eraEdicion = Boolean(editandoAyudaId);
    setOk(eraEdicion ? 'Entrega actualizada.' : 'Entrega registrada.');
    setEditandoAyudaId(null);
    setF({ ...FORM_VACIO(), entidadId: f.entidadId });
    setFilas([filaVacia()]);
    cargar();
  };

  const totales = useMemo(() => {
    const m = new Map();
    for (const a of ayudas) {
      for (const i of a.items || []) {
        const k = `${i.producto.trim().toLowerCase()}|${i.unidad}`;
        const t = m.get(k) || { producto: i.producto.trim(), unidad: i.unidad, cantidad: 0 };
        t.cantidad += i.cantidad;
        m.set(k, t);
      }
    }
    return [...m.values()].sort((x, y) => x.producto.localeCompare(y.producto, 'es'));
  }, [ayudas]);

  const cabecera = (
    <header className="sticky top-0 z-[1100] flex items-center gap-3 bg-pizarra px-4 py-3 text-humo shadow-lg">
      <LogoPAS tamano={36} />
      <div className="min-w-0 flex-1">
        <NombrePAS subtitulo={false} />
      </div>
      <div className="hidden text-xs font-bold uppercase tracking-widest text-cian-claro sm:block">
        Seguimiento de caso
      </div>
      <Link to="/dashboard" className="rounded-xl bg-white/10 px-4 py-2.5 text-sm font-bold hover:bg-white/20">
        ← Dashboard
      </Link>
    </header>
  );

  if (!reporte) {
    return (
      <div className="min-h-dvh bg-humo">
        {cabecera}
        <main className="mx-auto max-w-lg p-6 text-center text-slate-700">
          {listo ? (
            <>
              <p className="text-lg font-black">No encontramos este reporte.</p>
              <p className="mt-1 text-sm">Puede que no exista o que no tengas permiso para verlo.</p>
              <Link to="/dashboard" className="btn-primario mt-4 inline-flex">Volver al dashboard</Link>
            </>
          ) : (
            <p className="font-semibold">Cargando reporte…</p>
          )}
        </main>
      </div>
    );
  }

  const meta = META_PRIORIDAD[reporte.prioridad] || META_PRIORIDAD.verde;
  const claveExpediente = reporte.id || reporte.idCliente;

  return (
    <div className="min-h-dvh bg-humo pb-10 text-pizarra">
      {cabecera}
      <main className="mx-auto max-w-5xl space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-black">Seguimiento · {etiquetaReporte(reporte)}</h1>
            <p className="text-slate-600">
              {reporte.canton}
              {reporte.parroquia ? ` · ${reporte.parroquia}` : ''} · {reporte.sector}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <InsigniaPrioridad prioridad={reporte.prioridad} />
            <span className="rounded-lg bg-slate-200 px-2.5 py-1 text-xs font-extrabold text-slate-800">
              {ETIQUETA_ESTADO[reporte.estado] || reporte.estado}
            </span>
            <Link
              to={`/expediente-familiar/${claveExpediente}`}
              state={{ reporte, expediente: expedienteActual }}
              className="rounded-xl bg-sky-50 px-3 py-2 text-xs font-extrabold text-sky-900 ring-1 ring-sky-200 hover:bg-sky-100"
            >
              {expedienteActual ? `👨‍👩‍👧‍👦 ${expedienteActual.codigo}` : '＋ Expediente familiar'}
            </Link>
            <Link
              to="/reportar"
              state={{ reporte }}
              className="rounded-xl bg-white px-3 py-2 text-xs font-extrabold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50"
            >
              ✎ Editar reporte
            </Link>
          </div>
        </div>

        {error && (
          <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-bold text-critico ring-1 ring-red-200">
            {error}
          </div>
        )}
        {ok && (
          <div role="status" className="rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-800">
            {ok}
          </div>
        )}

        <section
          className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200"
          style={{ borderLeft: `6px solid ${meta.color}` }}
        >
          <h2 className="text-sm font-black uppercase tracking-wide text-slate-500">Datos del triaje</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
            <Dato etiqueta="Parroquia">{reporte.parroquia || 'Sin parroquia'}</Dato>
            <Dato etiqueta="Contacto">{reporte.contacto || '—'}</Dato>
            <Dato etiqueta="Teléfono">
              {reporte.telefono ? <a href={`tel:${reporte.telefono}`} className="text-sky-700 underline">{reporte.telefono}</a> : '—'}
            </Dato>
            <Dato etiqueta="Personas afectadas">{reporte.personas}</Dato>
            <Dato etiqueta="Personas atrapadas">{reporte.personasAtrapadas ? 'SÍ 🔴' : 'No'}</Dato>
            <Dato etiqueta="Nivel del agua">{ETIQUETA_AGUA[reporte.nivelAgua] || reporte.nivelAgua}</Dato>
            <Dato etiqueta="Vivienda">{ETIQUETA_VIVIENDA[reporte.estadoVivienda] || reporte.estadoVivienda}</Dato>
            <Dato etiqueta="Grupos vulnerables">
              {reporte.vulnerables?.length
                ? reporte.vulnerables.map((v) => ETIQUETA_VULNERABLE[v] || v).join(', ')
                : 'Ninguno'}
            </Dato>
            <Dato etiqueta="Registrado">{reporte.creado ? formatoFecha(reporte.creado) : '—'}</Dato>
          </div>
          {reporte.observaciones && (
            <p className="mt-3 rounded-xl bg-slate-50 p-3 text-sm italic text-slate-700">“{reporte.observaciones}”</p>
          )}
          {cerrado && (
            <p className="mt-3 rounded-xl bg-slate-100 p-3 text-sm text-slate-700">
              <b>Caso cerrado.</b> {reporte.motivoCierre ? `Motivo: ${reporte.motivoCierre}.` : ''}{' '}
              {reporte.cerradoEn ? `(${formatoFecha(reporte.cerradoEn)})` : ''} No admite nuevas entregas hasta que
              un administrador lo reabra.
            </p>
          )}
          {sinSincronizar && (
            <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-900">
              Este caso aún no se sincronizó. El seguimiento se habilita cuando llegue al servidor.
            </p>
          )}
          {!sinSincronizar && tieneEvidenciaReporte(reporte) && (
            <div className="mt-3 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setVerEvidencia(true)}
                className="rounded-xl bg-pizarra px-3.5 py-2 text-xs font-extrabold text-white hover:opacity-90"
              >
                Ver evidencia de Telegram
              </button>
            </div>
          )}
        </section>

        <div className="grid gap-4 lg:grid-cols-5">
          <div className="lg:col-span-3">
            {puedeRegistrar ? (
              <form onSubmit={guardar} className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-black">
                    {editandoAyudaId ? `Editar entrega #${editandoAyudaId}` : 'Registrar entrega'}
                  </h2>
                  {editandoAyudaId && (
                    <button
                      type="button"
                      onClick={cancelarEdicion}
                      className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-200"
                    >
                      Cancelar edición
                    </button>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="sg-entidad" className="etiqueta !mb-0">Quién prestó la ayuda *</label>
                      {usuario?.rol === 'admin' && (
                        <Link to="/entidades" className="text-xs font-extrabold text-sky-700 hover:underline">
                          Gestionar →
                        </Link>
                      )}
                    </div>
                    <select
                      id="sg-entidad"
                      className="campo mt-1"
                      value={f.entidadId}
                      onChange={(e) => set('entidadId', e.target.value)}
                    >
                      <option value="">Selecciona…</option>
                      {entidades.map((en) => (
                        <option key={en.id} value={en.id}>
                          {en.nombre} ({en.tipo === 'juridica' ? 'jurídica' : 'natural'})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="sg-fecha" className="etiqueta">Fecha y hora</label>
                    <input
                      id="sg-fecha"
                      type="datetime-local"
                      className="campo"
                      value={f.entregadoEn}
                      max={aInputLocal(new Date())}
                      onChange={(e) => set('entregadoEn', e.target.value)}
                    />
                  </div>
                </div>
                {entidades.length === 0 && !cargando && (
                  <p className="-mt-2 text-xs text-amber-800">
                    No hay entidades registradas aún.{' '}
                    {usuario?.rol === 'admin'
                      ? 'Regístralas en Entidades antes de cargar entregas.'
                      : 'Solicita a un administrador que registre la entidad cooperante.'}
                  </p>
                )}

                <fieldset className="space-y-3">
                  <legend className="etiqueta">Qué se entregó y cuánto *</legend>

                  <div className="rounded-xl bg-slate-50 p-2.5">
                    <p className="mb-1.5 text-xs font-bold text-slate-500">Toca para añadir rápido:</p>
                    <div className="flex flex-wrap gap-1.5">
                      {Object.entries(SUGERENCIAS).flatMap(([cat, lista]) =>
                        lista.map(([prod, uni]) => (
                          <button
                            key={`${cat}-${prod}`}
                            type="button"
                            onClick={() => agregarFila({ categoria: cat, producto: prod, unidad: uni })}
                            className="rounded-full bg-white px-3 py-1.5 text-xs font-bold text-slate-700 ring-1 ring-slate-300 hover:bg-sky-50"
                          >
                            + {prod}
                          </button>
                        ))
                      )}
                    </div>
                  </div>

                  <ul className="space-y-2.5">
                    {filas.map((fila, idx) => (
                      <li key={fila.key} className="rounded-xl border border-slate-200 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-slate-500">Producto {idx + 1}</span>
                          <button
                            type="button"
                            onClick={() => quitarFila(fila.key)}
                            aria-label={`Quitar producto ${idx + 1}`}
                            className="rounded-lg px-2 py-1 text-sm font-black text-slate-500 hover:bg-red-50 hover:text-critico"
                          >
                            ✕
                          </button>
                        </div>
                        <div className="mt-1 grid grid-cols-6 gap-2">
                          <div className="col-span-6 sm:col-span-3">
                            <label className="sr-only" htmlFor={`sg-prod-${fila.key}`}>Producto</label>
                            <input
                              id={`sg-prod-${fila.key}`}
                              list="sg-sugeridos"
                              maxLength={100}
                              className="campo"
                              placeholder="Producto (ej. Arroz)"
                              value={fila.producto}
                              onChange={(e) => cambiarFila(fila.key, 'producto', e.target.value)}
                            />
                          </div>
                          <div className="col-span-3 sm:col-span-1">
                            <label className="sr-only" htmlFor={`sg-cant-${fila.key}`}>Cantidad</label>
                            <input
                              id={`sg-cant-${fila.key}`}
                              inputMode="decimal"
                              className="campo"
                              placeholder="Cant."
                              value={fila.cantidad}
                              onChange={(e) => cambiarFila(fila.key, 'cantidad', e.target.value)}
                            />
                          </div>
                          <div className="col-span-3 sm:col-span-2">
                            <label className="sr-only" htmlFor={`sg-uni-${fila.key}`}>Unidad</label>
                            <select
                              id={`sg-uni-${fila.key}`}
                              className="campo"
                              value={fila.unidad}
                              onChange={(e) => cambiarFila(fila.key, 'unidad', e.target.value)}
                            >
                              {Object.entries(UNIDADES).map(([k, t]) => (
                                <option key={k} value={k}>{t}</option>
                              ))}
                            </select>
                          </div>
                          <div className="col-span-3">
                            <label className="sr-only" htmlFor={`sg-pres-${fila.key}`}>Presentación</label>
                            <input
                              id={`sg-pres-${fila.key}`}
                              maxLength={60}
                              className="campo"
                              placeholder="Presentación (ej. 100 g)"
                              value={fila.presentacion}
                              onChange={(e) => cambiarFila(fila.key, 'presentacion', e.target.value)}
                            />
                          </div>
                          <div className="col-span-3">
                            <label className="sr-only" htmlFor={`sg-cat-${fila.key}`}>Categoría</label>
                            <select
                              id={`sg-cat-${fila.key}`}
                              className="campo"
                              value={fila.categoria}
                              onChange={(e) => cambiarFila(fila.key, 'categoria', e.target.value)}
                            >
                              {Object.entries(TIPOS_AYUDA).map(([k, t]) => (
                                <option key={k} value={k}>{t}</option>
                              ))}
                            </select>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>

                  <datalist id="sg-sugeridos">
                    {[...new Set(Object.values(SUGERENCIAS).flat().map(([p]) => p))].map((p) => (
                      <option key={p} value={p} />
                    ))}
                  </datalist>

                  <button
                    type="button"
                    onClick={() => {
                      setFilas((p) => [...p, filaVacia()]);
                    }}
                    className="w-full rounded-xl border-2 border-dashed border-slate-300 py-2.5 text-sm font-extrabold text-slate-600 hover:bg-slate-50"
                  >
                    ＋ Añadir otro producto
                  </button>
                  <p className="text-xs text-slate-500">
                    Ej.: «Arroz · 2 · kg» o «Tallarines · 2 · paquetes · 100 g». Usa la presentación solo para el
                    tamaño del empaque.
                  </p>
                </fieldset>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label htmlFor="sg-benef" className="etiqueta">Personas beneficiadas</label>
                    <input
                      id="sg-benef"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      className="campo"
                      value={f.beneficiarios}
                      onChange={(e) => set('beneficiarios', e.target.value)}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="sg-obs" className="etiqueta">Observaciones (opcional)</label>
                    <input
                      id="sg-obs"
                      maxLength={500}
                      className="campo"
                      value={f.observaciones}
                      onChange={(e) => set('observaciones', e.target.value)}
                    />
                  </div>
                </div>

                <button type="submit" disabled={guardando} className="btn-primario w-full disabled:opacity-50">
                  {guardando
                    ? 'Guardando…'
                    : editandoAyudaId
                      ? 'Guardar cambios de entrega'
                      : 'Registrar entrega'}
                </button>
                <p className="text-xs text-slate-500">
                  La primera entrega pasa el caso a «En atención». Para cerrarlo se pide un motivo desde la lista de
                  reportes del dashboard.
                </p>
              </form>
            ) : (
              <div className="rounded-2xl bg-white p-4 text-sm text-slate-600 shadow-sm ring-1 ring-slate-200">
                {cerrado
                  ? 'El caso está cerrado: no se pueden registrar más entregas.'
                  : 'El registro de entregas se habilita cuando el reporte esté sincronizado.'}
              </div>
            )}
          </div>

          <div className="space-y-4 lg:col-span-2">
            <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
              <h2 className="text-lg font-black">Total entregado en este caso</h2>
              {cargando ? (
                <p className="mt-2 text-sm text-slate-600">Cargando…</p>
              ) : totales.length === 0 ? (
                <p className="mt-2 text-sm text-slate-600">Aún no hay productos registrados.</p>
              ) : (
                <ul className="mt-2 divide-y divide-slate-100 text-sm">
                  {totales.map((t) => (
                    <li key={`${t.producto}|${t.unidad}`} className="flex items-center justify-between gap-3 py-1.5">
                      <span className="font-semibold">{t.producto}</span>
                      <span className="whitespace-nowrap font-black text-slate-800">
                        {fmtNum(t.cantidad)} <span className="font-semibold text-slate-500">{UNIDADES[t.unidad] || t.unidad}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
              <h2 className="text-lg font-black">Entregas ({ayudas.length})</h2>
              {cargando ? (
                <p className="mt-2 text-sm text-slate-600">Cargando…</p>
              ) : ayudas.length === 0 ? (
                <p className="mt-2 text-sm text-slate-600">Aún no hay entregas registradas para este caso.</p>
              ) : (
                <ul className="mt-3 space-y-2.5">
                  {ayudas.map((a) => {
                    const ocupada = eliminandoId === a.id || guardando;
                    const puedeGestionarAyuda =
                      puedeRegistrar &&
                      (usuario?.rol === 'admin' || a.registradoPor === usuario?.id);
                    return (
                      <li key={a.id} className="rounded-xl border border-slate-200 p-3 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-extrabold">
                            {a.entidad}
                            {a.entidadTipo ? (
                              <span className="font-semibold text-slate-500">
                                {' '}
                                ({TIPOS_ENTIDAD[a.entidadTipo] || a.entidadTipo})
                              </span>
                            ) : null}
                          </span>
                          <span className="text-xs text-slate-500">{formatoFecha(a.entregadoEn)}</span>
                        </div>
                        {a.items?.length ? (
                          <ul className="mt-2 space-y-1">
                            {a.items.map((i) => (
                              <li key={i.id} className="flex items-baseline justify-between gap-3">
                                <span>
                                  {i.producto}
                                  {i.presentacion ? (
                                    <span className="text-slate-500"> · {i.presentacion}</span>
                                  ) : null}
                                </span>
                                <span className="whitespace-nowrap font-bold">
                                  {fmtNum(i.cantidad)}{' '}
                                  <span className="font-semibold text-slate-500">
                                    {UNIDADES[i.unidad] || i.unidad}
                                  </span>
                                </span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="mt-1.5 font-semibold">{a.detalle}</p>
                        )}
                        {(a.beneficiarios != null || a.observaciones) && (
                          <p className="mt-2 border-t border-slate-100 pt-1.5 text-xs text-slate-600">
                            {a.beneficiarios != null ? `${a.beneficiarios} beneficiarios` : ''}
                            {a.beneficiarios != null && a.observaciones ? ' · ' : ''}
                            {a.observaciones ? <i>{a.observaciones}</i> : null}
                          </p>
                        )}
                        {puedeGestionarAyuda && (
                          <div className="mt-2.5 flex justify-end gap-2 border-t border-slate-100 pt-2">
                            <button
                              type="button"
                              disabled={ocupada}
                              onClick={() => iniciarEdicionAyuda(a)}
                              className="rounded-lg bg-sky-50 px-2.5 py-1 text-xs font-extrabold text-sky-800 hover:bg-sky-100 disabled:opacity-50"
                            >
                              ✎ Editar
                            </button>
                            <button
                              type="button"
                              disabled={ocupada}
                              onClick={() => manejarEliminarAyuda(a)}
                              className="rounded-lg bg-red-50 px-2.5 py-1 text-xs font-extrabold text-red-700 hover:bg-red-100 disabled:opacity-50"
                            >
                              {eliminandoId === a.id ? 'Eliminando…' : '🗑 Eliminar'}
                            </button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </div>
      </main>

      {verEvidencia && !sinSincronizar && (
        <ModalEvidencia
          id={reporte.id}
          origen="reporte"
          titulo={`Evidencia · ${etiquetaReporte(reporte)}`}
          onCerrar={() => setVerEvidencia(false)}
        />
      )}
    </div>
  );
}

