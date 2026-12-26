---
tema: App oficial para iPhone y Android
verificado: 2026-12-26
codigo:
  - mobile/
  - src/app/api/mobile
  - src/shared/mobile-api
  - src/server/middleware/with-player-app.ts
---
# App oficial de TurnoGol (iPhone y Android)

> Fuente de verdad sobre la app nativa. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR.

## Qué es

Una sola app, "TurnoGol", para App Store y Play Store. La primera versión es para el jugador: buscar cancha, reservar, pagar la seña, ver sus turnos y recibir avisos. RIVAL y el modo complejo se suman después a la misma app. Una reserva hecha en la app entra a la grilla igual que una de la web.

## Cómo funciona hoy

**En construcción: no está publicada.** Existe solo la base del proyecto en `mobile/` con una pantalla de pruebas técnicas (pago y avisos).

- Está hecha con Expo (React Native) y Expo Router, en TypeScript.
- `mobile/` es un proyecto aparte, con su propio `package.json` y su propio lockfile. La raíz fuerza una sola versión de React para la web y React Native exige la suya. Se trabaja parado en `mobile/`, nunca desde la raíz.
- `ios/` y `android/` se generan solos y no se commitean.

**Ingreso (servidor hecho, faltan las pantallas).** La app pide un código con `POST /api/mobile/v1/auth/code`, lo verifica directo contra Supabase y con el token llama a `POST /session`, que da de alta al jugador. El mail de la app trae solo el código, sin enlace. `GET /me` devuelve el jugador y `POST /terms` acepta términos y +18: una cuenta nueva nace sin aceptarlos y no puede escribir hasta hacerlo. Google y Apple todavía no están.

**Lectura y favoritos (servidor hecho, faltan las pantallas).** Sin cuenta: `GET /complexes` (mismo buscador que `/explorar`), `GET /cities`, la ficha `GET /complexes/[slug]` y sus horarios `/availability?date=`. Con sesión: `GET /bookings` (próximos e historial, con lo que pasa si cancela ahora), `GET /favorites` y `PUT`/`DELETE /favorites/[complexId]`, que se pueden repetir sin efecto. Reservar, pagar y cancelar desde la app todavía no están. Si el complejo oculta sus precios no viaja el precio del turno; la seña de una reserva propia sí, como en la web.

## Alcance de la primera versión (decidido, sin terminar)

**Entra:** explorar, ficha con horarios, reservar con y sin seña, mis reservas, cancelar, cómo llegar, compartir con el grupo, favoritos, perfil y baja de cuenta. Ingreso con código por mail, Google y Apple.

**Mejoras que solo da la app:**

- Recordatorio 24 horas y 2 horas antes del turno, con horario silencioso. Se puede apagar.
- Aviso si el complejo cancela el turno.
- Repetir turno en un toque.

**En la primera actualización, no en el lanzamiento** (2026-12-22):

- "Avisame si se libera" un horario ocupado. Avisa a todos los anotados y se lo queda el primero que reserva.
- El turno en la pantalla bloqueada el día del partido.

**No entra:** RIVAL, modo complejo, torneos, reprogramar, mapa embebido y comentarios de reseñas (el texto escrito por usuarios obliga a tener denuncia y bloqueo).

## Reglas técnicas decididas

- La app usa una API propia, `/api/mobile/v1`, solo para jugadores y con token. La sesión por cookies de la web y del panel no cambia.
- La lógica de negocio es la misma de la web: la Server Action y la API llaman al mismo servicio. Nada se copia.
- La búsqueda y la disponibilidad de la app van por `/api/mobile/v1`, con sus propios límites, y no por `/api/public/*`: ahí el tope es por IP y en datos móviles muchos celulares comparten la misma.
- Las fechas las resuelve el servidor. La app no calcula el día operativo ni si un turno ya pasó.
- El contrato entre la app y el servidor son un solo juego de esquemas Zod en `src/shared/`; la app los importa solo como tipos.
- MercadoPago vuelve a una página puente `https` de TurnoGol que abre la app: así no depende de que acepte un esquema propio.
- Volver de MercadoPago no confirma nada: la app le pregunta al servidor, que decide con el webhook de siempre.
- El permiso de notificaciones se pide después de la primera reserva, nunca al abrir.
- Los avisos usan tablas nuevas. Las del push web (`player_push_subscriptions`, `player_reminder_sends`) son residuo a retirar y no se reviven.

## Por qué

- **Una app, con el jugador primero** (2026-12-15): es lo más rápido y lo menos riesgoso de aprobar en las tiendas.
- **Expo** (2026-12-15): un solo código para las dos tiendas, en el mismo lenguaje que la web, y la versión de iPhone se arma en la nube sin tener una Mac.
- **RIVAL en la segunda versión** (2026-12-15): los nombres de club y las fotos que suben usuarios exigen más moderación en la revisión de Apple.
- **Estilo TurnoGol con piezas nativas** (2026-12-15): colores, letra y fotos de TurnoGol con las barras, gestos y hojas de cada celular.
- **Mejoras en dos tandas** (2026-12-22): "Avisame si se libera" y la pantalla bloqueada son las que más trabajo y pruebas llevan; sin ellas la app se publica antes.
- **Android sale en paralelo con iPhone** (2026-12-22, deja sin efecto "iPhone primero" del 2026-12-15): con una cuenta personal, Google pide 12 probadores durante 14 días seguidos, y el dueño puede juntarlos.

## No decidido / falta construir

- Las pantallas de todo el alcance. En el servidor faltan reservar, pagar, cancelar, editar el perfil, la baja de cuenta, el ingreso con Google y Apple y los avisos.
- Si el turno en pantalla bloqueada se puede iniciar con la app cerrada, y qué equivalente lleva Android: se define al construir la segunda tanda.
- Textos legales de la app (avisos, ingreso con Apple): los aprueba el dueño antes de publicar.
- Para más adelante: RIVAL, grilla y aviso de reserva nueva para el complejo, reservar con un QR sin instalar y widget de próximo turno.
