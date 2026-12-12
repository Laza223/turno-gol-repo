# BORRADOR: reglas y privacidad de RIVAL Fase 1

> **No es texto final ni legal.** Es un borrador para que el dueño lo revise (decisión [`2026-12-11`](../decisions/2026-12-11-rival-fase1-sprint1.md), "Pendiente del dueño antes de la entrega 2"). Mientras tanto, la frase "Al seguir aceptás las reglas de RIVAL" de la hoja de apodo apunta a `/terminos`. La versión que se acepta queda guardada como `rival-fase1-2026-12-11` (`RIVAL_CARD_TERMS_VERSION` en `src/modules/rival/matchday.service.ts`): si el texto cambia de fondo, hay que cambiar esa versión.

## Qué es

RIVAL te ayuda a juntar a tu grupo para un partido en un complejo que usa TurnoGol. Quien arma el partido pasa un link. Cada uno confirma con "Voy", como jugador o como arquero. Si la cancha se llena, los que llegan después quedan en el banco y suben solos, en orden, si alguien se baja.

## Reglas de uso

1. RIVAL es para mayores de 18 años. Lo declaraste al crear tu cuenta de TurnoGol.
2. Tu apodo es lo único que escribís sobre vos y lo ven los del partido. Nada ofensivo, nada que identifique a otra persona y nada de datos de contacto.
3. No hay notas, comentarios ni calificaciones sobre otras personas.
4. No hay plata entre jugadores. TurnoGol no cobra ni reparte el costo de la cancha.
5. Si no vas a ir, bajate desde el partido así sube el que sigue. Pasada la hora del partido no se anota ni se baja nadie.
6. Armar un partido en RIVAL no reserva la cancha. Si el partido dice "Sin turno reservado", el turno se arregla con el complejo como siempre.
7. Si el complejo cancela el turno, nadie más se puede anotar. Te enterás al abrir el partido.
8. Podemos sacar un apodo o un partido que no cumpla estas reglas.

## Qué datos guardamos y quién los ve

| Dato                                                      | Quién lo ve                                  | Cuánto se guarda                     |
| --------------------------------------------------------- | -------------------------------------------- | ------------------------------------ |
| Tu apodo y la fecha en que aceptaste las reglas           | Los del partido, solo si entraron con cuenta | Mientras tengas la cuenta            |
| Que vas a un partido (jugador o arquero, titular o banco) | Los del partido, solo si entraron con cuenta | 12 meses después del partido         |
| El nombre de un invitado que anotaste                     | Los del partido, solo si entraron con cuenta | Se borra 30 días después del partido |
| Tus Fijos (grupo, día y hora)                             | Los miembros del Fijo                        | Mientras haya miembros o partidos    |

- Quien abre el link sin cuenta ve el complejo, el día, la hora y cuántos van. Nunca nombres ni fotos.
- El complejo no ve el plantel de RIVAL.
- Te mandamos un solo mail de RIVAL Fase 1: cuando subís del banco a titular.

## Tus derechos (Ley 25.326)

- Podés descargar tus datos de RIVAL desde tu cuenta (exportación de datos).
- Si borrás tu cuenta, salís de todos los partidos y Fijos y se borra tu apodo. Si eras titular, sube el primero del banco.
- Si un complejo deja TurnoGol, se borran los partidos y Fijos de ese complejo.

## Para decidir (dueño)

- ¿El link de "reglas de RIVAL" va a una página propia (`/rival/reglas`) o a una sección de `/terminos`?
- ¿Hace falta mencionar a los invitados en esta versión? La UI de invitados entra en la entrega 3; la base ya la soporta.
- Revisión legal del texto final antes de cargar `RIVAL_V2_ALLOWLIST`.
