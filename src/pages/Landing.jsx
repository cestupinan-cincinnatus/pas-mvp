import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import L from 'leaflet';
import { LogoPAS, NombrePAS, InsigniaModoDatos } from '../components/Marca.jsx';
import Icono from '../components/Iconos.jsx';
import { dibujarLluvia } from '../components/capaLluvia.js';
import { valorCelda } from '../lib/wrf.js';
import { nombreCanton } from '../lib/cantones.js';
import { ESCALA_LLUVIA, MAPA_INICIAL } from '../lib/config.js';
import { useDatosClima } from '../lib/useDatosClima.js';
import {
  consultarPuntosSegurosPagina,
  ETIQUETA_TIPO_PUNTO,
  LIMITE_CONSULTA_BD,
  TIPOS_FIJOS,
  TIPOS_TEMPORALES,
  usePuntosSeguros,
} from '../lib/puntosSeguros.js';
import { leerUmbral } from '../lib/umbral.js';
import { useAuth } from '../lib/auth.js';

const BOT_PERSONAL_URL = 'https://t.me/pas_ecuador_bot';
const BOT_ENTORNO_URL = 'https://t.me/pas_ecuador_bot?start=entorno';
const CANAL_NOTICIAS_URL = 'https://t.me/pas_ecuador_bot'; // Reemplaza por el enlace de tu canal/chat de noticias en Telegram
const QR_BOT_URL = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=10&data=${encodeURIComponent(BOT_PERSONAL_URL)}`;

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
  ['mapa-refugios', 'Mapa y refugios'],
  ['jornadas', 'Jornadas temporales'],
  ['protocolos', 'Protocolos'],
  ['guia-manual', 'Guía y manual'],
  ['directorio', 'Directorio'],
];

const QUE_ES = [
  {
    emoji: '🛡️',
    titulo: 'Proteger',
    desc: 'Consulta zonas con lluvia intensa pronosticada, ubica refugios y prepárate con los protocolos de autoprotección.',
    color: '#0284C7',
  },
  {
    emoji: '📣',
    titulo: 'Avisar',
    desc: 'Reporta afectaciones personales o del entorno por Telegram o plataforma para que operadores actúen a tiempo.',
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
      'Conoce tu ruta de evacuación y el punto seguro o albergue más cercano.',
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

function maximosPorCelda(wrf) {
  const { filas, cols } = wrf.malla;
  const plano = new Array(filas * cols).fill(0);
  for (let p = 0; p < wrf.pasos.length; p++) {
    for (let f = 0; f < filas; f++) {
      for (let c = 0; c < cols; c++) {
        const v = valorCelda(wrf, p, f, c);
        if (typeof v === 'number' && v > plano[f * cols + c]) plano[f * cols + c] = v;
      }
    }
  }
  return { malla: wrf.malla, pasos: ['max'], valores: [plano] };
}

function iconoRefugio(tipo, seleccionado) {
  const simbolo = tipo === 'acopio' ? '📦' : tipo === 'ambos' ? '🏠' : '⌂';
  const extra = seleccionado ? ' style="outline:3px solid #facc15;transform:scale(1.12)"' : '';
  return L.divIcon({
    className: '',
    html: `<div class="pas-albergue"${extra}>${simbolo}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

function popupRefugio(p) {
  const tipoLabel = ETIQUETA_TIPO_PUNTO[p.tipo] || 'Refugio / punto seguro';
  return `
    <div style="font-family:inherit;line-height:1.4">
      <div style="font-size:11px;font-weight:800;color:#0284C7;text-transform:uppercase">${esc(tipoLabel)}</div>
      <b>${esc(p.nombre)}</b><br/>
      ${p.canton || p.sector ? `${esc(p.canton || '')}${p.canton && p.sector ? ' · ' : ''}${esc(p.sector || '')}<br/>` : ''}
      ${p.capacidad != null ? `Capacidad aprox.: <b>${esc(p.capacidad)}</b> personas<br/>` : ''}
      ${p.organizacion ? `Entidad: ${esc(p.organizacion)}<br/>` : ''}
      ${p.horario ? `Horario: ${esc(p.horario)}` : ''}
    </div>`;
}

