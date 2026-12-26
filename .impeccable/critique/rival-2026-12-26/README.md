# RIVAL juzgado con Impeccable (2026-12-26)

Nueve críticas de `/impeccable critique` (la parte de diseño), una por flujo, hechas por agentes Sonnet separados sobre fotos de Storybook a 390×664 y el código. Son 175 hallazgos: 2 P0, 39 P1 y el resto P2 o P3. Los 41 graves (P0 y P1) se revisaron después contra el código y se sostienen; el de la hoja "¿Ya estás en la lista?" (2-F3) sale de calcular el alto, sin foto. Los P2 y P3 no se revisaron uno por uno.

El detector automático marcó 138 avisos menores, todos de tamaños de letra, radios, colores o curvas que no están en `DESIGN.md`. Ninguno es un error.

No se juzgaron las pantallas de v1 (`/rival/nuevo`, la vista vieja del partido, Mis partidos). No se probó en un celular real.

| Flujo | Puntaje (de 40) | P0 | P1 | Total |
|---|---|---|---|---|
| [1. Recorrido general](1-recorrido-general.md) | 25 | 0 | 2 | 13 |
| [2. Me pasaron el link](2-me-pasaron-el-link.md) | 26 | 0 | 4 | 23 |
| [3. Armar partido](3-armar-partido.md) | 25 | 0 | 4 | 20 |
| [4. Hoy](4-hoy.md) | 25 | 0 | 6 | 15 |
| [5. El partido y después](5-el-partido-y-despues.md) | 26 | 0 | 3 | 26 |
| [6. Mis Fijos](6-mis-fijos.md) | 22 | 1 | 3 | 15 |
| [7. Mi Club](7-mi-club.md) | 23 | 1 | 6 | 22 |
| [8. Se busca](8-se-busca.md) | 22 | 0 | 7 | 22 |
| [9. Perfil y seguridad](9-perfil-y-seguridad.md) | 27 | 0 | 4 | 19 |

Entre paréntesis, flujo y hallazgo: `7-F1` es el F1 de Mi Club.

## Tanda 1: lo que está mal

1. El link para fichar en un club no deja crear la cuenta con el mail: dice que se envió y no llega nada (7-F1). La misma puerta usa "Entrá para activar el aviso" en partidos abiertos (8-F21).
2. Al sacar a alguien de un Fijo, la pantalla dice que sigue anotado y la base lo baja (6-F1).
3. Armar sin reserva crea el partido con una hora y un complejo que nadie eligió, y busca el turno en ese complejo (3-F1, 3-F2, 3-F3).
4. Quien se sumó por el link y no está en la lista de RIVAL ve "Todavía no tenés partidos" (1-F1).
5. Hoy esconde cosas propias: un turno reservado si hay otro partido, los partidos de club, el partido cancelado y el que se está jugando (4-F4, 4-F5, 4-F6, 4-F7, 1-F3).
6. En partidos abiertos, "Quiero sumarme" tapa qué falta (8-F1).
7. En el club, "Sí, confirmar" no confirma: hay que tocarlo otra vez en una hoja que dice "si querés" (7-F3).
8. "Subir una foto" lleva a una pantalla sin la foto (9-F3).

## Tanda 2: la pantalla no contesta

- No confirma lo que hiciste: anotarse (2-F1, 4-F1), bajarse (2-F14), bloquear (9-F1), salir de un Fijo (6-F8).
- Un toque sin vuelta atrás: "Me bajo" (2-F4), "Sacar del grupo" y "Hacer admin" (6-F2), "Dejar de buscar" (8-F2), "Descartar" (8-F8).
- El aviso importante no se ve: sin turno o turno cancelado en Hoy (4-F2, 4-F3), plazo de 14 días del club (7-F5), mínimo de jugadores para que cuente (7-F2), turno sin vincular en un Fijo (6-F4).
- El botón queda abajo, fuera de la vista: sumar la lista (3-F4) y "No estoy en la lista, voy" (2-F3).

## Tanda 3: callejones y vueltas

- La flecha va siempre al mismo lugar y no a donde estabas (1-F2, 3-F19, 6-F12). La cancha, el aviso y fichar no tienen vuelta (1-F6).
- Sin salida: ver el resultado sin cuenta (5-F1), ya te postulaste (8-F3), no sos capitán (8-F7), buscar gente sin turno (8-F6).
- No se encuentra: tus postulaciones (8-F4), pedir aviso por mail (8-F5), el próximo partido del Fijo (6-F3) y del club (7-F7), el link para fichar (7-F6), bloquear a alguien (9-F4).
- La barra de abajo compite con "Voy" para quien no está en la lista (1-F11, 2-F5).

## Tanda 4: menos toques y palabras

- Cargar un 5 a 3 con goleadores son 20 toques porque cada gol se carga dos veces (5-F2).
- Con la cancha llena por la lista pegada, quien está en ella lee "Voy al banco" (2-F2).
- No se entiende para qué es un club ni en qué cambia contra un Fijo (7-F4), y los partidos del Perfil no cierran con los que faltan para el marco (9-F2).
- El resto de los P2 y P3 está en cada informe.

## Necesita decisión del dueño

- Armar equipos después de la hora del partido (5-F3). Hoy se corta a la hora en punto por una regla escrita.
- Una sola lista de partidos abiertos en vez de dos para quien está en la lista de RIVAL (8-F13).
- Cuándo se abre el cuestionario después del primer "Voy" (2-F1). Cambiarle el título no necesita decisión.

## Qué se hizo con esto (2026-12-26)

Las cuatro tandas están aplicadas en la rama. Lo que quedó afuera, y por qué:

| Hallazgo | Por qué no |
|---|---|
| 5-F3, 8-F13, 2-F1 (cuándo se abre el cuestionario) | Los decide el dueño |
| 4-F8, 4-F9 | El orden de Hoy es una decisión escrita |
| 2-F17, 2-F18 | Ese ingreso es el mismo de la reserva: cambiarlo toca a quien reserva |
| 5-F21 | Guardar lo cargado si cambió la lista pide un arreglo aparte |
| 8-F17 | La localidad en la tarjeta necesita un dato que hoy no llega |
| 2-F15 | "¡Listo!" sigue pidiendo un toque para cerrarse: si se cierra sola, no se llega a leer |
| 3-F20 | Las fichas se pisarían entre ellas |
| 9-F19 | La pantalla de error se comparte con las que van en claro |
| 1-F10 | "Hoy" encendido en las pantallas viejas es a propósito, con prueba propia |
| 4-F6, segunda parte | Una prueba lo impide a propósito |
| 2-F8, en parte | Elegir el nombre y confirmar siguen en dos pasos: quedarse con el lugar de otro no se deshace solo |
| De la revisión del cambio | Con la cancha llena y sin cuenta, el botón principal es "Ya estoy en la lista" aunque no haya lista: sin cuenta no se sabe |
