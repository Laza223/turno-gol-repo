## Puntaje (flujo Hoy)

1. Visibilidad del estado: 2. No confirma el "Voy"; turno cancelado o sin reservar casi no se ve.
2. Mundo real: 3. Voseo y palabras de cancha; "8/10" y "Arquero" quedan sueltos.
3. Control y libertad: 3. Pestañas claras y hojas que se cierran.
4. Consistencia: 2. Hoy calla estados que La cancha sí muestra.
5. Prevención de errores: 2. Partidos sin cancha se ven como firmes.
6. Reconocer antes que recordar: 2. Puede esconder mi turno; filas sin nombre del grupo.
7. Flexibilidad y eficiencia: 3. "Voy" sin salir de Hoy.
8. Estética y minimalismo: 3. Limpio; carteles y avisos ajenos compiten.
9. Recuperación de errores: 3. Mensajes claros junto al botón.
10. Ayuda: 2. La pantalla vacía no aclara que armar no reserva.

**Total: 25/40 (Aceptable).**

## Veredicto

Se nota hecho para esto: día y hora gigantes, cupo en diagonal y "Voy" a un toque.
Lo mejor: cuando hay una sola cosa, la tarjeta principal dice qué hacer.
Lo peor: Hoy no contesta bien "¿juego o no?": no confirma tu "Voy", no avisa que falta cancha y puede esconder tu próximo turno.

## Lo que funciona

- Cuándo, dónde y cuántos se leen de un vistazo (`partido-de-hoy`).
- "Turno reservado" y "Fijo sin armar": una frase y un botón que ya lleva el turno o el grupo cargado.
- El "Voy" de la primera vez pide el apodo en el mismo recorrido. Los botones de la pantalla miden 44 px o más.

## Hallazgos

Base: ``
`Hoy` = `src/app/(player)/rival/hoy/HoyView.tsx` · `disp` = `src/modules/rival/hoy-display.ts` · `143` = `src/shared/db/migrations/143_rival_resultado_al_terminar.sql`

