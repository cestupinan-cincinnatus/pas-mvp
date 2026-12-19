import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase.js';
import { useAuth, ETIQUETA_ROL } from '../lib/auth.js';
import {
  confirmarPreAlertaComoReporte,
  ETIQUETA_ESTADO_PRE_ALERTA,
  usePreAlertas,
} from '../lib/preAlertas.js';
import {
  ETIQUETA_AGUA,
  ETIQUETA_VIVIENDA,
  ETIQUETA_VULNERABLE,
  recargar,
} from '../lib/reportes.js';
import { META_PRIORIDAD } from '../lib/prioridad.js';
import { CANTONES_LISTA } from '../lib/cantones.js';
import { obtenerParroquiasCanton } from '../lib/parroquiasGuayaquil.js';
import { LogoPAS, NombrePAS } from '../components/Marca.jsx';

const TIPO_INMUEBLE = {
  inm_casa: 'Casa',
  inm_departamento: 'Departamento',
  inm_edificio: 'Edificio',
  inm_otro: 'Otro / vía pública',
};

const VULNERABLES_OPCIONES = ['mayores', 'ninos', 'discapacidad', 'embarazadas'];

function construirFormulario(pa) {
  return {
    canton: pa.canton || 'Guayaquil',
    parroquia: pa.parroquia || '',
    sector: pa.sector || '',
    lat: pa.lat ?? '',
    lon: pa.lon ?? '',
    contacto: pa.contacto || pa.nombres || pa.telegram_usuario || 'Vecino Telegram',
    telefono: pa.telefono || 'Sin teléfono',
    personas: pa.personas_estimadas && Number(pa.personas_estimadas) >= 1 ? Number(pa.personas_estimadas) : 1,
    nivel_agua: pa.nivel_agua_estimado || 'patio_calle',
    estado_vivienda: pa.estado_vivienda_estimado || 'sin_dano',
    personas_atrapadas: Boolean(pa.personas_atrapadas),
    vulnerables: Array.isArray(pa.vulnerables_estimados) ? pa.vulnerables_estimados : [],
    prioridad: pa.prioridad_sugerida || 'amarillo',
    observaciones: '',
  };
}

