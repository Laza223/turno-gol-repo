# Formularios del panel

Estado: **todas las vistas decididas (2026-12-04). Implementado; falta el OK del dueño sobre el resultado.**

Cuarta pieza del refinamiento del panel, después del [rediseño de botones](2026-12-02-rediseno-botones.md), el [molde de modales](2026-12-04-molde-modales.md) y los [avisos](2026-12-04-avisos.md). Siguen tarjetas y listas, encabezados, estados de carga y vacíos, y movimiento.

## Método (el mismo de las piezas anteriores)

1. Crítica con dos revisores separados (diseño y detector) e inventario de cada formulario, con fotos de cómo están hoy a 390 px. Hecho.
2. Tres variantes de cómo se arma un formulario, con fotos lado a lado en el celular y en la compu, vista por vista. Hecho.
3. Elección del dueño vista por vista. Hecho; abajo.
4. Recién con todo anotado acá, el código, zona por zona, con fotos de cada zona en la app corriendo.

## Alcance

- Los formularios de Canchas, Fijos, Ajustes, el alta de reserva (Turno, Turno fijo, Evento, Bloquear cancha) y Caja (Registrar movimiento y los modales de cargar un dato).
- Fuera: Personas y Caja › Productos (quedaron "como hoy": no se tocan sin preguntarle al dueño), el alta del complejo (`/onboarding`), el portal de vidrio, el super admin y Torneos. Lo que herede de las piezas comunes se avisa.
- No cambian los botones, el molde de modales ni los avisos. Tampoco la lógica: lo que cobra, los Server Actions, la clave que evita cobrar dos veces, `MoneyInput` en todo campo de plata y los 16 px de los campos en el celular.
- Sin dependencias nuevas.

## Diagnóstico (2026-12-04)

- Crítica: 24 de 40. Lo más bajo, la consistencia (1 de 4).
- El mismo dato tenía muchas formas: 7 estilos de rótulo (con y sin mayúscula, con y sin ícono, de 12 y de 14 px), 6 de título de sección, 4 de marcar lo obligatorio, 3 fondos de campo (los desplegables y las fechas en gris parecían apagados) y 4 clases de desplegable.
- Casi ningún error quedaba debajo del campo: Canchas avisaba "falta el precio" al final del formulario, lejos del campo.
- Cajas dentro de cajas: el precio de la cancha, los siete días de Horarios (cada uno en su caja, dentro de otra caja), el nuevo turno fijo con tres tarjetas con encabezado e íconos, "Así lo ve el jugador" dentro de la tarjeta de Reservas.

## Elección por vista

| Vista   | Ejemplos                                                               | Elegida                     |
| ------- | ---------------------------------------------------------------------- | --------------------------- |
| Canchas | Nueva cancha, editar cancha                                            | **B · Un bloque por tema**  |
| Fijos   | Nuevo turno fijo                                                       | **B · Un bloque por tema**  |
| Ajustes | Reservas y seña, Horarios y días cerrados, Perfil, Equipo, Facturación | **B · Un bloque por tema**  |
| Modales | Nueva reserva, Registrar movimiento, Editar el fijo, Invitar           | **A · Secciones con línea** |

Lazar (2026-12-04): eligió viendo, por cada vista, la foto de hoy y las tres variantes en el celular y en la compu.

## El campo (igual en todas las vistas)

Las tres variantes compartían esto; se eligió con ellas.

- **Rótulo** arriba del campo, siempre visible: Inter 500, 14 px, en el color del texto. Nunca en mayúscula ni con ícono.
- **Ayuda** debajo del campo: 13 px, gris.
- **Error** debajo del campo, en el lugar de la ayuda: 13 px, rojo (`FieldError`), y el campo se marca en rojo. El texto dice cómo arreglarlo. El error al guardar sigue siendo el aviso de arriba de los botones.
- **Opcional**: "(opcional)" en gris al lado del rótulo. Lo obligatorio no lleva marca: sin asteriscos.
- **Caja del campo**: blanca siempre, borde fino, esquina de 8 px, 44 px de alto en el celular y 40 en la compu. Los desplegables y las fechas usan la misma caja.
- **Una pregunta con opciones** ("¿Cobrás distinto a la noche?", "¿Cómo paga?"): la pregunta es el rótulo, las opciones van abajo con los botones ya decididos y la ayuda debajo de las opciones.
- 20 px entre un campo y el siguiente.

## Cómo se arma

**Página (B · Un bloque por tema)**: Canchas, Fijos y Ajustes.

- Cada tema es una tarjeta blanca (12 px entre tarjetas), con su título (Inter 600, 16 px) y, si hace falta, una línea corta en gris debajo.
- Adentro no hay líneas ni otras cajas.
- Los botones van en su propia tarjeta al final. Donde hoy quedan fijos abajo en el celular (Canchas), siguen fijos.
- En la compu, una columna; el resumen del nuevo turno fijo va al costado, como hoy, en su propia tarjeta.

**Modal (A · Secciones con línea)**: la Nueva reserva, Registrar movimiento y los demás modales de cargar un dato.

- Cada parte con su título (Inter 600, 16 px) y una línea fina de lado a lado entre partes.
- En un modal chico sin títulos (Registrar movimiento), las partes se separan solo con la línea.
- La cabecera, el cuerpo y el pie son los del molde.

## Sin cajas dentro de cajas

- **Canchas**: las dos preguntas del precio y el campo del precio dejan de ir en una caja con borde; van como campos sueltos dentro del bloque "Precio del turno". El error del precio va debajo de su campo.
- **Horarios**: "Todos los días", "Días con otro horario" y "Días cerrados" son tres bloques; los siete días van en renglones separados por una línea fina, sin una caja por día.
- **Nuevo turno fijo**: los bloques pierden el ícono, la línea del encabezado y los rótulos en mayúscula; el resumen es su propia tarjeta y la nota gris pasa a ser texto de ayuda.
- **Reservas y seña**: "Así lo ve el jugador" queda como su propia tarjeta, al lado de las otras.
- **Una nota gris en un recuadro** que solo explica pasa a texto de ayuda. Lo que avisa algo sigue siendo un aviso (`Notice`).

## Cómo quedó en el código

- Piezas comunes en `src/components/ui/form-field.tsx`: `FormField` (rótulo, campo, ayuda o error), `FormQuestion` (pregunta con opciones, `fieldset` + `legend`), `FormSection` (la tarjeta de un tema en una página), `ModalSection` (una parte de un modal) y `FIELD_BOX` (la caja blanca de desplegables y fechas).
- Lo que se apartó de las fotos, y por qué:
  - **Horarios**: el botón "Guardar horarios" va en su tarjeta debajo de "Días con otro horario" y antes de "Días cerrados", porque un día cerrado se guarda solo con su "Agregar". "Días con otro horario" sigue plegado cuando no hay ningún día distinto (como antes).
  - **Registrar movimiento**: en la compu, dos columnas separadas por una línea vertical; en una sola el monto quedaba debajo del pliegue. En el teléfono, apilado con la línea horizontal. La descripción es obligatoria (no dice "(opcional)").
  - **Editar el fijo**: "Día, horario y cancha" sigue plegado si no se mueve nada; el título de la parte es lo que se toca para abrirlo.
- Lo que heredan otras pantallas: el `DatePicker` pasó a la caja blanca de 44/40 px en todo el panel (también Torneos e Importar fijos).
