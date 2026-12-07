# Grilla en la compu: cómo está hoy y qué cambiaría

Estado: **las tres vistas están decididas (2026-12-06). Sigue llevarlo al código.** Todavía no se tocó código de la app.

## Por qué

El 2026-12-05 el encargado de un complejo en uso contó que no usa Hoy: trabaja en la Grilla porque "le aparece ahí al toque" cuando entra un turno. Lo que más le gusta es abrir la cantina con la V. El dueño decidió (2026-12-06):

- **Hoy se queda como está** y pasa a ser la vista del que maneja el complejo desde el celular.
- **La Grilla es la pantalla de la compu** y se pule primero en escritorio.

Método, el mismo del rediseño de botones: primero imágenes de cómo está, después imágenes de cómo quedaría, una vista por vez. Las decisiones se anotan acá y recién después se toca el código.

## Qué se hace en la Grilla y cuánto cuesta hoy

Contado en la app corriendo a 1366×768 (la compu típica de mostrador) y en el código.

| Tarea                                     | Cada cuánto                     | Cómo es hoy                                                                                                                                                       |
| ----------------------------------------- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ¿Hay lugar a las 22? (llaman o escriben)  | muchas veces por noche          | Hoy: 0 clics si la hora está a la vista. Otro día: 1 clic por día con la flecha, o 2 (fecha → día). Antes de la noche hay que bajar con la rueda (ver captura 2). |
| Cargar un turno que piden por teléfono    | varias por día                  | 3 pasos: tocar el hueco, escribir el nombre, "Agendar turno". El teléfono es opcional.                                                                            |
| Ver que entró una reserva online          | cada reserva                    | 0 clics. Aparece y titila 0,7 segundos. No hay cartel ni sonido: si el encargado no estaba mirando, no se entera.                                                 |
| Cobrar un turno jugado                    | cada turno                      | 2 clics: tocar el turno, "Cobrar $ X y dar por jugado".                                                                                                           |
| Vender en la cantina                      | muchas por noche                | 1 tecla (V) o el botón verde de arriba del menú. Anda en todo el panel.                                                                                           |
| Anotar consumos a un turno                | algunas por noche               | Tocar el turno, "Sumar cantina", elegir productos.                                                                                                                |
| Cobrar varios juntos                      | cuando terminan varios a la vez | Dos caminos distintos: "Cobrar los N" (rojo, en la barra, solo hoy y con 2 o más en rojo) y "Saldar varios" (escondido en "⋯", entra en modo selección).          |
| Mover un turno                            | algunas por semana              | Arrastrarlo, o tocarlo → "⋯" → Reprogramar.                                                                                                                       |
| Marcar ausente, cancelar, dar por perdido | pocas por semana                | Tocar el turno y el botón correspondiente: están todos a la vista, uno debajo del otro.                                                                           |
| Bloquear una cancha                       | pocas por mes                   | Tocar un hueco → "Bloquear cancha".                                                                                                                               |
| Compartir turnos libres en una historia   | una por día, si la usan         | Ícono de compartir en la barra.                                                                                                                                   |

**La barra de arriba** junta hasta 10 cosas: nombre del complejo, "Grilla · Agenda", "‹ fecha ›", "Hoy", "Día · Semana", "N sin cobrar", "Cobrar los N", compartir y "⋯" (que tiene "Saldar varios" y los colores).

## Cómo se ve hoy

**1. Sábado con la noche jugada.** Rojo lo que no se cobró, verde lo pagado, "Falta $ 20.000" en lo que se cobró a medias, ausente y bloqueo en gris. Se lee bien sin abrir nada.

![Sábado con la noche jugada](01-sabado-noche-jugada.png)

**2. Hoy, abierta a la mañana.** Las horas de la mañana ocupan toda la pantalla y la noche, que es donde están los turnos, queda abajo: hay que bajar para verla. A la tarde se pliegan solas las horas que ya pasaron sin turnos, pero las que todavía no pasaron no.

![Hoy, abierta a la mañana](02-hoy-al-abrir.png)

**3. Cargar un turno.** Tres columnas: qué vas a agendar, el formulario y un resumen. El resumen repite la cancha, la fecha y la hora que ya están en el título. Hay cuatro opciones de cobro, y "Cobré todo" y "Ya saldado" se confunden.

![Cargar un turno](03-alta-de-turno.png)

