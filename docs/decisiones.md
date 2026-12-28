# Registro de decisiones

> Una línea por decisión, la más nueva arriba. El detalle y el porqué viven en el doc del tema (columna "Dónde está hoy"), no acá. Los archivos de decisión viejos (`docs/decisions/`) se borraron el 2026-12-13: siguen en el historial de git.

**Cómo se agrega una decisión**: en el mismo PR que la aplica (o apenas se toma, si no lleva código), (1) se escribe en la sección "Por qué" del doc del tema, (2) lo que deja de valer pasa a "Lo que ya no es así" de ese doc, y (3) se suma una línea arriba de esta tabla. Las decisiones comerciales (precios especiales, clientes, ventas, competencia) van al repo privado `turnogol-negocio` y acá solo se anota que existen.

| Fecha | Decisión | Estado | Dónde está hoy |
|---|---|---|---|
| 2026-12-28 | Puerta `/para-jugadores` (Bento mobile-first, `?o=ig`, `noIndex`) con pedido de complejo favorito sin cuenta (`rival_venue_requests` migr. 153, listado en `/super-admin/pedidos`) y rediseño de `/ingresar` (hoja sobre cancha nocturna, alta por email y Google con clickwrap sin casilla) | vigente | [producto/jugadores-y-portal.md](producto/jugadores-y-portal.md) |
| 2026-12-27 | Se retira la experiencia de la mascota en `/para-complejos/armar` (redirige a `/para-complejos` conservando `?o=ig`). `/para-complejos` conserva "La cancha pintada" y suma la demo interactiva opcional de 10 s, los audios reales del dueño y el desplegable inferior de pre-alta a WhatsApp que guarda cada intento en `lead_inquiries` (visible en `/super-admin/interesados`) | vigente | [producto/alta-y-onboarding.md](producto/alta-y-onboarding.md), [producto/diseno-y-textos.md](producto/diseno-y-textos.md) |
| 2026-12-27 | Se unifica la experiencia de jugador y RIVAL en 4 tabs (`Hoy · Canchas · Rival · Perfil`) y estética vidrio Nocturna: se apaga RIVAL v1 y `RIVAL_V2_ALLOWLIST`, se congela `Mi Club` tras `RIVAL_CLUB_ENABLED`, `/hoy` deduplica reservas y partidos, `/rival` unifica avisos de jugadores y complejos, `/perfil` absorbe `Tu Carta` y bloqueados, y `/rival/p/[code]` queda en 1 toque sin `ProfileSheet` ni jerga de grilla | vigente | [producto/rival.md](producto/rival.md), [producto/jugadores-y-portal.md](producto/jugadores-y-portal.md) |
| 2026-12-26 | En el celular, ninguna pantalla de RIVAL muestra el pie de página de TurnoGol, para nadie | vigente | [producto/rival.md](producto/rival.md) |
| 2026-12-26 | RIVAL se arregla con la lista de la crítica de Impeccable: lo que no se deshace pregunta, la flecha vuelve a donde estabas, Hoy no esconde partidos propios y cada gol se carga una vez | vigente | [producto/rival.md](producto/rival.md) |
| 2026-12-26 | El complejo publica "Se busca rival, arquero o jugadores" desde un turno. Carga el WhatsApp de quien se lo pidió, y lo ve quien se anota con su cuenta (hasta 10), sin aceptación previa. Sale para todos, con interruptor general | vigente | [producto/reservas-y-grilla.md](producto/reservas-y-grilla.md), [legal/privacidad.md](legal/privacidad.md) |
| 2026-12-26 | Un complejo que arma otro nunca lleva un precio ni un horario puestos por nosotros: queda cerrado y con aviso hasta que el dueño los carga | vigente | [producto/vendedores-y-referidos.md](producto/vendedores-y-referidos.md) |
| 2026-12-26 | La banda de pago rechazado muestra el día real en que el panel pasa a solo lectura, y los links con secreto en la dirección (entrega, fichar, partido de RIVAL) no viajan enteros a Vercel ni a Sentry | vigente | [producto/plan-y-suscripcion.md](producto/plan-y-suscripcion.md), [tecnico/observabilidad.md](tecnico/observabilidad.md) |
| 2026-12-26 | El bot de WhatsApp se ofrece a todos los complejos, ya no solo al piloto | vigente | [producto/plan-y-suscripcion.md](producto/plan-y-suscripcion.md) |
| 2026-12-26 | "Extender trial" en Superadmin también funciona con la prueba vencida: el complejo vuelve a estar en prueba | vigente | [producto/plan-y-suscripcion.md](producto/plan-y-suscripcion.md) |
| 2026-12-26 | `/privacidad` y `/terminos` se corrigen para decir lo que hace el código (datos financieros, consentimientos, contraseñas, baja de cuenta, cookies y proveedores); no se construye lo que prometían | vigente | [legal/privacidad.md](legal/privacidad.md) |
| 2026-12-26 | Un servicio nuestro (el setter) puede armar borradores y pedir su link de entrega por `/api/integrations/setter`, con secreto propio. Solo llega a los borradores que creó él | vigente | [producto/vendedores-y-referidos.md](producto/vendedores-y-referidos.md) |
| 2026-12-25 | Al terminar el período de una baja, la ficha queda a la vista sin horarios desde ese momento, sin esperar al barrido diario | vigente | [producto/plan-y-suscripcion.md](producto/plan-y-suscripcion.md) |
| 2026-12-25 | Quien se da de baja en la prueba y vuelve antes de que termine retoma la prueba: el primer cobro sale al terminarla, no en el momento | vigente | [producto/plan-y-suscripcion.md](producto/plan-y-suscripcion.md) |
| 2026-12-25 | La baja sin acceso por delante (prueba vencida o mora) pasa directo a plan no activo, con la ficha a la vista sin horarios | vigente | [producto/plan-y-suscripcion.md](producto/plan-y-suscripcion.md) |
| 2026-12-25 | El dueño se da de baja solo también durante la prueba, si ya autorizó el débito: se cancela y sigue usando todo hasta el fin de la prueba | vigente | [producto/plan-y-suscripcion.md](producto/plan-y-suscripcion.md) |
| 2026-12-24 | RIVAL se puede abrir a todos sin esperar la inscripción de la base ante la AAIP, que queda para antes de lanzar la app oficial | vigente | [producto/rival.md](producto/rival.md) |
| 2026-12-24 | (decisión comercial: detalle en el repo privado) | vigente | repo privado `turnogol-negocio` |
| 2026-12-24 | RIVAL: un partido se puede jugar rotando el arco, sin arqueros. En los Fijos es lo que viene elegido y cada uno recuerda lo de su última fecha | vigente | [producto/rival.md](producto/rival.md) |
| 2026-12-24 | RIVAL, Armar partido: cancha dibujada y lista de WhatsApp pegada. La lista la suma solo quien arma, hasta llenar la cancha, y queda en el partido si esa persona se baja; el mensaje nunca sale del teléfono. Reglas versión rival-fase1-2026-12-26 | vigente | [producto/rival.md](producto/rival.md) |
| 2026-12-24 | `/para-complejos/armar` marca solo si el dueño llegó de Instagram (`?o=ig`): suma una frase al mensaje de WhatsApp y viaja como `origen` en la medición. Reemplaza a la lista de una palabra por video, que obligaba a tocar código con cada video | vigente | [producto/alta-y-onboarding.md](producto/alta-y-onboarding.md) |
| 2026-12-24 | `settings.auto_complete_minutes` sale de super-admin y del código: el barrido nunca lo leyó (gracia fija de 30 min) | vigente | [producto/reservas-y-grilla.md](producto/reservas-y-grilla.md) |
| 2026-12-24 | RIVAL en el celular lleva un solo logo, el de RIVAL: el encabezado de TurnoGol no se muestra en ninguna de sus pantallas, esté o no la persona en la lista | vigente | [producto/rival.md](producto/rival.md) |
| 2026-12-23 | Antes de guardar un precio escrito a mano más de 3 veces mayor al de la cancha se pide confirmación; no bloquea | vigente | [producto/reservas-y-grilla.md](producto/reservas-y-grilla.md) |
| 2026-12-23 | Seña anotada a mano y después un pago online: no se anota devolución ni se le escribe al jugador; el complejo recibe un mail y devuelve si cobró dos veces | vigente | [producto/sena-y-pagos-online.md](producto/sena-y-pagos-online.md) |
| 2026-12-23 | El super admin puede ocultar un complejo del buscador, las localidades, el sitemap y RIVAL; la ficha sigue abriendo por link, con `noindex`, y el complejo no puede cambiarlo | vigente | [producto/staff-y-super-admin.md](producto/staff-y-super-admin.md) |
| 2026-12-23 | La home, `/precios`, el pie del portal y Mi cuenta van en azul muy oscuro, sin el resplandor verde (decisiones del 16 al 23/12); el verde queda en la acción y los acentos | vigente | [producto/diseno-y-textos.md](producto/diseno-y-textos.md) |
| 2026-12-23 | Perfil de RIVAL: marcos por partidos jugados, álbum de 12 logros y caras dibujadas. Lo ganado no se pierde aunque los partidos se borren a los 12 meses | vigente | [producto/rival.md](producto/rival.md) |
| 2026-12-23 | RIVAL, antes de abrirlo a todos: nombre y apellido para encontrar un turno, soltar un turno mal tomado y suspender desde el super admin, y avisos a la vista de cualquiera. Se abre recién con OK del dueño | vigente | [producto/rival.md](producto/rival.md) |
| 2026-12-23 | Las cuentas de jugador no conservan contraseña: se descarta en el alta, y una sesión abierta con contraseña no da de alta a nadie | vigente | [tecnico/seguridad.md](tecnico/seguridad.md) |
| 2026-12-23 | Una invitación al equipo nunca reusa una cuenta sin ningún rol: se reemplaza por una nueva y la persona recibe el mail de invitación | vigente | [tecnico/seguridad.md](tecnico/seguridad.md) |
| 2026-12-23 | Adiviná el jugador del día aparece en Google: indexable y en el sitemap | vigente | [producto/jugador-del-dia.md](producto/jugador-del-dia.md) |
| 2026-12-23 | Adiviná el jugador del día ya se muestra en el inicio, pegado al buscador | vigente | [producto/jugador-del-dia.md](producto/jugador-del-dia.md) |
| 2026-12-23 | Adiviná el jugador del día (ex Crack del Día): jugadores de culto de todo el mundo, solo nombres, sin Maradona ni Messi, sin compartir, verde y amarillo como los juegos conocidos; en el inicio va pegado al buscador, cuando el dueño lo pruebe. Primero sale solo con el link | vigente, con partes superadas | [producto/jugador-del-dia.md](producto/jugador-del-dia.md) |
| 2026-12-23 | RIVAL: bloquear y denunciar, con revisión a mano en el super admin; ninguna denuncia tiene efecto automático; reglas versión rival-fase1-2026-12-23 | vigente | [producto/rival.md](producto/rival.md) |
| 2026-12-22 | RIVAL: el marco "Fundador" queda para cuando RIVAL se abra a gente real; no entra en el Sprint 4 | vigente, no construida | [producto/rival.md](producto/rival.md) |
| 2026-12-22 | RIVAL, Tu Carta: la ve solo su dueño, sin división; la imagen para compartir sale con la foto propia y se puede apagar (única excepción a "sin fotos en la tarjeta") | vigente | [producto/rival.md](producto/rival.md) |
| 2026-12-22 | RIVAL: quien maneja un aviso ve cuántos partidos jugó quien se postula, y el apodo pasa por un filtro al elegirlo o cambiarlo; reglas versión rival-fase1-2026-12-22 | vigente | [producto/rival.md](producto/rival.md) |
| 2026-12-22 | App oficial: la primera versión sale con recordatorio, aviso si el complejo cancela y repetir turno; "Avisame si se libera" y el turno en pantalla bloqueada van en la primera actualización. Android sale en paralelo con iPhone | vigente, en construcción | [producto/app-jugador.md](producto/app-jugador.md) |
| 2026-12-20 | RIVAL: el post-partido y el resultado oficial de club se cargan al terminar el turno (no al empezar), y Hoy marca "Turno cancelado" en un partido de club | vigente | [producto/rival.md](producto/rival.md) |
| 2026-12-20 | RIVAL: Búsquedas ("Se busca"), con dos mails nuevos y reglas versión rival-fase1-2026-12-20 | vigente | [producto/rival.md](producto/rival.md) |
| 2026-12-19 | El fondo de los mapas pasa a OpenFreeMap (MapLibre sobre Leaflet), con los tiles de OpenStreetMap de respaldo, porque OSM puede cortar sin aviso a un servicio comercial | vigente | [tecnico/integraciones.md](tecnico/integraciones.md) |
| 2026-12-19 | Bot de WhatsApp con menos vueltas: reserva directo si el jugador ya dio todo, elige la cancha si pidió un formato, supone hoy si no dice el día (y lo ofrece), propone el nombre de la última reserva del chat en vez de pedirlo, no pregunta "le erraste de chat?" por un saludo y espera 10 s cuando solo saludan | vigente | [producto/bot-whatsapp.md](producto/bot-whatsapp.md) |
| 2026-12-19 | Mails de prueba, plan no activo y mora: el cobro rechazado avisa una sola vez por mora y sin fecha de reintento; el aviso de 7 días cuenta lo que hizo el complejo o le ofrece cargarle los fijos; ningún mail pide "respondé este mail" (sale de no-reply): la ayuda es por WhatsApp | vigente | [producto/plan-y-suscripcion.md](producto/plan-y-suscripcion.md) |
| 2026-12-19 | Mails de seguimiento al dueño: en la prueba según lo que falta (días 2, 5 y 12), del primer débito a quien ya activó (reemplaza los avisos de 7 y 1 día), tres después de quedar sin plan (días 3, 7 y 21) y aviso de la renovación anual; ventanas de días, uno cada 48 h como mucho | vigente | [producto/plan-y-suscripcion.md](producto/plan-y-suscripcion.md) |
| 2026-12-19 | Extensión de prueba de 14 días, a mano por soporte, solo a quien nunca recibió una reserva online y dice que no tuvo tiempo o que sus jugadores no reservan | vigente | [producto/plan-y-suscripcion.md](producto/plan-y-suscripcion.md) |
| 2026-12-19 | En mora se puede pagar con otra tarjeta desde el primer rechazo (`/reactivar` en `past_due`), con recordatorios de mora los días 3 y 6 | vigente | [producto/plan-y-suscripcion.md](producto/plan-y-suscripcion.md) |
| 2026-12-19 | RIVAL, partido de club: marcador, goles y Figura sin confirmar los ven solo los capitanes y subcapitanes de los dos clubes; el resto, recién con el resultado oficial; con "Sin acuerdo", nadie | vigente | [producto/rival.md](producto/rival.md) |
| 2026-12-19 | RIVAL, partido de club: "Sin acuerdo" a la segunda corrección que no coincide | vigente | [producto/rival.md](producto/rival.md) |
| 2026-12-19 | RIVAL, partido de club: hasta formato + 2 por club y, para que sea oficial, el 60% del formato anotado con cuenta en cada club | vigente | [producto/rival.md](producto/rival.md) |
| 2026-12-19 | RIVAL: los avisos de partido de club en Hoy, solo para la lista; "Mi Club" en la barra, para todo miembro de un club | vigente | [producto/rival.md](producto/rival.md) |
| 2026-12-19 | RIVAL, Mis Fijos: el arreglo de "quien armó maneja la fecha solo mientras es miembro" corre también para las fechas ya armadas | vigente | [producto/rival.md](producto/rival.md) |
| 2026-12-19 | RIVAL: la tarjeta de un resultado oficial de club la puede compartir cualquier miembro de los dos clubes | vigente | [producto/rival.md](producto/rival.md) |
| 2026-12-19 | RIVAL, Mis Fijos: sacar a alguien lo saca de las fechas que no empezaron (sube el banco), y quien armó una fecha la maneja solo mientras sea miembro; quien se va solo sigue anotado hasta bajarse | vigente | [producto/rival.md](producto/rival.md) |
| 2026-12-19 | RIVAL: tarjeta 9:16 del partido de club solo con resultado oficial, "Solo marcador" sin personas y "Con destacados" con goleadores y Figura por apodo | vigente | [producto/rival.md](producto/rival.md) |
| 2026-12-19 | RIVAL: partido de club y resultado oficial construidos (los dos clubes confirman, nadie más define); Mi Club en la navegación de todo miembro de un club; reglas de RIVAL con versión nueva | vigente | [producto/rival.md](producto/rival.md) |
| 2026-12-19 | La prueba se comunica directa ("30 días gratis"): los textos de venta no hablan de tarjetas, pagos ni de cómo salirse | vigente | [producto/diseno-y-textos.md](producto/diseno-y-textos.md) |
| 2026-12-19 | `pnpm test` (unit) corre en paralelo con su propia config (`vitest.unit.config.ts`), agrupando la cola por entorno; integración y aislamiento siguen en serie. Los tests no miden con un reloj corto la primera carga de un módulo: se precarga en `beforeAll` | vigente | [tecnico/testing-y-ci.md](tecnico/testing-y-ci.md) |
| 2026-12-18 | El bot de WhatsApp pasa a $75.000 por mes fijo por complejo (antes $50.000), por costos; un débito ya autorizado se corrige desde Superadmin (si no, toma la lista nueva la próxima vez que el sistema lo recalcula) | vigente | [producto/plan-y-suscripcion.md](producto/plan-y-suscripcion.md) |
| 2026-12-18 | El formato pasa de Prettier a oxfmt (mismo estilo salvo los tipos unión, revisa en ~1 s contra más de un minuto) y el ESLint de `pnpm lint` guarda caché local | vigente | [tecnico/testing-y-ci.md](tecnico/testing-y-ci.md) |
| 2026-12-18 | La experiencia de venta cambia de estética a "Cancha de noche": teclas que se hunden, verde para avanzar y para lo ya elegido, y dos columnas en pantallas anchas; el recorrido y los textos no cambian | vigente | [producto/alta-y-onboarding.md](producto/alta-y-onboarding.md) |
| 2026-12-18 | La home del jugador cuenta un solo partido: abajo del hero, el mismo complejo dibujado desde arriba en los tres bloques (la cancha que se reserva, el lugar que falta en Rival y la cancha apagada del que no está) | vigente | [producto/jugadores-y-portal.md](producto/jugadores-y-portal.md) |
| 2026-12-18 | RIVAL: Mi Club (fundar y fichar) construido, con las pantallas grandes aprobadas por el dueño; reglas de RIVAL con los clubes (versión nueva) | vigente | [producto/rival.md](producto/rival.md) |
| 2026-12-18 | La experiencia de venta pasa al recorrido nuevo: turno perdido a las 21:30, su fijo, reservar como cliente, RIVAL, tu casa, "¿Qué te frena?" y "Mandáselo al dueño" | vigente | [producto/alta-y-onboarding.md](producto/alta-y-onboarding.md) |
| 2026-12-18 | RIVAL, "Armar en otro horario": abre con el día y la hora del grupo, permite otra fecha en la misma semana, y elegir otra semana deja abierta la cancelada | vigente | [producto/rival.md](producto/rival.md) |
| 2026-12-17 | Home del jugador: "¿Dónde jugamos?" y buscador con Zona y Cancha, sin fecha ni hora | vigente | [producto/jugadores-y-portal.md](producto/jugadores-y-portal.md) |
| 2026-12-17 | `/privacidad` y `/terminos` dicen lo que el código hace: base en Brasil, audit logs a 24 meses, sin anonimizar por inactividad ni a los 12 meses y aviso de cambios sin plazo de 30 días; no se construye lo que prometían | vigente | [legal/privacidad.md](legal/privacidad.md) |
| 2026-12-17 | Diseño de `/para-complejos`: "La cancha pintada", una cancha que se recorre de arco a arco. En claro es de día, con texto claro sobre el pasto | vigente | [producto/diseno-y-textos.md](producto/diseno-y-textos.md) |
| 2026-12-17 | La landing `/para-complejos` se reescribe para vender y pasa a ser la referencia de cómo habla TurnoGol; el cliente típico tiene de 1 a 4 canchas | vigente | [producto/diseno-y-textos.md](producto/diseno-y-textos.md) |
| 2026-12-16 | RIVAL: en un Fijo, "Armar en otro horario" deja elegir día y hora sin cambiar el horario del grupo, y reemplaza la fecha sin turno de esa semana | vigente | [producto/rival.md](producto/rival.md) |
| 2026-12-16 | RIVAL: Hoy y 4 pestañas solo para la lista, cambios del complejo solo en pantalla y "Pedí tu cancha" sin prometer contacto | vigente | [producto/rival.md](producto/rival.md) |
| 2026-12-15 | Explorar y la ficha en el celular se rediseñan: solapas Reservar e Info, reserva por formato y botón de compartir | vigente | [producto/jugadores-y-portal.md](producto/jugadores-y-portal.md) |
| 2026-12-15 | `/api/mobile/v1`, la API con token de la app nativa, es la única excepción a que las mutaciones sean Server Actions | vigente, en construcción | [tecnico/arquitectura.md](tecnico/arquitectura.md) |
| 2026-12-15 | App oficial: el jugador ingresa con código por mail, Google o Apple | vigente, en construcción | [producto/app-jugador.md](producto/app-jugador.md) |
| 2026-12-15 | TurnoGol Cam, TurnoGol Replay y organizadores se anuncian con "Próximamente": estilo, logo, sin precios ni fecha, y nada en el panel | vigente | [producto/turnogol-cam.md](producto/turnogol-cam.md) |
| 2026-12-15 | Los botones "Probar 30 días gratis" llevan a la experiencia de venta, que muestra el precio al final | vigente | [producto/alta-y-onboarding.md](producto/alta-y-onboarding.md) |
| 2026-12-15 | RIVAL: estilo "Marino eléctrico" y diseño del Sprint 3 (Mis Fijos, Hoy y Canchas, Mi Club, búsquedas); las seis entregas del Sprint 3 construidas | vigente | [producto/rival.md](producto/rival.md) |
| 2026-12-15 | Los mails de plan y plata llegan solo al dueño, no al encargado | vigente | [producto/avisos.md](producto/avisos.md) |
| 2026-12-15 | App oficial para iPhone y Android: una sola app con Expo, jugador primero; RIVAL y modo complejo después | vigente, en construcción | [producto/app-jugador.md](producto/app-jugador.md) |
| 2026-12-15 | El bot de WhatsApp se cobra solo en el complejo piloto hasta que el dueño avise | superada (2026-12-26) | [producto/plan-y-suscripcion.md](producto/plan-y-suscripcion.md) |
| 2026-12-14 | Dos nombres: TurnoGol Cam para el complejo y TurnoGol Replay para el jugador | vigente | [producto/turnogol-cam.md](producto/turnogol-cam.md) |
| 2026-12-14 | (decisión comercial: detalle en el repo privado) | vigente | repo privado `turnogol-negocio` |
| 2026-12-14 | TurnoGol navideño 2026, del 8/12 al 6/1, solo esta vez | vigente | [producto/diseno-y-textos.md](producto/diseno-y-textos.md) |
| 2026-12-14 | RIVAL: guardar el resultado pide lo mismo que "Voy"; ajustes del post-partido | vigente | [producto/rival.md](producto/rival.md) |
| 2026-12-13 | RIVAL: ajustes de Armar equipos y del cuestionario | vigente | [producto/rival.md](producto/rival.md) |
| 2026-12-13 | aceptar términos con un solo botón, y ver o cancelar reservas sin aceptar | vigente | [legal/privacidad.md](legal/privacidad.md) |
| 2026-12-13 | Documentación nueva como fuente de verdad: un doc por tema, el código manda, negocio en repo privado | vigente | [README.md](README.md) |
| 2026-12-13 | Horario silencioso de mails al staff según el aviso (plata al instante, reserva nueva a las 08:00); falta construir | vigente, no construida | [producto/avisos.md](producto/avisos.md) |
| 2026-12-13 | (decisión comercial: detalle en el repo privado) | vigente | repo privado `turnogol-negocio` |
| 2026-12-12 | Un borrador sin entregar se borra a los 30 días; falta construir el barrido | vigente, no construida | [producto/vendedores-y-referidos.md](producto/vendedores-y-referidos.md) |
| 2026-12-12 | El agente de TurnoGol | vigente, con partes superadas | [producto/bot-whatsapp.md](producto/bot-whatsapp.md) |
| 2026-12-12 | Revisión legal de RIVAL y de las páginas legales | vigente, con partes superadas | [legal/privacidad.md](legal/privacidad.md) |
| 2026-12-12 | RIVAL Fase 1, Sprint 2 — turno del encargado, Armar equipos y Post-partido | vigente, con partes superadas | [producto/rival.md](producto/rival.md) |
| 2026-12-11 | SEO: sin páginas por ciudad o país hasta tener datos reales, sin páginas de funciones que no están en producción y un solo idioma | vigente | [tecnico/seo-tecnico.md](tecnico/seo-tecnico.md) |
| 2026-12-11 | (decisión comercial: detalle en el repo privado) | vigente | repo privado `turnogol-negocio` |
| 2026-12-11 | RIVAL Fase 1, Sprint 1 — el partido del grupo en "La cancha" | vigente, con partes superadas | [producto/rival.md](producto/rival.md) |
| 2026-12-10 | la ubicación del complejo la marca el dueño | vigente | [tecnico/integraciones.md](tecnico/integraciones.md) |
| 2026-12-06 | Encabezados del panel | vigente | [producto/diseno-y-textos.md](producto/diseno-y-textos.md) |
| 2026-12-05 | Tarjetas y listas del panel | vigente | [producto/diseno-y-textos.md](producto/diseno-y-textos.md) |
| 2026-12-04 | Avisos del panel | vigente, con partes superadas | [producto/diseno-y-textos.md](producto/diseno-y-textos.md) |
| 2026-12-04 | Caja Rápida: cobrar un turno en una columna, sin pestañas ni scroll | vigente | [producto/caja-y-cantina.md](producto/caja-y-cantina.md) |
| 2026-12-04 | Formularios del panel | vigente | [producto/diseno-y-textos.md](producto/diseno-y-textos.md) |
| 2026-12-04 | Molde de modales y hojas del panel | vigente | [producto/diseno-y-textos.md](producto/diseno-y-textos.md) |
| 2026-12-04 | Nombre de verdad del jugador y aviso al cancelar a último momento | vigente | [producto/cancelaciones-y-bans.md](producto/cancelaciones-y-bans.md) |
| 2026-12-03 | `main` exige seis checks para mergear (E2E y regresión visual corren en cada PR), no se saltean sin OK del dueño y la publicación no espera al CI de `main` | vigente | [tecnico/testing-y-ci.md](tecnico/testing-y-ci.md) |
| 2026-12-03 | La prueba de restore del backup es trimestral, no mensual | vigente | [tecnico/deploy-y-operacion.md](tecnico/deploy-y-operacion.md) |
| 2026-12-02 | Torneos queda fuera de todo alcance, aunque el código siga detrás del flag | vigente | [producto/torneos.md](producto/torneos.md) |
| 2026-12-02 | Rediseño de botones | vigente, con partes superadas | [producto/diseno-y-textos.md](producto/diseno-y-textos.md) |
| 2026-12-01 | Fin del push web y avisos al complejo por WhatsApp | vigente | [producto/avisos.md](producto/avisos.md) |
| 2026-12-01 | Sin texto libre sobre personas al bloquear, dar por jugado y cargar un turno | vigente | [producto/cancelaciones-y-bans.md](producto/cancelaciones-y-bans.md) |
| 2026-11-30 | vendedores de TurnoGol y alta en campo | vigente, con partes superadas | [producto/vendedores-y-referidos.md](producto/vendedores-y-referidos.md) |
| 2026-11-29 | el vocabulario de RIVAL y sus entradas | vigente, con partes superadas | [producto/rival.md](producto/rival.md) |
| 2026-11-27 | Turnos saldados, packs por cantidad y acuerdos mensuales | vigente | [producto/abonados.md](producto/abonados.md) |
| 2026-11-27 | Prueba de 30 días sin freemium, precios y recordatorio al jugador | vigente, con partes superadas | [producto/plan-y-suscripcion.md](producto/plan-y-suscripcion.md) |
| 2026-11-23 | Tarifa por cantidad exacta de canchas | vigente, con partes superadas | [producto/plan-y-suscripcion.md](producto/plan-y-suscripcion.md) |
| 2026-11-17 | Consumos anotados al turno: se piden durante el partido y se cobran junto con la cancha | vigente, con partes superadas | [producto/caja-y-cantina.md](producto/caja-y-cantina.md) |
| 2026-11-17 | Panel mobile: avisos de iPhone, campana y menú Más | vigente, con partes superadas | [producto/avisos.md](producto/avisos.md) |
| 2026-11-17 | ubicación en toda Argentina | vigente | [tecnico/integraciones.md](tecnico/integraciones.md) |
| 2026-11-16 | Push urgente, permiso con modal propio y recordatorio al jugador | vigente, con partes superadas | [producto/avisos.md](producto/avisos.md) |
| 2026-11-16 | la zona de RIVAL pasa a ser cualquier localidad de Argentina | vigente, con partes superadas | [producto/rival.md](producto/rival.md) |
| 2026-11-16 | TurnoGol se vende como gratis, y la prueba del Completo baja a 14 días | vigente, con partes superadas | [producto/plan-y-suscripcion.md](producto/plan-y-suscripcion.md) |
| 2026-11-15 | el gratis pasa a ser la agenda, y el plan cobra la plata y el equipo | vigente, con partes superadas | [producto/plan-y-suscripcion.md](producto/plan-y-suscripcion.md) |
| 2026-11-13 | el portal pasa a vidrio, en claro y oscuro | vigente | [producto/diseno-y-textos.md](producto/diseno-y-textos.md) |
| 2026-11-10 | Canchas divisibles: una cancha grande que se reserva entera o partida | vigente, con partes superadas | [producto/reservas-y-grilla.md](producto/reservas-y-grilla.md) |
| 2026-11-08 | La web pública se mide con Vercel Web Analytics | vigente | [tecnico/seo-tecnico.md](tecnico/seo-tecnico.md) |
| 2026-11-08 | alta del complejo por toques | vigente | [producto/alta-y-onboarding.md](producto/alta-y-onboarding.md) |
| 2026-11-08 | (decisión comercial: detalle en el repo privado) | vigente, con partes superadas | repo privado `turnogol-negocio` |
| 2026-11-08 | Freemium: decisiones de la spec y estado free | vigente, con partes superadas | [producto/plan-y-suscripcion.md](producto/plan-y-suscripcion.md) |
| 2026-11-08 | freemium con prueba al revés y tope de reservas online | superada | [producto/plan-y-suscripcion.md](producto/plan-y-suscripcion.md) |
| 2026-11-08 | el portal del jugador pasa a plano y limpio, en claro y oscuro | vigente | [producto/diseno-y-textos.md](producto/diseno-y-textos.md) |
| 2026-11-07 | Cobrar varios turnos juntos y "Dar por perdido" lo que falta de un turno | vigente, con partes superadas | [producto/caja-y-cantina.md](producto/caja-y-cantina.md) |
| 2026-11-06 | Notificaciones del complejo: push preferido y agenda de hoy | vigente, con partes superadas | [producto/avisos.md](producto/avisos.md) |
| 2026-11-03 | El tablón `/rival` es indexable y entra al sitemap con el flag prendido; las subrutas no | vigente | [tecnico/seo-tecnico.md](tecnico/seo-tecnico.md) |
| 2026-11-03 | Los textos legales no nombran titular (razón social, CUIT, domicilio) por ahora | vigente | [legal/privacidad.md](legal/privacidad.md) |
| 2026-11-03 | RIVAL simple, sin landing y entrando por lo que necesitás | vigente | [producto/rival.md](producto/rival.md) |
| 2026-11-01 | los copys de RIVAL después de la auditoría externa | vigente | [producto/rival.md](producto/rival.md) |
| 2026-10-31 | los $30.000 por cancha son precio final, sin IVA aparte | vigente | [producto/plan-y-suscripcion.md](producto/plan-y-suscripcion.md) |
| 2026-10-31 | el programa de referidos es permanente y el código se genera para todos | vigente | [producto/vendedores-y-referidos.md](producto/vendedores-y-referidos.md) |
| 2026-10-30 | El organizador de torneos tipo copa se posterga sin fecha; RIVAL no usa el módulo Torneos | vigente | [producto/torneos.md](producto/torneos.md) |
| 2026-10-30 | Sin botón de pánico global: solo el interruptor por complejo | vigente | [tecnico/deploy-y-operacion.md](tecnico/deploy-y-operacion.md) |
| 2026-10-30 | Única edición de una migración existente: la 001 crea `auth.jwt()` solo si no existe, con OK del dueño | vigente | [tecnico/base-de-datos.md](tecnico/base-de-datos.md) |
| 2026-10-29 | El worker de tareas de fondo corre en Railway | vigente | [tecnico/deploy-y-operacion.md](tecnico/deploy-y-operacion.md) |
| 2026-10-29 | en el celular, la reserva de la ficha va en tres pasos | superada | [producto/jugadores-y-portal.md](producto/jugadores-y-portal.md) |
| 2026-10-29 | RIVAL es la cultura del jugador de TurnoGol | vigente, con partes superadas | [producto/rival.md](producto/rival.md) |
| 2026-10-28 | la bienvenida de RIVAL en dos momentos y el tablón después de crear | vigente, con partes superadas | [producto/rival.md](producto/rival.md) |
| 2026-10-26 | Vender desde cualquier vista del panel, y elegir los horarios de la placa | vigente | [producto/reservas-y-grilla.md](producto/reservas-y-grilla.md) |
| 2026-10-22 | alta asistida de un complejo desde el super-admin | vigente | [producto/staff-y-super-admin.md](producto/staff-y-super-admin.md) |
| 2026-10-22 | cancha prendida estando en mora | vigente | [producto/plan-y-suscripcion.md](producto/plan-y-suscripcion.md) |
| 2026-10-22 | clientes que dejaron de venir | vigente | [producto/jugadores-y-portal.md](producto/jugadores-y-portal.md) |
| 2026-10-22 | cobro automático de TurnoGol Plus | vigente, con partes superadas | [producto/plan-y-suscripcion.md](producto/plan-y-suscripcion.md) |
| 2026-10-22 | la grilla en el celular es una lista por hora | vigente, con partes superadas | [producto/reservas-y-grilla.md](producto/reservas-y-grilla.md) |
| 2026-10-22 | Referidos: cómo se aplica el mes cuando no es automático | vigente, con partes superadas | [producto/vendedores-y-referidos.md](producto/vendedores-y-referidos.md) |
| 2026-10-22 | con MercadoPago desconectado, la reserva online entra sin seña | vigente | [producto/sena-y-pagos-online.md](producto/sena-y-pagos-online.md) |
| 2026-10-22 | resumen semanal por mail para el dueño | vigente | [producto/avisos.md](producto/avisos.md) |
| 2026-10-22 | alcance y reglas de RIVAL v1 | vigente | [producto/rival.md](producto/rival.md) |
| 2026-10-22 | (decisión comercial: detalle en el repo privado) | vigente, con partes superadas | repo privado `turnogol-negocio` |
| 2026-10-22 | Solo lectura al vencer la prueba | vigente, con partes superadas | [producto/plan-y-suscripcion.md](producto/plan-y-suscripcion.md) |
| 2026-10-21 | penalidad por cancelación tardía | vigente | [producto/cancelaciones-y-bans.md](producto/cancelaciones-y-bans.md) |
| 2026-10-21 | confirmar sin casilla de +18, con ingreso en modal y sin elegir cómo se paga | vigente | [producto/jugadores-y-portal.md](producto/jugadores-y-portal.md) |
| 2026-10-20 | bot de WhatsApp con IA como extra pago | vigente, con partes superadas | [producto/bot-whatsapp.md](producto/bot-whatsapp.md) |
| 2026-10-20 | la home y /explorar se rehacen con taste | superada | [producto/jugadores-y-portal.md](producto/jugadores-y-portal.md) |
| 2026-10-20 | (decisión comercial: detalle en el repo privado) | vigente, con partes superadas | repo privado `turnogol-negocio` |
| 2026-10-20 | el portal vuelve a La Previa, conservando la lógica | vigente, con partes superadas | [producto/jugadores-y-portal.md](producto/jugadores-y-portal.md) |
| 2026-10-14 | Dueños, encargados y super admin no pueden usar el mismo mail como jugador | vigente | [legal/privacidad.md](legal/privacidad.md) |
| 2026-10-14 | foco en el jugador — portal con mundo visual nuevo y RIVAL v1 | vigente, con partes superadas | [producto/rival.md](producto/rival.md) |
| 2026-09-27 | (decisión comercial: detalle en el repo privado) | vigente, con partes superadas | repo privado `turnogol-negocio` |
| 2026-09-26 | Lo jugado y sin cobrar se da por cobrado en efectivo a las 24 h | vigente | [producto/caja-y-cantina.md](producto/caja-y-cantina.md) |
| 2026-09-26 | Caja › Productos pone primero lo que hay que reponer | vigente | [producto/caja-y-cantina.md](producto/caja-y-cantina.md) |
| 2026-09-26 | Métricas pasa a ser el mes y sus canchas | vigente | [producto/metricas.md](producto/metricas.md) |
| 2026-09-26 | programa de referidos entre complejos, con sistema en código | vigente, con partes superadas | [producto/vendedores-y-referidos.md](producto/vendedores-y-referidos.md) |
| 2026-09-25 | Caja › Cuentas es el libro de la noche: resumen, lo sin cobrar en modales y los movimientos por hora | vigente | [producto/caja-y-cantina.md](producto/caja-y-cantina.md) |
| 2026-09-25 | Canchas: la lista pasa a tabla y el precio se carga con dos preguntas | vigente | [producto/reservas-y-grilla.md](producto/reservas-y-grilla.md) |
| 2026-09-25 | La Grilla entra entera con 12 canchas, "No cobrado" dice lo mismo en todo el panel y Reservas pasa a ser la Agenda | vigente | [producto/reservas-y-grilla.md](producto/reservas-y-grilla.md) |
| 2026-09-25 | Hoy es un tablero de acción: un turno por cancha, "Cobrar ahora" en rojo y el equipo de cada cobro | vigente, con partes superadas | [producto/caja-y-cantina.md](producto/caja-y-cantina.md) |
| 2026-09-24 | El aviso de seña al cancelar muestra los dos resultados (cancela el jugador o el complejo) con su monto | vigente | [producto/sena-y-pagos-online.md](producto/sena-y-pagos-online.md) |
| 2026-09-24 | Navegación del panel: una pregunta por pantalla, y Hoy no se toca | vigente | [producto/reservas-y-grilla.md](producto/reservas-y-grilla.md) |
| 2026-09-19 | Ancho del panel admin: un tope de 1600 px y un fondo sin caja | vigente | [producto/diseno-y-textos.md](producto/diseno-y-textos.md) |
| 2026-09-19 | Hoy es la pantalla del mostrador: cobrar turnos en un modal, vender al lado, y el Encargado la ve | vigente, con partes superadas | [producto/caja-y-cantina.md](producto/caja-y-cantina.md) |
| 2026-09-17 | Caja: densidad, espacio y listas con techo | vigente, con partes superadas | [producto/caja-y-cantina.md](producto/caja-y-cantina.md) |
| 2026-09-17 | precio por cancha, lineal y sin techo | vigente, con partes superadas | [producto/plan-y-suscripcion.md](producto/plan-y-suscripcion.md) |
| 2026-09-15 | Se retira "Pausar" en los abonados | vigente | [producto/abonados.md](producto/abonados.md) |
| 2026-09-15 | Cobrar un turno por equipo: dos pagos, sin modelo nuevo | vigente, con partes superadas | [producto/caja-y-cantina.md](producto/caja-y-cantina.md) |
| 2026-09-15 | Grilla: evento repetible y gratis · editar reserva · cobro parcial a la vista | vigente, con partes superadas | [producto/reservas-y-grilla.md](producto/reservas-y-grilla.md) |
| 2026-09-15 | El precio por jugador pasa a ser el número principal, y se denormaliza | vigente | [producto/jugadores-y-portal.md](producto/jugadores-y-portal.md) |
| 2026-09-14 | Alta desde la grilla: modal único por tipo · Reservas por cancha | vigente | [producto/reservas-y-grilla.md](producto/reservas-y-grilla.md) |
| 2026-09-12 | Rediseño de Caja — tres destinos por audiencia | vigente, con partes superadas | [producto/caja-y-cantina.md](producto/caja-y-cantina.md) |
| 2026-09-11 | Eliminar "Caja del día" — Cantina pasa a ser la raíz de /caja | vigente, con partes superadas | [producto/caja-y-cantina.md](producto/caja-y-cantina.md) |
| 2026-09-07 | Lote 3 de la auditoría integral — decisiones | vigente | [tecnico/seguridad.md](tecnico/seguridad.md) |
| 2026-09-07 | (decisión comercial: detalle en el repo privado) | vigente | [producto/reservas-y-grilla.md](producto/reservas-y-grilla.md) |
| 2026-09-04 | Sesión: fragmentos de cookie huérfanos y renovación perdida | vigente | [tecnico/seguridad.md](tecnico/seguridad.md) |
| 2026-09-03 | Pausar/cancelar abonado: el corte de "sesión ya jugada" es starts_at, no día operativo | vigente, con partes superadas | [producto/abonados.md](producto/abonados.md) |
| 2026-09-03 | Resumen diario: el push dice lo mismo que el mail, y el mail se queda | superada | [producto/avisos.md](producto/avisos.md) |
| 2026-09-02 | (decisión comercial: detalle en el repo privado) | vigente, con partes superadas | repo privado `turnogol-negocio` |
| 2026-08-29 | Auditoría de performance: qué se tocó, qué no, y por qué | vigente, con partes superadas | [tecnico/arquitectura.md](tecnico/arquitectura.md) |
| 2026-08-28 | La seña cobrada con la caja ya cerrada entra como ajuste | superada | [producto/caja-y-cantina.md](producto/caja-y-cantina.md) |
| 2026-08-28 | Skill routing: qué skill gana ante cada tipo de pedido | superada | doc borrado (queda en el historial de git) |
| 2026-08-27 | Historial de pagos SaaS: sin tabla nueva, leído en vivo de MercadoPago | vigente | [producto/plan-y-suscripcion.md](producto/plan-y-suscripcion.md) |
| 2026-08-26 | El entorno Preview de Vercel queda apagado | vigente | [tecnico/deploy-y-operacion.md](tecnico/deploy-y-operacion.md) |
| 2026-08-24 | TurnoGol no reembolsa señas por la API de MercadoPago: la devolución la hace el complejo y el sistema la registra | vigente | [producto/sena-y-pagos-online.md](producto/sena-y-pagos-online.md) |
| 2026-08-19 | Pago tardío = reembolso automático | vigente, con partes superadas | [producto/sena-y-pagos-online.md](producto/sena-y-pagos-online.md) |
| 2026-08-11 | Etiquetas de cliente cerradas en 5 valores, sin texto libre | vigente | [legal/privacidad.md](legal/privacidad.md) |
| 2026-08-07 | Reportes en día operativo — cerrando el hilo de julio | vigente | [producto/metricas.md](producto/metricas.md) |
| 2026-08-05 | La amarilla del partido de la roja no acumula para la próxima suspensión | vigente | [producto/vendedores-y-referidos.md](producto/vendedores-y-referidos.md) |
| 2026-08-02 | Taxonomía de alertas de "Hoy" | vigente, con partes superadas | [producto/avisos.md](producto/avisos.md) |
| 2026-07-29 | Regresión visual: 8 fotos, advisory, con fecha de caducidad | vigente, con partes superadas | [tecnico/testing-y-ci.md](tecnico/testing-y-ci.md) |
| 2026-07-24 | Día operativo en cash_flows / caja / cantina | vigente | [producto/caja-y-cantina.md](producto/caja-y-cantina.md) |
| 2026-07-24 | Módulo Torneos — el torneo como productor de reservas | vigente | [producto/torneos.md](producto/torneos.md) |
| 2026-07-23 | Wipe de retención sin session_replication_role | vigente | [legal/privacidad.md](legal/privacidad.md) |
| 2026-07-22 | Rediseño "Caja y Cantina" — stock real, fiados, apertura de caja y gastos categorizados | vigente, con partes superadas | [producto/caja-y-cantina.md](producto/caja-y-cantina.md) |
| 2026-07-17 | backlog mock amount superadmin audit | vigente, con partes superadas | [producto/staff-y-super-admin.md](producto/staff-y-super-admin.md) |
| 2026-07-17 | Deprecación de la tabla products | vigente, con partes superadas | [producto/caja-y-cantina.md](producto/caja-y-cantina.md) |
| 2026-07-10 | Los abonados no tienen saldo a favor: se revirtió y el pago es manual | vigente | [producto/abonados.md](producto/abonados.md) |
