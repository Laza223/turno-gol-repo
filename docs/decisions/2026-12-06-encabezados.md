# Encabezados del panel

Estado: **decidida (2026-12-06)**, falta llevarla al código.

Sexta pieza del refinamiento del panel, después del [rediseño de botones](2026-12-02-rediseno-botones.md), el [molde de modales](2026-12-04-molde-modales.md), los [avisos](2026-12-04-avisos.md), los [formularios](2026-12-04-formularios.md) y las [tarjetas y listas](2026-12-05-tarjetas-y-listas.md). Siguen estados de carga y vacíos, y movimiento.

## Método (el mismo de las piezas anteriores)

1. Crítica con dos revisores separados (diseño y detector) e inventario de cada encabezado, con fotos de cómo está a 390 px y en la compu. Hecho.
2. Tres variantes con fotos lado a lado en el celu y en la compu, vista por vista, más los casos borde a 360 px. Hecho.
3. Elección del dueño. Hecho; abajo. El selector de fecha tuvo una vuelta propia: el dueño pidió uno más simple, se dibujaron dos y eligió.
4. Recién con todo anotado acá, el código, zona por zona, con fotos de cada zona.

## Alcance

- El encabezado de Hoy, Grilla, Agenda, Caja, Turnos fijos, Personas, Canchas, Ajustes, Reportes y las pantallas de detalle (reserva, ficha de una persona, nuevo turno fijo, cancha).
- Abarca el título y el dato de contexto, la flecha de volver, dónde va la acción principal, los selectores de día, de mes y de vista, los títulos de sección y qué pasa al bajar en el celu.
- No cambian la barra de abajo ni "Vender" (pieza de botones), ni los botones, modales, avisos, formularios y tarjetas ya decididos. Tampoco la lógica: cobros y Server Actions.
- Fuera: el super admin, el portal y Torneos (Torneos sigue con su `PageHeader`).
- Sin dependencias nuevas.

## Diagnóstico (2026-12-06)

- Crítica: 20 de 32 (dos heurísticas no aplican a encabezados). Lo más bajo: consistencia, reconocer y minimalismo (2 de 4).
- En el celu había cinco formas de encabezado: la fecha (Hoy), las pestañas (Grilla, Agenda, Caja), el título (Personas, Fijos, Canchas), el logo junto a una flecha chica (las páginas de Ajustes) y la barra vacía (Reportes). En la compu, cuatro: la barra sola, la banda con degradé e ícono (Fijos, Personas, Nuevo turno fijo), el título suelto (Canchas, la reserva) y el título dentro de la tarjeta (la ficha).
- La fila del día de la Grilla en el celu iba debajo de la barra y empujaba la matriz unos 60 px; con turnos sin cobrar, otra fila más.
- La acción principal no tenía lugar fijo: "Nueva cancha" debajo del subtítulo, "Nuevo turno fijo" al lado de "Importar planilla", "Invitar" en la barra en la compu y en el cuerpo en el celu. Al bajar, se iba.
- "Turnos fijos" aparecía tres veces en la misma pantalla (barra, pestaña y título de la lista).
- "Detalle de la reserva" no decía de quién ni de cuándo.
- Detector: el logo de la barra mide 45 × 28 px, menos de 44 de alto para tocar.

## Elección

| Qué                                                             | Elegida                                                |
| --------------------------------------------------------------- | ------------------------------------------------------ |
| El botón de crear (Turnos fijos, Canchas, Vos y tu equipo)      | **A · Círculo verde con + en la barra**                |
| En la compu (Turnos fijos, Personas, Canchas y los detalles)    | **A · Todo en la barra**, sin título en el cuerpo      |
| Grilla y Agenda en el celu                                      | **El día sube a la barra**, con "Día · Semana · Lista" |
| Selector de día y de mes (Grilla, Caja, Reportes; celu y compu) | **S1 · Píldora con la fecha**, sin flechas             |
| Lo que se abre al tocar la fecha                                | **Botones rápidos y el calendario**                    |

Lazar (2026-12-06): eligió viendo, por cada vista, la foto de cómo está y las variantes A (todo en la barra), B (fila para actuar) y C (botón flotante). Sobre la fecha: "siento que el selector de fecha debería ser más simple, no con tanto ruido"; pidió un rediseño chico para el celu y la compu, y lo mismo en Caja y Reportes.

## El criterio (igual en todo el panel)

**La barra de arriba dice siempre dónde estás.** Muestra el nombre de la pantalla o el control que la nombra: las pestañas hermanas ("Día · Semana · Lista", "Cuentas · Productos", "Personas · Turnos fijos") o, en Hoy, la fecha. Ninguna pantalla deja la barra vacía: Reportes dice "Reportes". El `<h1>` sigue en el contenido, oculto, para el lector de pantalla.

**Volver.** En una pantalla de detalle, una sola flecha "‹" de 44 px en lugar del logo, en todo el panel; las páginas de Ajustes también (hoy conviven el logo y una flecha chica). En la compu, la flecha va con el nombre de adónde vuelve ("‹ Personas", "‹ Ajustes", "‹ Turnos fijos"). La reserva dice "‹ Volver", porque se llega desde cinco lugares y vuelve por el historial.

