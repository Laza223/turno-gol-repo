---
version: 1
slug: "src-app-business-para-complejos"
primary_target: "src/app/(business)/para-complejos"
related_targets: ["src/components/site/BusinessHeader.tsx","src/components/site/BusinessFooter.tsx"]
---

# /para-complejos (src/app/(business)/para-complejos)

Modo: Persuade. Visitante: el dueño (o el encargado) de un complejo de 1 a 4 canchas que llega desde un aviso o un WhatsApp, casi siempre en el celular. Trabajo: entender que no pierde ningún turno, que sus fijos se cargan y empezar la prueba, escribir por WhatsApp o mandárselo al dueño.

Mundo de `/para-complejos`: **la cancha pintada** (elegida por el dueño el 2026-12-17 entre tres direcciones). La página entera es una cancha de fútbol vista desde arriba que se recorre de arco a arco: pasto, líneas de cal y títulos pintados con cal. Encima siguen las piezas de vidrio pintado, los botones y los tokens del portal.

Mundo del resto de la sección: portal de vidrio (DESIGN.md, Colors › Portal de vidrio), F8 de la decisión del 2026-11-13 ([`docs/producto/diseno-y-textos.md`](../../docs/producto/diseno-y-textos.md)). **Ya no es la versión siempre oscura de La Previa** (`.dark-surface`, `.card-premium`, `.mockup-card`, `.hero-glow-blob`, Archivo 900 itálica): la página sigue el tema del visitante, claro u oscuro. `(business)/layout.tsx` pone `data-portal-glass` y `portal-ambient`, sin barra de abajo (son páginas para el dueño, no para el jugador). La misma piel cubre `/precios`, el blog, las comparativas, los legales (`ArticleShell`) y `/r/[code]`.

## Decisiones del dueño

**2026-09-27 (posicionamiento, vigente):** el red team §11.2: tu complejo con página propia; contra la reserva de palabra. Nunca "te traemos jugadores" ni "siempre lleno". Decision doc: `docs/README.md`. Menos brillo, más producto: el peso en fragmentos reales del producto. Claims solo verificados (seña a la cuenta MP del complejo, 6 minutos para pagar la seña, `NO_SHOW_CONSEQUENCES`, soporte del founder por WhatsApp; los avisos nocturnos a las 8 al staff no están construidos, así que no se afirman); los textos de venta pasan por la skill `turnogol-copy`, que prohíbe "sin tarjeta" en el copy.

**2026-11-16 (F8, decisiones de Lazar):**
- (Superada en `/para-complejos` el 2026-12-17: el hero es el área de la cancha, sin `HeroBackdrop`.) El hero es el del mockup: `HeroBackdrop` y texto centrado. Se borraron el celular animado (`NochePhone`) y la grilla real (`GridFragment`).
- "Así se ve tu noche" pasa a ser la agenda dibujada del mockup, con el título **"Así se ve la noche de tu complejo."** (la dirección §4.5 lo decía de otra forma: se corrigió).
- La cabecera de complejos es la píldora de vidrio (`.portal-top*`) con los links del dueño (Funciones, Precios, TurnoGol Cam, Blog), "Ingresar" (o "Ir a mi panel") y "Probar 30 días gratis" ("30 días gratis" en el celu). En el celu, el tema va adentro del menú (`BusinessHeader`).

**2026-12-17 (la cancha pintada):**
- Una sola idea: la página es la cancha. Cada bloque ocupa una parte (área, mitad apagada, mitad prendida, círculo central, pizarra) y la pelota sale del punto del penal y termina adentro del arco.
- **Prendida = se juega; apagada = turno perdido.** La luz nunca es adorno: marca eso.
- En claro es una cancha de día, con el texto claro sobre el pasto igual que en oscuro. Los paneles de vidrio siguen el tema.
- Los textos y el orden no cambiaron.

## Qué tiene la página, en orden

Los textos se reescribieron el 2026-12-17 para vender: son la referencia de cómo habla TurnoGol cuando vende.

1. **Hero** (`.pc-hero`): el arco detrás de la cabecera, el área y la pelota en el punto del penal. "Hecho solo para complejos de fútbol", el h1 "Juegan en la cancha que contesta primero." (la segunda línea en verde, pintado con cal), la bajada, los CTA (`pill` verde y `pill-glass`) y una línea con la prueba.
2. **"Ese turno era tuyo."** (`TurnoPerdido`): el mismo turno con dos finales. Hoy, en la mitad apagada, Nico escribe a las 19:10 y a las 19:45 ya consiguió en otra; con TurnoGol reserva solo a las 23:40, entra la reserva y la mitad de la cancha se prende por tramos.
3. **Un dueño que pensaba lo mismo** (`PensabaLoMismo`): el titular es la prueba, sin tarjeta alrededor, y nueve palitos de cal, uno por reserva.
4. **"Sí, los fijos se cargan."** (`Fijos`): cuatro martes de ejemplo, uno por canchita, y "Mandar la foto" del cuaderno por WhatsApp.
5. **"Tu WhatsApp sigue igual."** (`WhatsappIgual`): tres jugadas dibujadas con cal que llegan al turno, la última con la etiqueta "Extra".
6. **RIVAL** (`RivalParaComplejos`): la pizarra con las chapitas, el décimo que entra y la cronología del ejemplo, sin link a los partidos abiertos.
7. **TurnoGol Cam** (`Cam`): la foto del partido de borde a borde, siempre con "Próximamente".
8. **"Tu equipo labura. Vos mirás desde tu casa."** (`Noche`, `#features`): la agenda dibujada (`AgendaFragment`) y las pastillas.
9. **Precio** (`Precio`): números pintados, de 1 a 4 canchas, siempre desde `courtCountListPricesCents()`.
10. **"Mandáselo al dueño"** (`MandaseloAlDueno`): WhatsApp sin número y con el mensaje escrito.
11. **Preguntas** (`Preguntas`, `<details>`), **cierre** (`.pc-end`, el otro arco y el gol) y **`BusinessFooter`**. Acá el pie cambia de piel (pedido del dueño del 2026-12-17): es el pasto de atrás del arco, con TURNOGOL pintado con cal como la publicidad de las canchas. Mismos links; solo CSS en `para-complejos.css`, el resto del sitio conserva el suyo.

