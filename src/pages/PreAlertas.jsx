import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { Link } from 'react-router-dom';
import { useAuth, ETIQUETA_ROL } from '../lib/auth.js';
import {
  confirmarPreAlertaComoReporte,
  descartarPreAlerta,
  eliminarPreAlerta,
  ETIQUETA_ESTADO_PRE_ALERTA,
  pasarPreAlertaATriaje,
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
import { LogoPAS, NombrePAS } from '../components/Marca.jsx';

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
        if (!cancelado) setEstado({ cargando: false, url, tipo: blob.type.startsWith('video/') ? 'video' : 'foto', error: null });
      } catch (err) {
        if (!cancelado) setEstado({ cargando: false, url: null, tipo: null, error: err?.message || 'No se pudo cargar la evidencia.' });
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

const TIPO_INMUEBLE = { inm_casa: 'Casa', inm_departamento: 'Departamento', inm_edificio: 'Edificio', inm_otro: 'Otro / vía pública' };

const VULNERABLES_OPCIONES = ['mayores', 'ninos', 'discapacidad', 'embarazadas'];

function construirFormulario(pa) {
  return {
    canton: pa.canton || 'Guayaquil',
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
    foto_url: pa.foto_url || '',
  };
}

export default function PreAlertas() {
  const { usuario } = useAuth();
  const preAlertas = usePreAlertas();

  const [filtroEstado, setFiltroEstado] = useState('todas'); // todas | pendiente_revision | en_triaje
  const [seleccionadaId, setSeleccionadaId] = useState(null);
  const [modoAccion, setModoAccion] = useState(null); // null | confirmar | descartar
  const [formConfirmacion, setFormConfirmacion] = useState(null);
  const [motivoDescarte, setMotivoDescarte] = useState('');

  const [ocupadoId, setOcupadoId] = useState(null);
  const [mensaje, setMensaje] = useState(null);
  const [evidenciaDe, setEvidenciaDe] = useState(null);

  const listaFiltrada = preAlertas.filter((pa) =>
    filtroEstado === 'todas' ? true : pa.estado === filtroEstado
  );

  const seleccionada =
    listaFiltrada.find((pa) => pa.id === seleccionadaId) ||
    preAlertas.find((pa) => pa.id === seleccionadaId) ||
    listaFiltrada[0] ||
    null;

  useEffect(() => {
    if (!seleccionada) {
      setModoAccion(null);
      setFormConfirmacion(null);
      setMotivoDescarte('');
      return;
    }
    if (modoAccion === 'confirmar') {
      setFormConfirmacion(construirFormulario(seleccionada));
    }
  }, [seleccionada?.id, modoAccion]);

  const seleccionarCaso = (pa) => {
    setSeleccionadaId(pa.id);
    setModoAccion(null);
    setFormConfirmacion(null);
    setMotivoDescarte('');
    setMensaje(null);
  };

  const abrirConfirmacion = (pa) => {
    setSeleccionadaId(pa.id);
    setModoAccion('confirmar');
    setFormConfirmacion(construirFormulario(pa));
    setMotivoDescarte('');
    setMensaje(null);
  };

  const abrirDescarte = (pa) => {
    setSeleccionadaId(pa.id);
    setModoAccion('descartar');
    setFormConfirmacion(null);
    setMotivoDescarte('');
    setMensaje(null);
  };

  const manejarPasarATriaje = async (pa) => {
    setMensaje(null);
    setOcupadoId(pa.id);
    try {
      await pasarPreAlertaATriaje(pa.id);
      setMensaje({
        tipo: 'ok',
        texto: `${pa.codigo || `PRE-${pa.id}`} pasó a estado En triaje.`,
      });
    } catch (err) {
      setMensaje({
        tipo: 'error',
        texto: err?.message || 'No se pudo pasar la pre-alerta a triaje.',
      });
    } finally {
      setOcupadoId(null);
    }
  };

  const manejarEliminar = async (pa) => {
    const cod = pa.codigo || `PRE-${pa.id}`;
    if (!window.confirm(`¿Eliminar definitivamente ${cod}? Esta acción no se puede deshacer.`)) return;
    setMensaje(null);
    setOcupadoId(pa.id);
    try {
      await eliminarPreAlerta(pa.id);
      setModoAccion(null);
      setSeleccionadaId(null);
      setMensaje({ tipo: 'ok', texto: `${cod} eliminada definitivamente.` });
    } catch (err) {
      setMensaje({ tipo: 'error', texto: err?.message || 'No se pudo eliminar la pre-alerta.' });
    } finally {
      setOcupadoId(null);
    }
  };

  const manejarDescartar = async (e) => {
    e.preventDefault();
    if (!seleccionada) return;
    setMensaje(null);
    setOcupadoId(seleccionada.id);
    try {
      await descartarPreAlerta(seleccionada.id, motivoDescarte);
      setModoAccion(null);
      setMotivoDescarte('');
      setMensaje({
        tipo: 'ok',
        texto: `${seleccionada.codigo || `PRE-${seleccionada.id}`} marcada como descartada.`,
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

  const alternarVulnerable = (clave) => {
    setFormConfirmacion((prev) => {
      if (!prev) return prev;
      const existe = prev.vulnerables.includes(clave);
      return {
        ...prev,
        vulnerables: existe ? prev.vulnerables.filter((v) => v !== clave) : [...prev.vulnerables, clave],
      };
    });
  };

  const manejarConfirmar = async (e) => {
    e.preventDefault();
    if (!seleccionada || !formConfirmacion) return;
    setMensaje(null);
    setOcupadoId(seleccionada.id);
    try {
      const { reporte } = await confirmarPreAlertaComoReporte(seleccionada, formConfirmacion, usuario);
      await recargar();
      const cod = reporte?.codigo ? ` (${reporte.codigo})` : '';
      setModoAccion(null);
      setFormConfirmacion(null);
      setMensaje({
        tipo: 'ok',
        texto: `Pre-alerta ${seleccionada.codigo || `PRE-${seleccionada.id}`} confirmada como reporte oficial${cod}.`,
      });
    } catch (err) {
      setMensaje({
        tipo: 'error',
        texto: err?.message || 'No se pudo confirmar como reporte oficial.',
      });
    } finally {
      setOcupadoId(null);
    }
  };

  return (
    <div className="min-h-dvh bg-humo text-pizarra">
      <header className="sticky top-0 z-20 bg-pizarra text-humo shadow">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          <LogoPAS tamano={34} />
          <NombrePAS subtitulo={false} />
          <span className="rounded-lg bg-purple-900/80 px-2.5 py-1 text-xs font-extrabold uppercase tracking-wider text-purple-200">
            Bandeja de Pre-alertas
          </span>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <span className="hidden text-xs text-slate-300 sm:inline">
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
              className="rounded-xl bg-cian px-3.5 py-2 text-xs font-extrabold text-white sm:text-sm"
            >
              ← Dashboard
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <div>
            <h1 className="text-xl font-black">Pre-alertas ciudadanas (Telegram)</h1>
            <p className="text-sm text-slate-600">
              No son alertas confirmadas ni disparan despacho automático. Revísalas, pásalas a triaje, descártalas o conviértelas en reporte oficial.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              ['todas', `Todas (${preAlertas.length})`],
              [
                'pendiente_revision',
                `Pendientes (${preAlertas.filter((p) => p.estado === 'pendiente_revision').length})`,
              ],
              ['en_triaje', `En triaje (${preAlertas.filter((p) => p.estado === 'en_triaje').length})`],
            ].map(([clave, etiqueta]) => (
              <button
                key={clave}
                type="button"
                onClick={() => setFiltroEstado(clave)}
                className={`min-h-[36px] rounded-xl px-3 text-xs font-extrabold transition ${
                  filtroEstado === clave
                    ? 'bg-purple-700 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {etiqueta}
              </button>
            ))}
          </div>
        </div>

        {mensaje && (
          <div
            className={`rounded-2xl p-3.5 text-sm font-bold shadow-xs ${
              mensaje.tipo === 'ok'
                ? 'bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200'
                : 'bg-red-50 text-red-900 ring-1 ring-red-200'
            }`}
          >
            {mensaje.texto}
          </div>
        )}

        {listaFiltrada.length === 0 ? (
          <div className="rounded-2xl bg-white p-8 text-center text-sm text-slate-600 shadow-sm ring-1 ring-slate-200">
            No hay pre-alertas en este estado por revisar.
          </div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-12">
            <section className="space-y-2.5 lg:col-span-5">
              {listaFiltrada.map((pa) => {
                const activa = seleccionada?.id === pa.id;
                return (
                  <button
                    key={pa.id}
                    type="button"
                    onClick={() => seleccionarCaso(pa)}
                    className={`w-full rounded-2xl p-4 text-left transition ring-1 ${
                      activa
                        ? 'bg-purple-50 ring-2 ring-purple-600 shadow'
                        : 'bg-white ring-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-purple-700 px-2.5 py-0.5 text-[11px] font-extrabold text-white">
                        {ETIQUETA_ESTADO_PRE_ALERTA[pa.estado] || pa.estado}
                      </span>
                      <span className="text-xs font-black text-slate-700">
                        {pa.codigo || `PRE-${pa.id}`}
                      </span>
                    </div>

                    <div className="mt-2 text-base font-black text-pizarra">
                      {pa.canton} · {pa.sector}
                    </div>
                    {pa.referencia && (
                      <div className="text-xs text-slate-600">Ref.: {pa.referencia}</div>
                    )}
                    {pa.relato && (
                      <p className="mt-1.5 line-clamp-2 text-xs italic text-slate-700">“{pa.relato}”</p>
                    )}

                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-bold text-slate-600">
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
            </section>

            <section className="lg:col-span-7">
              {seleccionada && (
                <article className="space-y-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-purple-700 px-3 py-1 text-xs font-extrabold text-white">
                          {ETIQUETA_ESTADO_PRE_ALERTA[seleccionada.estado] || seleccionada.estado}
                        </span>
                        <span className="text-sm font-black text-slate-800">
                          {seleccionada.codigo || `PRE-${seleccionada.id}`}
                        </span>
                      </div>
                      <h2 className="mt-2 text-xl font-black text-pizarra">
                        {seleccionada.canton} — {seleccionada.sector}
                      </h2>
                      {seleccionada.referencia && (
                        <p className="text-sm text-slate-600">Referencia: {seleccionada.referencia}</p>
                      )}
                      <p className="mt-1 text-xs text-slate-500">
                        Coordenadas: {Number(seleccionada.lat).toFixed(5)}, {Number(seleccionada.lon).toFixed(5)}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {seleccionada.estado === 'pendiente_revision' && (
                        <button
                          type="button"
                          disabled={ocupadoId === seleccionada.id}
                          onClick={() => manejarPasarATriaje(seleccionada)}
                          className="min-h-[38px] rounded-xl bg-sky-600 px-3.5 text-xs font-extrabold text-white hover:bg-sky-700 disabled:opacity-50"
                        >
                          {ocupadoId === seleccionada.id ? 'Guardando…' : 'Pasar a triaje'}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={ocupadoId === seleccionada.id}
                        onClick={() => abrirConfirmacion(seleccionada)}
                        className="min-h-[38px] rounded-xl bg-emerald-600 px-3.5 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        Confirmar → Reporte oficial
                      </button>
                      <button
                        type="button"
                        disabled={ocupadoId === seleccionada.id}
                        onClick={() => abrirDescarte(seleccionada)}
                        className="min-h-[38px] rounded-xl bg-red-50 px-3.5 text-xs font-extrabold text-red-700 hover:bg-red-100 disabled:opacity-50"
                      >
                        Descartar
                      </button>
                      {seleccionada.estado !== 'confirmada' && (
                        <button
                          type="button"
                          disabled={ocupadoId === seleccionada.id}
                          onClick={() => manejarEliminar(seleccionada)}
                          className="min-h-[38px] rounded-xl bg-slate-800 px-3.5 text-xs font-extrabold text-white hover:bg-black disabled:opacity-50"
                        >
                          🗑 Eliminar
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid gap-3 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-2">
                    <div>
                      <span className="block text-xs font-bold uppercase text-slate-500">Contacto / Telegram</span>
                      <span className="font-semibold text-slate-800">
                        {seleccionada.contacto || seleccionada.telegram_usuario || 'No indicado'}
                        {seleccionada.telefono ? ` · ${seleccionada.telefono}` : ''}
                      </span>
                    </div>
                    <div>
                      <span className="block text-xs font-bold uppercase text-slate-500">Personas estimadas</span>
                      <span className="font-semibold text-slate-800">
                        {seleccionada.personas_estimadas ?? 'No indicado'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-xs font-bold uppercase text-slate-500">Nivel de agua estimado</span>
                      <span className="font-semibold text-slate-800">
                        {seleccionada.nivel_agua_estimado
                          ? ETIQUETA_AGUA[seleccionada.nivel_agua_estimado] || seleccionada.nivel_agua_estimado
                          : 'No indicado'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-xs font-bold uppercase text-slate-500">Prioridad sugerida</span>
                      <span className="font-semibold text-slate-800">
                        {seleccionada.prioridad_sugerida
                          ? META_PRIORIDAD[seleccionada.prioridad_sugerida]?.etiqueta || seleccionada.prioridad_sugerida
                          : 'No indicada'}
                      </span>
                    </div>
                  </div>

                  <div className="grid gap-3 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-2">
                    {[
                      ['Nombres', seleccionada.nombres],
                      ['Cédula', seleccionada.cedula],
                      ['Tipo de lugar', TIPO_INMUEBLE[seleccionada.tipo_inmueble] || seleccionada.tipo_inmueble],
                      [
                        'Estado de vivienda',
                        seleccionada.estado_vivienda_estimado
                          ? ETIQUETA_VIVIENDA[seleccionada.estado_vivienda_estimado] || seleccionada.estado_vivienda_estimado
                          : null,
                      ],
                      ['Mascotas', seleccionada.tiene_mascotas == null ? null : seleccionada.tiene_mascotas ? 'Sí' : 'No'],
                      [
                        'Grupos vulnerables',
                        Array.isArray(seleccionada.vulnerables_estimados) && seleccionada.vulnerables_estimados.length
                          ? seleccionada.vulnerables_estimados.map((v) => ETIQUETA_VULNERABLE[v] || v).join(', ')
                          : seleccionada.tiene_vulnerables
                            ? 'Sí'
                            : 'No',
                      ],
                    ].map(([etq, val]) => (
                      <div key={etq}>
                        <span className="block text-xs font-bold uppercase text-slate-500">{etq}</span>
                        <span className="font-semibold text-slate-800">{val || 'No indicado'}</span>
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
                      <h3 className="text-xs font-bold uppercase text-slate-500">Relato ciudadano</h3>
                      <p className="mt-1 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm italic text-slate-800">
                        “{seleccionada.relato}”
                      </p>
                    </div>
                  )}

                  <div>
                    <h3 className="text-xs font-bold uppercase text-slate-500">Evidencia</h3>
                    {seleccionada.photo_file_id || seleccionada.video_file_id || !('photo_file_id' in seleccionada) ? (
                      <button
                        type="button"
                        onClick={() => setEvidenciaDe(seleccionada)}
                        className="mt-1.5 inline-flex min-h-[38px] items-center gap-2 rounded-xl bg-purple-50 px-3.5 text-sm font-extrabold text-purple-800 ring-1 ring-purple-200 hover:bg-purple-100"
                      >
                        {seleccionada.video_file_id ? '🎥 Ver video de evidencia' : '📷 Ver evidencia'}
                      </button>
                    ) : (
                      <p className="mt-1 text-sm text-slate-600">Sin evidencia adjunta.</p>
                    )}
                  </div>

                  {modoAccion === 'descartar' && (
                    <form
                      onSubmit={manejarDescartar}
                      className="space-y-3 rounded-2xl border border-red-200 bg-red-50/60 p-4"
                    >
                      <h3 className="text-sm font-black text-red-900">Descartar pre-alerta</h3>
                      <div>
                        <label className="block text-xs font-bold text-red-900">
                          Motivo del descarte (mínimo 3 caracteres) *
                        </label>
                        <input
                          required
                          minLength={3}
                          value={motivoDescarte}
                          onChange={(e) => setMotivoDescarte(e.target.value)}
                          placeholder="Ej. Duplicada con otro reporte del sector o sin acumulación de agua"
                          className="mt-1 w-full rounded-xl border border-red-300 bg-white px-3 py-2 text-sm text-pizarra"
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setModoAccion(null)}
                          className="rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-slate-700 ring-1 ring-slate-300"
                        >
                          Cancelar
                        </button>
                        <button
                          type="submit"
                          disabled={ocupadoId === seleccionada.id}
                          className="rounded-xl bg-red-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-red-700"
                        >
                          {ocupadoId === seleccionada.id ? 'Descartando…' : 'Confirmar descarte'}
                        </button>
                      </div>
                    </form>
                  )}

                  {modoAccion === 'confirmar' && formConfirmacion && (
                    <form
                      onSubmit={manejarConfirmar}
                      className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4"
                    >
                      <h3 className="text-sm font-black text-emerald-950">
                        Validar y emitir reporte oficial en PAS
                      </h3>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block text-xs font-bold text-slate-700">Cantón *</label>
                          <select
                            value={formConfirmacion.canton}
                            onChange={(e) =>
                              setFormConfirmacion((f) => ({ ...f, canton: e.target.value }))
                            }
                            className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                          >
                            {CANTONES_LISTA.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700">Sector *</label>
                          <input
                            required
                            value={formConfirmacion.sector}
                            onChange={(e) =>
                              setFormConfirmacion((f) => ({ ...f, sector: e.target.value }))
                            }
                            className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700">Contacto *</label>
                          <input
                            required
                            value={formConfirmacion.contacto}
                            onChange={(e) =>
                              setFormConfirmacion((f) => ({ ...f, contacto: e.target.value }))
                            }
                            className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700">Teléfono *</label>
                          <input
                            required
                            value={formConfirmacion.telefono}
                            onChange={(e) =>
                              setFormConfirmacion((f) => ({ ...f, telefono: e.target.value }))
                            }
                            className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700">Personas afectadas *</label>
                          <input
                            required
                            type="number"
                            min="1"
                            value={formConfirmacion.personas}
                            onChange={(e) =>
                              setFormConfirmacion((f) => ({ ...f, personas: e.target.value }))
                            }
                            className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700">Prioridad *</label>
                          <select
                            value={formConfirmacion.prioridad}
                            onChange={(e) =>
                              setFormConfirmacion((f) => ({ ...f, prioridad: e.target.value }))
                            }
                            className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                          >
                            <option value="rojo">Crítico (Rojo)</option>
                            <option value="amarillo">Urgente (Amarillo)</option>
                            <option value="verde">Preventivo (Verde)</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700">Nivel de agua *</label>
                          <select
                            value={formConfirmacion.nivel_agua}
                            onChange={(e) =>
                              setFormConfirmacion((f) => ({ ...f, nivel_agua: e.target.value }))
                            }
                            className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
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
                            value={formConfirmacion.estado_vivienda}
                            onChange={(e) =>
                              setFormConfirmacion((f) => ({ ...f, estado_vivienda: e.target.value }))
                            }
                            className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                          >
                            {Object.entries(ETIQUETA_VIVIENDA).map(([k, lbl]) => (
                              <option key={k} value={k}>
                                {lbl}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <label className="flex cursor-pointer items-center gap-2 text-xs font-extrabold text-red-700">
                        <input
                          type="checkbox"
                          checked={formConfirmacion.personas_atrapadas}
                          onChange={(e) =>
                            setFormConfirmacion((f) => ({
                              ...f,
                              personas_atrapadas: e.target.checked,
                            }))
                          }
                          className="h-4 w-4 accent-red-600"
                        />
                        Personas atrapadas confirmadas
                      </label>

                      <div>
                        <span className="block text-xs font-bold text-slate-700">Grupos vulnerables</span>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {VULNERABLES_OPCIONES.map((v) => {
                            const activo = formConfirmacion.vulnerables.includes(v);
                            return (
                              <button
                                key={v}
                                type="button"
                                onClick={() => alternarVulnerable(v)}
                                className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
                                  activo
                                    ? 'bg-cian text-white'
                                    : 'bg-white text-slate-700 ring-1 ring-slate-300'
                                }`}
                              >
                                {ETIQUETA_VULNERABLE[v]}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex justify-end gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => setModoAccion(null)}
                          className="rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-slate-700 ring-1 ring-slate-300"
                        >
                          Cancelar
                        </button>
                        <button
                          type="submit"
                          disabled={ocupadoId === seleccionada.id}
                          className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700"
                        >
                          {ocupadoId === seleccionada.id ? 'Emitiendo…' : 'Emitir reporte oficial'}
                        </button>
                      </div>
                    </form>
                  )}
                </article>
              )}
            </section>
          </div>
        )}
      </main>

      {evidenciaDe && <ModalEvidencia pa={evidenciaDe} onCerrar={() => setEvidenciaDe(null)} />}
    </div>
  );
}