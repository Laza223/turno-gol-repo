---
version: 1
slug: "src-app-player"
primary_target: "src/app/(player)"
related_targets: []
---

# Mis reservas y Cuenta del jugador (src/app/(player)/)

Modo: Operate. Visitante: el jugador que ya reservó. Entra por la barra de abajo ("Reservas", "Cuenta"), por el menú de cuenta o por el link de un mail, casi siempre desde el celular. Trabajo, de más a menos frecuente: saber cuándo y dónde juega, avisarle al grupo, llegar, reservar de nuevo, cancelar si no van; y, cada tanto, corregir sus datos, volver a un favorito o salir.

Mundo: portal de vidrio (DESIGN.md, Colors › Portal de vidrio), F6 de la decisión del 2026-11-13 ([`docs/producto/diseno-y-textos.md`](../../docs/producto/diseno-y-textos.md)). La Previa (R5 de 2026-10-20: `PlayerHeroBand` con resplandor y grilla, titulares en negra itálica con `.hero-accent-text`, píldoras y tarjetas `rounded-2xl`) se reemplazó por el vidrio el 2026-11-13; esas piezas ya no se usan. Se conserva toda la lógica y los flujos del brief de 2026-10-17 (abajo). El grupo marca `data-portal-fields` en `(player)/layout.tsx`: sube `--input` y `--ring` para que el borde de un control y el foco de las primitivas compartidas (diálogos) lleguen a 3:1.

## Decisiones del dueño (2026-10-17)

- **Cuenta es una sola página** en `/configuracion`: tus datos, favoritos, actividad, tema, salir, descargar tus datos y eliminar la cuenta. `/perfil` (con o sin `?tab=`) redirige ahí y lleva al bloque que corresponde.
- **Sin los interruptores de avisos.** No controlan ningún envío y el jugador no tiene push. En su lugar va una línea que dice qué mails llegan siempre (confirmación, cancelación, cambios de horario y vencimiento de la seña). Las columnas `notify_email` y `notify_push` quedan en la base sin tocar.
- **Apellido opcional** en tus datos, como en la reserva (el alta ya no pide apellido).

## Mis reservas (`/mis-reservas`)

- **La próxima, primero.** En Próximos, el orden va de la más cercana a la más lejana. La próxima (la primera confirmada que no terminó) se lee sola: "Hoy", "Mañana" o el día, la hora, la cancha con su formato, el complejo y la dirección. Historial sigue de la más nueva a la más vieja.
- **Cada tarjeta confirmada se puede abrir.** Lleva a `/reserva/{id}/exito`, donde están "Avisarle al grupo" y "Cómo llegar". En la tarjeta de la próxima, los dos van también a un toque, y con el flag `rival` se suma "Armar el partido" (si la fecha está en la ventana de RIVAL), aparte y con una línea que dice qué hace. Una confirmada, una esperando seña o un ausente suman "Escribir al complejo" (o "Llamar al complejo") si hay con qué. Cancelar sigue en la tarjeta, sin cambiar sus textos fijados.
- **La seña se ve.** Con seña pagada dice "Seña pagada $ X" y lo que falta. Sin seña, "Se paga en el complejo". "Esperando seña" explica que falta la seña y que, si no se paga a tiempo, el turno se libera, y ofrece "Pagar la seña" mientras se pueda. Con precios ocultos no aparece ningún monto, salvo la seña propia y la devolución.
- **Estados que dicen qué pasó.** Una reserva cancelada dice quién la canceló. Un ausente dice qué significa, sin alarma. Una vencida dice que no se pagó a tiempo. "Reservar de nuevo" vuelve a la página del complejo en ese día y formato, en las jugadas, las canceladas, las vencidas y las ausentes. Los tonos salen de `status-visual.ts`, no del mockup: "Jugada" en verde y "Cancelada" apagada ("al jugador no se le grita"); ninguna etiqueta lleva ámbar.
- **Un turno que ya terminó** no ofrece "Cancelar" y va al final de Próximos; uno en juego después de medianoche sigue en Próximos. "Hoy" y "Mañana" salen del día del calendario, no del operativo.
- **El turno se lee "vie 13 mar · 18:00 a 19:00".** La hora va "18:00 a 19:00", como en `/exito`.
- **Próximos e Historial son links** (`<nav aria-label="Tus reservas">` de dos links con `aria-current`, `.pa-seg`): viven en la URL (`?tab=historial&pagina=N`), no es el `SegmentedControl` de radios. La píldora se desliza con `--i`.
- **Cargando y error propios.** Un `loading.tsx` con esqueletos de vidrio (`Skeleton variant="glass"`) del mismo ritmo que la lista. El error dice qué pantalla no cargó: el `error.tsx` del grupo no puede decir "reservas" en Cuenta.
- **Cancelar** es una hoja (`GlassConfirmSheet`, con `CancelReasonPicker look="glass"` y los motivos reales). El diálogo de la grilla y el detalle de la reserva del panel conservan el `look="panel"`.

## Cuenta (`/configuracion`)

