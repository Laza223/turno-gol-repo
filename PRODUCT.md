# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

TurnoGol tiene dos superficies y cada una tiene su usuario: el portal (la web pública y la cuenta del jugador) y el panel del complejo. Desde el 2026-10-14 el foco está en el portal (decisión del 2026-10-14, `docs/decisiones.md`). El panel estuvo en mantenimiento hasta que se levantó el freeze, el 2026-10-22 (`docs/producto/diseno-y-textos.md`): vuelve a recibir mejoras. Desde el 2026-11-13 el portal se ve en vidrio, en claro y oscuro (`docs/producto/diseno-y-textos.md`): cambia el look, no a quién sirve.

### Portal: el jugador

**Primario: el jugador amateur que quiere jugar.** Reserva una cancha y, con RIVAL, busca a los que le faltan para el partido o se suma al de otro. No es técnico. En un grupo de amigos casi siempre reserva uno solo, pero depende del grupo (el founder, 2026-10-15). Cuántos juegan depende del formato de la cancha, de Fútbol 4 a Fútbol 11: "los 10" es solo el fútbol 5.

Llega por dos caminos que pesan lo mismo (el founder, 2026-10-15):

- **el link de su complejo** (`turnogol.app/<slug>`), que el complejo comparte en sus redes y por WhatsApp. Quien llega así viene a reservar en ese complejo y puede no saber qué es TurnoGol;
- **TurnoGol mismo**: la home y `/explorar`, para buscar dónde jugar.

Como el link llega por WhatsApp o por redes, se abre en el celular.

### Panel: el encargado y el dueño

Estuvo en mantenimiento del 2026-10-14 al 2026-10-22. Desde que se levantó el freeze vuelve a recibir mejoras (`docs/producto/diseno-y-textos.md`).

**Primario: el encargado en el mostrador** (Rodrigo, persona ficticia; rol `manager`). Trabaja solo, de tarde a la madrugada, en una notebook chica con mouse. Hace todo a la vez: contesta el WhatsApp del complejo, que es por donde entran las reservas; carga turnos para el mismo día; cobra los turnos que terminan y vende en la cantina. Aprende rápido y no tolera pasos de más. Su trabajo es que nadie espere en el mostrador y que no se pierda plata.

**Secundario: el dueño** (Marcelo, persona ficticia; rol `admin`). Paga TurnoGol. De noche no está en el complejo: mira desde el celular cómo va la noche y alguna vez carga un turno desde ahí. Configura canchas, precios y horarios en el alta y después solo cuando algo cambia. Casi no entra a Reportes. La evidencia de uso real contradice a las personas originales, que ponían al dueño atendiendo el mostrador. Manda la evidencia.

La base de evidencia del panel es un solo complejo piloto en uso real desde el 2026-09-14: 5 canchas, turnos fijos y un encargado. El cliente típico tiene de 1 a 4 canchas: este complejo es el más grande de los habituales, no un cliente a medida. Los números medidos en ese complejo viven en el repo privado `turnogol-negocio`, no acá.

## Product Purpose

TurnoGol es el sistema con el que un complejo de fútbol en Argentina lleva su día: la grilla de canchas, los turnos (sueltos, fijos y eventos), el cobro de cada turno, la cantina y la caja. Reemplaza al cuaderno y al WhatsApp como registro. Es solo para fútbol.

Del lado del jugador, el portal sirve para reservar una cancha sin escribirle al complejo y, con RIVAL, para juntar a los que faltan y que el partido se juegue.

El portal tiene éxito si (el founder, 2026-10-15):

- entran reservas que no pasaron por el WhatsApp del complejo;
- el jugador reserva solo y rápido, sin que nadie lo ayude;
- los jugadores usan RIVAL;
- el que reservó una vez vuelve a reservar.

La vara medible del rediseño: un jugador nuevo reserva en su complejo desde el link que le pasó el complejo con menos toques que hoy, medido contra `docs/producto/jugadores-y-portal.md`, y cada error dice qué pasó y qué hacer.

El panel tiene éxito si:

- de 20 a 22 el encargado registra cada cobro y cada venta en el momento, sin irse de la pantalla en la que está y sin errores de plata;
- el dueño, desde el celular, sabe cómo va la noche sin llamar a nadie.

