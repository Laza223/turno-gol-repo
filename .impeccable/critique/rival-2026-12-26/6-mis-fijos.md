Base: ``. `R/` = `src/app/(player)/rival/`, `M/` = `src/modules/rival/`, `MIG/` = `src/shared/db/migrations/`.

## 1. Puntaje: 22/40 (Aceptable)
1. Estado del sistema: 2, no dice cuándo se juega la próxima ni confirma al salir (F3, F8).
2. Lenguaje real: 2, "Fijo", "vincular" y "Racha" (F5, F7, F11).
3. Control y libertad: 2, admin sin vuelta atrás y "Volver" que no vuelve (F2, F12).
4. Consistencia: 2, "Salir" confirma y "Sacar" no; botón que no existe (F2, F6).
5. Prevención de errores: 1, F1, F2, F4.
6. Reconocer sin recordar: 2, F3, F10.
7. Eficiencia: 3, con un solo Fijo abre directo y "Armar" ya trae el grupo.
8. Minimalismo: 3, limpio; textos largos en las hojas.
9. Recuperación de errores: 3, errores claros y cerca de la acción.
10. Ayuda: 2, una ayuda miente y la racha no se explica (F1, F5).

## 2. Veredicto
Se nota hecho para el picado: tabla, figura, pechera, turno del complejo.
Lo mejor es la tabla: se lee de un vistazo y "Vos" se encuentra solo.
Lo peor: al sacar a alguien, la pantalla dice lo contrario de lo que pasa.

## 3. Lo que funciona
- Tabla con puesto y puntos grandes, fila propia marcada y regla de puntos a la vista.
- "Salir del grupo" explica consecuencias, dice quién queda de admin y deja "Volver" abajo, cerca del pulgar.
- En Mis Fijos, "Vas el martes 22" y "Falta armar el jueves 17" se entienden solos.

## 4. Hallazgos

