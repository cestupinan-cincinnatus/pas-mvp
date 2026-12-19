import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth, ETIQUETA_ROL } from '../lib/auth.js';
import { CANTONES_LISTA } from '../lib/cantones.js';
import { obtenerParroquiasCanton } from '../lib/parroquiasGuayaquil.js';
import {
  codigoPreAmenaza,
  confirmarPreAmenaza,
  crearPreAmenazaOperador,
  descartarPreAmenaza,
  EJEMPLOS_AFECTACION_AMENAZA,
  eliminarPreAmenaza,
  ETIQUETA_ESTADO_PRE_AMENAZA,
  ETIQUETA_NIVEL_RIESGO,
  MOTIVOS_RESOLUCION_AMENAZA,
  pasarPreAmenazaATriaje,
  puedeRevertirPreAmenaza,
  resolverPreAmenaza,
  revertirPreAmenazaAPendiente,
  usePreAmenazas,
} from '../lib/preAmenazas.js';
import { META_PRIORIDAD } from '../lib/prioridad.js';
import { LogoPAS, NombrePAS } from '../components/Marca.jsx';
import MiniMapa from '../components/MiniMapa.jsx';
import ModalEvidencia from '../components/ModalEvidencia.jsx';
import { supabase } from '../lib/supabase.js';

const TAMANO_PAGINA = 10;
const MAX_EVIDENCIA_BYTES = 20 * 1024 * 1024;

const FORM_INICIAL = {
  afectacion: '',
  canton: 'Guayaquil',
  parroquia: '',
  sector: '',
  referencia: '',
  lat: '',
  lon: '',
  nivel_riesgo: 'alto',
  riesgo_brigadas: true,
  contacto: '',
  telefono: '',
  relato: '',
  publicarCanal: true,
};

const formatoHora = (iso) =>
  iso ? new Date(iso).toLocaleString('es-EC', { dateStyle: 'short', timeStyle: 'short' }) : '';

