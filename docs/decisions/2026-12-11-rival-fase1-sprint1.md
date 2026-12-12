# Decisión: RIVAL Fase 1, Sprint 1 — el partido del grupo en "La cancha"

**Fecha:** 2026-12-11. **Decide:** Lazar (founder). Fuente de producto: [`docs/rival/RIVAL-BLUEPRINTS-FASE1.md`](../rival/RIVAL-BLUEPRINTS-FASE1.md) (Blueprints 1, 2A y 2B-1). Fuera de alcance: todo `RIVAL-FASE-1-5-RETENCION.md`.

## Contexto

RIVAL v1 (decisión [`2026-10-22`](2026-10-22-rival-v1.md)) está prendido desde el 29/10 y casi no se usa. El blueprint de Fase 1 rediseña el partido del grupo: invitados sin cuenta, arqueros, organizador que no juega, Fijos y una vista de cancha. Ese modelo no entra en las tablas de v1, y extenderlas obligaría a redefinir en producción triggers que quedan activos para todos al mergear.

## Decisión

1. **Modelo nuevo al lado de v1.** Tablas `rival_matchdays`, `rival_matchday_entries`, `rival_fijos`, `rival_fijo_members` y `rival_player_cards` (migración 130), sin policies: la app llega solo por funciones `SECURITY DEFINER` (`rival_md_*`). No se modifica ninguna tabla, trigger ni función de v1. v1 sigue vivo y conviven.
2. **Quién lo ve.** Variable `RIVAL_V2_ALLOWLIST` (emails). Arma partidos quien está en la lista y, para las fechas de su Fijo, quien es miembro activo de ese Fijo. Se suma cualquiera con cuenta y el link. **Lista vacía = todo lo nuevo apagado** (interruptor de emergencia).
3. **Invitados con nombre** (sin cuenta), anotados por alguien que ya está en el partido. Nombres y fotos del plantel **solo con sesión**; sin sesión se ven cancha, cupo y fichas anónimas.
4. **Sin reserva online también se puede.** En el piloto los turnos entran por WhatsApp y los carga el encargado: no tienen cuenta de jugador y no se pueden vincular en este sprint. El partido sale "sin turno vinculado" y sirve para juntar los Voy. Vincular turnos cargados por el complejo (Blueprint 5B) es el primer candidato del sprint siguiente.
5. **El cuestionario de división (2B-2) entra en el Sprint 2**, con "Armar equipos", que es lo único que lo usa. En el Sprint 1 el primer ingreso pide solo apodo y la casilla de 18+.
6. **Orden de entrega:** base de datos (inerte) → circuito (Armar, Voy, banco, Me bajo, hojas de WhatsApp, mail de ascenso) → invitados → puente en la reserva confirmada.

## Enmiendas a decisiones anteriores

| Decisión anterior                                                                                  | Cambia a                                                                                                                                                                                                                                                                                                     |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Nunca texto libre sobre personas (CLAUDE.md)                                                       | Dos excepciones nuevas, cortas (1 a 18 caracteres) y propias del jugador o de quien anota: el **apodo** de la carta y el **nombre de un invitado**. El nombre del invitado se anula a los 30 días del partido. El nombre de un Fijo se deriva ("Martes 21hs · Complejo") y no es texto libre en este sprint. |
| v1 #3: el partido nace de una reserva                                                              | Se puede armar sin cancha reservada (queda marcado "sin turno vinculado").                                                                                                                                                                                                                                   |
| [29/11](2026-11-29-rival-vocabulario-y-entradas.md) #4: RIVAL en la reserva confirmada es un extra | Para quien puede armar, "Armar partido" pasa a ser el botón principal y "Avisarle al grupo" queda de secundario. Para el resto, la pantalla queda igual.                                                                                                                                                     |
| "Poco mail" (`rival-mail.service.ts`)                                                              | Se suma un mail: al suplente que sube del banco a titular.                                                                                                                                                                                                                                                   |
| `DESIGN.md`: portal de vidrio                                                                      | "Dark Stadium" rige solo en las pantallas completas de RIVAL (La cancha, Armar, primer ingreso). Lo incrustado en otras pantallas sigue en vidrio.                                                                                                                                                           |
| Decisión 03/11: sin datos de personas para los invitados                                           | Quien anota a un invitado declara en ese toque que es mayor de 18 y que está avisado.                                                                                                                                                                                                                        |

