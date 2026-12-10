import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase.js';
import { useAuth, ETIQUETA_ROL } from '../lib/auth.js';
import {
  descartarPreAlerta,
  eliminarPreAlerta,
  ETIQUETA_ESTADO_PRE_ALERTA,
  pasarPreAlertaATriaje,
  revertirPreAlertaAPendiente,
  usePreAlertas,
} from '../lib/preAlertas.js';
import {
  ETIQUETA_AGUA,
  ETIQUETA_VIVIENDA,
  ETIQUETA_VULNERABLE,
} from '../lib/reportes.js';
import { META_PRIORIDAD } from '../lib/prioridad.js';
import { LogoPAS, NombrePAS } from '../components/Marca.jsx';

const TAMANO_PAGINA = 10;

// Modal que descarga la evidencia con la sesión del usuario (el servidor la sirve desde Telegram)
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4"
      onClick={onCerrar}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-3xl rounded-2xl bg-white p-4 shadow-xl sm:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="text-sm font-black text-pizarra">
            Evidencia · {pa.codigo || `PRE-${pa.id}`}
          </h3>
          <button
            type="button"
            onClick={onCerrar}
            className="min-h-[36px] rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-extrabold text-slate-700 hover:bg-slate-200"
          >
            Cerrar ✕
          </button>
        </div>
        <div className="flex min-h-[220px] items-center justify-center rounded-xl bg-slate-100 p-2">
          {estado.cargando && <p className="text-sm font-bold text-slate-600">Cargando evidencia…</p>}
          {estado.error && <p className="p-4 text-sm font-bold text-red-700">{estado.error}</p>}
          {estado.url && estado.tipo === 'foto' && (
            <img
              src={estado.url}
              alt="Evidencia"
              className="max-h-[70vh] w-full rounded-xl object-contain"
            />
          )}
          {estado.url && estado.tipo === 'video' && (
            <video
              src={estado.url}
              controls
              playsInline
              className="max-h-[70vh] w-full rounded-xl bg-black"
            />
          )}
        </div>
      </div>
    </div>
  );
}

function ModalDescarte({ pa, motivo, setMotivo, ocupado, onCancelar, onConfirmar }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !ocupado && onCancelar();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancelar, ocupado]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-4"
      onClick={() => !ocupado && onCancelar()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-modal-descarte"
    >
      <form
        onSubmit={onConfirmar}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-4 shadow-2xl ring-1 ring-slate-200 sm:p-6"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-red-600">
              {pa?.codigo || `PRE-${pa?.id}`} · {pa?.canton} · {pa?.sector}
            </span>
            <h3
              id="titulo-modal-descarte"
              className="mt-0.5 text-base font-black text-pizarra sm:text-lg"
            >
              Descartar pre-alerta
            </h3>
          </div>
          <button
            type="button"
            disabled={ocupado}
            onClick={onCancelar}
            className="rounded-xl bg-slate-100 px-2.5 py-1.5 text-xs font-extrabold text-slate-600 hover:bg-slate-200 disabled:opacity-50"
          >
            ✕
          </button>
        </div>

        <div>
          <label
            htmlFor="motivo-descarte-input"
            className="block text-xs font-bold text-slate-800 sm:text-sm"
          >
            Motivo del descarte (mínimo 3 caracteres) *
          </label>
          <input
            id="motivo-descarte-input"
            type="text"
            required
            minLength={3}
            autoFocus
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            placeholder="Ej. Duplicada con otro reporte del sector o sin acumulación de agua"
            className="mt-1.5 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-pizarra focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-200"
          />
          <p className="mt-1.5 text-xs text-slate-500">
            Ej. Duplicada con otro reporte del sector o sin acumulación de agua
          </p>
        </div>

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={ocupado}
            onClick={onCancelar}
            className="min-h-[40px] rounded-xl bg-slate-100 px-4 py-2 text-xs font-extrabold text-slate-700 hover:bg-slate-200 disabled:opacity-50 sm:text-sm"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={ocupado}
            className="min-h-[40px] rounded-xl bg-red-600 px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-red-700 disabled:opacity-50 sm:text-sm"
          >
            {ocupado ? 'Confirmando…' : 'Confirmar descarte'}
          </button>
        </div>
      </form>
    </div>
  );
}

