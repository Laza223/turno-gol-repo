---
version: 1
slug: "src-app-home"
primary_target: "src/app/home"
related_targets: ["src/app/page.tsx"]
---

# Home (src/app/page.tsx y src/app/home/)

Modo: Persuade, con la sobriedad de Operate. El visitante es el futbolero que quiere jugar, casi siempre desde el celular, a veces ya con sesión. Su trabajo es buscar canchas por zona y reservar un turno sin llamar a nadie. El complejo tiene su página (`/para-complejos`): en la home le queda el link de la cabecera y el cierre de la página.

Mundo: portal de vidrio (DESIGN.md, Colors › Portal de vidrio), decisión del 2026-11-13 ([`docs/producto/diseno-y-textos.md`](../../docs/producto/diseno-y-textos.md)). La Previa (la home del 2026-10-20) se reemplazó por el vidrio el 2026-11-13: ya no hay `.landing-hero`, `PitchLines`, `.hero-accent-text` ni partículas. Referencia: el mockup `home.html` de [`docs/README.md`](../../docs/producto/diseno-y-textos.md) y la [dirección de diseño y movimiento](../../docs/producto/diseno-y-textos.md).

## Decisiones del dueño

**2026-09-27:** las reglas de "cerca tuyo" (solo complejos con reserva online, orden por perfil completo y distancia, radio de 5 a 40 km) quedaron sin pantalla. **Sigue vigente: no hay datos inventados.** La ventana de la home muestra complejos reales de la localidad y, si no hay para mostrar, no aparece.

**2026-10-29 (la puerta del complejo en el celu):** el dueño de un complejo tiene que encontrar su puerta desde el celular. Hoy: "Para complejos" va en la cabecera de la home (también en el celu) y "Sumá tu complejo" en el pie; la línea de texto aparte bajo `sm` ya no está. En `/ingresar`, "Entrar a mi panel" (`/login`) y "Registrar mi complejo" (`/register`).

**Portal de vidrio (2026-11-13), con el hero rediseñado el 2026-12-17:**
- **Titular: "¿Dónde jugamos?"** ("jugamos?" en verde), con la bajada "Mirá los horarios libres y reservá sin comisión.". Reemplaza a "Tu cancha, a un toque.".
- **El hero lleva foto de fondo:** `public/home-pitch.webp` en claro y `public/home-night.webp` en oscuro (`Hero.tsx`). `HeroBackdrop` y sus fotos CC0 quedaron para el ingreso del jugador.
- **Buscador de vidrio:** dos campos, "Zona" y "Cancha", y "Buscar canchas". La cancha se elige de Fútbol 4 a Fútbol 11, de a varias, en una hoja. La localidad sale de la zona guardada o, si no hay, de la IP, y se cambia en otra hoja.

## Qué tiene la página, en orden

1. **El cromo del portal.** La cabecera `overlay` de `PortalHeader` (píldora de vidrio flotante sobre el hero en la compu), el pie y la barra de abajo del celu, que se ve también sin sesión (Canchas, Rival con el flag, Reservas, Cuenta). La home vive en la raíz de `app/` y arma su propio cromo en `src/app/page.tsx`, con `data-portal-glass` y `PortalMotionProvider`. Hay un solo `<main id="main-content">` y un solo skip link.
2. **El hero** (`Hero.tsx`): la foto de fondo (es el LCP, `fetchPriority="high"`), h1 "¿Dónde jugamos?", bajada, el buscador (`HeroSearch` / `HomeSearch`, con las hojas de `SearchSheets.tsx`), la fila de "Adiviná el jugador del día" pegada debajo (`DailyGameLink`, neutra y sin verde; dueño, 2026-12-23) y la ventana de complejos (`ComplexWindow`, "Canchas de hoy" con "Ver todas": hasta 2 tarjetas en el celu y 3 más ancho, con sus horarios libres de hoy). Vidrio real: el buscador; el resto va pintado.
3. **"Reservás en una pantalla"** (`ReservaDibujo`): la escena del complejo con la cancha del turno encendida y marcada, y debajo la pantalla de la reserva dibujada entera (los siete días, las ocho horas con las 21:00 elegida y el botón "Reservar").
4. **Rival** (`RivalSection`), solo con el flag `rival`: la misma cancha con nueve jugando y el lugar que falta, en Marino eléctrico.
5. **El cierre para complejos** (`ClosingCta`): el mismo barrio con una cancha apagada y el cartel "¿Y tu cancha?".
6. **El pie.**

