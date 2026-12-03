import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth.js';
import { CANTONES_LISTA } from '../lib/cantones.js';
import {
  crearPuntoSeguro,
  desactivarPuntoSeguro,
  ETIQUETA_TIPO_PUNTO,
  usePuntosSeguros,
} from '../lib/puntosSeguros.js';
import { LogoPAS, NombrePAS } from '../components/Marca.jsx';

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
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState(null);
  const [ubicando, setUbicando] = useState(false);

  const cambiar = (k, v) => setForm((f) => ({ ...f, [k]: v }));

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

  const enviar = async (e) => {
    e.preventDefault();
    setMensaje(null);
    setGuardando(true);
    try {
      const res = await crearPuntoSeguro(form, usuario);
      setForm(FORM_INICIAL);
      setMensaje({
        tipo: 'ok',
        texto: res.offline
          ? 'Punto seguro guardado en cola local. Se subirá automáticamente cuando vuelva la señal.'
          : 'Punto seguro publicado en el mapa del Dashboard y Hub Ciudadano.',
      });
    } catch (err) {
      setMensaje({ tipo: 'error', texto: err?.message || 'No se pudo registrar el punto seguro.' });
    } finally {
      setGuardando(false);
    }
  };

  const darDeBaja = async (id) => {
    try {
      await desactivarPuntoSeguro(id);
    } catch (err) {
      setMensaje({ tipo: 'error', texto: err?.message || 'No tienes permiso para desactivar este punto.' });
    }
  };

  return (
    <div className="min-h-dvh bg-humo text-pizarra">
      <header className="sticky top-0 z-20 bg-pizarra text-humo shadow">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <LogoPAS tamano={34} />
          <NombrePAS subtitulo={false} />
          <div className="ml-auto flex items-center gap-2">
            <Link to="/comunidad" className="rounded-xl bg-white/10 px-3 py-2 text-xs font-bold hover:bg-white/20 sm:text-sm">
              Hub Ciudadano
            </Link>
            <Link to="/dashboard" className="rounded-xl bg-cian px-3 py-2 text-xs font-bold text-white sm:text-sm">
              ← Dashboard
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-5xl gap-6 p-4 lg:grid-cols-5">
        <section className="rounded-2xl bg-white p-5 shadow ring-1 ring-slate-200 lg:col-span-2">
          <h1 className="text-xl font-black">Registrar punto seguro</h1>
          <p className="mt-1 text-sm text-slate-600">
            Habilita albergues o centros de acopio coordinados con fundaciones y autoridades.
          </p>

          <form onSubmit={enviar} className="mt-4 space-y-3">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-600">Nombre del lugar *</label>
              <input
                required
                value={form.nombre}
                onChange={(e) => cambiar('nombre', e.target.value)}
                placeholder="Ej. Coliseo Abel Jiménez Parra"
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
                  <option value="albergue">Albergue</option>
                  <option value="acopio">Centro de acopio</option>
                  <option value="ambos">Albergue y acopio</option>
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
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase text-slate-600">Coordenadas *</label>
                <button
                  type="button"
                  onClick={usarUbicacionActual}
                  disabled={ubicando}
                  className="text-xs font-bold text-cian hover:underline"
                >
                  {ubicando ? 'Obteniendo GPS…' : '📍 Usar mi ubicación'}
                </button>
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
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600">Capacidad (personas)</label>
                <input
                  type="number"
                  min="0"
                  value={form.capacidad}
                  onChange={(e) => cambiar('capacidad', e.target.value)}
                  placeholder="Ej. 200"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600">Horario</label>
                <input
                  value={form.horario}
                  onChange={(e) => cambiar('horario', e.target.value)}
                  placeholder="Ej. 08:00 a 18:00"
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
              {guardando ? 'Guardando…' : 'Guardar punto seguro'}
            </button>
          </form>
        </section>

        <section className="space-y-3 lg:col-span-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-black">Puntos activos ({puntos.length})</h2>
            <span className="text-xs text-slate-500">Visibles en Dashboard y Hub Ciudadano</span>
          </div>

          <div className="space-y-2.5">
            {puntos.map((p) => {
              const puedeCerrar = !p.esDemo && (usuario?.rol === 'admin' || p.creado_por === usuario?.id);
              return (
                <article key={p.id} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-cian/15 px-2.5 py-0.5 text-xs font-extrabold text-cian">
                          {ETIQUETA_TIPO_PUNTO[p.tipo] || 'Punto seguro'}
                        </span>
                        {p.pendienteSync && (
                          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                            Pendiente de sincronizar
                          </span>
                        )}
                        {p.esDemo && (
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                            Referencia base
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
                        {p.horario && <span>Horario: <b>{p.horario}</b></span>}
                        {p.contacto && <span>Contacto: <b>{p.contacto}</b></span>}
                      </div>
                    </div>

                    {puedeCerrar && (
                      <button
                        type="button"
                        onClick={() => darDeBaja(p.id)}
                        className="rounded-xl bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100"
                      >
                        Cerrar punto
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}