/** Mapa integrado al buscador de refugios: solo lluvia, cantones y refugios fijos. */
function MapaBuscadorRefugios({ wrf, cantones, refugios, seleccionadoId, onSeleccionar, umbral }) {
  const el = useRef(null);
  const mapa = useRef(null);
  const g = useRef({});
  const marcadores = useRef(new Map());
  const renderer = useRef(null);

  useEffect(() => {
    const m = L.map(el.current, { preferCanvas: true }).setView(MAPA_INICIAL.centro, MAPA_INICIAL.zoom);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; Colaboradores de OpenStreetMap',
    }).addTo(m);
    m.attributionControl.addAttribution('Capa meteorológica referencial: Modelo WRF - INAMHI');
    renderer.current = L.canvas({ padding: 0.3 });
    g.current = {
      cant: L.layerGroup().addTo(m),
      lluvia: L.layerGroup().addTo(m),
      alb: L.layerGroup().addTo(m),
    };

    mapa.current = m;
    setTimeout(() => m.invalidateSize(), 200);
    return () => {
      m.remove();
      mapa.current = null;
      marcadores.current.clear();
    };
  }, []);

  useEffect(() => {
    if (!g.current.cant || !cantones) return;
    g.current.cant.clearLayers();
    L.geoJSON(cantones, {
      style: { color: '#0284C7', weight: 1, fillOpacity: 0.02 },
      onEachFeature: (f, l) => l.bindTooltip(nombreCanton(f.properties), { sticky: true, className: 'pas-tooltip' }),
    }).addTo(g.current.cant);
  }, [cantones]);

  useEffect(() => {
    if (!g.current.lluvia || !wrf) return;
    dibujarLluvia(g.current.lluvia, maximosPorCelda(wrf), 0, renderer.current, umbral);
  }, [wrf, umbral]);

  useEffect(() => {
    if (!g.current.alb) return;
    g.current.alb.clearLayers();
    marcadores.current.clear();

    (Array.isArray(refugios) ? refugios : []).forEach((p) => {
      const lat = Number(p.lat);
      const lon = Number(p.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
      const marker = L.marker([lat, lon], {
        icon: iconoRefugio(p.tipo, p.id === seleccionadoId),
      })
        .bindPopup(popupRefugio(p))
        .on('click', () => onSeleccionar?.(p.id))
        .addTo(g.current.alb);
      marcadores.current.set(p.id, marker);
    });
  }, [refugios, seleccionadoId, onSeleccionar]);

  useEffect(() => {
    if (!seleccionadoId || !mapa.current) return;
    const marker = marcadores.current.get(seleccionadoId);
    if (!marker) return;
    const { lat, lng } = marker.getLatLng();
    mapa.current.setView([lat, lng], Math.max(mapa.current.getZoom(), 14), { animate: true });
    marker.openPopup();
  }, [seleccionadoId]);

  return <div ref={el} className="h-full w-full" aria-label="Mapa preventivo conectado al buscador de refugios" />;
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
  const clima = useDatosClima();
  const puntosMapa = usePuntosSeguros();
  const umbral = leerUmbral();

  const [paginaFijos, setPaginaFijos] = useState(1);
  const [fijosBD, setFijosBD] = useState([]);
  const [totalFijosBD, setTotalFijosBD] = useState(0);
  const [totalPaginasFijos, setTotalPaginasFijos] = useState(1);
  const [cargandoFijos, setCargandoFijos] = useState(false);

  const [busquedaRefugio, setBusquedaRefugio] = useState('');
  const [tipoRefugio, setTipoRefugio] = useState('todos');
  const [cantonRefugio, setCantonRefugio] = useState('todos');
  const [refugioSeleccionadoId, setRefugioSeleccionadoId] = useState(null);

  const [paginaTemp, setPaginaTemp] = useState(1);
  const [tempBD, setTempBD] = useState([]);
  const [totalTempBD, setTotalTempBD] = useState(0);
  const [totalPaginasTemp, setTotalPaginasTemp] = useState(1);
  const [cargandoTemp, setCargandoTemp] = useState(false);

  useEffect(() => {
    let activo = true;
    setCargandoFijos(true);
    consultarPuntosSegurosPagina({
      pagina: paginaFijos,
      tamano: LIMITE_CONSULTA_BD,
      tipos: TIPOS_FIJOS,
    })
      .then((res) => {
        if (!activo) return;
        setFijosBD(res.items);
        setTotalFijosBD(res.total);
        setTotalPaginasFijos(res.totalPaginas);
      })
      .catch(() => {
        if (!activo) return;
        const fallback = (Array.isArray(puntosMapa) ? puntosMapa : [])
          .filter((p) => TIPOS_FIJOS.includes(p.tipo))
          .slice(0, LIMITE_CONSULTA_BD);
        setFijosBD(fallback);
        setTotalFijosBD(fallback.length);
        setTotalPaginasFijos(1);
      })
      .finally(() => {
        if (activo) setCargandoFijos(false);
      });

    return () => {
      activo = false;
    };
  }, [paginaFijos, puntosMapa]);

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
        const fallback = (Array.isArray(puntosMapa) ? puntosMapa : [])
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
  }, [paginaTemp, puntosMapa]);

  const cantonesDisponibles = useMemo(() => {
    const set = new Set(fijosBD.map((p) => p.canton).filter(Boolean));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [fijosBD]);

  const refugiosFiltrados = useMemo(() => {
    const q = busquedaRefugio.trim().toLowerCase();
    return fijosBD.filter((p) => {
      if (tipoRefugio !== 'todos' && p.tipo !== tipoRefugio) return false;
      if (cantonRefugio !== 'todos' && p.canton !== cantonRefugio) return false;
      if (!q) return true;
      const texto = `${p.nombre || ''} ${p.sector || ''} ${p.canton || ''} ${p.organizacion || ''}`.toLowerCase();
      return texto.includes(q);
    });
  }, [fijosBD, busquedaRefugio, tipoRefugio, cantonRefugio]);

  const enfocarRefugioEnMapa = (id) => {
    setRefugioSeleccionadoId(id);
    document.getElementById('mapa-refugios')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="flex min-h-dvh flex-col bg-slate-950 text-humo">
      {/* Encabezado único con navegación por anclas */}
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
        {/* Hero con acciones claras y 1 solo QR */}
        <section id="inicio" className="scroll-mt-28 border-b border-white/10 bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950">
          <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-12 lg:grid-cols-12 lg:py-16">
            <div className="space-y-5 lg:col-span-7">
              <span className="inline-flex items-center gap-2 rounded-full border border-sky-400/30 bg-sky-500/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-sky-300">
                Proteger · Avisar · Socorrer
              </span>
              <h1 className="text-3xl font-black leading-tight tracking-tight sm:text-5xl">
                Protección comunitaria y respuesta ante lluvias e inundaciones
              </h1>
              <p className="max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
                Reporta emergencias personales o daños en el entorno por Telegram o plataforma, ubica refugios en el mapa y mantente al día con entregas de alimentos y medicinas.
              </p>

              {/* Botones diferenciados de reporte y noticias */}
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
                  href="#mapa-refugios"
                  onClick={irA('mapa-refugios')}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-slate-900 px-4 text-sm font-bold text-slate-100 hover:bg-slate-800"
                >
                  Buscar refugios en mapa
                </a>
              </div>

              <p className="text-xs text-slate-400">
                Los ciudadanos reportan vía Telegram y los operadores en territorio pueden registrar casos en plataforma. Si hay peligro inmediato para la vida, llama primero al <b className="text-amber-300">911</b>.
              </p>
            </div>

            {/* Único QR del bot */}
            <div className="lg:col-span-5">
              <div className="mx-auto max-w-sm rounded-2xl border border-white/10 bg-slate-900/90 p-6 text-center shadow-2xl">
                <div className="text-xs font-bold uppercase tracking-wider text-sky-300">
                  Acceso rápido desde cámara
                </div>
                <h2 className="mt-1 text-xl font-black">Bot PAS en Telegram</h2>
                <div className="mx-auto mt-4 w-fit rounded-2xl bg-white p-3 shadow-inner">
                  <img
                    src={QR_BOT_URL}
                    alt="Código QR para abrir @pas_ecuador_bot en Telegram"
                    width={200}
                    height={200}
                    loading="lazy"
                    className="h-44 w-44 rounded-lg"
                  />
                </div>
                <p className="mt-3 text-sm font-semibold text-slate-200">@pas_ecuador_bot</p>
                <p className="mt-1 text-xs text-slate-400">
                  Escanea para abrir el chat en tu teléfono.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Qué es PAS */}
        <section id="que-es" className="mx-auto max-w-6xl space-y-6 px-4 py-12">
          <div>
            <h2 className="text-2xl font-black sm:text-3xl">¿Qué es PAS?</h2>
            <p className="mt-1 text-sm text-slate-400 sm:text-base">
              Un sistema de protección para ciudadanos y operadores en territorio.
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

        {/* Mapa + Buscador de refugios integrados */}
        <section id="mapa-refugios" className="scroll-mt-28 border-y border-white/10 bg-slate-900/40">
          <div className="mx-auto max-w-6xl space-y-5 px-4 py-12">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-2xl font-black sm:text-3xl">Mapa preventivo y buscador de refugios</h2>
                <p className="mt-1 text-sm text-slate-400">
                  Lluvia pronosticada (≥ {umbral} mm en 3 h) y refugios/puntos seguros fijos. Filtra o toca un lugar para ubicarlo en el mapa.
                </p>
              </div>
              <InsigniaModoDatos modo={clima.modo} />
            </div>

            <div className="grid gap-3 rounded-2xl border border-white/10 bg-slate-900/70 p-4 sm:grid-cols-3">
              <input
                type="search"
                value={busquedaRefugio}
                onChange={(e) => setBusquedaRefugio(e.target.value)}
                placeholder="Buscar refugio, sector o entidad..."
                aria-label="Buscar refugio o punto seguro"
                className="h-10 rounded-xl border border-white/10 bg-slate-950 px-3 text-sm text-humo placeholder:text-slate-500"
              />

              <select
                value={tipoRefugio}
                onChange={(e) => setTipoRefugio(e.target.value)}
                aria-label="Filtrar por tipo de punto fijo"
                className="h-10 rounded-xl border border-white/10 bg-slate-950 px-3 text-sm text-humo"
              >
                <option value="todos">Todos los tipos fijos</option>
                <option value="albergue">Albergue temporal</option>
                <option value="acopio">Centro de acopio</option>
                <option value="ambos">Albergue y centro de acopio</option>
              </select>

              <select
                value={cantonRefugio}
                onChange={(e) => setCantonRefugio(e.target.value)}
                aria-label="Filtrar por cantón"
                className="h-10 rounded-xl border border-white/10 bg-slate-950 px-3 text-sm text-humo"
              >
                <option value="todos">Todos los cantones</option>
                {cantonesDisponibles.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div className="h-[52vh] min-h-[340px] overflow-hidden rounded-2xl border border-white/15 shadow-2xl">
              <MapaBuscadorRefugios
                wrf={clima.wrf}
                cantones={clima.cantones}
                refugios={refugiosFiltrados}
                seleccionadoId={refugioSeleccionadoId}
                onSeleccionar={setRefugioSeleccionadoId}
                umbral={umbral}
              />
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-300 sm:text-sm">
              <span className="flex items-center gap-2 font-bold">
                <i className="flex h-6 w-6 items-center justify-center rounded-md bg-cian text-xs text-white">⌂</i> Refugio / punto seguro fijo
              </span>
              {ESCALA_LLUVIA.filter((e) => e.max > umbral).map((e) => (
                <span key={e.etiqueta} className="flex items-center gap-1.5">
                  <i className="inline-block h-4 w-4 rounded-sm" style={{ background: e.color }} />
                  {e.etiqueta}
                </span>
              ))}
            </div>

            {cargandoFijos && refugiosFiltrados.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-slate-900/50 p-6 text-center text-sm text-slate-400">
                Cargando refugios y puntos seguros…
              </div>
            ) : refugiosFiltrados.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/15 p-6 text-center text-sm text-slate-400">
                No hay refugios o puntos seguros activos que coincidan con el filtro.
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {refugiosFiltrados.map((p) => {
                  const activa = p.id === refugioSeleccionadoId;
                  return (
                    <article
                      key={p.id}
                      onClick={() => enfocarRefugioEnMapa(p.id)}
                      className={`cursor-pointer rounded-2xl border p-4 transition ${
                        activa
                          ? 'border-amber-400 bg-slate-900 ring-1 ring-amber-400/50'
                          : 'border-white/10 bg-slate-900/70 hover:border-sky-400/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold uppercase tracking-wider text-sky-300">
                          {ETIQUETA_TIPO_PUNTO[p.tipo] || 'Punto seguro'}
                        </span>
                        <span className="text-xs font-bold text-sky-300">Ver en mapa ↑</span>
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
              pagina={paginaFijos}
              totalPaginas={totalPaginasFijos}
              totalRegistros={totalFijosBD}
              cargando={cargandoFijos}
              onCambiar={(n) => {
                setRefugioSeleccionadoId(null);
                setPaginaFijos(n);
              }}
            />

            <div className="flex flex-wrap gap-2 pt-1">
              <a
                href="https://alertasecuador.gob.ec/el_nino/zonas-expuestas/"
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-xl border border-white/15 bg-slate-900 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-slate-800"
              >
                Alertas Ecuador: Zonas expuestas ↗
              </a>
              <a
                href="https://alertasecuador.gob.ec/el_nino/alista-tu-plan-familiar/"
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-xl border border-white/15 bg-slate-900 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-slate-800"
              >
                Alertas Ecuador: Plan familiar ↗
              </a>
            </div>

            <p className="text-xs text-slate-400">
              Por privacidad, este mapa no muestra datos ni ubicaciones de familias que han reportado afectaciones. Solo muestra refugios o centros de acopio fijos registrados.
            </p>
          </div>
        </section>

        {/* Jornadas temporales de salud, alimentos y medicinas */}
        <section id="jornadas" className="scroll-mt-28 mx-auto max-w-6xl space-y-5 px-4 py-12">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-2xl font-black sm:text-3xl">Jornadas temporales de salud, alimentos y medicinas</h2>
              <p className="mt-1 text-sm text-slate-400">
                Eventos temporales en sectores definidos: consulta qué días, en qué horario y dónde se realizan.
              </p>
            </div>
            <a
              href={CANAL_NOTICIAS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-3.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/20"
            >
              Avisos en chat de noticias de Telegram ↗
            </a>
          </div>

          {cargandoTemp && tempBD.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-slate-900/50 p-6 text-center text-sm text-slate-400">
              Cargando jornadas temporales…
            </div>
          ) : tempBD.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/15 p-6 text-center text-sm text-slate-400">
              Por el momento no hay jornadas temporales activas registradas.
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
                      {ETIQUETA_TIPO_PUNTO[ev.tipo] || 'Jornada temporal'}
                    </span>
                    <h3 className="mt-2 text-lg font-black text-slate-50">{ev.nombre}</h3>
                    <p className="mt-1 text-sm font-semibold text-slate-200">
                      Sector: {ev.canton} · {ev.sector}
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

        {/* Sección única: Guía de reporte y Manual de uso */}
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
                Usa el botón de <b>afectación personal</b> en Telegram para pre-alertas de tu vivienda o familia: indica sector, referencia y personas que requieren apoyo.
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-slate-900/70 p-5">
              <h3 className="text-lg font-black">2. Afectación del entorno</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
                Usa el botón de <b>afectación del entorno</b> para avisar sobre huecos, postes caídos, vías cerradas o alcantarillas dañadas en la calle.
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-slate-900/70 p-5">
              <h3 className="text-lg font-black">3. Noticias y Telegram</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
                Únete al chat de noticias para enterarte de entregas de alimentos, medicinas y avisos útiles. Si no tienes Telegram, instálalo desde tu tienda oficial:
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
                <h3 className="text-lg font-black text-sky-100">Operadores y equipos en territorio</h3>
                <p className="mt-1 text-sm text-sky-100/85">
                  Prioriza pre-alertas, registra afectaciones en plataforma, administra refugios fijos y jornadas temporales, y da seguimiento a cada caso.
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