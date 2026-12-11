# PAS — Guía técnica de desarrollo
(Hecho y analizado con apoyo de la IA y revisado por Daniel)
> Documento de referencia para comprender la arquitectura, las tecnologías, la organización del código y las oportunidades de mejora del MVP de PAS.

## 1. Visión general del proyecto

PAS es una aplicación web orientada a la coordinación y consulta de información relacionada con incidentes, reportes ciudadanos, puntos seguros y condiciones meteorológicas. El MVP reúne una interfaz cartográfica, formularios de captura, clasificación automática de prioridad, gestión de usuarios y mecanismos de persistencia y sincronización.

La aplicación está construida principalmente como un **frontend React** que consume servicios de **Supabase**, complementado por funciones de servidor desplegables en **Vercel**. La experiencia cartográfica utiliza Leaflet y la interfaz se estiliza con Tailwind CSS.

El repositorio contiene tanto la aplicación cliente como las funciones de servidor, los recursos públicos de la PWA y un script de comprobación de lógica.

## 2. Tecnologías utilizadas

| Tecnología | Uso dentro del proyecto |
|---|---|
| JavaScript (ES Modules) | Lenguaje principal del cliente, la lógica de negocio y las funciones de servidor. |
| React 18 | Construcción de la interfaz mediante componentes y estado. |
| React DOM | Montaje de la aplicación en el documento HTML. |
| React Router DOM 6 | Navegación mediante rutas y protección de vistas según autenticación y rol. |
| Vite 5 | Servidor de desarrollo, integración con React y compilación de producción. |
| Tailwind CSS 3 | Utilidades de estilos y configuración de colores y tipografía. |
| PostCSS y Autoprefixer | Procesamiento de CSS y compatibilidad de propiedades. |
| Leaflet 1.9 | Representación de mapas, capas y elementos geográficos. |
| Supabase JS 2 | Acceso a Supabase Auth, base de datos, Storage y funciones RPC. |
| IndexedDB | Almacenamiento local de fotografías pendientes de sincronización. |
| localStorage / sessionStorage | Persistencia de colas, cachés y datos locales de la aplicación. |
| Vercel Serverless Functions | Endpoints de servidor para consultas meteorológicas y administración de usuarios. |
| Service Worker y Web App Manifest | Capacidades básicas de aplicación web progresiva (PWA) y uso con conectividad limitada. |
| Node.js | Ejecución del script de comprobación de lógica incluido en el repositorio. |

### Dependencias principales

Las dependencias de ejecución declaradas en `package.json` son `react`, `react-dom`, `react-router-dom`, `leaflet` y `@supabase/supabase-js`. Las herramientas de desarrollo incluyen `vite`, `@vitejs/plugin-react`, `tailwindcss`, `postcss` y `autoprefixer`.

No se identifica en el manifiesto una biblioteca de gestión global de estado adicional: parte del estado se administra con React y parte de la lógica de reportes mantiene un almacén externo suscrito mediante `useSyncExternalStore`.

## 3. Arquitectura general

La arquitectura se divide en tres áreas principales:

### 3.1 Aplicación cliente

Se encuentra en `src/`. React organiza la interfaz en páginas y componentes reutilizables. `App.jsx` define las rutas, aplica las protecciones de acceso y monta el proveedor de autenticación. Los módulos de `src/lib/` concentran autenticación, acceso a datos, reglas de prioridad, almacenamiento local y procesamiento meteorológico.

### 3.2 Servicios y persistencia

Supabase funciona como servicio externo para autenticación, perfiles, reportes, puntos seguros, almacenamiento de fotografías y operaciones RPC. El cliente utiliza la clave pública anon. Las operaciones administrativas que requieren privilegios elevados se ejecutan desde una función de servidor y no desde el navegador.

El navegador también conserva información local para soportar ciertos escenarios sin conexión. Las colas permiten mantener operaciones pendientes y procesarlas cuando vuelve la conectividad. Las fotografías se gestionan mediante un módulo específico que utiliza IndexedDB.

### 3.3 Funciones de servidor

La carpeta `api/` contiene endpoints compatibles con el modelo de funciones serverless de Vercel:

- `api/inamhi/inamhi.js`: consulta y entrega datos meteorológicos del INAMHI.
- `api/admin/usuarios.js`: permite listar, crear y cambiar el estado de usuarios mediante credenciales administrativas protegidas en el servidor.

Durante el desarrollo, Vite configura un proxy para las consultas al INAMHI. Ese proxy no ejecuta las funciones serverless de `api/`.

