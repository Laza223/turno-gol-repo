# Auditoría de campos de formulario

Sistema para saber qué campos de la app (texto, número, plata, teléfono, fecha, hora, listas, casillas, subida de fotos, buscadores) tienen un problema **antes** de que lo encuentre un complejo o un jugador, y para que lo arreglado no pueda volver. Armado el 2026-12-09.

## El problema que resuelve

Un campo mal hecho no tira error: guarda un número equivocado, pierde lo que se escribió o hace zoom en el iPhone, y la suite sigue en verde. Los casos reales que encontró esta auditoría (ver "Lo que se encontró") pasaron todos los tests: la cantidad de turnos del pack se multiplicaba al corregirla, "Hoy" del calendario usaba la hora del aparato, un mail rechazado por el servidor borraba lo escrito, y el buscador público leía `?lat=` vacío como la latitud cero.

## Cómo volver a correrla

```bash
pnpm audit:campos              # inventario completo por zona, con las señales de alarma
pnpm audit:campos --crudos     # solo los <input>, <select> y <textarea> sueltos, con archivo y línea
pnpm audit:campos --json       # lo mismo en JSON (para scripts)
pnpm audit:campos:check        # compara contra la línea base: falla si apareció algo nuevo
pnpm audit:campos --write-baseline   # después de ARREGLAR campos: baja la línea base
```

El mismo chequeo corre dentro de `pnpm test` (`tests/unit/campos-guard.test.ts`), así que lo corre el CI en cada PR. No usa navegador ni base de datos.

## Qué mira el inventario

Recorre `src/` con el compilador de TypeScript (no con expresiones regulares sobre el texto) y lista cada control: los primitivos de `src/components/ui/` (`Input`, `Textarea`, `Checkbox`, `MoneyInput`, `IntegerInput`, `PhoneInput`, `Combobox`, `SelectMenu`, `DatePicker`, `QuantityStepper`, `SegmentedControl`, `ChoiceCards`, `RadioChip`, `ImageUploader`…) y los `<input>`, `<select>` y `<textarea>` crudos. Torneos queda aparte: está detrás de un flag apagado y fuera de alcance.

| Señal                             | Qué quiere decir                                                                                                           | Entra al `--check`                     |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| `crudo-select`                    | `<select>` del navegador: se ve distinto en cada aparato y en el iPhone abre la rueda del sistema                          | sí                                     |
| `crudo-textarea`                  | `<textarea>` suelto: sin el borde, el foco ni los 16 px del sistema                                                        | sí                                     |
| `crudo-input:<tipo>`              | `<input>` suelto en vez del primitivo. `:search`, `:radio`, `:checkbox`, `:file`, `:email`…                                | sí                                     |
| `dinero-sin-money-input`          | Un campo que habla de plata (precio, monto, seña…) y no es `MoneyInput`                                                    | sí                                     |
| `email-sin-tipo` / `tel-sin-tipo` | Un mail o teléfono sin `type="email"` / `type="tel"`: el celular no ofrece el teclado correcto                             | sí                                     |
| `sin-etiqueta`                    | Sin `id`, `aria-label` ni `<label>` alrededor: un lector de pantalla no sabe qué es                                        | sí                                     |
| `numero-sin-borrador`             | Un número que hace `Number(e.target.value)` directo: al borrar para escribir otro, `Number('')` es 0 y el valor salta solo | sí                                     |
| `fuente-menor-16`                 | Letra de 14 o 15 px en el celular (`text-sm`, `text-[15px]` sin un `text-base` antes): iOS hace zoom al enfocar            | sí                                     |
| `coerce-number`                   | `z.coerce.number()` en un esquema: un campo vacío llega como `''` y vale 0                                                 | sí (cada uso está revisado, ver abajo) |
| `info:*`                          | Avisos que se listan pero no frenan nada (número sin `min`, contraseña sin `autoComplete`)                                 | no                                     |

**La línea base solo puede bajar.** `docs/testing/campos-baseline.json` guarda cuántas señales de cada tipo hay en cada archivo. Un campo nuevo con una señal rompe el test. Un campo arreglado también lo rompe hasta que se regenera la línea base (así no se puede volver a ensuciar). Regenerarla es un diff que se ve en el PR.

## Lo que se encontró y se arregló

