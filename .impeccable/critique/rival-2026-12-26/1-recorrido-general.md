**Flujo 1: recorrido general.** Código bajo `src/`. Fotos bajo `fotos/`. Solo lectura, no toqué nada.

## 1. Puntaje: 25/40 (aceptable)

1. Estado visible: 2. "Hoy" se enciende donde no es Hoy y el partido desaparece al empezar (F3, F10).
2. Mundo real: 3. Palabras llanas, pero "Canchas" no dice que ahí están tus reservas (F8).
3. Control y libertad: 2. Flecha a otro lado y pantallas sin vuelta (F2, F5, F6).
4. Consistencia: 2. Vueltas fijas, dos barras y pie del portal (F2, F12, F13).
5. Prevención de errores: 2. Ofrece armar lo ya armado (F4).
6. Reconocer sin recordar: 2. Sin lista no hay "mis partidos" (F1, F7, F9).
7. Atajos: 3. "Voy" directo desde Hoy.
8. Minimalismo: 3. Hoy es limpio; sobran barra y pie (F11).
9. Recuperarse de errores: 3. Los avisos vencidos y links rotos tienen salida.
10. Ayuda: 3. Los estados vacíos dicen qué hacer.

Carga mental: 2 fallas de 8 (hay que acordarse de dónde está el partido; "Canchas" agrupa dos cosas). Moderada.

## 2. Veredicto
Se nota hecho para este producto: todo gira alrededor de "turno, link, quién va".
Lo mejor: Hoy y el paso de la reserva a "Armar partido".
Lo peor: quien está fuera de la lista no puede volver a su partido, y las flechas van a un destino fijo, no a donde estabas.

## Mapa real (celular)
**En la lista.** Barra: Hoy / Canchas (buscador y Mis reservas, con selector) / Equipos (Mi Club o el Fijo) / Perfil (Carta, con botón "Cuenta").
- Entradas: reserva confirmada o Mis reservas → Armar → La cancha; WhatsApp → La cancha o fichar; home → `/rival`.
- Sin vuelta propia: La cancha, aviso, fichar. "Se busca" no tiene flecha, pero sí barra.
- Flechas: Armar → `/rival`; Fijo → lista de Equipos; escudo, fundar, álbum y bloqueados vuelven bien.
- Casi inalcanzables: `/rival` y Mis partidos.
- Mis reservas: Canchas → selector, o Perfil → Cuenta → Ver todas. Cuenta se entiende. Partidos abiertos no se encuentran.

**Fuera de la lista.** Barra: Canchas / Rival / Reservas / Cuenta (más Mi Club). Hoy da 404. Mis Fijos existe, pero ningún menú lleva ahí (solo La cancha o el switch de Mi Club).

## 3. Lo que funciona
- Desde Hoy se ve cuándo se juega, en grande, y se confirma sin entrar (`HoyView/partido-de-hoy`).
- El puente de la reserva cambia según el estado: "Armar partido", o "Ver partido" y "Pasar link" con el cupo (`RivalBridge/*`).
- Hoy vacío y el aviso caído dan una salida clara (`HoyView/sin-nada`, `SearchView/ya-no-esta`).

## 4. Hallazgos