### Flujo simplificado de información

```text
Usuario
  │
  ▼
Interfaz React (src/pages y src/components)
  │
  ├── Navegación y sesión ──► React Router / Supabase Auth
  │
  ├── Reportes ─────────────► src/lib/reportes.js ──► Supabase
  │                              │
  │                              └──► Cola local y fotografías offline
  │
  ├── Puntos seguros ───────► src/lib/puntosSeguros.js ──► Supabase
  │                              └──► Caché y cola local
  │
  ├── Mapas y lluvia ───────► Leaflet / módulos WRF y cantones
  │                              └──► API INAMHI / proxy / datos de respaldo
  │
  └── Administración ───────► api/admin/usuarios.js ──► Supabase Admin
```

## 4. Organización del repositorio

```text
pas-mvp/
├── api/
│   ├── admin/
│   │   └── usuarios.js          # Endpoint administrativo de usuarios
│   └── inamhi/
│       └── inamhi.js            # Endpoint de consulta meteorológica
│
├── public/
│   ├── icon.svg                 # Icono de la aplicación
│   ├── manifest.webmanifest     # Metadatos de instalación PWA
│   └── sw.js                    # Service Worker y caché básica
│
├── scripts/
│   └── verificar-logica.mjs     # Comprobaciones de lógica sin navegador
│
├── src/
│   ├── components/              # Componentes visuales reutilizables
│   ├── lib/                     # Servicios, reglas y lógica de dominio
│   ├── pages/                   # Vistas principales de la aplicación
│   ├── App.jsx                  # Rutas, protección y sincronización global
│   ├── index.css                # Estilos globales y clases compartidas
│   └── main.jsx                 # Punto de entrada de React
│
├── index.html                  # Documento HTML base
├── package.json                # Dependencias y scripts
├── postcss.config.js           # Configuración de PostCSS
├── tailwind.config.js          # Tema y rutas de escaneo de Tailwind
├── vercel.json                 # Encabezados HTTP de despliegue
└── vite.config.js               # Configuración de Vite y proxy INAMHI
```

### 4.1 Páginas (`src/pages/`)

| Archivo | Responsabilidad identificada |
|---|---|
| `Login.jsx` | Acceso de usuarios. |
| `Restablecer.jsx` | Flujo de restablecimiento de contraseña. |
| `Dashboard.jsx` | Tablero principal. |
| `Reportar.jsx` | Captura de reportes. |
| `PuntosSeguros.jsx` | Consulta y gestión de puntos seguros desde la interfaz. |
| `Comunidad.jsx` | Vista de información comunitaria. |
| `Admin.jsx` | Administración. |
| `SolicitudesEdicion.jsx` | Gestión de solicitudes de edición de reportes. |

### 4.2 Componentes (`src/components/`)

| Archivo | Responsabilidad identificada |
|---|---|
| `MapaMonitoreo.jsx` | Mapa para el monitoreo de reportes. |
| `MapaPreventivo.jsx` | Mapa de información preventiva. |
| `MiniMapa.jsx` | Representación cartográfica compacta. |
| `capaLluvia.js` | Lógica de capa de lluvia. |
| `PanelAdmin.jsx` | Panel visual administrativo. |
| `PanelTriaje.jsx` | Interfaz de triaje y prioridad. |
| `TimelineWRF.jsx` | Visualización temporal de datos WRF. |
| `Marca.jsx` | Elemento de identidad visual. |

### 4.3 Lógica y servicios (`src/lib/`)

| Archivo | Responsabilidad identificada |
|---|---|
| `supabase.js` | Inicialización del cliente Supabase con variables públicas. |
| `auth.js` | Contexto de autenticación, lectura de perfil, roles y control de inactividad. |
| `reportes.js` | Lectura, creación, edición, estado y sincronización de reportes. |
| `prioridad.js` | Reglas para calcular la prioridad de un reporte. |
| `puntosSeguros.js` | Consulta, caché y sincronización de puntos seguros. |
| `fotosOffline.js` | Persistencia local de fotografías pendientes mediante IndexedDB. |
| `imagen.js` | Utilidades relacionadas con imágenes. |
| `wrf.js` | Validación, lectura y generación de datos WRF simulados. |
| `useDatosClima.js` | Hook para consultar y mantener datos meteorológicos. |
| `cantones.js` | Datos y geometrías de cantones. |
| `config.js` | Configuración compartida y datos iniciales de demostración. |
| `umbral.js` | Lógica relacionada con umbrales. |

