**Assessment A: flujo 9, Perfil y cuidado de la gente.** Solo lectura, no toqué nada. Las rutas de la tabla son relativas a `src/app/(player)/rival/`.

## Puntaje

1. Estado visible: 2. Bloquear no confirma nada y los partidos totales nunca se muestran (F1, F2).
2. Lenguaje del jugador: 3. Natural, con algún texto cojo (F16).
3. Control y libertad: 3. Las hojas se cierran bien; desbloquear no tiene vuelta (F6).
4. Consistencia: 3. Denunciar un nombre explica antes de enviar; denunciar a una persona no (F5, F19).
5. Prevención de errores: 3. Bloquear se confirma y "Enviar" espera el motivo (F6, F18).
6. Reconocer antes que recordar: 2. Para bloquear hay que acordarse en qué partido estaba (F4, F13).
7. Eficiencia: 3. Compartir y poner logros son directos.
8. Minimalismo: 3. El Perfil está limpio; las reglas no (F11).
9. Recuperación de errores: 3. Mensajes claros, con reintento.
10. Ayuda: 2. Las reglas no se encuentran (F11, F12).

**Total: 27/40 (Acceptable).**

## Veredicto

Está hecho para este producto: marcos de metal, "Agente libre", club y número, voseo. No sirve para otra app sin cambiarlo.
Lo mejor es la Carta con su álbum.
Lo peor: al bloquear no pasa nada visible, y los números del marco no cierran.

## Lo que funciona

- "Compartir mi Carta" es lo más fuerte de la pantalla después de la Carta. Según el código, la vista previa es el mismo archivo que se comparte y la foto se puede apagar.
- El álbum dice cómo se gana cada logro y muestra en ámbar el avance ("Vas 2 de 3 complejos").
- La confirmación de bloqueo es corta y dice "No le avisamos". La suspensión dice hasta cuándo, por qué y qué podés seguir haciendo.

## Hallazgos

