import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LogoPAS, NombrePAS, InsigniaPrioridad } from '../components/Marca.jsx';
import MiniMapa from '../components/MiniMapa.jsx';
import { calcularPrioridadPAS, META_PRIORIDAD } from '../lib/prioridad.js';
import {
  crearReporte,
  editarReporte,
  edicionesRestantes,
  ETIQUETA_VULNERABLE,
  etiquetaReporte,
  MAX_VIDEO_BYTES,
  puedeEditar,
  solicitarEdicion,
  urlFoto,
  urlVideo,
} from '../lib/reportes.js';
import { CANTONES_OPCIONES, CANTON_POR_DEFECTO } from '../lib/cantones.js';
import { obtenerParroquiasCanton, PARROQUIAS_GUAYAQUIL_LISTA } from '../lib/parroquiasGuayaquil.js';
import { comprimirImagen, formatoKB } from '../lib/imagen.js';
import { useAuth } from '../lib/auth.js';

const OPC_AGUA = [
  ['patio_calle', 'Patio / calle', '< 20 cm'],
  ['dentro_vivienda', 'Dentro de la vivienda', '20 cm – 1 m'],
  ['mayor_1m', 'Inundación severa', '> 1 m'],
];
const OPC_VIVIENDA = [
  ['sin_dano', 'Sin daño estructural', ''],
  ['dano_parcial', 'Daño parcial / enseres perdidos', ''],
  ['colapso', 'Colapso / pérdida total', ''],
];

const INICIAL = {
  canton: CANTON_POR_DEFECTO,
  parroquia: '',
  sector: '',
  contacto: '',
  telefono: '',
  personas: 1,
  nivelAgua: 'patio_calle',
  estadoVivienda: 'sin_dano',
  personasAtrapadas: false,
  vulnerables: [],
  observaciones: '',
};

function extraerParroquiaYSector(sectorGuardado = '') {
  const texto = String(sectorGuardado || '').trim();
  if (!texto) return { parroquia: '', sector: '' };
  const sep = texto.indexOf(' · ');
  if (sep > 0) {
    const posibleParroquia = texto.slice(0, sep).trim();
    if (PARROQUIAS_GUAYAQUIL_LISTA.includes(posibleParroquia)) {
      return { parroquia: posibleParroquia, sector: texto.slice(sep + 3).trim() };
    }
  }
  return { parroquia: '', sector: texto };
}

function Opcion({ activo, onClick, titulo, sub, color = '#0284C7' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activo}
      className="min-h-[60px] rounded-xl border-2 px-4 py-3 text-left transition active:scale-[0.99] focus:outline-none focus-visible:ring-4 focus-visible:ring-cyan-300"
      style={{
        borderColor: activo ? color : '#CBD5E1',
        background: activo ? color : '#fff',
        color: activo ? '#fff' : '#0F172A',
      }}
    >
      <div className="text-base font-extrabold leading-tight">{titulo}</div>
      {sub && <div className={`text-sm ${activo ? 'text-white/90' : 'text-slate-500'}`}>{sub}</div>}
    </button>
  );
}

