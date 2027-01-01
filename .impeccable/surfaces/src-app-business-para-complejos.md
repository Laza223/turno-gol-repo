---
version: 2
slug: "src-app-business-para-complejos"
primary_target: "src/app/(business)/para-complejos"
related_targets:
  - "src/app/(business)/_components"
  - "src/components/site/BusinessHeader.tsx"
  - "src/components/site/BusinessFooter.tsx"
---

# /para-complejos (src/app/(business)/para-complejos)

Modo: Persuade y convierte a alta asistida por WhatsApp. Visitante: dueño (o encargado) de un complejo de fútbol de 1 a 4 canchas que llega desde Instagram (`?o=ig`) o búsqueda, principalmente en el celular.

## Dirección visual vigente

Conserva **"La cancha pintada"** (2026-12-17): pasto visto desde arriba, líneas y títulos de cal, arco y pelota del punto penal al gol, con piezas de producto en vidrio pintado (`.glass-painted`).

Sobre esa dirección se suman (2026-12-27):
- **Demo interactiva opcional de 10 segundos (`#demo`)** en tarjeta `.glass-painted`: dos pestañas ("Cómo reserva tu cliente" en 3 toques con el fijo bloqueado y "Cómo lo ves vos" con grilla y cobro de un turno en rojo).
- **Audios reales del dueño** (`public/audios/dueno/reserva.mp3` y `caja.mp3`) integrados en `PensabaLoMismo`.
- **Desplegable inferior / modal de pre-alta (`LeadWhatsappModal`)** desde todos los botones "Probar 30 días gratis": elige canchas (con precio en vivo), sistema actual y nombre opcional, guarda en `lead_inquiries` (`/api/public/leads`, visible en `/super-admin/interesados`) y abre WhatsApp con el mensaje nutrido.
- **Barra fija inferior en celular** al pasar el Hero.