| ID | P | H | Dónde | Qué pasa y a quién le duele | Arreglo | Comando |
|---|---|---|---|---|---|---|
| F1 | P1 | 1 | `safety/PersonSheets.tsx:399-402`; `bloquear.png` | Al bloquear, la hoja se cierra y la pantalla queda igual. Quien viene de un mal momento no sabe si funcionó. | Hoja "Listo, bloqueaste a Rulo. Lo ves en Perfil, en Personas bloqueadas." | harden |
| F2 | P1 | 1 | `perfil/PerfilView.tsx:251`, `perfil/AwardSheets.tsx:29`; `dorso__entera.png` | El dorso dice 14 partidos (12 meses), la fila "faltan 22 para Ídolo" (50) y el total real, 28, no aparece en ningún lado. La cuenta no cierra. | "Llevás 28 de 50 partidos para el marco Ídolo". | clarify |
| F3 | P1 | 6 | `perfil/AwardSheets.tsx:124,140` | "Subir una foto" y "Cambiar mi foto" van a `/configuracion`, que abre en Resumen con la próxima reserva. La foto está en Ajustes, "Foto de Rival". Callejón. | `href="/configuracion#foto"`: la hoja ya se abre con ese ancla (`ConfiguracionView.tsx:152-158`). | harden |
| F4 | P1 | 6 | `rival_home` (migr. 143:550); `perfil/PerfilView.tsx:215-240` | Hoy solo trae partidos por jugar (más un resultado pendiente para quien lo carga). No hay lista de jugados y desde Perfil no se puede bloquear. Quien entró por un aviso depende de un link o mail viejo. | Fila "Bloquear o denunciar a alguien" que lleve a los últimos partidos jugados (necesita consulta nueva). | shape |
| F5 | P2 | 4 | `safety/PersonSheets.tsx:297-299` (sin foto) | Antes de enviar no dice quién revisa ni que el otro no se entera. Recién aparece después. Con miedo a la represalia, no se envía. | Bajo el título: "No se entera de que fuiste vos. La revisa TurnoGol." | clarify |
| F6 | P2 | 3 | `perfil/bloqueados/BlockedView.tsx:49`; `con-personas.png` | Un toque desbloquea, sin preguntar. La persona desaparece de la lista y para volver a bloquearla hay que buscarla en un partido. | Dejar la fila con "Bloquear de nuevo" hasta salir de la pantalla. | harden |
| F7 | P2 | 2 | `safety/PersonSheets.tsx:386-389`; `bloquear.png` | No dice que en un partido ya armado siguen los dos (solo nombra grupo y club), ni que WhatsApp no queda bloqueado. | "Si ya están en un partido, grupo o club, los dos siguen ahí. En WhatsApp bloquealo aparte." | clarify |
| F8 | P2 | 1 | `perfil/AwardSheets.tsx:29`; `tu-marco.png` | No avisa que solo suma de titular, ni que sin resultado cargado tarda 48 h (migr. 147). "Jugué y no me contó". | "Suma si fuiste titular. Si nadie carga el resultado, aparece a los 2 días." | clarify |
| F9 | P2 | 2 | `perfil/CardFace.tsx:127`; `sin-partidos-fuera-de-la-lista__entera.png` | En cero, "turno reservado" solo se lee en el dorso. El nuevo puede armar sin turno y no sumar nunca. | Cambiar la fila: "Jugá 1 partido con turno reservado y sos Debutante". | onboard |
| F10 | P2 | 2 | `card-awards.ts:163-164` (en `modules/rival`); `con-tu-carta.png` | La barra mide solo el tramo: con 28 de 50 prende 1 de 10. Parece que recién arranca y los casilleros no coinciden con "22". | Barra sobre el total (28/50) o sacarla. | distill |
| F11 | P2 | 8 | `reglas/RivalRules.tsx:285-289`; `reglas__entera.png` | 30 puntos seguidos más la tabla de datos, unas 13 pantallas, sin índice. Bloquear está en el punto 21. | Subtítulos y 5 saltos arriba: Partidos, Clubes, Avisos, Cuidarte, Tus datos. | layout |
| F12 | P2 | 10 | `perfil/PerfilView.tsx:215-240`, `SuspensionNotice.tsx:12-23` | Ni el Perfil ni el aviso de suspensión llevan a las reglas. | Fila "Reglas de RIVAL" y link en la suspensión. | harden |
| F13 | P3 | 6 | `con-tu-carta__entera.png`, `recien-empezando__entera.png` | "Elegir tu cara" queda al fondo; tocar la inicial da vuelta la carta. | Subir esa fila sobre el álbum mientras no haya cara ni foto. | layout |
| F14 | P3 | 1 | `safety/PersonSheets.tsx:344-360` | "Recibimos tu denuncia" no dice si además quedó bloqueado. | Sumar "También lo bloqueaste." | clarify |
| F15 | P3 | 8 | `stadium/TermsPrompt.tsx:33`; `reglas-viejas.png` | Párrafo de 7 renglones y vuelve a pedir el apodo a quien venía a ver su carta. | Dos viñetas, sin el campo. | distill |
| F16 | P3 | 2 | `card-awards.ts:94`; `vacio__entera.png` | "Hacé 3 en un partido": ¿3 qué? | "Hacé 3 goles en un partido". | clarify |
| F17 | P3 | 5 | `SuspensionNotice.tsx:19`; `con-fecha.png` | El mail es la única salida y es un link de un renglón, menos de 44 px. | Botón "Escribinos". | adapt |
| F18 | P3 | 5 | `perfil/PerfilView.tsx:169-177` | Suspendido y en cero, igual ve "Armar partido" bajo un aviso que dice que no puede. | Ocultar ese botón. | harden |
| F19 | P3 | 4 | `error.tsx:25`; `con-digest.png` | El error sale en tema claro dentro de pantallas siempre oscuras. | Variante oscura en las pantallas completas. | polish |

## Personas

- **Jugador que llega por WhatsApp y quiere bloquear:** abre Hoy y el partido ya no está. En Perfil no hay nada (F4). Encuentra el link en el chat, toca los tres puntos, bloquea y la hoja se cierra muda (F1). Vuelve a tocar para comprobar y ve "Desbloquear".
- **Jordan, recién empieza:** ve una "N" gigante y "Te falta 1 partido para Debutante" sin saber que necesita turno reservado (F9). Quiere poner su foto, llega a "Próxima reserva" y abandona (F3).
- **Casey, con una mano:** compartir es obvio y el pie "Tocá la carta para ver tus números" hace descubrir el giro. Se traba al comparar 14 partidos con "faltan 22" (F2).

## Lo que no pude comprobar

- No hay foto de "Elegí tu cara", compartir la Carta, el formulario de denuncia, el festejo de marco ni `/rival/baja`; los juzgué por código (baja se ve bien). Las fotos `elegir-cara`, `editar` y `denunciar` muestran el estado posterior, no la hoja.
- El giro, el menú de compartir del teléfono y si la barra de abajo tapa la fila del marco en un celular real.
- Si el aviso o el mail de "te aceptaron" sirven para volver a un partido ya jugado (afecta la gravedad de F4).
- Lector de pantalla y teclado.