**4. Cobrar un turno jugado.** El cobro arriba y, debajo, cinco botones anchos uno debajo del otro: "No pagó", "Sumar cantina", "Marcar como saldado", "Marcar ausente" y "Cancelar reserva". En "⋯" quedan solo "Editar" y "Reprogramar".

![Cobrar un turno jugado](04-cobro-turno-jugado.png)

**5. Cobrar un turno que todavía no se jugó.** Lo mismo, con tres botones abajo.

![Cobrar un turno por venir](05-cobro-turno-por-venir.png)

**6. Semana de una cancha.** Va de lunes a domingo. Un domingo muestra seis días que ya pasaron y uno solo que viene, así que no sirve para "¿hay lugar el jueves?".

![Semana de una cancha](06-semana.png)

## Propuestas

Cada una dice qué cambia, por qué y qué se pierde. Las marcadas **nueva** agregan algo; el resto reordena o saca. Ninguna toca plata, datos ni reglas: todas son de pantalla.

| #   | Propuesta                                                                                                                                                                                                                                                                                                                         | Por qué                                                                                                                                                                                                                                      | Qué se pierde                                                                                                                            | Tipo  |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| G1  | **Aviso de reserva nueva que no se pierde.** Un cartel arriba ("Nueva reserva · Cancha 3 · 21:00 · Lucas F.") que queda hasta que lo tocan; tocarlo abre el turno. El turno queda marcado "Nuevo" hasta que alguien lo abre.                                                                                                      | Es lo que más valoró el encargado, y hoy el aviso dura menos de un segundo.                                                                                                                                                                  | Nada. Falta decidir si lleva sonido (sí o no para todos, sin opción de configurar).                                                      | nueva |
| G2  | **El turno con menos botones.** A la vista quedan "Cobrar" y "Sumar cantina". "No pagó", "Marcar como saldado", "Marcar ausente" y "Cancelar reserva" pasan a "⋯", junto a Editar y Reprogramar.                                                                                                                                  | Lo de cada noche es cobrar y anotar consumos. Lo demás pasa pocas veces por semana y hoy ocupa media ventana.                                                                                                                                | Un clic más para ausente, cancelar, perdido y saldado.                                                                                   | resta |
| G3  | **Cargar un turno en dos columnas.** Sale la columna "Resumen" del turno suelto: la cancha y la hora ya están en el título, y la plata se muestra solo si eligen "Cobré una parte". "Ya saldado" se renombra o se saca (decidir).                                                                                                 | Menos para leer en lo que más se carga.                                                                                                                                                                                                      | Nada en el turno suelto. En evento y turno fijo el resumen se queda: ahí sí suma, porque hay varias horas o fechas.                      | resta |
| G4  | **Barra de arriba más corta.** "Grilla · Agenda" y "Día · Semana" se juntan en uno solo: "Día · Semana · Lista".                                                                                                                                                                                                                  | Dos selectores que hacen lo mismo (cambiar cómo ves los turnos).                                                                                                                                                                             | Nada; "Agenda" pasa a llamarse "Lista" ahí (o se mantiene "Agenda", decidir).                                                            | resta |
| G5  | **La semana arranca hoy.** Muestra hoy y los 6 días que vienen, lo mismo que se puede reservar.                                                                                                                                                                                                                                   | Hoy un domingo muestra 6 días pasados.                                                                                                                                                                                                       | Ver la semana pasada en esa vista. Para eso queda la flecha "‹".                                                                         | flujo |
| G6  | **Al abrir hoy, la grilla baja sola a la hora actual** (o a la primera con turnos, si todavía no abrió).                                                                                                                                                                                                                          | Que la noche se vea sin tocar la rueda del mouse.                                                                                                                                                                                            | Nada: se puede subir igual.                                                                                                              | flujo |
| G7  | **Dos atajos más, como la V:** flechas ← → cambian de día y "H" vuelve a hoy. No andan mientras se escribe ni cuando se está moviendo entre celdas con las flechas.                                                                                                                                                               | La V demostró que los atajos se aprenden solos.                                                                                                                                                                                              | Nada.                                                                                                                                    | nueva |
| G8  | **Un solo "cobrar varios".** Hoy hay dos: "Cobrar los N" (una tarjeta por turno, cada una cobra por su lado) y "Saldar varios" (elegís turnos y los cobrás en un solo pago, o los marcás como saldados).                                                                                                                          | Dos nombres parecidos para cosas parecidas.                                                                                                                                                                                                  | Depende de cuál quede. Antes hay que saber si alguien usa "Saldar varios": el panel no se mide, así que hay que preguntarle al complejo. | resta |
| G9  | **"No pagó" de una parte.** Si en el cobro bajan el monto (cobran $ 36.000 de $ 40.000), aparece abajo: "¿Y los $ 4.000 que faltan?" con dos opciones, "Los cobro después" (como hoy) o "No los van a pagar". Un solo botón cobra lo que entró y resigna lo que falta. El botón suelto pasa a decir el monto: "No pagó $ 40.000". | Hoy "No pagó" parece que es todo el turno, y para resignar los $ 4.000 de un chico hay que hacerlo en dos tiempos: cobrar los $ 36.000, esperar a que se actualice y recién ahí tocar "No pagó", que no muestra el monto hasta que lo tocás. | Nada: la acción es la misma de hoy ("dar por perdido"), solo se puede hacer en el mismo paso que el cobro.                               | flujo |