**El hilo (2026-12-18).** Los tres bloques de abajo del hero son el mismo lugar y el mismo partido —hoy a las 21 en el "Complejo del Parque"—, visto desde arriba: primero se consigue la cancha, después el que falta, y al final queda una cancha apagada que es la del dueño que todavía no está. Cada escena son dos renders 3D horneados a WebP (apagada y encendida, o de día y de noche) con dos recortes, celular y compu (`src/app/home/Escena.tsx`, `public/home/`): el recorte de cada archivo coincide con la relación del hueco donde entra, así el SVG que marca la cancha cae justo. Nada de esto sale de la base: lleva la etiqueta "Ejemplo".

Tipografía: Archivo, titulares en 700 con `font-stretch: 104%`. Los anchos de línea de la home van en `em` (el `ch` de Archivo con `next/font` mide un 6 % más que en el mockup).

## Movimiento (dirección §4.5)

La foto está visible desde el primer cuadro y se asienta de escala 1,06 a 1; el titular entra por línea sin arrancar con opacidad cero; "jugamos?" florece una vez; bajada, buscador y ventana suben escalonados; a los 900 ms un reflejo cruza la tarjeta del buscador (una vez por visita). Volviendo a la home por navegación interna la entrada no se repite (`HomeEntry`). Decidido en F9: brillo que sigue al puntero en el borde del buscador (solo compu) y grano sobre el vidrio real. Con "reducir movimiento", todo aparece directo.

Abajo del hero (2026-12-18), atado al scroll y sin JavaScript (`animation-timeline: view()` dentro de `@media (prefers-reduced-motion: no-preference)`): la cancha del turno se enciende y aparece su chapa; en Rival, el lugar que falta aparece y las diez rayitas se llenan una por una; en la compu, además, la escena de la reserva se acerca de 1,09 a 1 mientras pasa (la marca lleva la misma animación para no despegarse). En el celular no hay `sticky` ni acercamiento: el bloque se lee quieto. Sin soporte, sin JavaScript o con "reducir movimiento", todo se ve en su estado final.

## Contratos que se conservan o cambian a propósito

**Se conservan:**
- el form "Buscar canchas de fútbol" y su salida a `/explorar?…`;
- "Ingresar" → `/ingresar?next=%2F`;
- el link "Para complejos";
- el JSON-LD (Organization, WebSite y SoftwareApplication) y la metadata;
- la ISR (`revalidate = 300`, sin `headers()` ni `cookies()` en el server): la localidad por IP la pide el cliente (`/api/public/zona`);
- el piso de 16 px en los campos;
- `formatsLabel` (`src/lib/formats-label.ts`), que usan también la ficha y `/explorar`.

**Cambiaron a propósito (2026-12-18):** el dibujo de "Reservás en una pantalla" (era una lista de complejos con fotos y una pantalla recortada; la foto `public/bg-how-it-works.webp`, con marcas de terceros, salió de la home), el tablón de cuatro partidos de ejemplo de Rival (ahora es una escena con un solo partido) y el cierre, que pasó de una tarjeta de vidrio a la escena del barrio. La hora elegida del dibujo pasó de 20:00 a 21:00 para que sea el mismo partido que el de Rival. Textos nuevos: la chapa "Cancha 2 · 21:00" y el cartel "¿Y tu cancha?".

**Cambiaron a propósito (2026-12-17):** el h1, el buscador (Zona y Cancha, sin Día ni Hora) y las stories de la home.

**Un gasto a tener en cuenta:** los `/api/public/*` comparten el balde `publicAvailability` (30 pedidos por minuto por IP), salvo `story` y `geo/*`, que tienen el suyo. La ventana pide la búsqueda y los horarios solo de las tarjetas que entran a ese ancho: 3 pedidos en el celu y 4 más ancho, más `/api/public/zona` si no hay zona guardada.

## Fuera de alcance

- "Tu próximo turno" y "Repetir" en la home: la barra de abajo ya deja "Reservas" a un toque.
- Videos de dueños y tira de logos: solo con material real.
- "Cerca tuyo" (orden por distancia y radio): sin pantalla. `src/app/home/nearby.ts` solo elige los complejos de la ventana (con reserva online, primero los que tienen foto) y sus próximos horarios libres.
