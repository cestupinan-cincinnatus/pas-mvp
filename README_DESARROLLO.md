# Guía de desarrollo

Esta guía explica cómo preparar el entorno, recorrer el código y conectar los servicios que necesita PAS. Para entender la propuesta y sus límites funcionales, consulta también [README.md](README.md) y la [presentación ejecutiva](Presentación%20Ejecutiva%20-%20Proyecto%20PAS.pdf).

## Relación entre la propuesta y el MVP

La presentación describe un piloto de coordinación territorial en Guayaquil con tablero de incidentes, red de puntos seguros, visor de lluvia y captura móvil. El código cubre el mapa de reportes, la priorización automática, los puntos seguros, el visor WRF y la captura móvil con GPS/fotografía. También incorpora colas locales para reportes, fotos y puntos seguros.

Hay diferencias importantes con el modelo propuesto:

- El documento incluye registro y validación territorial. En el código, un reporte nuevo queda `pendiente`; no hay un estado separado que registre su verificación en campo.
- Los estados implementados son `pendiente`, `en_atencion` y `atendido`. `Por verificar` y `Verificado`, también descritos en la presentación, no aparecen como estados del MVP.
- La propuesta asigna equipos y registra qué organización atiende cada punto. No se encontró en el código un flujo de asignación institucional ni un registro de despliegue.
- La presentación plantea métricas sobre la ayuda entregada. El modelo de reportes visible en el cliente no registra entregas ni instituciones responsables.
- La propuesta restringe los datos a entidades acreditadas. El cliente reconoce roles `operador` y `admin`, pero el acceso efectivo depende de las políticas Row Level Security de Supabase, que no están versionadas en este repositorio.

Estos puntos pueden servir como guía para priorizar trabajo futuro. No conviene describirlos como funciones ya implementadas.

## Requisitos

- Node.js 18 o superior y npm.
- Un proyecto Supabase preparado con las tablas, políticas, funciones SQL y almacenamiento que usa la aplicación.
- Para probar las funciones de servidor (`api/`), un entorno Vercel o su CLI local.

## Preparar el entorno

Desde esta carpeta (`pas-mvp`):

```bash
npm install
```

Crea un archivo `.env` en esta carpeta con las credenciales públicas de Supabase:

```dotenv
VITE_SUPABASE_URL=https://TU-PROYECTO.supabase.co
VITE_SUPABASE_ANON_KEY=TU_CLAVE_PUBLICA_ANON
```

La interfaz requiere ambas variables al iniciar. El prefijo `VITE_` expone los valores al cliente: usa únicamente la clave pública anon y configura las políticas de acceso en Supabase.

La función `api/admin/usuarios.js` también requiere estas variables de servidor:

```dotenv
SUPABASE_URL=https://TU-PROYECTO.supabase.co
SUPABASE_SERVICE_ROLE_KEY=TU_CLAVE_PRIVADA_DE_SERVIDOR
```

`SUPABASE_SERVICE_ROLE_KEY` debe mantenerse en el servidor. No la pongas en variables `VITE_`, en el código del frontend ni en el repositorio.

## Comandos

```bash
npm run dev          # inicia Vite en la red local
npm run build        # genera la versión de producción en dist/
npm run preview      # sirve localmente la compilación de dist/
npm run test:logica  # ejecuta verificaciones de lógica incluidas en el repo
```

## Mapa del código

```text
src/
  App.jsx                 rutas y protección de páginas
  pages/                  login, tablero, reportes, comunidad y administración
  components/             mapas, paneles y elementos reutilizables
  lib/                    autenticación, datos, reglas y conexión con Supabase
api/
  inamhi/inamhi.js        proxy de servidor para datos WRF y cantones
  admin/usuarios.js       gestión de cuentas desde funciones de servidor
public/
  sw.js                   caché básica para abrir la app sin conexión
  manifest.webmanifest    metadatos de instalación como PWA
scripts/
  verificar-logica.mjs    comprobaciones de prioridad, WRF y escala de lluvia
```

### Módulos importantes