Primero lo que guardaba datos mal o rompía el uso; después lo visual.

### Datos mal o perdidos

| #   | Dónde                                                                                    | Qué pasaba                                                                                                                                                            | Arreglo                                                                                                                                                    |
| --- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Cantidad de turnos del pack (cobro de abonado, nueva reserva de abonado, cobro rápido)   | Para cambiar 4 por 8 había que borrar el 4: el campo quedaba vacío, valía 0, saltaba a 1 y el 8 terminaba en 18. El total a cobrar se multiplicaba                    | `IntegerInput` (nuevo): el campo se puede vaciar mientras se escribe, bloquea `e + - . ,` y sube al mínimo al salir                                        |
| 2   | Invitar al equipo, Datos del complejo, Mercado Pago (mail del pagador), Cambiar mi mail  | Si el servidor rechazaba (mail repetido, por ejemplo), React 19 reseteaba el formulario y se perdía todo lo escrito; en Invitar, el rol elegido volvía al de arranque | `useSubmittedValues` (nuevo): el campo vuelve a mostrar lo último que se envió                                                                             |
| 3   | Calendario (`DatePicker`), botón "Hoy"                                                   | Usaba la hora del aparato (no la de Argentina) y no respetaba el mínimo: en "fin" de un turno fijo podía dejar una fecha anterior al inicio                           | "Hoy" usa el día de Argentina, respeta mínimo, máximo y día fijo de la semana, y se apaga si ningún día cercano se puede elegir. Nuevo `max` y `clearable` |
| 4   | Calendario sin valor                                                                     | Abría en el mes del aparato                                                                                                                                           | Abre en el mes de Argentina                                                                                                                                |
| 5   | Buscador público (`/api/public/search`)                                                  | `?lat=&lng=` llegaba vacío, valía 0 y se calculaba la distancia hasta el Golfo de Guinea; `?maxPrice=` vacío filtraba por "precio máximo 0" y no mostraba nada        | Un número vacío es "sin filtro". Test que lo cubre                                                                                                         |
| 6   | Evento en la grilla y "Ir a otra fecha" de la grilla                                     | Usaban el `<input type="date">` del navegador (formato y calendario distintos en cada aparato, sin mínimo)                                                            | `DatePicker` y `MonthGrid` del sistema                                                                                                                     |
| 7   | Hora "Desde/Hasta", cancha, plan, frecuencia (turno, abonado, reprogramar)               | `<select>` del navegador: en el iPhone abre la rueda del sistema y se ve distinto al resto                                                                            | `SelectMenu` del sistema (opciones deshabilitadas incluidas)                                                                                               |
| 8   | Super-admin: días de prueba, % de seña, anticipación, auto-completar, canchas facturadas | `Number(e.target.value)` directo: al vaciar el campo valía 0 y se podía guardar un 0 sin querer                                                                       | `IntegerInput` con su mínimo y máximo                                                                                                                      |
| 9   | Super-admin: precio especial del bot (Plus) y cotización mensual de 8+ canchas           | Campos de plata como `type="number"` con pesos decimales convertidos a mano (`Math.round(Number(x) * 100)`): sin separador de miles ni relectura en palabras          | `MoneyInput`, que devuelve centavos enteros                                                                                                                |

### Móvil y accesibilidad

