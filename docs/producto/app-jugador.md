---
tema: App oficial para iPhone y Android
verificado: 2026-12-15
codigo:
  - mobile/
---
# App oficial de TurnoGol (iPhone y Android)

> Fuente de verdad sobre la app nativa. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR.

## Qué es

Una sola app, "TurnoGol", para App Store y Play Store. La primera versión es para el jugador: buscar cancha, reservar, pagar la seña, ver sus turnos y recibir avisos. RIVAL y el modo complejo se suman después a la misma app. Una reserva hecha en la app entra a la grilla igual que una de la web.

## Cómo funciona hoy

**En construcción: no está publicada.** Existe solo la base del proyecto en `mobile/` con una pantalla de pruebas técnicas (pago, avisos y turno en pantalla bloqueada).

- Está hecha con Expo (React Native) y Expo Router, en TypeScript.
- `mobile/` es un proyecto aparte, con su propio `package.json` y su propio lockfile. La raíz fuerza una sola versión de React para la web y React Native exige la suya. Se trabaja parado en `mobile/`, nunca desde la raíz.
- `ios/` y `android/` se generan solos y no se commitean.

## Alcance de la primera versión (decidido, sin construir)

**Entra:** explorar, ficha con horarios, reservar con y sin seña, mis reservas, cancelar, cómo llegar, compartir con el grupo, favoritos, perfil y baja de cuenta. Ingreso con código por mail, Google y Apple.

**Mejoras que solo da la app:**

- Recordatorio 24 horas y 2 horas antes del turno, con horario silencioso. Se puede apagar.
- Repetir turno en un toque.
- "Avisame si se libera" un horario ocupado. Avisa a todos los anotados y se lo queda el primero que reserva.
- El turno en la pantalla bloqueada el día del partido.

**No entra:** RIVAL, modo complejo, torneos, reprogramar, mapa embebido y comentarios de reseñas (el texto escrito por usuarios obliga a tener denuncia y bloqueo).

## Reglas técnicas decididas

- La app usa una API propia, `/api/mobile/v1`, solo para jugadores y con token. La sesión por cookies de la web y del panel no cambia.
- La lógica de negocio es la misma de la web: la Server Action y la API llaman al mismo servicio. Nada se copia.
- Volver de MercadoPago no confirma nada: la app le pregunta al servidor, que decide con el webhook de siempre.
- El permiso de notificaciones se pide después de la primera reserva, nunca al abrir.
- Los avisos usan tablas nuevas. Las del push web (`player_push_subscriptions`, `player_reminder_sends`) son residuo a retirar y no se reviven.

## Por qué

- **Una app, con el jugador primero** (2026-12-15): es lo más rápido y lo menos riesgoso de aprobar en las tiendas.
- **Expo** (2026-12-15): un solo código para las dos tiendas, en el mismo lenguaje que la web, y la versión de iPhone se arma en la nube sin tener una Mac.
- **RIVAL en la segunda versión** (2026-12-15): los nombres de club y las fotos que suben usuarios exigen más moderación en la revisión de Apple.
- **Estilo TurnoGol con piezas nativas** (2026-12-15): colores, letra y fotos de TurnoGol con las barras, gestos y hojas de cada celular.
- **iPhone sale antes que Android** (2026-12-15): con una cuenta personal, Google pide 12 probadores durante 14 días seguidos antes de publicar.

## No decidido / falta construir

- Todo el alcance de la primera versión.
- Si el turno en pantalla bloqueada se puede iniciar con la app cerrada, y qué equivalente lleva Android: se define con la prueba técnica.
- Textos legales de la app (avisos, ingreso con Apple): los aprueba el dueño antes de publicar.
- Para más adelante: RIVAL, grilla y aviso de reserva nueva para el complejo, reservar con un QR sin instalar y widget de próximo turno.
