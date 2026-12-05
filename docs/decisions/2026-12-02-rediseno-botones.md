# Rediseño de botones (en curso)

Estado: **todas las vistas decididas (2026-12-03). Sigue llevarlo al código.**

## Método (pedido del dueño, 2026-12-02)

1. Inventario de botones por tipo. Hecho.
2. Tres variantes por tipo, con fotos. Hecho; elección abajo.
3. Imágenes vista por vista (cómo está y cómo quedaría) y decisión de cada una. Hecho para Hoy, Grilla y Agenda, Caja, Clientes y Fijos, Canchas, Ajustes, el portal del jugador y la barra de abajo del celular (2026-12-03). El alta del complejo (onboarding) no entra: tiene su propio diseño, como el login.
4. Recién con todas las vistas decididas y anotadas acá, se lleva al código.

## Alcance

- Todo el panel del complejo.
- En el portal del jugador, solo lo que mueve plata o no tiene vuelta atrás (Reservar, Pagar seña, Cancelar turno) y las decisiones de sí o no.
- Fuera: Torneos (está apagado), el resto del vidrio del portal, el login y las páginas de venta.
- Alto: 48 px en el celular, 40 px en computadora.
- Sin dependencias nuevas.

## Variante elegida por tipo

| #   | Tipo                                | Elegida                                     |
| --- | ----------------------------------- | ------------------------------------------- |
| 1   | Mueve plata o no tiene vuelta atrás | A · Deslizar para confirmar                 |
| 2   | Abre algo o pasa de paso            | B · Verde con el ícono en un círculo        |
| 3   | Secundario                          | B · Contorno fino                           |
| 4   | Decisión de sí o no                 | B · Dos píldoras, mitad y mitad             |
| 5   | Peligroso                           | B · Contorno rojo                           |
| 6   | WhatsApp y contacto                 | A · Blanca con el ícono en un círculo verde |
| 7   | Copiar y compartir                  | A · El link adentro, con el botón al final  |
| 8   | Barra de abajo                      | C · Botón central elevado: Vender           |
| 9   | Chips y filtros                     | C · Contorno que se rellena                 |
| 10  | Solo ícono                          | A · Círculo gris                            |
| 11  | Botón de texto                      | A · Subrayado                               |

## Celular y computadora (2026-12-03, vale para todo)

- **Deslizar es solo del celular.** En la computadora, lo que se desliza en el celular es un botón con un clic: verde con el ícono en un círculo (rojo en contorno si es algo peligroso). Con el mouse no se aprieta sin querer.
- **El botón central "Vender" es solo de la barra de abajo del celular.** En la computadora Vender sigue siendo el botón de arriba de todo en la barra del costado.

## Decisiones por vista

Se completa a medida que se decide cada una.

### Hoy — decidida (2026-12-03)

> **El cobro de un turno lo reemplazó la [Caja Rápida](2026-12-04-caja-rapida.md) (2026-12-04)**: sin pestañas, sin "Pagó uno" (ahora el contador de jugadores y "Sumar pago de $ X", un toque), sin "y dar por jugado" en el rótulo y sin botones debajo del cobro: "No pagó", "Marcar ausente" y "Cancelar reserva" van al ⋯ y "Cantina" pasa a un botón de contorno al lado de lo que falta cobrar. Lo de abajo sigue valiendo para el resto de Hoy (tablero, Cobrar varios, Vender).

Imágenes: tablero, cobrar un turno, cobrar varios, cobrar por jugador, Vender, bloqueo y confirmación peligrosa, confirmación común, cobro en la computadora.