| #   | Dónde                                                           | Qué pasaba                                                                                                                             | Arreglo                                                                                                                         |
| --- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| 10  | Recuperar contraseña (mail) y Nueva contraseña (los dos campos) | Letra de 14 px: el iPhone hace zoom al tocar el campo y la pantalla queda agrandada                                                    | `text-base md:text-sm` (16 px en el celular)                                                                                    |
| 11  | Calculadora de `/precios` ("Otro")                              | Letra de 15 px, mismo zoom                                                                                                             | 16 px                                                                                                                           |
| 12  | Super-admin (campos de soporte)                                 | `text-sm` sin base de 16 px                                                                                                            | La clase común `inputCls` pasa a `text-base md:text-sm`                                                                         |
| 13  | `PhoneInput`                                                    | La búsqueda de país no ignoraba tildes, no se movía con el teclado (flechas y Enter) y no avisaba de su estado a un lector de pantalla | Búsqueda sin tildes, navegación con flechas/Enter, rol `combobox`, error con `FieldError`, filas de 44 px en el celular         |
| 14  | Notas, motivos y comentarios (8 formularios del panel)          | `<textarea>` suelto con estilos distintos en cada uno                                                                                  | `Textarea` (nuevo): la caja de `Input`, 16 px en el celular, error con `aria-invalid`                                           |
| 15  | Casillas del panel (5)                                          | `<input type="checkbox">` del navegador: 16 px, borde casi invisible                                                                   | `Checkbox` (nuevo): 20 px, borde de 3:1, tilde de la marca, sigue siendo un input real (entra al `FormData`, barra espaciadora) |
| 16  | Mail de "Cambiar mi mail" y de Datos del complejo               | `<input>` suelto sin `inputMode` ni sin apagar la mayúscula automática                                                                 | `Input` con `type="email" inputMode="email" autoCapitalize="none"`                                                              |
| 17  | Buscadores de Personas y de vincular contacto                   | `<input type="search">` suelto                                                                                                         | `Input` (con `enterKeyHint="search"`: el teclado dice "Buscar")                                                                 |

### `z.coerce.number()`: los 14 usos están revisados