| ID | P | H | Dónde | Qué pasa y a quién le duele | Arreglo | Comando |
|---|---|---|---|---|---|---|
| F1 | P1 | 6 | `app/(player)/rival/mis-partidos/MyMatchesView.tsx:156`; `shared/db/migrations/106_rival_offline_count.sql` (`rival_my_matches`); `components/site/PlayerBottomNav.tsx:23` | Invitado fuera de la lista toca "Voy". Después entra a Rival → Mis partidos y lee "Todavía no tenés partidos", porque solo lista los viejos. Le queda buscar el link en WhatsApp. | Sumar ahí los partidos nuevos (`rival_home` ya los trae) y un acceso a Mis Fijos. | harden |
| F2 | P1 | 3 | `app/(player)/rival/armar/ArmarForm.tsx:290`; `ArmarForm/con-turno` | La "←" va siempre a `/rival`. Desde la reserva, Hoy, el Fijo o Perfil cae en "Partidos", claro y de otro estilo. | Volver de donde vino; sin historial, a Hoy (o a la reserva si trae `?reserva`). | harden |
| F3 | P2 | 1 | `shared/db/migrations/143_rival_resultado_al_terminar.sql:550` | Hoy solo trae partidos que no empezaron. A las 21:05 el que llega tarde no ve cancha ni equipo; puede ver "¿Cuándo sale el próximo?". | Dejarlo como tarjeta principal hasta que termine, con "Se está jugando". | harden |
| F4 | P2 | 5 | `app/(player)/mis-reservas/MisReservasView.tsx:276,480` | Dice "Armar el partido" aunque ya exista. En la lista, completa todo el formulario y recién al final le avisan que ya estaba. | Reusar `getBookingBridge` y mostrar "Ver partido". | harden |
| F5 | P2 | 3 | `app/(player)/rival/matchday-actions.ts:205`; `club-match-actions.ts:155` | El redirect de la acción suma historial: atrás desde "¡Partido armado!" vuelve a Armar, como si no se hubiera creado. | Redirigir con `RedirectType.replace`. | harden |
| F6 | P2 | 3 | `.../matchday/MatchdaySections.tsx:48`; `.../aviso/[id]/SearchView.tsx:72`; `.../fichar/[token]/FicharView.tsx:73`; `MatchdayView/anotado-organizador` | Sin "volver" y, en la lista, sin barra. La única salida es el logo, que no parece botón. | "←" de 44 px junto al logo; sin historial, a Hoy. | layout |
| F7 | P2 | 6 | `app/(player)/rival/equipos/page.tsx:43-45`; `fijos/[id]/page.tsx:54`; `FijoView/tabla` | Con un solo Fijo y sin club, "Equipos" abre el Fijo sin switch. "Fundar club" aparece solo si toca la "←". | No saltar la lista si puede ver Mi Club, o poner el switch en el Fijo. | layout |
| F8 | P2 | 2 | `app/reserva/[bookingId]/exito/BookingSuccessCard.tsx:50`; `PlayerBottomNav.tsx:62` | La reserva confirmada no tiene "Ver mis reservas" porque "está en la barra". En la lista ya no está: quedó dentro de "Canchas". | Para la lista, link "Ver mis reservas" ahí. | clarify |
| F9 | P2 | 6 | `docs/producto/rival.md:282` (fuera de `src`); `app/home/RivalSection.tsx:76` | En la lista, a partidos abiertos y sus alertas se llega solo por links sueltos (home, pie, flecha de Armar, Cuenta). El doc lo reconoce; el problema es encontrarlos. | En "Se busca", link "Avisame por mail / ver partidos abiertos". | clarify |
| F11 | P2 | 8 | `PlayerBottomNav.tsx:102`; `stadium.css:538`; `app/globals.css:1255` | Fuera de la lista, también sin sesión, La cancha suma la barra clara del portal bajo "Voy": unos 165 px fijos y 4 salidas que compiten. El doc dice que para ellos la barra no cambia. | Sacarla en La cancha, Armar y el aviso para todos. | distill |
| F10 | P3 | 1 | `components/site/rival-nav.ts:53` | "Hoy" encendido en `/rival`, Mis partidos, partido viejo, nuevo y reglas. | No marcar pestaña ahí. | polish |
| F12 | P3 | 4 | `components/site/PortalFrame.tsx:67` | El pie del portal, con logo TurnoGol, se dibuja debajo de las pantallas oscuras; no hay regla que lo oculte. El doc (línea 147) dice que ninguna muestra ese logo. | Ocultarlo en celular con `data-rival-head="own"`. | polish |
| F13 | P3 | 4 | `rival/BoardView.tsx:269`; `MisReservasView.tsx:480`; `BookingSuccessCard.tsx:123` | "Armar partido", "Armar el partido" y "Armar un partido". | "Armar partido" en todos. | clarify |

## 5. Personas
- **Casey (reservó y toca "Armar partido")**: llega a Armar sin problema. Se arrepiente, toca "←" y aparece en "Partidos", no en su reserva (F2). Si crea y toca atrás, ve Armar otra vez (F5). Para volver a la reserva no encuentra "Reservas" (F8).
- **Jordan (usa RIVAL y quiere ver cuándo juega)**: en la lista, un toque en Hoy y listo. Durante el turno ya no está (F3). En La cancha no sabe cómo salir (F6).
- **Fede (llega por WhatsApp, fuera de la lista)**: toca "Voy" con la barra compitiendo abajo (F11). El jueves abre la app, entra a Rival → Mis partidos: "Todavía no tenés partidos" (F1). Cree que no quedó anotado.

## 6. Lo que no pude comprobar
- El valor de `RIVAL_V2_ALLOWLIST` en producción. Con `*`, F1 deja de pasar para quien tiene sesión; F11 sigue para quien entra sin sesión.
- F5, F11 y F12 salen del código, sin foto: falta probar atrás, la barra con el dock y el pie en un celular real.
- No vi fotos de Mis reservas, Cuenta ni Mis partidos; F4 y F1 salen del código y del SQL.
- En reserva confirmada y `/explorar` la barra se pide después de cargar, así que puede saltar de la versión común a la de 4 pestañas.
