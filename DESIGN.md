---
name: TurnoGol
description: El sistema con el que un complejo de fútbol lleva su día (grilla, cobro, cantina y caja) y el portal de vidrio donde el jugador reserva.
colors:
  primary: 'hsl(163 94% 24%)'
  primary-foreground: 'hsl(0 0% 100%)'
  background: 'hsl(214 25% 91%)'
  foreground: 'hsl(224 71% 4%)'
  card: 'hsl(0 0% 100%)'
  secondary: 'hsl(214 32% 85%)'
  muted-foreground: 'hsl(215 20% 36%)'
  border: 'hsl(214 32% 83%)'
  ring: 'hsl(160 84% 39%)'
  success: 'hsl(142 72% 29%)'
  warning: 'hsl(32 95% 44%)'
  info: 'hsl(221 83% 53%)'
  destructive: 'hsl(0 72% 51%)'
  primary-dark: 'hsl(160 84% 39%)'
  primary-foreground-dark: 'hsl(224 71% 4%)'
  background-dark: 'hsl(224 71% 4%)'
  foreground-dark: 'hsl(210 40% 98%)'
  card-dark: 'hsl(222 33% 9%)'
  secondary-dark: 'hsl(217 33% 14%)'
  accent-dark: 'hsl(217 33% 17%)'
  muted-foreground-dark: 'hsl(215 20% 65%)'
  border-dark: 'hsl(217 33% 17%)'
  success-dark: 'hsl(142 70% 45%)'
  warning-dark: 'hsl(38 92% 50%)'
  info-dark: 'hsl(217 91% 60%)'
  brand-text: '#047857'
  brand-text-strong: '#065f46'
  brand-text-dark: '#34d399'
  brand-label-dark: '#6ee7b7'
  night-slab: '#020617'
  portal-bg: '#f3f6f3'
  portal-bg-dark: '#020617'
  portal-ink: '#0b1220'
  portal-ink-dark: '#f8fafc'
  portal-muted: '#2c3848'
  portal-muted-dark: '#d5dce6'
  portal-soft: '#4d5868'
  portal-soft-dark: '#b6c0cf'
  portal-green: '#04775b'
  portal-green-dark: '#34d399'
  portal-btn-a: '#058467'
  portal-btn-a-dark: '#43e0a3'
  portal-btn-b: '#046b52'
  portal-btn-b-dark: '#10b981'
  portal-on-green: '#ffffff'
  portal-on-green-dark: '#022c22'
  portal-slot-bg: '#e4f3ed'
  portal-slot-line: '#a3d3c1'
  portal-slot-ink: '#04674f'
  portal-slot-ink-dark: '#6ee7b7'
  portal-glass: 'rgb(255 255 255 / 0.82)'
  portal-glass-dark: 'rgb(255 255 255 / 0.14)'
  portal-glass-line: 'rgb(255 255 255 / 0.95)'
  portal-glass-line-dark: 'rgb(255 255 255 / 0.17)'
  portal-inner: 'rgb(255 255 255 / 0.74)'
  portal-inner-dark: 'rgb(255 255 255 / 0.07)'
  portal-warn: '#7c4a03'
  portal-warn-dark: '#fcd34d'
  portal-bad: '#a3122d'
  portal-bad-dark: '#fda4af'
typography:
  display:
    fontFamily: 'Archivo, ui-sans-serif, system-ui, sans-serif'
    fontSize: '28px'
    fontWeight: 800
    lineHeight: '36px'
    letterSpacing: '-0.01em'
  headline:
    fontFamily: 'Archivo, ui-sans-serif, system-ui, sans-serif'
    fontSize: '1.5rem'
    fontWeight: 700
    lineHeight: 1.333
    letterSpacing: '-0.025em'
  numeral:
    fontFamily: 'Archivo, ui-sans-serif, system-ui, sans-serif'
    fontSize: '1.875rem'
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: '-0.025em'
    fontFeature: 'tnum'
  title:
    fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif'
    fontSize: '1.125rem'
    fontWeight: 600
    lineHeight: 1
    letterSpacing: '-0.025em'
  body:
    fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif'
    fontSize: '0.875rem'
    fontWeight: 400
    lineHeight: 1.43
  label:
    fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif'
    fontSize: '0.875rem'
    fontWeight: 500
    lineHeight: 1.43
  caption:
    fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif'
    fontSize: '0.75rem'
    fontWeight: 500
    lineHeight: 1.333
  microlabel:
    fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif'
    fontSize: '0.75rem'
    fontWeight: 600
    lineHeight: 1
    letterSpacing: '0.06em'
  portal-title:
    fontFamily: 'Archivo, ui-sans-serif, system-ui, sans-serif'
    fontSize: '2.5rem'
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: '-0.035em'
  portal-body:
    fontFamily: 'Archivo, ui-sans-serif, system-ui, sans-serif'
    fontSize: '1rem'
    fontWeight: 400
    lineHeight: 1.5
  portal-label:
    fontFamily: 'Archivo, ui-sans-serif, system-ui, sans-serif'
    fontSize: '1rem'
    fontWeight: 600
    lineHeight: 1.5
  portal-hour:
    fontFamily: 'Archivo, ui-sans-serif, system-ui, sans-serif'
    fontSize: '1rem'
    fontWeight: 600
    lineHeight: '20px'
    fontFeature: 'tnum'
  portal-note:
    fontFamily: 'Archivo, ui-sans-serif, system-ui, sans-serif'
    fontSize: '13px'
    fontWeight: 400
    lineHeight: '16px'
rounded:
  sm: '4px'
  md: '6px'
  lg: '8px'
  xl: '12px'
  2xl: '16px'
  full: '9999px'
spacing:
  '1': '4px'
  '2': '8px'
  '3': '12px'
  '4': '16px'
  '5': '20px'
  '6': '24px'
  '8': '32px'
  '12': '48px'
components:
  button-primary:
    backgroundColor: '{colors.primary}'
    textColor: '{colors.primary-foreground}'
    typography: '{typography.label}'
    rounded: '{rounded.full}'
    padding: '0 16px'
    height: '48px'
  button-primary-hover:
    backgroundColor: 'hsl(163 94% 24% / 0.9)'
  button-outline:
    backgroundColor: '{colors.card}'
    textColor: '{colors.foreground}'
    typography: '{typography.label}'
    rounded: '{rounded.full}'
    padding: '0 16px'
    height: '48px'
  button-ghost:
    textColor: '{colors.foreground}'
    typography: '{typography.label}'
    rounded: '{rounded.full}'
    padding: '0 16px'
    height: '48px'
  button-destructive:
    backgroundColor: '{colors.card}'
    textColor: 'hsl(0 74% 42%)'
    typography: '{typography.label}'
    rounded: '{rounded.full}'
    padding: '0 16px'
    height: '48px'
  input:
    backgroundColor: '{colors.card}'
    textColor: '{colors.foreground}'
    typography: '{typography.body}'
    rounded: '{rounded.lg}'
    padding: '8px 14px'
    height: '40px'
  status-badge:
    typography: '{typography.caption}'
    rounded: '{rounded.full}'
    padding: '2px 8px'
  card-premium:
    backgroundColor: '{colors.card}'
    rounded: '{rounded.xl}'
    padding: '20px'
  nav-rail-item:
    textColor: '{colors.muted-foreground}'
    rounded: '10px'
    height: '52px'
    width: '60px'
  nav-rail-item-active:
    backgroundColor: 'hsl(163 94% 24% / 0.1)'
    textColor: '{colors.brand-text-strong}'
  dialog:
    backgroundColor: '{colors.card}'
    rounded: '{rounded.2xl}'
    padding: '20px'
  tooltip:
    backgroundColor: '{colors.foreground}'
    textColor: '{colors.background}'
    typography: '{typography.caption}'
    rounded: '{rounded.md}'
    padding: '6px 10px'
  nav-tab-active:
    textColor: '{colors.brand-text-strong}'
    typography: '{typography.label}'
    height: '36px'
  grid-slot:
    rounded: '{rounded.md}'
    padding: '6px 8px'
  button-portal-primary:
    backgroundColor: '{colors.portal-btn-a}'
    textColor: '{colors.portal-on-green}'
    typography: '{typography.portal-label}'
    rounded: '{rounded.full}'
    padding: '0 26px'
    height: '52px'
  button-portal-glass:
    backgroundColor: '{colors.portal-glass}'
    textColor: '{colors.portal-ink}'
    typography: '{typography.portal-label}'
    rounded: '{rounded.full}'
    padding: '0 26px'
    height: '52px'
  nav-portal-header:
    backgroundColor: '{colors.portal-glass}'
    textColor: '{colors.portal-ink}'
    rounded: '{rounded.full}'
    height: '60px'
  nav-portal-tabbar:
    backgroundColor: '{colors.portal-glass}'
    textColor: '{colors.portal-ink}'
    rounded: '{rounded.full}'
    height: '66px'
  input-portal:
    backgroundColor: '{colors.portal-inner}'
    textColor: '{colors.portal-ink}'
    typography: '{typography.portal-body}'
    rounded: '18px'
    padding: '0 16px'
    height: '52px'
  hour-slot:
    backgroundColor: '{colors.portal-slot-bg}'
    textColor: '{colors.portal-ink}'
    typography: '{typography.portal-hour}'
    rounded: '20px'
    height: '64px'
  hour-slot-selected:
    backgroundColor: '{colors.portal-btn-a}'
    textColor: '{colors.portal-on-green}'
  hour-slot-last:
    textColor: '{colors.portal-warn}'
  glass-card:
    backgroundColor: '{colors.portal-glass}'
    textColor: '{colors.portal-ink}'
    typography: '{typography.portal-body}'
    rounded: '28px'
    padding: '16px'
  glass-sheet:
    backgroundColor: '{colors.portal-glass}'
    textColor: '{colors.portal-ink}'
    rounded: '32px'
    padding: '10px 20px 20px'
  reserve-bar:
    backgroundColor: '{colors.portal-glass}'
    textColor: '{colors.portal-ink}'
    rounded: '28px'
    padding: '12px'
---

# Design System: TurnoGol

> **El portal es de vidrio (decisión del 2026-11-13).** Reemplazó a La Previa (el look del 2026-10-20) y a La Reserva. Las reglas de UX, de movimiento y de textos están en [`docs/producto/diseno-y-textos.md`](docs/producto/diseno-y-textos.md); este archivo manda en lo visual y nombra las piezas reales del código. Para el panel (El Mostrador) manda este archivo, sin cambios.

## Overview

**Creative North Star: "El Mostrador y el Vidrio"**

> **La Previa se reemplazó por el vidrio el 2026-11-13.**

TurnoGol es un solo sistema con dos personalidades. Comparten el verde de marca, el logo y las primitivas de `src/components/ui/`; cada una tiene su mundo. **El Mostrador** es el panel del complejo: una herramienta que el encargado usa toda la noche en una notebook con mouse, mientras atiende gente y contesta el WhatsApp. Es denso pero obvio, con los datos primero, un solo verde que grita por vista y movimiento corto. **El Vidrio** es el portal del jugador y la web para complejos: atrás está la cancha iluminada y adelante la app es una lámina de vidrio que responde al dedo (superficies translúcidas con desenfoque, borde claro de 1 px, brillo interior y radios grandes sobre un resplandor verde suave). Calmo, preciso, físico. Cero fricción, tipo ecommerce, sin perder accesibilidad (compromiso de marca de `PRODUCT.md`).

El mundo del panel es césped de noche sobre slate. En claro, tarjetas blancas que flotan con sombras en capas sobre un fondo slate frío; en oscuro, losas slate-950 con superficies de vidrio (relleno blanco al 3 %, desenfoque y un resplandor esmeralda). Los dos temas son de primera, en las dos superficies: ninguna vista se diseña para uno y "después se verá" el otro; arranca el del sistema (`next-themes`, `defaultTheme="system"`). El estado nunca se comunica solo con color: siempre va color, ícono y texto, y lo resuelve una sola tabla de tonos.

Este documento describe el estilo tal como está en el código al 2026-12-26 (no se volvió a medir contraste ni tiempos) y es la única autoridad de diseño del repo. El panel se **refina** sobre este estilo; no se reemplaza. Donde los documentos anteriores (sacados del árbol; están en el historial de git) y el código no coincidían, ganó el código. Rechazo confirmado por el dueño el 2026-09-23: cambiar el mundo del panel por uno austero de papel y tinta, sin fondos ni sombras (la dirección "Tablero de partidas"). Ese rechazo es del panel.

**Dónde rige el vidrio.** En todo lo que no es el panel del complejo: la home, `/explorar`, la ficha del complejo `/[slug]`, confirmar `/[slug]/reservar`, la vuelta de la reserva `/reserva/[bookingId]/*`, Mis reservas, Cuenta y Eliminar la cuenta (`(player)`), `/ingresar`, `/aceptar-terminos` y `/verify` (`PortalAuthFrame`), Rival, las páginas para complejos (`/para-complejos`, `/precios`, el blog y los legales, en `(business)`) y las pantallas de error. **Fuera del vidrio:** el panel (`(admin)`), el alta del complejo (`/onboarding` y `/register`, que conserva La Previa siempre oscura), el super admin, la experiencia de venta `/para-complejos/armar` (Colors › Cancha de noche) y las páginas de "Próximamente" (`/cam`, `/replay` y `/organizadores`: Colors › Noche de cancha). **Una pantalla nueva del portal se construye en vidrio.**

**Key Characteristics:**

- Esmeralda sobre slate, con claro y oscuro como temas de primera.
- Panel: claro = elevación (sombras en capas), oscuro = vidrio (blanco al 3 % + blur + resplandor). Portal: vidrio en los dos temas sobre `.portal-ambient` y, en el hero, una foto (de noche en oscuro, de día en claro). La profundidad del portal es la receta `.glass`, no la del panel.
- Panel: Inter trabaja; Archivo titula, pone las cifras clave y firma el logo. Portal: Archivo en todo, titulares en 700 con `font-stretch: 104%`. Toda cifra es tabular.
- Estado = color + ícono + texto, siempre desde `src/lib/status-tone.ts`.
- Panel denso y movimiento corto (200 ms en los controles). Lo único largo es un pulso de 600 ms, una sola vez: el turno que entra a la grilla. El portal se mueve más (resortes, hojas, transiciones de vista) pero con reglas: Components › Portal de vidrio.
- Un solo primario por vista.
- El portal usa tokens propios `--portal-*` / `--glass-*`, que solo existen con el marcador `data-portal-glass` en la página. El grupo del jugador conserva `data-portal-fields` para subir `--input` y `--ring` a los valores del portal (borde de campo a 4,8:1 en claro) en lo que todavía usa los tokens del panel (diálogos y primitivas compartidas).

## Colors