## Qué es "saldado" (pregunta del dueño, 2026-12-06)

"Marcar como saldado" (en el turno) y "Ya saldado" (al cargarlo) quieren decir **"esto ya está pago por otro lado; no entra plata hoy"**. Salió de la decisión del 2026-11-27 para escuelitas y grupos que pagan el mes o un pack por adelantado: sin eso, cada turno de la escuelita quedaría en rojo y a las 24 h el sistema lo daría por cobrado en efectivo, inventando plata en la caja.

Para el turno de todos los días no sirve: ahí se usa "Cobrar". El problema es el nombre, que no explica nada. Propuesta dentro de G2: que pase a "⋯" y se llame "Ya lo pagó antes (mes o pack)". Y al cargar un turno, "Ya saldado" se cambia por el mismo texto.

## Vista 1: la pantalla principal

A la noche, con dos turnos sin cobrar y una reserva online que acaba de entrar.

**Antes.** A 1366 de ancho (una notebook común) la barra se pisa: "Día · Semana" queda encima de la fecha. Pasa cuando aparecen a la vez el aviso de "sin cobrar" y el botón "Cobrar los 2". La reserva nueva de Lucas Fernández (Cancha 5, 22:00) ya está, pero nada avisa que es nueva.

![Pantalla principal hoy](10-principal-antes.png)

**Después (G1 + G4 + G8).**

- **G1:** el cartel "Nueva reserva online" queda arriba a la derecha hasta que lo cierran o tocan "Ver turno". El turno queda con borde verde y "Nuevo" hasta que alguien lo abre. El cartel tapa el nombre de dos canchas mientras está abierto; abajo taparía la noche, que es peor.
- **G4:** un solo selector "Día · Semana · Lista" a la izquierda. La fecha queda sola en el medio y no se pisa con nada.
- **G8:** sale el botón rojo grande "Cobrar los 2". El aviso "2 sin cobrar · $ 80.000 · Cobrar ›" es el que abre el cobro de varios: está, pero no grita. "Saldar varios" se muda adentro de esa ventana, como opción chica al pie.

![Pantalla principal propuesta](11-principal-despues.png)

**G6 no está dibujada:** a la noche la grilla ya entra entera en la pantalla, así que bajar sola a la hora actual no cambia nada. Solo se nota de mañana o temprano a la tarde, en complejos que abren a las 8 o 9.

## Vista 2: el turno

Un turno que terminó hace 10 minutos y no se cobró.

**Antes.** Debajo del cobro hay cinco botones anchos. En "⋯" solo están Editar y Reprogramar.

![El turno hoy](20-turno-antes.png)

**Después, G2 (menos botones).** A la vista quedan el cobro, "Sumar cantina" y el botón de cobrar. Lo de pocas veces por semana pasa a "⋯", debajo de una línea: "Ya lo pagó antes (mes o pack)" (lo que hoy es "Marcar como saldado"), "No pagó $ 40.000" con el monto a la vista, y en rojo "Marcar ausente" y "Cancelar reserva". En un turno que todavía no se jugó, "⋯" no muestra "No pagó" ni "Marcar ausente", igual que hoy.

![El turno con menos botones](21-turno-menos-botones.png)

