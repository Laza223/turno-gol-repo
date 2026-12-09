# Tarjetas y listas del panel

Estado: **decidida y llevada al código (2026-12-05)**. El dueño aprobó el resultado sobre las fotos de Storybook (la app no arrancaba en la copia de trabajo).

Quinta pieza del refinamiento del panel, después del [rediseño de botones](2026-12-02-rediseno-botones.md), el [molde de modales](2026-12-04-molde-modales.md), los [avisos](2026-12-04-avisos.md) y los [formularios](2026-12-04-formularios.md). Siguen encabezados, estados de carga y vacíos, y movimiento.

## Método (el mismo de las piezas anteriores)

1. Crítica con dos revisores separados (diseño y detector) e inventario de cada tarjeta y lista, con fotos de cómo están hoy a 390 px. Hecho.
2. Tres variantes con fotos lado a lado en el celular y en la compu, vista por vista, más los casos borde a 360 px. Hecho.
3. Elección del dueño vista por vista. Hecho; abajo.
4. Recién con todo anotado acá, el código, zona por zona, con fotos de cada zona en la app corriendo.

## Alcance

- Las tarjetas y listas de Hoy, la Agenda (la lista al lado de la Grilla), Caja › Cuentas, Turnos fijos, Jugadores (Personas y la ficha), Canchas y Ajustes (portada, Equipo, Bajar tus datos, Invitar).
- **Personas entra** (Lazar, 2026-12-05), aunque en botones había quedado "como hoy". Sigue sin tabla de contactos.
- Fuera: las celdas de la grilla de turnos (`BookingGrid`), Caja › Productos (quedó "como hoy"), el portal de vidrio, el super admin y Torneos. Lo que herede de las piezas comunes se avisa.
- No cambian los botones, los modales, los avisos ni los formularios ya decididos. Tampoco la lógica: el cobro, los Server Actions y qué abre cada fila.
- Sin dependencias nuevas.

## Diagnóstico (2026-12-05)

- Crítica: 22 de 32 (dos heurísticas no aplican a listas). Lo más bajo, la consistencia y el minimalismo (2 de 4).
- La misma fila (nombre, dato, estado) se armaba de seis maneras. El renglón aprobado (`ListRow`) lo usaban solo la Agenda en el teléfono y el historial de la ficha.
- No se veía qué se toca: Hoy era un botón entero, "Necesita tu atención" solo su botón verde (más grande que la frase), las devoluciones un link aparte y dos botones, Canchas y Fijos solo por botón. Solo Ajustes tenía flecha.
- Tres criterios de contenedor: `.card-premium` (borde verde arriba, sombra grande) en listas planas, la tarjeta de trabajo en otras y Personas sin borde; esquinas de 8, 12 y 16 px en tarjetas hermanas.
- Cajas dentro de cajas: cada cancha de Hoy con borde dentro de la tarjeta, las dos cajas grises de permisos en Equipo, tres tarjetas sueltas antes de los movimientos de Caja.
- El estado se marcaba de cinco maneras: pastilla con ícono, texto de color, pastilla sin ícono, franja con tinte y fondo de toda la tarjeta.
- Casos borde: "Cobrar $ 1.234.567" aplastaba el nombre a 360 px; un nombre y una cancha largos se cortaban y se perdía lo útil.

## Elección por vista

| Vista | Qué entra | Elegida |
|---|---|---|
| Hoy | Tablero de canchas, turnos no cobrados de días anteriores, "Necesita tu atención" | **C · Franja de color** |
| Agenda | La lista de turnos por día | **C · Franja de color** |
| Caja › Cuentas | Lo que falta cobrar, "Tenés que devolver", movimientos | **C · Franja de color** |
| Turnos fijos | La lista de fijos | **C · Franja de color** |
| Jugadores | La ficha (totales, historial, turnos fijos) y Personas | **C · Franja de color** |
| Canchas | La lista de canchas | **C · Franja de color** |
| Ajustes | La portada, Equipo, Bajar tus datos, Invitar | **C · Franja de color** |

Lazar (2026-12-05): eligió viendo, por cada vista, la foto de hoy y las tres variantes (A renglones en una tarjeta, B una tarjeta por elemento, C renglones con franja de color) en el celular y en la compu.