| ID | P | H | Dónde | Qué pasa y a quién le duele | Arreglo | Comando |
|---|---|---|---|---|---|---|
| F1 | P1 | 1 | disp:87-96; Hoy:362-367 | Tocás "Voy" y, si todavía falta gente (lo normal), desaparecen los botones, queda "Ver partido" y al lado "Faltan 1". La tarjeta nunca dice "Vas", tampoco al volver mañana. | Donde estaban los botones: "Vas · Titular". Mientras carga, "Anotándote…". | harden |
| F2 | P1 | 5 | Hoy:313-328; `matchday-display.ts`:100 | Un partido sin turno se ve igual que uno reservado. La cancha muestra "Sin turno reservado" en ámbar; Hoy no. El grupo puede ir a una cancha que nadie reservó. | La misma etiqueta en la tarjeta y en "Después". | harden |
| F3 | P1 | 1 | Hoy:318-325; `stadium.css`:191; `turno-cancelado` | "Turno cancelado" es un rótulo gris de 12 px. Lo que grita es "HOY 21:00", medidor verde y botón neón. "Turno cambiado" usa el mismo rótulo chico. | Título rojo "Turno cancelado", hora tachada, medidor apagado. | clarify |
| F4 | P1 | 6 | disp:40-48, 61-77 | Con cualquier partido próximo, mi turno reservado sin partido no aparece en ningún lado, aunque sea esta noche y el partido la semana que viene. "Falta armar" del Fijo también desaparece. | Principal: lo más cercano. El resto va a "Después" como "Falta armar". | harden |
| F5 | P1 | 1 | disp:40-48; Hoy:133, 168-199 | La tarjeta principal ignora los partidos de club y los abiertos. Quien solo tiene esos lee "¿Cuándo sale el próximo?" arriba de su propio partido. | Mostrar el vacío solo si tampoco hay esas filas; el más cercano puede ser principal. | harden |
| F6 | P1 | 1 | 143:550, 601; `MatchdaySheets.tsx`:167 | Si el organizador cancela, el partido desaparece de Hoy sin rastro, y el Fijo tampoco pide rearmar. La hoja promete "Los anotados lo van a ver cancelado". | Dejarlo hasta la hora con "Partido cancelado" en rojo (pide migración). | harden |
| F7 | P2 | 1 | 143:550, 585 | Al empezar la hora, el partido se va de Hoy. El que llega tarde y busca "¿qué cancha era?" no la encuentra. | Mantenerlo hasta que termine, con "Se está jugando". | harden |
| F8 | P2 | 8 | Hoy:71-101; `partido-de-club` | El día del partido lo primero que se lee es un pendiente viejo en ámbar. El de club ocupa 4 renglones; dos o más carteles empujan "Voy" hacia abajo. El orden es el documentado: decide el dueño. | Si la tarjeta es de hoy, carteles abajo y en un renglón. | layout |
| F9 | P2 | 8 | Hoy:135-166 (sin foto) | "Se busca", que son avisos de otros, va antes que mis próximos partidos y los baja. | Pasarlo después de lo propio. | layout |
| F10 | P2 | 6 | disp:63-67; `partido-de-hoy` | "Después" no dice qué grupo es, muestra "8/10" pelado y "Te falta confirmar" en gris. | "Los del jueves · Complejo Norte"; lo pendiente en ámbar. | clarify |
| F11 | P2 | 10 | Hoy:444-454; `sin-nada` | "El próximo" supone que ya jugaste. No se entiende la diferencia entre "Armar partido" y "Reservar cancha", ni que armar no reserva. | "Todavía no tenés partidos. Armá el partido y pasá el link. Armar no reserva la cancha." | onboard |
| F12 | P3 | 4 | Hoy:381-389 | "Arquero" solo parece un dato o un filtro. | "Voy al arco". | clarify |
| F13 | P3 | 2 | disp:17-25 | Nunca dice "Mañana": hay que calcular qué día es. | "Mañana 22:00". | clarify |
| F14 | P3 | 3 | `hoy/VenueRequestSheet.tsx`:86-101; `pedi-tu-cancha` | El texto invita a armar el partido y el único botón es "Listo". | Botón "Armar partido"; la X cierra. | onboard |
| F15 | P3 | 2 | Hoy:456-461; `sin-nada` | "Pedí tu cancha" suena a reservar, justo debajo de "Reservar cancha". | "Decinos cuál es". | clarify |

## Personas

- **Casey (una mano, apurada):** abre, ve primero el cartel ámbar, baja a "HOY 21:00" y toca "Voy". Se van los botones y lee "Faltan 1": ¿entré? Tiene que abrir "Ver partido" para saberlo (F1, F8).
- **Jordan (primera vez, sin nada):** lee "¿Cuándo sale el próximo?", duda entre los dos botones y toca "Armar partido" creyendo que reserva (F11). "Pedí tu cancha" lo confunde más (F15).
- **El que llegó por WhatsApp:** dijo "Voy" en el link y el día del partido entra a Hoy para ver la cancha. Si son las 21:05, ya no está (F7). Si el organizador canceló, tampoco (F6). Si nunca hubo turno, Hoy no se lo dice (F2).

## Lo que no pude comprobar

- Sin foto, juzgado por código: estado después de tocar "Voy", bloque "Se busca", "Turno cambiado", partido sin turno y formulario de "Pedí tu cancha". En ese formulario el error sale al fondo y el teclado podría taparlo.
- No probé en un celular real ni medí la espera al cambiar de pestaña.
- Cuántos jugadores caen en F4 y F5 depende del uso real.
- F6: no vi ningún mail de cancelación en la acción ni en los jobs; no revisé triggers de base.

No edité ni creé archivos, ni levanté nada.
