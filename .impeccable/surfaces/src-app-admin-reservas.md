---
version: 1
slug: "src-app-admin-reservas"
primary_target: "src/app/(admin)/reservas"
related_targets: []
---

# Agenda (src/app/(admin)/reservas)

Spec visual vigente de la pantalla. Vivía en DESIGN.md › Components y se movió acá el 2026-10-29 sin cambios de contenido, para que DESIGN.md quede con lo que comparten todas las pantallas (tokens, reglas y componentes compartidos), que sigue mandando sobre esto. Esta pantalla todavía no tiene brief de `shape`.

## Agenda

`/reservas`, que en pantalla se llama Agenda desde el 2026-09-25 (la URL no cambió). Es un buscador con la lista de turnos, para contestar el WhatsApp ("¿a qué hora tenía?", "cancelá lo mío"); no se cobra desde acá, cobrar es de Hoy.

- **Barra superior:** "Grilla | Agenda", el buscador (nombre, teléfono o nº de reserva), "Próximos | Pasados" y la cancha. Próximos y pasados se cortan por el instante de fin: lo que se está jugando es próximo; lo que terminó hoy ya es pasado.
- **Chips:** Todos · Esperando seña · Ausentes · Cancelados. Un chip de estado aparece solo si tiene turnos (o si es el elegido), con su cuenta. "Todos" no muestra cancelados ni expirados. El filtro de cancha aparece solo con más de una.
- **Lista:** una tarjeta por día, con el día de título pegajoso ("Hoy · viernes 25 de septiembre"). Cada renglón es un link al detalle con la flecha (tarjetas y listas, 2026-12-05): el nombre y "hora · cancha · tipo" a la izquierda; a la derecha el monto y UNA palabra de la plata ("Pagado", "No cobrado", "Falta cobrar", "Esperando seña", "Se juega"), con la franja del mismo color que la Grilla; si se está jugando y la palabra es de la plata ("Pagado"), "Se juega" va en verde en la línea gris. Lo que todavía no se jugó va sin franja y con el monto en gris; cancelado, expirado y ausente sin cargo, en gris y sin franja (el ausente no es deuda). Desde `lg`, columnas fijas (hora, cancha, nombre y teléfono, el chip neutro de tipo, la plata) con la misma franja.