export default function Reportar() {
  const { usuario } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const reporteEdicion = loc.state?.reporte || null;
  const esEdicion = Boolean(reporteEdicion);

  const [f, setF] = useState(() => {
    if (!reporteEdicion) return INICIAL;
    const { parroquia, sector } = extraerParroquiaYSector(reporteEdicion.sector);
    return {
      canton: reporteEdicion.canton || CANTON_POR_DEFECTO,
      parroquia: reporteEdicion.parroquia || parroquia,
      sector,
      contacto: reporteEdicion.contacto || '',
      telefono: reporteEdicion.telefono || '',
      personas: reporteEdicion.personas ?? 1,
      nivelAgua: reporteEdicion.nivelAgua || 'patio_calle',
      estadoVivienda: reporteEdicion.estadoVivienda || 'sin_dano',
      personasAtrapadas: reporteEdicion.personasAtrapadas === true,
      vulnerables: reporteEdicion.vulnerables || [],
      observaciones: reporteEdicion.observaciones || '',
    };
  });
  const [pos, setPos] = useState(() =>
    reporteEdicion && typeof reporteEdicion.lat === 'number' && typeof reporteEdicion.lon === 'number'
      ? [reporteEdicion.lat, reporteEdicion.lon]
      : null
  );
  const [gpsMsg, setGpsMsg] = useState('');
  const [foto, setFoto] = useState(null); // { dataUrl, bytes, original }
  const [fotoExistenteUrl, setFotoExistenteUrl] = useState(null);
  const [fotoMsg, setFotoMsg] = useState('');
  const [video, setVideo] = useState(null); // { file, url, tamanoMB }
  const [videoExistenteUrl, setVideoExistenteUrl] = useState(null);
  const [videoMsg, setVideoMsg] = useState('');
  const [errores, setErrores] = useState({});
  const [enviando, setEnviando] = useState(false);
  const [guardado, setGuardado] = useState(null);

  // Solicitud de permiso cuando está bloqueado o sin cupo (operador)
  const [motivoSolicitud, setMotivoSolicitud] = useState('');
  const [estadoSolicitud, setEstadoSolicitud] = useState(null);

  useEffect(() => {
    let activo = true;
    if (!reporteEdicion) return () => { activo = false; };
    urlFoto(reporteEdicion).then((u) => {
      if (activo && u) setFotoExistenteUrl(u);
    });
    urlVideo(reporteEdicion).then((u) => {
      if (activo && u) setVideoExistenteUrl(u);
    });
    return () => { activo = false; };
  }, [reporteEdicion]);

  useEffect(() => {
    return () => {
      if (video?.url) URL.revokeObjectURL(video.url);
    };
  }, [video]);

  const set = (k, v) => {
    setF((p) => ({ ...p, [k]: v }));
    setErrores((e) => ({ ...e, [k]: undefined }));
  };

  const parroquiasCanton = useMemo(() => obtenerParroquiasCanton(f.canton), [f.canton]);
  const tieneCatalogoParroquias =
    parroquiasCanton.urbanas.length > 0 || parroquiasCanton.rurales.length > 0;

  const prioridad = useMemo(
    () => calcularPrioridadPAS({ ...f, tieneVulnerables: f.vulnerables.length > 0 }),
    [f]
  );
  const meta = META_PRIORIDAD[prioridad];

  const bloqueadoPorCupo = esEdicion && !puedeEditar(reporteEdicion, usuario);
  const restantes = reporteEdicion ? edicionesRestantes(reporteEdicion) : 3;

  const alternarVulnerable = (k) =>
    set('vulnerables', f.vulnerables.includes(k) ? f.vulnerables.filter((x) => x !== k) : [...f.vulnerables, k]);

  const obtenerGPS = () => {
    if (!navigator.geolocation) {
      setGpsMsg('Tu dispositivo no permite geolocalización. Toca el mapa para marcar el punto.');
      return;
    }
    setGpsMsg('Buscando señal GPS…');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setPos([p.coords.latitude, p.coords.longitude]);
        setGpsMsg(`Ubicación obtenida (±${Math.round(p.coords.accuracy)} m)`);
        setErrores((e) => ({ ...e, pos: undefined }));
      },
      () => setGpsMsg('No se pudo obtener el GPS. Toca el mini-mapa para marcar la ubicación.'),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 }
    );
  };

  const elegirEnMapa = (p) => {
    setPos(p);
    setGpsMsg('Ubicación marcada en el mapa');
    setErrores((e) => ({ ...e, pos: undefined }));
  };

  const onFoto = async (e) => {
    const a = e.target.files?.[0];
    if (!a) return;
    setFotoMsg('Comprimiendo…');
    try {
      const r = await comprimirImagen(a);
      setFoto(r);
      setFotoMsg(`${formatoKB(r.original)} → ${formatoKB(r.bytes)}`);
    } catch {
      setFotoMsg('No se pudo procesar la imagen. Intenta con otra.');
    }
  };

  const onVideo = (e) => {
    const a = e.target.files?.[0];
    if (!a) return;
    if (!a.type.startsWith('video/')) {
      setVideoMsg('Selecciona un archivo de video válido.');
      return;
    }
    if (a.size > MAX_VIDEO_BYTES) {
      setVideoMsg(`El video supera el límite de ${Math.round(MAX_VIDEO_BYTES / (1024 * 1024))} MB.`);
      return;
    }
    if (video?.url) URL.revokeObjectURL(video.url);
    const url = URL.createObjectURL(a);
    const tamanoMB = (a.size / (1024 * 1024)).toFixed(1);
    setVideo({ file: a, url, tamanoMB });
    setVideoMsg(`${a.name} (${tamanoMB} MB)`);
  };

  const quitarVideo = () => {
    if (video?.url) URL.revokeObjectURL(video.url);
    setVideo(null);
    setVideoMsg('');
  };

  const validar = () => {
    const er = {};
    if (!f.canton) er.canton = 'Selecciona el cantón.';
    if (tieneCatalogoParroquias && !f.parroquia) er.parroquia = 'Selecciona la parroquia.';
    if (!f.sector.trim()) er.sector = 'Indica el sector, barrio o cooperativa.';
    if (!pos) er.pos = 'Obtén tu ubicación o márcala en el mapa.';
    if (!f.contacto.trim()) er.contacto = 'Escribe el nombre de contacto.';
    if (!/^[0-9+\s-]{7,15}$/.test(f.telefono.trim())) er.telefono = 'Teléfono no válido.';
    if (!(Number(f.personas) >= 1)) er.personas = 'Mínimo 1 persona.';
    return er;
  };

  const guardar = async (e) => {
    e.preventDefault();
    if (enviando) return;
    if (bloqueadoPorCupo) {
      setErrores({ form: 'Este reporte alcanzó el límite de ediciones. Solicita permiso a un administrador.' });
      return;
    }
    const er = validar();
    setErrores(er);
    if (Object.keys(er).length) {
      document.querySelector('[data-error="true"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const parroquiaLimpia = f.parroquia ? f.parroquia.trim() : null;
    const sectorLimpio = f.sector.trim();
    const sectorCompleto = parroquiaLimpia ? `${parroquiaLimpia} · ${sectorLimpio}` : sectorLimpio;

    const payload = {
      canton: f.canton,
      parroquia: parroquiaLimpia,
      sector: sectorCompleto,
      lat: pos[0],
      lon: pos[1],
      contacto: f.contacto.trim(),
      telefono: f.telefono.trim(),
      personas: Number(f.personas),
      nivelAgua: f.nivelAgua,
      estadoVivienda: f.estadoVivienda,
      personasAtrapadas: f.personasAtrapadas,
      vulnerables: f.vulnerables,
      observaciones: f.observaciones.trim().slice(0, 500),
    };

    setEnviando(true);
    try {
      if (esEdicion) {
        const res = await editarReporte(usuario, reporteEdicion, payload);
        if (!res?.ok) {
          setErrores({ form: res?.error || 'No se pudo guardar la edición.' });
          return;
        }
        setGuardado({
          ...reporteEdicion,
          ...payload,
          prioridad,
          sincronizado: res.estado === 'sincronizado',
          esEdicion: true,
        });
      } else {
        const res = await crearReporte(usuario, payload, {
          foto: foto ? { dataUrl: foto.dataUrl } : null,
          video,
        });
        if (!res?.ok) {
          setErrores({ form: res?.error || 'No se pudo guardar el reporte.' });
          return;
        }
        setGuardado({
          ...(res.reporte || {}),
          ...payload,
          prioridad,
          sincronizado: res.estado === 'sincronizado',
          esEdicion: false,
        });
      }
    } finally {
      setEnviando(false);
    }
  };

  const enviarSolicitud = async (e) => {
    e.preventDefault();
    if (!reporteEdicion || enviando) return;
    setEnviando(true);
    setEstadoSolicitud(null);
    try {
      const res = await solicitarEdicion(reporteEdicion.id, motivoSolicitud);
      if (res?.ok) {
        setEstadoSolicitud({ ok: true, msg: 'Solicitud enviada al administrador.' });
        setMotivoSolicitud('');
      } else {
        setEstadoSolicitud({ ok: false, msg: res?.error || 'No se pudo enviar la solicitud.' });
      }
    } finally {
      setEnviando(false);
    }
  };

  const nuevo = () => {
    setF(INICIAL);
    setPos(null);
    setFoto(null);
    setFotoExistenteUrl(null);
    setFotoMsg('');
    quitarVideo();
    setVideoExistenteUrl(null);
    setGpsMsg('');
    setErrores({});
    setGuardado(null);
    if (esEdicion) nav('/reportar', { replace: true, state: null });
  };

  const ErrorCampo = ({ k }) =>
    errores[k] ? (
      <p data-error="true" role="alert" className="mt-1 text-sm font-bold text-critico">
        {errores[k]}
      </p>
    ) : null;

  const cabecera = (
    <header className="sticky top-0 z-[1100] flex items-center gap-3 bg-pizarra px-4 py-3 text-humo shadow-lg">
      <LogoPAS tamano={36} />
      <div className="min-w-0 flex-1">
        <NombrePAS subtitulo={false} />
      </div>
      <div className="hidden text-xs font-bold uppercase tracking-widest text-cian-claro sm:block">
        {esEdicion ? 'Edición de reporte' : 'Levantamiento en campo'}
      </div>
      <Link to="/dashboard" className="rounded-xl bg-white/10 px-4 py-2.5 text-sm font-bold hover:bg-white/20">
        ← Dashboard
      </Link>
    </header>
  );

  if (guardado) {
    const m = META_PRIORIDAD[guardado.prioridad] || META_PRIORIDAD.verde;
    return (
      <div className="min-h-full bg-humo">
        {cabecera}
        <main className="mx-auto max-w-lg p-5">
          <div className="rounded-2xl bg-white p-6 text-center shadow-lg ring-1 ring-slate-200">
            <div
              className="mx-auto flex h-20 w-20 items-center justify-center rounded-full text-4xl text-white"
              style={{ background: m.color }}
            >
              ✓
            </div>
            <h1 className="mt-4 text-2xl font-black">
              {guardado.esEdicion ? 'Cambios guardados' : 'Reporte registrado'}
            </h1>
            <p className="mt-1 text-slate-600">
              Código <b>{etiquetaReporte(guardado)}</b>
            </p>
            <div className="mt-4">
              <InsigniaPrioridad prioridad={guardado.prioridad} grande />
            </div>
            <p className="mt-2 font-semibold" style={{ color: m.color }}>
              {m.nombre} · {m.detalle}
            </p>
            <p className="mt-4 rounded-xl bg-slate-100 p-3 text-sm text-slate-700">
              {guardado.sincronizado
                ? 'El registro quedó sincronizado en el servidor.'
                : 'Sin conexión: quedó guardado en este dispositivo y se sincronizará al recuperar la señal.'}
            </p>
            <div className="mt-5 grid gap-3">
              <button type="button" onClick={nuevo} className="btn-primario">
                Registrar otro reporte
              </button>
              <Link to="/dashboard" className="btn-claro">
                Volver al dashboard
              </Link>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-full bg-humo pb-40">
      {cabecera}
      <form onSubmit={guardar} noValidate className="mx-auto max-w-2xl space-y-6 p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h1 className="text-2xl font-black">
              {esEdicion ? `Editar ${etiquetaReporte(reporteEdicion)}` : 'Triaje rápido de afectación'}
            </h1>
            <p className="text-slate-600">
              {esEdicion
                ? usuario?.rol === 'admin'
                  ? 'Modo administrador: sin límite de ediciones.'
                  : `Ediciones restantes: ${restantes} de ${reporteEdicion?.edicionesPermitidas ?? 3}.`
                : 'Menos de 2 minutos. Los campos con * son obligatorios.'}
            </p>
          </div>
        </div>

        {bloqueadoPorCupo && (
          <section className="space-y-3 rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 text-slate-900">
            <h2 className="text-base font-black text-amber-950">
              Edición bloqueada (límite de ediciones alcanzado)
            </h2>
            {reporteEdicion?.solicitudEdicion ? (
              <p className="text-sm text-amber-900">
                Ya existe una solicitud pendiente de revisión por parte de un administrador.
              </p>
            ) : (
              <div className="space-y-2">
                <label htmlFor="motivo-solicitud" className="block text-sm font-bold text-amber-950">
                  Motivo para solicitar 1 edición adicional (5 a 500 caracteres)
                </label>
                <textarea
                  id="motivo-solicitud"
                  rows={2}
                  maxLength={500}
                  value={motivoSolicitud}
                  onChange={(e) => setMotivoSolicitud(e.target.value)}
                  placeholder="Explica brevemente por qué necesitas editar este reporte..."
                  className="campo bg-white"
                />
                <button
                  type="button"
                  disabled={enviando}
                  onClick={enviarSolicitud}
                  className="btn-primario !min-h-[44px] !text-sm"
                >
                  Solicitar permiso de edición
                </button>
              </div>
            )}
            {estadoSolicitud && (
              <p
                role="status"
                className={`text-sm font-bold ${estadoSolicitud.ok ? 'text-emerald-800' : 'text-critico'}`}
              >
                {estadoSolicitud.msg}
              </p>
            )}
          </section>
        )}

        {errores.form && (
          <div data-error="true" role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-bold text-critico ring-1 ring-red-200">
            {errores.form}
          </div>
        )}

        {/* Ubicación administrativa */}
        <section className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <h2 className="text-lg font-black">1 · ¿Dónde?</h2>
          <div>
            <label htmlFor="canton" className="etiqueta">Cantón *</label>
            <select
              id="canton"
              className="campo"
              value={f.canton}
              disabled={bloqueadoPorCupo}
              onChange={(e) => {
                set('canton', e.target.value);
                set('parroquia', '');
              }}
            >
              <option value="">Selecciona…</option>
              {CANTONES_OPCIONES.map((c) => (
                <option key={c.nombre} value={c.nombre} disabled={!c.habilitado}>
                  {c.habilitado ? c.nombre : `${c.nombre} (Próximamente)`}
                </option>
              ))}
            </select>
            <ErrorCampo k="canton" />
          </div>

          {tieneCatalogoParroquias && (
            <div>
              <label htmlFor="parroquia" className="etiqueta">Parroquia *</label>
              <select
                id="parroquia"
                className="campo"
                value={f.parroquia}
                disabled={bloqueadoPorCupo}
                onChange={(e) => set('parroquia', e.target.value)}
              >
                <option value="">Selecciona parroquia…</option>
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
              <ErrorCampo k="parroquia" />
            </div>
          )}

          <div>
            <label htmlFor="sector" className="etiqueta">Sector / Barrio / Cooperativa *</label>
            <input
              id="sector"
              className="campo"
              placeholder="Ej.: Mucho Lote 2, Guasmo Sur, Bastión Popular…"
              value={f.sector}
              disabled={bloqueadoPorCupo}
              onChange={(e) => set('sector', e.target.value)}
            />
            <ErrorCampo k="sector" />
          </div>
          <div>
            <span className="etiqueta">Ubicación GPS *</span>
            <button
              type="button"
              onClick={obtenerGPS}
              disabled={bloqueadoPorCupo}
              className="btn-primario w-full disabled:opacity-50"
            >
              📍 Obtener mi ubicación actual
            </button>
            {gpsMsg && <p className="mt-2 text-sm font-semibold text-slate-700" role="status">{gpsMsg}</p>}
            <p className="mb-2 mt-3 text-sm text-slate-600">O toca el mapa para marcar el punto exacto:</p>
            <MiniMapa posicion={pos} onElegir={elegirEnMapa} />
            {pos && <p className="mt-1 text-xs text-slate-500">Lat {pos[0].toFixed(5)} · Lon {pos[1].toFixed(5)}</p>}
            <ErrorCampo k="pos" />
          </div>
        </section>

        {/* Contacto */}
        <section className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <h2 className="text-lg font-black">2 · ¿Quién?</h2>
          <div>
            <label htmlFor="contacto" className="etiqueta">Nombre del contacto / jefe de familia *</label>
            <input
              id="contacto"
              className="campo"
              autoComplete="name"
              value={f.contacto}
              disabled={bloqueadoPorCupo}
              onChange={(e) => set('contacto', e.target.value)}
            />
            <ErrorCampo k="contacto" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="telefono" className="etiqueta">Teléfono *</label>
              <input
                id="telefono"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                className="campo"
                placeholder="09XXXXXXXX"
                value={f.telefono}
                disabled={bloqueadoPorCupo}
                onChange={(e) => set('telefono', e.target.value)}
              />
              <ErrorCampo k="telefono" />
            </div>
            <div>
              <label htmlFor="personas" className="etiqueta">Personas afectadas *</label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={bloqueadoPorCupo}
                  aria-label="Menos personas"
                  onClick={() => set('personas', Math.max(1, Number(f.personas) - 1))}
                  className="btn-claro !min-h-[48px] !w-14 !px-0 text-2xl disabled:opacity-50"
                >
                  −
                </button>
                <input
                  id="personas"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  disabled={bloqueadoPorCupo}
                  className="campo text-center text-xl font-black"
                  value={f.personas}
                  onChange={(e) => set('personas', e.target.value)}
                />
                <button
                  type="button"
                  disabled={bloqueadoPorCupo}
                  aria-label="Más personas"
                  onClick={() => set('personas', Number(f.personas) + 1)}
                  className="btn-claro !min-h-[48px] !w-14 !px-0 text-2xl disabled:opacity-50"
                >
                  +
                </button>
              </div>
              <ErrorCampo k="personas" />
            </div>
          </div>
        </section>

        {/* Nivel de afectación */}
        <section className="space-y-5 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <h2 className="text-lg font-black">3 · Nivel de afectación</h2>

          <div>
            <span className="etiqueta">Nivel del agua</span>
            <div className="grid gap-2">
              {OPC_AGUA.map(([v, t, s], i) => (
                <Opcion
                  key={v}
                  activo={f.nivelAgua === v}
                  onClick={() => !bloqueadoPorCupo && set('nivelAgua', v)}
                  titulo={t}
                  sub={s}
                  color={['#16A34A', '#D97706', '#DC2626'][i]}
                />
              ))}
            </div>
          </div>

          <div>
            <span className="etiqueta">Estado estructural</span>
            <div className="grid gap-2">
              {OPC_VIVIENDA.map(([v, t], i) => (
                <Opcion
                  key={v}
                  activo={f.estadoVivienda === v}
                  onClick={() => !bloqueadoPorCupo && set('estadoVivienda', v)}
                  titulo={t}
                  color={['#16A34A', '#D97706', '#DC2626'][i]}
                />
              ))}
            </div>
          </div>

          <label
            className={`flex min-h-[60px] cursor-pointer items-center gap-3 rounded-xl border-2 p-3 ${
              f.personasAtrapadas ? 'border-critico bg-red-50' : 'border-slate-300'
            }`}
          >
            <input
              type="checkbox"
              disabled={bloqueadoPorCupo}
              className="h-7 w-7 accent-red-600"
              checked={f.personasAtrapadas}
              onChange={(e) => set('personasAtrapadas', e.target.checked)}
            />
            <span className="text-base font-extrabold">
              Hay personas atrapadas{' '}
              <span className="block text-sm font-semibold text-slate-600">Prioridad ROJO automática</span>
            </span>
          </label>

          <div>
            <span className="etiqueta">Grupos vulnerables en el hogar</span>
            <div className="grid gap-2 sm:grid-cols-2">
              {Object.entries(ETIQUETA_VULNERABLE).map(([k, t]) => (
                <label
                  key={k}
                  className={`flex min-h-[56px] cursor-pointer items-center gap-3 rounded-xl border-2 p-3 ${
                    f.vulnerables.includes(k) ? 'border-cian bg-sky-50' : 'border-slate-300'
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={bloqueadoPorCupo}
                    className="h-6 w-6 accent-sky-600"
                    checked={f.vulnerables.includes(k)}
                    onChange={() => alternarVulnerable(k)}
                  />
                  <span className="text-base font-bold">{t}</span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="observaciones" className="etiqueta">
              Observaciones <span className="text-sm font-semibold text-slate-500">(opcional)</span>
            </label>
            <textarea
              id="observaciones"
              rows={3}
              maxLength={500}
              className="campo"
              placeholder="Resume lo más importante: accesos, riesgos, necesidades urgentes…"
              value={f.observaciones}
              disabled={bloqueadoPorCupo}
              onChange={(e) => set('observaciones', e.target.value)}
            />
            <p className="mt-1 text-right text-xs text-slate-500">{f.observaciones.length}/500</p>
          </div>
        </section>

        {/* Foto y video */}
        {!esEdicion && (
          <section className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
            <h2 className="text-lg font-black">
              4 · Evidencia fotográfica y de video <span className="text-sm font-semibold text-slate-500">(opcional)</span>
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="btn-claro w-full cursor-pointer">
                📷 Tomar o elegir foto
                <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={onFoto} />
              </label>
              <label className="btn-claro w-full cursor-pointer">
                🎥 Grabar o elegir video
                <input type="file" accept="video/*" capture="environment" className="sr-only" onChange={onVideo} />
              </label>
            </div>
            {fotoMsg && (
              <p className="text-sm font-semibold text-slate-700" role="status">
                Foto: {fotoMsg}
              </p>
            )}
            {foto && (
              <div className="relative">
                <img src={foto.dataUrl} alt="Vista previa de la evidencia" className="max-h-64 w-full rounded-xl object-cover" />
                <button
                  type="button"
                  onClick={() => {
                    setFoto(null);
                    setFotoMsg('');
                  }}
                  className="absolute right-2 top-2 rounded-lg bg-pizarra/90 px-3 py-2 text-sm font-bold text-white"
                >
                  Quitar
                </button>
              </div>
            )}
            {videoMsg && (
              <p className="text-sm font-semibold text-slate-700" role="status">
                Video: {videoMsg}
              </p>
            )}
            {video && (
              <div className="relative">
                <video src={video.url} controls className="max-h-64 w-full rounded-xl bg-black object-cover" />
                <button
                  type="button"
                  onClick={quitarVideo}
                  className="absolute right-2 top-2 rounded-lg bg-pizarra/90 px-3 py-2 text-sm font-bold text-white"
                >
                  Quitar video
                </button>
              </div>
            )}
          </section>
        )}

        {esEdicion && (fotoExistenteUrl || videoExistenteUrl) && (
          <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
            <h2 className="text-base font-black">Evidencia actual</h2>
            {fotoExistenteUrl && (
              <img src={fotoExistenteUrl} alt="Evidencia del reporte" className="max-h-64 w-full rounded-xl object-cover" />
            )}
            {videoExistenteUrl && (
              <video src={videoExistenteUrl} controls className="max-h-64 w-full rounded-xl bg-black object-cover" />
            )}
          </section>
        )}
      </form>

      {/* Indicador de prioridad en tiempo real + guardar */}
      <div
        className="fixed inset-x-0 bottom-0 z-[1200] border-t-4 bg-white p-3 shadow-[0_-8px_24px_rgba(0,0,0,.18)]"
        style={{ borderColor: meta.color }}
      >
        <div className="mx-auto flex max-w-2xl items-center gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-3" aria-live="polite">
            <div
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-2xl font-black text-white"
              style={{ background: meta.color }}
            >
              {prioridad === 'rojo' ? '!' : prioridad === 'amarillo' ? '▲' : '●'}
            </div>
            <div className="min-w-0 leading-tight">
              <div className="text-[11px] font-bold uppercase tracking-widest text-slate-500">Prioridad asignada</div>
              <div className="text-xl font-black" style={{ color: meta.color }}>{meta.etiqueta}</div>
              <div className="truncate text-xs text-slate-600">{meta.nombre} · {meta.detalle}</div>
            </div>
          </div>
          <button
            type="button"
            disabled={enviando || bloqueadoPorCupo}
            onClick={guardar}
            className="btn-primario !min-h-[56px] shrink-0 !px-6 text-lg disabled:opacity-50"
          >
            {enviando ? 'Guardando…' : esEdicion ? 'Guardar cambios' : 'Guardar reporte'}
          </button>
        </div>
      </div>
    </div>
  );
}

