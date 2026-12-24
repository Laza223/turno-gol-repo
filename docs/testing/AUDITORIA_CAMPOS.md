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

### `z.coerce.number()`: los 18 usos están revisados

| Dónde                                     | Veredicto                                                                                                |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `abonados/nuevo/actions.ts` (4)           | Se llama con un objeto de números ya armado en el cliente, no con `FormData`: no llega `''`. Sin cambios |
| `api/public/search/route.ts` (7)          | **Era un bug** (#5). Arreglado                                                                           |
| `api/mobile/v1/complexes/route.ts` (3)    | Un parámetro vacío se descarta antes del esquema: "no vino", nunca un cero. Con test                     |
| `api/mobile/v1/bookings/route.ts` (1)     | `?page=` vacío es "no vino": primera página. Con test                                                    |
| `api/public/geo/localidades/route.ts` (1) | `?limit=` vacío da 400 (el mínimo es 1): falla a la vista, no guarda un cero. Sin cambios                |
| `reviews/review.schema.ts` (1)            | `limit` vacío da 400; `offset` vacío es 0 (el valor correcto). Sin cambios                               |
| `rival/rival.schema.ts` (1)               | `offlineCount` lo calcula el cliente (`rival-form.ts`) y 0 es un valor válido. Sin cambios               |

## Lo que sigue en la línea base, y por qué

No son deuda olvidada: cada uno tiene un motivo. Si el motivo deja de valer, se migra y se baja la línea base.

| Dónde                                                                                       | Qué es                                    | Por qué sigue así                                                                                                                                                                      |
| ------------------------------------------------------------------------------------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Login, Recuperar contraseña (mail), Nueva contraseña (ver `crudo-input:email` / `dinamico`) | `<input>` suelto                          | Las pantallas de acceso tienen un sistema visual propio (botón propio, ver `.claude/rules/server-actions.md`). Ya cumplen los 16 px y el `autoComplete` correcto                       |
| `AceptarTerminosForm`, `RivalCheckbox`, `SearchSheets` (casillas, radios y búsqueda)        | `<input>` suelto                          | Piel de vidrio del portal del jugador (`.pa-checkrow`, `GLASS_INPUT`): el primitivo del panel no combina. Hay guardas de 16 px propias en `tests/unit/mobile-field-font-size.test.tsx` |
| `ClaimForm` (entrega al dueño, `/entrega/[token]`)                                          | `<input type="checkbox">`                 | Piel oscura del alta (`SIGNUP_INPUT_CLASS`): la casilla del panel usa fondo de tarjeta y no combina. Casilla de 24 px dentro de un rótulo de 44 px                                     |
| `Cierre` en `escenas-cierre.tsx` (`/para-complejos/armar`, nombre del complejo, opcional)   | `<input type="text">`                     | Piel propia de la experiencia de venta (`.xp-input`, estilo mostrador): el primitivo del panel no combina. 16 px, `autoComplete="organization"` y un solo campo en todo el recorrido  |
| RIVAL Fase 1: `ArmarSections` (`/rival/armar`), `NicknameSheet`, `GuestSheets` y `GridLinkParts` (elegir cancha y buscar el turno por nombre, en Armar y La cancha) | `<input type="radio">`, `<select>`, `<input type="text">` | Piel Dark Stadium (`.rs-input`, `.rs-option`, `stadium.css`, ver `DESIGN.md`): el primitivo del panel no combina. 16 px, alto de 48 px, la opción entera es el área de toque y el apodo o el nombre llevan contador de 18 |
| RIVAL Mis Fijos: `FijoSheets` (nombre del grupo y hora, `/rival/fijos/[id]`) | `<input type="text">`, `<input type="time">` | Misma piel Dark Stadium (`.rs-input`): 16 px, alto de 48 px; el nombre lleva contador de 24 |
| RIVAL Hoy: `VenueRequestSheet` ("Pedí tu cancha": complejo, localidad e Instagram del complejo) | `<input type="text">` | Misma piel Dark Stadium (`.rs-input`): 16 px, alto de 48 px |
| RIVAL Mi Club: `ClubSheets` (nombre e iniciales del club, sucesor al salir) y `ClubPickers` (número "Otro", `/rival/club`) | `<input type="text">`, `<input type="radio">` | Misma piel Dark Stadium (`.rs-input`, `.rs-option`): 16 px, alto de 48 px; el nombre lleva contador de 24 y el número va del 12 al 99 |
| RIVAL bloquear y denunciar: `PersonSheets` (motivo de la denuncia y "Bloquear también") | `<input type="radio">`, `<input type="checkbox" role="switch">` | Piel Marino eléctrico (`.rs-court-opt`, `.rs-switch`): el primitivo del panel no combina. La opción entera es el área de toque |
| RIVAL Se busca: `MatchSearchPanel` (WhatsApp al publicar un aviso) | `<input type="tel">` | Misma piel Marino eléctrico (`.rs-input`): 16 px, alto de 48 px |
| RIVAL Armar: `ListSheet` (pegar la lista de WhatsApp, `/rival/armar`) | `<textarea>` | Misma piel Marino eléctrico (`.rs-input`): 16 px. El texto se lee en el teléfono y no se manda ni se guarda |
| `CalculadoraClavo` (`/precios`)                                                             | `<input type="text" inputMode="numeric">` | Piel del portal; el valor se vuelve número a mano                                                                                                                                      |
| `LeaveReviewButton`                                                                         | `<textarea>`                              | Piel de vidrio del portal, con contador de 500 caracteres                                                                                                                              |
| `ReservasHeaderBar`                                                                         | `<input type="search">`                   | Barra densa de escritorio (`lg:h-8`) con botón de limpiar adentro                                                                                                                      |
| `InviteStaffDialog`                                                                         | `<input type="radio">`                    | Tarjeta de elección: el `<label>` entero es el área de toque (≥ 44 px)                                                                                                                 |
| `ImportarFijosForm`, `PlayerPhotoField`                                                     | `<input type="file">`                     | Ocultos (`aria-hidden`): los dispara un botón visible con nombre                                                                                                                       |
| Super-admin: `tenants-filters`, `ForceStatusSection`                                        | `<select>`                                | Herramienta interna de escritorio; las stories y los specs e2e (`TG-HP-303/305/306`) los manejan como `<select>`                                                                       |
| `coerce-number` (18)                                                                        | `z.coerce.number()`                       | Revisados uno por uno (arriba)                                                                                                                                                         |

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

El 9 y 10 de diciembre de 2026, sobre la rama de esta auditoría.

| Qué                                  | Cómo                                                                                                                                               | Resultado                                                                                                                                                                      |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Formato, lint, tipos, knip           | `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm knip`                                                                                    | Verdes                                                                                                                                                                         |
| Suite unitaria completa              | `pnpm exec vitest run tests/unit src`                                                                                                              | 670 archivos y 8573 tests en verde (medición histórica del 2026-12-09/10; los números se mueven con cada PR)                                                                                                                                             |
| Detector y candado                   | `tests/unit/campos-guard.test.ts`                                                                                                                  | Verde                                                                                                                                                                          |
| Datos mal (filas 1 a 5)              | `integer-input`, `forms-keep-values-on-error`, `date-picker-hoy`, `public-search-route`. Los de las filas 2 y 5 se vieron fallar antes del arreglo | Verdes                                                                                                                                                                         |
| Formularios que cambiaron de control | `booking-form-modal`, `abonado-edit-dialog`, `booking-edit-dialog`, `phone-input`, `textarea-checkbox-primitives`                                  | Verdes                                                                                                                                                                         |
| Storybook de las zonas tocadas       | Runner de Vitest con Chrome                                                                                                                        | 160 archivos y 764 pruebas en verde; 1 archivo que no se tocó no llegó a cargar. El CI corre todas                                                                             |
| En navegador, 375 px, claro y oscuro | `Textarea`, `Checkbox` e `IntegerInput` en Storybook, midiendo lo dibujado                                                                         | Letra de 16 px; casilla de 20 px con rótulo de 44 px y borde de 7:1; borrar el número y escribir 8 deja 8                                                                      |
| Revisión adversarial                 | Otro agente, sin el contexto de quien programó                                                                                                     | Sin errores de datos ni de plata. Se arreglaron un `id` repetido en la vista semana, un tilde corrido, la X de borrar en un calendario deshabilitado y dos huecos del detector |

Quedó sin cambiar: en "Varias fechas" de un evento, el calendario abre siempre en el mes en curso; para un turno de otro mes hay que avanzar a mano.

## A probar en iPhone

Ningún navegador de escritorio reproduce estas cosas. Con la rama del PR desplegada en el entorno de prueba (o con `pnpm dev` y la IP de la compu desde el iPhone):

1. **El zoom al tocar un campo.** Abrí `/login`, `/forgot-password`, `/reset-password` (con un enlace de recuperación) y `/precios` (campo "Otro" de la calculadora). Tocá cada campo: la pantalla **no** tiene que agrandarse. Mismo chequeo en el panel: Invitar al equipo, Reserva nueva, Cobrar.
2. **El teclado no tapa las listas.** En la grilla, abrí "Reserva nueva" y tocá "Desde": el panel de horas tiene que verse entero, no por detrás del teclado. Repetí con "Cancha", "Frecuencia" y el selector de país del teléfono (que además tiene un buscador: ahí sí sale el teclado).
3. **La tecla de Enter.** En Personas, escribí en el buscador: el teclado dice "Buscar" y Enter busca. En un formulario con un solo campo, Enter envía.
4. **Autocompletado.** En el panel (campos `Input`) no tiene que aparecer la barra de contraseñas, tarjetas ni direcciones. En `/login` sí aparece, y es del sistema (la llave de contraseñas): no se puede sacar.
5. **Teclado correcto.** En teléfono sale el teclado numérico con `+`; en mail sale el que tiene `@`; en cantidad de turnos y días, el numérico. Plata, el numérico con coma.
6. **Casillas.** Tocar el texto al lado de la casilla la tilda (no solo el cuadradito). Probar en Facturación → "Dar de baja" y en Horarios.
7. **Fotos.** Subir el logo desde la galería y desde la cámara: tiene que achicar y subir sin recargar.
8. **Barras pegadas abajo.** Con el teclado abierto, que no tapen el campo que estás escribiendo: Canchas → editar una cancha (barra de guardar), vender en la cantina (barra de cobro), la reserva online (botón de confirmar) y la grilla con horarios seleccionados. Estas no se esconden solas al escribir (`data-hide-while-typing` lo tienen la barra de navegación, el encabezado y la barra del alta).

## Lo que esta auditoría NO cubre

- **El teclado que sube las barras flotantes de arriba y abajo**: lo resolvió aparte el PR #699. No se tocó.
- **Los íconos de autocompletado** (llave, tarjeta, ubicación): los pone el sistema operativo; no se pueden sacar.
- **Torneos**: está detrás de un flag apagado.
- **Lo que el detector no puede ver**: un `className` armado con una constante o con `cn(...)` desde otra variable (si la constante trae `text-sm`, `fuente-menor-16` no lo nota), un `onChange={handler}` con el handler definido aparte (`numero-sin-borrador` solo mira lo que está escrito en el propio `onChange`) y los campos hechos con otro elemento (un `<div role="textbox">`). Hoy no hay ninguno de esos casos en el repo; si aparece uno, se amplía el detector y se agrega la prueba en `tests/unit/campos-guard.test.ts`.
- **Las pantallas enteras con la app corriendo**: lo visual se miró en Storybook, componente por componente. No se recorrió la app con datos porque no había base local prendida.

## El borde de los campos

El borde de `Input` medía cerca de 1,5:1 contra la tarjeta y la regla de contraste de controles (WCAG 1.4.11) pide 3:1. El dueño vio la comparación y decidió subirlo a 3:1. El cambio del token entró en #705; esta rama pasa al borde nuevo los campos que no lo usaban: ingreso, recuperar y cambiar contraseña, y los del super admin.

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