El vidrio pintado (`glass-painted`) queda para lo que es producto; el resto va directo sobre el pasto. Textos visibles en español rioplatense, voz de empresa.

## Movimiento

Todo vive en `para-complejos.css`, bajo `prefers-reduced-motion: no-preference` y `scripting: enabled`, y arranca con el `[data-revealed]` de `Reveal`. Solo `transform` y `opacity`, una vez, sin tocar el scroll. El estado quieto es el final (salvo RIVAL, que se queda en "Falta 1" para que se entienda): con "reducir movimiento" o sin JavaScript se lee todo.

- Los avisos entran uno tras otro (`pc-notice`), la mitad de la cancha se prende (`pc-lights`), se tacha el martes que faltó (`pc-gone`), entra el décimo jugador (`pc-sub`) y la pelota termina en el arco (`pc-shot`).
- **Nada de `:has()` para enlazar la animación con la foto:** recalculaba la página entera en cada cuadro al bajar. Se enlaza con `~`, por eso la foto va después del aviso en el HTML.

Las celdas de la agenda se encienden por fila y la celda "Sin cobrar" late una vez en rojo y queda. En planes, la píldora de Mensual y Anual se desliza y los precios cambian por reemplazo. Decidido en F9: brillo que sigue al puntero en las tarjetas de planes (solo compu).

## La cal y las imágenes

- **Líneas:** imágenes ya dibujadas en `para-complejos/cal/`. **Títulos:** texto de verdad con el filtro `#pc-chalk` (`Chalk.tsx`, clase `.pc-chalk`). Los ruidos del filtro también son imágenes: generarlos con `feTurbulence` le costaba casi 3 segundos de placa de video a la primera visita.
- **Procedencia:** el pasto, las dos vistas de media cancha y la pizarra salen de `public/home-pitch.webp`, que ya era de TurnoGol. Las líneas, el arco, los círculos, las jugadas, los palitos, la canchita, la pelota y los dos ruidos se dibujaron para esta página. La foto del partido es la de `/cam`. No hay fotos de terceros.

## Direction contract (`/para-complejos`, 2026-12-17)

Dirección elegida por el dueño entre tres, viendo imágenes. No llevarla de vuelta al vidrio sobre `portal-ambient`.

THESIS: Un complejo es una cancha, y la página también. Prendida es que se juega; apagada, un turno perdido. Rechaza la pila de tarjetas iguales.
OWN-WORLD: Pasto visto desde arriba, líneas y títulos de cal (Archivo 900 con `#pc-chalk`), un solo verde de acción. El vidrio pintado queda para lo que es producto: avisos, agenda y preguntas. Los ejemplos van rotulados (`ExampleTag`).
FIRST VIEWPORT: En 390, el arco detrás de la cabecera, el título de cal, los dos botones y la pelota en el punto del penal.
FORM: De arco a arco, sin secuestrar el scroll. La pelota sale del penal y termina en gol; atrás de ese arco, el pie.
STORY: El dueño ve el turno que perdió, ve la misma hora con TurnoGol, entiende que sus fijos y su WhatsApp siguen, y toca "Probar 30 días gratis" o escribe por WhatsApp.
FINISH: sin revisión ni documentación no está terminado; todo raster que se publica lleva su procedencia.

## Planes (`/precios`) y artículos

`/precios` (rediseñada el 2026-12-16, con paleta propia en `precios.css`) tiene el selector de canchas (`PlanSelector`; si no hay precio o el catálogo pide cotización, "Consultá el precio para tu complejo"), seis beneficios incluidos, siete preguntas (la de ausencias con la calculadora) y el cierre. Los precios salen del catálogo activo (`plans` + `catalogPricing`, `src/modules/billing/pricing.ts`), nunca escritos a mano. En el blog el h1 sigue siendo "Blog", la bajada es la descripción de la metadata y las tarjetas van sin foto. El 404 (`NotFoundView`) conserva su texto y una sola salida; hay un `not-found.tsx` en `(public)` y otro en `(business)` que montan solo `NotFoundView`, para que el cromo no salga dos veces. Referidos, reactivar, `/suspended` y la pausa del complejo no tienen mockup: van con `PortalResult`, `.bz-*` y `glass-painted`.

## Fuera

El panel, el alta (`/onboarding` y `/register`) y los precios, la seña por defecto y las reglas de cancelación (decisión escrita del dueño).
