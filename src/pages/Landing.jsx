import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { LogoPAS, NombrePAS, InsigniaModoDatos } from '../components/Marca.jsx';
import MapaPreventivo from '../components/MapaPreventivo.jsx';
import Icono from '../components/Iconos.jsx';
import { ESCALA_LLUVIA } from '../lib/config.js';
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

const BOT_URL = 'https://t.me/pas_ecuador_bot';
const QR_BOT_URL = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=10&data=${encodeURIComponent(BOT_URL)}`;
const TELEGRAM_ANDROID = 'https://play.google.com/store/apps/details?id=org.telegram.messenger';
const TELEGRAM_IOS = 'https://apps.apple.com/app/telegram-messenger/id686449807';
const TELEGRAM_WEB = 'https://telegram.org/apps';
const MANUAL_PDF = null;

const irA = (id) => (e) => {
  e.preventDefault();
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
};

const SECCIONES = [
  ['como-reportar', 'Cómo reportar'],
  ['mapa', 'Mapa preventivo'],
  ['refugios', 'Refugios'],
  ['brigadas', 'Brigadas'],
  ['protocolos', 'Protocolos'],
  ['manual', 'Manual'],
  ['directorio', 'Directorio'],
];

const QUE_ES = [
  {
    emoji: '🛡️',
    titulo: 'Proteger',
    desc: 'Consulta zonas con lluvia intensa pronosticada, ubica albergues y prepárate con los protocolos de autoprotección.',
    color: '#0284C7',
  },
  {
    emoji: '📣',
    titulo: 'Avisar',
    desc: 'Envía una pre-alerta desde tu celular por Telegram en segundos: sector, referencia y personas que necesitan apoyo.',
    color: '#DC2626',
  },
  {
    emoji: '🤝',
    titulo: 'Socorrer',
    desc: 'Un equipo de operadores revisa cada pre-alerta, la prioriza y coordina la atención con las entidades de respuesta.',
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

const PASOS_MANUAL = [
  { n: '1', titulo: 'Abre el bot de PAS en Telegram', desc: 'Escanea el código QR o toca el botón "Abrir bot en Telegram" (@pas_ecuador_bot).' },
  { n: '2', titulo: 'Envía tu pre-alerta', desc: 'Indica cantón, sector, una referencia del lugar y cuántas personas necesitan apoyo.' },
  { n: '3', titulo: 'Revisión por operadores', desc: 'Tu pre-alerta llega al panel de triaje para que el equipo priorice y coordine la atención.' },
];

const MANUAL_CIUDADANO = [
  { titulo: 'Reporta una pre-alerta', desc: 'Desde Telegram, con el bot de PAS. No necesitas crear cuenta en esta página.' },
  { titulo: 'Consulta el mapa preventivo', desc: 'Mira qué zonas tienen lluvia intensa pronosticada y dónde están los albergues y centros de acopio.' },
  { titulo: 'Sigue los protocolos', desc: 'Revisa qué hacer antes, durante y después de una inundación y comparte la guía con tu familia y tu barrio.' },
  { titulo: 'Llama al 911 si hay peligro', desc: 'Si hay vidas en riesgo, llama primero. La pre-alerta no reemplaza a los servicios de emergencia.' },
];

const MANUAL_OPERADOR = [
  'Revisar y priorizar las pre-alertas que llegan desde Telegram.',
  'Gestionar puntos seguros (albergues y centros de acopio) y jornadas temporales.',
  'Dar seguimiento a cada caso y emitir reportes de pre-alerta.',
  'Consultar el mapa y los datos de lluvia por cantón.',
];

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

  // Estado paginado de puntos fijos (máx. 6 por consulta)
  const [paginaFijos, setPaginaFijos] = useState(1);
  const [fijosBD, setFijosBD] = useState([]);
  const [totalFijosBD, setTotalFijosBD] = useState(0);
  const [totalPaginasFijos, setTotalPaginasFijos] = useState(1);
  const [cargandoFijos, setCargandoFijos] = useState(false);

  const [busquedaRefugio, setBusquedaRefugio] = useState('');
  const [tipoRefugio, setTipoRefugio] = useState('todos');
  const [cantonRefugio, setCantonRefugio] = useState('todos');

  // Estado paginado de puntos temporales (máx. 6 por consulta)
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

  return (
    <div className="flex min-h-dvh flex-col bg-slate-950 text-humo">
      {/* Navegación superior */}
      <header className="sticky top-0 z-[1100] border-b border-white/10 bg-slate-950/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <a href="#inicio" onClick={irA('inicio')} className="flex items-center gap-2.5">
            <LogoPAS tamano={34} />
            <NombrePAS subtitulo={false} />
          </a>

          <nav aria-label="Secciones de PAS" className="ml-6 hidden items-center gap-4 text-sm font-semibold text-slate-300 lg:flex">
            {SECCIONES.map(([id, texto]) => (
              <a key={id} href={`#${id}`} onClick={irA(id)} className="hover:text-white">
                {texto}
              </a>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <a
              href={BOT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400 sm:inline-flex"
            >
              Reportar alerta
            </a>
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
        {/* Hero */}
        <section id="inicio" className="scroll-mt-28 border-b border-white/10 bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950">
          <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-12 lg:grid-cols-12 lg:py-16">
            <div className="space-y-5 lg:col-span-7">
              <span className="inline-flex items-center gap-2 rounded-full border border-sky-400/30 bg-sky-500/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-sky-300">
                Proteger · Avisar · Socorrer
              </span>
              <h1 className="text-3xl font-black leading-tight tracking-tight sm:text-5xl">
                Monitoreo comunitario y respuesta rápida ante lluvias e inundaciones
              </h1>
              <p className="max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
                PAS conecta a las comunidades con equipos de monitoreo para consultar zonas de riesgo, ubicar albergues y reportar pre-alertas de emergencia en segundos.
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                <a
                  href={BOT_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-sky-500 px-5 text-sm font-black text-slate-950 shadow-lg shadow-sky-500/20 hover:bg-sky-400"
                >
                  <Icono n="bell" size={18} />
                  Reportar alerta en Telegram
                </a>
                <a
                  href="#mapa"
                  onClick={irA('mapa')}
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-white/15 bg-slate-900 px-5 text-sm font-bold text-slate-100 hover:bg-slate-800"
                >
                  <Icono n="map" size={18} />
                  Ver mapa preventivo
                </a>
              </div>
              <p className="text-xs text-amber-300/90">
                En caso de peligro inmediato para la vida, llama primero al <b>911</b>.
              </p>
            </div>

            <div className="lg:col-span-5">
              <div className="mx-auto max-w-sm rounded-2xl border border-white/10 bg-slate-900/90 p-6 text-center shadow-2xl">
                <div className="text-xs font-bold uppercase tracking-wider text-cian-claro">
                  Canal ciudadano activo
                </div>
                <h2 className="mt-1 text-xl font-black">Escanea y reporta una pre-alerta</h2>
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
                <a
                  href={BOT_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 inline-flex w-full items-center justify-center rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-black text-slate-950 hover:bg-sky-400"
                >
                  Ir directo al chat de Telegram
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* Qué es PAS */}
        <section id="que-es" className="mx-auto max-w-6xl space-y-6 px-4 py-12">
          <div>
            <h2 className="text-2xl font-black sm:text-3xl">¿Qué es PAS y para qué sirve?</h2>
            <p className="mt-1 text-sm text-slate-400 sm:text-base">
              Tres acciones para reducir el impacto de las inundaciones en tu comunidad.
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

        {/* Cómo reportar */}
        <section id="como-reportar" className="mx-auto max-w-6xl scroll-mt-28 space-y-6 px-4 pb-12">
          <div>
            <h2 className="text-2xl font-black sm:text-3xl">Cómo reportar una alerta</h2>
            <p className="mt-1 text-sm text-slate-400 sm:text-base">
              Guía rápida para ciudadanos y líderes comunitarios.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {PASOS_MANUAL.map((p) => (
              <div key={p.n} className="rounded-2xl border border-white/10 bg-slate-900/70 p-5">
                <div className="grid h-9 w-9 place-items-center rounded-full bg-sky-500/20 text-sm font-black text-sky-300">
                  {p.n}
                </div>
                <h3 className="mt-3 text-base font-bold">{p.titulo}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-400">{p.desc}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-white/10 bg-slate-900/70 p-5">
              <h3 className="text-base font-extrabold">¿No tienes Telegram instalado?</h3>
              <p className="mt-1 text-sm text-slate-400">
                Descárgalo gratis desde la tienda oficial de tu dispositivo para chatear con el bot de PAS.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <a
                  href={TELEGRAM_ANDROID}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-xl bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-100 hover:bg-slate-700"
                >
                  Google Play (Android) ↗
                </a>
                <a
                  href={TELEGRAM_IOS}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-xl bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-100 hover:bg-slate-700"
                >
                  App Store (iPhone) ↗
                </a>
                <a
                  href={TELEGRAM_WEB}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-xl bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-100 hover:bg-slate-700"
                >
                  Otras plataformas ↗
                </a>
              </div>
            </div>

            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5">
              <span className="inline-block rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                Próximamente
              </span>
              <h3 className="mt-2 text-base font-extrabold text-emerald-100">
                Integración futura con WhatsApp
              </h3>
              <p className="mt-1 text-sm text-emerald-200/80">
                Estamos trabajando para habilitar también el reporte ciudadano a través de WhatsApp en futuras versiones de PAS, facilitando aún más el acceso desde cualquier celular.
              </p>
            </div>
          </div>
        </section>

        {/* Mapa preventivo */}
        <section id="mapa" className="scroll-mt-28 border-y border-white/10 bg-slate-900/40">
          <div className="mx-auto max-w-6xl space-y-4 px-4 py-12">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-2xl font-black sm:text-3xl">Mapa preventivo</h2>
                <p className="mt-1 text-sm text-slate-400">
                  Zonas con lluvia intensa pronosticada (≥ {umbral} mm en 3 h), albergues y centros de acopio fijos.
                </p>
              </div>
              <InsigniaModoDatos modo={clima.modo} />
            </div>

            <div className="h-[58vh] min-h-[360px] overflow-hidden rounded-2xl border border-white/15 shadow-2xl">
              <MapaPreventivo
                wrf={clima.wrf}
                cantones={clima.cantones}
                puntosSeguros={puntosMapa}
                umbral={umbral}
              />
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-300 sm:text-sm">
              <span className="flex items-center gap-2 font-bold">
                <i className="flex h-6 w-6 items-center justify-center rounded-md bg-cian text-xs text-white">⌂</i> Albergue / punto seguro fijo
              </span>
              {ESCALA_LLUVIA.filter((e) => e.max > umbral).map((e) => (
                <span key={e.etiqueta} className="flex items-center gap-1.5">
                  <i className="inline-block h-4 w-4 rounded-sm" style={{ background: e.color }} />
                  {e.etiqueta}
                </span>
              ))}
            </div>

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
              Por privacidad, este mapa no muestra datos ni ubicaciones de familias que han reportado afectaciones. Los puntos marcados corresponden a albergues o centros de acopio registrados en la base de datos.
            </p>
          </div>
        </section>

        {/* Buscador de refugios y puntos seguros (fijos, paginado máx. 6) */}
        <section id="refugios" className="mx-auto max-w-6xl scroll-mt-28 space-y-5 px-4 py-12">
          <div>
            <h2 className="text-2xl font-black sm:text-3xl">Buscador de refugios y puntos seguros</h2>
            <p className="mt-1 text-sm text-slate-400">
              Lugares fijos de albergue temporal y centros de acopio registrados.
            </p>
          </div>

          <div className="grid gap-3 rounded-2xl border border-white/10 bg-slate-900/70 p-4 sm:grid-cols-3">
            <input
              type="search"
              value={busquedaRefugio}
              onChange={(e) => setBusquedaRefugio(e.target.value)}
              placeholder="Buscar por nombre, sector o entidad..."
              aria-label="Buscar refugio o punto seguro"
              className="h-10 rounded-xl border border-white/10 bg-slate-950 px-3 text-sm text-humo placeholder:text-slate-500"
            />

            <select
              value={tipoRefugio}
              onChange={(e) => setTipoRefugio(e.target.value)}
              aria-label="Filtrar por tipo de punto fijo"
              className="h-10 rounded-xl border border-white/10 bg-slate-950 px-3 text-sm text-humo"
            >
              <option value="todos">Todos los tipos</option>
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
              {refugiosFiltrados.map((p) => (
                <article key={p.id} className="rounded-2xl border border-white/10 bg-slate-900/70 p-4">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-sky-300">
                    {ETIQUETA_TIPO_PUNTO[p.tipo] || 'Punto seguro'}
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
              ))}
            </div>
          )}

          <BarraPaginacion
            pagina={paginaFijos}
            totalPaginas={totalPaginasFijos}
            totalRegistros={totalFijosBD}
            cargando={cargandoFijos}
            onCambiar={setPaginaFijos}
          />
        </section>

        {/* Brigadas médicas y entrega temporal (paginado máx. 6) */}
        <section id="brigadas" className="scroll-mt-28 border-t border-white/10 bg-slate-900/40">
          <div className="mx-auto max-w-6xl space-y-5 px-4 py-12">
            <div>
              <h2 className="text-2xl font-black sm:text-3xl">Brigadas médicas y entrega temporal</h2>
              <p className="mt-1 text-sm text-slate-400">
                Jornadas temporales de salud, alimentos y medicinas: revisa días, horario y sector.
              </p>
            </div>

            {cargandoTemp && tempBD.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-slate-900/50 p-6 text-center text-sm text-slate-400">
                Cargando brigadas y entregas temporales…
              </div>
            ) : tempBD.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/15 p-6 text-center text-sm text-slate-400">
                Por el momento no hay brigadas médicas ni entregas temporales activas registradas.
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
                        {ETIQUETA_TIPO_PUNTO[ev.tipo] || 'Atención temporal'}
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
          </div>
        </section>

        {/* Protocolos PAS */}
        <section id="protocolos" className="mx-auto max-w-6xl scroll-mt-28 space-y-5 px-4 py-12">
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
        </section>

        {/* Manual de uso */}
        <section id="manual" className="scroll-mt-28 border-y border-white/10 bg-slate-900/40">
          <div className="mx-auto max-w-6xl space-y-6 px-4 py-12">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-2xl font-black sm:text-3xl">Manual de uso</h2>
                <p className="mt-1 text-sm text-slate-400 sm:text-base">
                  Qué puedes hacer con PAS, ya seas ciudadano u operador.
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

            <div className="grid gap-4 lg:grid-cols-5">
              <div className="rounded-2xl border border-white/10 bg-slate-900/70 p-5 lg:col-span-3">
                <h3 className="text-lg font-black">Para ciudadanos y comunidades</h3>
                <ul className="mt-3 space-y-3">
                  {MANUAL_CIUDADANO.map((m) => (
                    <li key={m.titulo} className="flex gap-3 text-sm leading-snug">
                      <span className="mt-0.5 text-sky-300" aria-hidden="true">✓</span>
                      <span>
                        <b className="text-slate-100">{m.titulo}.</b>{' '}
                        <span className="text-slate-400">{m.desc}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-2xl border border-sky-400/30 bg-sky-500/10 p-5 lg:col-span-2">
                <h3 className="text-lg font-black text-sky-100">¿Eres operador?</h3>
                <p className="mt-1 text-sm text-sky-100/80">Con tu cuenta puedes:</p>
                <ul className="mt-3 space-y-2 text-sm text-sky-100/90">
                  {MANUAL_OPERADOR.map((t) => (
                    <li key={t} className="flex gap-2">
                      <span aria-hidden="true">•</span>
                      <span>{t}</span>
                    </li>
                  ))}
                </ul>
                <Link
                  to={usuario ? '/dashboard' : '/login'}
                  className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-sky-500 px-4 text-sm font-black text-slate-950 hover:bg-sky-400"
                >
                  {usuario ? 'Ir al Dashboard' : 'Acceso operadores'}
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Directorio de emergencias */}
        <section id="directorio" className="scroll-mt-28">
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