## Positioning

**Panel.** Está hecho para la forma en que se cobra una cancha de fútbol: después del partido y de a partes. Cada jugador paga lo suyo o paga un equipo por vez, en efectivo o con MercadoPago cargado a mano, y la cantina se atiende en el mismo mostrador.

La promesa general es que el complejo funciona bajo control aunque el dueño no esté encima. La seña online es opcional y nunca va de titular. El orden del discurso es el de la landing (`/para-complejos`), que desde el 2026-12-17 es la referencia de cómo habla TurnoGol cuando vende. Detalle comercial en el repo privado `turnogol-negocio`.

**Portal.** La reserva del jugador cae en la misma grilla con la que el complejo trabaja todo el día: si el complejo carga ahí sus turnos, lo que el portal muestra libre está libre. RIVAL sale con el partido del grupo y el tablón juntos, sobre un solo modelo de partido. El partido del grupo sirve aunque no haya nadie más en la zona y se comparte en el WhatsApp del grupo. Es la respuesta al arranque en frío que hizo eliminar Falta Uno en junio. El tablón suma desconocidos cuando hay densidad. Confianza baja: el pedido es de un solo cliente. Aun así, el dueño va con todo y sin umbral de reversión (`docs/producto/rival.md`).

## Operating Context

### Portal

Hay poco uso real que medir: el piloto empezó a recibir reservas online recién al publicar su link, el 2026-10-16 (números en el repo privado). Lo que sigue sale del código y de las decisiones.