export default function PreAmenazas() {
  const { usuario } = useAuth();
  const amenazas = usePreAmenazas();
  const detalleRef = useRef(null);
  const archivoInputRef = useRef(null);

  const [form, setForm] = useState(FORM_INICIAL);
  const [archivo, setArchivo] = useState(null);
  const [guardandoForm, setGuardandoForm] = useState(false);
  const [ubicando, setUbicando] = useState(false);
  const [mostrarMapa, setMostrarMapa] = useState(false);

  const [filtroEstado, setFiltroEstado] = useState('todas');
  const [paginaActual, setPaginaActual] = useState(1);
  const [seleccionadaId, setSeleccionadaId] = useState(null);
  const [evidenciaAbierta, setEvidenciaAbierta] = useState(null);
  const [casoADescartar, setCasoADescartar] = useState(null);
  const [motivoDescarte, setMotivoDescarte] = useState('');
  const [casoAResolver, setCasoAResolver] = useState(null);
  const [motivoResolucion, setMotivoResolucion] = useState('');
  const [avisarCanalResolucion, setAvisarCanalResolucion] = useState(true);
  const [ocupadoId, setOcupadoId] = useState(null);
  const [mensaje, setMensaje] = useState(null);

  const cambiar = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const parroquiasCanton = useMemo(() => obtenerParroquiasCanton(form.canton), [form.canton]);
  const tieneCatalogoParroquias =
    parroquiasCanton.urbanas.length > 0 || parroquiasCanton.rurales.length > 0;

  const limpiarArchivo = () => {
    setArchivo(null);
    if (archivoInputRef.current) {
      archivoInputRef.current.value = '';
    }
  };

  const manejarCambioArchivo = (e) => {
    const f = e.target.files?.[0] || null;
    if (!f) {
      setArchivo(null);
      return;
    }
    if (f.size > MAX_EVIDENCIA_BYTES) {
      setMensaje({ tipo: 'error', texto: 'La foto o video no debe superar los 20 MB.' });
      e.target.value = '';
      setArchivo(null);
      return;
    }
    setMensaje(null);
    setArchivo(f);
  };

  const listaFiltrada = useMemo(
    () =>
      filtroEstado === 'todas' ? amenazas : amenazas.filter((a) => a.estado === filtroEstado),
    [amenazas, filtroEstado]
  );

  const totalPaginas = Math.max(1, Math.ceil(listaFiltrada.length / TAMANO_PAGINA));

  useEffect(() => {
    setPaginaActual(1);
  }, [filtroEstado]);

  useEffect(() => {
    if (paginaActual > totalPaginas) {
      setPaginaActual(totalPaginas);
    }
  }, [paginaActual, totalPaginas]);

  const inicioIdx = (paginaActual - 1) * TAMANO_PAGINA;
  const tarjetasPagina = listaFiltrada.slice(inicioIdx, inicioIdx + TAMANO_PAGINA);

  const seleccionada =
    tarjetasPagina.find((a) => a.id === seleccionadaId) ||
    listaFiltrada.find((a) => a.id === seleccionadaId) ||
    tarjetasPagina[0] ||
    null;

  const seleccionarCaso = (item) => {
    setSeleccionadaId(item.id);
    setMensaje(null);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      requestAnimationFrame(() => {
        detalleRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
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

  const manejarCrearOperador = async (e) => {
    e.preventDefault();
    setMensaje(null);
    setGuardandoForm(true);
    try {
      const { amenaza, evidenciaRespaldada, publicadoCanal } = await crearPreAmenazaOperador(
        form,
        usuario,
        archivo
      );
      setForm(FORM_INICIAL);
      limpiarArchivo();
      setSeleccionadaId(amenaza.id);
      setPaginaActual(1);

      const extras = [];
      if (archivo) {
        extras.push(
          evidenciaRespaldada
            ? 'evidencia guardada en Sala de Evidencias'
            : 'no se pudo respaldar evidencia en Telegram'
        );
      }
      if (publicadoCanal) {
        extras.push('publicada en @PAS_informativo');
      }

      setMensaje({
        tipo: 'ok',
        texto: `Amenaza confirmada ${codigoPreAmenaza(amenaza)} registrada${
          extras.length ? ` (${extras.join(' · ')})` : '.'
        }`,
      });
    } catch (err) {
      setMensaje({
        tipo: 'error',
        texto: err?.message || 'No se pudo registrar la amenaza.',
      });
    } finally {
      setGuardandoForm(false);
    }
  };

  const manejarIniciarVerificacion = async (item) => {
    setMensaje(null);
    setOcupadoId(item.id);
    try {
      await pasarPreAmenazaATriaje(item.id, usuario);
      setMensaje({
        tipo: 'ok',
        texto: `${codigoPreAmenaza(item)} asignada a ${usuario?.nombre || 'ti'} para verificación.`,
      });
    } catch (err) {
      setMensaje({ tipo: 'error', texto: err?.message || 'No se pudo iniciar la verificación.' });
    } finally {
      setOcupadoId(null);
    }
  };

  const manejarConfirmar = async (item) => {
    setMensaje(null);
    setOcupadoId(item.id);
    try {
      await confirmarPreAmenaza(item.id, usuario);
      let avisoCanal = '';
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const token = sessionData?.session?.access_token;
        if (token) {
          const res = await fetch('/api/telegram/publicar-amenaza', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ id: item.id }),
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok) {
            avisoCanal = data?.yaPublicada
              ? ' (ya estaba publicada en @PAS_informativo)'
              : ' y publicada en @PAS_informativo';
          } else {
            avisoCanal = ` (confirmada, pero no se publicó en Telegram: ${data?.error || 'error de API'})`;
          }
        }
      } catch {
        avisoCanal = ' (confirmada, pero falló la conexión con el canal de Telegram)';
      }
      setMensaje({
        tipo: 'ok',
        texto: `${codigoPreAmenaza(item)} marcada como confirmada${avisoCanal}.`,
      });
    } catch (err) {
      setMensaje({ tipo: 'error', texto: err?.message || 'No se pudo confirmar la pre-amenaza.' });
    } finally {
      setOcupadoId(null);
    }
  };

  const abrirModalResolucion = (item) => {
    setSeleccionadaId(item.id);
    setCasoAResolver(item);
    setMotivoResolucion('');
    setAvisarCanalResolucion(true);
    setMensaje(null);
  };

  const manejarConfirmarResolucion = async (e) => {
    e.preventDefault();
    if (!casoAResolver) return;
    setMensaje(null);
    setOcupadoId(casoAResolver.id);
    try {
      const { canalActualizado, canalError } = await resolverPreAmenaza(
        casoAResolver.id,
        motivoResolucion,
        usuario,
        { avisarCanal: avisarCanalResolucion }
      );
      const cod = codigoPreAmenaza(casoAResolver);
      setCasoAResolver(null);
      setMotivoResolucion('');
      const notaCanal = canalActualizado
        ? ' y aviso actualizado en @PAS_informativo'
        : canalError
          ? ` (resuelta, pero falló Telegram: ${canalError})`
          : '';
      setMensaje({
        tipo: canalError ? 'error' : 'ok',
        texto: `${cod} marcada como resuelta${notaCanal}.`,
      });
    } catch (err) {
      setMensaje({
        tipo: 'error',
        texto: err?.message || 'No se pudo marcar como resuelta.',
      });
    } finally {
      setOcupadoId(null);
    }
  };

  const abrirModalDescarte = (item) => {
    setSeleccionadaId(item.id);
    setCasoADescartar(item);
    setMotivoDescarte('');
    setMensaje(null);
  };

  const manejarConfirmarDescarte = async (e) => {
    e.preventDefault();
    if (!casoADescartar) return;
    setMensaje(null);
    setOcupadoId(casoADescartar.id);
    try {
      await descartarPreAmenaza(casoADescartar.id, motivoDescarte, usuario);
      const cod = codigoPreAmenaza(casoADescartar);
      setCasoADescartar(null);
      setMotivoDescarte('');
      setMensaje({ tipo: 'ok', texto: `${cod} marcada como descartada.` });
    } catch (err) {
      setMensaje({ tipo: 'error', texto: err?.message || 'No se pudo descartar la pre-amenaza.' });
    } finally {
      setOcupadoId(null);
    }
  };

  const manejarRevertir = async (item) => {
    if (!puedeRevertirPreAmenaza(item, usuario)) {
      setMensaje({
        tipo: 'error',
        texto: 'Solo el administrador o quien descartó esta pre-amenaza puede restablecerla.',
      });
      return;
    }
    setMensaje(null);
    setOcupadoId(item.id);
    try {
      await revertirPreAmenazaAPendiente(item.id, usuario, item);
      setMensaje({
        tipo: 'ok',
        texto: `${codigoPreAmenaza(item)} revertida a pendientes de revisión.`,
      });
    } catch (err) {
      setMensaje({ tipo: 'error', texto: err?.message || 'No se pudo revertir la pre-amenaza.' });
    } finally {
      setOcupadoId(null);
    }
  };

  const manejarEliminar = async (item) => {
    if (item.estado !== 'descartada') {
      setMensaje({
        tipo: 'error',
        texto: 'Solo puedes eliminar pre-amenazas que estén en estado Descartada.',
      });
      return;
    }
    const cod = codigoPreAmenaza(item);
    if (!window.confirm(`¿Eliminar definitivamente ${cod}? Esta acción no se puede deshacer.`)) return;
    setMensaje(null);
    setOcupadoId(item.id);
    try {
      await eliminarPreAmenaza(item.id);
      if (seleccionadaId === item.id) setSeleccionadaId(null);
      setMensaje({ tipo: 'ok', texto: `${cod} eliminada definitivamente.` });
    } catch (err) {
      setMensaje({ tipo: 'error', texto: err?.message || 'No se pudo eliminar la pre-amenaza.' });
    } finally {
      setOcupadoId(null);
    }
  };

  const badgeEstado = (estado) => {
    if (estado === 'en_triaje') return 'bg-sky-700 text-white';
    if (estado === 'descartada') return 'bg-rose-700 text-white';
    if (estado === 'resuelta') return 'bg-teal-700 text-white';
    if (estado === 'confirmada') return 'bg-emerald-700 text-white';
    return 'bg-amber-700 text-white';
  };

  const latNum = Number(form.lat);
  const lonNum = Number(form.lon);
  const posActual =
    form.lat !== '' && form.lon !== '' && Number.isFinite(latNum) && Number.isFinite(lonNum)
      ? [latNum, lonNum]
      : null;

  const metaPrioridad = seleccionada?.prioridad_sugerida
    ? META_PRIORIDAD[seleccionada.prioridad_sugerida] || null
    : null;

  return (
    <div className="min-h-dvh bg-humo text-pizarra">
      <header className="sticky top-0 z-20 bg-pizarra text-humo shadow">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2.5 px-3 py-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <LogoPAS tamano={32} />
            <NombrePAS subtitulo={false} />
            <span className="hidden rounded-lg bg-amber-900/80 px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider text-amber-200 md:inline-block">
              Pre-amenazas (Riesgo externo)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="hidden text-xs text-slate-300 lg:inline">
              <b>{usuario?.nombre}</b> · {ETIQUETA_ROL[usuario?.rol]}
            </span>
            <Link
              to="/pre-alertas"
              className="rounded-xl bg-white/10 px-3 py-2 text-xs font-bold hover:bg-white/20 sm:text-sm"
            >
              Pre-alertas
            </Link>
            <Link
              to="/dashboard"
              className="rounded-xl bg-cian px-3.5 py-2 text-xs font-extrabold text-white hover:opacity-95 sm:text-sm"
            >
              ← Dashboard
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-5 px-3 py-4 sm:px-4">
        {mensaje && (
          <div
            role="status"
            className={`rounded-2xl px-4 py-3 text-xs font-bold shadow-xs sm:text-sm ${
              mensaje.tipo === 'ok'
                ? 'bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200'
                : 'bg-red-50 text-red-900 ring-1 ring-red-200'
            }`}
          >
            {mensaje.texto}
          </div>
        )}

        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          {/* Formulario de registro de amenaza confirmada por operador */}
          <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5 lg:col-span-5">
            <h1 className="text-lg font-black text-pizarra sm:text-xl">
              Registrar amenaza confirmada (Operador)
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Peligros externos en vía o entorno (postes, cables, transformadores, huecos) verificados por personal autorizado. Los reportes ciudadanos llegan desde el bot como pre-amenazas para revisión.
            </p>

            <form onSubmit={manejarCrearOperador} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600">
                  Afectación / peligro externo *
                </label>
                <input
                  required
                  minLength={3}
                  maxLength={180}
                  value={form.afectacion}
                  onChange={(e) => cambiar('afectacion', e.target.value)}
                  placeholder="Ej. Poste de luz caído, cable suelto, hueco en la vía..."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {EJEMPLOS_AFECTACION_AMENAZA.map((ej) => (
                    <button
                      key={ej}
                      type="button"
                      onClick={() => cambiar('afectacion', ej)}
                      className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-amber-100 hover:text-amber-900"
                    >
                      + {ej}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600">Cantón *</label>
                  <select
                    value={form.canton}
                    onChange={(e) => {
                      cambiar('canton', e.target.value);
                      cambiar('parroquia', '');
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    {CANTONES_LISTA.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600">Nivel de riesgo</label>
                  <select
                    value={form.nivel_riesgo}
                    onChange={(e) => cambiar('nivel_riesgo', e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    {Object.entries(ETIQUETA_NIVEL_RIESGO).map(([val, lbl]) => (
                      <option key={val} value={val}>{lbl}</option>
                    ))}
                  </select>
                </div>
              </div>

              {tieneCatalogoParroquias && (
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600">
                    Parroquia (opcional)
                  </label>
                  <select
                    value={form.parroquia}
                    onChange={(e) => cambiar('parroquia', e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="">Sin especificar / por revisar</option>
                    {parroquiasCanton.urbanas.length > 0 && (
                      <optgroup label="Parroquias Urbanas (16)">
                        {parroquiasCanton.urbanas.map((p) => (
                          <option key={p} value={p}>{p}</option>
                        ))}
                      </optgroup>
                    )}
                    {parroquiasCanton.rurales.length > 0 && (
                      <optgroup label="Parroquias Rurales (5)">
                        {parroquiasCanton.rurales.map((p) => (
                          <option key={p} value={p}>{p}</option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600">Sector / Vía *</label>
                <input
                  required
                  minLength={2}
                  maxLength={150}
                  value={form.sector}
                  onChange={(e) => cambiar('sector', e.target.value)}
                  placeholder="Ej. Pascuales · Av. principal junto al parque"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600">Referencia</label>
                <input
                  maxLength={150}
                  value={form.referencia}
                  onChange={(e) => cambiar('referencia', e.target.value)}
                  placeholder="Ej. Frente a parada de bus o etapa 2"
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
                      {ubicando ? 'GPS…' : '📍 Mi ubicación'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMostrarMapa((v) => !v)}
                      className="text-xs font-bold text-slate-700 hover:underline"
                    >
                      {mostrarMapa ? 'Ocultar mapa' : '🗺 Mapa'}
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
                    <MiniMapa posicion={posActual} onElegir={elegirCoordenadaEnMapa} titulo="Amenaza" />
                  </div>
                )}
              </div>

              <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs font-bold text-amber-950 ring-1 ring-amber-200">
                <input
                  type="checkbox"
                  checked={form.riesgo_brigadas}
                  onChange={(e) => cambiar('riesgo_brigadas', e.target.checked)}
                  className="rounded"
                />
                Representa riesgo para brigadas en campo y ciudadanos
              </label>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600">Contacto (opcional)</label>
                  <input
                    maxLength={120}
                    value={form.contacto}
                    onChange={(e) => cambiar('contacto', e.target.value)}
                    placeholder="Nombre o brigada"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600">Teléfono (opcional)</label>
                  <input
                    value={form.telefono}
                    onChange={(e) => cambiar('telefono', e.target.value)}
                    placeholder="0990000000"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600">Relato / Observaciones</label>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={form.relato}
                  onChange={(e) => cambiar('relato', e.target.value)}
                  placeholder="Detalles del peligro, circulación o medidas recomendadas..."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600">
                  Foto o video de evidencia (opcional · máx. 20 MB)
                </label>
                <input
                  ref={archivoInputRef}
                  type="file"
                  accept="image/*,video/*"
                  onChange={manejarCambioArchivo}
                  className="mt-1 block w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-pizarra file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-white hover:file:opacity-90"
                />
                {archivo && (
                  <div className="mt-1 flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-600">
                    <span className="truncate">
                      📎 {archivo.name} ({(archivo.size / (1024 * 1024)).toFixed(2)} MB)
                    </span>
                    <button
                      type="button"
                      onClick={limpiarArchivo}
                      className="shrink-0 font-bold text-red-600 hover:underline"
                    >
                      Quitar
                    </button>
                  </div>
                )}
                <p className="mt-1 text-[11px] text-slate-500">
                  Se guarda en Telegram y queda accesible en la Sala de Evidencias.
                </p>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={form.publicarCanal}
                  onChange={(e) => cambiar('publicarCanal', e.target.checked)}
                  className="rounded"
                />
                Publicar amenaza confirmada en @PAS_informativo (sin datos privados)
              </label>

              <button
                type="submit"
                disabled={guardandoForm}
                className="btn-primario w-full !min-h-[42px] !text-sm"
              >
                {guardandoForm ? 'Guardando…' : 'Registrar amenaza confirmada'}
              </button>
            </form>
          </section>

          {/* Bandeja de revisión */}
          <section className="space-y-3 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
              <div>
                <h2 className="text-base font-black text-pizarra sm:text-lg">
                  Bandeja de pre-amenazas y amenazas ({listaFiltrada.length})
                </h2>
                <p className="text-xs text-slate-600">
                  Pre-amenazas del bot ciudadano por verificar, amenazas confirmadas y resueltas.
                </p>
              </div>
              <div className="flex flex-wrap gap-1">
                {[
                  ['todas', `Todas (${amenazas.length})`],
                  [
                    'pendiente_revision',
                    `Pendientes (${amenazas.filter((x) => x.estado === 'pendiente_revision').length})`,
                  ],
                  [
                    'en_triaje',
                    `En verificación (${amenazas.filter((x) => x.estado === 'en_triaje').length})`,
                  ],
                  [
                    'confirmada',
                    `Confirmadas (${amenazas.filter((x) => x.estado === 'confirmada').length})`,
                  ],
                  [
                    'resuelta',
                    `Resueltas (${amenazas.filter((x) => x.estado === 'resuelta').length})`,
                  ],
                  [
                    'descartada',
                    `Descartadas (${amenazas.filter((x) => x.estado === 'descartada').length})`,
                  ],
                ].map(([clave, lbl]) => (
                  <button
                    key={clave}
                    type="button"
                    onClick={() => setFiltroEstado(clave)}
                    className={`min-h-[34px] rounded-xl px-2.5 text-xs font-extrabold transition ${
                      filtroEstado === clave
                        ? 'bg-amber-700 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {seleccionada && (
              <article
                ref={detalleRef}
                className="scroll-mt-20 space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${badgeEstado(seleccionada.estado)}`}
                      >
                        {ETIQUETA_ESTADO_PRE_AMENAZA[seleccionada.estado] || seleccionada.estado}
                      </span>
                      <span className="text-sm font-black">{codigoPreAmenaza(seleccionada)}</span>
                      {metaPrioridad && (
                        <span
                          className="rounded-full px-2.5 py-0.5 text-[11px] font-extrabold text-white"
                          style={{ background: metaPrioridad.color }}
                        >
                          Prioridad: {metaPrioridad.etiqueta}
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1 text-base font-black text-pizarra sm:text-lg">
                      {seleccionada.afectacion}
                    </h3>
                    <p className="text-xs text-slate-600">
                      {seleccionada.canton}
                      {seleccionada.parroquia ? ` · ${seleccionada.parroquia}` : ''} — {seleccionada.sector}
                      {seleccionada.referencia ? ` (${seleccionada.referencia})` : ''}
                    </p>
                    <p className="text-xs text-slate-500">
                      GPS: {Number(seleccionada.lat).toFixed(5)}, {Number(seleccionada.lon).toFixed(5)} ·{' '}
                      <a
                        href={`https://maps.google.com/?q=${seleccionada.lat},${seleccionada.lon}`}
                        target="_blank"
                        rel="noreferrer"
                        className="font-bold text-cian hover:underline"
                      >
                        Ver en Maps ↗
                      </a>
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {seleccionada.estado === 'pendiente_revision' && (
                      <button
                        type="button"
                        disabled={ocupadoId === seleccionada.id}
                        onClick={() => manejarIniciarVerificacion(seleccionada)}
                        className="rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-sky-700 disabled:opacity-50"
                      >
                        1. Iniciar verificación
                      </button>
                    )}

                    {seleccionada.estado === 'en_triaje' && (
                      <button
                        type="button"
                        disabled={ocupadoId === seleccionada.id}
                        onClick={() => manejarConfirmar(seleccionada)}
                        className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        2. Confirmar
                      </button>
                    )}

                    {seleccionada.estado === 'confirmada' && (
                      <button
                        type="button"
                        disabled={ocupadoId === seleccionada.id}
                        onClick={() => abrirModalResolucion(seleccionada)}
                        className="rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-teal-800 disabled:opacity-50"
                      >
                        ✓ Marcar como resuelta
                      </button>
                    )}

                    {(seleccionada.estado === 'pendiente_revision' ||
                      seleccionada.estado === 'en_triaje') && (
                      <button
                        type="button"
                        disabled={ocupadoId === seleccionada.id}
                        onClick={() => abrirModalDescarte(seleccionada)}
                        className="rounded-xl bg-red-50 px-3 py-1.5 text-xs font-extrabold text-red-700 ring-1 ring-red-200 hover:bg-red-100 disabled:opacity-50"
                      >
                        Descartar
                      </button>
                    )}

                    {seleccionada.estado === 'descartada' && (
                      <>
                        {puedeRevertirPreAmenaza(seleccionada, usuario) && (
                          <button
                            type="button"
                            disabled={ocupadoId === seleccionada.id}
                            onClick={() => manejarRevertir(seleccionada)}
                            className="rounded-xl bg-amber-50 px-3 py-1.5 text-xs font-extrabold text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100 disabled:opacity-50"
                          >
                            ↩ Revertir a pendientes
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={ocupadoId === seleccionada.id}
                          onClick={() => manejarEliminar(seleccionada)}
                          className="rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-black disabled:opacity-50"
                        >
                          🗑 Eliminar
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {seleccionada.estado === 'resuelta' && seleccionada.motivo_resolucion && (
                  <div className="rounded-xl bg-teal-50 p-3 text-xs font-bold text-teal-950 ring-1 ring-teal-200">
                    Resuelta — Motivo: “{seleccionada.motivo_resolucion}”
                    {seleccionada.resuelta_en ? ` · ${formatoHora(seleccionada.resuelta_en)}` : ''}
                  </div>
                )}

                {seleccionada.estado === 'descartada' && seleccionada.motivo_descarte && (
                  <div className="rounded-xl bg-rose-50 p-3 text-xs font-bold text-rose-900 ring-1 ring-rose-200">
                    Motivo de descarte: “{seleccionada.motivo_descarte}”
                    {seleccionada.revisado_en ? ` · ${formatoHora(seleccionada.revisado_en)}` : ''}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2.5 rounded-xl bg-slate-50 p-3 text-xs sm:grid-cols-2">
                  <div>
                    <span className="block text-[10px] font-bold uppercase text-slate-500">
                      Contacto / Telegram
                    </span>
                    <span className="font-semibold text-slate-800">
                      {seleccionada.contacto || seleccionada.telegram_usuario || 'No indicado'}
                      {seleccionada.telefono ? ` · ${seleccionada.telefono}` : ''}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] font-bold uppercase text-slate-500">
                      Riesgo y brigadas
                    </span>
                    <span className="font-semibold text-slate-800">
                      {ETIQUETA_NIVEL_RIESGO[seleccionada.nivel_riesgo] || seleccionada.nivel_riesgo}
                      {seleccionada.riesgo_brigadas ? ' · Riesgo para brigadas' : ''}
                    </span>
                  </div>
                </div>

                {seleccionada.relato && (
                  <div>
                    <span className="block text-[10px] font-bold uppercase text-slate-500">Relato</span>
                    <p className="mt-1 rounded-xl bg-slate-50 p-3 text-xs italic text-slate-800">
                      “{seleccionada.relato}”
                    </p>
                  </div>
                )}

                {(seleccionada.photo_file_id || seleccionada.video_file_id) && (
                  <div>
                    <button
                      type="button"
                      onClick={() =>
                        setEvidenciaAbierta({
                          id: seleccionada.id,
                          titulo: `Evidencia · ${codigoPreAmenaza(seleccionada)}`,
                          tipo: seleccionada.video_file_id ? 'video' : 'foto',
                        })
                      }
                      className="rounded-xl bg-pizarra px-3.5 py-2 text-xs font-extrabold text-white hover:opacity-90"
                    >
                      Ver evidencia de Telegram
                    </button>
                  </div>
                )}
              </article>
            )}

            {listaFiltrada.length === 0 ? (
              <div className="rounded-2xl bg-white p-8 text-center text-sm text-slate-500 shadow-sm ring-1 ring-slate-200">
                No hay registros en este filtro.
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="max-h-[420px] space-y-2.5 overflow-y-auto pr-1">
                  {tarjetasPagina.map((item) => {
                    const activa = seleccionada?.id === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => seleccionarCaso(item)}
                        className={`w-full rounded-2xl p-3.5 text-left transition ring-1 ${
                          activa
                            ? 'bg-amber-50/80 ring-2 ring-amber-600 shadow-xs'
                            : 'bg-white ring-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${badgeEstado(item.estado)}`}
                            >
                              {ETIQUETA_ESTADO_PRE_AMENAZA[item.estado] || item.estado}
                            </span>
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                              {item.origen === 'operador_web' ? 'Operador web' : 'Telegram'}
                            </span>
                          </div>
                          <span className="text-xs font-black text-slate-700">
                            {codigoPreAmenaza(item)}
                          </span>
                        </div>

                        <div className="mt-1.5 text-sm font-black text-pizarra">{item.afectacion}</div>
                        <div className="text-xs text-slate-600">
                          <b>{item.canton}</b>
                          {item.parroquia ? ` · ${item.parroquia}` : ''} · {item.sector}
                        </div>

                        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-bold text-slate-600">
                          <span>Riesgo: {ETIQUETA_NIVEL_RIESGO[item.nivel_riesgo] || item.nivel_riesgo}</span>
                          {item.riesgo_brigadas && (
                            <span className="rounded bg-red-100 px-1.5 py-0.5 text-red-800">
                              Riesgo brigadas
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {totalPaginas > 1 && (
                  <div className="flex items-center justify-between rounded-2xl bg-white px-3 py-2 text-xs text-slate-600 ring-1 ring-slate-200">
                    <button
                      type="button"
                      disabled={paginaActual <= 1}
                      onClick={() => setPaginaActual((p) => Math.max(1, p - 1))}
                      className="rounded-lg bg-slate-100 px-3 py-1.5 font-bold disabled:opacity-40"
                    >
                      ← Anterior
                    </button>
                    <span>
                      Pág. <b>{paginaActual}</b> / <b>{totalPaginas}</b>
                    </span>
                    <button
                      type="button"
                      disabled={paginaActual >= totalPaginas}
                      onClick={() => setPaginaActual((p) => Math.min(totalPaginas, p + 1))}
                      className="rounded-lg bg-slate-100 px-3 py-1.5 font-bold disabled:opacity-40"
                    >
                      Siguiente →
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </main>

      {evidenciaAbierta && (
        <ModalEvidencia
          id={evidenciaAbierta.id}
          origen="pre_amenaza"
          tipo={evidenciaAbierta.tipo}
          titulo={evidenciaAbierta.titulo}
          onCerrar={() => setEvidenciaAbierta(null)}
        />
      )}

      {casoAResolver && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
          onClick={() => !ocupadoId && setCasoAResolver(null)}
        >
          <form
            onSubmit={manejarConfirmarResolucion}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-2xl"
          >
            <h3 className="text-base font-black">
              Resolver {codigoPreAmenaza(casoAResolver)}
            </h3>
            <p className="text-xs text-slate-600">{casoAResolver.afectacion}</p>

            <div>
              <label className="block text-xs font-bold text-slate-700">
                Motivo de resolución / neutralización (mín. 3 caracteres) *
              </label>
              <input
                type="text"
                required
                minLength={3}
                autoFocus
                value={motivoResolucion}
                onChange={(e) => setMotivoResolucion(e.target.value)}
                placeholder="Ej. Peligro retirado y vía despejada"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <div className="mt-1.5 flex flex-wrap gap-1">
                {MOTIVOS_RESOLUCION_AMENAZA.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMotivoResolucion(m)}
                    className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-teal-100 hover:text-teal-900"
                  >
                    + {m}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-700">
              <input
                type="checkbox"
                checked={avisarCanalResolucion}
                onChange={(e) => setAvisarCanalResolucion(e.target.checked)}
                className="rounded"
              />
              Actualizar / publicar resolución en @PAS_informativo
            </label>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={ocupadoId === casoAResolver.id}
                onClick={() => setCasoAResolver(null)}
                className="rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-bold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={ocupadoId === casoAResolver.id}
                className="rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-extrabold text-white"
              >
                {ocupadoId === casoAResolver.id ? 'Guardando…' : 'Confirmar resolución'}
              </button>
            </div>
          </form>
        </div>
      )}

      {casoADescartar && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
          onClick={() => !ocupadoId && setCasoADescartar(null)}
        >
          <form
            onSubmit={manejarConfirmarDescarte}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-2xl"
          >
            <h3 className="text-base font-black">
              Descartar {codigoPreAmenaza(casoADescartar)}
            </h3>
            <div>
              <label className="block text-xs font-bold text-slate-700">
                Motivo del descarte (mín. 3 caracteres) *
              </label>
              <input
                type="text"
                required
                minLength={3}
                autoFocus
                value={motivoDescarte}
                onChange={(e) => setMotivoDescarte(e.target.value)}
                placeholder="Ej. Reporte duplicado o peligro ya atendido"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={ocupadoId === casoADescartar.id}
                onClick={() => setCasoADescartar(null)}
                className="rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-bold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={ocupadoId === casoADescartar.id}
                className="rounded-xl bg-red-600 px-3.5 py-2 text-xs font-extrabold text-white"
              >
                {ocupadoId === casoADescartar.id ? 'Guardando…' : 'Confirmar descarte'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