- `src/lib/reportes.js`: reportes, cambios de estado y cola de sincronización. Las fotos pendientes usan IndexedDB por medio de `fotosOffline.js`.
- `src/lib/prioridad.js`: reglas de prioridad. Rojo incluye personas atrapadas, colapso, agua sobre un metro o agua dentro de la vivienda con personas vulnerables; amarillo incluye agua dentro de la vivienda o daño parcial; los demás casos quedan en verde.
- `src/lib/wrf.js` y `src/lib/useDatosClima.js`: consulta, validación, caché e historial local del pronóstico; usan simulación si no hay datos válidos.
- `src/lib/cantones.js`: carga límites cantonales y conserva geometrías de respaldo para Guayas.
- `src/lib/puntosSeguros.js`: sincronización de puntos seguros y cola local. `src/lib/config.js` contiene los puntos iniciales de demostración.
- `src/lib/auth.js`: autenticación y lectura de perfil mediante Supabase Auth.
- `src/pages/` y `src/components/`: interfaz, navegación y vistas. `App.jsx` declara las rutas y protege páginas según el rol.

## Servicios y datos requeridos

El cliente espera que Supabase tenga al menos:

- `perfiles`, vinculado al usuario de Auth y con campos `nombre`, `rol` y `activo`.
- `reportes`, con los campos que transforma `src/lib/reportes.js`, como `nivel_agua`, `estado_vivienda`, `prioridad`, `estado`, `foto_url` e `id_cliente`. El código espera que la base genere o controle valores como prioridad, código y contadores de edición.
- `puntos_seguros`, con datos de ubicación, tipo, capacidad, contacto, horario y estado.
- El bucket de Storage `reportes-fotos`.
- Las funciones RPC `aprobar_edicion_reporte` y `rechazar_edicion_reporte`; la app también llama `solicitar_edicion_reporte`.
- Un trigger de creación de perfiles referido en el código como `on_auth_user_created`.

Este repositorio no incluye migraciones SQL ni políticas de Supabase. Antes de desplegar, prepara el esquema, Row Level Security, las funciones y el trigger según las operaciones de `src/lib/reportes.js`, `src/lib/puntosSeguros.js`, `src/lib/auth.js` y `api/admin/usuarios.js`.

## Ejecutar localmente

```bash
npm run dev
```

Vite muestra la dirección local en la terminal y configura un proxy de desarrollo hacia el INAMHI (`vite.config.js`). Vite por sí solo no ejecuta las funciones serverless bajo `api/`; para probarlas, usa el entorno local de Vercel con las variables de servidor configuradas.

## Datos meteorológicos

En despliegue, la app consulta las rutas del INAMHI por `api/inamhi/inamhi.js`; durante desarrollo puede usar el proxy de Vite. `src/lib/wrf.js` valida la estructura, conserva hasta diez corridas históricas y usa este orden de respaldo: datos actuales, último dato guardado y simulación. La simulación permite recorrer la interfaz, pero no es un pronóstico real.

## Despliegue

El proyecto incluye `vercel.json` y funciones en `api/`, por lo que está preparado para Vercel. Configura las variables públicas para el cliente y las privadas de servidor para la función administrativa. Genera la compilación con `npm run build` y verifica el despliegue en su entorno destino.

## Añadir o modificar funciones

1. Ubica el cambio en una pantalla (`src/pages`), un componente reutilizable (`src/components`) o la lógica y servicios (`src/lib`).
2. Si cambia el modelo de datos, actualiza las operaciones y políticas de Supabase; las migraciones no están guardadas en este repo.
3. Si el cambio toca funciones serverless, pruébalo en un entorno Vercel; `vite dev` no ejecuta `api/`.
4. Ejecuta `npm run test:logica` para los módulos que cubre el script y `npm run build` para comprobar la compilación.

## Limitaciones a tener en cuenta

- Los puntos seguros de `config.js` son ficticios y sirven para demostración.
- La información meteorológica puede aparecer en modo histórico o simulado si falla el origen.
- Los respaldos cantonales están descritos como geometrías aproximadas de Guayas.
- Los números y directorios comunitarios necesitan verificación antes de su uso público.
- Las colas locales dependen del almacenamiento del navegador y no son una copia central compartida entre dispositivos.
- La presentación llama PAS a “Proteger, Asistir, Socorrer”; la interfaz dice “Proteger, Avisar, Socorrer”. Acordar una expansión antes de unificar textos o identidad visual.

