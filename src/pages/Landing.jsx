import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import L from 'leaflet';
import { LogoPAS, NombrePAS } from '../components/Marca.jsx';
import Icono from '../components/Iconos.jsx';
import { MAPA_INICIAL } from '../lib/config.js';
import { obtenerParroquiasCanton, PARROQUIAS_POR_CANTON } from '../lib/parroquiasGuayaquil.js';
import {
  consultarPuntosSegurosPagina,
  esPuntoTemporal,
  ETIQUETA_TIPO_PUNTO,
  LIMITE_CONSULTA_BD,
  TIPOS_FIJOS,
  TIPOS_TEMPORALES,
  usePuntosSeguros,
} from '../lib/puntosSeguros.js';
import { useAuth } from '../lib/auth.js';

const BOT_PERSONAL_URL = 'https://t.me/pas_ecuador_bot';
const BOT_ENTORNO_URL = 'https://t.me/pas_ecuador_bot?start=entorno';
const CANAL_NOTICIAS_URL = 'https://t.me/pas_ecuador_bot'; // Reemplaza por tu canal/chat de noticias en Telegram

const TELEGRAM_ANDROID = 'https://play.google.com/store/apps/details?id=org.telegram.messenger';
const TELEGRAM_IOS = 'https://apps.apple.com/app/telegram-messenger/id686449807';
const TELEGRAM_WEB = 'https://telegram.org/apps';
const MANUAL_PDF = null;

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));

const irA = (id) => (e) => {
  e.preventDefault();
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
};

const SECCIONES = [
  ['mapa-puntos', 'Mapa y refugios'],
  ['jornadas', 'Comida y medicinas'],
  ['protocolos', 'Protocolos'],
  ['guia-manual', 'Guía y manual'],
  ['directorio', 'Directorio'],
];

const QUE_ES = [
  {
    emoji: '🛡️',
    titulo: 'Proteger',
    desc: 'Ubica refugios, centros de acopio y jornadas de comida y medicinas, y prepárate con los protocolos de autoprotección.',
    color: '#0284C7',
  },
  {
    emoji: '📣',
    titulo: 'Avisar',
    desc: 'Reporta afectaciones personales o del entorno por Telegram o plataforma para que los operadores actúen en territorio.',
    color: '#DC2626',
  },
  {
    emoji: '🤝',
    titulo: 'Socorrer',
    desc: 'Los equipos revisan cada reporte, priorizan la atención y difunden entregas de alimentos, medicinas y jornadas.',
    color: '#16A34A',
  },
];

const DIRECTORIO_EMERGENCIAS = [
  { id: 'ecu-911', nombre: 'ECU 911', canal: '911', telHref: 'tel:911', funcion: 'Emergencias 24 horas: ambulancias, policía, rescate y gestión de riesgos.', color: '#DC2626' },
  { id: 'policia-nacional', nombre: 'Policía Nacional', canal: '101', telHref: 'tel:101', funcion: 'Seguridad ciudadana y auxilio policial directo.', color: '#0284C7' },
  { id: 'bomberos-gye', nombre: 'Cuerpo de Bomberos de Guayaquil', canal: '102', telHref: 'tel:102', funcion: 'Incendios, rescate, materiales peligrosos y emergencias médicas prehospitalarias.', color: '#EA580C' },
  { id: 'cte', nombre: 'Comisión de Tránsito del Ecuador (CTE)', canal: '103', telHref: 'tel:103', funcion: 'Siniestros viales y control en vías/carreteras.', color: '#D97706' },
  { id: 'sngr-defensa-civil', nombre: 'Secretaría Nacional de Gestión de Riesgos / Defensa Civil', canal: '911', telHref: 'tel:911', funcion: 'Coordinación ante inundaciones, desastres naturales y alertas de riesgo.', color: '#B91C1C' },
  { id: 'segura-ep', nombre: 'Segura EP (Central / Atención)', canal: '(+593) 4-372-8660', telHref: 'tel:+59343728660', funcion: 'Empresa Pública Municipal para la Gestión de Riesgos y Control de Seguridad de Guayaquil.', color: '#0369A1' },
  { id: 'alcaldia-181', nombre: 'Alcaldía de Guayaquil — Línea 181', canal: '181 / WhatsApp 0980-181-181', telHref: 'tel:181', funcion: 'Reportes y trámites de servicios municipales 24/7 (no reemplaza al 911 en emergencias).', color: '#0F766E' },
];

const DIRECTORIO_SALUD_APOYO = [
  { id: 'msp', nombre: 'Ministerio de Salud Pública (MSP)', canal: '171', telHref: 'tel:171', funcion: 'Línea gratuita para citas médicas, información sanitaria y orientación en salud pública.', color: '#0284C7' },
  { id: 'cruz-roja', nombre: 'Cruz Roja Ecuatoriana', canal: '131 / 132', telHref: 'tel:131', funcion: 'Primeros auxilios, atención prehospitalaria, ambulancias y ayuda humanitaria.', color: '#DC2626' },
  { id: 'acnur', nombre: 'ACNUR Ecuador (Canal oficial)', canal: 'WhatsApp +593 23 42 01 20 · ayudaecuador@unhcr.org', telHref: null, funcion: 'Información y orientación gratuita para personas refugiadas y solicitantes de asilo.', color: '#1D4ED8' },
];