- **"Cobrar $ 60.000"** (un turno, varios turnos y la venta de Vender): **se desliza en el celular**; en la computadora, un clic (ver "Celular y computadora"). Si el texto es largo se parte: "Cobrar $ 60.000" arriba y "y dar por jugado" abajo, más chico.
- **"Cobrar" de cada cancha del tablero**: sigue en **rojo** (avisa que falta cobrar), ahora en píldora con el ícono en un círculo blanco. Solo abre el cobro.
- **"Pagó uno · $ 6.000"** (cobro por jugador): **un toque**, verde con el ícono en círculo. Se aprieta una vez por jugador; deslizar 10 veces cansa.
- **Elecciones de tres opciones en fila** (Efectivo / Mercado Pago / Transferencia; Todo junto / Por equipo / Por jugador): **una fila, sin circulito**; la elegida se tiñe de verde y suma un tilde. Con dos opciones sí llevan circulito (9C).
- **Rubros de Vender** (Más vendidos, Bebidas…): son filtros, van sin circulito.
- **Debajo del cobro**: "No pagó" y "Sumar cantina" en contorno (3B); "Marcar ausente" y "Cancelar reserva" en contorno rojo (5B); uno por renglón.
- **+ y − de la venta**: círculos grises de 48 px (10A); el nombre del producto pasa a su renglón.
- **Bloqueo**: "Liberar bloqueo" en contorno rojo (5B).
- **Confirmar algo peligroso**: se desliza el círculo rojo (1A) y "Cancelar" queda abajo en contorno.
- **Confirmar algo común**: dos píldoras mitad y mitad (4B).
- **"Compartir horarios"** (flotante): píldora blanca de contorno con el ícono en círculo al final (7A).

### Grilla y Agenda — decidida (2026-12-03)

Imágenes: nueva reserva, reprogramar, turnos libres para tu historia, la semana de arriba, detalle de una reserva, cancelar una reserva. Al tocar un turno de la grilla se abre el mismo cobro de Hoy (ya decidido).

- **Nueva reserva**: el tipo (Turno, Turno fijo, Evento, Bloquear cancha) en píldoras con su ícono; la elegida se tiñe de verde, sin circulito (el ícono ya está). "¿Cobraste algo ahora?" va de a dos por renglón, con circulito (9C). "Cambiar" (precio) subrayado (11A). "Agendar turno" verde con ícono (2B): agenda, no cobra.
- **Reprogramar**: horarios libres en píldoras de contorno; el elegido se tiñe de verde con tilde. "Volver" y "Mover turno" son un sí o no (4B).
- **Turnos libres para tu historia**: días y horarios en píldoras de contorno; lo elegido se tiñe de verde con tilde (antes iba verde lleno). "Descargar imagen" verde con ícono (2B). "Copiar link" pasa a mostrar el link con "Copiar" al final (7A).
- **La semana de arriba**: flechas y almanaque en círculos grises de 48 px (10A). En el celular se ven 4 días; el resto, deslizando.
- **Detalle de una reserva**: "Marcar completada" abre el cobro, verde con ícono (2B); "Marcar ausente" y "Cancelar reserva" en contorno rojo (5B), uno por renglón. "Agregar cobro" verde con el + en círculo (2B).
- **Cancelar una reserva**: quién cancela y el motivo quedan como tarjetas con circulito; la elegida se tiñe de verde (9C). Se confirma deslizando el círculo rojo (en la computadora, un clic) y "Volver" queda abajo en contorno.

### Caja — decidida (2026-12-03)

Imágenes: Cuentas, turnos no cobrados, fiados, devoluciones, productos, registrar movimiento, producto nuevo y reposición.

- **Cuentas**: flechas del día en círculos grises (10A). Filtros Todo / Turnos / Cantina: tres en fila, sin circulito, el elegido con tilde. "Registrar movimiento" en contorno con el + (3B).
- **Turnos no cobrados** (lista): "Cobrar" de cada fila en **contorno** con el ícono en círculo; solo abre el cobro y el monto ya va en rojo. WhatsApp blanco con el círculo verde y la palabra (6A). Los dos botones bajan a su renglón, mitad y mitad.
- **Fiados**: "Cobrar $ X" en contorno (abre el cobro) y "Anular" en contorno rojo (5B), en su renglón. El cobro final del fiado se desliza (en la compu, un clic). "Cobrar todo en efectivo" en contorno.
- **Devoluciones**: "Avisarle por WhatsApp" blanco con el círculo verde (6A); "Ver el turno" subrayado con flecha (11A); "Ya devolví" en contorno, abre la confirmación. "Marcar devuelta · $ X" anota plata que salió: se desliza en verde (en la compu, un clic) y "Volver" queda abajo. Los medios de pago, en píldoras con su circulito.
- **Productos**: **se queda como está hoy** (Lazar, 2026-12-03: "prefiero el de hoy"). No se aplica la propuesta (Agregar producto verde en su renglón, ⋯ en círculo gris). Al implementar hay que cuidar que el cambio del botón base no la altere.
- **Registrar movimiento**: "Guardar $ X" **se desliza** (mueve plata de la caja; en la compu, un clic) y "Cancelar" queda abajo en contorno. Tipo de a tres sin circulito; categoría y medio de pago de a dos, con circulito.
- **Producto nuevo**: no mueve plata de la caja; "Cancelar" y "Guardar" mitad y mitad (4B). "Sí, controlar / No controlar" con circulito.
- **Reposición**: **se queda como está hoy** (Lazar, 2026-12-03: "prefiero el de hoy"): "Cancelar" en contorno y "Registrar reposición" verde, como ahora. Al implementar hay que cuidar que el cambio del botón base no la altere.
- **Links dentro de un texto** (por ejemplo "Vendelo desde Hoy" en medio de una frase) se quedan como link del texto, no pasan a botón.