## 5. Construcción de los módulos principales

### 5.1 Inicio y navegación

`src/main.jsx` importa los estilos globales y los estilos de Leaflet, monta `App` mediante React DOM y registra el Service Worker únicamente en producción.

`src/App.jsx` utiliza `HashRouter` y declara las rutas de la aplicación. El componente `AuthProvider` expone el estado de autenticación. Los componentes `Protegida` y `SoloAdmin` restringen las vistas a usuarios autenticados y administradores, respectivamente. También se inicia el proceso de sincronización de reportes cuando cambia el usuario.

### 5.2 Autenticación y perfiles

`src/lib/supabase.js` crea una instancia del cliente Supabase. `src/lib/auth.js` integra Supabase Auth con la tabla `perfiles`, comprueba el estado activo y obtiene el rol. También contempla la recuperación de contraseña, la limpieza de claves locales heredadas y la confirmación de continuidad tras un periodo de inactividad.

La protección de rutas en React mejora la navegación y evita mostrar vistas no autorizadas, pero **no sustituye las políticas de seguridad de la base de datos**. La autorización real de las operaciones sobre datos debe estar garantizada por Supabase y por las funciones de servidor.

### 5.3 Reportes y clasificación de prioridad

`src/lib/reportes.js` concentra las operaciones de reportes y transforma los nombres de propiedades de JavaScript a los nombres de columnas de Supabase. Mantiene una representación local de operaciones pendientes, publica cambios mediante `useSyncExternalStore` y sincroniza la cola cuando hay conectividad.

`src/lib/prioridad.js` contiene la regla de clasificación. Según la lógica documentada en el proyecto:

- **Rojo:** personas atrapadas, colapso, agua por encima de un metro o agua dentro de la vivienda con personas vulnerables.
- **Amarillo:** agua dentro de la vivienda o daño parcial.
- **Verde:** los demás casos.

La prioridad, el código y los contadores de edición se describen como valores controlados por el servidor mediante la lógica de base de datos. El cliente también calcula una prioridad para representar reportes todavía no sincronizados.

### 5.4 Puntos seguros

`src/lib/puntosSeguros.js` gestiona la consulta y sincronización de puntos seguros, junto con mecanismos de caché y cola local. `src/lib/config.js` contiene puntos iniciales de demostración. Estos datos iniciales no deben confundirse con registros reales verificados.

### 5.5 Información meteorológica y mapas

`src/lib/wrf.js` valida la estructura de los datos WRF, permite consultar valores de la malla y genera datos simulados para respaldo. `src/lib/useDatosClima.js` administra la consulta, el caché y el historial utilizado por la interfaz. `src/lib/cantones.js` aporta información geográfica de cantones y geometrías de respaldo.

Los componentes cartográficos utilizan Leaflet. La aplicación puede trabajar con datos meteorológicos disponibles, datos guardados o una simulación. La simulación es útil para probar la interfaz, pero no representa un pronóstico real.

### 5.6 Administración desde el servidor

`api/admin/usuarios.js` es una función serverless que valida el token del usuario y comprueba que su perfil esté activo y tenga rol `admin`. Sus métodos contemplados son `GET`, `POST` y `PATCH`. La clave `SUPABASE_SERVICE_ROLE_KEY` se utiliza únicamente en el entorno del servidor.

`api/inamhi/inamhi.js` actúa como intermediario para las consultas meteorológicas y aplica controles de respuesta y manejo de errores. La configuración de desarrollo de Vite dispone de un proxy separado para el origen del INAMHI.

### 5.7 Funcionamiento PWA y modo sin conexión

`public/manifest.webmanifest` declara metadatos de la aplicación instalable. `public/sw.js` implementa una estrategia de red primero con respaldo en caché para solicitudes GET del mismo origen. Por su parte, los módulos de reportes y puntos seguros mantienen colas locales, y las fotografías pendientes se almacenan mediante IndexedDB.

Estas capacidades no equivalen a una sincronización completa de toda la aplicación: dependen del almacenamiento del navegador, de la disponibilidad de los servicios y de la lógica de cada módulo.

## 6. Datos y servicios externos

El cliente espera una configuración de Supabase que incluya, como mínimo, los siguientes recursos:

