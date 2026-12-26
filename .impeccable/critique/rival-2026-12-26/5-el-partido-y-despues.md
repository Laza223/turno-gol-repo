**Flujo 5, "El partido y después".** `MD` = `src\app\(player)\rival\cancha\[code]\matchday`. `RV` = `...\src\app\(player)\rival\stadium\stadium.css`. Fotos: `scratchpad\fotos\MatchdayView\`.

**Toques para cargar un 5 a 3 con goleadores y Figura (contados en el código)**
- Con equipos guardados, **20**: Cargar (1), marcador (8), abrir goleadores (1), goles (8), Figura (1), Guardar (1). Más scroll.
- Sin equipos: **25** (5 más para marcar pecheras).
- Solo marcador: **10**. Compartir suma 2 y la hoja del teléfono.
- Con F2 quedaría en **12**.

## 1. Puntaje
1. Estado del sistema: 3, avisa guardando y armando; el cartel queda flotando.
2. Mundo real: 3, habla de pecheras y cancha; algunos textos confunden.
3. Control: 3, confirma descartes y deja corregir; no se pueden reenviar los equipos.
4. Consistencia: 2, botones que aparecen, se esconden o se parecen.
5. Prevención: 2, el botón principal da error y otro borra goles.
6. Reconocer: 3, casi todo a la vista; "Mezclar" no.
7. Eficiencia: 2, equipos en 3 toques; goles cargados dos veces.
8. Minimalismo: 2, un partido jugado sigue mostrando "faltan 2".
9. Recuperación: 3, errores claros; sin reintento en la imagen.
10. Ayuda: 3, guías cortas en el lugar.

**Total: 26/40 (aceptable).**

## 2. Veredicto
Se nota hecho para este producto: pecheras, cancha dibujada, Figura, imagen para el grupo.
Lo mejor: armar equipos y pasarlos por WhatsApp en 3 toques.
Lo peor: cargar goleadores es doble trabajo, y sin sesión no hay cómo ver el resultado.

## 3. Lo que funciona
- "Cargar resultado" es lo primero que se ve y es obvio (`cargar-resultado`).
- Con el marcador solo ya se guarda; goles y Figura son opcionales.
- Cruzar dos jugadores tocándolos, y avisar quién se bajó mientras editabas (`cambio-la-lista`).

## 4. Hallazgos

| ID | P | H | Dónde | Qué pasa y a quién le duele | Arreglo | Comando |
|---|---|---|---|---|---|---|
| F1 | P1 | 3 | MD `MatchdayView.tsx:460,644-655`; `MatchdayDock.tsx:53-55`; sin foto | Sin sesión, partido jugado: "Este partido ya se jugó" y ningún botón. El que llega por WhatsApp no puede ver cómo salió | "Entrá para ver cómo salió" | onboard |
| F2 | P1 | 7 | `...\src\modules\rival\post-match.ts:141-149`; MD `PostMatchParts.tsx:236` | El gol se carga en el marcador y otra vez en el jugador | El + del jugador sube el marcador si hace falta | distill |
| F3 | P1 | 3 | MD `MatchdayView.tsx:188,426-427`; `en-juego` | A la hora del partido desaparece "Armar equipos" sin explicación; la base también lo rechaza (migr. 133). Duele al que arma al borde de la cancha | Permitirlo hasta cargar el resultado. Cambia una regla escrita (`rival.md:107`) y pide migración | shape |
| F4 | P2 | 5 | MD `PostMatchEditor.tsx:116-121,264-281` | Sin equipos, el botón verde "Guardar resultado" tira error | Sin pecheras marcadas, que guarde el marcador; un solo botón | distill |
| F5 | P2 | 5 | MD `PostMatchEditor.tsx:144,273-282` | Sin equipos previos, "Guardar solo el marcador" descarta sin aviso goles y pecheras ya cargados | Si hay goles, no ofrecerlo | harden |
| F6 | P2 | 6 | MD `PostMatchParts.tsx:236-242` | Si abre goleadores antes del marcador: "0 de 0 cargados" y todos los + apagados | Sale con F2; si no, "Primero poné el marcador" | clarify |
| F7 | P2 | 7 | MD `PostMatchEditor.tsx:209-245` | La Figura, un toque, queda al fondo, después de todos los goles | Fila propia arriba de goleadores | layout |
| F8 | P2 | 2 | MD `MatchdayResult.tsx:46-50`; `resultado-guardado` | "Goles Nico 2 · Fede 1, Mati 1": no se sabe quién es de qué equipo | Goleadores debajo de cada número | layout |
| F9 | P2 | 8 | MD `MatchdayView.tsx:557-582`; `resultado-guardado__entera` | Partido jugado con "faltan 2", medidor, "Libre" y "Jugás sin pechera" | "Jugaron 8", sin medidor ni libres, "Jugaste" | distill |
| F10 | P2 | 6 | MD `TeamsEditor.tsx:254-271`; RV:1014; `equipos-desparejos` | "Mezclar de nuevo" y "Pecheras" quedan bajo el pliegue | Subirlos arriba de "Guardar" | layout |
| F11 | P2 | 4 | MD `TeamsEditor.tsx:261,269,413` | "Volver a equilibrar", "Mezclar de nuevo" y "Pecheras" no se distinguen | Sacar "Volver a equilibrar"; "Cambiar pecheras" | distill |
| F12 | P2 | 4 | MD `TeamsEditor.tsx:406-417`; `dos-arqueros-juntos` | Al cruzar a mano desaparece La cancha/Lista; en Lista quedás atrapado | Dejar el selector siempre | harden |
| F13 | P2 | 3 | MD `MatchdayView.tsx:434-458`; `MatchdaySections.tsx:183-190` | Cerrada la hoja, para reenviar equipos hay que abrir y guardar de nuevo. El botón sigue diciendo "Armar equipos" | "Pasar equipos" y "Cambiar equipos" | shape |
| F14 | P2 | 8 | MD `MatchdaySections.tsx:183-200`; `descartar-cambios` | "Armar equipos" es gris; lo que más llama es "Cancelar partido", rojo y a todo el ancho | Armar como principal; cancelar como link al final | layout |
| F15 | P2 | 2 | MD `MatchdaySheets.tsx:216`; `armar-equipos` | La vista previa muestra `*Sin pechera:*` con asteriscos; parece roto | Mostrar negritas en la vista previa | polish |
| F16 | P2 | 8 | RV:563-566; `post-partido-con-equipos` | Sin barra de abajo, "Listo…" flota en el medio de la cancha y tapa nombres | Pegarlo abajo cuando no hay dock | polish |
| F17 | P2 | 8 | `...\src\modules\rival\matchday-pitch.ts:158-159`; `con-equipos` | La ficha de la fila de abajo pisa "Vos" | Separar filas o achicar el bloque | layout |
| F18 | P2 | 1 | RV:1378-1394; `compartir-resultado` | La vista previa mide 220×256 en vez de 9:16 y recorta la imagen | `object-fit: contain` | adapt |
| F19 | P3 | 8 | MD `MatchdaySections.tsx:126`; `resultado-guardado` | Cartel ámbar "ya se jugó" sobre el resultado; no hay nada pendiente | Sacarlo si hay resultado | quieter |
| F20 | P3 | 9 | MD `ResultShareSheet.tsx:34,72-76` | Si la imagen falla no hay reintento (el hook ya trae `retry`) | "Probar de nuevo" | harden |
| F21 | P3 | 9 | MD `PostMatchEditor.tsx:129-131` | Si cambió la lista, se cierra y se pierde todo lo cargado | Conservar lo cargado | harden |
| F22 | P3 | 3 | RV:1055-1064; `mezclar-de-nuevo` | "Cancelar" y el título se van con el scroll | Cabezal fijo | layout |
| F23 | P3 | 2 | MD `TeamPitch.tsx:132`; `en-juego` | "Familiar d..." no dice nada | "de Lucho" o nada | clarify |
| F24 | P3 | 6 | MD `PostMatchParts.tsx:101-127` | En "¿Jugaron así?" los equipos se distinguen solo por el color del arito | Nombre arriba de cada columna | clarify |
| F25 | P3 | 4 | MD `PostMatchEditor.tsx:155` | Tocás "Cargar resultado" y se abre "Post-partido" (es el término del glosario) | Titular "Resultado" | clarify |
| F26 | P3 | 2 | MD `TeamsEditor.tsx:340` | "Ahora tocá a quién lo cambiás por Tincho" cuesta leerlo | "Ahora tocá con quién cambiás a Tincho" | clarify |

## 5. Personas
- **Casey (organizador, una mano).** Antes: 3 toques, perfecto. A las 21:02 ya no está el botón (F3). Para remezclar tiene que scrollear (F10). Después: 8 toques de marcador, abre goleadores y vuelve a tocar 8 (F2). Sin equipos, el verde le da error (F4).
- **Jordan (primera vez).** Abre goleadores antes del marcador y todo está apagado (F6). Duda entre "Volver a equilibrar" y "Mezclar" (F11).
- **Jugador desde WhatsApp.** Sin sesión, callejón sin salida (F1). Con sesión ve el 3 a 2 enseguida, pero no de qué equipo es cada goleador (F8).

## 6. Lo que no pude comprobar
- **No hay foto del editor de resultado:** las `post-partido-*` muestran la pantalla ya guardada o cerrada. Lo juzgué por código y CSS.
- La imagen 9:16 no se ve (la story usa un PNG de 1 px). F18 sale de la geometría.
- El botón "atrás" de Android dentro de los editores: no vi entrada de historial, así que podría salir y perder lo cargado.
- Compartir en un iPhone real o dentro de Instagram, legibilidad al sol y cuánto scroll pide el editor.
- El control automático rechazó unos `cat`/`grep` precedidos de `cd` (regla sobre `./secrets/**`, ruta que no podía resolver). Leí esos archivos de código con Read y ruta absoluta.