| ID | P | H | Dónde | Qué pasa y a quién le duele | Arreglo | Comando |
|---|---|---|---|---|---|---|
| F1 | P0 | 5, 10 | `R/fijos/[id]/FijoSheets.tsx:261-264`; `MIG/148_rival_lista.sql:213-280`; FijoView/plantel | Dice "Si ya está anotado en una, sigue anotado". Es falso: la base lo baja de las fechas sin jugar, con sus invitados sin reclamar (salvo los de la lista), sube el banco y sale el mail. `R/reglas/RivalRules.tsx:55` dice lo correcto. El admin decide con información invertida. No bloquea, pero el daño no se deshace solo. | "Sale también de las fechas que no se jugaron, con los invitados que sumó. Si era titular, sube el primero del banco." | clarify |
| F2 | P1 | 5, 3 | `FijoSheets.tsx:243-259`; `M/fijo.service.ts:211-220` | "Sacar del grupo" y "Hacer admin" se ejecutan con un toque. No existe "Quitar admin", y el nuevo admin puede sacarte. Un dedazo no se arregla. | Segundo paso como el de Salir. Sumar "Quitar admin" (la base ya lo admite, `MIG/136:502`). | harden |
| F3 | P1 | 1, 6 | `R/fijos/[id]/FijoView.tsx:97-98,161-171`; `R/equipos/page.tsx:45`; tabla | El grupo muestra "Martes 21:00", no la próxima fecha ni si ya dije "Voy". La lista sí lo dice, pero con un solo Fijo se saltea. | Bajo el título: "Martes 22 · Te falta el «Voy»" (`fijoStatusLine`; la página ya trae `listFijos`). | layout |
| F4 | P1 | 5, 9 | `FijoView.tsx:108-121`; `M/fijo-display.ts:81-100`; historial | El aviso de turno sin vincular solo aparece con la tabla en cero. Después, esa fecha dice "Falta el resultado / Cargar": la cargan, no suma, y a los 7 días se vence sin aviso en esta pantalla. | Mostrar el aviso siempre que haya pendiente. En Historial: "No suma todavía: falta encontrar el turno". | harden |
| F5 | P2 | 2, 10 | `R/fijos/[id]/FijoSections.tsx:54,78-93`; `MIG/136:321`; tabla | "Racha" con llama 3 se lee como tres ganados seguidos. Son tres fechas seguidas jugadas, y nada lo dice. | Columna "Seguidas" y en la nota: "Seguidas: fechas al hilo que jugaste". | clarify |
| F6 | P2 | 4 | `R/equipos/FijoListView.tsx:44,71`; `R/armar/ArmarSections.tsx:105-115`; dos-grupos | Manda a elegir «Un Fijo». El botón se llama "Fijo nuevo" y Armar abre en "Suelto". | Decir «Fijo nuevo» y abrir Armar con eso elegido. | clarify |
| F7 | P2 | 2, 6 | `FijoListView.tsx:39-46`; sin-fijos | A quien no puede armar no le explica qué es un Fijo ni le da botón: callejón sin salida. | "Un Fijo es el grupo que juega todas las semanas y tiene su tabla. Entrás cuando tocás «Voy» en un partido de ellos." Más botón "Ver partidos". | onboard |
| F8 | P2 | 1 | `R/fijo-actions.ts:146-147`; `R/equipos/page.tsx:43-45` | Al salir no confirma nada. Según el caso caés en la tabla de tu otro Fijo (parece que no saliste) o en Mi Club, incluso en fundar club. | Ir a Mis Fijos con "Saliste de Los del martes". | harden |
| F9 | P2 | 2, 5 | `FijoSheets.tsx:121-162`; ajustes-cambiar-dia-y-hora | "¿Cuándo juegan ahora?" no aclara que no mueve el turno en el complejo. Pueden creer que quedó cambiado. | "Esto no cambia el turno en el complejo: avisales aparte." | clarify |
| F10 | P2 | 6 | `FijoSections.tsx:189-191` | "Pasale el link de la próxima fecha", sin botón para pasarlo. | "Pasar el link" en Plantel; sin fecha, "Armá la próxima y pasá el link". | layout |
| F11 | P2 | 2 | `FijoView.tsx:109-118`; `fijo-display.ts:65-72`; tabla-en-cero | "Suma las fechas con turno en TurnoGol…" no tiene sujeto y "vinculá el turno" es jerga. El botón urgente es gris y compite con el verde. | "La tabla suma los partidos con turno en el complejo." Botón: "Buscar nuestro turno". | clarify |
| F12 | P2 | 3 | `R/fijos/[id]/page.tsx:54-60` | Con un solo Fijo y sin acceso a Mi Club, la flecha va a `/rival` (tablón, otro estilo), aunque vengas del partido. | Volver a la pantalla anterior, con ese destino de respaldo. | harden |
| F13 | P3 | 5 | `FijoSheets.tsx:54-57,93-115,155`; ajustes | "Guardar" (solo el nombre) queda debajo de "Salir" y apagado parece activo. Si escribís el nombre y después guardás día y hora, el nombre se pierde. | "Guardar" pegado al campo y visible solo si cambió. | polish |
| F14 | P3 | 2, 8 | `FijoSections.tsx:113-138`; `fijo-display.ts:100`; historial | Blanco y celeste (sin y con pechera) no tienen leyenda; tocar el marcador o la flecha no abre; "Cargado por el equipo" no aporta. | Leyenda, fila entera tocable y sacar esa frase. | polish |
| F15 | P3 | 8 | `R/safety/PersonSheets.tsx:207-217` | En la app real el menú muestra "Denunciar" y "Bloquear" antes de "Sacar". Las fotos no lo muestran; quien quiere sacar puede tocar "Bloquear". | Primero las opciones del grupo, con separador. | layout |

## 5. Personas
- **Jordan (primera vez):** llega al grupo y ve la tabla. Se traba en la llama de "Racha" (entiende ganados). Busca cuándo se juega y solo encuentra "Martes 21:00" y "Armar próximo partido": no sabe si ya está armado o si le toca a él.
- **Casey (administra, una mano):** "Armar próximo partido" le queda perfecto en el pulgar. Para sacar a uno: Plantel, "···", "Sacar del grupo", y ya está, sin pregunta. Leyó que seguía anotado para el martes y no es cierto.
- **El que viene de WhatsApp:** toca el nombre del grupo desde el partido y mira la tabla. La flecha puede mandarlo al tablón en vez de volver a su partido. Si además sale del grupo, sigue anotado y la hoja no le da un "Me bajo".

## 6. Lo que no pude comprobar
- Sin foto: estado "Ver el próximo partido", Fijo sin nombre propio, "Ver más", errores, plantel sin ser admin y menú con Denunciar/Bloquear.
- En un celular real: si el teclado tapa "Guardar", el selector de hora de iPhone y cuántas filas se ven con la barra de abajo más el botón fijo (estimo unos 150 px ocupados).
- Uso real, contraste medido y quién está hoy habilitado en producción. F1 sale de leer el SQL, no lo ejecuté.