const SERVICIOS_BASICOS_GYE = [
  { id: 'cnel-ep', nombre: 'CNEL EP (Energía eléctrica)', canal: '1800-363532 / (04) 2412353', telHref: 'tel:1800363532', funcion: 'Reportes de cortes o fallas eléctricas.', color: '#D97706' },
  { id: 'interagua', nombre: 'Interagua (Agua potable y alcantarillado)', canal: '(04) 2241140 y 134', telHref: 'tel:042241140', funcion: 'Fugas de agua potable y novedades de alcantarillado.', color: '#0284C7' },
  { id: 'urvaseo', nombre: 'Urvaseo (Recolección de residuos y limpieza urbana)', canal: '(04) 602-0555 / 1800-URVASEO / WhatsApp 096-299-2992', telHref: 'tel:046020555', funcion: 'Recolección de residuos y limpieza urbana.', color: '#16A34A' },
];

const PROTOCOLOS = [
  {
    fase: 'ANTES',
    titulo: 'Proteger',
    color: '#0284C7',
    pasos: [
      'Prepara una mochila de emergencia: agua, alimentos no perecibles, linterna, radio, botiquín y medicinas.',
      'Guarda documentos importantes en una bolsa plástica sellada.',
      'Conoce tu ruta de evacuación y el punto seguro o refugio más cercano.',
      'Acuerda con tu familia un punto de encuentro y anota los teléfonos de emergencia.',
      'Limpia canaletas y desagües; sube enseres y artefactos a lugares altos.',
      'Revisa el pronóstico de lluvias y las alertas oficiales.',
    ],
  },
  {
    fase: 'DURANTE',
    titulo: 'Avisar y evacuar',
    color: '#DC2626',
    pasos: [
      'Si te piden evacuar o el agua sube rápido, sal de inmediato hacia terreno alto.',
      'Corta la luz y el gas antes de salir, si puedes hacerlo con seguridad.',
      'No camines ni conduzcas por agua en movimiento: 15 cm pueden derribarte.',
      'Aléjate de cables caídos, postes y paredes dañadas.',
      'Ayuda primero a niños, adultos mayores, embarazadas y personas con discapacidad.',
      'Llama al 911 si hay personas atrapadas o en peligro y reporta tu ubicación.',
    ],
  },
  {
    fase: 'DESPUÉS',
    titulo: 'Socorrer y recuperar',
    color: '#16A34A',
    pasos: [
      'Regresa a casa solo cuando las autoridades indiquen que es seguro.',
      'Revisa grietas y estructura antes de entrar; no enciendas la luz si hay humedad.',
      'Hierve o desinfecta el agua para beber; descarta alimentos que tocaron el agua.',
      'Usa botas, guantes y mascarilla al limpiar: hay lodo contaminado.',
      'Elimina agua estancada para evitar mosquitos (dengue).',
      'Reporta tu afectación a los equipos de PAS y toma fotos como respaldo.',
    ],
  },
];

