# Molde de modales y hojas del panel

Estado: **todos los tipos decididos (2026-12-04). En el código.**

Segunda pieza del refinamiento del panel, después del [rediseño de botones](2026-12-02-rediseno-botones.md). Siguen avisos, formularios, tarjetas y listas, encabezados, estados de carga y vacíos, y movimiento.

## Método (el mismo de los botones)

1. Inventario y diagnóstico de cada modal y hoja, con fotos de cómo están hoy a 390 px. Hecho.
2. Tres variantes del molde por tipo, con fotos lado a lado en el celular y una en la compu. Hecho.
3. Elección del dueño tipo por tipo. Hecho; abajo.
4. Recién con todo anotado acá, el código, zona por zona, con fotos de cada zona.

## Alcance

- Todos los modales y hojas del panel del complejo: 25 modales propios, las confirmaciones (`ConfirmDialog`, 29 usos sin Torneos), el menú "Más" y Ayuda.
- Fuera: el portal de vidrio (`GlassConfirmSheet` y las hojas del jugador) y Torneos. El super admin y Torneos (detrás de su flag) usan `ConfirmDialog` y heredan el molde sin revisión aparte.
- Los botones no cambian: el molde usa los del rediseño tal como quedaron (deslizable, sí o no, "Volver" de contorno).
- No cambia la lógica del cobro: el bloqueo para no cerrar con un cobro viajando, el "Descartar" del cobro sin confirmar, la clave que evita cobrar dos veces y el foco al abrir y al cerrar.
- Sin dependencias nuevas.

## Diagnóstico (2026-12-04)

- En el celular todos salían pegados arriba: en los cortos quedaba media pantalla vacía y el botón lejos del pulgar; en los largos (cobro por equipo, cancelar una reserva) el botón quedaba debajo del scroll.
- La X medía 24 px y se pisaba con los títulos largos.
- Cada modal armaba su cabecera, su pie y su ancho: había ocho anchos distintos en la compu.
- Los avisos aparecían abajo, encima del botón que se acababa de usar.

## Elección por tipo

| Tipo                       | Ejemplos                                                     | Elegida                                          |
| -------------------------- | ------------------------------------------------------------ | ------------------------------------------------ |
| Confirmar algo             | Marcar ausente, cancelar, liberar, dar de baja               | **Combinada**: arriba como la B, abajo como la A |
| Cargar un dato             | Editar un fijo, reprogramar, invitar, anotar fiado           | **Combinada**                                    |
| Cobrar                     | Cobro de un turno, fiado, mes de un fijo, movimiento de caja | **Combinada**                                    |
| Ver una lista o un detalle | Turnos no cobrados, sumar cantina, historia                  | **C · Con ícono**                                |
| Hojas                      | Menú "Más", Ayuda                                            | **Desde abajo**, con el molde de las listas      |

Lazar (2026-12-04): "quiero un diseño que combine la parte de arriba de la B y la parte de abajo, la separación y el color de fondo, como la A". Vista en fotos y aprobada.

Personas (Vincular, Bloquear) y Caja › Productos (Producto nuevo, Reposición, Salida de stock), que en los botones quedaron como estaban: **llevan el molde y sus botones siguen como hoy** (Lazar, 2026-12-04).

## El molde

**Celular (hasta 767 px)**

- Sale desde abajo, como en una app: hoja con esquinas de 20 px arriba y una manija gris.
- Se cierra deslizándola hacia abajo desde la manija o el título, con la X o tocando afuera donde hoy se puede. Lo que hoy frena el cierre lo sigue frenando: un cobro viajando o una venta sin confirmar.
- Con el teclado abierto, la hoja sube con el teclado para que el campo y los botones queden a la vista.

**Compu (desde 768 px)**: centrado como hoy, con el fundido y el zoom de siempre.

**Cabecera combinada** (confirmar, cargar y cobrar):

- Título centrado (Inter 600, 18 px) con el texto corto debajo, también centrado.
- Línea fina abajo.
- La X va en un círculo gris de 48 px (40 en la compu) a la derecha. Si hay un menú ⋯, va a la izquierda.

**Cabecera con ícono** (listas, detalles y hojas):

- Ícono de color en un cuadrado de 44 px a la izquierda, con el título y el texto alineados a la izquierda.
- La X va a la derecha y hay una línea fina abajo.

**Cuerpo**: con scroll propio, 20 px a los costados (24 en la compu).

**Pie**:

- Fijo abajo y blanco, separado con una sombra suave, sin línea ni franja gris.
- Lleva los botones del rediseño: el deslizable con "Volver" debajo, o las dos píldoras.
- El error de la acción va arriba de los botones.

**Cobrar**:

- ~~En "Todo junto", el deslizable de cobrar va al pie. Por equipo y por jugador, cada equipo conserva su botón adentro.~~ Superado el mismo día por la [Caja Rápida](2026-12-04-caja-rapida.md): sin pestañas ni equipos lado a lado, un solo botón verde al pie ("Cobrar $ X" o "Sumar pago de $ X").
- "Siguiente para cobrar" va al pie.

**Anchos en la compu**:

- 480 px: confirmar, cargar y listas. También el cobro de un turno desde la [Caja Rápida](2026-12-04-caja-rapida.md).
- 672 px: registrar un movimiento. (El cobro de un turno con los dos equipos lado a lado quedó superado por la Caja Rápida.)
- Los modales de trabajo conservan su ancho: Vender, Cobrar varios, Nueva reserva y Producto ("Sumar cantina" pasó a ser una vista del cobro con la Caja Rápida).

**Avisos**: en el celular, con un modal abierto, el aviso va arriba de la pantalla para no tapar los botones del pie. En una hoja alta puede tapar un momento el título; se va solo.

**Menú "Más" y Ayuda**: en el celular salen desde abajo con la cabecera con ícono. En la compu, Ayuda sigue a la derecha y el menú no existe, porque está el riel.

## Al implementar (2026-12-04)

Criterios que salieron al pasar cada modal, sin cambiar lo elegido:

- **Texto largo, al cuerpo.** Un texto de más de dos líneas no entra en la cabecera fija: en el celular ocupaba media hoja. En las confirmaciones, lo que pasa de 90 letras va arriba del cuerpo; en las listas ("Turnos no cobrados"), la explicación va arriba de la lista y scrollea con ella.
- **Fijos.** "Cómo paga", "Editar el fijo" y "Saldar o cobrar" tenían los botones chicos a la derecha. En el pie van lado a lado y el de guardar ocupa lo que sobra, para que "Guardar en todas las fechas" no se corte.
- **Menú "Más" en la tablet** (de 768 a 1023 px, donde todavía no hay riel): sigue como panel a la izquierda, con la cabecera nueva.
- **Reprogramar**: el precio de cada horario pasa de 10 a 12 px.
- **Nueva reserva**: el pie fijo del celular toma la sombra del molde y el área segura.