**Después, G9 ("No pagó" de una parte).** Si bajan el monto, aparece el recuadro "¿Y los $ 4.000 que faltan?". "Los cobro después" deja el turno en rojo con $ 4.000, como hoy. "No los van a pagar" cobra los $ 36.000 y anota los $ 4.000 como pérdida en el mismo toque. Con "Por jugador" pasa lo mismo con los jugadores que no pagaron. Se deshace desde el aviso, como el "No pagó" de hoy.

![No pagó de una parte](22-turno-no-pago-una-parte.png)

## Vista 3: cobrar varios y la semana

**Cobrar varios, antes.** Se abre desde "Cobrar los 2". Cada tarjeta tiene dos botones verdes ("Pagó uno" y "Cobrar"), uno blanco ("No pagó") y dos links: ocho cosas por turno. "Saldar varios" vive aparte, escondido en "⋯" de la barra.

![Cobrar varios hoy](30-cobrar-varios-antes.png)

**Cobrar varios, después (G8).** Se abre desde el aviso "2 sin cobrar · Cobrar ›" (Vista 1). En cada tarjeta, verde queda solo "Cobrar"; "Pagó uno" pasa a blanco y "No pagó" baja a un link al lado de "Otro monto" ("Otro monto" lleva al recuadro de G9). Al pie, chico, lo que hoy es "Saldar varios": "¿Pagaron varios turnos juntos, o ya estaban pagos? Elegir turnos".

![Cobrar varios propuesto](31-cobrar-varios-despues.png)

**La semana (G5).** Sin dibujo: es el mismo tablero de la captura 6, que arranca en el día de hoy en vez del lunes. Un domingo muestra domingo a sábado; los días que ya pasaron se ven con la flecha "‹".

## Vista 4: Nueva reserva (el alta desde la grilla)

Pedido del dueño del 2026-12-06: llevar el alta (Turno, Turno fijo, Evento y Bloquear) al mismo molde que Caja Rápida. Una sola columna de 480 px, sin scroll en una notebook de 1366×768, para cargar un turno en 3 segundos. **Esto reemplaza G3**, que había quedado en "por ahora no" con el resumen en evento y turno fijo: el resumen se va en los cuatro.

**Antes.** Captura 3: tres columnas, los cuatro radios de cobro siempre abiertos y un resumen que repite el título.

**Qué cambia en los cuatro:**

- Sale el menú de la izquierda ("¿Qué vas a agendar?") y queda una barra arriba: `Turno | Turno fijo | Evento | Bloquear`, el mismo segmento de "Día · Semana · Lista".
- Sale el "Resumen" de la derecha. La cancha, el día y la hora ya están en el título, y la plata en el botón.
- El cobro queda cerrado. Se ve el precio con "Cambiar" y un botón "+ Cobrar ahora". Al tocarlo se abre ya en "Todo" y "Efectivo", y el botón pasa a decir el monto. La × lo vuelve a cerrar.
- Los medios de pago son los mismos cuatro de Caja Rápida, de un toque.
- La hora de inicio se puede cambiar en los cuatro, no solo en Turno (pedido del dueño, 2026-12-06). Arranca en la hora del cuadrado que tocaste y ofrece las horas libres de esa cancha ese día. Al cambiarla, "hasta" se ajusta solo y el precio se recalcula. El día no se cambia desde acá: para otro día se toca el cuadrado de ese día.
- Abajo quedan "Cancelar" y un solo botón. Es verde para agendar y oscuro para bloquear, así un bloqueo nunca se confunde con plata.

**Turno, normal.** Mide 435 px de alto, de 652 disponibles.

![Turno](40-nueva-turno.png)

**Turno con "+ Cobrar ahora".** Mide 537 px. "Una parte" suma el campo del monto. "Ya lo pagó antes" no pide medio: no entra plata hoy.

![Turno cobrando ahora](41-nueva-turno-cobrar-ahora.png)

**Turno fijo, normal.** Dice "Todos los domingos" (antes decía "Todos los domingo"). La vigencia queda en una línea, "Desde hoy · Sin fecha de fin", con "Cambiar" para abrir las fechas.

![Turno fijo](42-nueva-turno-fijo.png)

**Turno fijo por mes, cobrando el mes.** Mide 629 px y es el más alto. "Otro mes" deja elegir otro mes. El pack (4, 8 u otra cantidad) va igual y siempre se cobra o se marca como pagado al crearlo, como hoy.