function iconoPunto(tipo, seleccionado) {
  const esTemp = esPuntoTemporal(tipo);
  const simbolo =
    tipo === 'entrega_insumos'
      ? '🩺'
      : tipo === 'brigada_medica'
        ? '✚'
        : tipo === 'acopio'
          ? '📦'
          : tipo === 'ambos'
            ? '🏠'
            : '⌂';
  const estiloBase = esTemp
    ? 'background:#059669;color:#fff;border-radius:9999px;width:28px;height:28px;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:900;box-shadow:0 2px 8px rgba(0,0,0,.45)'
    : 'background:#0284C7;color:#fff;border-radius:8px;width:28px;height:28px;display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:900;box-shadow:0 2px 8px rgba(0,0,0,.45)';
  const extra = seleccionado ? ';outline:3px solid #facc15;transform:scale(1.15)' : '';

  return L.divIcon({
    className: '',
    html: `<div style="${estiloBase}${extra}">${simbolo}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

function popupPunto(p) {
  const tipoLabel = ETIQUETA_TIPO_PUNTO[p.tipo] || 'Punto registrado';
  const badgeColor = esPuntoTemporal(p.tipo) ? '#059669' : '#0284C7';
  return `
    <div style="font-family:inherit;line-height:1.45;min-width:180px">
      <div style="font-size:11px;font-weight:800;color:${badgeColor};text-transform:uppercase">${esc(tipoLabel)}</div>
      <b style="font-size:14px">${esc(p.nombre)}</b><br/>
      ${p.canton || p.sector ? `${esc(p.canton || '')}${p.canton && p.sector ? ' · ' : ''}${esc(p.sector || '')}<br/>` : ''}
      ${p.horario ? `Horario: <b>${esc(p.horario)}</b><br/>` : ''}
      ${p.capacidad != null ? `Capacidad aprox.: <b>${esc(p.capacidad)}</b> personas<br/>` : ''}
      ${p.organizacion ? `Entidad: ${esc(p.organizacion)}<br/>` : ''}
      ${p.contacto ? `Contacto: ${esc(p.contacto)}` : ''}
    </div>`;
}

/** Mapa de refugios fijos y puntos temporales (comida, medicinas y jornadas). */
function MapaPuntosYRefugios({ puntos, seleccionadoId, onSeleccionar }) {
  const el = useRef(null);
  const mapa = useRef(null);
  const capaPuntos = useRef(null);
  const marcadores = useRef(new Map());

  useEffect(() => {
    const m = L.map(el.current, { preferCanvas: true }).setView(MAPA_INICIAL.centro, MAPA_INICIAL.zoom);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; Colaboradores de OpenStreetMap',
    }).addTo(m);

    capaPuntos.current = L.layerGroup().addTo(m);
    mapa.current = m;
    setTimeout(() => m.invalidateSize(), 200);

    return () => {
      m.remove();
      mapa.current = null;
      marcadores.current.clear();
    };
  }, []);

  useEffect(() => {
    if (!capaPuntos.current || !mapa.current) return;
    capaPuntos.current.clearLayers();
    marcadores.current.clear();

    const lista = Array.isArray(puntos) ? puntos : [];
    const bounds = [];

    lista.forEach((p) => {
      const lat = Number(p.lat);
      const lon = Number(p.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;

      const marker = L.marker([lat, lon], {
        icon: iconoPunto(p.tipo, p.id === seleccionadoId),
      })
        .bindPopup(popupPunto(p))
        .on('click', () => onSeleccionar?.(p.id))
        .addTo(capaPuntos.current);

      marcadores.current.set(p.id, marker);
      bounds.push([lat, lon]);
    });

    if (!seleccionadoId && bounds.length === 1) {
      mapa.current.setView(bounds[0], 14, { animate: true });
    } else if (!seleccionadoId && bounds.length > 1) {
      mapa.current.fitBounds(bounds, { padding: [36, 36], maxZoom: 14 });
    }
  }, [puntos, seleccionadoId, onSeleccionar]);

  useEffect(() => {
    if (!seleccionadoId || !mapa.current) return;
    const marker = marcadores.current.get(seleccionadoId);
    if (!marker) return;
    const { lat, lng } = marker.getLatLng();
    mapa.current.setView([lat, lng], Math.max(mapa.current.getZoom(), 14), { animate: true });
    marker.openPopup();
  }, [seleccionadoId]);

  return <div ref={el} className="h-full w-full" aria-label="Mapa de refugios, puntos de entrega y jornadas temporales" />;
}

function TarjetaContacto({ item }) {
  const contenido = (
    <div
      className="flex min-h-[96px] items-start justify-between gap-3 rounded-2xl p-4 text-white shadow-lg transition"
      style={{ background: item.color }}
    >
      <div className="min-w-0 flex-1">
        <div className="text-base font-black leading-tight sm:text-lg">{item.nombre}</div>
        <div className="mt-1 text-xs leading-snug opacity-95 sm:text-sm">{item.funcion}</div>
        <div className="mt-2 inline-block rounded-lg bg-black/25 px-2.5 py-1 text-xs font-extrabold tracking-wide">
          {item.canal}
        </div>
      </div>
      {item.telHref && (
        <span className="shrink-0 rounded-xl bg-black/25 p-2.5" aria-hidden="true">
          <Icono n="phone" size={20} />
        </span>
      )}
    </div>
  );

  return item.telHref ? (
    <a href={item.telHref} className="block transition active:scale-[0.98]">
      {contenido}
    </a>
  ) : (
    contenido
  );
}

function BarraPaginacion({ pagina, totalPaginas, totalRegistros, onCambiar, cargando }) {
  if (totalPaginas <= 1) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs text-slate-400">
      <span>
        Página <b className="text-slate-200">{pagina}</b> de <b className="text-slate-200">{totalPaginas}</b> ({totalRegistros} registros · máx. {LIMITE_CONSULTA_BD} por consulta)
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={cargando || pagina <= 1}
          onClick={() => onCambiar(pagina - 1)}
          className="rounded-xl border border-white/15 bg-slate-900 px-3.5 py-2 font-bold text-slate-100 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
        >
          ← Anterior
        </button>
        <button
          type="button"
          disabled={cargando || pagina >= totalPaginas}
          onClick={() => onCambiar(pagina + 1)}
          className="rounded-xl border border-white/15 bg-slate-900 px-3.5 py-2 font-bold text-slate-100 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Siguiente →
        </button>
      </div>
    </div>
  );
}

export default function Landing() {
  const { usuario } = useAuth();
  const puntosRespaldo = usePuntosSeguros();

  // Filtros compartidos entre el mapa y el buscador de refugios / puntos
  const [busqueda, setBusqueda] = useState('');
  const [cantonFiltro, setCantonFiltro] = useState('todos');
  const [parroquiaFiltro, setParroquiaFiltro] = useState('todos');
  const [tipoFiltro, setTipoFiltro] = useState('todos'); // 'todos' | 'fijos' | 'temporales' | tipo exacto
  const [paginaMapa, setPaginaMapa] = useState(1);
  const [puntoSeleccionadoId, setPuntoSeleccionadoId] = useState(null);

  const [puntosBD, setPuntosBD] = useState([]);
  const [totalBD, setTotalBD] = useState(0);
  const [totalPaginasBD, setTotalPaginasBD] = useState(1);
  const [cargandoPuntos, setCargandoPuntos] = useState(false);

  // Estado paginado de puntos temporales (comida, medicinas, jornadas)
  const [paginaTemp, setPaginaTemp] = useState(1);
  const [tempBD, setTempBD] = useState([]);
  const [totalTempBD, setTotalTempBD] = useState(0);
  const [totalPaginasTemp, setTotalPaginasTemp] = useState(1);
  const [cargandoTemp, setCargandoTemp] = useState(false);

  const cantonesDisponibles = useMemo(() => {
    const base = Object.keys(PARROQUIAS_POR_CANTON);
    const extras = (Array.isArray(puntosRespaldo) ? puntosRespaldo : [])
      .map((p) => p.canton)
      .filter(Boolean);
    return Array.from(new Set([...base, ...extras])).sort((a, b) => a.localeCompare(b, 'es'));
  }, [puntosRespaldo]);

  const parroquiasDelCanton = useMemo(() => {
    if (cantonFiltro === 'todos') {
      return Object.values(PARROQUIAS_POR_CANTON).flatMap((g) => [
        ...(g.urbanas || []),
        ...(g.rurales || []),
      ]);
    }
    const grupo = obtenerParroquiasCanton(cantonFiltro);
    return [...(grupo.urbanas || []), ...(grupo.rurales || [])];
  }, [cantonFiltro]);

  // Combinar búsqueda de texto + parroquia seleccionada para consultar a Supabase
  const textoBusquedaEfectivo = useMemo(() => {
    const q = busqueda.trim();
    const par = parroquiaFiltro !== 'todos' ? parroquiaFiltro : '';
    if (q && par) return `${par} ${q}`.trim();
    return par || q;
  }, [busqueda, parroquiaFiltro]);

  useEffect(() => {
    let activo = true;
    setCargandoPuntos(true);

    const tiposParam =
      tipoFiltro === 'fijos'
        ? TIPOS_FIJOS
        : tipoFiltro === 'temporales'
          ? TIPOS_TEMPORALES
          : null;
    const tipoExactoParam =
      tipoFiltro !== 'todos' && tipoFiltro !== 'fijos' && tipoFiltro !== 'temporales'
        ? tipoFiltro
        : null;

    consultarPuntosSegurosPagina({
      pagina: paginaMapa,
      tamano: LIMITE_CONSULTA_BD,
      tipos: tiposParam,
      tipo: tipoExactoParam,
      canton: cantonFiltro,
      busqueda: textoBusquedaEfectivo,
    })
      .then((res) => {
        if (!activo) return;
        setPuntosBD(res.items);
        setTotalBD(res.total);
        setTotalPaginasBD(res.totalPaginas);
      })
      .catch(() => {
        if (!activo) return;
        const q = textoBusquedaEfectivo.toLowerCase();
        const filtrados = (Array.isArray(puntosRespaldo) ? puntosRespaldo : []).filter((p) => {
          if (cantonFiltro !== 'todos' && p.canton !== cantonFiltro) return false;
          if (tipoFiltro === 'fijos' && !TIPOS_FIJOS.includes(p.tipo)) return false;
          if (tipoFiltro === 'temporales' && !TIPOS_TEMPORALES.includes(p.tipo)) return false;
          if (
            tipoFiltro !== 'todos' &&
            tipoFiltro !== 'fijos' &&
            tipoFiltro !== 'temporales' &&
            p.tipo !== tipoFiltro
          ) {
            return false;
          }
          if (!q) return true;
          const texto = `${p.nombre || ''} ${p.sector || ''} ${p.canton || ''} ${p.organizacion || ''}`.toLowerCase();
          return q.split(/\s+/).every((palabra) => texto.includes(palabra));
        });

        const inicio = (paginaMapa - 1) * LIMITE_CONSULTA_BD;
        const rebanada = filtrados.slice(inicio, inicio + LIMITE_CONSULTA_BD);
        setPuntosBD(rebanada);
        setTotalBD(filtrados.length);
        setTotalPaginasBD(Math.max(1, Math.ceil(filtrados.length / LIMITE_CONSULTA_BD)));
      })
      .finally(() => {
        if (activo) setCargandoPuntos(false);
      });

    return () => {
      activo = false;
    };
  }, [paginaMapa, cantonFiltro, tipoFiltro, textoBusquedaEfectivo, puntosRespaldo]);

  useEffect(() => {
    let activo = true;
    setCargandoTemp(true);

    consultarPuntosSegurosPagina({
      pagina: paginaTemp,
      tamano: LIMITE_CONSULTA_BD,
      tipos: TIPOS_TEMPORALES,
    })
      .then((res) => {
        if (!activo) return;
        setTempBD(res.items);
        setTotalTempBD(res.total);
        setTotalPaginasTemp(res.totalPaginas);
      })
      .catch(() => {
        if (!activo) return;
        const fallback = (Array.isArray(puntosRespaldo) ? puntosRespaldo : [])
          .filter((p) => TIPOS_TEMPORALES.includes(p.tipo))
          .slice(0, LIMITE_CONSULTA_BD);
        setTempBD(fallback);
        setTotalTempBD(fallback.length);
        setTotalPaginasTemp(1);
      })
      .finally(() => {
        if (activo) setCargandoTemp(false);
      });

    return () => {
      activo = false;
    };
  }, [paginaTemp, puntosRespaldo]);

  const enfocarPuntoEnMapa = (id) => {
    setPuntoSeleccionadoId(id);
    document.getElementById('mapa-puntos')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="flex min-h-dvh flex-col bg-slate-950 text-humo">
      {/* Navegación superior */}
      <header className="sticky top-0 z-[1100] border-b border-white/10 bg-slate-950/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <a href="#inicio" onClick={irA('inicio')} className="flex items-center gap-2.5">
            <LogoPAS tamano={34} />
            <NombrePAS subtitulo={false} />
          </a>

          <nav aria-label="Secciones de PAS" className="ml-6 hidden items-center gap-5 text-sm font-semibold text-slate-300 lg:flex">
            {SECCIONES.map(([id, texto]) => (
              <a key={id} href={`#${id}`} onClick={irA(id)} className="hover:text-white">
                {texto}
              </a>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <Link
              to={usuario ? '/dashboard' : '/login'}
              className="rounded-lg border border-white/15 bg-slate-900 px-3.5 py-2 text-xs font-bold text-slate-100 hover:bg-slate-800 sm:text-sm"
            >
              {usuario ? 'Ir al Dashboard' : 'Acceso operadores'}
            </Link>
          </div>
        </div>

        <nav
          aria-label="Secciones de PAS (móvil)"
          className="flex gap-2 overflow-x-auto border-t border-white/10 px-4 py-2 lg:hidden"
        >
          {SECCIONES.map(([id, texto]) => (
            <a
              key={id}
              href={`#${id}`}
              onClick={irA(id)}
              className="shrink-0 rounded-full bg-slate-800 px-3.5 py-1.5 text-xs font-bold text-slate-200"
            >
              {texto}
            </a>
          ))}
        </nav>
      </header>

      <main className="flex-1">
        {/* Hero solo con botones (sin QR) */}
        <section id="inicio" className="scroll-mt-28 border-b border-white/10 bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950">
          <div className="mx-auto max-w-5xl space-y-5 px-4 py-12 lg:py-16">
            <span className="inline-flex items-center gap-2 rounded-full border border-sky-400/30 bg-sky-500/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-sky-300">
              Proteger · Avisar · Socorrer
            </span>

            <h1 className="text-3xl font-black leading-tight tracking-tight sm:text-5xl">
              Protección comunitaria y respuesta ante lluvias e inundaciones
            </h1>

            <p className="max-w-3xl text-base leading-relaxed text-slate-300 sm:text-lg">
              Reporta emergencias personales o daños en el entorno por Telegram o plataforma, ubica refugios y puntos de entrega de comida y medicinas en el mapa, y revisa los avisos de la ciudad.
            </p>

            <div className="grid gap-3 pt-1 sm:grid-cols-2">
              <a
                href={BOT_PERSONAL_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 text-sm font-black text-slate-950 shadow-lg shadow-sky-500/20 hover:bg-sky-400"
              >
                <Icono n="bell" size={18} />
                Reportar alerta de afectación personal
              </a>

              <a
                href={BOT_ENTORNO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 text-sm font-black text-slate-950 shadow-lg shadow-amber-400/15 hover:bg-amber-300"
              >
                <Icono n="map" size={18} />
                Reportar alerta de afectación del entorno
              </a>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <a
                href={CANAL_NOTICIAS_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-4 text-sm font-bold text-emerald-200 hover:bg-emerald-500/20"
              >
                Chat de noticias en Telegram (alimentos y medicinas) ↗
              </a>

              <a
                href="#mapa-puntos"
                onClick={irA('mapa-puntos')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-slate-900 px-4 text-sm font-bold text-slate-100 hover:bg-slate-800"
              >
                Buscar refugios y puntos en mapa
              </a>
            </div>

            <p className="text-xs text-slate-400">
              Las personas pueden reportar mediante Telegram y los operadores en territorio registrarlos en plataforma. En peligro inmediato para la vida, llama primero al <b className="text-amber-300">911</b>.
            </p>
          </div>
        </section>

        {/* Qué es PAS */}
        <section id="que-es" className="mx-auto max-w-6xl space-y-6 px-4 py-12">
          <div>
            <h2 className="text-2xl font-black sm:text-3xl">¿Qué es PAS?</h2>
            <p className="mt-1 text-sm text-slate-400 sm:text-base">
              Sistema de protección para ciudadanos y operadores en territorio.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {QUE_ES.map((q) => (
              <div key={q.titulo} className="rounded-2xl border border-white/10 bg-slate-900/70 p-5">
                <div
                  className="grid h-11 w-11 place-items-center rounded-xl text-xl"
                  style={{ background: `${q.color}33` }}
                  aria-hidden="true"
                >
                  {q.emoji}
                </div>
                <h3 className="mt-3 text-lg font-black" style={{ color: q.color }}>
                  {q.titulo}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-300">{q.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Mapa + Buscador conectado de refugios, puntos de entrega y puntos temporales */}
        <section id="mapa-puntos" className="scroll-mt-28 border-y border-white/10 bg-slate-900/40">
          <div className="mx-auto max-w-6xl space-y-5 px-4 py-12">
            <div>
              <h2 className="text-2xl font-black sm:text-3xl">
                Mapa de refugios, puntos de entrega de comida y medicinas
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                Ubica puntos seguros fijos y puntos temporales activos. Filtra por cantón, parroquia, tipo o nombre del refugio/sector.
              </p>
            </div>

            {/* 4 filtros conectados al mapa y a las tarjetas */}
            <div className="grid gap-3 rounded-2xl border border-white/10 bg-slate-900/70 p-4 sm:grid-cols-2 lg:grid-cols-4">
              <select
                value={cantonFiltro}
                onChange={(e) => {
                  setCantonFiltro(e.target.value);
                  setParroquiaFiltro('todos');
                  setPaginaMapa(1);
                  setPuntoSeleccionadoId(null);
                }}
                aria-label="Filtrar por cantón"
                className="h-10 rounded-xl border border-white/10 bg-slate-950 px-3 text-sm text-humo"
              >
                <option value="todos">Todos los cantones</option>
                {cantonesDisponibles.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>

              <select
                value={parroquiaFiltro}
                onChange={(e) => {
                  setParroquiaFiltro(e.target.value);
                  setPaginaMapa(1);
                  setPuntoSeleccionadoId(null);
                }}
                aria-label="Filtrar por parroquia"
                className="h-10 rounded-xl border border-white/10 bg-slate-950 px-3 text-sm text-humo"
              >
                <option value="todos">Todas las parroquias</option>
                {parroquiasDelCanton.map((par) => (
                  <option key={par} value={par}>{par}</option>
                ))}
              </select>

              <select
                value={tipoFiltro}
                onChange={(e) => {
                  setTipoFiltro(e.target.value);
                  setPaginaMapa(1);
                  setPuntoSeleccionadoId(null);
                }}
                aria-label="Filtrar por tipo de punto"
                className="h-10 rounded-xl border border-white/10 bg-slate-950 px-3 text-sm text-humo"
              >
                <option value="todos">Todos los puntos</option>
                <option value="fijos">Solo tipos fijos</option>
                <option value="temporales">Solo puntos temporales</option>
                <option value="albergue">Albergue temporal (fijo)</option>
                <option value="acopio">Centro de acopio (fijo)</option>
                <option value="ambos">Albergue y centro de acopio (fijo)</option>
                <option value="entrega_insumos">Entrega de alimentos y medicinas (temporal)</option>
                <option value="brigada_medica">Brigada médica (temporal)</option>
              </select>

              <input
                type="search"
                value={busqueda}
                onChange={(e) => {
                  setBusqueda(e.target.value);
                  setPaginaMapa(1);
                  setPuntoSeleccionadoId(null);
                }}
                placeholder="Refugio, sector o entidad..."
                aria-label="Buscar por refugio o sector"
                className="h-10 rounded-xl border border-white/10 bg-slate-950 px-3 text-sm text-humo placeholder:text-slate-500"
              />
            </div>

            <div className="h-[52vh] min-h-[340px] overflow-hidden rounded-2xl border border-white/15 shadow-2xl">
              <MapaPuntosYRefugios
                puntos={puntosBD}
                seleccionadoId={puntoSeleccionadoId}
                onSeleccionar={setPuntoSeleccionadoId}
              />
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-300 sm:text-sm">
              <span className="flex items-center gap-2 font-bold">
                <i className="flex h-6 w-6 items-center justify-center rounded-md bg-sky-600 text-xs text-white">⌂</i>
                Refugio / punto seguro fijo
              </span>
              <span className="flex items-center gap-2 font-bold">
                <i className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-xs text-white">🩺</i>
                Punto temporal (comida, medicinas y brigadas)
              </span>
            </div>

            {cargandoPuntos && puntosBD.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-slate-900/50 p-6 text-center text-sm text-slate-400">
                Cargando puntos en el mapa…
              </div>
            ) : puntosBD.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/15 p-6 text-center text-sm text-slate-400">
                No hay refugios ni puntos temporales que coincidan con los filtros seleccionados.
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {puntosBD.map((p) => {
                  const esTemp = esPuntoTemporal(p.tipo);
                  const activa = p.id === puntoSeleccionadoId;
                  return (
                    <article
                      key={p.id}
                      onClick={() => enfocarPuntoEnMapa(p.id)}
                      className={`cursor-pointer rounded-2xl border p-4 transition ${
                        activa
                          ? 'border-amber-400 bg-slate-900 ring-1 ring-amber-400/50'
                          : 'border-white/10 bg-slate-900/70 hover:border-sky-400/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-xs font-extrabold uppercase tracking-wider ${
                            esTemp ? 'text-emerald-300' : 'text-sky-300'
                          }`}
                        >
                          {ETIQUETA_TIPO_PUNTO[p.tipo] || 'Punto registrado'}
                        </span>
                        <span className="text-xs font-bold text-sky-300">Ubicar en mapa ↑</span>
                      </div>
                      <h3 className="mt-1 text-base font-black text-slate-50">{p.nombre}</h3>
                      <p className="mt-1 text-sm text-slate-300">
                        {p.canton} · {p.sector}
                      </p>
                      <div className="mt-3 space-y-1 text-xs text-slate-400">
                        {p.horario && <div><b className="text-slate-200">Horario:</b> {p.horario}</div>}
                        {p.capacidad != null && <div><b className="text-slate-200">Capacidad aprox.:</b> {p.capacidad} personas</div>}
                        {p.organizacion && <div><b className="text-slate-200">Organiza:</b> {p.organizacion}</div>}
                        {p.contacto && <div><b className="text-slate-200">Contacto:</b> {p.contacto}</div>}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            <BarraPaginacion
              pagina={paginaMapa}
              totalPaginas={totalPaginasBD}
              totalRegistros={totalBD}
              cargando={cargandoPuntos}
              onCambiar={(n) => {
                setPuntoSeleccionadoId(null);
                setPaginaMapa(n);
              }}
            />

            <p className="text-xs text-slate-400">
              Por privacidad, este mapa no muestra datos ni ubicaciones de familias que han reportado afectaciones. Solo muestra refugios, centros de acopio y puntos temporales registrados.
            </p>
          </div>
        </section>

        {/* Puntos temporales de comida, medicinas y atención médica */}
        <section id="jornadas" className="scroll-mt-28 mx-auto max-w-6xl space-y-5 px-4 py-12">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-2xl font-black sm:text-3xl">
                Puntos temporales de comida, medicinas y atención médica
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                Atención y entregas temporales en sectores específicos: revisa días, horario y punto de atención.
              </p>
            </div>
            <a
              href={CANAL_NOTICIAS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-3.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/20"
            >
              Chat de noticias en Telegram ↗
            </a>
          </div>

          {cargandoTemp && tempBD.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-slate-900/50 p-6 text-center text-sm text-slate-400">
              Cargando puntos temporales…
            </div>
          ) : tempBD.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/15 p-6 text-center text-sm text-slate-400">
              Por el momento no hay puntos temporales de comida, medicinas o atención médica activos.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {tempBD.map((ev) => {
                const esSalud = ev.tipo === 'brigada_medica';
                return (
                  <article
                    key={ev.id}
                    className="rounded-2xl border border-white/10 bg-slate-900/80 p-4 shadow-lg"
                  >
                    <span
                      className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider ${
                        esSalud
                          ? 'bg-sky-500/20 text-sky-300'
                          : 'bg-emerald-500/20 text-emerald-300'
                      }`}
                    >
                      {ETIQUETA_TIPO_PUNTO[ev.tipo] || 'Punto temporal'}
                    </span>
                    <h3 className="mt-2 text-lg font-black text-slate-50">{ev.nombre}</h3>
                    <p className="mt-1 text-sm font-semibold text-slate-200">
                      {ev.canton} · {ev.sector}
                    </p>
                    <div className="mt-3 space-y-1.5 rounded-xl bg-slate-950/70 p-3 text-xs text-slate-300">
                      <div>
                        <b className="text-slate-100">Días y horario:</b>{' '}
                        {ev.horario || 'Por confirmar'}
                      </div>
                      {ev.organizacion && (
                        <div>
                          <b className="text-slate-100">Responsable:</b> {ev.organizacion}
                        </div>
                      )}
                      {ev.contacto && (
                        <div>
                          <b className="text-slate-100">Contacto:</b> {ev.contacto}
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          <BarraPaginacion
            pagina={paginaTemp}
            totalPaginas={totalPaginasTemp}
            totalRegistros={totalTempBD}
            cargando={cargandoTemp}
            onCambiar={setPaginaTemp}
          />
        </section>

        {/* Protocolos PAS */}
        <section id="protocolos" className="scroll-mt-28 border-y border-white/10 bg-slate-900/40">
          <div className="mx-auto max-w-6xl space-y-5 px-4 py-12">
            <div>
              <h2 className="text-2xl font-black sm:text-3xl">Protocolos PAS de autoprotección</h2>
              <p className="mt-1 text-sm text-slate-400">Qué hacer antes, durante y después de una inundación.</p>
            </div>
            <div className="grid gap-4 lg:grid-cols-3">
              {PROTOCOLOS.map((p) => (
                <article key={p.fase} className="overflow-hidden rounded-2xl border border-white/10 bg-slate-900/70 shadow-lg">
                  <div className="p-4 text-white" style={{ background: p.color }}>
                    <div className="text-xs font-extrabold tracking-widest opacity-90">{p.fase}</div>
                    <div className="text-xl font-black leading-tight">{p.titulo}</div>
                  </div>
                  <ol className="space-y-3 p-4">
                    {p.pasos.map((t, i) => (
                      <li key={i} className="flex gap-3 text-sm leading-snug text-slate-200">
                        <span
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-black text-white"
                          style={{ background: p.color }}
                        >
                          {i + 1}
                        </span>
                        <span>{t}</span>
                      </li>
                    ))}
                  </ol>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Sección única: Guía y manual de uso */}
        <section id="guia-manual" className="scroll-mt-28 mx-auto max-w-6xl space-y-6 px-4 py-12">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-2xl font-black sm:text-3xl">Guía y manual de uso</h2>
              <p className="mt-1 text-sm text-slate-400 sm:text-base">
                Cómo reportar afectaciones personales o del entorno y cómo usar PAS según tu rol.
              </p>
            </div>
            {MANUAL_PDF && (
              <a
                href={MANUAL_PDF}
                download
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-slate-900 px-4 text-sm font-bold text-slate-100 hover:bg-slate-800"
              >
                Descargar manual (PDF)
              </a>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <div className="rounded-2xl border border-white/10 bg-slate-900/70 p-5">
              <h3 className="text-lg font-black">1. Afectación personal</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
                Usa el botón de <b>afectación personal</b> en Telegram para pre-alertas de tu vivienda o familia: indica cantón, parroquia/sector, referencia y personas que requieren apoyo.
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-slate-900/70 p-5">
              <h3 className="text-lg font-black">2. Afectación del entorno</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
                Usa el botón de <b>afectación del entorno</b> para reportar huecos, postes caídos, vías cerradas o alcantarillas dañadas en la calle.
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-slate-900/70 p-5">
              <h3 className="text-lg font-black">3. Noticias y Telegram</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
                Entra al chat de noticias para saber dónde y cuándo habrá entrega de alimentos, medicinas y avisos adicionales. Si aún no tienes Telegram:
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <a
                  href={TELEGRAM_ANDROID}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-100 hover:bg-slate-700"
                >
                  Android ↗
                </a>
                <a
                  href={TELEGRAM_IOS}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-100 hover:bg-slate-700"
                >
                  iPhone ↗
                </a>
                <a
                  href={TELEGRAM_WEB}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-100 hover:bg-slate-700"
                >
                  Web / PC ↗
                </a>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-sky-400/30 bg-sky-500/10 p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-black text-sky-100">Operadores en territorio</h3>
                <p className="mt-1 text-sm text-sky-100/85">
                  Revisa y prioriza pre-alertas, registra afectaciones en plataforma, administra refugios fijos y puntos temporales, y da seguimiento a cada caso.
                </p>
              </div>
              <Link
                to={usuario ? '/dashboard' : '/login'}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-sky-500 px-5 text-sm font-black text-slate-950 hover:bg-sky-400"
              >
                {usuario ? 'Ir al Dashboard' : 'Acceso operadores'}
              </Link>
            </div>
          </div>
        </section>

        {/* Directorio de emergencias */}
        <section id="directorio" className="scroll-mt-28 border-t border-white/10 bg-slate-900/40">
          <div className="mx-auto max-w-6xl space-y-8 px-4 py-12">
            <div>
              <h2 className="text-2xl font-black sm:text-3xl">Directorio de emergencia</h2>
              <p className="mt-1 text-sm text-slate-400">Toca un contacto con teléfono para llamar directamente.</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {DIRECTORIO_EMERGENCIAS.map((d) => (
                  <TarjetaContacto key={d.id} item={d} />
                ))}
              </div>
            </div>

            <div>
              <h3 className="text-xl font-black">Salud y orientación humanitaria</h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {DIRECTORIO_SALUD_APOYO.map((d) => (
                  <TarjetaContacto key={d.id} item={d} />
                ))}
              </div>
            </div>

            <div>
              <h3 className="text-xl font-black">Servicios básicos útiles en Guayaquil</h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {SERVICIOS_BASICOS_GYE.map((d) => (
                  <TarjetaContacto key={d.id} item={d} />
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/10 bg-slate-950 px-4 py-6 text-center text-xs text-slate-400">
        PAS · Proteger, Avisar, Socorrer — Plataforma comunitaria de monitoreo y respuesta
      </footer>
    </div>
  );
}