## El criterio (igual en todo el panel)

**La lista** es una tarjeta de trabajo: fondo `card`, borde fino, esquina de 12 px y sombra suave (`shadow-xs`). El título va adentro, arriba (Inter 600, 16 px), con el dato chico a la derecha en gris ("4 personas", "$ 8.000 · 2 señas") y una línea fina debajo. Las filas se separan con una línea fina. `.card-premium` (el borde verde de arriba) queda para lo destacado, como el resumen de Caja; una lista no lo lleva.

**El renglón**

- 16 px a los costados (20 desde la compu), 12 arriba y abajo, 56 px de alto mínimo.
- **La franja**: 3 px a la izquierda, del color del estado. Es el mismo idioma que el borde de los turnos en la grilla y que la franja de los avisos. Rojo: falta cobrar, falta devolver, no cobrado, ausente (en la ficha; en Hoy, la Grilla y la Agenda manda la plata, y un ausente sin cargo va sin franja, como hasta ahora). Verde: pagado, cobrado, activo. Ámbar: esperando seña, pausado, ausencias, algo que conviene mirar. Gris: pausada, sin acceso, bloqueada. Lo que no tiene estado no lleva franja (queda el lugar, para que todo arranque a la misma altura). El color sale de la misma tabla que las pastillas de cada dominio.
- **Izquierda**: quién o qué en Inter 600, 14 px, hasta dos renglones y después "…"; debajo, una línea gris de 12 px con el cuándo, el dónde y el detalle; si no entra, baja a un segundo renglón antes de cortarse con "…" (un nombre de cancha o un email largos ya no pierden lo útil).
- **Derecha**: el monto (14 px, cifras parejas; en rojo y en negrita si falta cobrar o devolver) y debajo **una palabra** de estado en su color. Sin pastilla: la franja y la palabra dicen el estado sin depender solo del color.
- Lo que no es un estado sigue como está: "Sin cuenta", las etiquetas de una persona y la marca Plus.
- El monto nunca se parte. Si no entra al lado del nombre, el botón baja de renglón ("Cobrar $ 1.234.567" en Hoy, a 360 px).

**Qué se toca**

- Si la fila lleva a otra pantalla o abre una lista o un detalle, **se toca entera** y lleva la flecha › a la derecha. Así pasan "Necesita tu atención" (ya no hay botón verde adentro), los turnos no cobrados de días anteriores, los fiados, el historial, Personas y la portada de Ajustes.
- Si tiene **acciones propias**, la fila no se toca y los botones (los ya decididos) van abajo, en su renglón; en la compu, en fila a la derecha. Así pasan los fijos, las canchas, las devoluciones, Bajar tus datos y el contacto sin cuenta ("Vincular").
- Un menú ⋯ (Equipo) va a la derecha del renglón.
- La fila de Hoy es la excepción que ya existía: toda la fila abre el cobro y "Cobrar $ X" es su rótulo; no lleva flecha.

**En la compu**: la misma fila, con los botones en fila a la derecha. Donde hoy hay columnas que ayudan a leer (la hora en la Agenda, los movimientos de Caja) siguen las columnas, con la franja y la palabra de estado.

## Por vista

