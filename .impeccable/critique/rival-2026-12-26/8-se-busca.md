## 1. Puntaje (Se busca)

1. Estado visible: 2. No se marca a qué ya te postulaste (F4, F20 -> 3).
2. Mundo real: 3. Voseo claro; "De jugador" y "Jugarles" quedan cojos (F12 -> 4).
3. Control y libertad: 2. Sin volver ni deshacer (F2, F3, F8 -> 3).
4. Consistencia: 2. Dos listas que dicen cosas distintas (F13, F14 -> 3).
5. Prevención de errores: 2. Toques irreversibles y un botón que siempre falla (F2, F9, F10 -> 3).
6. Reconocer antes que recordar: 2. Hay que acordarse de dónde te postulaste (F4, F6 -> 3).
7. Flexibilidad: 2. Una lista filtra por complejo y otra por puesto; ninguna por las dos (F13 -> 3).
8. Estética y minimalismo: 2. El Marino está limpio; el vidrio tiene piezas encimadas (F1, F11 -> 3).
9. Recuperación de errores: 2. Mensajes claros pero sin salida (F4, F7 -> 3).
10. Ayuda: 3. Notas en el momento justo (F6 -> 4).

**Total: 22/40, aceptable.**

## 2. Veredicto

Se nota hecho para esto: cupos, arquero, turno reservado, WhatsApp recién al aceptar.
Lo mejor: el aviso y "Estás adentro". Lo peor: el recorrido no cierra (te postulás y no hay a dónde ir; el organizador puede perder postulados sin enterarse).
El salto de vidrio a Marino confunde porque pasa dentro de una misma lista, con filas idénticas.

## 3. Lo que funciona

- El aviso abierto: titular que dice exactamente qué falta, qué datos se comparten antes de postularte y botón al pulgar (`SearchView/faltan-jugadores-y-arquero.png`).
- Aceptado: "Estás adentro" y WhatsApp con el mensaje ya escrito (`te-aceptaron.png`).
- Lista "Se busca": filas que se leen de un vistazo, y "Pasar aviso" sale directo a WhatsApp.

## 4. Hallazgos

Código en `src/app/(player)/rival/`. Fotos en `fotos/`.