Esmeralda de cancha sobre slate frío: un solo protagonista verde, neutros que callan y cuatro tonos reservados para el estado. Los valores normativos son los HSL de `src/app/globals.css` (`:root` y `.dark`), que Tailwind v4 expone como `bg-primary`, `text-muted-foreground`, etc., vía `@theme`.

### Primary

- **Esmeralda de marca** (`primary`: hsl(163 94% 24%) = emerald-700 en claro · `primary-dark`: hsl(160 84% 39%) = emerald-500 en oscuro): relleno del CTA, tinte del ítem activo de la navegación (`bg-primary/10`), selección de chips y radios, borde activo. El texto encima es blanco en claro (5,5:1) y slate-950 en oscuro (7,9:1).
- **Esmeralda de texto** (`brand-text` #047857 sobre tarjetas claras, 5,5:1 · `brand-text-strong` #065f46 sobre el fondo de página y en rótulos sobre tinte, 6,0:1 · `brand-text-dark` #34d399 y `brand-label-dark` #6ee7b7 en oscuro): links, rótulos de estado, el "GOL" del logo. El par estándar es `text-emerald-700 dark:text-emerald-400`.
- **Esmeralda de foco** (`ring`: hsl(160 84% 39%) = emerald-500, igual en los dos temas): anillo de foco y resplandores. Nunca como texto sobre claro.

### Neutral

- **Slate frío de fondo** (`background`: hsl(214 25% 91%), ≈ #DDE3EC · `background-dark`: hsl(224 71% 4%) = slate-950): el fondo de página. No es blanco en ningún tema; las tarjetas flotan encima.
- **Blanco de tarjeta** (`card`: hsl(0 0% 100%) · `card-dark`: hsl(222 33% 9%)): superficies de trabajo, popovers, diálogos.
- **Tinta** (`foreground`: hsl(224 71% 4%) = slate-950 · `foreground-dark`: hsl(210 40% 98%) = slate-50): texto principal.
- **Slate anidado** (`secondary`: hsl(214 32% 85%), el mismo valor que `muted` y `accent` en claro · `secondary-dark`: hsl(217 33% 14%), `accent-dark`: hsl(217 33% 17%)): hover de menús, superficies anidadas, base del skeleton.
- **Texto secundario** (`muted-foreground`: hsl(215 20% 36%) · `muted-foreground-dark`: hsl(215 20% 65%) = slate-400): subtítulos, ayudas, rótulos inactivos. Está en 36 % y no en 40 % a propósito: con 40 % no llegaba a 4,5:1 sobre `bg-muted`.
- **Línea** (`border`: hsl(214 32% 83%) · `border-dark`: hsl(217 33% 17%)): los bordes que separan (tarjetas, divisores, tablas). `globals.css` la aplica por defecto a todo elemento. No delimita un control: da 1,5:1 en claro y 1,2:1 en oscuro sobre la tarjeta.
- **Borde de campo** (`input`: hsl(214 20% 52%) · `input-dark`: hsl(217 18% 42%)): el borde de todo lo que se tipea o se elige en un desplegable (campo, área de texto, plata, teléfono, fecha, `SelectMenu`). WCAG 1.4.11 pide 3:1 contra lo que lo rodea, y un campo puede estar sobre la tarjeta o suelto sobre el fondo de página: en claro da 4,0:1 contra la tarjeta y 3,2:1 contra el fondo; en oscuro, 3,2:1 y 3,5:1. Lo vigila `tests/unit/input-border-contrast.test.ts`. Con el mouse encima el borde pasa a `muted-foreground` (más marcado, nunca más claro).
- **Losa nocturna** (`night-slab` #020617): el fondo de las superficies siempre oscuras del panel y del alta: las pantallas del staff en `(auth)` y el alta del complejo. El portal ya no tiene superficies siempre oscuras: sigue el tema del visitante.
- **Superficie siempre oscura** (`.dark-surface`, en `globals.css`): una página del panel o del alta que es oscura aunque el sitio esté en claro envuelve su contenido en esta clase. La clase `.dark` sola no alcanza: Tailwind v4 resuelve los `--color-*` una vez en `:root`, y `text-foreground`, `bg-card` y compañía seguirían saliendo en claro. `.dark-surface` los vuelve a declarar.

### Portal de vidrio

Decisión y reglas de UX y movimiento: [`docs/producto/diseno-y-textos.md`](docs/producto/diseno-y-textos.md) (Portal de vidrio). **La Previa se reemplazó por el vidrio el 2026-11-13** (los dos temas, la foto del hero y la barra flotante vienen de ahí).

**La idea.** Vidrio de noche: atrás está la cancha iluminada y adelante, la app es una lámina de vidrio que responde al dedo. Calmo, preciso, físico.

**Dos temas completos**, oscuro y claro. Por defecto se ve el del sistema (`next-themes`); el botón de tema queda arriba a la derecha. En claro la foto del hero es de día: nunca una foto de noche aclarada. Excepción: en `/para-complejos` el fondo es pasto en los dos temas (de noche en oscuro, de día en claro) y el texto que va directo sobre él es siempre claro.

**Tokens.** Viven en `src/app/globals.css`, bajo `html:has([data-portal-glass])` (claro) y `html.dark:has([data-portal-glass])` (oscuro). Los prefijos son `--portal-*` y `--glass-*` porque `--muted` y `--ease-out` ya existen en shadcn y Tailwind. En Tailwind son `portal-*`. Ningún token del panel cambia. Los más usados:

| Token                                                        | Oscuro                                  | Claro                           | Uso                                          |
| ------------------------------------------------------------ | --------------------------------------- | ------------------------------- | -------------------------------------------- |
| `--portal-bg`                                                | `#020617`                               | `#f3f6f3`                       | Fondo de página                              |
| `--portal-ink`                                               | `#f8fafc`                               | `#0b1220`                       | Texto principal                              |
| `--portal-muted`                                             | `#d5dce6`                               | `#2c3848`                       | Texto secundario                             |
| `--portal-soft`                                              | `#b6c0cf`                               | `#4d5868`                       | Texto terciario y borde de campo             |
| `--portal-green`                                             | `#34d399`                               | `#04775b`                       | Marca, acento, foco                          |
| `--portal-btn-a` → `--portal-btn-b`                          | `#43e0a3` → `#10b981`                   | `#058467` → `#046b52`           | Botón principal (degradé vertical)           |
| `--portal-on-green`                                          | `#022c22`                               | `#ffffff`                       | Texto sobre el botón                         |
| `--portal-slot-bg`, `-line`, `-ink`                          | verde al 14 %, verde al 46 %, `#6ee7b7` | `#e4f3ed`, `#a3d3c1`, `#04674f` | Horario libre, etiqueta positiva             |
| `--glass-a` → `--glass-b`                                    | blanco 14 % → 5 %                       | blanco 82 % → 58 %              | Relleno del vidrio                           |
| `--glass-line`, `--glass-hi`                                 | blanco 17 %, 26 %                       | blanco 95 %, 100 %              | Borde y brillo interior                      |
| `--portal-inner`, `--portal-inner-line`                      | blanco 7 %, 11 %                        | blanco 74 %, tinta 9 %          | Piezas dentro de un vidrio                   |
| `--portal-bar-a/b`, `--portal-sheet-a/b`, `--portal-win-a/b` | slate-800 a slate-950 translúcidos      | blanco 72 % a 97 %              | Barra de abajo, hojas y ventana del buscador |
| `--portal-warn`, `--portal-bad`                              | `#fcd34d`, `#fda4af`                    | `#7c4a03`, `#a3122d`            | Aviso ("Queda 1") y error                    |

El resto (velos, sombras, brillo de carga, resplandor del botón) está en el mismo bloque de `globals.css`. Los valores salieron del mockup (`glass.css` y `glass-app.css`, en el historial de git); no se inventan valores nuevos, se derivan de un token. Los de movimiento (`--dur-*`, `--spring-*`, `--ease-*`) están en Components › Portal de vidrio.

**La receta** (`.glass`, `.glass-painted`; `--tw-shadow` y no `box-shadow` pelado, para que el foco y las sombras de Tailwind se sumen en vez de borrarla):

```css
background: linear-gradient(180deg, var(--glass-a), var(--glass-b));
border: 1px solid var(--glass-line);
box-shadow:
  inset 0 1px 0 var(--glass-hi),
  var(--glass-shadow);
backdrop-filter: blur(26px) saturate(180%);
```

Radios: píldora para botones, chips y barras; 18 a 24 px para piezas internas; 28 a 36 px para tarjetas y hojas.

**Dos niveles de vidrio.** El desenfoque es caro: no todo lo que parece vidrio tiene que desenfocar.

- **Vidrio real** (`.glass`, con `backdrop-filter`): la barra de abajo, la cabecera en píldora, las hojas, la barra de "Reservar", las tarjetas del hero y la cabecera de la ficha. Son piezas con foto o contenido pasando por detrás.
- **Vidrio pintado** (`.glass-painted`, la misma receta sin `backdrop-filter`): todo lo que se repite en una lista (tarjetas de complejo, reservas, partidos, planes, preguntas). Detrás tienen el fondo liso con el resplandor, así que a la vista queda igual.
- **`.glass-pop`** no es un nivel: es la marca de un vidrio armado con utilidades (la barra fija de confirmar, el menú de la cuenta, el modal de ingreso de Rival) para que entre en las listas de respaldo de accesibilidad.
- **Presupuesto:** en el celu, tres capas de vidrio real visibles a la vez como máximo. La barra de abajo y la de "Reservar" nunca conviven: una reemplaza a la otra. Medido a 393 × 851, DPR 3 y CPU 4× más lenta: 60 cuadros por segundo con vidrio real y con pintado.
- **Grano (`--glass-grain`, F9):** un ruido muy fino sobre el vidrio real, que le saca el aspecto de plástico y se apaga con `--glass-grain: none` si en la medición cuesta.

**Fondo y foto.** Cada página lleva la luz de fondo `.portal-ambient`: tres resplandores radiales verdes (`--portal-glow`), fijos y muy suaves, sobre `--portal-bg`. `PortalFrame` la pone en todo el marco, cabecera y pie incluidos. Una pantalla que también la pone (para verse sola en una story) no suma otra: dentro de un marco con luz, la anidada queda transparente. El marco de ingreso (`PortalAuthFrame`) apila cuatro capas con `HeroBackdrop` (`src/components/world/HeroBackdrop.tsx`, `hero-backdrop.css`): la foto (`hero-noche.webp` en oscuro, `hero-claro.webp` en claro, ambas CC0 de Wikimedia aprobadas por Lazar el 2026-11-14 hasta tener fotos propias; el crédito queda en el código), un desenfoque que se apaga hacia abajo con máscara en degradé, el velo del color del tema (`--portal-veil`) y los resplandores. La foto queda nítida abajo, donde están los jugadores. La home, Precios y Mi cuenta no usan estos resplandores verdes: ver Azul oscuro.

**Color.** El verde significa dos cosas: **acción** (la píldora principal) y **lugar disponible** (un horario libre, "Hay lugar"). No se usa verde para adornar texto ni bordes sin significado; el resplandor de fondo es la única decoración verde. El estado del panel (`success`, `warning`, `info`, `destructive`) no se usa en el portal: los avisos y errores son `--portal-warn*` y `--portal-bad*`, y al jugador no se le grita ("Jugada" va en verde, "Cancelada" apagada).

**Accesibilidad.** Contraste AA medido sobre el fondo real ya renderizado, en claro y oscuro; foco visible; objetivos de 44 px. Las tres preferencias del sistema y el respaldo sin `backdrop-filter` están en Components › Portal de vidrio.

**Oro de trofeo (solo RIVAL, no es vidrio).** El oro es un premio, no un estado ni escasez: únicamente en RIVAL, y el ámbar de "Queda 1" sigue siendo solo de la ficha (decisión del dueño del 2026-10-30). En el código es `--rs-gold` (`#ffc53d`, Marino eléctrico); los tonos `#FCD34D` y `#FEF3C7` de esa decisión ya no se usan.

**Restos de La Previa y La Reserva.** F9 borró el dibujo de cancha (`.player-shell-bg`) y las clases sin uso. Quedan `.overlay-nav` y `.dark-surface` (`SiteHeaderShell` y el alta del complejo), `.card-premium` (el panel) y `PortalWorld` con `portal-world.css`, que todavía da `--input`, `--ring` y `--radius` a los campos de la ficha. Una pantalla nueva del portal no los usa. Lo que no es el portal (el panel, el alta del complejo en `/onboarding` y `/register`, el super admin) no cambia.

**El alta del complejo (`/register` y `/onboarding`).** Siempre oscura (`SIGNUP_FRAME_CLASS`), con la tarjeta `.signup-glass` sin halo verde. Un solo verde sólido por pantalla, el botón principal: los títulos de las preguntas van en blanco, el progreso en blanco apagado, y el degradé de texto (`SIGNUP_ACCENT_CLASS`) queda solo para "¡Tu complejo está online!". Lo elegido (formato, opción, Sí o No) usa una sola receta, `.signup-lit`: borde y tinte esmeralda, sin brillo; lo no elegido, borde que llega a 3:1 (`SIGNUP_IDLE_CLASS`). Listas en renglones con línea fina, no cajas adentro de la tarjeta. La ficha del complejo (`ComplexBuildCard`) va de una línea arriba de cada pregunta en el celular, entera a la derecha en la compu y completa en el final, con el link adentro. Decisión del dueño del 2026-12-09, con las maquetas en `.impeccable/mocks/2026-12-09-alta/`.

### Azul oscuro (home, Precios, pie y Mi cuenta)

Sobre el portal de vidrio, cuatro piezas cambian el resplandor verde por un azul muy oscuro y dejan el verde solo en la acción y los acentos (decisiones del dueño del 2026-12-16 al 2026-12-23). Cada una define sus colores en su propio CSS; no son tokens `--portal-*` nuevos.

- **Home** (`home.css`, `.home`): sin los resplandores de `.portal-ambient`. En oscuro, `#020617` (desde 768 px con un halo azul `#102142` arriba a la derecha) y el buscador en degradé azul; en claro, `#f8fbfa`. Titulares en Archivo 780.
- **Precios** (`precios.css`, tokens `--pr-*`): en claro, blanco y verde apagado; en oscuro, `#020617` con tarjetas `#0f172a` y líneas `#27344b`.
- **Pie** (`SiteFooter.module.css`): `#020617` en los dos temas, con acento `#65efa9`. En `/para-complejos` cambia de piel (La cancha pintada).
- **Mi cuenta** (`configuracion/account.css`): plana, sin vidrio; portada con la foto de noche (`/home-night.webp`) y pestañas sobre `#020617` en los dos temas, y fondo `#f8fafc` en claro o `#020617` en oscuro. La próxima reserva va en una tarjeta verde.

### La cancha pintada (solo `/para-complejos`)

Decisión del dueño del 2026-12-17. La página es una cancha vista desde arriba que se recorre de arco a arco: pasto y franjas detrás de todos los bloques, líneas de cal como imágenes (`para-complejos/cal/`) y títulos con el filtro de cal (`.pc-chalk`, `Chalk.tsx`). Cancha prendida es que se juega; apagada, un turno perdido: la luz nunca es adorno. En claro es una cancha de día y el texto sobre el pasto sigue claro. Encima van las piezas de vidrio pintado y los botones del portal. El detalle está en [`src-app-business-para-complejos.md`](.impeccable/surfaces/src-app-business-para-complejos.md).

### Cancha de noche (solo `/para-complejos/armar`)

La experiencia de venta para dueños (`src/app/(experiencia)/`, decisión del 2026-12-18): pantalla completa, sin menú ni pie, con tokens `--xp-*` en `experiencia.css`. Lo oscuro habla (el globo del personaje), lo blanco se toca (teclas que se hunden) y lo verde avanza o marca lo elegido. Caveat es solo para la letra del cuaderno. Desde 960 px (o con el celular acostado) va a dos columnas. Detalle: [`docs/producto/alta-y-onboarding.md`](docs/producto/alta-y-onboarding.md).

### El juego del día (solo `/jugador-del-dia`)

Portal de vidrio, en claro y oscuro, a pantalla completa: sin cabecera ni barra de abajo, para que la grilla y el teclado entren juntos en 390 × 664. Tiene tres colores propios, bajo `.jd` (`jugador-del-dia.css`): verde `--jd-hit` (en su lugar), amarillo `--jd-near` (en otro lugar), con letra oscura y gris `--jd-miss` (no está). El amarillo (decisión del dueño, 2026-12-23) lleva además una rayita, porque el estado no se dice solo con color, y es propio del juego: no usa `--portal-warn`, que en el portal es "Queda 1". No se usan fuera del juego. La letra de cada casilla es Inter 800 y su alto sale de lo que deja libre el teclado.

Desde el inicio se entra por una fila de vidrio pintado pegada debajo del buscador (`DailyGameLink`, `.home-game`): tres casillas neutras con "?", el nombre del juego, una línea y una flecha. No lleva verde ni los tres colores del juego, porque la acción de esa pantalla es "Buscar canchas".

### Marino eléctrico (solo RIVAL Fase 1)

Decisión: [`docs/producto/rival.md`](docs/producto/rival.md). Reemplaza a "Dark Stadium" (2026-12-11), que Lazar frenó porque no usaba el logo de RIVAL. Maquetas aprobadas (`estilo-a.png` y los tokens en `rival.css`): en el historial de git, commit `30861d346`.

**Alcance.** Solo las pantallas completas de RIVAL: Hoy (`/rival/hoy`), Equipos (Mis Fijos y Mi Club, con fundar, escudo y fichar), Perfil (Tu Carta, álbum y bloqueados), los avisos de "Se busca", La cancha (`/rival/p/[code]` con código de 12 símbolos), Armar partido (`/rival/armar`), sus hojas (apodo, "¡Partido armado!", "Subió X del banco", cancelar) y la tarjeta 9:16 del resultado. Lo de RIVAL que va incrustado en otra pantalla (la reserva confirmada, la pestaña Rival de v1) sigue en vidrio. Siempre oscuro: no tiene versión clara. Excepción del marco, solo para quien está en la lista de RIVAL: en Hoy, avisos, Equipos, Fijos, Club y Perfil la barra inferior de 4 pestañas (Hoy, Canchas, Equipos, Perfil) va en Marino (fija, sin vidrio, con la marca diagonal arriba de la activa; reglas en `globals.css`, `[data-rival]`) y en La cancha, Armar, el aviso, fundar, escudo y fichar no hay barra. En el celular, las pantallas completas no llevan el encabezado del portal (salvo con sesión de complejo, que queda sin logo). Qué es pantalla completa lo decide `rivalScreenMode` (`src/components/site/rival-nav.ts`).

**Tokens.** Viven en `src/app/(player)/rival/stadium/stadium.css`, bajo la clase contenedora `.rival-stadium` (prefijo `--rs-*`, los mismos nombres que antes). Fuera de esa clase no existen. Las hojas se dibujan en un portal: toman la misma clase con `useStadiumClass()`. Contraste: el texto más bajo da 5,5:1 sobre los cuatro fondos.

| Token                         | Valor                | Uso                                                     |
| ----------------------------- | -------------------- | ------------------------------------------------------- |
| `--rs-base`                   | `#050a17`            | Fondo de página (el marino del logo)                    |
| `--rs-surface`                | `#0b1326`            | Tarjetas y botón secundario                             |
| `--rs-elevated`               | `#131d36`            | Etiquetas, fichas                                       |
| `--rs-sheet`                  | `#0d1730`            | Hojas que suben desde abajo                             |
| `--rs-text`                   | `#f8fafc`            | Texto principal                                         |
| `--rs-secondary`              | `#a9b5cf`            | Texto secundario                                        |
| `--rs-muted`                  | `#8794b2`            | Texto apagado                                           |
| `--rs-pitch`                  | `#19ff9c`            | Verde neón: acción principal, "Vas", cupo, foco         |
| `--rs-gold`                   | `#ffc53d`            | La Figura, lo oficial y el marco Ídolo                  |
| `--rs-bench`                  | `#ffb020`            | Ámbar: el banco y lo pendiente                          |
| `--rs-team-bib`               | `#4cc3ff`            | Celeste: "con pechera"                                  |
| `--rs-danger`                 | `#ff9d9d`            | "Me bajo", "Cancelar partido", errores                  |
| `--rs-turf`, `--rs-turf-line` | `#07211c`, `#123a34` | El césped de la cancha dibujada                         |
| `--rs-amber-*`                | fondo, borde y texto | Aviso "Sin turno reservado"                             |

**Tipografía.** Títulos y números en Archivo 900 itálica, mayúsculas (la letra del logo), cargada con `next/font` en `stadium-font.ts` y aplicada como clase solo en esas páginas: no entra al resto del sitio. Es más ancha que la anterior: los títulos tienen `overflow-wrap` y se revisan con nombres largos. El resto en Inter, que ya es global, y los rótulos chicos también (sin mayúsculas ni tracking). Números con `tabular-nums`. En la tarjeta 9:16 es el mismo archivo `.woff` de `src/lib/story-image/fonts/`.

**Firma visual.** Los cortes en diagonal del ícono (`skewX(-18deg)`): el medidor de lugares, el progreso de las hojas y la marca de las etiquetas. El logo (`public/brand-assets/rival/rival-logo.svg`) va en la cabecera de cada pantalla. En el celu es el único logo: el encabezado de TurnoGol no se muestra en ninguna pantalla de RIVAL, para nadie (decisión del dueño, 2026-12-24; `rivalHead` en `rival-nav.ts`). En las de vidrio (partidos, reglas) ocupa el lugar del de TurnoGol. El título del partido es el día y la hora, grandes; el complejo y la cancha van abajo. Botón principal verde neón con luz propia, 54 px.

**Reflectores.** Cuatro halos fríos desde las esquinas de la cancha cuando el cupo está completo. Animan (600 ms, solo opacidad) únicamente cuando el toque propio completó el cupo; si ya estaba completo al abrir, se ven quietos. Con `prefers-reduced-motion` no hay animación. Es una `@keyframes` y no una transición: el plantel nuevo puede llegar en el mismo render que el resultado del "Voy".

**Piezas.** Dock fijo abajo (arriba de la barra del portal, `--portal-tabbar-space`) con el botón principal de 54 px, sobre un degradé y sin línea. Fichas de 44 px (34 px desde 15 lugares, cancha densa). F8 a F11 abren en Lista. Campos de 16 px (iOS hace zoom con menos). WhatsApp siempre como link directo armado en el render, nunca `window.open` después de un await.

**Tu Carta.** Mide 300 × 410 (se achica al 82 % en celulares bajos): fondo, cara, degradé y marco apilados, con la cinta del nombre del marco abajo. Cinco metales: hierro, bronce, plata, oro y neón. Se da vuelta al tocarla (520 ms; sin giro con `prefers-reduced-motion`). Los dibujos son SVG fijos en `public/brand-assets/rival/carta/` y la imagen 9:16 usa los mismos. Medallas ganadas en color; las que faltan, en línea apagada, con el avance en ámbar. Las 12 caras son dibujos inventados: ninguna es de una persona real.

### Noche de cancha (solo `/cam`, `/replay` y `/organizadores`)

Decisión del dueño del 2026-12-15: [`docs/producto/turnogol-cam.md`](docs/producto/turnogol-cam.md). Maquetas en `.impeccable/mocks/2026-12-15-cam/`.

**Alcance.** Las páginas de lo que todavía no salió (`src/app/(lanzamientos)/`). Siempre oscuras, con cabecera y pie propios. Es pariente del vidrio: mismos botones (`buttonVariants` `pill` y `pill-glass`) y misma receta `.glass`, sobre un negro verdoso y con el partido de fondo.

**Tokens.** `lanzamientos.css`, bajo `.lz`: fondo `--lz-bg` `#03090a`, texto `--lz-ink` `#f6faf8`, secundario `--lz-mut` `#c3d1cc` y apagado `--lz-soft` `#93a69f`. Los `--portal-*` y `--glass-*` que usan los botones se fijan en `<html>` solo en estas páginas.

**El único rojo es el botón de grabar** (`--lz-rec` `#f0353c` y su tramo en la barra): es el producto, no un estado ni un adorno. Sin puntitos de "REC".

**Letra.** Archivo en todo, titulares en 720 a 750 con `font-stretch: 104%`. Las tres palabras de `/replay` (Jugá. Reviví. Compartí.) van en Archivo 900 itálica, la letra del logo.

**Logo.** La palabra grande (CAM o REPLAY) con TURNOGOL chico arriba y la O de GOL viva: un lente en Cam, un play en Replay. SVG en trazos en `public/brand-assets/cam/`. La jugada lleva siempre la marca de TurnoGol Replay, nunca la de Cam.

**Movimiento.** El video de fondo y la respuesta al toque del botón rojo. Nada entra al bajar.

### Status

- **Cobrado** (`success`: hsl(142 72% 29%) = green-700 · `success-dark`: hsl(142 70% 45%)): confirmado, jugado, cobrado, ingreso.
- **Pendiente** (`warning`: hsl(32 95% 44%) = amber-600 · `warning-dark`: hsl(38 92% 50%)): esperando seña, atención.
- **Informativo** (`info`: hsl(221 83% 53%) = blue-600 · `info-dark`: hsl(217 91% 60%) = blue-500): en proceso (MercadoPago), confirmado a cobrar, el aviso de "dato" y la banda de prueba terminada. El azul de MercadoPago se permite solo dentro del contexto de pago.
- **Peligro** (`destructive`: hsl(0 72% 51%) = red-600, igual en los dos temas): borrar, ausente, egreso, error y el turno jugado y no cobrado ("No cobrado", decisión del dueño del 2026-09-25: es plata que no entró).

Los rótulos sobre un tinte de estado usan la escala 800 en claro y 300 en oscuro (rojo: 700 y 300). Esas clases, los tintes al 10/15 % y el borde izquierdo de la grilla salen de `TONE_BADGE`, `TONE_TEXT`, `TONE_TINT` y `TONE_BORDER` en `src/lib/status-tone.ts`, con siete tonos: `success`, `warning`, `info`, `destructive`, `neutral`, `brand` y `plus` (este último no es un estado: ver TurnoGol Plus).

### TurnoGol Plus

- **Violeta = lo pago con IA, y nada más.** Hoy es el asistente de WhatsApp (flag `whatsapp_bot`). Token `--plus`: violet-600 hsl(262 83% 58%) en claro y violet-500 hsl(258 90% 66%) en oscuro; está también en `.dark-surface`. Texto sobre tinte: violet-700 en claro (6,1:1) y violet-300 en oscuro (8,5:1); botón sólido con texto blanco en claro (5,7:1) y slate-950 en oscuro (4,8:1). Medido, no estimado.
- **Nunca es un estado.** Lo que anda, falta o falló sigue siendo `success`, `warning` o `destructive`; el violeta solo marca de qué paquete es el renglón. Un renglón Plus lleva `PlusBadge` y la pastilla de estado va al lado, en su tono.
- **Dónde se usa:** ítem y página de Ajustes del asistente, su botón de prender (variante `plus` de `Button`) y, en el super admin, el interruptor del Plus en la ficha del complejo. Nada del resto del panel ni del portal; el asistente de alta del onboarding no es Plus.
- **Distinto del violeta del super-admin**, que se eliminó (ver [`src-app-super-admin-super-admin.md`](.impeccable/surfaces/src-app-super-admin-super-admin.md)): aquel identificaba un panel, este identifica un producto pago.

### Temporada: Navidad 2026 (vence el 6/1)

Decisión del dueño del 2026-12-14 ([`docs/producto/diseno-y-textos.md`](docs/producto/diseno-y-textos.md)). Del 8/12 al 6/1 inclusive (ART), solo esta vez: gorro de Papá Noel con volumen en el logo (`Logo` y `LogoMark`, panel incluido; el pompón se hamaca al cargar y al pasar el mouse), guirnalda de luces con una pelota-adorno colgando al medio en el hero de `/para-complejos` (la home rediseñada del 2026-12-17 ya no la monta; las luces se prenden del centro hacia afuera como los reflectores, después cada halo titila a su ritmo; la pelota se hamaca al prenderse y al tocarla), barra de carga a rayas rojo y blanco que avanza, una línea en la reserva confirmada y un saludo en Hoy el 24, 25 y 31/12 y el 1/1.

- **Quién la prende:** el script de arranque de `app/layout.tsx` (`src/shared/season/navidad.ts`) pone `data-season="navidad"` en `<html>` según la fecha del navegador. La decoración se renderiza siempre con la clase `season-only` y solo se ve con ese atributo. `?temporada=on|off` lo fuerza en un navegador; Playwright lo ve apagado.
- **Movimiento:** todo dentro de `prefers-reduced-motion: no-preference`; con "reducir movimiento" las luces quedan prendidas y quietas. La guirnalda se pausa fuera de pantalla (`data-paused`).
- **Los colores de la ilustración (clases `sd-*` en `globals.css`, degradés en `SeasonDefs`) son decoración temporal**, no estado: no rompen The Reserved Hues Rule y no se reusan fuera de `src/components/season/`. Ningún token cambia.
- Sin nieve, sin papelitos, sin tocar el ícono de la app ni la imagen para redes (se cachean semanas y quedarían en enero).

### Named Rules

**The One Voice Rule.** Por vista, un solo elemento grita en verde sólido: el CTA primario o el dato clave. Los acentos susurran (texto o borde esmeralda) y todo lo demás calla en slate. En la grilla se invierte a propósito: el verde marca lo cobrado, no la acción.

**The Reserved Hues Rule.** `success`, `warning`, `info` y `destructive` son estado, no decoración. Lo que entra va en verde y lo que sale en rojo, siempre con signo y rótulo. La excepción es el libro de Caja › Cuentas, donde casi todo entra y cuarenta montos verdes por noche eran ruido: ahí el ingreso va en el color del texto con "+" y solo lo que sale va en rojo con "−" (decisión del dueño del 2026-09-25).

**The Component Border Rule.** En el portal, lo que delimita un control que se toca o se tipea (campo, casilla) lleva `border-portal-soft/70` (`GLASS_INPUT`, 3:1 o más contra el panel: medido da 3,39:1 en claro y 5,47:1 en oscuro); `--portal-inner-line` es solo para separar piezas dentro de un vidrio (1,2:1 no delimita un control). En las primitivas del panel que el portal todavía comparte (diálogos), `data-portal-fields` en el grupo del jugador sube `--input` y `--ring` a los valores del portal (el `--input` del panel ya llega a 3:1 solo).

**The Scarcity Amber Rule.** En la reserva de la ficha, el ámbar (`--portal-warn*`) es solo de "Queda 1": la única escasez que es un dato real. No se usa para "Señando" (es una espera y va con borde punteado), ni para decorar. Va únicamente sobre la hora sin elegir: la elegida es verde.

**The Measured Contrast Rule.** Las escalas emerald, red y amber están fijadas en hex (valores de Tailwind 3) dentro del `@theme` de `globals.css`, porque las de Tailwind 4 en OKLCH rompían AA. Texto esmeralda: 700 sobre tarjeta clara, 800 sobre el fondo de página, 400 en oscuro. Nunca emerald-500 (2,5:1) ni emerald-600 (3,8:1) como texto sobre claro, ni texto blanco de 14 px sobre emerald-600 o amber-600 (3,8:1 y 3,2:1).

## Typography

**Display Font:** Archivo (variable, `font-display`, con fallback `ui-sans-serif, system-ui`). La itálica es sintetizada.
**Body Font:** Inter (variable, `font-sans`, el default del `<body>`)
**Mono Font:** la monoespaciada es la del sistema (`font-mono`, sin fuente propia) y solo muestra códigos que se copian o se tipean: la frase de `ConfirmDialog`, el código de referencia de `ErrorState`, el código de una reserva.

**Character:** en el panel, Inter hace el trabajo (tablas, formularios, rótulos, montos dentro de una fila) y Archivo habla (títulos de página, cifras clave, el logo en negra itálica mayúscula). En el portal, **Archivo en todo**: `layout.tsx` la carga con el eje de ancho (`axes: ['wdth']`) para que el 104 % de los titulares se vea, y cada pantalla del portal pone `font-family: var(--font-display)` en su contenedor. Se cargan con `next/font` en `src/app/layout.tsx`; Inter sigue cargada para el panel (`font-sans`). Sora salió en F9: no la usaba nadie.

### Hierarchy

- **Display** (Archivo 900 itálica, `font-display font-black italic`, interlineado cerrado, -0.03em): el logo, las cifras del panel y el titular del alta del complejo y del panel. **El portal no la usa**: sus titulares son Portal title.
- **Headline** (Archivo 700, 24 px y 30 px desde 640 px, -0.025em): el título de página de las vistas que conservan `PageHeader` (Torneos y el super admin). El resto del panel dice su nombre en la barra superior (ver Layout).
- **Numeral** (Archivo 700, 30 px, tabular, -0.025em): la cifra de un KPI (`StatCard`) y los totales destacados.
- **Title** (Inter 600, 18 px, interlineado 1): título de diálogo y de sheet. Los títulos de sección (`SectionHeader`) van en Inter 600 de 16 px.
- **Body** (Inter 400, 14 px): el mínimo del panel. En el portal el cuerpo es Archivo (ver Portal body); nada baja de 13 px.
- **Portal title** (Archivo 700, `font-stretch: 104%`, -0,035 a -0,04 em, interlineado cerrado): el h1 de cada pantalla del portal. Tamaños por pantalla en los briefs; el de `/explorar` es `clamp(26px, 2.4vw + 16px, 40px)`.
- **Portal body** (Archivo 400, 16 px mínimo, 1,5) y **portal label** (Archivo 600, 16 px): cuerpo y botones del portal. Las etiquetas chicas bajan a 13 px y nada baja de ahí.
- **Portal hour** (Archivo 600, tabular): la hora dentro de su cuadrado de la ficha; debajo, cuántas canchas quedan (13 a 14 px). Los precios van en semibold tabular con `formatArs`.
- **Label** (Inter 500, 14 px): botones, rótulos de formulario, ítems de menú.
- **Caption** (Inter 500, 12 px): badges, ayudas debajo de un campo, encabezados de tabla (en mayúsculas con `tracking-wide`).
- **Microlabel** (Inter 600, 12 px, mayúsculas, 0.06em): el nombre del complejo en la barra superior. El rótulo del riel de navegación va en 10 px semibold.

### Named Rules

**The Tabular Rule.** Toda cifra que se compara o cambia (plata, horas, contadores, columnas) lleva `tabular-nums`. La plata se muestra `$ 12.500`, sin decimales, siempre con `formatArs` de `src/lib/format.ts` (el espacio después del `$` es uno duro, U+00A0; nada de formateadores propios con `Intl.NumberFormat` o `toLocaleString`); la hora, en 24 h (`18:00`); los rangos, con raya y sin espacios (`17:00–18:00`; excepción del portal: el turno del jugador se dice "21:00 a 22:00", con cifras tabulares, porque se lee en voz alta mejor que la raya). Nada de fechas ISO frente al usuario: "vie 3 jul", "mié 1 de julio".

**The Display Discipline Rule.** `font-display` solo en títulos, cifras clave, el logo y los títulos del portal. Nunca en párrafos, tablas ni formularios.

**The Glass Title Rule.** En el portal el titular va en Archivo 700 con `font-stretch: 104%` y `letter-spacing` de -0,035 a -0,04 em; un tramo (una o dos palabras) puede ir en verde ("a un toque.") y nunca en degradé de texto nuevo. Las horas, los precios y los contadores del portal van tabulares (The Tabular Rule); lo que se cuenta hacia atrás ("Reenviar en 42 s") también. La clase `.hero-accent-text` y el titular en negra itálica son de La Previa y del alta del complejo (`/onboarding`, `/register`), que no cambia.

**The 16px Field Rule.** Todo campo donde se tipea mide 16 px por debajo de 768 px y 14 px desde ahí (`text-base md:text-sm`); si no, iOS hace zoom al enfocar. No hay escape hacia abajo. `globals.css` tiene una red de seguridad fuera de `@layer`, que no reemplaza escribir la clase.

## Layout

El panel es un marco fijo con el contenido en el medio. En `lg` (1024 px) aparece el **riel** de 72 px a la izquierda; arriba va la **barra superior** de 60 px (más el safe-area de iOS) con el nombre del complejo, el **hueco de vista** (`AdminHeaderSlot`); debajo de `lg`, el riel se va y aparece la **barra inferior** con tres accesos directos y "Más".

- **Portal, la ficha del complejo (`ProfileLayout`, `/[slug]`):** en el DOM el orden es cabecera (portada de fondo y tarjeta de vidrio con el nombre, `ComplexHero`), reserva y el resto (canchas en `CourtTile`, fotos, horarios, partidos abiertos con el flag `rival`, torneos y reseñas). Desde `lg` (1024 px) son dos columnas: cabecera y resto a la izquierda y la reserva fija a la derecha, en una columna de 480 px debajo de la barra. Debajo de `lg`, una sola columna. La reserva es una pantalla (ver Components › Portal de vidrio y el brief): la fila de días arriba (desde 1024 px se ven 7 y el resto se desliza), las horas en cuadrados de 4 por fila y la barra de "Reservar".
- **Portal, la home (`/`, `Hero`, `src/app/home/`):** hero con foto propia a sangre (`/home-night.webp` de noche, `/home-pitch.webp` de día), titular "¿Dónde jugamos?" (con "jugamos?" en verde), subtítulo, el buscador de vidrio (`HeroSearch` / `HomeSearch`), la fila del juego del día (`DailyGameLink`) y la ventana de complejos de la localidad (`ComplexWindow`), seguidos de "Reservás en una pantalla" (`ReservaDibujo`), Rival (`RivalSection`, solo con el flag) y el cierre para complejos (`ClosingCta`). Es ISR (`revalidate = 300`): la localidad por IP la pide el cliente.
- **Portal, las escenas dibujadas de la home (2026-12-18, `src/app/home/Escena.tsx`, `public/home/`):** abajo del hero, cada bloque muestra el mismo complejo visto desde arriba, y siempre el mismo partido de ejemplo: hoy a las 21. Son renders 3D horneados a WebP, dos recortes por escena (celular y compu, con `<picture>`: el celular ve una franja y la compu el complejo entero) y dos versiones de luz (de noche en oscuro, de día en claro; nunca la noche aclarada). La cancha del turno se marca con un SVG que oscurece el resto y la encierra, y una chapa verde dice cuál es y a qué hora. En "Reservás en una pantalla" la cancha se enciende al llegar el bloque; en la compu, además, la escena se acerca un poco mientras pasa (`animation-timeline: view()`, sin JavaScript ni `sticky`). Nunca llevan datos de un complejo real: van con la etiqueta "Ejemplo".
- **Portal, Rival en la home (`RivalSection`):** es la única parte del portal que va en Marino eléctrico (`#050a17` de fondo, verde `#19ff9c`, cortes en diagonal) en claro y en oscuro, porque es la puerta a Rival y adentro todo es así. Los valores se repiten ahí (`.home-rival`): los tokens `--rs-*` siguen viviendo solo en `.rival-stadium`.
- **Portal, confirmar la reserva (`/[slug]/reservar`) y la vuelta (`/reserva/[bookingId]/*`):** una sola columna de 480 px (`.rv-col`) sobre `ReservaDarkShell` (`.portal-ambient` + la columna), igual en el celular y en escritorio. Sin sesión, el ingreso es `LoginPanel`, una región de la misma pantalla, no un modal.
- **Botón fijo abajo (portal, debajo de `md`):** una barra de 78 px (1 px de borde + 12 + 52 + 12 + 1) en `z-30`, apoyada SIEMPRE sobre la barra de abajo (`bottom: var(--portal-tabbar-space)`): el área segura la pone la barra de abajo, no esta. Su contenedor lleva `data-fixed-cta` y `PortalFrame` suma esos 78 px a su relleno inferior con `has-[[data-fixed-cta]]:pb-[calc(var(--portal-tabbar-space)+78px)]`: sin JS que mida y sin depender de la sesión. Desde `md` el botón vuelve al flujo y el marco a 0 con `md:has-[[data-fixed-cta]]:pb-0` (`:has()` pesa más que `md:pb-0`, por eso el `md:` también lleva el `has`). Con la misma cuenta, `html:has([data-fixed-cta])` lleva `scroll-padding-bottom` en `globals.css` (0 desde `md`), para que el foco tabulado no quede detrás de la barra (WCAG 2.4.11). Si cambia el relleno o el alto del botón, cambian las tres: `ConfirmBookingButton`, `PortalFrame` y `globals.css`.
- **Hojas y áreas seguras:** la barra de abajo, la de "Reservar" y las hojas respetan `env(safe-area-inset-bottom)`. En el celu, la tarjeta de complejo del buscador va de a dos por fila; tres desde 768 px y cuatro desde 1200 px (`.ex-grid` de `explorar.css`).
- **Medidas por contenedor:** las columnas de una pieza que vive en una columna angosta se resuelven con `@container`, no con un breakpoint de viewport.
- **Contenedor de página:** lo pone `admin-layout-shell.tsx` y la página no agrega margen propio: `mx-auto w-full px-4 sm:px-6 lg:px-8`, tope de 1600 px (`max-w-[1600px]`) y `pt-2 lg:pt-8`. `/grilla` y `/reservas` son de ancho completo, con alto de pantalla y scroll interno. Un `max-w-*` en la página solo se justifica en un formulario o una lectura angosta.
- **Hueco de vista y encabezados (decisión del dueño, 2026-12-06, [`docs/producto/diseno-y-textos.md`](docs/producto/diseno-y-textos.md)):** la barra superior dice siempre dónde estás, en el teléfono y en la compu, y ninguna pantalla del panel abre con un título en el cuerpo (`AdminTitleBar`, `src/components/layout/admin-title-bar.tsx`). Lleva el nombre de la pantalla o las pestañas que la nombran ("Cuentas · Productos", "Personas · Turnos fijos"); en un detalle, la flecha "‹" de 44 px en lugar del logo (en la compu, "‹ Personas / nombre"); el dato de contexto en gris (en la compu al lado del nombre, "· 4 canchas"; en el teléfono, en una línea gris al principio del contenido, `PhoneContext`) y, a la derecha, la acción de la pantalla (`TitleBarAction`: el círculo verde con el ícono en el teléfono, el botón verde con su texto en la compu). El nombre de un detalle dice quién o qué ("Tomás Ibáñez", y debajo "sáb 14 mar · 19:00 · Cancha 1") y baja a un segundo renglón antes de cortarse. Lo de pocas veces no va en la barra ("Importar planilla" es un link al final de la lista de fijos). El `<h1>` queda en el contenido, `sr-only`. Lo portalizado existe recién después de hidratar: un test o una foto de regresión tiene que esperarlo, y una story lo ve con el decorador `withAdminHeader` (`src/test/storybook/`). El logo del teléfono se va en los detalles y donde la barra va llena (Caja, Turnos fijos, Reportes); donde queda mide 44 px de alto. Torneos y el super admin conservan su `PageHeader`.
- **Medidas por CSS, superficies por hook:** un cambio de disposición se resuelve con clases responsive o `@container`. Un hook de viewport (`useIsDesktop`) solo se justifica cuando el contenido se portaliza fuera del subárbol que el CSS oculta (un popover de Radix), y nunca para el estado inicial. "Escritorio" es `lg` (1024 px) en el CSS y en el hook.
- **Listas anchas:** una lista de una fila por elemento que a 1600 px queda estirada pasa a dos columnas en `lg` (`grid grid-cols-1 lg:grid-cols-2`, con `grid-cols-1` explícito) o a tabla.
- **Ritmo:** grilla de 4 px. Desde `lg`: padding de tarjeta 20 a 24 px, separación entre secciones de 24 px (`space-y-6`). **Panel en mobile (<`lg`): 12 px entre bloques (`space-y-3` / `gap-3`), 12 a 16 px de padding de tarjeta, 8 px entre la barra superior y el primer bloque y estados vacíos compactos (`py-6`)**: en un teléfono el aire entre componentes empuja el contenido fuera de pantalla (decisión del dueño, 2026-10-29). Celdas de tabla con `p-3`. Sin aire decorativo en tablas ni en la grilla.
- **Breakpoints:** los de Tailwind v4 (`sm` 640, `md` 768, `lg` 1024, `xl` 1280, `2xl` 1536). En `md` los campos bajan a 14 px y los botones a 40 px; en `lg` aparece el riel.
- **Piso:** el panel se diseña para la notebook del mostrador (ver `PRODUCT.md`) y no debe tener scroll horizontal a 375 px. En el teléfono, todo blanco táctil mide 44 px o más.
- **Capas (z-index):** barra superior 20 · riel 30 · barra inferior y velo de diálogo 40 · diálogo, sheet, popover, menú y tooltip 50 · toasts 100.
- **Scroll en touch:** con `pointer: coarse` no se dibuja barra de scroll (`scrollbar-width: none` en `@layer base`; una utilidad `scrollbar-thin` explícita sigue ganando). Con mouse no cambia.
- **Scroll interno:** una lista que scrollea adentro de una tarjeta (el catálogo y el ticket de Vender) lleva barra fina con las utilidades nativas de Tailwind: `scrollbar-thin scrollbar-thumb-muted-foreground/45 scrollbar-track-transparent`. La barra del sistema, en oscuro, es un bloque gris claro que pesa más que la lista. No se define una utilidad propia con un nombre que Tailwind ya usa.
- **Bandas de estado:** la banda de arriba (`StatusBanner`) es solo para lo que afecta el servicio: pago vencido, cuenta suspendida o cancelada, prueba terminada, servicio degradado; y "Confirmá tu mail" (`EmailVerifyBanner`). Es un aviso en modo banda (Components › Cards, "Aviso"): una tarjeta blanca con franja de color, dentro del margen de la página y arriba de todo el contenido. El período de prueba en curso no es una banda: vive en el riel (ver Navigation).

## Elevation & Depth

Híbrido y adaptativo. En claro la profundidad es **elevación**: sombras suaves en capas y un borde superior esmeralda tenue; las superficies de trabajo son opacas. En oscuro es **vidrio**: relleno blanco al 3 %, `backdrop-filter: blur(12px)`, sombra honda y, al pasar el mouse por algo clickeable, un resplandor esmeralda. Los fondos del marco (`.shell-bg`, `.content-area-gradient`) llevan degradés slate con resplandores esmeralda muy bajos y, en el marco, una retícula de 60 px que evoca una cancha.

El portal es el mundo del vidrio, en los dos temas: la profundidad sale de la receta de `.glass` (degradé translúcido, borde de 1 px, brillo interior arriba y sombra honda en oscuro o difusa en claro) sobre la luz de fondo `.portal-ambient`. Recetas y niveles: Colors › Portal de vidrio. Las superficies del panel siguen la regla de arriba; el portal no usa `.card-premium`.

### Shadow Vocabulary

- **Tarjeta en claro** (`box-shadow: 0 1px 2px rgba(2,6,23,.05), 0 4px 12px -4px rgba(2,6,23,.08), 0 12px 32px -12px rgba(2,6,23,.12)`, más `border-top: 2px solid rgba(5,150,105,.2)`): `.card-premium`, la superficie destacada por defecto.
- **Tarjeta en oscuro** (`box-shadow: 0 1px 0 rgba(255,255,255,.03) inset, 0 24px 50px -34px rgba(0,0,0,.9)` sobre `rgba(255,255,255,.03)` con `blur(12px)`): la misma receta en vidrio.
- **Tarjeta con levante** (`.card-premium-interactive`: al hover sube 4 px en 250 ms y suma un resplandor esmeralda): la llevan las tarjetas clickeables, que además suman `cursor-pointer`, y los KPI de `StatCard`, que levantan sin cursor de clic.
- **Tarjeta de trabajo** (`shadow-xs`): formularios, tablas y listas sobre `bg-card` con borde. Es la sombra más usada del panel; el botón `outline` lleva la misma.
- **Botones con relleno:** sin sombra de color ni salto al hover. El dueño pidió sacar el botón verde con sombra que se levanta (2026-12-01) y el rediseño de botones (2026-12-03) lo retiró del `Button`; solo `classicButtonClass` la conserva, en las vistas que quedaron como estaban.
- **Capas flotantes** (`shadow-lg` popover, `shadow-xl` menú, `shadow-2xl` diálogo y sheet): sobre un velo negro al 50 % (70 % en oscuro) con `backdrop-blur-xs`. El diálogo va al 95 % de opacidad con `backdrop-blur-md` y el menú al 90 %.

### Named Rules

**The Recipe Rule.** Una vista no inventa su sombra, su degradé ni su vidrio inline. Si la receta no existe, se agrega a `globals.css` con su par claro/oscuro y se documenta acá.

**The Opaque Work Rule.** En claro, lo que se trabaja (tarjetas, tablas, formularios) es opaco. La translucidez es del tema oscuro y de piezas flotantes puntuales (diálogo, menú).

## Shapes

Los escalones chicos salen del radio base `--radius: 0.5rem`: `sm` 4 px, `md` 6 px (ítems chicos, skeleton, tooltip) y `lg` 8 px (campos). `xl` 12 px (tarjetas destacadas, popovers, menús, estados vacíos) y `2xl` 16 px (diálogos en la compu, la banda del `PageHeader`) son los de Tailwind y no se mueven si cambia `--radius`; `.card-premium` calcula sus 12 px como `--radius` + 4 px. Botones, chips de opción, pastillas y avatares van en `rounded-full` (rediseño de botones, 2026-12-03). Los ítems del riel usan 10 px y la hoja de abajo del panel (los modales en el teléfono), 20 px en las dos esquinas de arriba. **El portal no usa estos escalones:** píldora para botones, chips y barras; 18 a 24 px en piezas internas (campo 18, hora 20); 28 a 36 px en tarjetas y hojas (barra de "Reservar" y tarjeta de vidrio 28, hoja 32).

El borde es de 1 px en `border-border` y lo aplica `globals.css` a todo. Tres firmas de forma se repiten: el **borde izquierdo de 3 px** que identifica el estado de un turno en la grilla (legible en densidad alta y para daltónicos, porque la posición no cambia), el **rayado diagonal** (135°, cada 6 px sobre `muted`) de lo bloqueado a propósito, y el **anillo inset** de 1 px de los badges.

## Components

Todas las primitivas viven en `src/components/ui/` y consumen solo tokens semánticos: por eso el cambio de tema no necesita parches por vista. Los íconos son Phosphor (`@phosphor-icons/react`), la única librería; sin clase de tamaño miden 24 px (regla en `globals.css`). Medidas: 18 px en los botones del panel (20 px en el de solo ícono), 18 px en un aviso, 14 px al lado de texto de 12 px (variaciones, links en línea), 12 px dentro de un badge y 20 px en la navegación.

### Buttons

Cada tipo de botón tiene su diseño, elegido por el dueño con fotos vista por vista ([decisión del 2026-12-02](docs/producto/diseno-y-textos.md)). Esto es del panel y de lo que mueve plata o es un sí o no en el portal; el resto del vidrio sigue con sus píldoras (Components › Portal de vidrio).

- **Shape y tamaño:** píldora (`rounded-full`), 14 px en peso 600. **48 px de alto en el teléfono y 40 px desde 768 px** (`h-12 md:h-10`), en todos los tamaños: `sm` solo achica el texto y el padding. Ningún botón mide menos. Palabra y, si lo tiene, ícono: el color nunca es la única pista.
- **Abre algo o pasa de paso (`default`):** verde `primary`; el ícono va en un círculo blanco pegado al borde (36 px, 32 px desde `md`; lo arma solo el botón según de qué lado esté el ícono). Sin ícono solo "Enviar invitación", "Agregar" (días cerrados) y "Guardar cambios" (reservas).
- **Secundario (`outline`):** blanca con contorno fino de 1,5 px en `foreground` al 30 %.
- **Deja la cancha sin uso (`neutral`):** relleno de tinta (`foreground`) con el ícono en un círculo del color de fondo; en oscuro se invierte solo. Es solo "Bloquear cancha" en la Nueva reserva: un bloqueo no mueve plata y no puede parecerse al verde que agenda o cobra (pedido del dueño, 2026-12-06).
- **Peligroso (`destructive`):** blanca con contorno rojo y texto `red-700`/`red-300`, con ícono. Solo abre la confirmación.
- **Mueve plata o no tiene vuelta atrás (`SlideToConfirm`, `src/components/actions/`):** en el teléfono se confirma **deslizando** el círculo hasta el final (verde, o rojo si es peligroso). Funciona con el dedo, el mouse y Enter; un toque solo no confirma y muestra "Arrastrá hasta el final"; si la acción falla, el círculo vuelve al principio y el error queda abajo. **Con mouse (`pointer-fine`) es un botón de un clic**: verde con el ícono en círculo, o contorno rojo. Un rótulo largo se parte en dos renglones (texto principal arriba y el detalle abajo, más chico). El "Volver" o "Cancelar" va debajo, en contorno.
- **Sí o no (`DecisionButtons`):** dos píldoras del mismo ancho; el "no" en gris (`secondary`) con flecha o cruz y el "sí" relleno (verde, o rojo `destructive-solid` si es delicado pero reversible: pausar una cancha, sacar un acceso) con tilde.
- **WhatsApp (`whatsapp`):** blanca con el ícono en un círculo verde (`--color-whatsapp`) y la palabra.
- **Copiar (`CopyField`):** el link adentro de la píldora y "Copiar" al final, en una sola pieza.
- **Solo ícono (`size="icon"`, `secondary`):** círculo gris de 48/40 px; lleva `aria-label` y `Tooltip`.
- **Botón de texto (`link`):** subrayado, sin fondo; el blanco táctil igual mide 48/40 px. Un link dentro de una frase sigue siendo link del texto.
- **`classicButtonClass`:** el botón de antes, solo para lo que el dueño eligió dejar como estaba (Caja › Productos y Reposición, "Quitar" un día cerrado). No se usa en nada nuevo.
- Un botón que mueve plata dice el efecto y el monto: "Cobrar $ 12.500", no "Confirmar" (en la reserva del portal dice "Pagar seña · $X", y "Pagar seña" a secas si el complejo oculta sus precios; en Mis reservas y en la vuelta con el pago pendiente, "Pagar la seña" sin monto). `bg-emerald-600` está bloqueado por ESLint (con texto blanco no llega a AA).
- **Hover / Focus:** el relleno baja al 90 % (el de contorno pasa a `accent`); al apretar se achica al 97 %. El foco es un anillo de 2 px en `ring` con 2 px de separación, que aparece sin transición. Los asíncronos usan `isLoading`: pelotita `TgBallSpinner` de 16 px más `disabled`, nunca un doble envío silencioso.

### Portal de vidrio: piezas y movimiento

Las primitivas del panel no se tocan. El portal tiene sus propias variantes y piezas, todas con los tokens `--portal-*` / `--glass-*` (ver Colors › Portal de vidrio). Cada pantalla se arma combinando estas piezas; el detalle de cada una está en esta sección y el de cada pantalla, en su brief.

**Piezas (todas existen en `src/`):**

- **Botón de píldora (`Button`, variantes `pill`, `pill-glass`, `pill-danger`, `pill-link`, `pill-chip`; tamaños `pill` 52 px, `pill-sm` 44 px, `pill-icon` 44 px, `src/components/ui/button.tsx`):** `rounded-full`, semibold. `pill` es el verde de acción (degradé `--portal-btn-a` → `--portal-btn-b`, texto `--portal-on-green`); `pill-glass` es vidrio; `pill-chip` marca lo elegido con el mismo verde (`aria-pressed` / `aria-checked`). Apretar: `scale(.985)` en `--dur-1` y, al soltar, vuelve con `--ease-toque`. Foco: contorno verde de 2 px a 3 px de separación. Un `Link` con `buttonVariants({ variant: 'pill' })` va siempre envuelto en `cn(...)`: sin `twMerge`, le ganan `rounded-lg` y `text-sm` de la base.
- **Cabecera (`PortalHeader`, `.portal-top*`; `SiteNav` es su re-export):** en el celu, el logo y el botón de tema sin fondo; desde 768 px, una píldora de vidrio de 60 px (`max-w` 1120) con los links al centro. Pasados 8 px de scroll se condensa una sola vez a 54 px, con más opacidad y sombra (solo `transform` y `opacity`). Variante `overlay` sobre el hero de la home. Con sesión, el menú de cuenta (`AccountMenu`, `glass-pop`) va en portal de Radix. `ThemeButton` abre el tema nuevo en círculo desde el botón con `document.startViewTransition` y `clip-path` (420 ms); sin soporte, cambia directo. `ThemeToggle variant="glass"` es el control segmentado de Cuenta; `variant="portal"` sigue existiendo porque el cajón del celu del panel lo usa.
- **Barra de abajo (`PlayerBottomNav`, `.portal-tabbar`, solo debajo de `md`, con y sin sesión):** píldora flotante de vidrio real de 66 px con Canchas, Rival (solo con el flag `rival`), Reservas y Cuenta. Una sola píldora (`[data-tabbar-pill]`) se traslada de una pestaña a otra con `--spring-pildora`; entre pantallas la lleva `<ViewTransition name="portal-tabbar-pill">`. El activo no se dice solo con color: va semibold. El ícono de la pestaña nueva hace su toque (0,86 → 1) solo cuando la pestaña cambió. Baja y sale cuando sube una hoja (`[data-glass-sheet]`), la barra de "Reservar" (`[data-reserve-bar]`) o hay un campo con foco. Quien está en la lista de RIVAL ve cuatro pestañas propias (Hoy, Canchas, Equipos, Perfil) y el miembro de un club que no está en la lista suma "Mi Club". No aparece en `/suspended`, `/reactivar`, con sesión de complejo ni, para quien está en la lista de RIVAL, en sus pantallas sin barra (`useBottomNavVisible`). Al bajar se compacta y vuelve al subir. `PortalFrame` reserva su espacio con `--portal-tabbar-space` (78 px + área segura).
- **Hoja (`GlassSheetContent`, `src/components/ui/glass-sheet.tsx`, sobre `Sheet` de Radix):** sube desde abajo con `--spring-hoja`, se arrastra desde la manija o la cabecera y se cierra si se arrastra más de un tercio de su alto o con velocidad hacia abajo; desde `md` es un panel centrado sin arrastre. Archivo aparte de `sheet.tsx` para que el panel no cargue `motion`. Con "reducir movimiento", fundido de 150 ms y sin arrastre. `GlassConfirmSheet` (`src/components/world/`) es el `ConfirmDialog` del portal, con la misma lógica (`useConfirmAction`) y la piel de hoja.
- **Barra de "Reservar" (`ReserveBar`, `.rbar`):** sube sobre la ficha al tocar una hora, con la cancha, el precio y el botón. Vidrio real, en portal a `<body>`, con el resorte hoja y arrastre hacia abajo para cerrarla; no es un diálogo (la página sigue usable). La barra fija de confirmar (`ConfirmBookingButton`) y la de Rival miden 78 px y llevan `glass-pop`.
- **Resultado (`PortalResult`, `src/components/world/PortalResult.tsx`):** la forma común de pendiente, error, "no encontrado", los `error.tsx` del jugador, referidos y reactivar. Insignia (verde, roja o de vidrio neutro), título, qué pasó, el turno en un ticket si lo hay y la salida en píldoras de 52 px (`RESULT_GO`, `RESULT_ALT`, `portal-result-classes.ts`). Ninguna insignia lleva ámbar. Columna de 480 px.
- **Reserva confirmada (`BookingSuccessCard` + `SuccessTicket`, `src/app/reserva/[bookingId]/exito/`, rediseño del 2026-12-11):** no es un `PortalResult`. Arriba, la gota de vidrio (`.rv-drop`: verde con luz arriba, reflejo suave abajo y borde de luz, sin brillo duro, tilde blanco grueso), "¡Reserva confirmada!" chico en verde y el turno como protagonista: el día y la hora a 32 px (40 desde `md`). Abajo, el pase (`.rv-pass`): el complejo y la cancha, la dirección con "Cómo llegar" en el mismo renglón (todo el renglón es el link) y, después del corte punteado con dos muescas, el talón con la plata. Sin seña arranca con "✓ Turno a tu nombre"; con seña, "✓ Seña pagada" con su monto; después "Pagás en el complejo" con el resto. Sin el precio total, sin calendario, sin "Ver mis reservas" (está en la barra) y sin mapa. Una sola acción principal, "Avisarle al grupo"; con RIVAL prendido, "Armar el partido" de vidrio debajo. El bloque de acciones es intercambiable (`primaryAction`) para el partido de RIVAL. Maquetas y decisiones: `.impeccable/mocks/2026-12-11-reserva-confirmada/`.
- **Foto del hero (`HeroBackdrop`, `src/components/world/HeroBackdrop.tsx`):** foto + desenfoque + velo + resplandores (ver Colors). La usa `PortalAuthFrame` (`/ingresar` y afines); `/para-complejos` tiene su propia cancha (ver su superficie); con `priority` es el LCP. Las fotos viven en `src/components/world/fotos/`.
- **Marco de ingreso (`PortalAuthFrame`):** cromo del portal, foto del hero sin reflejo y una columna centrada con la tarjeta de ingreso (`.pa-auth__card glass`). Las clases de campos, links y botones de ingreso están en `portal-auth-styles.ts` (`PORTAL_BUTTON_OUTLINE`, `PORTAL_LINK`, `GLASS_INPUT`), un módulo sin imports a propósito: importarlas desde el marco arrastraría su CSS y el cromo a la ficha, Rival y confirmar.
- **Esqueletos (`Skeleton variant="glass"`, `.skeleton-glass`):** una pieza de vidrio con el brillo de carga, con la forma exacta de lo que reemplaza.
- **Avisos (`[data-toast]` dentro de `[data-portal-glass]`):** bajan desde arriba con `--spring-hoja` en vidrio.
- **Barra fija y `Reveal`:** `Reveal` (`src/components/site/Reveal.tsx`) hace aparecer una sección al bajar, una vez.

**Movimiento.** Calmo (nada se mueve si nadie tocó nada), preciso y físico. Reglas generales: [`docs/producto/diseno-y-textos.md`](docs/producto/diseno-y-textos.md) (Movimiento del portal).

- **Tokens** (en `html:has([data-portal-glass])`): `--dur-1` 120 ms (toque, color), `--dur-2` 200 ms (fundidos, chips), `--dur-3` 320 ms (entradas de bloque), `--dur-4` 700 ms (entrada del hero); curvas `--portal-ease-out` `cubic-bezier(.2,.8,.2,1)` (lo que entra) y `--portal-ease-in` `cubic-bezier(.4,0,1,1)` (lo que se va); resortes en CSS `--spring-hoja` 380 ms, `--spring-pildora` 440 ms y `--spring-toque` 480 ms (curvas `--ease-hoja`, `--ease-pildora`, `--ease-toque`, con `linear()`). Un resorte se pasa de largo un 6 % como mucho.
- **Con qué:** CSS primero (`transition`, `@keyframes`, `animation-timeline`). Para navegar entre pantallas y elementos compartidos, `<ViewTransition>` de React 19 y `transitionTypes` de `<Link>`. `motion` (`motion/react`) solo para lo que necesita física y gestos: hojas que se arrastran y piezas que entran y salen de una lista. Va con `LazyMotion strict` y `MotionConfig reducedMotion="user"` en `PortalMotionProvider` (`src/components/site/`), que montan `PortalFrame` y la home y nunca `(admin)`; el arrastre (`domMax`) se carga en diferido recién al montar una hoja. Es la segunda excepción de la regla "sin librerías de animación" (la otra es `/onboarding`).
- **Piezas de movimiento** (se combinan, no se inventan otras sin escribirlas en este archivo): subir, aparecer al bajar, apretar, píldora que se desliza, hoja, reemplazo (un precio cambia por reemplazo, nunca contando de un valor al otro), escalonado, trazo, brillo de carga (el único bucle permitido), transformación, floración, reflejo y gota de vidrio.
- **Al confirmar una reserva:** el círculo del deslizable (o el que gira en "Confirmando tu pago…") vuela y se vuelve la gota con `--ease-toque`, y el pase sale de donde estaba el resumen de confirmar. No es `<ViewTransition>`: el `redirect` de la Server Action no arranca una transición de vista. La pantalla anterior anota dónde estaban el círculo y el resumen (`src/lib/booking/celebrate-arrival.ts`) y `CelebrateOnce` los hace volar desde ahí. Después se traza el tilde, florece el resplandor, suben el título, el día y la hora, baja el talón y sube "Avisarle al grupo": ~1 s, una vez por visita (`CelebrateOnce`). Llegando directo (vuelta de Mercado Pago ya confirmada), la gota aparece en su lugar con el resorte toque. `data-arrival` en `CelebrateOnce` le dice al CSS qué ya viene volando.
- **Decidido en F9:** fundido de 200 ms entre pantallas con `<ViewTransition>` (`PortalTransition`, `src/components/site/`, dentro de un `template.tsx` por grupo de rutas: un layout persiste y no tendría entrada ni salida) y `transitionTypes` en los `<Link>`; entrar a un detalle (`nav-forward`) entra 24 px desde la derecha y volver (`nav-back`), desde la izquierda; el resto, incluido el Atrás del navegador, es un fundido cruzado. La foto de la tarjeta de `/explorar` se transforma en la portada de la ficha con el nombre compartido `complejo-foto-<slug>` (`TenantCard`). Grano sobre el vidrio real (variable `--glass-grain`, un SVG en línea al 2 a 3 % de opacidad; `--glass-grain: none` lo apaga si en la medición cuesta). Brillo que sigue al puntero en el borde (`usePointerGlow`, `src/components/world/use-pointer-glow.ts`), solo en compu, en el buscador de la home y las tarjetas de planes. La barra de abajo se compacta al bajar y vuelve al subir.
- **Rendimiento:** solo `transform` y `opacity`; nunca el radio del desenfoque, sombras grandes ni anchos y altos. El elemento más grande de la primera pantalla nunca arranca escondido. Lo que `motion` suma al portal no pasa de unos 25 KB comprimidos y en `(admin)` suma cero.

**Accesibilidad del vidrio** (bloques fuera de `@layer` en `globals.css`, para ganarle a las utilidades):

- `prefers-reduced-motion`: lo que se desplazaba pasa a un fundido corto o aparece directo; nada queda escondido esperando una animación.
- `prefers-reduced-transparency` y navegadores sin `backdrop-filter` (`@supports not`): el vidrio pasa a un relleno casi opaco del color del tema y se sigue leyendo. Un vidrio armado con utilidades se suma a esas listas con `glass-pop`.
- `prefers-contrast: more`: vidrio opaco (`--portal-bg`) y bordes del 55 % de la tinta.
- Foco siempre visible (anillo verde de 2 px), objetivos de 44 px y contraste AA medido sobre el fondo real ya renderizado: la foto del hero cambia el resultado.

Las specs de cada pantalla del portal están en sus briefs: ver Specs por pantalla, al final de Components.

**The Quiet Ghost Rule.** Las acciones de una tarjeta del portal que no son la principal (Cancelar, Dejar reseña, Reservar de nuevo) van sin relleno de acción: píldora de vidrio o de tinta (`pill-link`, `pill-glass`), 44 px. Solo la próxima lleva verde ("Avisarle al grupo"). "Ausente" y "Esperando seña" son neutros: el rojo de error y el ámbar de "Queda 1" no se prestan.

### Chips

- **Alcance:** lo que sigue es del Mostrador. Los días y las horas de la reserva de la ficha (`DayList`, `HourGrid`) y los chips de tamaño del buscador son piezas del portal: están en [`src-app-public-slug.md`](.impeccable/surfaces/src-app-public-slug.md) y en Components › Portal de vidrio.
- **Style:** el badge de estado (`StatusBadge`) es una pastilla con tinte del tono al 10 % (15 % en oscuro), rótulo 800/300, anillo inset al 25 % (40 % en oscuro) e ícono de 12 px. El ícono, el rótulo y el tono de cada estado salen de una tabla única por dominio: `src/lib/booking/slot-visual.ts` para los turnos (grilla, reservas y detalle) y un `status-visual.tsx` por módulo para canchas, turnos fijos y equipo. Así el panel y el portal dicen lo mismo, y un badge nuevo no inventa su propio mapa de colores.
- **Dos recetas de "elegir" y nada más** (`src/components/ui/view-switch.ts`, aprobadas por el dueño el 2026-12-01). **Cambiar de vista** ("Grilla | Agenda", "Día | Semana", "Próximos | Pasados", "Cuentas | Productos", "Personas | Turnos fijos", las secciones de un torneo): el segmento gris (`VIEW_SWITCH_TRACK` + `viewSwitchItemClass`, también lo dibuja `ScrollTabs`) con la elegida en blanco, 44 px en el teléfono; ya no hay pestañas con subrayado. **Filtrar una lista o elegir una opción** (estados de la Agenda, "Dejaron de venir", los movimientos de Caja, el estado de los turnos fijos): el chip de `filterChipClass`/`choiceChipClass` (48 px en el teléfono, 40 con mouse), que baja de renglón (`flex-wrap`) y nunca se esconde en una tira con scroll. En la Agenda solo se muestran los estados con turnos (más el elegido); sin ninguno, no hay fila. Nada de píldoras rellenas de verde ni chips redondos de 32 px.
- **State:** las opciones elegibles (`RadioChip`) son tarjetas redondeadas de 48/40 px con contorno de 1,5 px y circulito; la elegida pasa a borde `primary`, fondo `primary` al 10 % (15 % en oscuro) y circulito lleno ("contorno que se rellena", 2026-12-03).
- **Circulito o tilde (Lazar, 2026-12-03):** las opciones de a dos por renglón llevan circulito; de a tres o más en fila (medios de pago, Todo / Turnos / Cantina, 30 % / 50 %…) y los filtros van sin circulito y la elegida suma un tilde (`choiceChipClass(active, { dot: false })`).
- **Segmentos de elección:** los que eligen una opción entre pocas usan `choiceChipClass` (`src/components/ui/segmented-control.tsx`), con el look de `RadioChip` y el peso como pista que no es color (semibold la elegida, medium el resto). Hoy: los atajos "Todo · Equipo 1 · Equipo 2" de la [Caja Rápida](docs/producto/caja-y-cantina.md) (botones con `aria-pressed` y el mismo chip), el método de pago, y en el alta "¿Cobraste algo ahora?", el tipo de reserva en el teléfono, "Repetición", "Precio", "Quién" y "Motivo"; también "Precio" en Editar turno y las horas de Mover turno. Lo elegido nunca va con relleno `primary` sólido: ese verde es del botón que cobra o confirma (The One Voice Rule). Al lado de "Cobrar", una pestaña en verde sólido hacía dos o tres losas gritando a la vez (refinamiento del 2026-10-31). La tira de días de la Grilla y su calendario usan el mismo borde y tinte para el día elegido, y borde punteado para hoy.

### Cards / Containers

- **Corner Style:** 12 px en las destacadas (`.card-premium`), 8 a 12 px en las de trabajo. `.card-premium` vive fuera de `@layer`, así que su radio, fondo, borde y sombra le ganan a cualquier utilidad (`rounded-lg`, `bg-*`, `shadow-*`) que se le sume; el padding sí lo pone cada uso.
- **Background:** `card` sobre el fondo slate; en oscuro, vidrio. No hay primitiva `Card`: la superficie es `.card-premium` o `bg-card` con borde.
- **Shadow Strategy:** ver Elevation & Depth. Una tarjeta de trabajo (formulario, tabla, lista) es `bg-card` con borde y `shadow-xs`; `.card-premium` es para lo destacado (el resumen de Caja, el encabezado de una página). Una lista nunca va en `.card-premium` (tarjetas y listas, 2026-12-05).
- **Lista (`ListCard`, `src/components/ui/list-row.tsx`; decisión del dueño, 2026-12-05, [`docs/producto/diseno-y-textos.md`](docs/producto/diseno-y-textos.md)):** una tarjeta de trabajo (`LIST_CARD`: borde, esquina de 12 px, `shadow-xs`) con el título adentro, arriba (Inter 600, 16 px), el dato chico a la derecha en gris ("4 personas", "$ 8.000 · 2 señas") y una línea fina debajo; las filas separadas por una línea fina. Con `scrollLabel`, la lista se recorre adentro. Nada de cajas dentro de la lista: lo que se agrupa se separa con una línea.
- **Border:** 1 px `border`; la destacada suma el borde superior esmeralda de 2 px.
- **Internal Padding:** 20 px (`p-5`) en `StatCard`, 24 px (`p-6`) en diálogos y tarjetas de formulario (20 px en el teléfono).
- **Formularios (decisión del dueño, 2026-12-04, [`docs/producto/diseno-y-textos.md`](docs/producto/diseno-y-textos.md)):** en una página (Canchas, Fijos, Ajustes) cada tema es su tarjeta de trabajo (`FormSection`, `src/components/ui/form-field.tsx`: `bg-card`, borde, `shadow-xs`, esquina de 12 px), con título en Inter 600 de 16 px y, si hace falta, una línea gris debajo; 12 px entre tarjetas, y adentro ni líneas ni otras cajas. Los botones van en su propia tarjeta al final (fija abajo donde ya lo era, como Canchas); un resumen al costado (Nuevo turno fijo, "Así lo ve el jugador") es su propia tarjeta. En un modal, las partes van con `ModalSection`: su título de 16 px y una línea fina de lado a lado entre una y otra; un modal chico sin títulos (Registrar movimiento) las separa solo con la línea.
- **KPI:** `StatCard` es el único formato de KPI: rótulo, cifra en Archivo tabular, ícono en cuadrado tintado y variación opcional. El total que resume una noche o un mes (Caja › Cuentas, Métricas) no es un KPI suelto: va como cifra en `font-display` de 30 px arriba de su tarjeta, sin ícono.
- **Encabezado de página (`PageHeader`):** banda de esquina 16 px con el degradé `.page-header-band`, ícono en cuadrado de 48 px con halo esmeralda, título en Archivo y acciones a la derecha. Queda solo en Torneos y en el super admin: el resto del panel dice su nombre en la barra superior (`AdminTitleBar`, ver Layout). Con `topBar`, debajo de `lg` no se dibuja: el título va a la barra superior.
- **Selector de día o de mes (`PeriodPicker`, `src/components/admin/PeriodPicker.tsx`; 2026-12-06):** una píldora en la barra con el calendario, la fecha y una flecha hacia abajo ("Hoy", "Jue 22", "Este mes"), sin flechas de anterior y siguiente. Al tocarla se abre la hoja de abajo del molde en el teléfono y un globo debajo de la píldora en la compu, con botones rápidos (las noches anteriores, los meses) y, si hace falta, el calendario del mes (`MonthGrid`, el mismo de `DatePicker`). Mirando otro día, la píldora marca el borde y en la compu suma "Volver a hoy" al lado. Lo usan Caja › Cuentas y Reportes.
- **Estados:** el vacío (`EmptyState`) es didáctico (ícono, qué es esto, una acción) con borde punteado, y ofrece la misma acción que la pantalla que lo rodea. El error dice qué pasó, qué podés hacer y qué hace el sistema mientras tanto; nunca "Algo salió mal" solo. `ErrorState` trae "Reintentar", y el 404 y el error de cada grupo de rutas se dibujan dentro de su marco, no en el 404 pelado de Next. La carga es un `.skeleton` con la silueta del contenido final, no un spinner de página.
- **Aviso (`Notice`, `src/components/ui/notice.tsx`; decisión del dueño, 2026-12-04, [`docs/producto/diseno-y-textos.md`](docs/producto/diseno-y-textos.md)):** un aviso es blanco y su color va en una franja a la izquierda y en el ícono, como el borde de los turnos en la grilla. Fondo `card`, borde de 1 px, esquinas de 8 px, `shadow-xs`, franja de 3 px del tono, ícono de 18 px del tono, título opcional en Inter 600 de 14 px (`foreground`) y texto de 14 px en `muted-foreground` (sin título, el texto va en `foreground`: es el aviso entero); una acción opcional abajo. El color del ícono sale de `TONE_ICON` y la franja de `TONE_ACCENT` (`src/lib/status-tone.ts`). Cuatro tonos: error (`destructive`, "algo no se pudo hacer", se anuncia con `role="alert"`), atención (`warning`), dato (`info`) y listo (`success`). En modo banda (`band`) lleva esquinas de 12 px, franja de 4 px y el botón a la derecha desde `sm`, y no se anuncia sola aunque sea roja (está en cada pantalla). Las filas de datos con color (totales, ganancia o pérdida, montos) y los textos de ayuda bajo un campo no son avisos. Un fondo de color es de los estados (`StatusBadge`), no de los avisos: nada de recuadros ámbar, rojos o verdes armados a mano, ni de texto naranja suelto para avisar algo.

### Tables

- **Encabezado:** 12 px, peso 500, mayúsculas con `tracking-wide`, en `muted-foreground`.
- **Filas:** celdas con `p-3`, separadas con `divide-y divide-border` y hover `bg-accent/50`. Nunca `slate-*` fijo: desaparece en oscuro.
- **Cifras:** alineadas a la derecha y tabulares. Si la fila abre un detalle, la fila entera es el blanco de clic, con foco visible.
- **Listas en el teléfono:** una lista de elementos con acciones (fijos, canchas, equipo, personas) es la misma fila en el teléfono y en la compu, con los botones abajo o a la derecha. `ResponsiveList` (tarjetas debajo de `lg`, tabla desde `lg`) queda para las tablas de datos que se comparan por columna.
- **Renglón de lista (`ListRow`, `src/components/ui/list-row.tsx`):** el renglón de todo el panel (aprobado el 2026-12-01; con franja desde el 2026-12-05, variante C de tarjetas y listas). 16 px a los costados (20 desde `lg`), 12 arriba y abajo, 56 px de alto mínimo. A la izquierda quién o qué en Inter 600 de 14 px (hasta dos renglones y después "…") y una línea gris de 12 px con el cuándo y el dónde (si no entra, baja a un segundo renglón antes de cortarse); a la derecha el monto (en `foreground`; en rojo y semibold si falta cobrar o devolver) y, abajo, **una sola** palabra de estado en su tono (`TONE_TEXT`). **La franja**: 3 px a la izquierda del color del estado (`rowStripe`, `TONE_BORDER`), el mismo idioma que el borde de los turnos en la grilla y que los avisos; sin estado queda el lugar en transparente. En una lista el estado no va en pastilla: franja y palabra. **Qué se toca:** si la fila lleva a otra pantalla o abre una lista o un detalle, se toca entera y lleva la flecha ›; si tiene botones propios, la fila no se toca y los botones van abajo (en la compu, en fila a la derecha); un menú ⋯ va a la derecha. El monto nunca se parte: si no entra, el botón baja de renglón. Nada de precio, badge y estado de cobro apilados. La fila de Hoy es la pieza propia de TurnoGol: arma su contenido a mano, con la misma franja y los mismos márgenes (`LIST_ROW_PAD`), y toda la fila abre el cobro, sin flecha.
- **Teléfono (`PhoneLink`, `src/components/ui/phone-link.tsx`):** un teléfono del panel se toca para escribir por WhatsApp (verde, con el ícono de mensaje). Sin número marcable queda como texto.

### Inputs / Fields

- **Style:** borde de 1 px `input` (3:1 contra la tarjeta; no es `border`, que solo separa), fondo `card`, esquina de 8 px, 44/40 px de alto, `px-3.5`, placeholder en `muted-foreground` al 60 %. En el portal el campo es `GLASS_INPUT` (`portal-auth-styles.ts`): 52 px, esquina de 18 px, 16 px también desde `md`, borde `border-portal-soft/70` (3:1) y fondo `portal-inner`.
- **Focus:** anillo de 2 px en `ring` con separación y el borde pasa a `primary`.
- **Rótulo, ayuda y opcional (`FormField` y, para una pregunta con opciones, `FormQuestion`):** el rótulo va arriba, siempre visible, en Inter 500 de 14 px y en `foreground`; nunca en mayúscula ni con ícono. La ayuda va debajo del campo (o de las opciones), en 13 px `muted-foreground`, y el error ocupa su lugar. Lo opcional dice "(opcional)" en gris al lado del rótulo; lo obligatorio no lleva marca (sin asteriscos). 20 px entre un campo y el siguiente. Los desplegables y las fechas usan la misma caja blanca que el campo (`FIELD_BOX`). Una nota gris en un recuadro que solo explica es texto de ayuda; lo que avisa algo es un `Notice`.
- **Error / Disabled:** el error de un campo va debajo del campo con `FieldError` (`src/components/ui/field-error.tsx`): 13 px, `red-700`/`red-300`, sin ícono, con `role="alert"`, y el campo lleva `aria-invalid`. El error al guardar no es texto suelto: es un aviso de error (`Notice`) arriba de los botones. Lo que salió bien se avisa con el toast de éxito, no con texto verde al lado del botón. Deshabilitado baja al 50 %. El rótulo es siempre visible (el placeholder es un ejemplo, "Ej: …", y tiene que entrar completo).
- **Plata:** todo campo de pesos es `MoneyInput`, que trabaja en centavos (controlado con `valueCents`/`onValueChange`, o no controlado con `defaultValueCents` + `name`, que viaja en un `<input type="hidden">`). Nunca `type="number"` ni `parseFloat` para plata; lo que no es plata (goles, stock, días, porcentajes, minutos) sigue con `type="number"`.

### Navigation

- **Riel (`AdminSidebar`, `lg` en adelante):** 72 px de ancho sobre `card` con borde derecho. En touch (sin hover) cada ítem mide 60×52 px: ícono de 20 px arriba y rótulo de 10 px abajo, siempre visible — en una tablet no hay hover y un ícono solo es una adivinanza. Con mouse (`pointer-fine`) el riel es solo íconos, y al pasar el mouse o tener el foco adentro se despliega en overlay a ~224 px (no empuja el contenido) mostrando el rótulo a la derecha de cada ícono, que no se mueve de su columna; abre en 200 ms con un delay de 120 ms para que cruzarlo con el mouse no lo dispare, cierra sin delay; `motion-reduce` no anima. Activo: fondo `primary` al 10 %, rótulo `emerald-800`/`emerald-300` e ícono `emerald-700`/`emerald-400`. Arriba de la navegación, entre el logo y los espacios, va el botón **Vender** (2026-10-26): relleno `primary` con ícono de bolsa, abre el modal de venta desde cualquier vista (la tecla V también) y se rotula igual que el resto (solo ícono con mouse, ícono+rótulo en touch); es una acción, no un destino, así que nunca queda "activo". Al pie van "Ayuda" y, debajo, Configuración, rotulada "Ajustes"; más abajo, el avatar de 44 px con la cuenta, que abre el tema y "Cerrar sesión" (no se despliega: no tiene ícono+rótulo). Durante la prueba, arriba de Ayuda va un ítem de 60×52 con anillo de 1 px: "Prueba" y los días que quedan, ya en dos líneas de texto y sin cambios al desplegar; pasa a ámbar desde el primer aviso de `TRIAL_ENDING_WARNING_DAYS`. Al dueño lo lleva a Facturación ("Activar plan"); al encargado solo le informa. En el cajón es una fila de dos renglones, para que los días no se corten. Un espacio puede agrupar varias rutas y resuelve su estructura interna con pestañas, nunca con submenús.
- **Barra superior (`AdminHeader`):** 60 px sobre `card` con borde inferior. Desde `lg`, nombre del complejo en microrrótulo a la izquierda y hueco de vista en el medio; debajo de `lg`, el isotipo (`LogoMark`, T en `foreground`, G en esmeralda) que lleva a Hoy, con 44 px de alto para tocar; se esconde cuando la vista marca `data-title-back` (un detalle o una barra llena, ver Layout). Sin tema ni campana de notificaciones: el tema vive en el menú de cuenta del riel y en el cajón, y las notificaciones en Ajustes.
- **Barra inferior (`AdminBottomNav`, debajo de `lg`):** fija, cuatro accesos de al menos 56 px de alto con ícono y rótulo de 11 px y, si el complejo vende en el buffet, **"Vender" en el medio** en un círculo `foreground` (negro en claro) que sobresale de la barra: Hoy · Grilla · Vender · Caja · Más (2026-12-03). Abre la venta; nunca queda "activo"; el cuarto, "Más", abre el menú (la hoja de abajo del molde de modales; en la tablet, un panel a la izquierda) con el resto de los espacios (no repite los tres de la barra), el período de prueba, "Ayuda" y Ajustes. El pie es compacto: el selector de tema sin rótulo visible (en 240 px el rótulo cortaba "Oscuro") y una fila con el email truncado y "Salir".
- **Pestañas (`ScrollTabs`):** el segmento gris de "cambiar de vista" (ver Chips), sin subrayado. Se deslizan en horizontal si no entran, con un degradé en el borde donde queda algo oculto.
- **Paginación (`Pager`):** una sola para todo el panel: "Mostrando 26–50 de 312", números con la primera y la última a mano, la actual en `foreground` sólido, "Anteriores"/"Siguientes" apagados en su lugar cuando no hay adónde ir. Nada de scroll infinito en el panel.
- **Portal:** la cabecera en píldora, el pie, la barra de abajo, el menú de cuenta, las hojas y los avisos están en Components › Portal de vidrio.
- **Candado de rol:** lo que el encargado no puede usar se ve con candado y el tooltip "Solo el dueño" en vez de desaparecer (hoy, Configuración).

### Dialogs, Sheets and Toasts

- **Diálogo: un solo molde** (decisión del dueño, 2026-12-04, [`docs/producto/diseno-y-textos.md`](docs/producto/diseno-y-textos.md)). `DialogContent` con tres piezas: `DialogHeader` (fija), `DialogBody` (lo único que scrollea, 20 px a los costados y 24 en la compu) y `DialogFooter` (fijo abajo, blanco, separado con la sombra suave `.dialog-footer`, sin línea ni franja; lleva los botones del rediseño y, arriba de ellos, el aviso de error de la acción).
  - **En el teléfono (hasta 767 px)** sale desde abajo como hoja: esquinas de 20 px arriba, manija gris, área segura abajo y un alto tope que deja ver un poco de la pantalla de atrás. Se cierra deslizándola hacia abajo desde la manija o la cabecera, con la X o tocando afuera donde se puede; el deslizamiento pasa por la X, así que lo que frena el cierre (un cobro viajando, una venta sin confirmar) lo sigue frenando. Con el teclado abierto, la hoja sube con él (`visualViewport`, `use-sheet-gestures.ts`). Entra en 300 ms.
  - **Desde 768 px** va centrado, con fade y zoom de 95 a 100 % en 200 ms; o como panel lateral de alto completo (`placement`: Ayuda a la derecha, el menú "Más" de la tablet a la izquierda).
  - **Cabecera combinada** (confirmar, cargar un dato, cobrar): título centrado (Inter 600, 18 px) con el texto corto debajo, también centrado, y una línea fina abajo. Un texto de más de una o dos líneas va al cuerpo. Si hay un menú ⋯, va a la izquierda.
  - **Cabecera con ícono** (listas, detalles y hojas): ícono de color en un cuadrado de 44 px a la izquierda, título y texto alineados a la izquierda. Las listas van de borde a borde, sin pie.
  - **La X** va arriba a la derecha en un círculo gris de 48 px (40 en la compu), siempre al final del orden de foco.
  - **Anchos en la compu:** 480 px confirmar, cargar, listas y el cobro de un turno (`size="default"`, [Caja Rápida](docs/producto/caja-y-cantina.md): una columna, sin scroll en 1366 × 768); 672 px registrar un movimiento y reponer stock (`wide`); los modales de trabajo conservan el suyo (`work`: Vender, Cobrar turnos, Nueva reserva y Producto; "+ Cantina" del cobro es una vista dentro del mismo modal).
  - Escape y la X cierran. El error de la acción es un aviso de error (`Notice tone="error"`, con `role="alert"`) arriba de los botones del pie; el texto rojo de un aviso o de un campo es `red-700`/`red-300`, nunca `text-destructive` (sobre la superficie oscura da 3.87:1). Personas y Caja › Productos llevan el molde con sus botones de antes.
- **Confirmar o deshacer:** la fricción crece con el costo, en tres escalones. Lo reversible y barato se hace ya y ofrece "Deshacer" en el toast, solo si existe la acción inversa de verdad. Lo costoso pero explicable pasa por `ConfirmDialog` con sus consecuencias listadas. Lo que mueve plata o no tiene vuelta atrás se confirma deslizando (`SlideToConfirm`; con mouse, un clic) y **ya no se tipea una frase** (decisión del dueño, 2026-12-03: cancelar un turno fijo y sacar un acceso dejaron de pedir "CANCELAR" o el email); lo delicado pero reversible (pausar una cancha, sacar un acceso) son dos píldoras con el "sí" en rojo. La única frase que queda es la de borrar la cuenta del jugador, que pide tipear su email (`phraseMatch="email"`, ver el brief de `(player)`). En el diálogo destructivo el botón rojo va separado del cancelar. Nunca `window.confirm()` ni `alert()`.
- **Hojas del panel:** el menú "Más" y Ayuda usan el mismo molde (`DialogContent` con cabecera con ícono): en el teléfono salen desde abajo; desde 768 px, Ayuda es un panel derecho de 384 px y el menú, uno izquierdo de 240 px (desde `lg` no existe: está el riel). `Sheet` queda para el portal.
- **Toast** (decisión del dueño, 2026-12-04, [`docs/producto/diseno-y-textos.md`](docs/producto/diseno-y-textos.md)): tarjeta blanca (`card`) con borde, esquinas de 16 px y `shadow-lg`; el ícono va en un círculo de 36 px con el tinte del tono (verde éxito, rojo error, gris el neutro); título en Inter 600 de 14 px y descripción de 13 px en `muted-foreground`. "Deshacer" es el botón `outline` y la X mide 44 px en el teléfono. **Dónde:** en el teléfono, arriba de la barra de abajo, sin taparla (`html:has([data-admin-bottom-nav])` en `globals.css`); con un diálogo abierto, arriba de la pantalla para no tapar los botones del pie; en la compu, abajo a la derecha. Éxito se va a los 4 s; error queda hasta que se cierra; con acción, 10 s. El texto dice qué pasó y qué sigue. Un "Guardado" es un toast de éxito.
- **Tooltip:** pastilla `foreground` sobre `background` (se invierte con el tema), 12 px, aparece a los 300 ms con el mouse y enseguida con el foco. Obligatorio en íconos solos, candados de rol y botones deshabilitados ("¿por qué no puedo?").
- **Guía en contexto:** como mucho un elemento de guía visible por pantalla (`Coachmark` o una pista), que se descarta con un clic y no vuelve. Nada de tours modales de bienvenida.

### Specs por pantalla

Lo de arriba es lo que comparten todas las pantallas. La spec de cada pantalla vive en el brief de su ruta, en `.impeccable/surfaces/`, y `impeccable context --target <ruta>` la carga solo cuando se trabaja en esa pantalla. Una pantalla nueva no suma su sección acá: va a su brief.

| Pantalla                                                           | Brief                                                                                                   |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| La ficha del complejo y su reserva en una pantalla                 | [`src-app-public-slug.md`](.impeccable/surfaces/src-app-public-slug.md)                                 |
| La vuelta de la reserva (`/reserva/[bookingId]`)                   | [`src-app-public-slug.md`](.impeccable/surfaces/src-app-public-slug.md)                                 |
| Confirmar la reserva y el ingreso del jugador                      | [`src-app-auth-ingresar.md`](.impeccable/surfaces/src-app-auth-ingresar.md)                             |
| Home                                                               | [`src-app-home.md`](.impeccable/surfaces/src-app-home.md)                                               |
| Cromo del portal (cabecera, pie y barra de abajo)                  | [`src-components-site-portalshell-tsx.md`](.impeccable/surfaces/src-components-site-portalshell-tsx.md) |
| Páginas para complejos (`/para-complejos`, planes, blog y legales) | [`src-app-business-para-complejos.md`](.impeccable/surfaces/src-app-business-para-complejos.md)         |
| El grupo del jugador: Mis reservas, Mi cuenta y Eliminar la cuenta | [`src-app-player.md`](.impeccable/surfaces/src-app-player.md)                                           |
| Grilla de turnos y Placa para historias                            | [`src-app-admin-grilla.md`](.impeccable/surfaces/src-app-admin-grilla.md)                               |
| Agenda (`/reservas`)                                               | [`src-app-admin-reservas.md`](.impeccable/surfaces/src-app-admin-reservas.md)                           |
| Tablero de Hoy                                                     | [`src-app-admin-dashboard.md`](.impeccable/surfaces/src-app-admin-dashboard.md)                         |
| Canchas                                                            | [`src-app-admin-canchas.md`](.impeccable/surfaces/src-app-admin-canchas.md)                             |
| Caja › Cuentas y Caja › Productos                                  | [`src-app-admin-caja.md`](.impeccable/surfaces/src-app-admin-caja.md)                                   |
| Métricas                                                           | [`src-app-admin-analiticas.md`](.impeccable/surfaces/src-app-admin-analiticas.md)                       |
| Superadmin (Pulso, Complejos y Jugadores)                          | [`src-app-super-admin-super-admin.md`](.impeccable/surfaces/src-app-super-admin-super-admin.md)         |

## Do's and Don'ts

### Do:

- **Do** usar solo tokens semánticos en las primitivas (`bg-card`, `text-foreground`, `border-border`, `bg-primary`, `ring-ring`). La paleta cruda de Tailwind entra solo para semántica de dominio, y a través de `src/lib/status-tone.ts`.
- **Do** pintar cada estado con color, ícono y texto (`StatusBadge`, `slot-visual.ts`), con el vocabulario único de estados: el panel y el portal dicen lo mismo. En una lista, el estado es franja más palabra (`ListRow`), no pastilla; la pastilla queda para el detalle. En Hoy, la Grilla y la Agenda el color es de la plata (rojo lo jugado y no cobrado, verde lo pagado) y lo que todavía no se jugó va en gris, sin franja.
- **Do** ponerle tope de alto y scroll propio a una lista que puede ser larga (`ScrollRegion`, o `scrollLabel` en `ResponsiveList`): hasta 36 rem o el 65 % de la pantalla, con el encabezado de la tabla pegado arriba y el paginador afuera, a la vista. Una página que se estira con cuarenta filas deja lo que viene abajo a metros (pedido del dueño, 2026-09-26). Hoy lo tienen el catálogo, lo que más salió y los movimientos de stock de Productos, los movimientos de Cuentas, Personas, Turnos fijos y el historial de un jugador; la Agenda scrollea adentro desde `lg` con su propio armado.
- **Do** probar cada pantalla en claro y en oscuro, con contraste medido: 4,5:1 en texto y 3:1 en componentes (la suite a11y de Storybook corre en los dos temas).
- **Do** mantener el movimiento de los controles del panel en 200 ms o menos, animando transform, opacidad, color o sombra, nunca ancho, alto ni posición. Las excepciones de hoy: la hoja al abrir (300 ms; también la de los modales en el teléfono), el levante de `.card-premium-interactive` (250 ms), el pulso de un turno nuevo (600 ms, una vez) y el punto que late en el botón "Cobrar $X" de Hoy (pedido del dueño, 2026-09-25). `prefers-reduced-motion` congela todo desde `globals.css`: una animación nueva tiene que verse bien congelada.
- **Do** colgar el nombre, los controles y la acción de una vista en la barra superior (`AdminTitleBar` o `AdminHeaderSlot`) en vez de sumar filas de encabezado.
- **Do** reservar 48 px de blanco táctil debajo de 768 px en botones y chips (`h-12 md:h-10`; campos y filas, 44 px) y dejar la fila entera clickeable cuando abre un detalle.
- **Do** escribir en voseo, en sentence case y con el vocabulario de pantalla de `PRODUCT.md`; mayúsculas solo en microrrótulos de una o dos palabras con `tracking`.
- **Do** construir todo lo nuevo del portal en vidrio (ver Colors › Portal de vidrio y Components › Portal de vidrio), con las recetas y las piezas que ya existen en `globals.css`, `src/components/world/` y `src/components/ui/glass-sheet.tsx`, y una sola acción verde por pantalla.
- **Do** dejar `PortalWorld` y `portal-world.css` donde están: siguen montados en `src/app/(public)/[slug]/(perfil)/layout.tsx` y dan los tokens de los campos de la ficha. Ninguna pantalla nueva los usa.
- **Do** mantener las compuertas del portal en verde: `tests/unit/portal-world-tokens.test.ts` hashea los tokens del panel (cambiarlos a propósito actualiza el hash en el mismo PR; `@theme` suma los `portal-*`), `tests/unit/hero-accent-contrast.test.ts` y la suite a11y de Storybook en los dos temas. El contraste del vidrio se mide sobre el píxel ya renderizado, nunca sobre el token.
- **Do** marcar el error en el campo o la casilla que falló, con el mensaje debajo.
- **Do** decir lo elegido en la reserva con relleno verde y tilde o estado: nunca solo color. Cada estado de una hora se dice con palabra ("N libres", "Queda 1", "Libre", "Señando", "Completo") y lo que no se puede elegir se ve y se explica en vez de desaparecer.
- **Do** resolver las columnas de una pieza que vive en una columna angosta con `@container`, no con un breakpoint de viewport.
- **Do** darle a cada vacío o error del portal su causa, qué hacer y una salida (reintentar, otro día, hablar con el complejo) arriba del pliegue.
- **Do** marcar con `data-fixed-cta` todo botón fijo abajo del portal (hoy `ConfirmBookingButton` y la barra fija de Rival, `FixedCta`) y sumar su alto real (78 px) a la cuenta de `PortalFrame` y al `scroll-padding-bottom` de `globals.css` en el mismo PR; nunca medirlo con JS ni colgarlo de la sesión.
- **Do** dejar el estado que depende del reloj del visitante (hoy, abierto o cerrado, qué horas quedan) en una isla de cliente con un esqueleto del mismo alto, y marcar la sección de reserva con `data-state`.
- **Do** poner `data-portal-glass` (lo ponen `PortalFrame`, la home, `src/app/(business)/layout.tsx` y `PortalAuthFrame`) en toda pantalla del portal: sin el marcador no hay tokens `--portal-*` ni `--glass-*`. Los tokens cuelgan de `html:has([data-portal-glass])` y `html.dark:has([data-portal-glass])`, nunca de `:root` ni de `.dark`: el panel no los ve. En Tailwind son `portal-*` (`text-portal-ink`, `bg-portal-inner`).

### Don't:

- **Don't** reemplazar este mundo por uno austero de papel y tinta, sin fondos ni sombras (la dirección "Tablero de partidas", descartada por el dueño el 2026-09-23).
- **Don't** llamar "deuda" a un turno no cobrado, ni pintar de rojo un turno que todavía se está jugando: el rojo es de lo jugado y no cobrado (principio 3 de `PRODUCT.md`). La urgencia se dice con color y texto; el único movimiento es el punto que late en el botón "Cobrar $X" de Hoy (pedido del dueño, 2026-09-25). El anillo que respiraba alrededor de toda la celda de la Grilla (`.slot-alarm-ring`) se eliminó el 2026-09-24 y no vuelve.
- **Don't** usar emerald-500 o emerald-600 como texto sobre claro, ni texto blanco de 14 px sobre emerald-600 o amber-600.
- **Don't** escribir hex inline en JSX, ni sombras, degradés o vidrio inline; tampoco `dark:` sueltos para arreglar una primitiva: se arregla el token.
- **Don't** poner `bg-white` como fondo de página, ni `text-black`/`bg-black`. En el portal el fondo sale de `.portal-ambient` (sobre `--portal-bg`); en el panel, de `bg-background`.
- **Don't** armar vidrio de portal con valores inline ni inventar uno: `.glass`, `.glass-painted`, `.glass-pop` y los tokens `--glass-*` / `--portal-*` de `globals.css` son la receta. Un vidrio armado con utilidades (una barra fija, un menú) lleva `glass-pop` para entrar en las listas de respaldo de accesibilidad.
- **Don't** apilar más de tres capas de vidrio real visibles en el celu (ver Presupuesto), ni poner `backdrop-filter` en lo que se repite en una lista, ni alrededor de un `position: fixed`: el `backdrop-filter` hace de bloque contenedor y el `fixed` se ubica contra el vidrio. Lo fijo (la barra de "Reservar", la hoja, el menú de la cuenta, los avisos) va en portal de Radix o a `<body>`.
- **Don't** deshabilitar un botón del portal con opacidad ni dejarlo deshabilitado sin explicación.
- **Don't** delimitar un campo, una casilla o un `outline` del portal con `portal-inner-line`: con 1,2:1 no llega a los 3:1 de WCAG 1.4.11. Va `border-portal-soft/70` (`GLASS_INPUT`).
- **Don't** delimitar un campo del panel con `border-border` ni con `border-input/NN`: el primero da 1,5:1 y el segundo se mezcla con la tarjeta y baja del 3:1 de WCAG 1.4.11. Va `border-input` entero, y el hover va a `hover:border-muted-foreground`.
- **Don't** poner dos acciones verdes en una pantalla del portal. La hora, el día o el chip elegidos son estado y no cuentan; el verde de acción es la píldora principal (la barra de "Reservar", "Pagar seña", "Avisarle al grupo" en el éxito). Un verde que no es acción ni lugar disponible es decoración: no va.
- **Don't** mostrar una cuenta regresiva ni prometer una confirmación a quien vuelve de pagar: los cortes de la espera dicen dónde mirar (Mis reservas) y a quién escribir (el complejo). Lo que el jugador comparte (el mensaje al grupo) nunca lleva montos.
- **Don't** usar el ámbar del portal (`--portal-warn*`) para otra cosa que "Queda 1" y los avisos: ni para "Señando" (es una espera, va con borde punteado), ni para decorar, ni para la hora elegida.
- **Don't** esconder las horas completas ni los días cerrados: se ven, deshabilitados y dichos ("Completo" tachado, "Cerrado").
- **Don't** usar `CourtCard` en una página del portal: es la tarjeta del panel y del onboarding; la ficha usa `CourtTile`.
- **Don't** elegir las columnas de las horas con un breakpoint de viewport donde la reserva vive en una columna angosta: la fila de horas es una grilla de cuadrados (`.hgrid`, 4 por fila) y la de días se desliza.
- **Don't** agregar librerías de animación (las excepciones son `/onboarding` y, desde el 2026-11-13, el portal: `motion` en `LazyMotion`, con los límites de [`docs/producto/diseno-y-textos.md`](docs/producto/diseno-y-textos.md); el panel sigue sin librería) ni loops infinitos fuera del skeleton, de la web comercial y del punto de "Cobrar $X" en Hoy.
- **Don't** usar el placeholder como rótulo, emojis como íconos estructurales ni fechas ISO o anglicismos de dashboard ("Revenue", "Booking") frente al usuario.
- **Don't** mostrar un número verificable que no salga de datos reales (prueba social, escasez, contadores): lo trucho descubierto destruye la confianza para pagar la seña y es publicidad engañosa (Ley 24.240).
