import { useState } from 'react';
import { Link } from 'react-router-dom';
import { LogoPAS, NombrePAS, InsigniaModoDatos } from '../components/Marca.jsx';
import MapaPreventivo from '../components/MapaPreventivo.jsx';
import { ESCALA_LLUVIA } from '../lib/config.js';
import { useDatosClima } from '../lib/useDatosClima.js';
import { usePuntosSeguros } from '../lib/puntosSeguros.js';
import { leerUmbral } from '../lib/umbral.js';
import { useAuth } from '../lib/auth.js';

const DIRECTORIO_EMERGENCIAS = [
  {
    id: 'ecu-911',
    nombre: 'ECU 911',
    canal: '911',
    telHref: 'tel:911',
    funcion: 'Emergencias 24 horas: ambulancias, policía, rescate y gestión de riesgos.',
    color: '#DC2626',
  },
  {
    id: 'policia-nacional',
    nombre: 'Policía Nacional',
    canal: '101',
    telHref: 'tel:101',
    funcion: 'Seguridad ciudadana y auxilio policial directo.',
    color: '#0284C7',
  },
  {
    id: 'bomberos-gye',
    nombre: 'Cuerpo de Bomberos de Guayaquil',
    canal: '102',
    telHref: 'tel:102',
    funcion: 'Incendios, rescate, materiales peligrosos y emergencias médicas prehospitalarias.',
    color: '#EA580C',
  },
  {
    id: 'cte',
    nombre: 'Comisión de Tránsito del Ecuador (CTE)',
    canal: '103',
    telHref: 'tel:103',
    funcion: 'Siniestros viales y control en vías/carreteras.',
    color: '#D97706',
  },
  {
    id: 'sngr-defensa-civil',
    nombre: 'Secretaría Nacional de Gestión de Riesgos / Defensa Civil',
    canal: '911',
    telHref: 'tel:911',
    funcion: 'Coordinación ante inundaciones, desastres naturales y alertas de riesgo.',
    color: '#B91C1C',
  },
  {
    id: 'segura-ep',
    nombre: 'Segura EP (Central / Atención)',
    canal: '(+593) 4-372-8660',
    telHref: 'tel:+59343728660',
    funcion: 'Empresa Pública Municipal para la Gestión de Riesgos y Control de Seguridad de Guayaquil.',
    color: '#0369A1',
  },
  {
    id: 'alcaldia-181',
    nombre: 'Alcaldía de Guayaquil — Línea 181',
    canal: '181 / WhatsApp 0980-181-181',
    telHref: 'tel:181',
    funcion: 'Reportes y trámites de servicios municipales 24/7 (no reemplaza al 911 en emergencias).',
    color: '#0F766E',
  },
];

const DIRECTORIO_SALUD_APOYO = [
  {
    id: 'msp',
    nombre: 'Ministerio de Salud Pública (MSP)',
    canal: '171',
    telHref: 'tel:171',
    funcion: 'Línea gratuita para citas médicas, información sanitaria y orientación en salud pública.',
    color: '#0284C7',
  },
  {
    id: 'cruz-roja',
    nombre: 'Cruz Roja Ecuatoriana',
    canal: '131 / 132',
    telHref: 'tel:131',
    funcion: 'Primeros auxilios, atención prehospitalaria, ambulancias y ayuda humanitaria.',
    color: '#DC2626',
  },
  {
    id: 'acnur',
    nombre: 'ACNUR Ecuador (Canal oficial)',
    canal: 'WhatsApp +593 23 42 01 20 · ayudaecuador@unhcr.org',
    telHref: null,
    funcion: 'Información y orientación gratuita para personas refugiadas y solicitantes de asilo.',
    color: '#1D4ED8',
  },
];