| ID | P | H | Dónde | Qué pasa y a quién le duele | Arreglo | Comando |
|---|---|---|---|---|---|---|
| F1 | P1 | 8 | `BoardView.tsx:105-129`, `rival.css:50-105`; `BoardView/default.png`, `con-avisos.png` | La píldora "Quiero sumarme" tapa "Reservada en TurnoGol" y "Faltan 2 jugadores y 1 arquero". No se lee qué falta. La etiqueta no puede partirse (`portal-app.css:79`). | Etiquetas a todo el ancho y botón abajo | layout |
| F2 | P1 | 5 | `search/MatchSearchPanel.tsx:202-214` (sin foto) | "Dejar de buscar", al lado de "Pasar aviso", cierra con un toque. Los postulados pendientes desaparecen y ven "Ese lugar ya no está". No hay vuelta. | Confirmar: "Hay 3 esperando. Si cerrás, quedan afuera" | harden |
| F3 | P1 | 3 | `aviso/[id]/SearchView.tsx:224-248`; `ya-te-postulaste.png` | Tras postularte, el único botón es "Retirar mi postulación". No hay barra ni volver; solo el logo. | "Ver otros partidos" como principal; retirar como link chico | onboard |
| F4 | P1 | 6 | `search/SearchRows.tsx`, `BoardView.tsx:141-179` | Lo ya postulado se ve igual que el resto y no figura en Hoy ni en Mis partidos. El error de tope dice "Retirá una" y no hay dónde encontrarlas. | Marca "Te postulaste" en la fila y bloque en Hoy | shape |
| F5 | P1 | 6 | `BoardView.tsx:227,310-316`; `avisos/SearchList.tsx:34-42` | "Avisame por mail" solo aparece si no hay ningún partido (o en un complejo filtrado vacío, y los chips solo listan complejos con publicaciones). Con un solo partido ajeno publicado, no podés pedir aviso del tuyo. El vacío de "Se busca" solo ofrece armar, inútil sin equipo. | Link fijo "Avisame cuando haya" al pie de ambas listas | onboard |
| F6 | P1 | 10 | `search/load-match-search.ts:23-27`; `MatchdaySections.tsx:129-134` | Sin turno vinculado, "Buscar gente" no existe y nada explica por qué. La nota habla solo de los "Voy". | "Para buscar gente, vinculá el turno" | clarify |
| F7 | P1 | 9 | `SearchView.tsx:284,316`; `buscan-rival-no-soy-capitan.png` | Sin club habilitado, lo único tocable es "Denunciar aviso". El texto "Lo acepta el capitán..." no se entiende. | "Para jugarles tenés que ser capitán de un club de 5 o más" y botón "Ver otros avisos" | harden |
| F8 | P2 | 3 | `MatchSearchPanel.tsx:452-460` (sin foto) | "Descartar" es definitivo, con un toque, pegado a "Aceptar". | Confirmar o "Deshacer" | harden |
| F9 | P2 | 5 | `MatchSearchPanel.tsx:173-184,443-451` | Cuando se completa y quedan pendientes, dice "Tu aviso ya no se ve" (suena a falla), pide descartarlos y "Aceptar" siempre da error. | "Listo, ya están todos". Sin "Aceptar" | clarify |
| F10 | P2 | 5 | `MatchSearchPanel.tsx:235` | Con 2 libres el contador arranca en 1: el apurado publica por uno solo. | Arrancar en los lugares libres | polish |
| F11 | P2 | 8 | `BoardView.tsx:273-298`; `default.png` | Lo primero que se ve es "Armar un partido". Quien busca jugar tiene píldoras blancas y la primera tarjeta arranca a mitad de pantalla. | Sacar la bajada y subir la lista; "Armar" más liviano | distill |
| F12 | P2 | 2 | `SearchView.tsx:256-267`; `faltan-jugadores-y-arquero.png` | "De jugador" / "De arquero" sin verbo: no se sabe si entrás o pedís. | "Pedir lugar de jugador" / "de arquero" | clarify |
| F13 | P2 | 4 | `page.tsx:50`, `avisos/page.tsx`, `SearchView.tsx` | `/rival` y `/rival/avisos` juntan lo mismo con otro nombre, look y filtros. En ambas, filas iguales abren una pantalla clara o una oscura. Quien está en la lista no tiene pestaña a `/rival`. | Una sola lista para la lista de RIVAL | shape |
| F14 | P2 | 4 | `search.service.ts:171-185` (en `src/modules/rival/`) | El mismo partido es "Se busca arquero, 7 de 10" en una y "Falta 1 arquero" en la otra, y el filtro "Jugador" lo esconde. | Mostrar lugares libres y arquero | harden |
| F15 | P2 | 6 | `MatchdayView.tsx:565-578`; `MatchdayView/anotado-organizador.png` | "Buscar gente" queda debajo de "Cancelar partido" y arriba de "faltan 2", como un botón gris más (la foto no lo trae). | Ponerlo junto a "faltan 2" | layout |
| F16 | P2 | 2 | `SearchView.tsx:108-109` | El aviso dice "Martes 15 dic", nunca "Hoy" (salvo en rival). | "Hoy 21:00" como en la lista | clarify |
| F17 | P2 | 6 | `BoardView.tsx:117,172`; `SearchView.tsx:109` | Ni localidad ni link al complejo: sin equipo no sabés si te queda cerca. | Sumar localidad | clarify |
| F18 | P2 | 8 | `SearchView.tsx:310-314` | "Denunciar aviso" en verde neón subrayado, a mitad de pantalla, compite con postularse. | Gris y al pie | quieter |
| F19 | P2 | 1 | `MatchSearchPanel.tsx:173-184` | Publicado, no dice cómo te enterás (el mail sale solo con el primer postulado). | "Te avisamos del primero; después mirá acá" | clarify |
| F20 | P3 | 1 | `SearchView.tsx:325-335` | Al postularte el botón se apaga sin decir "Enviando…". | Cambiar el rótulo | polish |
| F21 | P2 | 9 | `AlertOptIn.tsx:29` | Sin cuenta, "Entrá para activar el aviso" va a `/ingresar`, que por mail no crea cuentas (dentro de WhatsApp no hay Google), y vuelve sin el filtro. | Usar el ingreso de RIVAL y conservar `?complejo=` | harden |
| F22 | P3 | 4 | `BoardView.tsx`; `con-avisos__entera.png` | "Busca rival" junto a "Buscan rival"; los avisos nuevos no llevan "Reservada" aunque todos tienen turno. | Unificar | polish |

## 5. Personas

- **Casey (organizador, se bajaron dos):** abre el partido, ve "faltan 2"; la solución está arriba, escondida (F15), o no existe (F6). La hoja propone 1 (F10). Publica y no sabe cuándo volver (F19). Al completar lee "Tu aviso ya no se ve" (F9).
- **Jordan (sin equipo):** lo primero es "Armar" (F11). "Quiero sumarme" lo manda a claro u oscuro (F13). Duda con "De jugador" (F12). Queda en "Retirar" (F3) y al rato no encuentra su postulación (F4).
- **Llega por WhatsApp:** toca "Postularme", crea cuenta, vuelve, elige puesto y confirma apodo. No ve "Hoy" (F16) ni dónde queda (F17). Termina esperando un mail, sin camino a otro partido (F3).

## 6. Lo que no pude comprobar

- Publicar, postulados y `/rival/partido/[id]`: sin fotos, juzgados por código y SQL.
- Celular real: teclado sobre la hoja, áreas seguras, barra de abajo.
- Ingreso y magic link desde el navegador de WhatsApp, y cuánto tarda el mail.
- Cuántos complejos habrá en la fila de chips, y `/rival` en tema oscuro.