- **Llegada por el link.** `turnogol.app/<slug>` abre la página del complejo con hoy elegido y sin hora ni cancha. El complejo lo comparte desde el cierre del alta, con un mensaje de WhatsApp ya escrito, o lo copia del panel.
- **El navegador interno.** El link que se toca en Instagram, y quizá en WhatsApp, puede abrirse en el navegador de esa app, y Google no deja iniciar sesión desde navegadores embebidos (`disallowed_useragent`). Verificado el 2026-10-22 con la documentación de Google y reportes de otros sitios (depende de cada app y de Google, no del código), todavía **sin probar en un teléfono**: Instagram y Facebook abren el link en su navegador interno y ahí Google falla; WhatsApp abre el link de un chat en el navegador del teléfono y Google anda (su navegador interno solo abre botones de plantillas de empresas grandes, y el de iPhone para todos los links está en desarrollo). Desde entonces, en un navegador interno el ingreso pone primero el email y después un "Continuar con Google" que, al tocarlo, le pide al teléfono abrir la misma página en su navegador (`externalBrowserUrl`); ahí el jugador toca Google de verdad. Ese salto no es una API (en iPhone, Instagram lo acepta solo desde un toque y ya cerró una vez el esquema anterior) y todavía **no está probado en un teléfono**: si no se abre, lo único que se le dice es que entre con su email. Nunca se le pide copiar un enlace ni buscar el menú de la app.
- **Cuánto cuesta reservar** (foto del 2026-10-14, contada en el código de `ece4ef34`; turno de hoy, sin seña, celular de 390 px): un jugador nuevo con Google pasa por 6 pantallas y hace 5 toques; con email, 7 pantallas, 6 toques y 3 campos; uno que vuelve con la sesión abierta, 3 pantallas y 2 toques. Si vuelve sin sesión, el código lo trata como nuevo. De 70 textos de error y de estado, 40 no decían qué pasó o qué hacer. El portal se rediseñó después y no se volvió a medir: es el "antes", no el estado de hoy.
- **Entrar.** Sin contraseña: Google o un enlace por mail (en un navegador interno va primero el email). Nadie pide teléfono ni completar el perfil para reservar (el teléfono es opcional al confirmar). La primera vez, la frase bajo el botón de ingreso ("Al continuar declarás que sos mayor de 18 años y aceptás los Términos y condiciones") vale como declaración: no hay casilla, el servidor lo exige y lo registra (ADR-012).
- **Formatos.** Cada cancha tiene su formato, de Fútbol 4 a Fútbol 11 (`courts.format`; `FORMAT_OPTIONS` en `src/components/public/courtFacets.ts`), y un complejo puede mezclarlos. La capacidad no se carga: se deriva como formato × 2.
- **Precios.** Cada complejo decide si el jugador ve sus precios (`settings.hide_public_prices`; por defecto se ven). Un complejo piloto pidió ocultarlos (#416). Ocultos, el jugador no ve montos en el portal, en los mails ni en las APIs públicas, salvo su propia plata (la devolución de una seña y el export de sus datos). Si el complejo cobra seña, MercadoPago muestra el monto en su propia página.

### Panel

Lo que sigue sale de 8 días de producción del complejo piloto (14 al 22 de septiembre de 2026), una foto histórica de un solo cliente. Los números exactos están en el repo privado `turnogol-negocio`; acá va solo lo que orienta el diseño.

- **Horario.** Se opera de tarde a la madrugada; la hora pico es a las 19 y a las 20. De mañana no opera nadie.
- **El momento crítico, de 20:00 a 22:00.** Cobros de turnos y ventas de cantina se amontonan en la media hora que sigue al final de cada turno. Mientras tanto, el encargado atiende a los que llegan y contesta el WhatsApp.
- **Cobro.** Se cobra después del partido y de a partes: casi nadie paga antes de empezar, la mayoría de los turnos se paga en dos o más veces y casi la mitad mezcla métodos (efectivo primero, MercadoPago cargado a mano después, algo de transferencia).
- **Un turno terminado y sin cobrar es plata que todavía no entró.** Lo normal es cobrarlo en la media hora que sigue al partido, pero si nadie lo cobra se pierde de vista, y en pocos días se juntó mucha plata en turnos jugados y no cobrados (2026-09-25). No es deuda: es un turno no cobrado.
- **Cantina.** Es la tarea más frecuente: muchas ventas por noche, de ticket chico, casi todas sueltas y no atadas a un turno. El pico coincide con el de los cobros.
- **Carga de turnos.** Se cargan pocos por día, casi siempre para el mismo día y con muy poca anticipación. Entran por WhatsApp.
- **Ver si hay lugar** pasa con cada WhatsApp. No se puede medir, pero tiene que ser lo más frecuente.
- **Cada tanto:** cancelaciones, fiados, eventos sin cargo (escuelitas) y unos pocos turnos fijos.
- **Nunca, en los 8 días:** cierre de caja, reposición de stock, equipo, métricas, fotos, logo o perfil público.
- **Dispositivo.** El mostrador usa una notebook chica con mouse. El piso de diseño es 1366×768, que con el navegador deja unos 1280×650 px útiles, sin scroll horizontal a 375 px. El dueño usa el celular.
- **Cantidad de canchas.** El cliente típico tiene de 1 a 4 canchas (decisión del dueño del 2026-12-17; antes decía 4 a 6). Los complejos de 10 o más son un **techo a no romper**, no el caso para el que se decide: la grilla de 12 canchas entra entera en 1280×650 sin barra horizontal (se probó con 12 y 16). Más de 16 queda sin diseñar. El precio del plan es por cantidad exacta de canchas, decreciente por cancha (`src/modules/billing/pricing.ts`).
- **Cuenta compartida.** Hoy el encargado entra con el usuario del dueño y el panel no sabe quién cobra. El código soporta el rol `manager` y la invitación de encargados, pero el diseño no puede depender de eso: ni la pantalla de inicio ni la navegación pueden suponer que el encargado tiene usuario propio.

## Capabilities and Constraints

### Para todo el producto

- Montos en centavos de ARS. Horas en UTC en la base, que se muestran en hora argentina. Día operativo: el turno de las 23 y los de la madrugada pertenecen al día en que arrancó la jornada.
- Ley 25.326: nunca texto libre sobre personas. Las etiquetas son un enum cerrado de 5.
- Vetos de producto (los vigentes están en `CLAUDE.md`): sin billetera virtual del jugador; sin saldo a favor ni deuda de abonados (desde la decisión del 2026-11-27 existen los acuerdos mensuales y los packs de turnos para escuelitas y grupos fijos, que no son saldo ni deuda); el no-show no es deuda (es un softban por reincidencia); sin recordatorio de turno al jugador como función a promover; el jugador no tiene Realtime; no hay AFIP. Falta Uno vuelve como RIVAL v1, diseñado de cero (`docs/producto/rival.md`).
- Torneos: detrás del flag `tournaments`, apagado globalmente y chequeado en la página y en cada Server Action.
- Sin feature freeze desde el 2026-10-22 (`docs/producto/diseno-y-textos.md`): las features nuevas se proponen y se diseñan, y el panel vuelve a recibir mejoras. Cambiar precio, seña por defecto o lifecycle sigue necesitando decisión escrita del dueño.

### Portal: lo que existe

- home (buscador de Zona y Cancha y la ventana de complejos de la localidad) y `/explorar` (Zona, Cancha de Fútbol 4 a 11 y Mapa), para buscar complejos;
- Adiviná el jugador del día (`/jugador-del-dia`), un juego diario sin cuenta que se abre desde la home (`docs/producto/jugador-del-dia.md`);
- página del complejo: datos, fotos, servicios, reseñas y la reserva en una sola pantalla (los días arriba en una fila, las horas en cuadrados y, al tocar una hora, una barra de "Reservar" con la cancha y el precio), más los partidos abiertos de RIVAL si el flag está prendido y el complejo tiene alguno publicado;
- reserva de turnos de 60 minutos, con seña por MercadoPago si el complejo la pide (`requires_deposit`, 30% por defecto) o con pago en el complejo, hasta 6 días antes por defecto (`booking_advance_days`);
- pantallas de reserva confirmada, pago pendiente y error;
- Mis reservas: ver y cancelar (solo reservas confirmadas) hasta que el turno termina; después es una ausencia. Las horas de la política del complejo (12 por defecto) solo deciden si se devuelve una seña pagada, y la devolución la hace el complejo: TurnoGol no reembolsa por API;
- cuenta (`/configuracion`; `/perfil` redirige ahí), exportar los datos y eliminar la cuenta;
- favoritos y compartir;
- barra de abajo en el celu (Canchas, Rival con el flag, Reservas y Cuenta; quien es de un club suma Mi Club, y quien está en la lista de RIVAL ve Hoy, Canchas, Equipos y Perfil) y cabecera en la compu;
- dos temas completos, claro y oscuro: por defecto se ve el del celular y el botón para cambiarlo queda arriba a la derecha;
- para dueños: `/para-complejos`, la experiencia `/para-complejos/armar`, `/precios` y las páginas "Próximamente" de TurnoGol Cam (`/cam`), Replay (`/replay`) y organizadores (`/organizadores`): hoy no hay cámara ni video (`docs/producto/turnogol-cam.md`).

### RIVAL: construido

> La visión completa de RIVAL (clubes, tablas, la media, la figura, el relato y los complejos) está en `docs/producto/rival.md`.

Conviven dos modelos. **Fase 1**, el nuevo, pide el flag `rival` y además que quien arma esté en una lista de emails (`RIVAL_V2_ALLOWLIST`, o `*` para todos; quién está en la lista no se ve desde el repo) o sea miembro de un Fijo, para las fechas de ese Fijo; sumarse con el link puede cualquiera con cuenta. Incluye: Hoy, Armar partido (con la cancha dibujada y la lista de WhatsApp pegada), Armar equipos, resultado con tarjeta para compartir, Mis Fijos (con la tabla del grupo), Mi Club y partidos entre clubes, avisos "Se busca", Tu Carta, y bloquear y denunciar. **v1**, para todos con el flag, es lo de abajo. Detalle y reglas de cada uno en `docs/producto/rival.md`.

Lo esencial de v1:

- **El partido del grupo:** el organizador arma el partido en un complejo de TurnoGol y pasa el link al grupo de WhatsApp. Cada uno toca "Voy", con cuenta de jugador, y todos ven cuántos faltan. Hay cupo duro y un banco con promoción automática; "Me bajo" no tiene penalidad.
- **El tablón:** el mismo partido, publicado como "Faltan N", "Se busca arquero" o "Busca rival". El organizador acepta a cada uno, y el aceptado ve el WhatsApp del organizador (`wa.me`). Sin chat propio.
- **Sin dependencia de la reserva.** El complejo se elige de una lista de complejos activos de TurnoGol. El partido lleva el sello "Reservada en TurnoGol" si el organizador tiene una reserva confirmada en ese complejo y hora (se deriva en cada lectura, no se guarda); si no, "Ya tengo la cancha" es obligatorio al armar.
- **Sin cuenta** se puede mirar el partido y el tablón (que nunca muestra personas), pero no sumarse.
- **Perfil:** nombre corto, foto opcional, posición (Arquero, Defensor, Mediocampista, Delantero o "Donde me pongan"), zona y la carrera (reservas jugadas más partidos RIVAL jugados). La zona es texto libre "Ciudad, Provincia" elegido con buscador de localidad (ya no es lista cerrada). Posición, zona y carrera las ve solo el organizador, dentro del partido. Nombre corto y foto los ve además quien tenga el link y sesión.
- **Niveles:** Tranqui · Parejo · Picante.
- **Bans:** frenan RIVAL (para organizar y para sumarse en ese complejo) el ban global y el manual del complejo. Los softbans automáticos (ausencias, cancelación tardía) no: castigan reservar online, no jugar con otros.
- **Moderación:** denuncias con motivos cerrados y ocultamiento automático con 3.
- **Alertas:** por mail, con opt-in por complejo y tope de un mail por día por jugador; "Busca rival" no genera alerta.
- **Textos legales:** publicados en `/rival/reglas`, en la sección 10 de `/terminos` y en la sección 9 de `/privacidad` (revisión legal aplicada el 2026-12-12).
- Va detrás del flag `rival` (según el dueño, prendido el 2026-10-29; qué está prendido en producción no se ve desde el repo). La ficha del complejo muestra hasta 4 "Partidos abiertos" solo con el flag prendido. Hay un panel de monitoreo y revisión en `/super-admin/rival`. **Sin umbral de reversión:** la revisión a 30 días elige la próxima ola. Lo que falta: `docs/producto/rival.md`, "No decidido".

### Portal: restricciones

- Alcance del vidrio (2026-11-13): todo lo que no es el panel del complejo: home, `/explorar`, la ficha `/[slug]`, confirmar, la vuelta de la reserva, Mis reservas, Cuenta, `/ingresar`, `/aceptar-terminos`, `/verify`, Rival, las páginas para complejos (`/para-complejos`, `/precios`, el blog, los legales) y las pantallas de error. Quedan fuera el panel, el alta (`/onboarding` y `/register`, con La Previa siempre oscura), el super admin, la experiencia `/para-complejos/armar` y las páginas "Próximamente" (`/cam`, `/replay` y `/organizadores`). Las pantallas de RIVAL Fase 1 van en su estilo propio, "Marino eléctrico" (`DESIGN.md`). Una pantalla nueva del portal se construye en vidrio (`data-portal-glass`). El rediseño no cambia la lógica de reserva, seña y MercadoPago.
- Todo funciona con los precios ocultos.
- Cuentas separadas (decisión del 2026-08-19): una cuenta de complejo o de super admin no puede ser jugador con el mismo mail ni la misma cuenta de Google. El callback cierra la sesión de ese intento y manda a `/verify` (`account_conflict`), que ofrece entrar con otro email o con otra cuenta de Google.
- Sin puntajes ni reseñas entre personas y sin texto libre sobre personas (Ley 25.326). RIVAL v1 salió sin rankings y sin feed, por su spec (Fase 1 suma la tabla privada de cada Fijo); desde el 2026-10-29 las tablas de RIVAL se pueden diseñar con sus condiciones (decisión del 29/10), y un feed de publicaciones sigue vetado. Sin billetera ni pagos entre jugadores (veto de `CLAUDE.md`). La app nativa está decidida desde el 2026-12-15 y en construcción (`docs/producto/app-jugador.md`).
- No hay push web de ningún tipo (decisión del 2026-12-01, `docs/producto/avisos.md`): ni para el jugador ni para el dueño. Los avisos al dueño van por mail y por WhatsApp desde el número de TurnoGol (en construcción); dentro del panel, la grilla avisa de las reservas online nuevas con cartel y sonido. El push llega solo con la app nativa, que todavía no está publicada. No reintroducir service worker ni carteles de permiso.
- La reserva no lleva QR: no sirve para nada (el founder, 2026-10-15). Se sacó de la pantalla de reserva confirmada y del comprobante en #423.
- La pantalla de reserva confirmada tampoco lleva código de reserva ni "Descargar comprobante" (el founder, 2026-11-19). Se había dejado el código "para que el complejo lo busque", pero el panel no lo muestra en ninguna parte y nadie del complejo lo pide: era el QR con otra forma. El comprobante del jugador es el turno mismo (complejo, cancha, día, hora). No reponerlos sin decisión del dueño; el código sigue existiendo donde el complejo lo recibe escrito: los mensajes del jugador por WhatsApp, los mails de cancelación, el panel de devolución de "Mis reservas", la lista de devoluciones de Caja y el export de datos (`src/lib/booking-code.ts`).
- Vocabulario de pantalla hoy: Canchas (el buscador, en la barra), Explorar, Reservas (Mis reservas), Cuenta, Ingresar, complejo, cancha, turno, reserva, seña, "Fútbol 5", "Hay lugar", "Queda 1", "Completo", "Partidos abiertos". RIVAL: "Partidos", "Mis partidos", "Armar un partido", "Voy", "Voy al banco", "Quiero sumarme", "Anotar a mi equipo", "Publicar en RIVAL", "Faltan 3" / "Falta 1", "Se busca arquero", "Busca rival", "El banco", "Se juega", "Se cayó", "Donde me pongan" (decisión del 2026-11-29).

### Portal: sin decidir

- Si un complejo puede impedir que se cancele tarde: es una regla nueva, no es de RIVAL y no es urgente.
- Si "Continuar con Google" anda desde los navegadores internos de Instagram y WhatsApp (sin probar en un teléfono).

### Panel: lo que existe

**Lo que existe y el refinamiento sobre el estilo actual conserva:**

- grilla por cancha y por día;
- turnos sueltos de 60 minutos;
- eventos de N horas enteras, con precio editable o sin cargo y repetibles;
- bloqueos;
- turnos fijos (abonados, con precio por sesión), con acuerdos mensuales y packs de turnos para escuelitas y grupos fijos (decisión del 2026-11-27);
- cobros parciales con métodos mezclados, "Pagó uno" (un contador visual) y cobro por equipo (cada cobro guarda de qué equipo es);
- fiados;
- cantina con catálogo y stock;
- caja: día operativo con corte propio, Cuentas y Productos, y un resumen automático de cuánto entró, por dónde y de qué (sin cierre manual);
- jugadores y personas, con etiquetas de un conjunto cerrado;
- no-show con softban;
- reservas online con seña opcional por MercadoPago;
- aviso de reservas online nuevas dentro de la grilla (cartel y sonido) y avisos al dueño por mail;
- configuración: canchas, precios por franja, horarios que cierran pasada la medianoche, reservas, avisos, equipo, facturación y perfil público;
- torneos, detrás de un feature flag apagado;
- vender (cantina) se hace desde Hoy; Caja agrupa Cuentas y Productos.

**Restricciones:**

- Este refinamiento sobre el estilo actual es de presentación. La lógica de negocio, las Server Actions, las queries y el schema no cambian. Si una mejora de UX los necesita, se frena y se decide aparte. Así se decidió el 2026-09-25 guardar el equipo de cada cobro (`docs/producto/caja-y-cantina.md`).
- Roles: `admin` (se muestra como Dueño; todo) y `manager` (Encargado; Hoy, grilla, reservas, caja y jugadores; sin Ajustes, Equipo, Canchas ni Reportes).
- La lógica del turno y la plata: un turno jugado y sin cobrar es urgente y va en rojo ("No cobrado"), nunca como deuda; si nadie anota el cobro, a las 24 h de terminado se da por cobrado en efectivo.
- Vocabulario de pantalla del panel: Hoy, Grilla (con la Agenda como pestaña Lista; la URL sigue siendo `/reservas`), Caja (Cuentas y Productos), "Clientes y Fijos" (pestañas Personas y Turnos fijos), Canchas (solo dueño), Torneos (con flag), Reportes (solo dueño) y Ajustes; turno, evento, bloqueo, seña, fiado, cancha. Nunca "Pagando ahora", "Pendiente", "Reservado" ni "No-show" en pantalla.

**Sin decidir:**

- Cuentas separadas para el encargado: por ahora no se empujan. Se diseña para la cuenta compartida.

**Ya no es así:** la "Caja del día" (apertura con fondo inicial y cierre con arqueo) se eliminó el 2026-09-11 y no se repone, ni como cierre opcional: nadie la usaba. Desde el 2026-09-25 el cierre es automático (el resumen de arriba de Caja › Cuentas, sin contar billetes). Las tablas `daily_cash_opens` y `daily_cash_closes` quedan en el schema solo con datos históricos, sin UI ni escritura.

## Brand Commitments

- El nombre es TurnoGol. El logo es el wordmark "TURNO" + "GOL" (verde, cursiva pesada) y el isotipo "TG", en `public/brand-assets/`. El refinamiento sobre el estilo actual del panel no toca el logo.
- El portal es de vidrio (decisión del 2026-11-13; reglas de UX y movimiento en [`docs/producto/diseno-y-textos.md`](docs/producto/diseno-y-textos.md)): superficies translúcidas con desenfoque, borde claro de 1 px, brillo interior arriba, radios grandes y un resplandor verde suave de fondo; el hero lleva una foto (de noche en oscuro, de día en claro); tipografía Archivo; el verde significa solo acción y lugar disponible. La referencia es el estilo de Apple con la marca de TurnoGol: terminación de primera y cero fricción, tipo ecommerce. Reemplaza a La Previa (el look del 2026-10-20), a La Reserva de la ficha y al portal plano del 2026-11-08 (con sus mockups); de este último sobrevive la barra inferior de vidrio y que día, hora y tamaño viven en la URL. Es distinto del panel (cuyo nombre de diseño, "El Mostrador", no aparece en pantalla) y conserva el nombre, el logo y el verde de marca. Claro y oscuro son de primera, con el tema del sistema por defecto. La accesibilidad AA no se negocia: el contraste se mide sobre el fondo ya renderizado, el foco es visible y se respetan reducir movimiento, reducir transparencia y más contraste. La autoridad visual es `DESIGN.md`. Hay variantes (`DESIGN.md`): la home, Precios, el pie y Mi cuenta van en azul oscuro en vez del resplandor verde (decisiones del 2026-12-16 al 2026-12-23), y RIVAL Fase 1 en "Marino eléctrico", siempre oscuro.
- La página que abre el link del complejo es de TurnoGol: lleva su marca y su marco. A los complejos se les vende que tienen su propio link (`turnogol.app/<slug>`), así que, adentro de ese marco, la página es del complejo (el founder, 2026-10-15).
- La sección de comunidad del portal se llama RIVAL: "RIVAL powered by TurnoGol".
- La voz es español rioplatense, directo y sin tecnicismos: "tan simple que un niño lo entienda" (regla del dueño). El panel admin es "denso pero obvio"; el portal, "cero fricción, tipo ecommerce" (`CLAUDE.md`).
- TurnoGol habla como empresa, en primera del plural ("Escribinos", "Te ayudamos"), nunca en nombre de una persona (el founder, 2026-09-28).
- Se persuade con el encuadre, nunca con el número: sin cupos, contadores ni testimonios inventados (`docs/producto/vendedores-y-referidos.md`, R6).
- El manual visual y el marketing brain de `public/brand-assets/` son marketing de agosto de 2026. Hablan de multideporte, usan "Probá TurnoGol gratis" (freemium) y ponen la seña automática de titular, así que contradicen decisiones vigentes (solo fútbol, seña opcional, prueba de 30 días) y no son autoridad para el panel ni para el copy. Las 12 capturas oficiales en modo oscuro de esa carpeta siguen siendo válidas como imagen.
- El logo se usa solo con los PNG oficiales: sin deformar proporciones, cambiar tipografías del isotipo, aplicar sombras excesivas ni alterar los verdes.
- Se persuade con el encuadre; los únicos números válidos son el precio, la mecánica del producto y los que diga el propio dueño. Nada de datos verificables que no salgan de datos reales (prueba social, escasez, contadores: Ley 24.240).

## Evidence on Hand

**Portal**

- `docs/producto/rival.md`: el foco en el jugador, lo construido y lo que falta.
- `docs/producto/jugadores-y-portal.md`: la línea base de fricción del 2026-10-14 (pantallas, toques y textos de error). Es el "antes" del rediseño y no se volvió a medir.
- Lo que pidió el dueño del complejo piloto (un perfil, "me falta 1", "busco rival" y "busco arquero") y el pedido de ocultar precios: datos de un cliente real, el detalle vive en el repo privado.
- Lo que no hay y no se inventa: volumen sostenido de reservas online, jugadores entrevistados, cuántos llegan por el link y cuántos por la búsqueda, desde qué navegador, y nadie usando RIVAL. Tampoco testimonios de jugadores, ni cupos, confirmados o publicaciones de ejemplo que pasen por reales.

**Panel**

- Los 8 días de producción del piloto (conteos de solo lectura) y las respuestas del founder del 2026-09-23: en el repo privado y en el historial de git (`docs/rediseno-panel/insumos.md`).
- Decisiones vigentes del mostrador: `docs/producto/reservas-y-grilla.md` y `docs/producto/caja-y-cantina.md`.
- Lo que no hay y no se inventa: testimonios, frases textuales del complejo, métricas de satisfacción, un segundo complejo con uso medido, y cuánto se mira la grilla.

## Product Principles

### Portal

1. **Reservar sin escribirle a nadie.** Cada duda que obliga a preguntarle al complejo devuelve la reserva al WhatsApp. Antes de confirmar se lee todo: cuándo, qué cancha, si hay seña y qué pasa si se cancela.
2. **El que llega por el link no conoce TurnoGol.** Viene a reservar en su complejo, desde el celular, y lo hace solo y rápido. Entrar con una cuenta es parte de reservar, no un trámite aparte.
3. **Volver cuesta menos que la primera vez.** El que ya reservó encuentra su complejo y su próximo turno sin buscarlos.
4. **Cada complejo manda en su página.** El formato de cada cancha, los precios a la vista u ocultos, la seña y la política de cancelación salen del complejo. Nada se diseña dando por hecho el fútbol 5, los 10 jugadores o los precios visibles.
5. **RIVAL junta gente de verdad.** Primero le sirve al grupo propio, aunque no haya nadie más en la zona; después, a desconocidos. Los cupos, los confirmados y las publicaciones son reales o no se muestran.

### Panel

1. **Lo de cada minuto le gana el lugar a lo de cada mes.** Vender, cobrar y ver si hay lugar van primero. Cerrar la caja, el stock, el equipo, las métricas y la configuración van donde no estorben.
2. **Se cobra sin irse de donde uno está.** Un cobro o una venta se registran sobre la pantalla actual, en el momento en que aparece la plata.
3. **Jugado y sin cobrar es urgente.** Se muestra en rojo: "No cobrado" en la Grilla, "Cobrar $X" en la cancha que lo tiene y "Turnos no cobrados" en Hoy y en Caja. Nunca como deuda: es plata que no entró, y hasta que se cobra no está en la caja ni en las métricas. Si nadie anota el cobro, a las 24 h de terminado se da por cobrado en efectivo (decisión del dueño, 2026-09-26). Un turno que se está jugando y todavía debe se cobra a tiempo y va sin color; uno pagado entero va en verde.
4. **El panel muestra el estado, no pide memoria.** Quién pagó y cuánto falta se lee sin abrir nada.
5. **Cuando la persona imaginada y el mostrador no coinciden, gana el mostrador.** Las decisiones se apoyan en lo medido en uso real, no en las personas originales.

## Accessibility & Inclusion

- WCAG 2.1 AA en tema claro y oscuro, en las dos superficies. Es la práctica actual: el a11y de Storybook corre en los dos temas.
- El estado nunca se comunica solo con color.
- Portal: el caso principal es el celular. Los objetivos táctiles miden 44 px o más y nada depende del hover. El jugador no es técnico: los textos usan sus palabras, sin jerga ni códigos, y cada error dice qué pasó y qué hacer. El vidrio respeta las preferencias del sistema (reducir movimiento, reducir transparencia, más contraste) y se lee también sin `backdrop-filter`.
- Panel: el caso principal es mouse en una PC. En el celular, los objetivos táctiles miden 44 px o más. Tiene que poder leerse bajo presión: montos, horas y estados se leen de un vistazo.
