# PAS - Proteger, Asistir, Socorrer

PAS es una propuesta de articulación territorial para responder a inundaciones en Guayaquil. La presentación ejecutiva parte de un problema concreto: durante una emergencia los reportes pueden circular por canales informales, demorando la atención y haciendo que la ayuda se repita en unos lugares y falte en otros. PAS propone reunir información territorial para orientar la coordinación entre promotores comunitarios, organizaciones aliadas y autoridades.

El código de este repositorio es un prototipo funcional que materializa una parte de esa propuesta: permite consultar lluvia, registrar afectaciones georreferenciadas, priorizar casos y revisar puntos seguros desde una interfaz adaptable a móviles. Su propósito es apoyar la preparación y la coordinación comunitaria; no reemplaza los canales oficiales de emergencia ni la evaluación de las autoridades.

## ¿Qué permite hacer el prototipo?

- Consultar un mapa de precipitación WRF del INAMHI, con una línea de tiempo de pronóstico.
- Registrar afectaciones desde móvil, capturando GPS o marcando el mapa, condiciones de agua y vivienda, personas afectadas y evidencia fotográfica.
- Clasificar reportes en prioridades roja, amarilla y verde mediante reglas incluidas en el proyecto.
- Revisar reportes georreferenciados en un panel y actualizar su estado: pendiente, en atención o atendido.
- Consultar y registrar puntos seguros, albergues y centros de acopio.
- Usar una sección comunitaria con mapa preventivo, protocolos y directorios de referencia.
- Guardar reportes y fotografías pendientes en el dispositivo cuando no hay conexión y sincronizarlos al recuperarla.
- Administrar cuentas y solicitudes de edición con perfiles de operador y administrador.

## Recorrido de la aplicación

1. El operador inicia sesión y revisa el tablero de monitoreo.
2. Registra una afectación desde **Reportar**; puede obtener las coordenadas por GPS o marcar el mapa.
3. PAS calcula una prioridad inicial según las condiciones reportadas.
4. El equipo consulta y actualiza los casos desde el tablero.
5. La sección **Comunidad** ofrece una vista preventiva y recursos de referencia.

## Propuesta ejecutiva y alcance implementado

La presentación plantea un piloto con promotores que registran y validan alertas, organizaciones que asignan equipos y registran qué institución acude a cada punto, y acceso restringido a datos sensibles para entidades acreditadas. El código actual cubre el registro georreferenciado, la priorización, el monitoreo básico y puntos seguros, pero todavía no implementa todo ese modelo:

- Un reporte nuevo queda en estado **pendiente**; no hay un estado o flujo separado de verificación territorial.
- Los estados implementados son **pendiente**, **en atención** y **atendido**. La presentación también menciona **Por verificar** y **Verificado**.
- No se encontró un flujo para asignar una institución o equipo a un caso ni para registrar despliegues o entregas de ayuda.
- La app reconoce roles de operador y administrador. La privacidad efectiva también depende de las políticas Row Level Security de Supabase, que no están incluidas en este repositorio.

Por eso, un reporte ingresado en la app no equivale a una afectación validada en terreno y el prototipo no sustituye la coordinación humana del piloto.

### Alianza piloto propuesta

La presentación propone ofrecer acceso gratuito al tablero, capacitación práctica a promotores y soporte técnico continuo. A las organizaciones aliadas les plantea designar una persona coordinadora, registrar los albergues o centros de acopio activos y capacitar a promotores territoriales para alimentar la plataforma.

## Datos de demostración y advertencias

- El mapa meteorológico intenta consultar el INAMHI. Si no hay datos, puede mostrar una corrida guardada o una simulación; revisa el modo de datos antes de interpretar el mapa.
- Los puntos seguros iniciales del código son referencias ficticias para demostración y deben reemplazarse por información confirmada antes de cualquier uso operativo.
- Los polígonos cantonales de respaldo son aproximados y corresponden a Guayas.
- Los teléfonos y directorios deben verificarse con fuentes oficiales antes de publicarlos o usarlos.
- Las funciones sin conexión dependen del almacenamiento del navegador y la sincronización con los servicios.

## Nombre y documentación

La presentación ejecutiva expande PAS como **Proteger, Asistir, Socorrer**; la identidad de la interfaz usa **Proteger, Avisar, Socorrer**. Conviene acordar una sola expansión para futuras piezas del proyecto.

- [Guía de desarrollo e instalación](README_DESARROLLO.md)
- [Presentación Ejecutiva - Proyecto PAS](Presentación%20Ejecutiva%20-%20Proyecto%20PAS.pdf)

## Tecnología

React 18, Vite, React Router, Leaflet, Tailwind CSS y Supabase. La carpeta `api/` contiene funciones de servidor para consultar el INAMHI y administrar usuarios en despliegues de Vercel.

