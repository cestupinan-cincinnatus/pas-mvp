import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { LogoPAS, NombrePAS, InsigniaPrioridad } from '../components/Marca.jsx';
import { META_PRIORIDAD } from '../lib/prioridad.js';
import { useAuth } from '../lib/auth.js';
import {
  ETIQUETA_AGUA,
  ETIQUETA_ESTADO,
  ETIQUETA_VIVIENDA,
  ETIQUETA_VULNERABLE,
  TIPOS_AYUDA,
  TIPOS_ENTIDAD,
  crearEntidad,
  etiquetaReporte,
  listarAyudas,
  listarEntidades,
  registrarAyuda,
  useEstadoReportes,
  useReportes,
} from '../lib/reportes.js';

const aInputLocal = (d) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

const formatoFecha = (iso) =>
  new Date(iso).toLocaleString('es-EC', { dateStyle: 'short', timeStyle: 'short' });

const FORM_VACIO = () => ({
  tipoAyuda: 'alimentos',
  detalle: '',
  beneficiarios: '',
  entidadId: '',
  observaciones: '',
  entregadoEn: aInputLocal(new Date()),
});
const ENTIDAD_VACIA = { tipo: 'juridica', nombre: '', documento: '', contacto: '' };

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
  const [nuevaEntidad, setNuevaEntidad] = useState(null); // null = cerrado
  const [guardando, setGuardando] = useState(false);

  const idReporte = reporte?.id;
  const sinSincronizar = Boolean(reporte?.pendienteCreacion);
  const cerrado = reporte?.estado === 'atendido';
  const puedeRegistrar = Boolean(reporte) && !cerrado && !sinSincronizar;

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

  const guardarEntidad = async () => {
    if (guardando) return;
    setGuardando(true);
    setError('');
    const r = await crearEntidad(nuevaEntidad);
    setGuardando(false);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    setEntidades((l) => [...l, r.entidad].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')));
    set('entidadId', String(r.entidad.id));
    setNuevaEntidad(null);
  };

  const guardar = async (e) => {
    e.preventDefault();
    if (guardando || !reporte) return;
    setGuardando(true);
    setError('');
    setOk('');
    const r = await registrarAyuda(reporte, { ...f, entidadId: f.entidadId ? Number(f.entidadId) : null });
    setGuardando(false);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    setOk('Entrega registrada.');
    setF({ ...FORM_VACIO(), entidadId: f.entidadId });
    cargar();
  };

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

  return (
    <div className="min-h-dvh bg-humo pb-10 text-pizarra">
      {cabecera}
      <main className="mx-auto max-w-5xl space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-black">Seguimiento · {etiquetaReporte(reporte)}</h1>
            <p className="text-slate-600">
              {reporte.canton} · {reporte.sector}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <InsigniaPrioridad prioridad={reporte.prioridad} />
            <span className="rounded-lg bg-slate-200 px-2.5 py-1 text-xs font-extrabold text-slate-800">
              {ETIQUETA_ESTADO[reporte.estado] || reporte.estado}
            </span>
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

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-4">
            {/* Resumen del triaje */}
            <section
              className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200"
              style={{ borderLeft: `6px solid ${meta.color}` }}
            >
              <h2 className="text-lg font-black">Datos del triaje</h2>
              <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                <Dato etiqueta="Contacto">{reporte.contacto || '—'}</Dato>
                <Dato etiqueta="Teléfono">
                  {reporte.telefono ? <a href={`tel:${reporte.telefono}`} className="text-sky-700 underline">{reporte.telefono}</a> : '—'}
                </Dato>
                <Dato etiqueta="Personas afectadas">{reporte.personas}</Dato>
                <Dato etiqueta="Personas atrapadas">{reporte.personasAtrapadas ? 'SÍ 🔴' : 'No'}</Dato>
                <Dato etiqueta="Nivel del agua">{ETIQUETA_AGUA[reporte.nivelAgua] || reporte.nivelAgua}</Dato>
                <Dato etiqueta="Estado de la vivienda">{ETIQUETA_VIVIENDA[reporte.estadoVivienda] || reporte.estadoVivienda}</Dato>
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
            </section>

            {/* Entregas */}
            <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
              <h2 className="text-lg font-black">Entregas de ayuda ({ayudas.length})</h2>
              {cargando ? (
                <p className="mt-2 text-sm text-slate-600">Cargando…</p>
              ) : ayudas.length === 0 ? (
                <p className="mt-2 text-sm text-slate-600">Aún no hay entregas registradas para este caso.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {ayudas.map((a) => (
                    <li key={a.id} className="rounded-xl border border-slate-200 p-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="rounded bg-sky-100 px-2 py-0.5 text-xs font-extrabold text-sky-900">
                          {TIPOS_AYUDA[a.tipoAyuda] || a.tipoAyuda}
                        </span>
                        <span className="text-xs text-slate-500">{formatoFecha(a.entregadoEn)}</span>
                      </div>
                      <p className="mt-1.5 font-semibold">{a.detalle}</p>
                      <p className="mt-1 text-xs text-slate-600">
                        Prestó: <b>{a.entidad}</b>
                        {a.entidadTipo ? ` (${TIPOS_ENTIDAD[a.entidadTipo] || a.entidadTipo})` : ''}
                        {a.beneficiarios != null ? ` · ${a.beneficiarios} beneficiarios` : ''}
                      </p>
                      {a.observaciones && <p className="mt-1 text-xs italic text-slate-600">{a.observaciones}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* Formulario */}
          <div>
            {puedeRegistrar ? (
              <form onSubmit={guardar} className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
                <h2 className="text-lg font-black">Registrar entrega</h2>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="sg-tipo" className="etiqueta">Tipo de ayuda *</label>
                    <select id="sg-tipo" className="campo" value={f.tipoAyuda} onChange={(e) => set('tipoAyuda', e.target.value)}>
                      {Object.entries(TIPOS_AYUDA).map(([k, t]) => (
                        <option key={k} value={k}>{t}</option>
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

                <div>
                  <label htmlFor="sg-detalle" className="etiqueta">Qué se entregó y cuánto *</label>
                  <textarea
                    id="sg-detalle"
                    rows={3}
                    maxLength={500}
                    className="campo"
                    placeholder="Ej.: 2 kits de alimentos y 12 botellones de agua"
                    value={f.detalle}
                    onChange={(e) => set('detalle', e.target.value)}
                  />
                  <p className="mt-1 text-right text-xs text-slate-500">{f.detalle.length}/500</p>
                </div>

                <div>
                  <label htmlFor="sg-benef" className="etiqueta">Personas beneficiadas (opcional)</label>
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

                <div>
                  <label htmlFor="sg-entidad" className="etiqueta">Quién prestó la ayuda *</label>
                  <div className="flex gap-2">
                    <select id="sg-entidad" className="campo" value={f.entidadId} onChange={(e) => set('entidadId', e.target.value)}>
                      <option value="">Selecciona…</option>
                      {entidades.map((en) => (
                        <option key={en.id} value={en.id}>
                          {en.nombre} ({en.tipo === 'juridica' ? 'jurídica' : 'natural'})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setNuevaEntidad(nuevaEntidad ? null : { ...ENTIDAD_VACIA })}
                      className="btn-claro !min-h-[48px] shrink-0 !px-3 !text-sm"
                    >
                      {nuevaEntidad ? 'Cancelar' : '＋ Nueva'}
                    </button>
                  </div>
                </div>

                {nuevaEntidad && (
                  <div className="space-y-2 rounded-xl border border-slate-300 bg-slate-50 p-3">
                    <select
                      className="campo"
                      value={nuevaEntidad.tipo}
                      onChange={(e) => setNuevaEntidad({ ...nuevaEntidad, tipo: e.target.value })}
                      aria-label="Tipo de entidad"
                    >
                      {Object.entries(TIPOS_ENTIDAD).map(([k, t]) => (
                        <option key={k} value={k}>{t}</option>
                      ))}
                    </select>
                    <input
                      className="campo"
                      placeholder="Nombre o razón social *"
                      maxLength={150}
                      value={nuevaEntidad.nombre}
                      onChange={(e) => setNuevaEntidad({ ...nuevaEntidad, nombre: e.target.value })}
                    />
                    <input
                      className="campo"
                      inputMode="numeric"
                      placeholder="Cédula o RUC (opcional)"
                      maxLength={13}
                      value={nuevaEntidad.documento}
                      onChange={(e) => setNuevaEntidad({ ...nuevaEntidad, documento: e.target.value })}
                    />
                    <input
                      className="campo"
                      placeholder="Teléfono o correo de contacto (opcional)"
                      maxLength={100}
                      value={nuevaEntidad.contacto}
                      onChange={(e) => setNuevaEntidad({ ...nuevaEntidad, contacto: e.target.value })}
                    />
                    <button
                      type="button"
                      disabled={guardando}
                      onClick={guardarEntidad}
                      className="btn-primario !min-h-[44px] w-full !text-sm disabled:opacity-50"
                    >
                      Guardar entidad
                    </button>
                  </div>
                )}

                <div>
                  <label htmlFor="sg-obs" className="etiqueta">Observaciones (opcional)</label>
                  <textarea
                    id="sg-obs"
                    rows={2}
                    maxLength={500}
                    className="campo"
                    value={f.observaciones}
                    onChange={(e) => set('observaciones', e.target.value)}
                  />
                </div>

                <button type="submit" disabled={guardando} className="btn-primario w-full disabled:opacity-50">
                  {guardando ? 'Guardando…' : 'Registrar entrega'}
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
        </div>
      </main>
    </div>
  );
}