- **Hoy**: el tablero es una tarjeta de trabajo con una fila por cancha separada por una línea; se va la caja de cada cancha. La fila que hay que cobrar lleva franja roja y la pagada franja verde, sobre blanco: **deja el fondo de color** que se había pedido el 2026-09-25. "Terminó hace 5 min" sigue en rojo, "Pagado" en verde, y el reloj del turno sigue abajo. En la compu, de a dos columnas como hoy.
- **Turnos no cobrados de días anteriores**: un renglón en su tarjeta, con franja roja, el total en rojo, "Ver y cobrar" y la flecha.
- **Necesita tu atención**: renglones con el ícono en su círculo, la frase y la flecha; la franja del tono reemplaza al fondo de color.
- **Agenda**: una tarjeta por día con el día como título. Franja y palabra del color de la plata (Pagado, No cobrado, Se juega, Esperando seña); lo que todavía no se jugó va sin franja y el monto en gris, como hasta ahora.
- **Caja › Cuentas**: los turnos no cobrados y los fiados quedan juntos en una tarjeta, cada uno un renglón que se toca (franja roja y ámbar). "Tenés que devolver" es una tarjeta con su título y el total; cada devolución lleva franja roja, el medio de pago en la línea gris, "Ver el turno" y los dos botones abajo. Los movimientos no cambian de forma (no tienen estado): el renglón común, agrupados por hora.
- **Turnos fijos**: los fijos en una sola tarjeta, con franja verde (activo) o ámbar (pausado) y la palabra. Los botones, uno por renglón como se decidió.
- **Jugadores, ficha**: los cuatro totales van en una sola tarjeta (dejan de ser cuatro tarjetas sueltas). El historial lleva franja según cómo terminó el turno; los turnos fijos de la persona, franja y palabra.
- **Jugadores, Personas**: la persona con cuenta se toca entera y lleva flecha; las ausencias van con franja ámbar y la palabra ("2 ausencias"). Al contacto sin cuenta, "Vincular" le baja a su propio renglón.
- **Canchas**: una sola tarjeta; franja verde con "Activa", gris con "Pausada"; "Sin precio" en ámbar. "Pausar" y "Editar" abajo, mitad y mitad.
- **Ajustes, portada**: renglones sin el cuadradito del ícono, con el valor en gris debajo y la flecha; la franja ámbar solo donde hay un problema (Mercado Pago desconectado).
- **Ajustes, Equipo**: "Qué ve cada persona" es una tarjeta con las dos partes separadas por una línea, sin cajas grises. Cada persona, un renglón con el rol en la línea gris; franja gris y "Sin acceso" o ámbar e "Invitación pendiente" cuando corresponde; el ⋯ a la derecha.
- **Ajustes, Bajar tus datos e Invitar**: el mismo renglón; los invitados con franja y palabra en lugar de la pastilla de cinco colores.

## Al implementar

Lo que el código hace distinto de la foto de la variante, y por qué:

- **Personas** no lleva título adentro de la tarjeta: la página ya dice "Personas" arriba y repetirlo era ruido.
- **Caja › Cuentas**: los turnos no cobrados y los fiados quedan en el orden que ya tenían. En la ventana de cada uno, cada fila lleva la misma franja.
- **Devoluciones**: en el teléfono los dos botones van uno arriba del otro ("Avisarle por WhatsApp" a media fila se partía en tres renglones); mitad y mitad desde 640 px y en fila a la derecha en la compu.
- **Canchas**: lo que ve el jugador ("Los jugadores la ven y la reservan") baja a la línea de abajo, junto al precio, para que la palabra de estado entre al lado del nombre. A 360 px, si la cancha cobra distinto según el día, el día va arriba de su precio; ningún precio se parte.
- **Ajustes, portada**: el renglón con un problema muestra qué hace esa opción en la línea gris y el problema a la derecha, en su color ("Le faltan 2 cosas" en ámbar, "Te diste de baja" en rojo). La franja reemplaza al punto de aviso que tenía antes.
- **Ajustes › Facturación**: el historial de pagos pasó al mismo renglón (fecha, monto y la palabra del estado del cobro con su franja) en lugar de la pastilla.
- **Agenda**: el ausente sin cargo queda en gris y sin franja, como antes (en la Agenda manda la plata). Si un turno se está jugando y la palabra de la derecha es de la plata ("Pagado", "Esperando seña"), "Se juega" va en verde en la línea gris (en la compu, debajo de la hora), para no perderlo.
- **Caja › Cuentas**: los dos renglones de lo sin cobrar dicen en la línea gris cuánto hace que espera el más viejo.
- **Turnos fijos**: el teléfono de cada fijo es el mismo link a WhatsApp que el resto del panel (`PhoneLink`), en la línea de abajo.
- **Ajustes › Equipo**: "Sin acceso" e "Invitación pendiente" van en un tercer renglón debajo del rol y el email, no a la derecha: a la derecha está el ⋯ y, a 360 px, la palabra le comía el lugar al email. La franja gris o ámbar sí va.
- **Hoy**: el nombre de quien juega también baja a dos renglones antes de cortarse, como en el resto de las listas.

## Maqueta

Las fotos se armaron con una maqueta temporal en Storybook (`Mocks/Tarjetas`), con las piezas reales del panel. No va al PR.
