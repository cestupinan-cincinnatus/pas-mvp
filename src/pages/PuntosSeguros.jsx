import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth.js';
import { CANTONES_LISTA } from '../lib/cantones.js';
import {
  actualizarPuntoSeguro,
  crearPuntoSeguro,
  desactivarPuntoSeguro,
  eliminarPuntoSeguro,
  esPuntoTemporal,
  ETIQUETA_TIPO_PUNTO,
  LIMITE_CONSULTA_BD,
  usePuntosSeguros,
} from '../lib/puntosSeguros.js';
import { LogoPAS, NombrePAS } from '../components/Marca.jsx';
import MiniMapa from '../components/MiniMapa.jsx';

const FORM_INICIAL = {
  nombre: '',
  tipo: 'albergue',
  canton: 'Guayaquil',
  sector: '',
  lat: '',
  lon: '',
  capacidad: '',
  organizacion: '',
  contacto: '',
  horario: '24 horas',
};

export default function PuntosSeguros() {
  const { usuario } = useAuth();
  const puntos = usePuntosSeguros();
  const [form, setForm] = useState(FORM_INICIAL);
  const [editandoId, setEditandoId] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [ocupadoId, setOcupadoId] = useState(null);
  const [mensaje, setMensaje] = useState(null);
  const [ubicando, setUbicando] = useState(false);
  const [mostrarMapa, setMostrarMapa] = useState(false);
  const [filtroCategoria, setFiltroCategoria] = useState('todos');
  const [pagina, setPagina] = useState(1);

  const esTemporalForm = esPuntoTemporal(form.tipo);

  const puntosFiltrados = useMemo(() => {
    if (filtroCategoria === 'fijos') return puntos.filter((p) => !esPuntoTemporal(p.tipo));
    if (filtroCategoria === 'temporales') return puntos.filter((p) => esPuntoTemporal(p.tipo));
    return puntos;
  }, [puntos, filtroCategoria]);

  const totalPaginas = Math.max(1, Math.ceil(puntosFiltrados.length / LIMITE_CONSULTA_BD));

  useEffect(() => {
    if (pagina > totalPaginas) setPagina(totalPaginas);
  }, [pagina, totalPaginas]);

  const puntosPaginados = useMemo(() => {
    const inicio = (pagina - 1) * LIMITE_CONSULTA_BD;
    return puntosFiltrados.slice(inicio, inicio + LIMITE_CONSULTA_BD);
  }, [puntosFiltrados, pagina]);

  const cambiar = (k, v) =>
    setForm((f) => {
      if (k === 'tipo') {
        const eraTemp = esPuntoTemporal(f.tipo);
        const esTemp = esPuntoTemporal(v);
        let horario = f.horario;
        if (esTemp && (!horario || horario === '24 horas')) horario = '';
        if (!esTemp && eraTemp && !horario) horario = '24 horas';
        return { ...f, tipo: v, horario };
      }
      return { ...f, [k]: v };
    });

  const cancelarEdicion = () => {
    setEditandoId(null);
    setForm(FORM_INICIAL);
  };

  const iniciarEdicion = (punto) => {
    setMensaje(null);
    setEditandoId(punto.id);
    setForm({
      nombre: punto.nombre || '',
      tipo: punto.tipo || 'albergue',
      canton: punto.canton || 'Guayaquil',
      sector: punto.sector || '',
      lat: punto.lat ?? '',
      lon: punto.lon ?? '',
      capacidad: punto.capacidad ?? '',
      organizacion: punto.organizacion || '',
      contacto: punto.contacto || '',
      horario: punto.horario || '',
    });
    if (Number.isFinite(Number(punto.lat)) && Number.isFinite(Number(punto.lon))) {
      setMostrarMapa(true);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const usarUbicacionActual = () => {
    if (!navigator.geolocation) {
      setMensaje({ tipo: 'error', texto: 'Tu navegador no soporta geolocalización.' });
      return;
    }
    setUbicando(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((f) => ({
          ...f,
          lat: pos.coords.latitude.toFixed(6),
          lon: pos.coords.longitude.toFixed(6),
        }));
        setUbicando(false);
      },
      () => {
        setMensaje({ tipo: 'error', texto: 'No se pudo obtener la ubicación GPS.' });
        setUbicando(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const elegirCoordenadaEnMapa = (coords) => {
    if (!Array.isArray(coords) || coords.length < 2) return;
    setForm((f) => ({
      ...f,
      lat: Number(coords[0]).toFixed(6),
      lon: Number(coords[1]).toFixed(6),
    }));
  };

  const enviar = async (e) => {
    e.preventDefault();
    setMensaje(null);
    setGuardando(true);
    try {
      if (editandoId) {
        const res = await actualizarPuntoSeguro(editandoId, form, usuario);
        cancelarEdicion();
        setMensaje({
          tipo: 'ok',
          texto: res.offline
            ? 'Punto actualizado en cola local.'
            : 'Punto actualizado correctamente.',
        });
      } else {
        const res = await crearPuntoSeguro(form, usuario);
        setForm(FORM_INICIAL);
        setPagina(1);
        setMensaje({
          tipo: 'ok',
          texto: res.offline
            ? 'Guardado en cola local. Se subirá automáticamente cuando vuelva la señal.'
            : 'Guardado en Supabase y visible en la página principal.',
        });
      }
    } catch (err) {
      setMensaje({ tipo: 'error', texto: err?.message || 'No se pudo guardar el registro.' });
    } finally {
      setGuardando(false);
    }
  };

  const darDeBaja = async (id) => {
    setMensaje(null);
    setOcupadoId(id);
    try {
      await desactivarPuntoSeguro(id);
      if (editandoId === id) cancelarEdicion();
      setMensaje({ tipo: 'ok', texto: 'Punto cerrado (desactivado).' });
    } catch (err) {
      setMensaje({ tipo: 'error', texto: err?.message || 'No tienes permiso para desactivar este punto.' });
    } finally {
      setOcupadoId(null);
    }
  };

  const borrarDefinitivo = async (punto) => {
    if (!window.confirm(`¿Eliminar definitivamente "${punto.nombre}"? Esta acción no se puede deshacer.`)) {
      return;
    }
    setMensaje(null);
    setOcupadoId(punto.id);
    try {
      await eliminarPuntoSeguro(punto.id);
      if (editandoId === punto.id) cancelarEdicion();
      setMensaje({ tipo: 'ok', texto: 'Registro eliminado definitivamente.' });
    } catch (err) {
      setMensaje({ tipo: 'error', texto: err?.message || 'No se pudo eliminar el registro.' });
    } finally {
      setOcupadoId(null);
    }
  };

  const latNum = Number(form.lat);
  const lonNum = Number(form.lon);
  const posActual =
    form.lat !== '' && form.lon !== '' && Number.isFinite(latNum) && Number.isFinite(lonNum)
      ? [latNum, lonNum]
      : null;

  return (
    <div className="min-h-dvh bg-humo text-pizarra">
      <header className="sticky top-0 z-20 bg-pizarra text-humo shadow">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <LogoPAS tamano={34} />
          <NombrePAS subtitulo={false} />
          <div className="ml-auto flex items-center gap-2">
            <Link to="/" className="rounded-xl bg-white/10 px-3 py-2 text-xs font-bold hover:bg-white/20 sm:text-sm">
              Página pública
            </Link>
            <Link to="/dashboard" className="rounded-xl bg-cian px-3 py-2 text-xs font-bold text-white sm:text-sm">
              ← Dashboard
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-5xl gap-6 p-4 lg:grid-cols-5">
        <section className="rounded-2xl bg-white p-5 shadow ring-1 ring-slate-200 lg:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-xl font-black">
              {editandoId ? 'Editar registro' : 'Registrar punto o jornada'}
            </h1>
            {editandoId && (
              <button
                type="button"
                onClick={cancelarEdicion}
                className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600 hover:bg-slate-200"
              >
                Cancelar
              </button>
            )}
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Lugares fijos (albergue, acopio) aparecen en el mapa y buscador. Brigadas y entregas aparecen en tarjetas temporales.
          </p>

          <form onSubmit={enviar} className="mt-4 space-y-3">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-600">Nombre del lugar o jornada *</label>
              <input
                required
                value={form.nombre}
                onChange={(e) => cambiar('nombre', e.target.value)}
                placeholder={esTemporalForm ? 'Ej. Brigada médica comunitaria' : 'Ej. Coliseo Abel Jiménez Parra'}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600">Tipo *</label>
                <select
                  value={form.tipo}
                  onChange={(e) => cambiar('tipo', e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                >
                  <optgroup label="Lugares fijos (mapa y buscador)">
                    <option value="albergue">Albergue temporal</option>
                    <option value="acopio">Centro de acopio</option>
                    <option value="ambos">Albergue y acopio</option>
                  </optgroup>
                  <optgroup label="Atención temporal (tarjetas)">
                    <option value="brigada_medica">Brigada médica</option>
                    <option value="entrega_insumos">Entrega de alimentos y medicinas</option>
                  </optgroup>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600">Cantón *</label>
                <select
                  value={form.canton}
                  onChange={(e) => cambiar('canton', e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                >
                  {CANTONES_LISTA.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-600">Sector / Dirección *</label>
              <input
                required
                value={form.sector}
                onChange={(e) => cambiar('sector', e.target.value)}
                placeholder="Ej. Samanes, junto al parque"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold uppercase text-slate-600">Coordenadas *</label>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={usarUbicacionActual}
                    disabled={ubicando}
                    className="text-xs font-bold text-cian hover:underline"
                  >
                    {ubicando ? 'Obteniendo GPS…' : '📍 Usar mi ubicación'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMostrarMapa((v) => !v)}
                    className="text-xs font-bold text-slate-700 hover:underline"
                  >
                    {mostrarMapa ? 'Ocultar mapa' : '🗺 Elegir en mapa'}
                  </button>
                </div>
              </div>
              <div className="mt-1 grid grid-cols-2 gap-2">
                <input
                  required
                  type="number"
                  step="any"
                  value={form.lat}
                  onChange={(e) => cambiar('lat', e.target.value)}
                  placeholder="Latitud (-2.18...)"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  required
                  type="number"
                  step="any"
                  value={form.lon}
                  onChange={(e) => cambiar('lon', e.target.value)}
                  placeholder="Longitud (-79.88...)"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              {mostrarMapa && (
                <div className="mt-2">
                  <MiniMapa
                    posicion={posActual}
                    onElegir={elegirCoordenadaEnMapa}
                    titulo="Ubicación"
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600">Capacidad (personas)</label>
                <input
                  type="number"
                  min="0"
                  max="50000"
                  value={form.capacidad}
                  onChange={(e) => cambiar('capacidad', e.target.value)}
                  placeholder="Ej. 200"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600">
                  {esTemporalForm ? 'Días y horario' : 'Horario'}
                </label>
                <input
                  value={form.horario}
                  onChange={(e) => cambiar('horario', e.target.value)}
                  placeholder={esTemporalForm ? 'Ej. Sáb 12 y Dom 13 · 08:00–13:00' : 'Ej. 24 horas o 08:00–18:00'}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-600">Fundación / Entidad responsable</label>
              <input
                value={form.organizacion}
                onChange={(e) => cambiar('organizacion', e.target.value)}
                placeholder="Ej. Cruz Roja / Fundación local"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-600">Teléfono o canal de coordinación</label>
              <input
                value={form.contacto}
                onChange={(e) => cambiar('contacto', e.target.value)}
                placeholder="Ej. 099-000-0000"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            {mensaje && (
              <div
                className={`rounded-xl p-3 text-xs font-bold ${
                  mensaje.tipo === 'ok' ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'
                }`}
              >
                {mensaje.texto}
              </div>
            )}

            <button type="submit" disabled={guardando} className="btn-primario w-full !min-h-[44px] !text-sm">
              {guardando
                ? 'Guardando…'
                : editandoId
                  ? 'Guardar cambios'
                  : esTemporalForm
                    ? 'Guardar jornada temporal'
                    : 'Guardar punto seguro'}
            </button>
          </form>
        </section>

        <section className="space-y-3 lg:col-span-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-black">Activos ({puntosFiltrados.length})</h2>
            <div className="flex gap-1 rounded-xl bg-white p-1 shadow-sm ring-1 ring-slate-200">
              {[
                ['todos', 'Todos'],
                ['fijos', 'Fijos'],
                ['temporales', 'Temporales'],
              ].map(([k, t]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setFiltroCategoria(k);
                    setPagina(1);
                  }}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                    filtroCategoria === k ? 'bg-cian text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {puntosPaginados.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
              No hay registros activos en esta categoría.
            </div>
          ) : (
            <div className="space-y-2.5">
              {puntosPaginados.map((p) => {
                const esGestionable = usuario?.rol === 'admin' || p.creado_por === usuario?.id;
                const ocupado = ocupadoId === p.id;
                const temporal = esPuntoTemporal(p.tipo);
                return (
                  <article key={p.id} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
                              temporal ? 'bg-emerald-100 text-emerald-800' : 'bg-cian/15 text-cian'
                            }`}
                          >
                            {ETIQUETA_TIPO_PUNTO[p.tipo] || 'Punto seguro'}
                          </span>
                          {p.pendienteSync && (
                            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                              Pendiente de sincronizar
                            </span>
                          )}
                        </div>
                        <h3 className="mt-1 text-base font-black">{p.nombre}</h3>
                        <p className="text-xs text-slate-600">
                          <b>{p.canton}</b> · {p.sector} ({Number(p.lat).toFixed(4)}, {Number(p.lon).toFixed(4)})
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700">
                          {p.organizacion && <span>Entidad: <b>{p.organizacion}</b></span>}
                          {p.capacidad != null && <span>Capacidad: <b>{p.capacidad}</b> pers.</span>}
                          {p.horario && <span>{temporal ? 'Días y horario' : 'Horario'}: <b>{p.horario}</b></span>}
                          {p.contacto && <span>Contacto: <b>{p.contacto}</b></span>}
                        </div>
                      </div>

                      {esGestionable && (
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            disabled={ocupado}
                            onClick={() => iniciarEdicion(p)}
                            className="rounded-xl bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-700 hover:bg-sky-100 disabled:opacity-50"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            disabled={ocupado}
                            onClick={() => darDeBaja(p.id)}
                            className="rounded-xl bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                          >
                            Cerrar
                          </button>
                          <button
                            type="button"
                            disabled={ocupado}
                            onClick={() => borrarDefinitivo(p)}
                            className="rounded-xl bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
                          >
                            Eliminar
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {totalPaginas > 1 && (
            <div className="flex items-center justify-between pt-1 text-xs text-slate-600">
              <span>
                Página <b>{pagina}</b> de <b>{totalPaginas}</b> (máx. {LIMITE_CONSULTA_BD} por página)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={pagina <= 1}
                  onClick={() => setPagina((p) => Math.max(1, p - 1))}
                  className="rounded-xl bg-white px-3 py-1.5 font-bold ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-40"
                >
                  ← Anterior
                </button>
                <button
                  type="button"
                  disabled={pagina >= totalPaginas}
                  onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))}
                  className="rounded-xl bg-white px-3 py-1.5 font-bold ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-40"
                >
                  Siguiente →
                </button>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}