## Reglas donde el blueprint calla

- Hasta 3 invitados por persona por partido.
- Si el anfitrión se baja, sus invitados sin reclamar se bajan con él.
- Pasada la hora del partido no se anota ni se baja nadie.
- Máximo 3 partidos activos por organizador (aparte del tope de v1).
- El ascenso del banco llena todos los lugares libres de una vez. Un arquero que sube con los 2 arcos ocupados entra como jugador.
- Si el complejo cancela el turno vinculado, nadie se puede anotar, pero sí bajarse y cancelar el partido.

## Vocabulario: blueprint → pantalla

| Blueprint                                   | En pantalla (Sprint 1)                                               |
| ------------------------------------------- | -------------------------------------------------------------------- |
| `Armar partido`                             | "Armar partido" (en la pestaña Rival de v1 sigue "Armar un partido") |
| `Voy` / `Me bajo` / `El banco`              | Igual que v1                                                         |
| `La cancha`                                 | Nombre de la vista del partido nuevo                                 |
| `Tu Carta`                                  | No se muestra: la carta solo guarda apodo y aceptación               |
| `Cancelled` / `venue` / `user`              | En código: `canceled`, `tenant`, `player`                            |
| Pestañas `Hoy · Canchas · Equipos · Perfil` | No cambian en este sprint (siguen Explorar, Rival, Reservas, Cuenta) |

## Consecuencias

- Retención, export y baja de cuenta tienen dos fuentes (v1 y modelo nuevo) mientras convivan.
- Un partido sin turno vinculado no suma nada en ninguna tabla futura (regla de verificación del blueprint §0.1).
- Si el complejo mueve o cancela el turno, nadie recibe aviso: se ve al abrir La cancha.
- Pendiente del dueño antes de la entrega 2: texto de reglas y privacidad de Fase 1, imágenes de cada pantalla y prueba en dos teléfonos reales.

## Requisitos antes de cargar `RIVAL_V2_ALLOWLIST`

La migración 130 sale sola y es inerte. Antes de que nadie pueda escribir en el modelo nuevo tienen que estar, en la entrega 2:

- el wipe de retención por complejo (entradas → partidos → miembros → Fijos, antes de `bookings`) y el anulado del nombre de los invitados a los 30 días;
- la llamada a `rival_md_release_player` dentro de `anonymizePlayer`;
- el chequeo inverso de "una reserva, un solo partido" en el alta de v1 (la base de v1 no mira el modelo nuevo y no se toca).

## Orden de los sprints de Fase 1 (2026-12-11)

El blueprint no fija qué va en cada sprint. Decide Lazar:

1. **Sprint 1** (en curso): puente post-reserva, Armar partido, La cancha y primer ingreso.
2. **Sprint 2**: vincular los turnos que carga el encargado (Blueprint 5B, antes de todo lo que necesita "turno verificado"), Armar equipos, cuestionario de división, Post-partido y tarjeta 9:16 para compartir (generada en el servidor con `next/og`).
3. **Sprint 3**: Hoy y Canchas, Equipos (Mis Fijos y Mi Club) y búsquedas.
4. **Sprint 4**: Perfil, Tu Carta 9:16, privacidad y moderación.

Forma de trabajo: el diseño (maquetas, decisiones y spec técnica de cada sprint) se hace en una sesión que orquesta; el código lo escriben sesiones aparte, de a una entrega por vez, y la sesión que orquesta revisa cada una antes de pasarla al dueño.
