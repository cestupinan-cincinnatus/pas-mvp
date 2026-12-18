import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { LogoPAS, NombrePAS, InsigniaPrioridad } from '../components/Marca.jsx';
import { useAuth } from '../lib/auth.js';
import { etiquetaReporte, useEstadoReportes, useReportes } from '../lib/reportes.js';
import {
  buscarExpedientePorReporte,
  calcularEdad,
  eliminarExpediente,
  guardarExpediente,
  MOVILIDADES,
  PARENTESCOS,
  SEXOS,
  SITUACIONES_MIGRATORIAS,
  TIPOS_DOCUMENTO,
  useEstadoExpedientes,
  useExpedientes,
} from '../lib/expedientes.js';

let seqIntegrante = 0;

function crearIntegranteVacio(extra = {}) {
  return {
    _key: ++seqIntegrante,
    esJefeHogar: false,
    nombresApellidos: '',
    tipoDocumento: 'cedula',
    numeroDocumento: '',
    fechaNacimiento: '',
    sexo: 'no_declara',
    parentesco: 'hijo_hija',
    nacionalidad: 'Ecuatoriana',
    situacionMigratoria: 'no_declara',
    tieneDiscapacidad: false,
    detalleDiscapacidad: '',
    alergias: '',
    condicionesSalud: '',
    medicacion: '',
    movilidad: 'autonoma',
    observaciones: '',
    ...extra,
  };
}

function formularioDesde(reporte, existente) {
  if (existente) {
    const lista =
      existente.integrantes?.length > 0
        ? existente.integrantes.map((it, idx) =>
            crearIntegranteVacio({
              ...it,
              esJefeHogar: idx === 0 ? true : Boolean(it.esJefeHogar),
              parentesco: idx === 0 && !it.parentesco ? 'jefe_hogar' : it.parentesco || 'otro_familiar',
              numeroDocumento: it.numeroDocumento || '',
              fechaNacimiento: it.fechaNacimiento || '',
              detalleDiscapacidad: it.detalleDiscapacidad || '',
              alergias: it.alergias || '',
              condicionesSalud: it.condicionesSalud || '',
              medicacion: it.medicacion || '',
              observaciones: it.observaciones || '',
            })
          )
        : [
            crearIntegranteVacio({
              esJefeHogar: true,
              parentesco: 'jefe_hogar',
              nombresApellidos: existente.jefeNombresApellidos || '',
            }),
          ];

    return {
      jefeNombresApellidos: existente.jefeNombresApellidos || '',
      jefeTelefono: existente.jefeTelefono || '',
      emergenciaNombre: existente.emergenciaNombre || '',
      emergenciaParentesco: existente.emergenciaParentesco || '',
      emergenciaTelefono: existente.emergenciaTelefono || '',
      necesidadesAlimentarias: existente.necesidadesAlimentarias || '',
      necesidadesHigiene: existente.necesidadesHigiene || '',
      requerimientosMedicos: existente.requerimientosMedicos || '',
      necesidadesProteccion: existente.necesidadesProteccion || '',
      observaciones: existente.observaciones || '',
      integrantes: lista,
    };
  }

  const contactoBase = reporte?.contacto || '';
  return {
    jefeNombresApellidos: contactoBase,
    jefeTelefono: reporte?.telefono || '',
    emergenciaNombre: '',
    emergenciaParentesco: '',
    emergenciaTelefono: '',
    necesidadesAlimentarias: '',
    necesidadesHigiene: '',
    requerimientosMedicos: '',
    necesidadesProteccion: '',
    observaciones: '',
    integrantes: [
      crearIntegranteVacio({
        esJefeHogar: true,
        parentesco: 'jefe_hogar',
        nombresApellidos: contactoBase,
      }),
    ],
  };
}