Vista "Nocturna" (2026-12): portada con foto de noche (foto o iniciales, nombre, zona y el lápiz de "Editar perfil") y tres pestañas. La página es plana, sin vidrio (las hojas sí lo usan), en el azul oscuro de la home, Precios y el pie (decisión del dueño, 2026-12-23): sin luces verdes de fondo, portada y pestañas sobre `#020617` en los dos temas, fondo slate claro o `#020617`, y el verde solo en los acentos (pestaña elegida, "Ver todas", foco) y en el ticket del turno. En el celular la portada reemplaza la cabecera del portal y, solo en esta pantalla, la barra de abajo va plana.

1. **Resumen:** "Próxima reserva" (la que sigue o la que se está jugando) como un ticket que lleva a ella en Mis reservas. El turno confirmado es la tarjeta verde menta con texto oscuro, igual en claro y en oscuro (decisión del dueño, 2026-12-23); "Esperando seña", sin el fondo verde, con borde punteado y "Todavía no está confirmada". Sin reservas, "Buscar cancha". Debajo, "Tu actividad": partidos jugados, complejos y racha, sin puntajes ni rankings.
2. **Favoritos:** los complejos guardados, cada uno a un toque de su página. Si no hay, una salida a Explorar.
3. **Ajustes:** "Editar perfil" (nombre, apellido, teléfono y zona; el email no se edita), "Foto de Rival" y "Avisos de partidos" (con el flag `rival`), "Privacidad y cuenta" (descargar mis datos y, en un link sobrio, eliminar la cuenta) y "Salir". Cada uno abre una hoja.

El tema (Claro u Oscuro) va en el botón de arriba a la derecha, no en la lista. Anclas: `#tus-datos`, `#foto`, `#avisos-de-partidos`, `#tema` y `#mis-datos` abren su hoja; `#favoritos` y `#actividad` eligen la pestaña.

## Eliminar la cuenta (`/eliminar-cuenta`)

- Una sola explicación de qué se borra y qué queda, en palabras simples: reservas y pagos quedan sin tu nombre para el complejo. La ley se nombra una sola vez, al pie de esa explicación.
- Si hay reservas confirmadas por jugar, avisa cuántas y ofrece verlas antes (aviso en `--portal-warn`).
- "Descargar mis datos" está ahí mismo.
- El confirmar es `GlassConfirmSheet` con `phraseMatch="email"`: compara el email sin distinguir mayúsculas ni espacios en los bordes y con `autoCapitalize="none"`. El botón destructivo es `pill-danger`.
- Ninguna insignia o aviso lleva ámbar para algo que no sea escasez; el rojo es solo de lo irreversible.

## Contratos que se conservan o cambian a propósito

- h1 "Mis reservas", cada reserva como `<li>` dentro de `main` y los textos exactos de badges, botones y diálogos que fijan los e2e y los unit. Si alguno cambia, se cambia en el mismo PR.
- Las URLs `/mis-reservas`, `?tab=historial`, `?pagina=`, `/configuracion` y `/eliminar-cuenta`. `/perfil` redirige.
- `theme-toggle.spec.ts` encuentra "Claro" y "Oscuro" en `/configuracion#tema`.

## Fuera de alcance

Posición, nivel y el perfil de RIVAL (acá solo se carga "Foto de Rival"). Cambios de schema. El export en JSON (su formato es de ARCO): solo cambia su texto. La lógica de cancelar, reseñas, seña y MercadoPago. Al eliminar la cuenta ya se borra también el usuario de Supabase Auth; los bloqueos de complejos (`tenant_player_bans`) se borran con la baja.

## Spec visual

Lo que comparte todo el portal (vidrio, tokens, piezas, movimiento) está en DESIGN.md › Portal de vidrio.

- **Estructura común (Mis reservas y Eliminar la cuenta):** columna angosta sobre `portal-ambient` (`.pa-col`), titular `rv-h1` (Archivo 700, `font-stretch: 104%`), secciones `rv-h2`, tarjetas `glass-painted` que entran con `rv-rise` y esqueletos de vidrio. Las tarjetas y paneles son pintados, no desenfocados: se repiten en una lista.
- **Mis reservas:** `.pa-bk` por reserva; la próxima confirmada se destaca y es la única con "Avisarle al grupo" y "Cómo llegar". Acciones secundarias en píldora de 44 px sin relleno de acción ("Dejar reseña", "Reservar de nuevo": The Quiet Ghost Rule); "Cancelar" con contorno rojo e ícono. Vacío con `.rv-empty`; paginador compartido (`Pager`). Al cancelar, la tarjeta se cierra y las de abajo suben (`ViewTransition` `portal-cerrar` / `portal-mover`).
- **Mi cuenta:** portada, pestañas y filas (estilos en `configuracion/account.css`); la edición va en `GlassSheetContent`.
- **Errores (`(player)/error.tsx`, `mis-reservas/error.tsx`):** `PortalResult` rojo con "Reintentar" y la salida del grupo; con `digest`, el código de referencia. Reportan a Sentry.