const TIPO_INMUEBLE = {
  inm_casa: 'Casa',
  inm_departamento: 'Departamento',
  inm_edificio: 'Edificio',
  inm_otro: 'Otro / vía pública',
};

const formatoHora = (iso) =>
  iso ? new Date(iso).toLocaleString('es-EC', { dateStyle: 'short', timeStyle: 'short' }) : '';

export default function PreAlertas() {
  const { usuario } = useAuth();
  const preAlertas = usePreAlertas();
  const navigate = useNavigate();
  const location = useLocation();
  const detalleRef = useRef(null);

  const [filtroEstado, setFiltroEstado] = useState('todas'); // todas | pendiente_revision | en_triaje | descartada
  const [paginaActual, setPaginaActual] = useState(1);
  const [seleccionadaId, setSeleccionadaId] = useState(null);
  const [casoADescartar, setCasoADescartar] = useState(null);
  const [motivoDescarte, setMotivoDescarte] = useState('');

  const [ocupadoId, setOcupadoId] = useState(null);
  const [mensaje, setMensaje] = useState(null);
  const [evidenciaDe, setEvidenciaDe] = useState(null);

  useEffect(() => {
    const aviso = location.state?.avisoConfirmacion;
    if (aviso) {
      setMensaje({ tipo: 'ok', texto: aviso });
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.state, location.pathname, navigate]);

  const listaFiltrada = preAlertas.filter((pa) =>
    filtroEstado === 'todas' ? true : pa.estado === filtroEstado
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
    tarjetasPagina.find((pa) => pa.id === seleccionadaId) ||
    listaFiltrada.find((pa) => pa.id === seleccionadaId) ||
    tarjetasPagina[0] ||
    null;

  const pocasAlertasEnPagina = tarjetasPagina.length <= 3;

  const seleccionarCaso = (pa) => {
    setSeleccionadaId(pa.id);
    setMensaje(null);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      requestAnimationFrame(() => {
        detalleRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  };

  const abrirConfirmacion = (pa) => {
    if (pa.estado !== 'en_triaje') {
      setMensaje({
        tipo: 'error',
        texto: 'Primero inicia la verificación (llamada o ubicación) antes de emitir el reporte oficial.',
      });
      return;
    }
    navigate(`/pre-alertas/${pa.id}/emitir`);
  };

  const abrirModalDescarte = (pa) => {
    setSeleccionadaId(pa.id);
    setCasoADescartar(pa);
    setMotivoDescarte('');
    setMensaje(null);
  };

  const cerrarModalDescarte = () => {
    setCasoADescartar(null);
    setMotivoDescarte('');
  };

  const manejarPasarATriaje = async (pa) => {
    setMensaje(null);
    setOcupadoId(pa.id);
    try {
      await pasarPreAlertaATriaje(pa.id, usuario);
      setMensaje({
        tipo: 'ok',
        texto: `${pa.codigo || `PRE-${pa.id}`} asignada a ${usuario?.nombre || 'ti'} para verificación (llamada / ubicación).`,
      });
    } catch (err) {
      setMensaje({
        tipo: 'error',
        texto: err?.message || 'No se pudo iniciar la verificación de la pre-alerta.',
      });
    } finally {
      setOcupadoId(null);
    }
  };

  const manejarRevertirAPendiente = async (pa) => {
    if (pa.estado !== 'descartada') return;
    const cod = pa.codigo || `PRE-${pa.id}`;
    setMensaje(null);
    setOcupadoId(pa.id);
    try {
      await revertirPreAlertaAPendiente(pa.id);
      setMensaje({
        tipo: 'ok',
        texto: `${cod} revertida y enviada nuevamente a Pendientes de revisión.`,
      });
    } catch (err) {
      setMensaje({
        tipo: 'error',
        texto: err?.message || 'No se pudo revertir la pre-alerta a pendientes.',
      });
    } finally {
      setOcupadoId(null);
    }
  };

  const manejarEliminar = async (pa) => {
    if (pa.estado !== 'descartada') {
      setMensaje({
        tipo: 'error',
        texto: 'Solo puedes eliminar definitivamente pre-alertas que ya estén en estado Descartada.',
      });
      return;
    }
    const cod = pa.codigo || `PRE-${pa.id}`;
    if (!window.confirm(`¿Eliminar definitivamente ${cod}? Esta acción no se puede deshacer.`)) return;
    setMensaje(null);
    setOcupadoId(pa.id);
    try {
      await eliminarPreAlerta(pa.id);
      if (seleccionadaId === pa.id) setSeleccionadaId(null);
      setMensaje({ tipo: 'ok', texto: `${cod} eliminada definitivamente.` });
    } catch (err) {
      setMensaje({ tipo: 'error', texto: err?.message || 'No se pudo eliminar la pre-alerta.' });
    } finally {
      setOcupadoId(null);
    }
  };

  const manejarConfirmarDescarte = async (e) => {
    e.preventDefault();
    if (!casoADescartar) return;
    setMensaje(null);
    setOcupadoId(casoADescartar.id);
    try {
      await descartarPreAlerta(casoADescartar.id, motivoDescarte, usuario);
      const cod = casoADescartar.codigo || `PRE-${casoADescartar.id}`;
      cerrarModalDescarte();
      setMensaje({
        tipo: 'ok',
        texto: `${cod} marcada como descartada.`,
      });
    } catch (err) {
      setMensaje({
        tipo: 'error',
        texto: err?.message || 'No se pudo descartar la pre-alerta.',
      });
    } finally {
      setOcupadoId(null);
    }
  };

  const nombreVerificador = (pa) => {
    if (!pa.revisado_por) return null;
    if (usuario?.id && pa.revisado_por === usuario.id) return usuario.nombre || 'Ti';
    return pa.revisor_nombre || 'Otro operador';
  };

  const esOtroOperador =
    seleccionada?.estado === 'en_triaje' &&
    Boolean(seleccionada?.revisado_por) &&
    seleccionada.revisado_por !== usuario?.id;

  const badgeEstado = (estado) => {
    if (estado === 'en_triaje') return 'bg-sky-700 text-white';
    if (estado === 'descartada') return 'bg-rose-700 text-white';
    if (estado === 'confirmada') return 'bg-emerald-700 text-white';
    return 'bg-purple-700 text-white';
  };

  return (
    <div className="min-h-dvh bg-humo text-pizarra">
      <header className="sticky top-0 z-20 bg-pizarra text-humo shadow">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2.5 px-3 py-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <LogoPAS tamano={32} />
            <NombrePAS subtitulo={false} />
            <span className="hidden rounded-lg bg-purple-900/80 px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider text-purple-200 md:inline-block">
              Bandeja de Pre-alertas
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="hidden text-xs text-slate-300 lg:inline">
              <b>{usuario?.nombre}</b> · {ETIQUETA_ROL[usuario?.rol]}
            </span>
            <Link
              to="/reportar"
              className="rounded-xl bg-white/10 px-3 py-2 text-xs font-bold hover:bg-white/20 sm:text-sm"
            >
              ＋ Reporte directo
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

      <main className="mx-auto max-w-6xl space-y-4 px-3 py-4 sm:px-4">
        <section className="flex flex-col justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 md:flex-row md:items-center">
          <div className="min-w-0 space-y-1">
            <h1 className="text-lg font-black tracking-tight text-pizarra sm:text-xl">
              Pre-alertas ciudadanas (Telegram)
            </h1>
            <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
              Flujo secuencial: <b>1. Iniciar verificación</b> → <b>2. Emitir reporte oficial</b> o{' '}
              <b>Descartar</b>. En <b>Descartadas</b> puedes <b>revertir a pendientes</b> o <b>eliminar</b>.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:shrink-0">
            {[
              ['todas', `Todas (${preAlertas.length})`],
              [
                'pendiente_revision',
                `Pendientes (${preAlertas.filter((p) => p.estado === 'pendiente_revision').length})`,
              ],
              [
                'en_triaje',
                `En verificación (${preAlertas.filter((p) => p.estado === 'en_triaje').length})`,
              ],
              [
                'descartada',
                `Descartadas (${preAlertas.filter((p) => p.estado === 'descartada').length})`,
              ],
            ].map(([clave, etiqueta]) => (
              <button
                key={clave}
                type="button"
                onClick={() => setFiltroEstado(clave)}
                className={`min-h-[38px] rounded-xl px-3 text-xs font-extrabold transition ${
                  filtroEstado === clave
                    ? clave === 'descartada'
                      ? 'bg-rose-700 text-white shadow-xs'
                      : 'bg-purple-700 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {etiqueta}
              </button>
            ))}
          </div>
        </section>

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

        {listaFiltrada.length === 0 ? (
          <div className="rounded-2xl bg-white p-8 text-center text-sm font-medium text-slate-600 shadow-sm ring-1 ring-slate-200">
            No hay pre-alertas en este estado.
          </div>
        ) : (
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12 lg:gap-5">
            <section
              className={`space-y-2.5 ${
                pocasAlertasEnPagina ? 'lg:col-span-4' : 'lg:col-span-5'
              }`}
            >
              <div className="flex items-center justify-between px-1 text-[11px] font-bold text-slate-500 sm:text-xs">
                <span>
                  Mostrando {inicioIdx + 1}–{Math.min(inicioIdx + TAMANO_PAGINA, listaFiltrada.length)} de{' '}
                  {listaFiltrada.length} (hasta {TAMANO_PAGINA} por página)
                </span>
                {totalPaginas > 1 && (
                  <span>
                    Pág. {paginaActual}/{totalPaginas}
                  </span>
                )}
              </div>

              <div className="space-y-2.5">
                {tarjetasPagina.map((pa) => {
                  const activa = seleccionada?.id === pa.id;
                  const verificador = nombreVerificador(pa);
                  return (
                    <button
                      key={pa.id}
                      type="button"
                      onClick={() => seleccionarCaso(pa)}
                      className={`w-full rounded-2xl p-3.5 text-left transition ring-1 sm:p-4 ${
                        activa
                          ? 'bg-purple-50/90 ring-2 ring-purple-600 shadow-sm'
                          : 'bg-white ring-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${badgeEstado(pa.estado)}`}
                        >
                          {ETIQUETA_ESTADO_PRE_ALERTA[pa.estado] || pa.estado}
                        </span>
                        <span className="text-xs font-black text-slate-700">
                          {pa.codigo || `PRE-${pa.id}`}
                        </span>
                      </div>

                      {pa.estado === 'en_triaje' && verificador && (
                        <div className="mt-1.5 rounded-lg bg-sky-100/80 px-2.5 py-1 text-[11px] font-bold text-sky-900">
                          En verificación por: {verificador}
                        </div>
                      )}

                      {pa.estado === 'descartada' && pa.motivo_descarte && (
                        <div className="mt-1.5 line-clamp-1 rounded-lg bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-800 ring-1 ring-rose-200">
                          Motivo: {pa.motivo_descarte}
                        </div>
                      )}

                      <div className="mt-2 text-sm font-black text-pizarra sm:text-base">
                        {pa.canton} · {pa.sector}
                      </div>
                      {pa.referencia && (
                        <div className="mt-0.5 text-xs text-slate-600">Ref.: {pa.referencia}</div>
                      )}
                      {pa.relato && (
                        <p className="mt-1.5 line-clamp-2 text-xs italic text-slate-700">
                          “{pa.relato}”
                        </p>
                      )}

                      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] font-bold text-slate-600">
                        {pa.personas_estimadas && <span>{pa.personas_estimadas} pers. est.</span>}
                        {pa.personas_atrapadas && (
                          <span className="rounded bg-red-100 px-1.5 py-0.5 text-red-700">
                            Posibles atrapados
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {totalPaginas > 1 && (
                <nav
                  aria-label="Paginación de pre-alertas"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white p-2.5 shadow-sm ring-1 ring-slate-200"
                >
                  <button
                    type="button"
                    disabled={paginaActual <= 1}
                    onClick={() => setPaginaActual((p) => Math.max(1, p - 1))}
                    className="min-h-[38px] rounded-xl bg-slate-100 px-3 text-xs font-extrabold text-slate-700 hover:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    ← Anterior
                  </button>

                  <div className="flex flex-wrap items-center justify-center gap-1">
                    {Array.from({ length: totalPaginas }, (_, idx) => idx + 1).map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setPaginaActual(num)}
                        className={`h-9 min-w-[36px] rounded-xl px-2 text-xs font-extrabold transition ${
                          paginaActual === num
                            ? 'bg-purple-700 text-white'
                            : 'bg-slate-50 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {num}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={paginaActual >= totalPaginas}
                    onClick={() => setPaginaActual((p) => Math.min(totalPaginas, p + 1))}
                    className="min-h-[38px] rounded-xl bg-slate-100 px-3 text-xs font-extrabold text-slate-700 hover:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Siguiente →
                  </button>
                </nav>
              )}
            </section>

            <section
              ref={detalleRef}
              className={`scroll-mt-20 ${
                pocasAlertasEnPagina ? 'lg:col-span-8' : 'lg:col-span-7'
              }`}
            >
              {seleccionada && (
                <article className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
                  <div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-start">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-extrabold ${badgeEstado(seleccionada.estado)}`}
                        >
                          {ETIQUETA_ESTADO_PRE_ALERTA[seleccionada.estado] || seleccionada.estado}
                        </span>
                        <span className="text-sm font-black text-slate-800">
                          {seleccionada.codigo || `PRE-${seleccionada.id}`}
                        </span>
                      </div>
                      <h2 className="pt-1 text-lg font-black leading-snug text-pizarra sm:text-xl">
                        {seleccionada.canton} — {seleccionada.sector}
                      </h2>
                      {seleccionada.referencia && (
                        <p className="text-xs text-slate-600 sm:text-sm">
                          Referencia: {seleccionada.referencia}
                        </p>
                      )}
                      <p className="text-xs text-slate-500">
                        Coordenadas: {Number(seleccionada.lat).toFixed(5)},{' '}
                        {Number(seleccionada.lon).toFixed(5)}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2 sm:shrink-0 sm:justify-end">
                      {seleccionada.estado === 'pendiente_revision' && (
                        <button
                          type="button"
                          disabled={ocupadoId === seleccionada.id}
                          onClick={() => manejarPasarATriaje(seleccionada)}
                          className="min-h-[38px] flex-1 rounded-xl bg-sky-600 px-3.5 text-xs font-extrabold text-white hover:bg-sky-700 disabled:opacity-50 sm:flex-none"
                        >
                          {ocupadoId === seleccionada.id ? 'Asignando…' : '1. Iniciar verificación'}
                        </button>
                      )}

                      {seleccionada.estado === 'en_triaje' && (
                        <button
                          type="button"
                          disabled={ocupadoId === seleccionada.id}
                          onClick={() => abrirConfirmacion(seleccionada)}
                          className="min-h-[38px] flex-1 rounded-xl bg-emerald-600 px-3.5 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50 sm:flex-none"
                        >
                          2. Emitir reporte oficial →
                        </button>
                      )}

                      {(seleccionada.estado === 'pendiente_revision' ||
                        seleccionada.estado === 'en_triaje') && (
                        <button
                          type="button"
                          disabled={ocupadoId === seleccionada.id}
                          onClick={() => abrirModalDescarte(seleccionada)}
                          className="min-h-[38px] flex-1 rounded-xl bg-red-50 px-3.5 text-xs font-extrabold text-red-700 ring-1 ring-red-200 hover:bg-red-100 disabled:opacity-50 sm:flex-none"
                        >
                          Descartar
                        </button>
                      )}

                      {seleccionada.estado === 'descartada' && (
                        <>
                          <button
                            type="button"
                            disabled={ocupadoId === seleccionada.id}
                            onClick={() => manejarRevertirAPendiente(seleccionada)}
                            className="min-h-[38px] flex-1 rounded-xl bg-purple-50 px-3.5 text-xs font-extrabold text-purple-800 ring-1 ring-purple-200 hover:bg-purple-100 disabled:opacity-50 sm:flex-none"
                          >
                            {ocupadoId === seleccionada.id ? 'Revirtiendo…' : '↩ Revertir a pendientes'}
                          </button>

                          <button
                            type="button"
                            disabled={ocupadoId === seleccionada.id}
                            onClick={() => manejarEliminar(seleccionada)}
                            className="min-h-[38px] flex-1 rounded-xl bg-slate-800 px-3.5 text-xs font-extrabold text-white hover:bg-black disabled:opacity-50 sm:flex-none"
                          >
                            🗑 Eliminar
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {seleccionada.estado === 'pendiente_revision' && (
                    <div className="rounded-xl bg-amber-50 p-3 text-xs leading-relaxed text-amber-900 ring-1 ring-amber-200">
                      <b>Paso 1 pendiente:</b> Pulsa <b>«1. Iniciar verificación»</b> para asignarte este caso mientras contactas al reportante o validas la ubicación. Luego se habilitará la emisión del reporte oficial.
                    </div>
                  )}

                  {seleccionada.estado === 'en_triaje' && (
                    <div
                      className={`rounded-xl p-3 text-xs leading-relaxed ring-1 ${
                        esOtroOperador
                          ? 'bg-amber-50 text-amber-900 ring-amber-200'
                          : 'bg-sky-50 text-sky-900 ring-sky-200'
                      }`}
                    >
                      <b>En verificación:</b>{' '}
                      {nombreVerificador(seleccionada)
                        ? `revisando por ${nombreVerificador(seleccionada)}`
                        : 'verificación iniciada'}
                      {seleccionada.revisado_en ? ` (${formatoHora(seleccionada.revisado_en)})` : ''}.
                      {esOtroOperador
                        ? ' Coordina con tu compañero antes de emitir o descartar para no duplicar gestiones.'
                        : ' Verifica contacto, ubicación y evidencia; cuando esté validado, pulsa «2. Emitir reporte oficial →».'}
                    </div>
                  )}

                  {seleccionada.estado === 'descartada' && (
                    <div className="rounded-xl bg-rose-50 p-3 text-xs leading-relaxed text-rose-900 ring-1 ring-rose-200">
                      <b>Pre-alerta descartada:</b>{' '}
                      {seleccionada.motivo_descarte
                        ? `«${seleccionada.motivo_descarte}»`
                        : 'Sin motivo registrado'}
                      {nombreVerificador(seleccionada)
                        ? ` · Revisada por ${nombreVerificador(seleccionada)}`
                        : ''}
                      {seleccionada.revisado_en ? ` (${formatoHora(seleccionada.revisado_en)})` : ''}.
                      {' '}Puedes <b>revertirla a pendientes</b> si fue un descarte por error, o <b>eliminarla definitivamente</b>.
                    </div>
                  )}

                  <div
                    className={`grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-3.5 text-xs sm:grid-cols-2 sm:p-4 sm:text-sm ${
                      pocasAlertasEnPagina ? 'xl:grid-cols-4' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="block text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        Contacto / Telegram
                      </span>
                      <span className="mt-0.5 block break-words font-semibold text-slate-800">
                        {seleccionada.contacto || seleccionada.telegram_usuario || 'No indicado'}
                        {seleccionada.telefono ? ` · ${seleccionada.telefono}` : ''}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className="block text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        Personas estimadas
                      </span>
                      <span className="mt-0.5 block font-semibold text-slate-800">
                        {seleccionada.personas_estimadas ?? 'No indicado'}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className="block text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        Nivel de agua estimado
                      </span>
                      <span className="mt-0.5 block font-semibold text-slate-800">
                        {seleccionada.nivel_agua_estimado
                          ? ETIQUETA_AGUA[seleccionada.nivel_agua_estimado] ||
                            seleccionada.nivel_agua_estimado
                          : 'No indicado'}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className="block text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        Prioridad sugerida
                      </span>
                      <span className="mt-0.5 block font-semibold text-slate-800">
                        {seleccionada.prioridad_sugerida
                          ? META_PRIORIDAD[seleccionada.prioridad_sugerida]?.etiqueta ||
                            seleccionada.prioridad_sugerida
                          : 'No indicada'}
                      </span>
                    </div>
                  </div>

                  <div
                    className={`grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-3.5 text-xs sm:grid-cols-2 sm:p-4 sm:text-sm ${
                      pocasAlertasEnPagina ? 'xl:grid-cols-3' : ''
                    }`}
                  >
                    {[
                      ['Nombres', seleccionada.nombres],
                      ['Cédula', seleccionada.cedula],
                      [
                        'Tipo de lugar',
                        TIPO_INMUEBLE[seleccionada.tipo_inmueble] || seleccionada.tipo_inmueble,
                      ],
                      [
                        'Estado de vivienda',
                        seleccionada.estado_vivienda_estimado
                          ? ETIQUETA_VIVIENDA[seleccionada.estado_vivienda_estimado] ||
                            seleccionada.estado_vivienda_estimado
                          : null,
                      ],
                      [
                        'Mascotas',
                        seleccionada.tiene_mascotas == null
                          ? null
                          : seleccionada.tiene_mascotas
                            ? 'Sí'
                            : 'No',
                      ],
                      [
                        'Grupos vulnerables',
                        Array.isArray(seleccionada.vulnerables_estimados) &&
                        seleccionada.vulnerables_estimados.length
                          ? seleccionada.vulnerables_estimados
                              .map((v) => ETIQUETA_VULNERABLE[v] || v)
                              .join(', ')
                          : seleccionada.tiene_vulnerables
                            ? 'Sí'
                            : 'No',
                      ],
                    ].map(([etq, val]) => (
                      <div key={etq} className="min-w-0">
                        <span className="block text-[11px] font-bold uppercase tracking-wide text-slate-500">
                          {etq}
                        </span>
                        <span className="mt-0.5 block break-words font-semibold text-slate-800">
                          {val || 'No indicado'}
                        </span>
                      </div>
                    ))}
                  </div>

                  {seleccionada.personas_atrapadas && (
                    <div className="rounded-xl bg-red-50 p-3 text-xs font-extrabold text-red-800 ring-1 ring-red-200">
                      Aviso ciudadano de posibles personas atrapadas. Verifica en campo o por contacto directo antes de despachar.
                    </div>
                  )}

                  {seleccionada.relato && (
                    <div>
                      <h3 className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        Relato ciudadano
                      </h3>
                      <p className="mt-1 break-words rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs italic leading-relaxed text-slate-800 sm:text-sm">
                        “{seleccionada.relato}”
                      </p>
                    </div>
                  )}

                  <div>
                    <h3 className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                      Evidencia
                    </h3>
                    {seleccionada.photo_file_id ||
                    seleccionada.video_file_id ||
                    !('photo_file_id' in seleccionada) ? (
                      <button
                        type="button"
                        onClick={() => setEvidenciaDe(seleccionada)}
                        className="mt-1.5 inline-flex min-h-[38px] items-center gap-2 rounded-xl bg-purple-50 px-3.5 text-xs font-extrabold text-purple-800 ring-1 ring-purple-200 hover:bg-purple-100 sm:text-sm"
                      >
                        {seleccionada.video_file_id
                          ? '🎥 Ver video de evidencia'
                          : '📷 Ver evidencia'}
                      </button>
                    ) : (
                      <p className="mt-1 text-xs text-slate-600 sm:text-sm">Sin evidencia adjunta.</p>
                    )}
                  </div>
                </article>
              )}
            </section>
          </div>
        )}
      </main>

      {casoADescartar && (
        <ModalDescarte
          pa={casoADescartar}
          motivo={motivoDescarte}
          setMotivo={setMotivoDescarte}
          ocupado={ocupadoId === casoADescartar.id}
          onCancelar={cerrarModalDescarte}
          onConfirmar={manejarConfirmarDescarte}
        />
      )}

      {evidenciaDe && <ModalEvidencia pa={evidenciaDe} onCerrar={() => setEvidenciaDe(null)} />}
    </div>
  );
}