const SERVICIOS_BASICOS_GYE = [
  {
    id: 'cnel-ep',
    nombre: 'CNEL EP (Energía eléctrica)',
    canal: '1800-363532 / (04) 2412353',
    telHref: 'tel:1800363532',
    funcion: 'Reportes de cortes o fallas eléctricas.',
    color: '#D97706',
  },
  {
    id: 'interagua',
    nombre: 'Interagua (Agua potable y alcantarillado)',
    canal: '(04) 2241140 y 134',
    telHref: 'tel:042241140',
    funcion: 'Fugas de agua potable y novedades de alcantarillado.',
    color: '#0284C7',
  },
  {
    id: 'urvaseo',
    nombre: 'Urvaseo (Recolección de residuos y limpieza urbana)',
    canal: '(04) 602-0555 / 1800-URVASEO (1800-878273) / WhatsApp 096-299-2992',
    telHref: 'tel:046020555',
    funcion: 'Recolección de residuos y limpieza urbana.',
    color: '#16A34A',
  },
];

const PROTOCOLOS = [
  {
    fase: 'ANTES',
    titulo: 'Proteger',
    color: '#0284C7',
    icono: '🛡',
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
    icono: '🚨',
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
    icono: '🤝',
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

const TABS = [
  ['directorio', '📞 Directorio'],
  ['mapa', '🗺 Mapa preventivo'],
  ['protocolos', '📘 Protocolos PAS'],
];

function TarjetaContacto({ item }) {
  const contenido = (
    <div
      className="flex min-h-[96px] items-start justify-between gap-3 rounded-2xl p-4 text-white shadow-lg transition"
      style={{ background: item.color }}
    >
      <div className="min-w-0 flex-1">
        <div className="text-lg font-black leading-tight">{item.nombre}</div>
        <div className="mt-1 text-sm leading-snug opacity-95">{item.funcion}</div>
        <div className="mt-2 inline-block rounded-lg bg-black/25 px-2.5 py-1 text-xs font-extrabold tracking-wide">
          {item.canal}
        </div>
      </div>
      {item.telHref && (
        <span className="shrink-0 rounded-xl bg-black/25 px-3 py-2 text-2xl" aria-hidden>
          📞
        </span>
      )}
    </div>
  );

  if (item.telHref) {
    return (
      <a href={item.telHref} className="block transition active:scale-[0.98]">
        {contenido}
      </a>
    );
  }
  return contenido;
}

export default function Comunidad() {
  const { usuario } = useAuth();
  const [tab, setTab] = useState('directorio');
  const clima = useDatosClima();
  const puntosSeguros = usePuntosSeguros();
  const umbral = leerUmbral();

  return (
    <div className="flex min-h-full flex-col bg-humo">
      <header className="sticky top-0 z-[1100] bg-pizarra text-humo shadow-lg">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <LogoPAS tamano={36} />
          <NombrePAS subtitulo={false} />
          <div className="ml-auto flex items-center gap-2">
            {usuario && (
              <>
                <Link to="/reportar" className="hidden rounded-xl bg-cian px-4 py-2.5 text-sm font-bold sm:block">
                  Formulario de campo
                </Link>
                <Link to="/puntos-seguros" className="hidden rounded-xl bg-white/10 px-3.5 py-2.5 text-sm font-bold hover:bg-white/20 md:block">
                  Puntos seguros
                </Link>
              </>
            )}
            <Link
              to={usuario ? '/dashboard' : '/login'}
              className="rounded-xl bg-white/10 px-4 py-2.5 text-sm font-bold hover:bg-white/20"
            >
              {usuario ? '← Dashboard' : 'Acceso operadores'}
            </Link>
          </div>
        </div>
        <nav className="mx-auto grid max-w-5xl grid-cols-3 gap-1 px-2 pb-2" role="tablist" aria-label="Secciones del Hub Ciudadano">
          {TABS.map(([k, t]) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              type="button"
              onClick={() => setTab(k)}
              className={`min-h-[52px] rounded-xl px-1 text-sm font-extrabold transition sm:text-base ${
                tab === k ? 'bg-cian text-white' : 'bg-pizarra-700 text-slate-300 hover:bg-pizarra-600'
              }`}
            >
              {t}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 space-y-6 p-4">
        {tab === 'directorio' && (
          <section className="space-y-6">
            <div>
              <h1 className="text-2xl font-black">Directorio de emergencia</h1>
              <p className="text-slate-600">Toca un contacto con teléfono para llamar directamente.</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {DIRECTORIO_EMERGENCIAS.map((d) => (
                  <TarjetaContacto key={d.id} item={d} />
                ))}
              </div>
              <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
                En caso de peligro inmediato para la vida, llama primero al <b>911</b>.
              </p>
            </div>

            <div>
              <h2 className="text-xl font-black">Salud y orientación humanitaria</h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {DIRECTORIO_SALUD_APOYO.map((d) => (
                  <TarjetaContacto key={d.id} item={d} />
                ))}
              </div>
            </div>

            <div>
              <h2 className="text-xl font-black">Servicios básicos útiles en Guayaquil</h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {SERVICIOS_BASICOS_GYE.map((d) => (
                  <TarjetaContacto key={d.id} item={d} />
                ))}
              </div>
            </div>
          </section>
        )}

        {tab === 'mapa' && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h1 className="text-2xl font-black">Mapa preventivo</h1>
                <p className="text-slate-600">Zonas con lluvia intensa pronosticada (≥ {umbral} mm en 3 h), albergues y centros de acopio.</p>
              </div>
              <InsigniaModoDatos modo={clima.modo} />
            </div>

            <div className="h-[58vh] min-h-[360px] overflow-hidden rounded-2xl border-2 border-slate-300 shadow">
              <MapaPreventivo
                wrf={clima.wrf}
                cantones={clima.cantones}
                puntosSeguros={puntosSeguros}
                umbral={umbral}
              />
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <span className="flex items-center gap-2 font-bold">
                <i className="flex h-6 w-6 items-center justify-center rounded-md bg-cian text-xs text-white">⌂</i> Albergue / punto seguro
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
                className="rounded-xl bg-white px-3.5 py-2 text-xs font-extrabold text-pizarra shadow-xs ring-1 ring-slate-300 hover:bg-slate-50"
              >
                Alertas Ecuador: Zonas expuestas ↗
              </a>
              <a
                href="https://alertasecuador.gob.ec/el_nino/alista-tu-plan-familiar/"
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-xl bg-white px-3.5 py-2 text-xs font-extrabold text-pizarra shadow-xs ring-1 ring-slate-300 hover:bg-slate-50"
              >
                Alertas Ecuador: Plan familiar ↗
              </a>
            </div>

            <p className="text-xs text-slate-500">
              Por privacidad, este mapa no muestra datos ni ubicaciones de familias que han reportado afectaciones. Los puntos marcados corresponden a albergues o centros de acopio registrados o de referencia.
            </p>
          </section>
        )}

        {tab === 'protocolos' && (
          <section>
            <h1 className="text-2xl font-black">Protocolos PAS de autoprotección</h1>
            <p className="text-slate-600">Qué hacer ante una inundación.</p>
            <div className="mt-4 grid gap-4 lg:grid-cols-3">
              {PROTOCOLOS.map((p) => (
                <article key={p.fase} className="overflow-hidden rounded-2xl bg-white shadow-lg ring-1 ring-slate-200">
                  <div className="flex items-center gap-3 p-4 text-white" style={{ background: p.color }}>
                    <span className="text-4xl" aria-hidden>{p.icono}</span>
                    <div>
                      <div className="text-xs font-extrabold tracking-widest opacity-90">{p.fase}</div>
                      <div className="text-xl font-black leading-tight">{p.titulo}</div>
                    </div>
                  </div>
                  <ol className="space-y-3 p-4">
                    {p.pasos.map((t, i) => (
                      <li key={i} className="flex gap-3 text-base leading-snug">
                        <span
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-black text-white"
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
        )}
      </main>

      <footer className="px-4 py-4 text-center text-xs text-slate-500">PAS · Proteger, Avisar, Socorrer — Prototipo funcional</footer>
    </div>
  );
}