- `perfiles`: vinculado a los usuarios de Auth y con información de nombre, rol y estado activo.
- `reportes`: con los campos utilizados por `src/lib/reportes.js`, entre ellos ubicación, nivel de agua, estado de vivienda, prioridad, estado, fotografía e identificador de cliente.
- `puntos_seguros`: con información de ubicación, tipo, capacidad, contacto, horario y estado.
- Bucket de Storage `reportes-fotos`.
- Funciones RPC `aprobar_edicion_reporte`, `rechazar_edicion_reporte` y `solicitar_edicion_reporte`.
- Trigger de creación de perfiles identificado en el código como `on_auth_user_created`.

**Límite del repositorio:** no se incluyen migraciones SQL ni políticas RLS de Supabase. Por ello, la estructura exacta de la base de datos y sus reglas de autorización no pueden verificarse únicamente desde este código.

## 7. Configuración de variables de entorno

Para el cliente se utilizan:

```dotenv
VITE_SUPABASE_URL=https://TU-PROYECTO.supabase.co
VITE_SUPABASE_ANON_KEY=TU_CLAVE_PUBLICA_ANON
```

La función administrativa necesita variables de servidor:

```dotenv
SUPABASE_URL=https://TU-PROYECTO.supabase.co
SUPABASE_SERVICE_ROLE_KEY=TU_CLAVE_PRIVADA_DE_SERVIDOR
```

La clave `service_role` no debe exponerse en variables `VITE_`, en archivos del frontend ni en el repositorio.

## 8. Scripts disponibles

| Comando | Función |
|---|---|
| `npm run dev` | Inicia el servidor de desarrollo de Vite en la red local. |
| `npm run build` | Genera la compilación de producción en `dist/`. |
| `npm run preview` | Sirve localmente la compilación generada. |
| `npm run test:logica` | Ejecuta las comprobaciones de lógica incluidas en `scripts/verificar-logica.mjs`. |

El script de lógica verifica reglas de prioridad, estructura de datos WRF simulados, georreferenciación de celdas y escala de colores de lluvia. No constituye una suite integral de pruebas de la aplicación.

## 9. Quince aspectos del código que se pueden pulir

La siguiente lista propone oportunidades de mejora identificadas a partir de la estructura y los módulos presentes. No significa que todos sean errores actuales ni que deban resolverse en un único cambio. Se priorizan mantenibilidad, confiabilidad, seguridad y capacidad de evolución.

| N.º | Área | Mejora propuesta | Beneficio esperado |
|---:|---|---|---|
| 1 | Arquitectura de `src/lib/` | Separar con mayor claridad reglas de dominio, acceso a datos, almacenamiento local y coordinación de sincronización. En particular, revisar la responsabilidad amplia de `reportes.js`. | Menor acoplamiento y módulos más fáciles de mantener y probar. |
| 2 | Gestión de estado de reportes | Documentar y formalizar el almacén externo de `reportes.js`: estados, eventos, suscripciones, ciclo de carga y criterios de actualización. | Comportamiento más predecible entre componentes y menos efectos secundarios difíciles de rastrear. |
| 3 | Cola offline de reportes | Definir un contrato explícito para cada elemento de la cola: identificador, usuario, operación, fecha, reintentos, error y estado de sincronización. | Mejor trazabilidad y recuperación ante fallos. |
| 4 | Sincronización y conflictos | Establecer reglas para conflictos entre cambios locales y remotos, duplicados, reintentos y operaciones que el servidor rechaza. | Menor riesgo de pérdida o duplicación de información. |
| 5 | Persistencia local | Centralizar el acceso a `localStorage` e IndexedDB, versionar los formatos guardados y contemplar datos corruptos, almacenamiento lleno y migraciones locales. | Mayor robustez ante cambios de versión y limitaciones del navegador. |
| 6 | Fotografías offline | Revisar el ciclo completo de imágenes: validación, tamaño, formato, compresión, identificadores, carga, asociación al reporte y limpieza de archivos temporales. | Menor consumo de almacenamiento y sincronización más confiable. |
| 7 | Autenticación | Simplificar y documentar los estados de sesión en `auth.js`, especialmente recuperación de contraseña, inactividad, errores transitorios y cambios de usuario. | Flujo de acceso más fácil de comprender y menor posibilidad de estados inconsistentes. |
| 8 | Autorización y seguridad | Auditar las políticas RLS, permisos de Storage y funciones RPC; comprobar que cada operación sensible se valide en servidor y no dependa solo de la protección de rutas. | Protección efectiva de datos y operaciones por rol. |
| 9 | API administrativa | Separar validación de entrada, autenticación/autorización, lógica de negocio y respuestas HTTP en `api/admin/usuarios.js`. Revisar también el límite de peticiones en un entorno serverless distribuido. | Endpoint más mantenible y controles de abuso más consistentes. |
| 10 | API meteorológica | Unificar el manejo de errores, tiempos de espera, validación de respuestas, caché y límites de consulta entre el proxy de desarrollo y la función de producción. | Menos diferencias entre desarrollo y despliegue y mayor tolerancia a fallos externos. |
| 11 | Datos WRF | Definir un contrato de datos documentado para la malla, unidades, fechas, pasos temporales y procedencia; distinguir de forma visible datos reales, históricos y simulados. | Interpretación meteorológica más segura y menos ambigüedad en la interfaz. |
| 12 | Geografía y mapas | Consolidar la carga de geometrías y capas, documentar el origen y precisión de los límites cantonales y revisar el rendimiento con conjuntos de datos grandes. | Mapas más consistentes y mejor rendimiento. |
| 13 | Componentes React | Revisar componentes extensos para extraer subcomponentes y hooks por responsabilidad; evitar duplicación de lógica de presentación y de acceso a datos. | Reutilización y facilidad de mantenimiento. |
| 14 | Pruebas automatizadas | Ampliar `verificar-logica.mjs` y añadir pruebas para colas, sincronización, permisos, validaciones, APIs y flujos críticos de usuario. | Detección temprana de regresiones y mayor confianza al modificar el sistema. |
| 15 | Tipado y contratos | Incorporar gradualmente TypeScript o, como paso intermedio, esquemas de validación y contratos compartidos para reportes, perfiles, puntos seguros y respuestas API. | Menos errores por estructuras inconsistentes entre frontend, backend y base de datos. |