**El título de un detalle dice quién o qué.** La reserva: el nombre arriba y, debajo, chico y gris, "sáb 14 mar · 19:00 · Cancha 1". La ficha: el nombre de la persona. Un nombre largo baja a un segundo renglón antes de cortarse con "…" (como Ajustes).

**La acción principal va en la barra.** En el celu, un círculo verde con + (o el ícono de la acción, como "Invitar") a la derecha. En la compu, el botón verde con su texto, a la derecha de la barra. Se ve siempre, aunque bajes. Lo que es de pocas veces sale del encabezado: "Importar planilla" pasa a un link al final de la lista de fijos.

**En la compu, todo en la barra.** Ninguna pantalla abre con un título en el cuerpo: se van la banda con degradé e ícono y los títulos sueltos. La barra lleva, después del nombre del complejo: la flecha con adónde vuelve (si es un detalle), el nombre de la pantalla o sus pestañas, el dato de contexto en gris ("12 activos · 2 pausados", "4 canchas") y, a la derecha, la acción.

**El dato de contexto en el celu** ("12 activos · 2 pausados", "4 canchas") va en una línea gris al principio del contenido, sin botones al lado.

**El selector de fecha.** Una píldora en la barra con el calendario, la fecha y una flecha hacia abajo: "Hoy", "Sáb 14 mar", "Este mes", "Febrero". Sin flechas de día anterior y siguiente. Al tocarla se abre, abajo en el celu (hoja del molde) y como globo en la compu:

- Botones rápidos: en la Grilla, Ayer, Hoy, Mañana y los días que siguen; en Caja, Hoy, Ayer y las noches anteriores; en Reportes, los meses.
- Debajo, el calendario del mes para cualquier otra fecha.
- Pasar al día siguiente cuesta dos toques en vez de uno; en la compu quedan las flechas del teclado y la H para volver a hoy (atajos de la sesión de la Grilla).
- Mirando otro día que no es hoy, la píldora lleva el borde más marcado y, en la compu, "Volver a hoy" al lado.

**Títulos de sección.** Los de la pieza de tarjetas: adentro de la tarjeta, Inter 600 de 16 px, con el dato chico a la derecha. Nada nuevo.

**Al bajar en el celu.** La barra de arriba queda fija: el nombre, la flecha, la fecha y la acción se ven siempre. Lo demás se va con el contenido.

**Aire.** 8 px entre la barra y el primer bloque en todas las pantallas del celu (DESIGN.md); se va el hueco de 40 px que tenían Personas, Canchas y la ficha.

## Por vista

- **Hoy**: como está. La fecha en la barra; no se cambia de día.
- **Grilla**: en el celu, la barra lleva "Día · Semana · Lista" y la píldora de la fecha; el logo se va para que entren. Se va la fila del día de abajo: la matriz sube unos 60 px. En la compu, "Día · Semana · Lista" a la izquierda y la píldora en el medio, sin flechas.
- **Agenda** ("Lista"): el mismo selector "Día · Semana · Lista" en la barra.
- **Caja**: "Cuentas · Productos" y, a la derecha, la píldora de la noche. Se va la fila del día de abajo.
- **Reportes**: "Reportes" y la píldora del mes en la barra. En la compu, también "Descargar CSV" a la derecha.
- **Turnos fijos**: "Personas · Turnos fijos" en la barra y el + verde ("Nuevo turno fijo"). Debajo, en gris, "12 activos · 2 pausados". "Importar planilla" baja a un link al final de la lista.
- **Personas**: "Personas · Turnos fijos" en la barra; no tiene acción principal. Se van el título y la segunda fila de pestañas.
- **Canchas**: "Canchas" y el + verde ("Nueva cancha"); "4 canchas" en gris (sin el nombre del complejo, que ya está en la barra en la compu).
- **Ajustes**: la portada dice "Ajustes". Cada página, la flecha de 44 px y su nombre, sin el logo. Vos y tu equipo, el + de "Invitar" en la barra.
- **Reserva**: la flecha, el nombre y debajo el día, la hora y la cancha.
- **Ficha de una persona**: la flecha y el nombre; en la compu, "‹ Personas / nombre" en la barra y la tarjeta de datos sin el nombre repetido.
- **Nuevo turno fijo, importar y la cancha**: la flecha y el nombre; la frase de ayuda ("El mismo día y horario todas las semanas.") queda como línea gris arriba del formulario.

## Lo que hay que respetar

- El logo de la barra del celu se va en los detalles (lo reemplaza la flecha) y donde la barra lleva pestañas más la fecha o la acción (Grilla, Caja, Turnos fijos, Reportes): Hoy está abajo, en la barra de abajo. Donde queda (Hoy, Personas, Canchas, la portada de Ajustes), mide 44 px de alto para tocar.
- La Grilla del celu no suma ninguna fila: la sesión de la Grilla ya junta "Grilla · Agenda" y "Día · Semana" en un solo selector (decisión del dueño del 2026-12-06, `docs/planning/2026-12-06-grilla-compu/`). La zona Grilla y Agenda de esta pieza va encima de ese cambio, cuando esté en `main`.
- La barra a 360 px: probado con las pestañas y la píldora en Caja y en la Grilla; entran.
