---
version: 1
slug: "src-app-admin-grilla"
primary_target: "src/app/(admin)/grilla"
related_targets: ["src/lib/story-image"]
---

# Grilla de turnos y Placa para historias (src/app/(admin)/grilla)

Spec visual vigente de la pantalla. Vivía en DESIGN.md › Components y se movió acá el 2026-10-29 sin cambios de contenido, para que DESIGN.md quede con lo que comparten todas las pantallas (tokens, reglas y componentes compartidos), que sigue mandando sobre esto. Esta pantalla todavía no tiene brief de `shape`.

## Grilla de turnos

La pieza propia del panel (`BookingCard` + `gridMoneyVisual` en `slot-visual.ts`). Variante "Entra entera", elegida por el dueño el 2026-09-25 (`docs/producto/reservas-y-grilla.md`).

- **Entra entera:** a 1280×650 entran 12 canchas sin scroll horizontal (columnas de 4,75rem mínimo desde `lg`, 3rem en el teléfono) y las horas estiran la fila hasta llenar el alto (`minmax(3.5rem, 1fr)`). La mañana sin turnos se pliega en una línea: "09:00–17:00 · Sin turnos · Mostrar". Si igual hay scroll horizontal (teléfono con más de 6 canchas, escritorio angosto), un degradé en el borde derecho y la pastilla "N canchas →" avisan que hay más.
- **Turno:** bloque de esquina de 6 px sobre `card`, con el **borde izquierdo de 3 px** y el tinte de su tono. **El color es de la plata**, como en Hoy: rojo "No cobrado" lo que ya terminó con saldo (por `ends_at`, esté `confirmed` o `completed`; nunca "deuda"), verde "Pagado", ámbar "Esperando seña". Lo que todavía no se jugó va neutro (`bg-secondary`, borde `slate`) con el monto en gris; ausente, sin cargo y bloqueo también (el bloqueo, rayado). El contenido responde al ancho de la celda con container queries: nombre en una o dos líneas (12 px, 14 px en celdas anchas), "Evento · N h" si entra, monto corto o "Falta $ X".
- **Ahora:** la línea roja pasa por debajo de las tarjetas (no tacha nombres) y la hora actual va en negrita con un punto rojo.
- **Libre:** solo las líneas de la grilla y un `+` tenue en lo que todavía no pasó. La reserva que entra por Realtime pulsa una vez (600 ms) y queda con anillo y el rótulo "Nuevo" hasta que la abren (2026-12-06).
- **Encabezado:** la fecha centrada en la barra superior, "‹ Viernes 25 de septiembre · Hoy · calendario ›" (corta debajo de `xl`); tocarla abre la semana y un selector de fecha, y fuera de hoy aparece "Hoy" para volver. A la derecha, el chip rojo "N sin cobrar · $ X": cuenta solo lo jugado, igual que la celda y que Hoy; mirando esta noche abre el cobro de varios, y en otro día, al encenderse pone un anillo (2 px rojo) sobre esos turnos. Debajo de `lg`, la fecha sube a la barra de arriba y el chip pasa a una tira fina con "Saldar varios".

## Placa para historias (turnos libres del día)

Una imagen 9:16 (1080×1920, PNG) que el dueño sube a una historia de Instagram o a un estado de WhatsApp. Sale del botón de compartir de la barra de la Grilla (un ícono, en el teléfono arriba; desde Hoy se llega por la tarjeta de turnos libres, ver `src-app-admin-dashboard.md`), solo si la ficha del complejo muestra horarios, y la dibuja `GET /api/public/story` (`src/lib/story-image/`). Lo hacían a mano con ChatGPT; acá sale con los datos reales. No es una pantalla del panel: es una pieza de marketing con su propio mundo visual, sin importar el tema del panel.

- **Tres diseños** (2026-12-14, `?design=`), cada uno con su fondo en `public/story-art/`: "Noche de cancha" (foto oscura), "¿Sale fulbito?" (arte retro en crema y azul) y "La entrada" (un ticket sobre camiseta verde; es el que sale por defecto). El titular grande viene dentro del fondo.
- **Datos que se dibujan:** el nombre del complejo y su logo (si carga), el día y hasta cuatro horarios, cada uno con "N canchas". Con más de cuatro se muestran los primeros y una línea "y N horarios más": la tipografía **no se achica** para meterlos todos. El dueño puede **elegir cuáles** (hasta 4, `?hours=20:00,21:00`) en el diálogo: sin tocar nada salen los primeros 4; con horas elegidas salen solo esas. Archivo 900 itálica y Inter 600.
- **Llamado y URL:** "RESERVÁ TU CANCHA" ("MIRÁ LOS HORARIOS" si el complejo no toma reservas online) y la URL real del portal, sin esquema. La marca de TurnoGol va chica al pie: el logo en "Noche de cancha" y la palabra "TURNOGOL" en "La entrada"; "¿Sale fulbito?" no la lleva.
- **Márgenes:** la interfaz de Instagram tapa arriba y abajo; en "Noche de cancha" y "¿Sale fulbito?" el nombre arranca a 250 px, en "La entrada" va arriba de todo del ticket.
- **Ni hora de actualización ni WhatsApp:** el pedido del dueño los sacó. Nada que no venga de los datos del complejo, fuera del arte del fondo y la marca.
- **Diálogo** ("Turnos libres para tu historia"): chips de día (hasta 6 días después de hoy, menos si el complejo toma reservas con menos anticipación), selector de diseño, horas, "Compartir imagen" o "Descargar imagen" y "Copiar" para el link.
- **Excepción a "nada de hex inline":** satori (el motor de `next/og`) no lee variables CSS ni tokens de Tailwind, así que los colores de la placa van escritos en `plate.tsx`. Si cambia un token de marca, hay que cambiarlo ahí también.
- **El enlace dibujado no se toca:** por eso el diálogo ofrece "Copiar link" aparte (para el sticker "Link" de Instagram o el mensaje de WhatsApp).
