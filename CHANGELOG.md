# Changelog — PAS (Proteger, Avisar, Socorrer)

Historial consolidado de funcionalidades, integraciones y ajustes del sistema.

> Las fechas marcadas con `AAAA-MM-DD ?` son estimadas: confírmalas con `git log` (o el historial de commits en GitHub) antes de publicar este archivo.

## [Unreleased / En desarrollo]

### Landing pública (2026-12-11 → en curso)
- La landing pasa a ser la página principal (`/`); `/login` queda como "Acceso operadores" y `*` redirige a `/`.
- Página única con anclas: Hero, ¿Qué es PAS? (Proteger / Avisar / Socorrer), Cómo reportar, Mapa preventivo, Protocolos, Manual de uso y Directorio de emergencia.
- QR y enlace directo al bot de Telegram, enlaces de descarga de Telegram (Android, iPhone y otras plataformas) y aviso de "Próximamente" para WhatsApp.
- Mapa preventivo embebido (lluvia pronosticada, albergues y centros de acopio) sin exponer datos de familias.
- Navegación con scroll manual compatible con `HashRouter` y menú horizontal para celular.
- Pendiente: PDF del manual (`MANUAL_PDF`) y verificación de teléfonos del directorio.

### Pre-amenazas, evidencia en Telegram y publicación informativa
- Se incorporó el selector de foto o video (hasta 20 MB) en `PreAmenazas.jsx` para registro desde la web por operadores/admins.
- Se habilitó el respaldo de evidencias multimedia de amenazas hacia la Sala de Evidencias en Telegram con protección de contenido (`protect_content`), persistiendo `photo_file_id`, `video_file_id` y `staff_message_id` en `pre_amenazas` sin almacenar archivos públicos en la web.
- Se integró la publicación de amenazas confirmadas al canal informativo `@PAS_informativo` omitiendo datos privados.
- Se ajustó la política RLS `pre_amenazas_insert_staff` en Supabase para permitir el ingreso directo en estado `confirmada` cuando `origen = 'operador_web'`, manteniendo el flujo de revisión (`pendiente_revision` / `en_triaje`) para ingresos provenientes del bot de Telegram.

### Bot de Telegram y flujo ciudadano
- Se conectó y activó el webhook del bot de Telegram (`/api/telegram/telegram-webhook`) con persistencia en Supabase (`pre_alertas` y `pre_amenazas`).
- Se implementó el flujo guiado de captura de ubicación, relato y evidencia multimedia (`esperando_foto`), guardando `photo_file_id` o `video_file_id` y notificando al personal interno.
- Los borradores del flujo conversacional se guardan en `telegram_borradores`; el bot avisa a un grupo de staff cuando llega una pre-alerta.

### Bandejas operativas, trazabilidad y resiliencia
- Se construyeron las vistas de gestión operativa (`PreAmenazas.jsx`, `PreAlertas.jsx` y módulos asociados) con filtros por estado, paginación, selección con mapa (`MiniMapa`), verificación, confirmación, descarte con motivo, reversión a pendiente y eliminación de descartadas.
- Emisión de reportes de pre-alerta (`EmitirReportePreAlerta.jsx`) y seguimiento de casos (`Seguimiento.jsx`).
- Se aplicó resiliencia offline-first (`localStorage` y colas de sincronización) y separación de entornos/ramas con despliegues en Vercel y base de datos en Supabase.

## [0.2.0] — Migración a Supabase y control de ediciones (fecha por confirmar, nov–dic 2026)

### Persistencia y reglas de negocio
- El CRUD de reportes migró de datos simulados a Supabase (`public.reportes`), con cola offline FIFO en `localStorage` y sincronización automática (`iniciarSincronizacion`).
- `/reportar` queda restringida a usuarios autenticados; el Hub Ciudadano (`/comunidad`) se conserva con o sin login, independiente de los reportes.
- Código de reporte generado en servidor (formato `PAS-0001`) y prioridad recalculada por trigger SQL.
- Fotos de reportes en Supabase Storage (bucket privado `reportes-fotos`); fotos pendientes offline en IndexedDB y ediciones offline del mismo reporte fusionadas en un solo `UPDATE`.

### Roles y permisos
- Operador: lee y edita solo sus reportes, con máximo 3 ediciones de contenido (cambiar estado no cuenta). Admin: acceso total y sin límite de ediciones.
- Flujo de solicitud de edición: el operador solicita, el admin aprueba (se otorga 1 edición extra) o rechaza (`SolicitudesEdicion.jsx`). Solo el admin reabre casos atendidos.
- Nuevas columnas de control: `edicion_habilitada`, `ediciones_realizadas`, `ediciones_permitidas`, `solicitud_edicion`, `solicitud_motivo`, `id_cliente`, `solicitud_en`, `aprobado_por`, `aprobado_en`.
- Panel de administración (`Admin.jsx`), gestión de entidades (`Entidades.jsx`) y restablecimiento de contraseña (`Restablecer.jsx`).

## [0.1.0] — MVP inicial (2026-11-28 ? → demo)

### Base del prototipo
- Proyecto base con React + Tailwind CSS + Leaflet (Vite), interfaz completa en español, a partir de la idea del product owner.
- Módulos: `/login`, `/dashboard`, `/reportar`, `/comunidad`, con roles admin y operador.
- Mapa con datos de lluvia WRF y cantones del INAMHI, con respaldo simulado cuando no hay conexión (`InsigniaModoDatos`).
- Puntos seguros (albergues y centros de acopio) y umbral de lluvia configurable.
- Botones y campos grandes pensados para uso bajo estrés y desde el celular.

### Control anti-duplicados y entrega de ayuda
- Validación para evitar reportes repetidos del mismo hogar.
- Cada reporte genera un QR único (para pegar en la vivienda) que las autoridades escanean para consultar los datos y controlar la entrega de ayuda, evitando fraudes o pérdida de alimentos.

### Despliegue
- Repositorio en GitHub y despliegue en Vercel.