### Orden sugerido de atención

Como criterio general, conviene abordar primero los aspectos que protegen la integridad de los datos y el acceso: **8, 3, 4, 7 y 9**. Después, mejorar la arquitectura y los contratos: **1, 2, 5, 13 y 15**. Finalmente, fortalecer integraciones, mapas y cobertura de pruebas: **6, 10, 11, 12 y 14**.

Este orden es una propuesta técnica de priorización, no una afirmación de que las demás áreas sean secundarias para el producto.

## 10. Límites técnicos conocidos del MVP

- El repositorio no contiene las migraciones SQL ni las políticas RLS de Supabase.
- Los puntos seguros de configuración inicial son datos de demostración y requieren validación antes de uso operativo.
- Los datos meteorológicos pueden proceder de una consulta actual, de un respaldo histórico o de una simulación.
- Las geometrías cantonales de respaldo se describen como aproximadas.
- Los datos comunitarios y directorios deben verificarse antes de su publicación o uso real.
- Las colas locales dependen del almacenamiento del navegador y no constituyen una base central compartida entre dispositivos.
- La propuesta funcional y el MVP no tienen exactamente el mismo alcance: no se debe documentar como implementado un flujo de validación territorial, asignación institucional o registro de ayuda entregada si no existe en el código y en el esquema disponible.
- Existe una diferencia de expansión del acrónimo PAS entre materiales del proyecto: la presentación utiliza «Proteger, Asistir, Socorrer», mientras que la interfaz utiliza «Proteger, Avisar, Socorrer». Debe definirse una forma oficial antes de unificar textos e identidad.

## 11. Criterios para contribuir al proyecto

Al realizar cambios en el repositorio:

1. Identificar si la modificación corresponde a una página, un componente, una regla de negocio, un servicio o una función de servidor.
2. Mantener separada la lógica de dominio de los detalles visuales y de infraestructura siempre que sea posible.
3. Si se modifica el modelo de datos, revisar las consultas del cliente, las funciones RPC, las políticas RLS y los recursos de Storage correspondientes.
4. Si se modifica la sincronización offline, comprobar tanto el escenario con conexión como la recuperación después de una interrupción.
5. Si se modifican las funciones de `api/`, validar su comportamiento en un entorno compatible con Vercel.
6. Ejecutar las comprobaciones de lógica disponibles y la compilación de producción.
7. Actualizar esta guía cuando cambien la arquitectura, los contratos de datos o las responsabilidades de los módulos.

---

**Documento:** Guía técnica de desarrollo de PAS  
**Base de revisión:** estructura del repositorio `pas-mvp`, manifiesto de dependencias y código fuente disponible.  
**Alcance:** documentación de la implementación visible en el repositorio; no certifica la configuración externa de Supabase ni los servicios desplegados.