### Clientes y Fijos — decidida (2026-12-03)

Imágenes: lista de turnos fijos, cancelar un fijo, crear un fijo, personas, perfil, bloquear, vincular.

- **Lista de turnos fijos**: **una acción por renglón** (la tarjeta queda más alta, pero se leen enteras y miden 48 px). "Editar turno fijo" y "Cancelar una sola fecha" en contorno (3B); "Cancelar turno fijo" en contorno rojo (5B); "Reactivar" verde con el ícono en círculo (2B).
- **Cancelar un turno fijo**: **se saca la palabra CANCELAR**; alcanza con deslizar el círculo rojo (en la compu, un clic) y "Volver" queda abajo en contorno. Esto cambia la regla de `DESIGN.md` de escribir una frase para lo irreversible: hay que actualizarla al implementar.
- **Crear un turno fijo** (último paso): "Volver a editar" y "Crear turno fijo" mitad y mitad (4B). Crear no cobra.
- **Personas**: **se queda como está hoy** (Lazar, 2026-12-03). No se aplica la propuesta (filtros de contorno con tilde, "Vincular" en contorno). Al implementar hay que cuidar que el cambio del botón base no la altere.
- **Perfil de una persona**: "Bloquear jugador" en contorno rojo con ícono (5B); etiquetas como tarjetas que se tiñen de verde al tildarlas; "Guardar etiquetas" verde con ícono (2B); "Desvincular" en contorno (3B).
- **Bloquear a un jugador**: por cuánto tiempo y el motivo, como tarjetas con circulito (9C). Se confirma deslizando el círculo rojo (en la compu, un clic) y "Volver" queda abajo.
- **Vincular a una cuenta**: "Cancelar" y "Vincular" mitad y mitad (4B); la cuenta elegida se tiñe de verde; "Vincular a …" de la sugerencia en contorno con ícono.

### Canchas — decidida (2026-12-03)

Imágenes: lista de canchas, pausar, activar una cancha que sube la cuota, precio en el formulario, precio hora por hora, barra para cambiar varias horas juntas.

- **Lista**: "Nueva cancha" verde con el + en círculo (2B). "Pausar" y "Editar" en contorno con ícono (3B), en su renglón y mitad y mitad (el texto del estado deja de partirse). "Reactivar" verde con ícono (2B), igual que en los fijos.
- **Pausar una cancha**: tiene vuelta atrás, así que **no se desliza**: "Volver" y "Pausar" mitad y mitad (4B), con Pausar en rojo porque la saca de tu perfil.
- **Activar una cancha que sube la cuota**: cambia lo que paga el complejo, así que **se desliza en verde** (en la compu, un clic) y "Volver" queda abajo, aunque en el momento no se cobre nada.
- **Precio en el formulario**: "Igual que Cancha X" como tarjeta que se tiñe de verde. "No / Sí" de a dos con circulito (sin el riel gris de atrás). Los días, sin circulito y con tilde. "¿Una hora puntual cuesta otra cosa? Ajustar hora por hora" subrayado (11A). Al pie fijo, "Cancelar" y "Guardar cambios" lado a lado (4B); Guardar un poco más ancho para que el texto no se parta.
- **Precio hora por hora**: "Pasar a un precio simple" y "Seleccionar bloque" en contorno con ícono (3B); "Ajustar hora por hora" subrayado (11A). Las celdas de precio de la tabla no se tocan.
- **Barra para cambiar varias horas juntas**: "Selección activa" se tiñe de verde con tilde; "Asignar precio" verde con ícono (2B); "Borrar precio" en contorno rojo (5B).

### Ajustes — decidida (2026-12-03)