function ModalEvidencia({ pa, onCerrar }) {
  const [estado, setEstado] = useState({ cargando: true, url: null, tipo: null, error: null });

  useEffect(() => {
    let url = null;
    let cancelado = false;
    (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const token = data?.session?.access_token;
        if (!token) throw new Error('Sin sesión activa.');
        const res = await fetch(`/api/telegram/evidencia?id=${encodeURIComponent(pa.id)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
          const j = await res.json().catch(() => null);
          throw new Error(j?.error || `Error ${res.status}`);
        }
        const blob = await res.blob();
        url = URL.createObjectURL(blob);
        if (!cancelado) {
          setEstado({
            cargando: false,
            url,
            tipo: blob.type.startsWith('video/') ? 'video' : 'foto',
            error: null,
          });
        }
      } catch (err) {
        if (!cancelado) {
          setEstado({
            cargando: false,
            url: null,
            tipo: null,
            error: err?.message || 'No se pudo cargar la evidencia.',
          });
        }
      }
    })();
    return () => {
      cancelado = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [pa.id]);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onCerrar();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCerrar]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onClick={onCerrar}
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-3xl rounded-2xl bg-white p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="text-sm font-black text-pizarra">Evidencia · {pa.codigo || `PRE-${pa.id}`}</h3>
          <button
            type="button"
            onClick={onCerrar}
            className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-extrabold text-slate-700 hover:bg-slate-200"
          >
            Cerrar ✕
          </button>
        </div>
        <div className="flex min-h-[200px] items-center justify-center rounded-xl bg-slate-100">
          {estado.cargando && <p className="text-sm font-bold text-slate-600">Cargando evidencia…</p>}
          {estado.error && <p className="p-4 text-sm font-bold text-red-700">{estado.error}</p>}
          {estado.url && estado.tipo === 'foto' && (
            <img src={estado.url} alt="Evidencia" className="max-h-[70vh] w-full rounded-xl object-contain" />
          )}
          {estado.url && estado.tipo === 'video' && (
            <video src={estado.url} controls playsInline className="max-h-[70vh] w-full rounded-xl bg-black" />
          )}
        </div>
      </div>
    </div>
  );
}

export default function EmitirReportePreAlerta() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const preAlertas = usePreAlertas();

  const preAlerta = useMemo(
    () => preAlertas.find((item) => String(item.id) === String(id)) || null,
    [preAlertas, id]
  );

  const [form, setForm] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [verEvidencia, setVerEvidencia] = useState(false);

  useEffect(() => {
    if (preAlerta && !form) {
      setForm(construirFormulario(preAlerta));
    }
  }, [preAlerta, form]);

  const parroquiasCanton = useMemo(
    () => obtenerParroquiasCanton(form?.canton || ''),
    [form?.canton]
  );
  const tieneCatalogoParroquias =
    parroquiasCanton.urbanas.length > 0 || parroquiasCanton.rurales.length > 0;

  const alternarVulnerable = (clave) => {
    setForm((prev) => {
      if (!prev) return prev;
      const existe = prev.vulnerables.includes(clave);
      return {
        ...prev,
        vulnerables: existe ? prev.vulnerables.filter((v) => v !== clave) : [...prev.vulnerables, clave],
      };
    });
  };

  const manejarEmitir = async (e) => {
    e.preventDefault();
    if (!preAlerta || !form) return;
    setErrorMsg(null);
    setOcupado(true);
    try {
      const { reporte } = await confirmarPreAlertaComoReporte(preAlerta, form, usuario);
      await recargar();
      navigate('/pre-alertas', {
        replace: true,
        state: {
          avisoConfirmacion: `Pre-alerta ${preAlerta.codigo || `PRE-${preAlerta.id}`} confirmada como reporte oficial${
            reporte?.codigo ? ` (${reporte.codigo})` : ''
          }.`,
        },
      });
    } catch (err) {
      setErrorMsg(err?.message || 'No se pudo emitir el reporte oficial.');
      setOcupado(false);
    }
  };

  return (
    <div className="min-h-dvh bg-humo text-pizarra">
      <header className="sticky top-0 z-20 bg-pizarra text-humo shadow">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-3 px-4 py-3">
          <LogoPAS tamano={34} />
          <NombrePAS subtitulo={false} />
          <span className="rounded-lg bg-emerald-900/80 px-2.5 py-1 text-xs font-extrabold uppercase tracking-wider text-emerald-200">
            Emisión de Reporte Oficial
          </span>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden text-xs text-slate-300 sm:inline">
              <b>{usuario?.nombre}</b> · {ETIQUETA_ROL[usuario?.rol]}
            </span>
            <Link
              to="/pre-alertas"
              className="rounded-xl bg-white/10 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-white/20 sm:text-sm"
            >
              ← Volver a pre-alertas
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-4 p-4">
        {!preAlerta ? (
          <div className="space-y-3 rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-slate-200">
            <p className="text-sm font-bold text-slate-700">
              No se encontró la pre-alerta solicitada o ya fue procesada.
            </p>
            <Link
              to="/pre-alertas"
              className="inline-flex min-h-[38px] items-center rounded-xl bg-purple-700 px-4 text-xs font-extrabold text-white hover:bg-purple-800"
            >
              Volver a la bandeja de pre-alertas
            </Link>
          </div>
        ) : (
          <>
            <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-purple-700 px-3 py-1 text-xs font-extrabold text-white">
                    {ETIQUETA_ESTADO_PRE_ALERTA[preAlerta.estado] || preAlerta.estado}
                  </span>
                  <span className="text-sm font-black text-slate-800">
                    {preAlerta.codigo || `PRE-${preAlerta.id}`}
                  </span>
                </div>
                <span className="text-xs font-semibold text-slate-500">
                  GPS: {Number(preAlerta.lat).toFixed(5)}, {Number(preAlerta.lon).toFixed(5)}
                </span>
              </div>

              <div>
                <h1 className="text-lg font-black text-pizarra sm:text-xl">
                  {preAlerta.canton}
                  {preAlerta.parroquia ? ` · ${preAlerta.parroquia}` : ''} — {preAlerta.sector}
                </h1>
                {preAlerta.referencia && (
                  <p className="text-xs text-slate-600 sm:text-sm">Referencia: {preAlerta.referencia}</p>
                )}
              </div>

              <div className="grid gap-2.5 rounded-xl bg-slate-50 p-3.5 text-xs sm:grid-cols-3 sm:text-sm">
                <div>
                  <span className="block text-[11px] font-bold uppercase text-slate-500">Ciudadano / Cédula</span>
                  <span className="font-semibold text-slate-800">
                    {preAlerta.nombres || preAlerta.contacto || 'No indicado'}
                    {preAlerta.cedula ? ` · ${preAlerta.cedula}` : ''}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] font-bold uppercase text-slate-500">Lugar / Mascotas</span>
                  <span className="font-semibold text-slate-800">
                    {TIPO_INMUEBLE[preAlerta.tipo_inmueble] || preAlerta.tipo_inmueble || 'No indicado'} ·{' '}
                    {preAlerta.tiene_mascotas ? 'Con mascotas' : 'Sin mascotas'}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] font-bold uppercase text-slate-500">Prioridad sugerida</span>
                  <span className="font-semibold text-slate-800">
                    {preAlerta.prioridad_sugerida
                      ? META_PRIORIDAD[preAlerta.prioridad_sugerida]?.etiqueta || preAlerta.prioridad_sugerida
                      : 'No indicada'}
                  </span>
                </div>
              </div>

              {preAlerta.relato && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <span className="block text-[11px] font-bold uppercase text-slate-500">
                    Relato del ciudadano (pre-alerta)
                  </span>
                  <p className="mt-1 text-xs italic text-slate-800 sm:text-sm">“{preAlerta.relato}”</p>
                </div>
              )}

              {(preAlerta.photo_file_id || preAlerta.video_file_id || !('photo_file_id' in preAlerta)) && (
                <div>
                  <button
                    type="button"
                    onClick={() => setVerEvidencia(true)}
                    className="inline-flex min-h-[36px] items-center gap-2 rounded-xl bg-purple-50 px-3.5 text-xs font-extrabold text-purple-800 ring-1 ring-purple-200 hover:bg-purple-100"
                  >
                    {preAlerta.video_file_id ? '🎥 Ver video de evidencia' : '📷 Ver evidencia'}
                  </button>
                </div>
              )}
            </section>

            {errorMsg && (
              <div className="rounded-2xl bg-red-50 p-3.5 text-sm font-bold text-red-900 ring-1 ring-red-200">
                {errorMsg}
              </div>
            )}

            {form && (
              <form
                onSubmit={manejarEmitir}
                className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-emerald-200 sm:p-5"
              >
                <div className="border-b border-slate-100 pb-3">
                  <h2 className="text-base font-black text-emerald-950 sm:text-lg">
                    Validar y emitir reporte oficial en PAS
                  </h2>
                  <p className="text-xs text-slate-600">
                    Confirma los datos operativos verificados y registra las observaciones del operador para el reporte oficial.
                  </p>
                </div>

                <div className="grid gap-3.5 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-bold text-slate-700">Cantón *</label>
                    <select
                      value={form.canton}
                      onChange={(e) => setForm((f) => ({ ...f, canton: e.target.value, parroquia: '' }))}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      {CANTONES_LISTA.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  {tieneCatalogoParroquias ? (
                    <div>
                      <label className="block text-xs font-bold text-slate-700">Parroquia (opcional)</label>
                      <select
                        value={form.parroquia}
                        onChange={(e) => setForm((f) => ({ ...f, parroquia: e.target.value }))}
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        <option value="">Sin especificar / por revisar</option>
                        {parroquiasCanton.urbanas.length > 0 && (
                          <optgroup label="Parroquias Urbanas (16)">
                            {parroquiasCanton.urbanas.map((p) => (
                              <option key={p} value={p}>
                                {p}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {parroquiasCanton.rurales.length > 0 && (
                          <optgroup label="Parroquias Rurales (5)">
                            {parroquiasCanton.rurales.map((p) => (
                              <option key={p} value={p}>
                                {p}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                    </div>
                  ) : null}

                  <div className={tieneCatalogoParroquias ? 'sm:col-span-2' : ''}>
                    <label className="block text-xs font-bold text-slate-700">Sector *</label>
                    <input
                      required
                      value={form.sector}
                      onChange={(e) => setForm((f) => ({ ...f, sector: e.target.value }))}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700">Contacto *</label>
                    <input
                      required
                      value={form.contacto}
                      onChange={(e) => setForm((f) => ({ ...f, contacto: e.target.value }))}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700">Teléfono *</label>
                    <input
                      required
                      value={form.telefono}
                      onChange={(e) => setForm((f) => ({ ...f, telefono: e.target.value }))}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700">Personas afectadas *</label>
                    <input
                      required
                      type="number"
                      min="1"
                      value={form.personas}
                      onChange={(e) => setForm((f) => ({ ...f, personas: e.target.value }))}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700">Prioridad *</label>
                    <select
                      value={form.prioridad}
                      onChange={(e) => setForm((f) => ({ ...f, prioridad: e.target.value }))}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="rojo">Crítico (Rojo)</option>
                      <option value="amarillo">Urgente (Amarillo)</option>
                      <option value="verde">Preventivo (Verde)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700">Nivel de agua *</label>
                    <select
                      value={form.nivel_agua}
                      onChange={(e) => setForm((f) => ({ ...f, nivel_agua: e.target.value }))}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      {Object.entries(ETIQUETA_AGUA).map(([k, lbl]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700">Estado de vivienda *</label>
                    <select
                      value={form.estado_vivienda}
                      onChange={(e) => setForm((f) => ({ ...f, estado_vivienda: e.target.value }))}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      {Object.entries(ETIQUETA_VIVIENDA).map(([k, lbl]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-xs font-extrabold text-red-700 sm:text-sm">
                  <input
                    type="checkbox"
                    checked={form.personas_atrapadas}
                    onChange={(e) => setForm((f) => ({ ...f, personas_atrapadas: e.target.checked }))}
                    className="h-4 w-4 accent-red-600"
                  />
                  Personas atrapadas confirmadas
                </label>

                <div>
                  <span className="block text-xs font-bold text-slate-700">Grupos vulnerables</span>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {VULNERABLES_OPCIONES.map((v) => {
                      const activo = form.vulnerables.includes(v);
                      return (
                        <button
                          key={v}
                          type="button"
                          onClick={() => alternarVulnerable(v)}
                          className={`min-h-[36px] rounded-xl px-3 py-1.5 text-xs font-bold ${
                            activo ? 'bg-cian text-white' : 'bg-slate-100 text-slate-700 ring-1 ring-slate-300'
                          }`}
                        >
                          {ETIQUETA_VULNERABLE[v]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Observaciones del operador (opcional, máx. 500 caracteres)
                  </label>
                  <textarea
                    rows={3}
                    maxLength={500}
                    value={form.observaciones}
                    onChange={(e) => setForm((f) => ({ ...f, observaciones: e.target.value }))}
                    placeholder="Registra la verificación realizada, afectaciones constatadas o indicaciones para atención..."
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </div>

                <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:justify-end">
                  <Link
                    to="/pre-alertas"
                    className="inline-flex min-h-[42px] items-center justify-center rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-200 sm:text-sm"
                  >
                    Cancelar
                  </Link>
                  <button
                    type="submit"
                    disabled={ocupado}
                    className="inline-flex min-h-[42px] items-center justify-center rounded-xl bg-emerald-600 px-5 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50 sm:text-sm"
                  >
                    {ocupado ? 'Emitiendo…' : 'Emitir reporte oficial'}
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </main>

      {verEvidencia && preAlerta && (
        <ModalEvidencia pa={preAlerta} onCerrar={() => setVerEvidencia(false)} />
      )}
    </div>
  );
}