export default function ExpedienteFamiliar() {
  const { reporteId } = useParams();
  const { usuario } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();

  const reportes = useReportes();
  const { listo: listoReportes } = useEstadoReportes();
  const expedientes = useExpedientes();
  const { listo: listoExp } = useEstadoExpedientes();

  const reporte = useMemo(() => {
    if (loc.state?.reporte) {
      return (
        reportes.find(
          (r) => String(r.id) === String(loc.state.reporte.id) || r.idCliente === loc.state.reporte.idCliente
        ) || loc.state.reporte
      );
    }
    return (
      reportes.find((r) => String(r.id) === String(reporteId) || String(r.idCliente) === String(reporteId)) ||
      null
    );
  }, [loc.state, reporteId, reportes]);

  const existente = useMemo(
    () => (loc.state?.expediente ? expedientes.find((e) => e.id === loc.state.expediente.id) || loc.state.expediente : buscarExpedientePorReporte(reporte)),
    [loc.state, expedientes, reporte]
  );

  const [form, setForm] = useState(() => formularioDesde(reporte, existente));
  const [inicializadoClave, setInicializadoClave] = useState('');
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [eliminando, setEliminando] = useState(false);

  useEffect(() => {
    const clave = `${reporte?.id || reporte?.idCliente || ''}|${existente?.id || existente?.idCliente || 'nuevo'}`;
    if (clave !== inicializadoClave && (reporte || existente)) {
      setForm(formularioDesde(reporte, existente));
      setInicializadoClave(clave);
    }
  }, [reporte, existente, inicializadoClave]);

  const setCampo = (k, v) => {
    setForm((prev) => ({ ...prev, [k]: v }));
    setError('');
  };

  const setIntegrante = (key, k, v) => {
    setForm((prev) => ({
      ...prev,
      integrantes: prev.integrantes.map((it) => {
        if (it._key !== key) return it;
        const actualizado = { ...it, [k]: v };
        if (k === 'parentesco') {
          actualizado.esJefeHogar = v === 'jefe_hogar';
        }
        if (k === 'esJefeHogar' && v) {
          actualizado.parentesco = 'jefe_hogar';
        }
        return actualizado;
      }),
    }));
    setError('');
  };

  const agregarIntegrante = () => {
    setForm((prev) => ({
      ...prev,
      integrantes: [...prev.integrantes, crearIntegranteVacio()],
    }));
  };

  const quitarIntegrante = (key) => {
    setForm((prev) => {
      if (prev.integrantes.length <= 1) return prev;
      const filtrados = prev.integrantes.filter((it) => it._key !== key);
      if (!filtrados.some((it) => it.esJefeHogar)) {
        filtrados[0] = { ...filtrados[0], esJefeHogar: true, parentesco: 'jefe_hogar' };
      }
      return { ...prev, integrantes: filtrados };
    });
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    if (guardando || !reporte) return;
    setGuardando(true);
    setError('');
    setAviso('');

    const res = await guardarExpediente(usuario, reporte, form, existente);
    setGuardando(false);

    if (!res.ok) {
      setError(res.error || 'No se pudo guardar el expediente familiar.');
      return;
    }

    setAviso(
      res.estado === 'sincronizado'
        ? 'Expediente familiar guardado y sincronizado.'
        : 'Sin conexión: el expediente quedó en cola y se sincronizará al recuperar señal.'
    );
    if (res.expediente) {
      setForm(formularioDesde(reporte, res.expediente));
    }
  };

  const onEliminar = async () => {
    if (!existente || eliminando) return;
    if (!window.confirm(`¿Eliminar el expediente ${existente.codigo} y todos sus integrantes?`)) return;
    setEliminando(true);
    setError('');
    const res = await eliminarExpediente(existente);
    setEliminando(false);
    if (!res.ok) {
      setError(res.error || 'No se pudo eliminar el expediente.');
      return;
    }
    if (reporte) {
      nav(`/seguimiento/${reporte.id}`, { replace: true });
    } else {
      nav('/dashboard', { replace: true });
    }
  };

  const volverUrl = reporte ? `/seguimiento/${reporte.id}` : '/dashboard';

  const cabecera = (
    <header className="sticky top-0 z-[1100] flex items-center gap-3 bg-pizarra px-4 py-3 text-humo shadow-lg">
      <LogoPAS tamano={36} />
      <div className="min-w-0 flex-1">
        <NombrePAS subtitulo={false} />
      </div>
      <div className="hidden text-xs font-bold uppercase tracking-widest text-cian-claro sm:block">
        Expediente familiar
      </div>
      <Link to={volverUrl} className="rounded-xl bg-white/10 px-4 py-2.5 text-sm font-bold hover:bg-white/20">
        ← Volver
      </Link>
    </header>
  );

  if (!reporte && (listoReportes || listoExp)) {
    return (
      <div className="min-h-dvh bg-humo text-pizarra">
        {cabecera}
        <main className="mx-auto max-w-lg p-6 text-center">
          <p className="text-lg font-black">No encontramos el reporte asociado.</p>
          <p className="mt-1 text-sm text-slate-600">Vuelve al seguimiento o al dashboard para abrir un caso.</p>
          <Link to="/dashboard" className="btn-primario mt-4 inline-flex">
            Ir al dashboard
          </Link>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-humo pb-14 text-pizarra">
      {cabecera}

      <form onSubmit={onSubmit} className="mx-auto max-w-4xl space-y-5 p-4">
        {/* Encabezado conceptual del expediente */}
        <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-lg bg-sky-100 px-2.5 py-1 text-xs font-black uppercase tracking-wide text-sky-900">
                  {existente?.codigo || 'EXPEDIENTE FAMILIAR'}
                </span>
                {reporte && (
                  <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-extrabold text-slate-700">
                    Vinculado al caso {etiquetaReporte(reporte)}
                  </span>
                )}
                {existente && !existente.sincronizado && (
                  <span className="rounded-lg bg-amber-100 px-2.5 py-1 text-xs font-extrabold text-amber-900">
                    Pendiente de sincronizar
                  </span>
                )}
              </div>
              <h1 className="mt-2 text-2xl font-black">Expediente familiar integral</h1>
              <p className="text-sm text-slate-600">
                {reporte ? `${reporte.canton} · ${reporte.sector}` : 'Registro familiar'} · Familia registrada:{' '}
                <b>{form.integrantes.length}</b> {form.integrantes.length === 1 ? 'integrante' : 'integrantes'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {reporte?.prioridad && <InsigniaPrioridad prioridad={reporte.prioridad} />}
              {existente && (
                <button
                  type="button"
                  disabled={eliminando || guardando}
                  onClick={onEliminar}
                  className="rounded-xl bg-red-50 px-3 py-2 text-xs font-extrabold text-red-700 ring-1 ring-red-200 hover:bg-red-100 disabled:opacity-50"
                >
                  {eliminando ? 'Eliminando…' : '🗑 Eliminar'}
                </button>
              )}
            </div>
          </div>
        </section>

        {error && (
          <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-bold text-critico ring-1 ring-red-200">
            {error}
          </div>
        )}
        {aviso && (
          <div role="status" className="rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-800">
            {aviso}
          </div>
        )}

        {/* Jefe de hogar / contacto y contacto de emergencia */}
        <section className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <h2 className="text-base font-black uppercase tracking-wide text-slate-600">
            Jefe de hogar / Responsable de contacto
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="ef-jefe" className="etiqueta">Nombres y apellidos *</label>
              <input
                id="ef-jefe"
                className="campo"
                value={form.jefeNombresApellidos}
                onChange={(e) => setCampo('jefeNombresApellidos', e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="ef-jefe-tel" className="etiqueta">Teléfono de contacto</label>
              <input
                id="ef-jefe-tel"
                type="tel"
                className="campo"
                value={form.jefeTelefono}
                onChange={(e) => setCampo('jefeTelefono', e.target.value)}
              />
            </div>
          </div>

          <div className="border-t border-slate-100 pt-3">
            <h3 className="text-sm font-black uppercase tracking-wide text-slate-500">Contacto de emergencia</h3>
            <div className="mt-2 grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="ef-em-nom" className="etiqueta">Nombre completo</label>
                <input
                  id="ef-em-nom"
                  className="campo"
                  value={form.emergenciaNombre}
                  onChange={(e) => setCampo('emergenciaNombre', e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="ef-em-par" className="etiqueta">Parentesco o relación</label>
                <input
                  id="ef-em-par"
                  className="campo"
                  placeholder="Ej. Vecino, tío, familiar"
                  value={form.emergenciaParentesco}
                  onChange={(e) => setCampo('emergenciaParentesco', e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="ef-em-tel" className="etiqueta">Teléfono de emergencia</label>
                <input
                  id="ef-em-tel"
                  type="tel"
                  className="campo"
                  value={form.emergenciaTelefono}
                  onChange={(e) => setCampo('emergenciaTelefono', e.target.value)}
                />
              </div>
            </div>
          </div>
        </section>

        {/* Integrantes del núcleo familiar */}
        <section className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-black uppercase tracking-wide text-slate-600">
                Integrantes del núcleo familiar ({form.integrantes.length})
              </h2>
              <p className="text-xs text-slate-500">Ficha individual por cada integrante del hogar.</p>
            </div>
            <button
              type="button"
              onClick={agregarIntegrante}
              className="rounded-xl bg-sky-50 px-3.5 py-2 text-xs font-extrabold text-sky-900 ring-1 ring-sky-200 hover:bg-sky-100"
            >
              ＋ Agregar integrante
            </button>
          </div>

          <div className="space-y-4">
            {form.integrantes.map((it, idx) => {
              const num = String(idx + 1).padStart(2, '0');
              const rolEtiqueta = it.esJefeHogar || it.parentesco === 'jefe_hogar' ? 'Jefe de hogar' : 'Familiar';
              const edadCalc = calcularEdad(it.fechaNacimiento);

              return (
                <article key={it._key} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/40 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-pizarra px-2 py-0.5 text-xs font-black text-humo">
                        Integrante {num}
                      </span>
                      <span className="text-xs font-extrabold text-slate-600">· {rolEtiqueta}</span>
                    </div>
                    {form.integrantes.length > 1 && (
                      <button
                        type="button"
                        onClick={() => quitarIntegrante(it._key)}
                        className="rounded-lg px-2 py-1 text-xs font-bold text-red-700 hover:bg-red-50"
                      >
                        Quitar integrante
                      </button>
                    )}
                  </div>

                  {/* Identificación y parentesco */}
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <label className="etiqueta">Nombres y apellidos *</label>
                      <input
                        className="campo bg-white"
                        value={it.nombresApellidos}
                        onChange={(e) => setIntegrante(it._key, 'nombresApellidos', e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="etiqueta">Parentesco</label>
                      <select
                        className="campo bg-white"
                        value={it.parentesco}
                        onChange={(e) => setIntegrante(it._key, 'parentesco', e.target.value)}
                      >
                        {Object.entries(PARENTESCOS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Documento, fecha/edad y sexo */}
                  <div className="grid gap-3 sm:grid-cols-4">
                    <div>
                      <label className="etiqueta">Tipo de documento</label>
                      <select
                        className="campo bg-white"
                        value={it.tipoDocumento}
                        onChange={(e) => setIntegrante(it._key, 'tipoDocumento', e.target.value)}
                      >
                        {Object.entries(TIPOS_DOCUMENTO).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="etiqueta">N.º de documento</label>
                      <input
                        className="campo bg-white"
                        placeholder="Si dispone"
                        value={it.numeroDocumento}
                        onChange={(e) => setIntegrante(it._key, 'numeroDocumento', e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="etiqueta">Fecha de nacimiento</label>
                      <input
                        type="date"
                        className="campo bg-white"
                        value={it.fechaNacimiento}
                        onChange={(e) => setIntegrante(it._key, 'fechaNacimiento', e.target.value)}
                      />
                      <span className="mt-1 block text-xs font-semibold text-slate-600">
                        Edad calculada: {edadCalc !== null ? `${edadCalc} años` : '—'}
                      </span>
                    </div>
                    <div>
                      <label className="etiqueta">Sexo</label>
                      <select
                        className="campo bg-white"
                        value={it.sexo}
                        onChange={(e) => setIntegrante(it._key, 'sexo', e.target.value)}
                      >
                        {Object.entries(SEXOS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Nacionalidad, situación migratoria y movilidad */}
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="etiqueta">Nacionalidad</label>
                      <input
                        className="campo bg-white"
                        value={it.nacionalidad}
                        onChange={(e) => setIntegrante(it._key, 'nacionalidad', e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="etiqueta">Situación migratoria</label>
                      <select
                        className="campo bg-white"
                        value={it.situacionMigratoria}
                        onChange={(e) => setIntegrante(it._key, 'situacionMigratoria', e.target.value)}
                      >
                        {Object.entries(SITUACIONES_MIGRATORIAS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="etiqueta">Movilidad</label>
                      <select
                        className="campo bg-white"
                        value={it.movilidad}
                        onChange={(e) => setIntegrante(it._key, 'movilidad', e.target.value)}
                      >
                        {Object.entries(MOVILIDADES).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Discapacidad, salud, alergias y medicación */}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-slate-200 bg-white p-3">
                      <label className="flex cursor-pointer items-center gap-2 text-sm font-bold">
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-sky-600"
                          checked={it.tieneDiscapacidad}
                          onChange={(e) => setIntegrante(it._key, 'tieneDiscapacidad', e.target.checked)}
                        />
                        Presenta discapacidad / necesita apoyo
                      </label>
                      {it.tieneDiscapacidad && (
                        <input
                          className="campo mt-2"
                          placeholder="Tipo de discapacidad y necesidades de apoyo"
                          value={it.detalleDiscapacidad}
                          onChange={(e) => setIntegrante(it._key, 'detalleDiscapacidad', e.target.value)}
                        />
                      )}
                    </div>
                    <div>
                      <label className="etiqueta">Alergias conocidas</label>
                      <input
                        className="campo bg-white"
                        placeholder="Sustancias o medicamentos"
                        value={it.alergias}
                        onChange={(e) => setIntegrante(it._key, 'alergias', e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="etiqueta">Salud / condiciones relevantes</label>
                      <input
                        className="campo bg-white"
                        placeholder="Enfermedades crónicas, embarazo, etc."
                        value={it.condicionesSalud}
                        onChange={(e) => setIntegrante(it._key, 'condicionesSalud', e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="etiqueta">Medicación requerida</label>
                      <input
                        className="campo bg-white"
                        placeholder="Medicamentos que requiere"
                        value={it.medicacion}
                        onChange={(e) => setIntegrante(it._key, 'medicacion', e.target.value)}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="etiqueta">Observaciones del integrante</label>
                    <input
                      className="campo bg-white"
                      placeholder="Información adicional relevante"
                      value={it.observaciones}
                      onChange={(e) => setIntegrante(it._key, 'observaciones', e.target.value)}
                    />
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Necesidades transversales del hogar */}
        <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <h2 className="text-base font-black uppercase tracking-wide text-slate-600">
            Necesidades especiales y protección del hogar
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="ef-alim" className="etiqueta">Necesidades alimentarias especiales</label>
              <textarea
                id="ef-alim"
                rows={2}
                className="campo"
                placeholder="Fórmulas infantiles, dieta blanda, sin azúcar, etc."
                value={form.necesidadesAlimentarias}
                onChange={(e) => setCampo('necesidadesAlimentarias', e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="ef-hig" className="etiqueta">Necesidades de higiene y cuidado</label>
              <textarea
                id="ef-hig"
                rows={2}
                className="campo"
                placeholder="Pañales, insumos menstruales, kit de cuidado, etc."
                value={form.necesidadesHigiene}
                onChange={(e) => setCampo('necesidadesHigiene', e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="ef-med" className="etiqueta">Requerimientos de atención médica</label>
              <textarea
                id="ef-med"
                rows={2}
                className="campo"
                placeholder="Evaluación médica urgente, curaciones, control, etc."
                value={form.requerimientosMedicos}
                onChange={(e) => setCampo('requerimientosMedicos', e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="ef-prot" className="etiqueta">Protección y asistencia especializada</label>
              <textarea
                id="ef-prot"
                rows={2}
                className="campo"
                placeholder="Acompañamiento psicosocial, protección de NNA, etc."
                value={form.necesidadesProteccion}
                onChange={(e) => setCampo('necesidadesProteccion', e.target.value)}
              />
            </div>
          </div>
          <div>
            <label htmlFor="ef-obs" className="etiqueta">Observaciones generales del expediente</label>
            <textarea
              id="ef-obs"
              rows={2}
              className="campo"
              value={form.observaciones}
              onChange={(e) => setCampo('observaciones', e.target.value)}
            />
          </div>
        </section>

        <div className="flex flex-wrap justify-end gap-3">
          <Link to={volverUrl} className="btn-claro">
            Cancelar
          </Link>
          <button type="submit" disabled={guardando} className="btn-primario disabled:opacity-50">
            {guardando ? 'Guardando…' : existente ? 'Guardar cambios del expediente' : 'Guardar expediente familiar'}
          </button>
        </div>
      </form>
    </div>
  );
}