![Turno fijo por mes](43-nueva-turno-fijo-por-mes.png)

**Evento, una vez.** Primero el tipo: el chip cambia el ejemplo del nombre ("Ej: Cumple de Mateo"). Si el nombre queda vacío, se guarda el tipo. "Varias fechas" y "Cada semana" abren solo lo suyo.

![Evento](44-nueva-evento.png)

**Bloquear.** "Lluvia" viene elegido, así bloquear es un toque. No hay nada de plata.

![Bloquear](45-nueva-bloquear.png)

**Bloquear todo el día.** Bloquea las horas libres de esa cancha hasta el cierre y deja los turnos que ya están, avisando cuáles son. Las horas que ya pasaron no se bloquean.

![Bloquear todo el día](46-nueva-bloquear-todo-el-dia.png)

**Qué se pierde:**

- Repartir un cobro en varios medios al crear un turno fijo por mes, un pack o varias fechas. Queda un solo medio, como en Caja Rápida.
- La fila para elegir cancha y fecha a mano, que el pedido contemplaba. No existe hoy: el alta siempre se abre tocando un hueco de la grilla.
- "Tarjeta / MP" como opción de pago. No es un medio del sistema: quedan los cuatro de siempre para que Caja diga lo mismo que el alta.

**Decisiones del 2026-12-06:**

- Todo el día: solo lo libre, y los turnos agendados quedan.
- "Ya saldado" pasa a "Ya lo pagó antes", el mismo texto del turno (G2).
- Un solo medio de pago, de un toque.
- Imágenes antes del código.

**Falta:** el OK del dueño sobre estas siete imágenes.

## Lo que no se toca

- El color es de la plata: rojo solo para lo jugado y no cobrado, nunca "deuda" (DESIGN.md y PRODUCT.md).
- La grilla entra entera: 12 canchas sin barra horizontal a 1280×650 (decisión del 2026-09-25).
- Tocar un turno abre el mismo cobro que Hoy (decisión del 2026-09-24). G2 cambia qué se ve adentro, no cuál se abre.
- El celular no entra en esta ronda.

## Sueltos que aparecieron

- **PRODUCT.md está viejo en un punto:** todavía lista "push al dueño cuando entra una reserva online", y el push web se sacó el 2026-12-01.
- **En la máquina local la reserva nueva tardó unos 30 segundos** en aparecer (entró por el refresco de respaldo, no por el canal instantáneo). No lo investigué: en el complejo dicen que aparece al toque. Conviene mirarlo antes de G1.
- El encabezado de cada cancha suma el formato al nombre ("Cancha 1 · F5"). Si la cancha ya se llama "Cancha 5 F7", sale "Cancha 5 F7 · F7".
- El cartel de seña pendiente en la tarjeta se corta ("Esperando seña liberando…").

## Decisiones

**2026-12-06, qué se dibuja:**

- Pantalla principal: G1 (aviso de reserva nueva), G4 (barra más corta) y G6 (abrir en la hora actual).
- Ventanas: G2 (turno con menos botones), G5 (semana que arranca hoy) y G8 (un solo "cobrar varios": "que no haga ruido ni moleste, pero que esté").
- Por ahora no: G3 (alta en dos columnas) y G7 (atajos ← → y H).
- Sumada por el dueño: G9 ("No pagó" de una parte).

**Vista 1 (pantalla principal), 2026-12-06: va así.** G1, G4 y G8 como en la imagen `11-principal-despues.png`. El cartel de reserva nueva **lleva un sonido corto**, igual para todos los complejos y sin opción para apagarlo. G6 queda para el final (de noche no cambia nada).

**Vista 2 (el turno), 2026-12-06: va así.** G2 y G9 como en `21-turno-menos-botones.png` y `22-turno-no-pago-una-parte.png`. En el recuadro de lo que falta, **"Los cobro después" queda marcada de entrada**: para resignar hay que tocar "No los van a pagar" a propósito.

**Vista 3 (cobrar varios y semana), 2026-12-06: va así.** G8 como en `31-cobrar-varios-despues.png` y G5 como está descripta.

**Sigue:** llevarlo al código en una rama propia, de a partes (G1 con sonido; G4 y G8 en la barra; G2 y G9 en el turno; G8 en la ventana de cobrar varios; G5). G6 queda para el final.
