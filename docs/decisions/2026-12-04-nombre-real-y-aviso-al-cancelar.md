# Nombre de verdad del jugador y aviso al cancelar a último momento

Estado: **decidido y llevado al código (2026-12-04).** Decisor: Lazar, en el chat.

## Por qué

Un complejo se quejó de que no sabía quiénes eran los jugadores que reservaban por la app: veía nombres como "Boca" o "Juanperez". El jugador no escribía eso. Desde el 2026-10-21 el ingreso con mail no pedía nombre, y el sistema armaba uno con la parte local del correo (`nameFromEmail`). Casi todos los que entraron con mail quedaron sin apellido y con el usuario del correo como nombre. Los que entraron con Google sí tenían nombre y apellido reales. Casi nadie tenía teléfono, así que el complejo tampoco podía escribirles.

El mismo complejo dijo que los jugadores cancelan demasiado desde que pueden hacerlo en dos toques. Los datos de producción no muestran eso: la app cancela en una proporción parecida al bot y a los turnos fijos, y viene bajando. Lo que cuesta plata es la cancelación de último momento: lo cancelado con más de un día de anticipación casi siempre se volvía a alquilar, y lo de último momento casi nunca. La penalidad por cancelar tarde casi no actúa, porque la mayoría de los jugadores reservan una sola vez.

## 1. Nombre de verdad, una sola vez

- A quien no tiene apellido se le piden **"Nombre o apodo" y "Apellido", los dos obligatorios**, y **"Teléfono", opcional**. Va en la pantalla de confirmar la reserva, antes del botón, y se pide **una sola vez**: al guardar ya tiene apellido.
- Quien entró con Google y tiene apellido no ve nada nuevo. El ingreso sigue sin pedir nombre.
- **Solo letras** (con tildes y ñ), espacios, apóstrofo, guion y punto. Al menos 2 letras en cada campo y hasta 40 caracteres. Sin números ni emojis: "Nico 10" o "El 9" no pasan. El nombre es para que el complejo sepa quién es, no un usuario.
- Sin lista de nombres prohibidos (clubes, etc.) por ahora. Se suma si después de unas semanas siguen apareciendo.
- El jugador sin apellido no se confirma solo al volver del enlace del mail: completa los datos y desliza. Los textos del ingreso ya no prometen que la reserva queda confirmada al tocar el enlace.
- En el perfil, el apellido pasa a ser obligatorio. Ahí no se aplica la regla de solo letras, para no trabar a quien ya tiene un nombre con números y entra a cambiar otra cosa.
- El servidor lo exige aunque el formulario no traiga los campos. El nombre nunca viaja en la URL.
- Código: `src/modules/players/player-name.ts`, `src/app/(public)/[slug]/reservar/`.
- Pendiente aparte: RIVAL todavía arma el nombre con el mail en su propio ingreso.

## 2. Aviso al cancelar, sin bloquear

- **No se prohíbe cancelar online cerca del turno.** El que no va a ir no viene igual: bloquearlo convierte la cancelación en un faltazo sin aviso, y el complejo se entera recién en la cancha.
- Si faltan **menos de 24 horas**, el diálogo de cancelar del jugador agrega una línea: "Faltan N horas. A esta altura es difícil que el complejo vuelva a alquilar la cancha." No suma toques.
- Una advertencia por vez: si ya aplica la penalidad por cancelar tarde o se pierde la seña, ese texto manda y este no se suma.
- Código: `lastMinuteCancelText` en `src/modules/bookings/late-cancel.ts`, `LAST_MINUTE_CANCEL_HOURS` en `src/shared/constants.ts`.
- Para hablar con cada complejo, no es código: la única palanca que cambia la conducta es la seña. Una seña solo en horario pico sería una función nueva y una decisión de negocio aparte.
