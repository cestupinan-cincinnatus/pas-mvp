# PAS — Plataforma de Alerta y Seguimiento

Sistema web y bot de Telegram orientado al registro, verificación, triaje y seguimiento de incidentes y amenazas externas (como riesgos en vía, infraestructura o eventos climáticos) con persistencia en Supabase y respaldo de evidencias en Telegram.

## Características principales

- **Registro y gestión de pre-amenazas y amenazas:** flujo de revisión por estados (`pendiente_revision`, `en_triaje`, `confirmada`, `descartada`) con registro directo desde la web para operadores/administradores y captura de reportes desde Telegram.
- **Evidencia multimedia respaldada en Telegram:** las fotos o videos subidos desde la web o el bot se envían a la Sala de Evidencias de Telegram con protección de contenido, guardando en base de datos los identificadores (`photo_file_id` / `video_file_id` y `staff_message_id`) en lugar de alojar archivos públicos en el frontend.
- **Difusión informativa controlada:** publicación de amenazas confirmadas en `@PAS_informativo` sin exponer datos personales ni sensibles.
- **Geolocalización y mapa interactivo:** captura de coordenadas por GPS o selección en mapa para ubicar el sector y la referencia del incidente.
- **Seguridad con Row-Level Security (RLS):** políticas en Supabase diferenciadas para el personal autenticado y activo (`perfiles`) según el origen y estado del registro.

## Stack tecnológico

- **Frontend:** React, Vite, Tailwind CSS
- **Backend / Serverless:** Node.js (endpoints API desplegados en Vercel)
- **Base de datos y autenticación:** Supabase (PostgreSQL + Auth + RLS)
- **Mensajería y respaldo de evidencia:** Telegram Bot API

## Variables de entorno requeridas

Configura las variables correspondientes en tu entorno local y en Vercel (sin publicar secretos en el repositorio):

- `SUPABASE_URL` / `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `TELEGRAM_BOT_TOKEN`
- Identificadores de destinos de Telegram (sala de evidencias / staff y canal informativo) configurados en las variables de entorno del servidor.

## Desarrollo local

```bash
npm install
npm run dev
