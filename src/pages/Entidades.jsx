import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { LogoPAS, NombrePAS } from '../components/Marca.jsx';
import { useAuth } from '../lib/auth.js';
import {
  TIPOS_ENTIDAD,
  actualizarEntidad,
  crearEntidad,
  eliminarEntidad,
  listarEntidades,
} from '../lib/entidades.js';

const FORM_VACIO = {
  tipo: 'juridica',
  nombre: '',
  documento: '',
  contacto: '',
};

export default function Entidades() {
  const { usuario } = useAuth();
  const esAdmin = usuario?.rol === 'admin';

  const [entidades, setEntidades] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [editandoId, setEditandoId] = useState(null);
  const [form, setForm] = useState(FORM_VACIO);
  const [busqueda, setBusqueda] = useState('');
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');

  const cargar = useCallback(async () => {
    setCargando(true);
    const res = await listarEntidades();
    setEntidades(res.entidades);
    if (!res.ok) setError(res.error);
    setCargando(false);
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const setCampo = (k, v) => setForm((prev) => ({ ...prev, [k]: v }));

  const iniciarEdicion = (entidad) => {
    setError('');
    setOk('');
    setEditandoId(entidad.id);
    setForm({
      tipo: entidad.tipo || 'juridica',
      nombre: entidad.nombre || '',
      documento: entidad.documento || '',
      contacto: entidad.contacto || '',
    });
  };

  const cancelarEdicion = () => {
    setEditandoId(null);
    setForm(FORM_VACIO);
    setError('');
  };

  const guardar = async (e) => {
    e.preventDefault();
    if (!esAdmin || guardando) return;
    setGuardando(true);
    setError('');
    setOk('');

    const res = editandoId
      ? await actualizarEntidad(editandoId, form)
      : await crearEntidad(form);

    setGuardando(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }

    setOk(editandoId ? 'Entidad actualizada.' : 'Entidad registrada correctamente.');
    setEditandoId(null);
    setForm(FORM_VACIO);
    cargar();
  };

  const borrar = async (entidad) => {
    if (!esAdmin || guardando) return;
    if (!window.confirm(`¿Eliminar "${entidad.nombre}"? Solo se permite si no tiene entregas registradas.`)) {
      return;
    }
    setGuardando(true);
    setError('');
    setOk('');
    const res = await eliminarEntidad(entidad.id);
    setGuardando(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    if (editandoId === entidad.id) cancelarEdicion();
    setOk('Entidad eliminada.');
    cargar();
  };

  const listaFiltrada = entidades.filter((en) => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return true;
    return (
      String(en.nombre || '').toLowerCase().includes(q) ||
      String(en.documento || '').toLowerCase().includes(q) ||
      String(en.contacto || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="min-h-dvh bg-humo pb-10 text-pizarra">
      <header className="sticky top-0 z-[1100] flex items-center gap-3 bg-pizarra px-4 py-3 text-humo shadow-lg">
        <LogoPAS tamano={36} />
        <div className="min-w-0 flex-1">
          <NombrePAS subtitulo={false} />
        </div>
        <div className="hidden text-xs font-bold uppercase tracking-widest text-cian-claro sm:block">
          Entidades cooperantes
        </div>
        <Link to="/dashboard" className="rounded-xl bg-white/10 px-4 py-2.5 text-sm font-bold hover:bg-white/20">
          ← Dashboard
        </Link>
      </header>

      <main className="mx-auto max-w-5xl space-y-4 p-4">
        <div>
          <h1 className="text-2xl font-black">Entidades y donantes de ayuda</h1>
          <p className="text-sm text-slate-600">
            Catálogo centralizado de instituciones, organizaciones y personas naturales que entregan asistencia en campo.
          </p>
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

        <div className={`grid gap-4 ${esAdmin ? 'lg:grid-cols-12' : ''}`}>
          {esAdmin && (
            <section className="lg:col-span-5">
              <form onSubmit={guardar} className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
                <h2 className="text-lg font-black">
                  {editandoId ? 'Editar entidad' : 'Registrar nueva entidad'}
                </h2>

                <div>
                  <label htmlFor="ent-tipo" className="etiqueta">Tipo de entidad *</label>
                  <select
                    id="ent-tipo"
                    className="campo"
                    value={form.tipo}
                    onChange={(e) => setCampo('tipo', e.target.value)}
                  >
                    {Object.entries(TIPOS_ENTIDAD).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="ent-nombre" className="etiqueta">Nombre o razón social *</label>
                  <input
                    id="ent-nombre"
                    required
                    maxLength={150}
                    className="campo"
                    placeholder="Ej.: Cruz Roja Ecuatoriana / Juan Pérez"
                    value={form.nombre}
                    onChange={(e) => setCampo('nombre', e.target.value)}
                  />
                </div>

                <div>
                  <label htmlFor="ent-doc" className="etiqueta">Cédula o RUC (opcional)</label>
                  <input
                    id="ent-doc"
                    inputMode="numeric"
                    maxLength={13}
                    className="campo"
                    placeholder="10 o 13 dígitos numéricos"
                    value={form.documento}
                    onChange={(e) => setCampo('documento', e.target.value)}
                  />
                </div>

                <div>
                  <label htmlFor="ent-contacto" className="etiqueta">Teléfono o correo (opcional)</label>
                  <input
                    id="ent-contacto"
                    maxLength={100}
                    className="campo"
                    placeholder="Ej.: 0991234567 / contacto@org.ec"
                    value={form.contacto}
                    onChange={(e) => setCampo('contacto', e.target.value)}
                  />
                </div>

                <div className="flex gap-2 pt-1">
                  {editandoId && (
                    <button
                      type="button"
                      disabled={guardando}
                      onClick={cancelarEdicion}
                      className="btn-claro flex-1 !text-sm"
                    >
                      Cancelar
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={guardando}
                    className="btn-primario flex-1 !text-sm disabled:opacity-50"
                  >
                    {guardando ? 'Guardando…' : editandoId ? 'Guardar cambios' : 'Registrar entidad'}
                  </button>
                </div>
              </form>
            </section>
          )}

          <section className={esAdmin ? 'lg:col-span-7' : ''}>
            <div className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-black">Entidades registradas ({listaFiltrada.length})</h2>
                <input
                  type="search"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Buscar por nombre, RUC/cédula o contacto…"
                  className="min-h-[40px] w-full rounded-xl border border-slate-300 px-3 text-sm sm:w-64"
                />
              </div>

              {cargando ? (
                <p className="text-sm text-slate-600">Cargando entidades…</p>
              ) : listaFiltrada.length === 0 ? (
                <p className="text-sm text-slate-600">No hay entidades registradas que coincidan con la búsqueda.</p>
              ) : (
                <ul className="space-y-2">
                  {listaFiltrada.map((en) => (
                    <li
                      key={en.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 text-sm"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-black text-pizarra">{en.nombre}</span>
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700">
                            {TIPOS_ENTIDAD[en.tipo] || en.tipo}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-600">
                          {en.documento ? `Doc.: ${en.documento}` : 'Sin documento'}
                          {en.contacto ? ` · Contacto: ${en.contacto}` : ''}
                        </p>
                      </div>

                      {esAdmin && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => iniciarEdicion(en)}
                            className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-extrabold text-slate-700 hover:bg-slate-200"
                          >
                            ✎ Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => borrar(en)}
                            className="rounded-lg bg-red-50 px-2.5 py-1.5 text-xs font-extrabold text-critico hover:bg-red-100"
                          >
                            Eliminar
                          </button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}