| Dónde                                     | Veredicto                                                                                                |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `abonados/nuevo/actions.ts` (4)           | Se llama con un objeto de números ya armado en el cliente, no con `FormData`: no llega `''`. Sin cambios |
| `api/public/search/route.ts` (7)          | **Era un bug** (#5). Arreglado                                                                           |
| `api/public/geo/localidades/route.ts` (1) | `?limit=` vacío da 400 (el mínimo es 1): falla a la vista, no guarda un cero. Sin cambios                |
| `reviews/review.schema.ts` (1)            | `limit` vacío da 400; `offset` vacío es 0 (el valor correcto). Sin cambios                               |
| `rival/rival.schema.ts` (1)               | `offlineCount` lo calcula el cliente (`rival-form.ts`) y 0 es un valor válido. Sin cambios               |

## Lo que sigue en la línea base, y por qué

No son deuda olvidada: cada uno tiene un motivo. Si el motivo deja de valer, se migra y se baja la línea base.

| Dónde                                                                                       | Qué es                                    | Por qué sigue así                                                                                                                                                                      |
| ------------------------------------------------------------------------------------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Login, Recuperar contraseña (mail), Nueva contraseña (ver `crudo-input:email` / `dinamico`) | `<input>` suelto                          | Las pantallas de acceso tienen un sistema visual propio (botón propio, ver `.claude/rules/server-actions.md`). Ya cumplen los 16 px y el `autoComplete` correcto                       |
| `AceptarTerminosForm`, `RivalCheckbox`, `SearchSheets` (casillas, radios y búsqueda)        | `<input>` suelto                          | Piel de vidrio del portal del jugador (`.pa-checkrow`, `GLASS_INPUT`): el primitivo del panel no combina. Hay guardas de 16 px propias en `tests/unit/mobile-field-font-size.test.tsx` |
| `CalculadoraClavo` (`/precios`)                                                             | `<input type="text" inputMode="numeric">` | Piel del portal; el valor se vuelve número a mano                                                                                                                                      |
| `LeaveReviewButton`                                                                         | `<textarea>`                              | Piel de vidrio del portal, con contador de 500 caracteres                                                                                                                              |
| `ReservasHeaderBar`                                                                         | `<input type="search">`                   | Barra densa de escritorio (`lg:h-8`) con botón de limpiar adentro                                                                                                                      |
| `InviteStaffDialog`                                                                         | `<input type="radio">`                    | Tarjeta de elección: el `<label>` entero es el área de toque (≥ 44 px)                                                                                                                 |
| `ImportarFijosForm`, `PlayerPhotoField`                                                     | `<input type="file">`                     | Ocultos (`aria-hidden`): los dispara un botón visible con nombre                                                                                                                       |
| Super-admin: `tenants-filters`, `ForceStatusSection`                                        | `<select>`                                | Herramienta interna de escritorio; las stories y los specs e2e (`TG-HP-303/305/306`) los manejan como `<select>`                                                                       |
| `coerce-number` (14)                                                                        | `z.coerce.number()`                       | Revisados uno por uno (arriba)                                                                                                                                                         |

## Checklist por tipo de control

Se usa al crear o revisar un campo. Lo que dice **(iPhone)** no se puede probar en un navegador de escritorio: ver "A probar en iPhone".

| Control                          | Visual                                                                 | Móvil (390 px)                                                             | Comportamiento                                                                    | Dato que devuelve                                                          | Accesibilidad                                                        |
| -------------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Texto (`Input`, `Textarea`)      | Altura 44 px (40 en escritorio), borde, foco con anillo, error en rojo | Letra de 16 px (iOS no hace zoom) **(iPhone)**                             | Se puede borrar y reescribir                                                      | Lo escrito, sin espacios de más; vuelve a mostrarse si el servidor rechaza | `<label>` o `aria-label`; error con `role="alert"`                   |
| Mail / teléfono                  | Igual                                                                  | `type="email"` / `type="tel"` y `inputMode`: teclado correcto **(iPhone)** | No se pone mayúscula sola                                                         | Mail en minúscula; teléfono en formato `+54 …`                             | Etiqueta                                                             |
| Número entero (`IntegerInput`)   | Igual                                                                  | `inputMode="numeric"`                                                      | Se puede vaciar mientras se escribe; respeta mínimo y máximo; no deja `e + - . ,` | Entero, nunca 0 por haber vaciado                                          | Etiqueta                                                             |
| Plata (`MoneyInput`)             | Igual                                                                  | Teclado numérico                                                           | Separador de miles mientras se escribe; relee en palabras arriba del umbral       | **Centavos, entero**                                                       | Etiqueta                                                             |
| Lista (`SelectMenu`, `Combobox`) | Igual que un campo                                                     | El panel se abre dentro de la pantalla **(iPhone)**                        | Flechas, Enter, Escape; opciones deshabilitadas                                   | El `value` de la opción                                                    | `aria-label` si no hay `<label>`; el nombre incluye el valor visible |
| Fecha (`DatePicker`)             | Igual que un campo                                                     | Calendario dentro de la pantalla                                           | "Hoy" respeta mínimo/máximo; "Borrar" solo si es opcional                         | `YYYY-MM-DD` (día de Argentina)                                            | Botón con nombre                                                     |
| Casilla (`Checkbox`)             | 20 px, borde 3:1                                                       | Dentro de un `<label>` de 44 px                                            | Se tilda con el rótulo y con espacio                                              | `on` en el `FormData`                                                      | El rótulo es el nombre                                               |
| Radio / tarjeta de elección      | Estado marcado visible                                                 | Área de toque ≥ 44 px                                                      | Flechas cambian la opción                                                         | El `value` elegido                                                         | `fieldset`/`legend` o `role="radiogroup"`                            |
| Foto (`ImageUploader`)           | Vista previa                                                           | Botón de 44 px                                                             | Recorta y achica antes de subir                                                   | URL de R2                                                                  | Botón con nombre                                                     |
| Buscador                         | Lupa y botón de limpiar                                                | `enterKeyHint="search"` **(iPhone)**                                       | Enter busca                                                                       | Texto buscado                                                              | `aria-label`                                                         |

## Qué se probó

| Qué                           | Cómo                                                                                                                                                                                                                                           | Resultado |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| Detector                      | `tests/unit/campos-guard.test.ts`: 11 pruebas (líneas base + qué ve el detector)                                                                                                                                                               | Verde     |
| Cada dato mal de la tabla 1–9 | Un test por caso, que **falla sin el arreglo** (verificado antes de arreglar los de la tabla 1, 2 y 5): `integer-input`, `forms-keep-values-on-error`, `date-picker-hoy`, `public-search-route`, `phone-input`, `textarea-checkbox-primitives` | Verde     |
| Formularios que cambiaron     | `booking-form-modal`, `abonado-edit-dialog`, `booking-edit-dialog` (adaptados a `SelectMenu` con `tests/helpers/select-menu.ts`)                                                                                                               | Verde     |
| Formato, lint, tipos, knip    | `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm knip`                                                                                                                                                                                | Ver el PR |
| Storybook                     | Historias nuevas de `Textarea`, `Checkbox` e `IntegerInput`; las de los formularios cambiados                                                                                                                                                  | Ver el PR |

## A probar en iPhone

Ningún navegador de escritorio reproduce estas cosas. Con la rama del PR desplegada en el entorno de prueba (o con `pnpm dev` y la IP de la compu desde el iPhone):

1. **El zoom al tocar un campo.** Abrí `/login`, `/forgot-password`, `/reset-password` (con un enlace de recuperación) y `/precios` (campo "Otro" de la calculadora). Tocá cada campo: la pantalla **no** tiene que agrandarse. Mismo chequeo en el panel: Invitar al equipo, Reserva nueva, Cobrar.
2. **El teclado no tapa las listas.** En la grilla, abrí "Reserva nueva" y tocá "Desde": el panel de horas tiene que verse entero, no por detrás del teclado. Repetí con "Cancha", "Frecuencia" y el selector de país del teléfono (que además tiene un buscador: ahí sí sale el teclado).
3. **La tecla de Enter.** En Personas, escribí en el buscador: el teclado dice "Buscar" y Enter busca. En un formulario con un solo campo, Enter envía.
4. **Autocompletado.** En el panel (campos `Input`) no tiene que aparecer la barra de contraseñas, tarjetas ni direcciones. En `/login` sí aparece, y es del sistema (la llave de contraseñas): no se puede sacar.
5. **Teclado correcto.** En teléfono sale el teclado numérico con `+`; en mail sale el que tiene `@`; en cantidad de turnos y días, el numérico. Plata, el numérico con coma.
6. **Casillas.** Tocar el texto al lado de la casilla la tilda (no solo el cuadradito). Probar en Facturación → "Dar de baja" y en Horarios.
7. **Fotos.** Subir el logo desde la galería y desde la cámara: tiene que achicar y subir sin recargar.

## Lo que esta auditoría NO cubre

- **El teclado que sube las barras flotantes de arriba y abajo** (`data-hide-while-typing`, fondo de `html`/`body`): lo resuelve otra sesión. No se tocó.
- **Los íconos de autocompletado** (llave, tarjeta, ubicación): los pone el sistema operativo; no se pueden sacar.
- **Torneos**: está detrás de un flag apagado.
- **Las pantallas que arman campos a mano con `<div role="textbox">`** (no hay ninguna al día de hoy; el inventario no las vería).
- **Otros elementos fijos que tapen un campo** (barras, banners, el botón de WhatsApp): ver el PR; no se encontró ninguno distinto de los que ya maneja la otra sesión.
- **Regresión visual**: ninguna de las 10 fotos de `VISUAL_REGRESSION.md` pasa por un campo cambiado (los cambios están en modales, popovers y formularios que las fotos no abren). Si la corrida del PR dice otra cosa, se regeneran con el flujo de ese documento.

## Pendiente de decisión del dueño

- **Borde de los campos del panel.** El borde de `Input` mide cerca de 1,5:1 contra la tarjeta; la regla de accesibilidad de contraste de controles (WCAG 1.4.11) pide 3:1. Las casillas nuevas ya cumplen. Subir el borde de todos los campos cambia el aspecto de todo el panel: es una decisión de diseño, no se tomó acá.

## Cómo agregar un campo nuevo sin romper la guarda

1. Usá el primitivo de `src/components/ui/` que corresponda (la tabla de arriba). Si no existe uno, **no pegues un `<input>`**: avisá y se crea.
2. `pnpm audit:campos --crudos` no tiene que listar tu archivo.
3. Si tenés que usar uno suelto (piel del portal, por ejemplo), regenerá la línea base (`pnpm audit:campos --write-baseline`) y explicá el motivo en el PR.

## Archivos

| Archivo                                                               | Para qué                                                           |
| --------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `scripts/audit-campos/lib.mjs`                                        | Detector (TypeScript compiler API) y comparación con la línea base |
| `scripts/audit-campos/inventario.mjs`                                 | La línea de comandos                                               |
| `docs/testing/campos-baseline.json`                                   | La línea base, por archivo y por señal                             |
| `tests/unit/campos-guard.test.ts`                                     | El candado y las pruebas del propio detector                       |
| `src/components/ui/integer-input.tsx`, `textarea.tsx`, `checkbox.tsx` | Primitivos nuevos                                                  |
| `src/hooks/use-submitted-values.ts`                                   | Mantiene lo escrito cuando el servidor rechaza                     |
| `tests/helpers/select-menu.ts`                                        | `pickOption` / `optionsOf` para probar un `SelectMenu`             |