Imágenes: equipo e invitar, sacar el acceso, horarios y días cerrados, reservas y seña, Mercado Pago para la seña, tu cuota, dar de baja el Asistente, invitar a otro complejo, página pública, bajar tus datos. La portada de Ajustes no cambia: son renglones que llevan a cada página, no botones.

- **Equipo**: el ⋯ de cada persona en círculo gris (10A). **"Enviar invitación"**: píldora verde **sin ícono** (a Lazar le gusta el borde redondeado, no el ícono).
- **Sacar el acceso a alguien del equipo**: **se saca el email**; tiene vuelta atrás ("Reactivar"), así que va como pausar una cancha: "Volver" y "Desactivar" lado a lado (4B), Desactivar en rojo.
- **Horarios**: "Personalizar" subrayado (11A; en píldora apretaba el horario). "Guardar horarios" verde con ícono (2B).
- **Días cerrados**: **"Agregar" en píldora verde, sin ícono**, en su renglón. **"Quitar" un día cerrado se queda como está hoy** (texto rojo con la X).
- **Reservas por internet y seña**: de a dos (Sí / No, Cobrar seña / Sin seña) con circulito; de a tres o más (30%, 50%…; 2 hs, 6 hs…) sin circulito y con tilde. **"Guardar cambios" verde, sin ícono.**
- **Mercado Pago para la seña**: "Desconectar Mercado Pago" subrayado (11A, solo abre la explicación); "Desconectar" en contorno rojo con ícono (5B). "Conectar Mercado Pago" verde con ícono (2B).
- **Tu cuota**: **"Activar · $ X por mes" se desliza** (en la compu, un clic), aunque después Mercado Pago vuelva a pedir confirmación; el monto arriba y "por mes" abajo, más chico. − y + en círculos grises (10A); Mensual / Anual de a dos con circulito.
- **Dar de baja el Asistente de WhatsApp**: el botón en contorno rojo con ícono (5B); se confirma deslizando el círculo rojo (en la compu, un clic) y "Volver" queda abajo. "Dar de baja TurnoGol" va igual.
- **Invitar a otro complejo**: el link y "Copiar" en una sola pieza (7A), en lugar del recuadro y el botón aparte. "Compartir por WhatsApp" blanco con el círculo verde (6A).
- **Página pública**: "Cambiar portada" y "Cambiar logo" en contorno (3B); "Quitar" la imagen en contorno rojo (5B); de 48 px. "Guardar contacto" verde con ícono (2B).
- **Bajar tus datos**: las tres descargas quedan de contorno con ícono (3B), en píldora.
- **Íconos en los verdes**: sin ícono **solo** "Enviar invitación", "Agregar" (días cerrados) y "Guardar cambios" (reservas). El resto de los verdes ya decididos conserva su ícono en círculo (Lazar, 2026-12-03).

### Portal del jugador (plata y sí o no) — decidida (2026-12-03)

Imágenes: reservar y pagar la seña, mis reservas, cancelar un turno, pedidos de RIVAL. El resto del vidrio del portal no se toca.

- **"Reservar" y "Pagar seña · $ X"** (pantalla "Confirmá tu reserva"): **se deslizan** (en la compu, un clic), igual que en el panel con lo que mueve plata, aunque con seña Mercado Pago vuelva a pedir confirmación. Con seña, abajo del monto: "Te lleva a Mercado Pago".
- **Mis reservas**: "Cancelar" en contorno rojo con ícono (5B), solo abre la confirmación. "Pagar la seña" verde con el ícono en círculo (2B). "Cómo llegar" y "Avisarle al grupo" no se tocan.
- **Cancelar un turno**: la lista de motivos no se toca. Se confirma deslizando el círculo rojo (en la compu, un clic) y "Volver" queda abajo, igual que en el panel.
- **RIVAL, pedidos**: "Aceptar" y "Esta vez no" mitad y mitad (4B); **"Aceptar" verde sin ícono** (Lazar, 2026-12-03). "Sacar" del banco y "Cancelar el partido" en contorno rojo con ícono (5B).

### Barra de abajo del celular — decidida (2026-12-03)

- **"Vender" en el medio**, en un círculo **negro** que sobresale de la barra: Hoy · Grilla · [Vender] · Caja · Más. Abre la venta desde cualquier pantalla. Si el complejo no vende en el buffet, la barra queda como hoy.
- En la computadora no cambia: Vender sigue arriba en la barra del costado.
