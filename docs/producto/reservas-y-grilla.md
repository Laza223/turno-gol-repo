---
tema: Reservas, canchas y Grilla
verificado: 2026-12-26
codigo:
  - src/modules/bookings
  - src/modules/courts
  - src/modules/match-calls
  - src/modules/tenants/tenant.lifecycle.ts
  - src/modules/tenants/public-availability.ts
  - src/shared/time/operating-day.ts
  - src/shared/constants.ts
  - src/shared/jobs/definitions.ts
  - src/shared/jobs/workers/auto-complete-bookings.worker.ts
  - src/shared/jobs/workers/expire-pending-booking.worker.ts
  - src/shared/jobs/workers/generate-abonado-slots.worker.ts
  - src/shared/db/schema/bookings.ts
  - src/shared/db/schema/courts.ts
  - src/shared/db/schema/enums.ts
  - src/lib/booking
  - src/components/booking
  - src/hooks/use-booking-realtime.ts
  - src/app/(admin)/grilla
  - src/app/(admin)/reservas
  - src/app/(admin)/canchas
  - src/app/(admin)/settings/horarios
  - src/app/(admin)/settings/reservas
  - src/app/(public)/[slug]
  - src/app/reserva
  - src/app/api/public/story
  - src/lib/story-image
  - src/modules/tenants/story-summary.ts
  - src/app/(admin)/dashboard/_components/FreeTurnsShareCard.tsx
  - src/hooks/use-new-booking-alerts.ts
  - supabase/migrations
---

# Reservas, canchas y Grilla

> Fuente de verdad sobre reservas, canchas y Grilla. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR.

## Qué es

El jugador reserva un turno de una hora desde el link web del complejo (turnogol.app/[slug]), sin app. El dueño o el encargado ve todo en la Grilla (canchas en columnas, horas en filas), carga turnos a mano, cobra y cancela. La seña por MercadoPago es opcional por complejo. Este doc cubre canchas, precios por franja, horarios, ciclo de vida de un turno, la Grilla y la Agenda. Abonados, caja y MercadoPago tienen su propio doc.

## Cómo funciona hoy

### Canchas

- Rutas: `/canchas` (lista y editor). `/settings/canchas` es solo un redirect (src/app/(admin)/settings/canchas/page.tsx). Se puede crear, editar, pausar y reactivar. No hay borrado ni soft delete: los casos raros los resuelve soporte.
- Formato: de Fútbol 4 a Fútbol 11 (`courts.format`, entero con CHECK 4 a 11, default 5). La capacidad no se carga: se deriva como formato x 2 al crear y al editar (src/modules/courts/court.service.ts). `tenants.court_formats` guarda los formatos del complejo para los filtros públicos; un complejo puede mezclar formatos.
- Superficie: enum `surface_type` con `synthetic_grass`, `natural_grass`, `cement`, `tile`. Cobertura (`is_covered`) e iluminación (`has_lighting`) son booleanos aparte. No existen "indoor", "caucho" ni "parcial".
- Estado: `court_status` `online` / `offline` (en pantalla Activa / Pausada). No existe "en mantenimiento".
- Fotos: hasta 6 por cancha, 2 MB cada una, a R2 con key `tenant/courts/courtId/uuid.webp`. El alta también tiene la sección Fotos (se suben al crear); en edición cada foto se guarda al elegirla.
- Alta: pide Nombre, Formato (default Fútbol 5), Superficie y precio del turno. Si quedan horas sin precio, el formulario corta en el cliente y dice cuántas faltan (src/app/(admin)/canchas/components/CourtForm.tsx).
- La lista de Canchas es una tabla con una fila por cancha (miniatura, nombre, precio del turno, "En tu perfil", Pausar/Reactivar, Editar). El editor es una página con secciones y Guardar al pie.
- Las canchas se ordenan por `created_at`, no en "orden natural" (Cancha 2 antes que Cancha 10).
- Pausar (`toggleCourtStatusAction`): pide confirmación, avisa el impacto y ofrece "Deshacer". Una cancha pausada no recibe turnos nuevos (`lockCourtOrThrow` la rechaza, también en la carga manual del staff) y los jugadores no la ven. Los turnos y fijos ya cargados NO se cancelan solos: el dueño los gestiona.
- Pausar no baja el cobro: la cuota de canchas facturadas (`billed_courts`) la baja el dueño a mano en Facturación. Reactivar por encima de lo facturado exige confirmar (`confirmBillingChange`). No hay techo de canchas por plan.

### Precios por cancha

- `courts.pricing` es un JSONB `{rules:[{days, from, to, price}]}`: puntos de corte horarios sin límite, un precio por franja, en centavos de ARS (entero positivo), mínimo una regla; `to` admite 00:00 como medianoche. No hay precio por duración (src/modules/courts/court.schema.ts, src/modules/courts/pricing-grid.ts).
- Editor simple: dos preguntas de sí o no ("¿Cobrás distinto a la noche?" con "desde las", y "¿Algún día cobrás distinto?" con chips de días; propone viernes a domingo y deja al menos un día al precio de siempre). Hasta cuatro precios, barra "Así queda la semana", sin botón "Aplicar". Si el precio cargado no entra en esas preguntas se muestra "Ajustar hora por hora" y un botón "Pasar a un precio simple" con "Deshacer". Nunca se reescribe un precio en silencio.
- El editor hora por hora es la opción avanzada. El guardado comprime celdas consecutivas de igual precio (`compressGridToRules`). Sin precio en alguna hora activa no se guarda.
- Al ampliar el horario o abrir una cancha vieja con huecos, las horas activas sin precio se completan con `fillGridGaps` (hora anterior del mismo día, hora siguiente, misma hora de otro día, precio más frecuente). El editor de canchas usa los cuatro pasos y muestra el detalle; el guardado de Horarios usa solo los dos primeros (mismo día, para no copiar tarifas de otro día) y avisa lo que queda hueco. Si la cancha nunca tuvo precio no se inventa ninguno.
- La grilla de precios y `validatePricingRulesCoverage` respetan el cierre de madrugada (`effectiveCloseMins`, `getOperativeHours`). Las franjas se etiquetan por día operativo.
- El precio que vale para una reserva es el `price_snapshot` del momento de crearla, no el actual.

### Horarios del complejo y día operativo

- `/settings/horarios` (solo admin): un par Abre/Cierra general, excepción por día (Personalizar/Restablecer) y fechas cerradas sueltas (`tenants.closed_dates`, se agregan o quitan de a una). No hay horarios por cancha, de temporada, feriados importados ni tarifa especial de feriado: solo "cerrado". Los generadores de slots, la disponibilidad y el job de abonados respetan días y fechas cerradas.
- `tenants.closes_next_day` (default false, migración 035) guarda "Cierra después de medianoche" en su propia columna, no dentro de `opening_hours`. Con el flag prendido, un día cuyo cierre es menor o igual a la apertura cierra en la madrugada del día calendario siguiente y esos turnos pertenecen al mismo día operativo (`bookings.date` es el día operativo, no el calendario). Un día con cierre mayor a la apertura sigue siendo del mismo día aunque el flag esté prendido. Sin el flag, cierre menor o igual a apertura es inválido y da cero slots.
- El slot 23:00 a 00:00 se guarda con `time_end='24:00'`. Una fila de reserva no cruza las 24:00 (`chk_time_valid` exige `time_end > time_start`). Toda la aritmética sale de `src/shared/time/operating-day.ts` (`effectiveCloseMins`, `endLabelFromMins`, `normalizeRangeToOpenDay`), nunca a mano. La Grilla muestra la madrugada después de las 23:00 y el turno de la 1 AM cuenta en la noche que arrancó.
- El día nunca se deriva en UTC: se usa `artTodayStr()` (src/shared/dates/art.ts), `artDateOf` (src/shared/time/art-date.ts) u `operatingDateOf` (src/shared/time/operating-day.ts). ESLint bloquea `new Date().toISOString().slice(0,10)` y `.split('T')[0]`.
- `bookings.starts_at` y `ends_at` (TIMESTAMPTZ UTC, NOT NULL desde la migración 041) son el instante físico: única fuente para "ya pasó / falta X" y para el anti-solapamiento. `date` + `time_start` / `time_end` son día operativo y display. Los listados ordenan por `starts_at`, así 00:00 sale después de 23:00.
- Ubicación: `tenants.location_is_approximate` (migración 129) marca que el punto es solo el centro de la localidad. "Cómo llegar" (src/lib/booking/directions.ts) usa el punto si lo marcó el dueño y la dirección escrita si es aproximado, con un link común de Google Maps sin API. `/explorar` sigue usando el punto para ordenar por cercanía.

### Configuración de reservas (`tenants.settings`)

(src/modules/tenants/tenant.types.ts, src/modules/tenants/tenant.service.ts)

- `requires_deposit` (default false: un complejo nuevo no cobra seña hasta conectar MercadoPago) y `deposit_percentage` (default 30, válido 10 a 100; "sin seña" es el toggle apagado, no 0%).
- `cancellation_policy` `{hours_before (default 12), penalty_type 'deposit'|'full', penalty_amount}`; `accepts_cash` / `accepts_transfer` / `accepts_mercadopago`; `allow_online_booking`; `late_cancel_hours`.
- `booking_advance_days` (default 6, rango 1 a 60, validado en el backend; se igualó a ATC) y `booking_min_advance_hours` (0 a 48, default 0, solo frena al jugador).
- `is_open_now`, `online_courts_count` y `this_month_revenue` son derivados y no se guardan.

### Reserva online del jugador

- Flujo: la ficha del complejo muestra los días arriba, las horas en cuadrados y, al tocar una hora, sube una barra con cancha, precio y "Reservar". El jugador elige cancha y horario. Si `allow_online_booking` está apagado no hay botón y `/reservar` muestra el estado "no-online" (src/app/(public)/[slug]/components/ReserveBar.tsx).
- Turno de 60 minutos fijos (`SLOT_DURATION_MINUTES`, src/shared/constants.ts), no configurable por complejo ni por cancha. La reserva online y la reprogramación lo exigen con `assertSlotDuration` (src/modules/bookings/booking-duration.ts). Para dos horas seguidas el jugador hace dos reservas independientes. `booking_duration_minutes` se eliminó.
- Fuera de alcance de la reserva online: varias canchas en una operación, reservar para otro, dividir el pago, lista de espera, duración variable y reservar en el pasado.
- No se puede reservar en el pasado ni un slot que ya empezó (salvo el día operativo de los que cierran de madrugada), ni más allá de `booking_advance_days`, ni antes de `booking_min_advance_hours`. La carga manual del staff y los fijos de abonados no tienen tope de anticipación.
- Quién puede tomar reservas online (src/modules/tenants/tenant.lifecycle.ts, src/modules/bookings/online-booking-gate.ts): `trialing`, `active` y `past_due` (cualquier atraso; el código no mira los 7 días), y `canceled` solo dentro del período ya pagado (ahí se recorta `booking_advance_days` al fin del período). No en `suspended`, `blocked`, `churned`, `deleted`, `draft`, `trial_expired` ni `free`. Además tiene que estar `allow_online_booking` activo, la cancha online y el slot libre. La defensa en profundidad es `assertOnlineBookingOpen`, dentro de la transacción del alta; solo bloquea crear (la confirmación por webhook de una seña ya iniciada no pasa por ahí). Con `trial_expired` la ficha pública se ve sin horarios. Una baja con el período ya terminado se trata igual desde ese instante, aunque el barrido diario todavía no la haya movido (`publicTenantStatus`): la ficha queda sin horarios y en `/explorar` va al final, también sin horarios.
- Orden de chequeos al crear (src/modules/bookings/booking.service.ts): ban (`checkPlayerBanned`: bans manuales y softban por ausencias), gate de plan (`assertOnlineBookingOpen`), tope de 3 holds. La creación es atómica: transacción con `FOR UPDATE` sobre la cancha, `price_snapshot` y chequeo de solapamiento.
- Sin seña (`requires_deposit=false`): nace directo `confirmed`, `deposit_status='not_required'`, `deposit_amount` 0, sin hold y sin selector "Cómo pagás" (`PaymentMethodSelector` se eliminó). El botón dice "Reservar" y el jugador paga en el complejo. La carrera la resuelve el constraint.
- Con seña: la seña es `price_snapshot` x `deposit_percentage` / 100. La reserva nace `pending_payment` cuando el jugador entra a pagar (submit del checkout) y retiene la cancha 6 minutos fijos (`DEFAULT_EXPIRY_SECONDS = 360`, `HOLD_TTL_SECONDS`; no configurable por complejo). Se libera con un job por reserva (`expire-pending-booking`, `startAfter` 6 min; si el job se adelanta se re-agenda) más un barrido cada 5 minutos. Un pago `in_process` no extiende el hold: a los 6 minutos se libera igual y, además, se avisa por mail al dueño. Si MercadoPago ya aprobó el pago pero el aviso todavía no llegó, el job lo consulta antes de vencer la reserva y la confirma; si el pago ya había quedado registrado como `in_process`, no lo consulta. Al expirar se libera el slot y se manda el email `deposit_expired`.
- El slot en hold se ve `held` (con `heldUntil`, "Señando") para el jugador y "Esperando seña" en la Grilla del staff; el admin no puede pisar un hold. Máximo 3 holds `pending_payment` vivos por jugador y complejo (`MAX_ACTIVE_HOLDS_PER_PLAYER`, `TooManyActiveHoldsError`, con advisory lock). El bot de WhatsApp tiene su tope aparte por chat (3 holds y 2 reservas futuras sin seña). Desde "Mis reservas" el jugador puede "Pagar la seña" de una reserva esperando seña.
- Pago sin confirmar: el jugador ve "Confirmando tu reserva…" y a los 30 s un aviso de demora. Si el webhook de MercadoPago llega después de expirar, la reserva queda `expired` (no se reactiva), se registra el pago tardío y el complejo devuelve la plata. Los webhooks duplicados se descartan por `mp_event_id` único en `processed_webhooks`.
- Si choca con otra reserva, el jugador ve "Ese turno ya no está disponible" y el staff "Ese horario ya se ocupó. Elegí otro para seguir." No se sugieren horarios alternativos.
- Pantalla de éxito (`/reserva/<id>/exito`, src/app/reserva/[bookingId]/exito): un pase del turno ("Turno a tu nombre" + "Pagás en el complejo" o "Seña pagada") con "Cómo llegar" y la acción principal "Avisarle al grupo" (link `wa.me` sin montos). No tiene código de reserva, QR, "Descargar comprobante", calendario, "Ver mis reservas" ni mapa.
- Términos: un solo botón "Acepto" sin casilla (clickwrap), pedido para reservar y no para ver o cancelar reservas (decisión del 2026-12-13).
- Placa de horarios libres para una historia (`GET /api/public/story`, src/app/api/public/story/route.ts): tres diseños ("Noche de cancha", "¿Sale fulbito?" y "La entrada", que es el que viene elegido; `?design=`). Acepta `?hours=20:00,21:00` (HH:MM, 1 a 4 horas, sin repetir); sin `hours` muestra las primeras 4 libres; si ninguna sigue libre responde 409 `STORY_TAKEN`; rate-limit `publicStory` (20 por minuto por IP). Se abre desde el botón de compartir de la Grilla y desde Hoy. El diálogo "Turnos libres para tu historia" deja elegir el día (hoy y hasta 6 más, sin pasar la anticipación del complejo ni, en una baja, el último día pagado), el diseño y las horas, pide la imagen con debounce de 400 ms al tocar horas y ofrece copiar el link. En Hoy el acceso es una tarjeta bajo el tablero (`FreeTurnsShareCard`, "Quedan N turnos libres hoy"; sin turnos libres no aparece) que comparte la imagen de un toque o abre el diálogo con "Elegir diseño y horarios". Si el estado del complejo no permite reservas online (por ejemplo `suspended` o `trial_expired`) no hay ni botón ni tarjeta. Apagar `allow_online_booking` no los saca: la imagen dice "MIRÁ LOS HORARIOS" en vez de "RESERVÁ TU CANCHA".

### Estados de un turno

- `booking_status` (7): `pending_payment`, `confirmed`, `expired`, `canceled_refunded`, `canceled_no_refund`, `completed`, `no_show`. Transiciones válidas (src/modules/bookings/booking.state-machine.ts): `pending_payment` a `confirmed` o `expired`; `confirmed` a `canceled_refunded`, `canceled_no_refund`, `completed` o `no_show`; y la corrección de 24 h en ambos sentidos `completed` <-> `no_show` (la hace el staff, admin o encargado, contada desde `updated_at`). `expired`, `canceled_refunded` y `canceled_no_refund` son terminales reales.
- `booking_type` (4): `spontaneous`, `fixed` (sesión de un abonado), `block` (bloqueo, sin plata) y `tournament` (hora poseída por un torneo, `price_snapshot` 0 forzado, con `tournament_id` y FK sin ON DELETE a propósito, migración 062).
- `deposit_status` (5): `not_required`, `pending`, `paid`, `refunded`, `captured`. `payment_method` (4): `cash`, `transfer`, `mercadopago`, `other`. `price_snapshot` es el precio en centavos de ARS al crear. Si `payment_method` es `mercadopago` tiene que haber `payment_id`; para cash, transfer u other es NULL y el cobro vive en `cash_flows`; NULL siempre es válido (`chk_booking_payment_consistency`).
- Trigger `enforce_booking_invariants_fn` (migración 126 vigente): `price_snapshot` es inmutable salvo reprogramar (cambia `starts_at` o cancha) y editar un `confirmed` con `app.booking_edit='on'`. Un turno terminal no se modifica salvo la corrección de 24 h, la anonimización ARCO (solo `player_id` a NULL), la baja de cuenta sobre un fijo (`guest_name` / `guest_phone`) y `settlement_id` sobre un `completed`.
- Anti doble reserva: a lo sumo una reserva viva (`pending_payment` o `confirmed`) por cancha y rango horario. Tres capas: el constraint `no_overlapping_bookings` (EXCLUDE USING gist sobre `court_id` y `tstzrange(starts_at, ends_at)`, con `btree_gist`, WHERE status IN `pending_payment`, `confirmed`; desde la migración 041), el `SELECT ... FOR UPDATE` sobre la cancha (`lockCourtOrThrow`) con el chequeo previo `checkOverlapOrThrow`, y la captura del error 23P01 (`SlotTakenError`). Las transiciones desde `pending_payment` son UPDATE condicional (`WHERE status='pending_payment'`, `won:false` si otro worker ganó).
- No existen como constraint: block sin player o `created_by_staff`, fixed exige `abonado_id`, ni `date >= hoy al crear`.
- Completar: `confirmed` a `completed` lo hace el staff, admin o encargado (exige `ends_at` pasado, `BookingNotYetEndedError`) o el cron `auto-complete-bookings` cada 30 min con 30 minutos de gracia después de `ends_at` (fijo en el worker). No mueve la caja ni toca las horas de torneo. "Marcar completada" desaparece si el estado no es `confirmed`. No hay detección automática de presencia. Se deja audit log: `booking.auto_completed`, `booking.completed`, `booking.marked_no_show`.
- Un bloqueo no es una reserva de cliente: no se cobra, no se marca ausente ni se cancela, solo se libera (borrado físico, audit `booking.block_released`) y el cron lo completa solo. El detalle de la reserva (`/reservas/[id]`) ofrece "Marcar completada" y "Marcar ausente" en una reserva de cliente `confirmed`, habilitados recién con `ends_at` pasado.
- "No cobrado" tiene un único significado: turno de cliente ya terminado (`ends_at` pasado, por instante físico) con saldo pendiente, `confirmed` o `completed`, nunca `no_show` ni block/tournament, nunca turnos futuros (src/lib/booking/slot-visual.ts). Lo usan la celda de la Grilla, el chip "N sin cobrar", la Agenda, el detalle y el modal de cobro; el portal del jugador no cambia. El `no_show` nunca muestra plata (`slotPendingCents` devuelve null): el ausente nunca queda por cobrar.
- Color: "el color es la plata, el ícono es qué es". La celda de la Grilla usa `gridMoneyVisual` (desde 2026-09-25): torneo, bloqueo, esperando seña, ausente, sin cargo, pagado, no cobrado, "Se juega" (clave `live`, tono neutro), resto. Rojo lo jugado sin cobrar, verde lo pagado, gris lo que no se jugó. `slotStateKey` es la fuente de `gridSlotVisual` (modal de cobro de Hoy y listado `/reservas`). Un turno de torneo nunca se ve como "Ausente". No hay colores por canal de origen, profesor ni cumpleaños.
- La Grilla trae solo turnos `confirmed`, `pending_payment`, `completed` o `no_show`: las canceladas y expiradas vuelven a verse como slot libre (re-reservable). Se pintan "Esperando seña" (nunca "Pagando ahora"). La Agenda sí muestra cancelados y expirados (chip "Cancelados"); labels "Cancelada" y "Expirada".
- Cancelar desde la Grilla u Hoy: acción visible del modal del turno ("Cancelar reserva", `SlotCancelDialog`) con motivo obligatorio de lista cerrada (enum `cancel_reason`: `rain`, `no_players`, `rival_no_show`, `reschedule`, `injury_or_issue`, `court_unavailable`, `complex_event`, `other`; sin texto libre), quién cancela y aviso previo de qué pasa con la seña (`cancellation-preview`). Un turno de torneo muestra qué torneo lo ocupa y linkea a él. Marcar ausente pide confirmación porque hace perder la seña.
- Doble reserva real (runbook): contactar al admin y cancelar una con `canceled_refunded` / `canceled_by='system'`. La devolución de la seña la hace el complejo desde `/caja/cuentas` (`/caja/devoluciones` redirige ahí): TurnoGol no llama a la API de MercadoPago para reembolsar.

### Carga manual y edición del staff

- Quién: admin o manager (`requireOperatorStaff`). No hay PIN de staff ni PinGate.
- Cómo: tocar un casillero libre de la Grilla abre un modal único (sin popover) con cuatro tipos: Turno, Turno fijo, Evento y Bloquear. Una columna de 480 px en escritorio, hoja a pantalla completa en el teléfono, sin Resumen, cobro cerrado y botón "+ Cobrar ahora" con los medios de Caja Rápida. La hora de inicio se puede cambiar en los cuatro tipos (arranca en el cuadrado tocado y ofrece las horas libres de esa cancha); el día no. El botón dice "Agendar turno" o "Agendar y cobrar $X". La seña o cobro no puede superar el precio (guard server-side).
- `createManualBooking` (src/modules/bookings/booking.service.ts) inserta SIEMPRE `confirmed` (nunca `pending_payment`), `spontaneous` (o `block`), con el jugador buscado por nombre o celular o un invitado sin `player_id` (nombre y teléfono opcionales), precio editable (`priceOverride`, puede ser 0) y seña ya cobrada opcional que entra a Caja. Sin `payments` ni MercadoPago, bajo lock de la cancha y chequeo de solapamiento. No encola email de confirmación ni escribe audit `booking.created`. No hay límite de anticipación (solo el período pagado del complejo). Un jugador registrado tiene que ser ya cliente del complejo. No obliga a crear perfil de jugador (`guest_name` / `guest_phone`, `bookings.player_id` nullable).
- La carga del staff (turno, evento, varias fechas o bloqueo) se rechaza en el servidor si el turno ya terminó (`ends_at` pasado); uno en curso se acepta. La Grilla es más estricta: no deja tocar un casillero que ya empezó. No hay advertencia de ban ("Crear de todas formas") ni marca "Reserva retroactiva": un jugador bloqueado puede cargarse a mano. No hay límite de reservas activas por jugador, salvo el tope de 3 holds sin pagar. Notas internas y motivo libre se sacaron el 2026-12-01.
- Evento de N horas enteras (`spontaneous`, mínimo 60 y múltiplo de 60, `assertWholeHours`): precio sugerido = suma de la tarifa de cada hora (`priceForRange`), editable o "No se cobra" (0); se cobra con el Cobrar/seña existentes; el nombre se guarda en `guest_name`. Un evento de más de 1 h no ofrece "Reprogramar" (el servidor rechaza con `multi_hour_event`), igual que una sesión de abonado de más de 1 h: se cancela y se carga de nuevo. Un bloqueo puede abarcar varias horas.
- Un Evento de la Grilla es todo lo que no es el turno común de un jugador (escuelita, torneo, cumpleaños, turno regalado), con precio o gratis, de una vez, "cada semana" (crea un abonado por `createAbonadoAction` con sesiones `fixed`) o "varias fechas" (hasta 15, `createMultiDateEventAction`). La sesión sin jugador muestra el nombre del evento y el alta semanal no cobra por sesión; los acuerdos por mes o pack se cobran con settlements (migración 121, `abonados.billing_mode` `per_session` | `monthly` | `pack`). No hay tabla de "series".
- Bloqueo (`type='block'`): nunca carga plata (el schema rechaza precio y seña distintos de 0; las acciones de cobro rechazan block y tournament; no entran en los turnos sin cobrar de la Grilla; `price_snapshot` 0). Cierra franjas por mantenimiento, lluvia, cancha cerrada u otro, y desaparece de la disponibilidad pública (el portal solo ve "ocupado", nunca el precio ni el tipo). Se libera con "Liberar bloqueo". La opción "Todo el día" bloquea solo las horas libres (`createDayBlocks`, un bloqueo por tramo) con "Lluvia" preseleccionada.
- Precio muy alto: si el precio escrito a mano supera 3 veces el que sale según la cancha y el horario, se pregunta "¿Está bien el precio?" ("Corregir" o "Sí, está bien") antes de guardar. No bloquea, y sin precio de referencia no pregunta. Rige en turno, evento, turno fijo, edición del turno y en las pantallas de abonados (alta, edición, acuerdo e importación) (`isPriceFarAbove`, src/components/booking/use-high-price-confirm.tsx).
- Editar (`editBooking`, src/modules/bookings/booking.edit.ts): nombre y teléfono (solo invitados), precio (nunca por debajo de lo ya cobrado) y duración (solo un evento `spontaneous` creado por staff, horas enteras, sin pisar ni cruzar 24:00, con precio final obligatorio). Solo sobre `confirmed`, nunca block ni torneo; no se estira la reserva online. En una sesión de fijo el precio editado vale solo para esa fecha (audit `priceSource 'session_override'`).
- Reprogramar (`rescheduleBooking`, solo staff; el jugador no): mueve un turno `confirmed` o `pending_payment` (sin seña pendiente de pago) a otro hueco de 60 min con el precio recalculado por la franja destino, salvo en una sesión de abonado que conserva el precio del contrato. El destino no puede pasar `booking_advance_days` ni el período pagado, y el precio nuevo no puede quedar por debajo de lo ya cobrado. Se hace desde el modal del turno o arrastrando el turno en la Grilla (`useGridDrag` + `BookingMoveDialog`, en vista día y semana). Siguen fuera: copiar a otro día, reserva recurrente desde el alta manual, Google Calendar.
- `created_by_staff IS NULL` no alcanza para decir "reserva online": los fijos de abonado (worker y alta) y el bot de WhatsApp también nacen así; hay que sumar `type=spontaneous`.
- `IntegerInput` (src/components/ui/integer-input.tsx) permite vaciar el campo mientras se escribe, bloquea e + - . , y sube al mínimo al salir; reemplazó los inputs numéricos que convertían vacío en 0.

### La Grilla, Hoy y la Agenda

- Grilla (`/grilla`): vista principal del panel de escritorio. Matriz de canchas en columnas y horas en filas con eje horario a la izquierda, borde de 3 px del color del estado, "+" en lugares libres, línea de ahora, banda plegada de madrugada sin actividad ("Mostrar"), degradé y "N canchas →" si hay scroll horizontal, columnas de 4,75 rem mínimo desde `lg`, fecha centrada. En el teléfono es la misma matriz (la lista por hora y el carrusel por cancha se probaron y se revirtieron el 2026-10-22). Funciona desde 375 px.
- Selector de vistas único: "Día · Semana · Lista" (`GrillaTabs`), donde Lista es la Agenda (`/reservas`, la URL no cambia). En celular y tablet va en un menú. La vista Semana de una cancha arranca el día que se mira (hoy y 6 días), no el lunes. En la compu hay atajos de flechas y H para volver a hoy.
- Tocar un turno abre el mismo modal de cobro de Hoy (`HoyChargeModal`, "Caja Rápida", una columna de 480 px). El panel lateral de la Grilla se borró. A la vista solo "Cobrar" y "Sumar cantina"; el menú ⋯ concentra "No pagó", "Ya lo pagó antes (mes o pack)", "Deshacer saldado", "Gestionar mes / pack", "Editar", "Reprogramar", "Marcar ausente", "Deshacer ausencia", "Buscar rival o jugadores", "Cancelar reserva" y "Liberar bloqueo", cada una solo cuando corresponde (cancelar y liberar en rojo).
- Cartel "Nueva reserva online": arriba a la derecha, queda hasta que lo cierran o tocan "Ver turno"; el turno queda marcado "Nuevo" hasta que alguien lo abre; sonido corto igual para todos, sin opción de apagarlo. Se avisa una sola vez por reserva (hasta 3 carteles, `sessionStorage` por pestaña).
- Tiempo real: Hoy se refresca solo cada 60 s (salvo modal abierto, pestaña oculta o sin red) y no tiene Realtime. La Grilla escucha `postgres_changes` sobre `bookings` (canal `bookings:<tenantId>`), con polling de respaldo cada 30 s si cae y un reconcile cada 30 s aun conectada (cobrar inserta en `cash_flows` y no emite sobre `bookings`); aviso "Sin internet." si la conexión se cae por más de 1,5 s. La reserva nueva pulsa 700 ms con anuncio `aria-live`. Solo `public.bookings` está en la publication `supabase_realtime` (migración 013); `payments` y `cash_flows` no. El jugador no tiene Realtime.
- Agenda (`/reservas`, "Lista" de la Grilla): buscador por nombre, teléfono (solo dígitos) o prefijo del id; segmentos "Próximos | Pasados" por instante físico; chips Todos (sin cancelados ni expirados) / Esperando seña / Ausentes / Cancelados; filtro por cancha; teléfono en la fila; 50 por página con total real. Los links viejos `?dia=hoy|proximas|historial` redirigen a próximos/pasados. No hay chip "Sin cobrar" ni "Online", ni tablero por cancha, ni toggle de densidad. El botón "Volver" de `/reservas/[id]` vuelve a donde estabas (Hoy, Cuentas, ficha de cliente o Reservas) y sin historial cae en `/reservas`.
- Cada pantalla contesta una pregunta: Hoy (qué plata falta esta noche), Grilla (hay lugar), Grilla > Lista/Agenda (dónde está el turno de X), Caja (cuánto entró y qué quedó colgado: Cuentas y Productos). Vender y cobrar viven en Hoy y se abren desde cualquier vista (tecla V).
- Permisos: reservas son de admin y manager; solo admin entra a Configuración (horarios, equipo, y lo demás).

### "Se busca": buscar rival, arquero o jugadores desde un turno

Flag global `match_calls` (prendido para todos; apagarlo no pide deploy). Migración 150, src/modules/match-calls.

- **Publicar**: tocar un turno confirmado que no empezó → ⋯ → "Buscar rival o jugadores". Se elige *Rival*, *Arquero* o *Jugadores* (cuántos). El WhatsApp de quien lo pidió es opcional y viene cargado si el turno lo tiene; vacío, le escriben al complejo. Lo hacen el dueño y el encargado. Un aviso abierto por turno, aunque publiquen dos puestos a la vez.
- **Compartir**: queda una imagen para el estado de WhatsApp (`/api/public/match-call-image`), sin precio, personas ni números. Al compartirla se copia el link, porque la imagen no lo lleva pegado. "Avisarle a quien lo pidió" abre un `wa.me` con su link privado. TurnoGol no manda ningún mensaje.
- **La página del aviso** (`/<slug>/se-busca/<id>`, noindex): quien se suma entra con su cuenta, toca "Me sumo" y recién ahí ve el botón para escribir por WhatsApp. Hasta 10 personas por aviso y 5 avisos vivos por persona. No se anotan quien reservó el turno, quien fue suspendido en RIVAL ni quien fue baneado a mano por el complejo (el softban por ausencias no cuenta: frena reservar, no jugar con otros).
- **El link privado** de quien lo pidió (`…/mio/<token>`): cierra el aviso o saca su número, sin cuenta y siempre con un botón, nunca al abrirlo. El token es una firma del id (`src/shared/security/match-call-token.ts`), no se guarda, y anda con el flag apagado.
- **Cuándo se cierra**: "Ya conseguí" (del complejo o de quien lo pidió), o solo, porque "abierto" se calcula al leer: el turno sigue confirmado, a la misma hora y no empezó. Cancelar o reprogramar el turno lo cierra; en el horario nuevo se publica otro. Con la prueba vencida no se publica, pero lo ya publicado se ve y se cierra.
- **Dónde se ve**: el turno lleva un megáfono en la Grilla y dice "Busca rival", "Falta arquero" o "Faltan N", sin color propio (el color es la plata). También sale en "Partidos abiertos" de la ficha del complejo, aunque RIVAL esté apagado.
- **Qué ve el complejo**: cuántos se anotaron, nunca quiénes. No cambia la reserva, la caja ni el bot.
- **Medición** (`analytics_events`): publicado, compartido, anotado y conseguido, sin ids de personas y sin contar impersonación.

## Por qué

- 2026-06-21: la carga manual no obliga a crear perfil de jugador; el contacto es opcional y los bloqueos son `block` sin costo.
- 2026-08-01 (decisión D1): sin seña la reserva online confirma directo; con seña la cancha se retiene recién cuando el jugador entra a pagar, con cuenta regresiva de 6 minutos y "Señando" visible para el resto.
- 2026-09-14: el staff puede cargar eventos de N horas enteras. No es el módulo de profesores/escuelitas (no hay alumnos, profes ni cuotas): resuelve un circuito de plata roto. Se descartó encadenar turnos de 1 h (cobraría 3 veces), un bloqueo con precio y un tipo `event` nuevo (`spontaneous` ya lo resuelve).
- 2026-09-17: apagar una cancha no baja la cuota sola; la baja el dueño en Facturación.
- 2026-09-25: Canchas como tabla, precio con dos preguntas sí/no, Grilla entera con fecha centrada y Reservas pasa a ser la Agenda (no hay chip "Sin cobrar": cobrar es de Hoy y lo no cobrado se ve en rojo en su fila).
- 2026-11-08: el staff puede reprogramar, incluido arrastrando en la Grilla (lo pidió un cliente; antes estaba fuera de alcance).
- 2026-11-19: un dato de verificación que se le muestra al jugador (código de reserva, comprobante, QR) tiene que tener contraparte real en el panel; por eso se sacaron de su pantalla. `bookingCode()` sigue vivo solo donde el complejo lo recibe escrito (WhatsApp del jugador al pedir devolución, mails de cancelación, devoluciones, export) y el buscador de `/reservas` acepta el prefijo del UUID.
- 2026-11-27: acuerdos por mes y packs (escuelitas) en abonados (migración 121); supera el "solo precio por sesión".
- 2026-12-04 / 2026-12-06: Caja Rápida y modal único para tocar un turno. Hoy se queda como está y pasa a ser la vista de quien maneja el complejo desde el celular; la Grilla es la pantalla de la compu y se pule primero en escritorio, con imágenes antes de código. Cambiarlo requiere decisión escrita del dueño. El dato "Hoy vs Grilla" es de un solo cliente (n=1) y el panel no tiene métricas de uso por pantalla (excluido de analytics). Antes de unificar "cobrar varios" hay que saber si algún complejo usa "Saldar varios".
- 2026-12-26: el complejo publica "Se busca" desde el turno. A los dueños les escriben "se me bajó el rival" y lo subían a mano a su estado; en RIVAL solo publica un jugador con partido armado, y rival solo un club. El dueño decidió que el complejo cargue el número de quien lo pidió, con estos resguardos: aclaración al publicar, el número nunca en la imagen ni en la página, tope de 10 personas y un link para sacarlo sin cuenta. Sale para todos los complejos, sin lista de fijos.
- 2026-12-23: se pregunta antes de guardar un precio más de 3 veces mayor al de la cancha, porque suele ser un cero de más.
- 2026-12-01: el push web se eliminó; los avisos al complejo van por mail y por WhatsApp. La Grilla avisa reservas online nuevas con cartel y sonido dentro del panel.
- ADR-006: Supabase Realtime unidireccional con polling de respaldo, sin WebSockets propios.
- Turno de 60 min fijo para lo online: decisión de producto de junio de 2026 (`SLOT_DURATION_MINUTES`).

## Lo que ya no es así

- Placa de horarios en complejos `canceled` que ofrecía días que la ruta rechazaba: corregido el 2026-12-23; la Grilla y Hoy usan la anticipación recortada al período pagado (`getStoryShareAdvanceDays`).
- Los botones "Jugó" / "No se presentó" ya no están: hoy son "Marcar completada" y "Marcar ausente" (comprobado el 2026-12-26).
- `settings.auto_complete_minutes` (se editaba en super-admin pero el barrido nunca lo leyó): se sacó el 2026-12-24; la gracia es de 30 min fijos. Si quedan datos en el JSON, se ignoran.
- Duración configurable, reglas de reserva por cancha (rango horario, intervalo 60/90/120) y `booking_duration_minutes`: nunca existieron o se eliminaron; el turno es de 60 min y el precio por franja es el único dato por cancha.
- Formatos 5, 7, 8, 9 y 11, superficie "Caucho", techada Sí/No/Parcial, límite de 5 fotos y capacidad cargada a mano: ya no. Hoy formato 4 a 11, capacidad derivada, hasta 6 fotos.
- Settings > Canchas, eliminar cancha con doble confirmación, soft delete y obligación de cancelar abonados antes de pausar: no se construyó. Hoy `/canchas` y pausar sin borrar.
- "El plan tiene techo de canchas / gate de cupo" (2026-09-07): lo reemplazó el precio por cantidad de canchas facturadas.
- Hold de 15 minutos (doc de lanzamiento de junio) y hold de 10 minutos de la visión v2: nunca; el hold es de 6 minutos. Antes el job de expiración no se programaba al crear; hoy sí (`scheduleBookingExpiry`).
- Hold solo cuando el pago ya se inició o hold pisable con re-oferta (propuestas de agosto): se resolvió con D1 y TTL de 6 min.
- "Cancelar y volver a crear" para mover un turno: hoy el staff reprograma. Tampoco vale "no se implementa reprogramar arrastrando" ni "fuera de scope: drag & drop".
- `completed` y `no_show` como finales inmutables: hoy se corrigen entre sí dentro de las 24 h.
- La carga manual ya no rechaza todo lo que no sea de 60 min (`assertSlotDuration` rige solo online y en reprogramación; la manual usa `assertWholeHours`). Tampoco hay motivo "Reserva Telefónica", notas internas, email de confirmación ni audit `booking.created` en la carga manual.
- Advertencia de ban con "Crear de todas formas", marca "Reserva retroactiva" y "el admin solo crea para hoy o futuro": no existen. Un jugador bloqueado puede cargarse a mano.
- Popover de alta rápida con "Más opciones" y regla de "2 interacciones" (2026-09-11): lo reemplazó el modal único del 2026-09-14 y la Vista 4 del 2026-12-06.
- Panel lateral de la Grilla (cobrar, cantina, ausente, reprogramar, cancelar): reemplazado por el modal de Hoy (Caja Rápida).
- Reservas por columnas de cancha con tope de 50 por cancha (2026-09-14), luego lista con tres pestañas (2026-09-24): lo reemplazó la Agenda con Próximos | Pasados (2026-09-25). Botón flotante "Compartir horarios" (`ShareScheduleFab`): borrado.
- Colores por canal de origen, profesor o cumpleaños de la Grilla (verde libre, azul online, violeta fijo, naranja manual, etc.): reemplazados por "el color es la plata". Las tres implementaciones desincronizadas de la doc de agosto (BookingCard, status-visual, variantes) se unificaron. La Grilla solo diaria, sin vista semanal ni drag, ya no es así.
- La reserva sobre el cartel "Nueva reserva online" que titilaba 0,7 s sin más: ahora hay cartel y sonido.
- Pantalla de éxito con código de reserva, QR (sacado 2026-10-15), "Descargar comprobante" y código (sacados 2026-11-19), calendario o mapa: ya no. Tampoco el flujo de junio de Nombre, Apellido, Email y casilla +18 con magic link: el consentimiento es un solo botón "Acepto" desde 2026-12-13.
- Marcar completada sobre un turno que no terminó ya no da 500 (`completeBookingAction` atrapa `BookingNotYetEndedError`) ni la capacidad se inicializa en 10.
- Un bloqueo publicado como "Bloqueado $40.000" en el portal (hallazgo de 2026-09-08): corregido, el portal colapsa fijo/bloqueado en "ocupado".
- El bug de `pricing-grid.ts` que ignoraba `closes_next_day` y descartaba el día entero (borraba reglas de precio al guardar): corregido.
- El PIN de staff / PinGate y la penalidad de no-show configurable (ban/balance): se eliminaron; el no-show es softban por reincidencia, no deuda.
- Las docs viejas que ubican el anti-solapamiento sobre `(court_id, date, tsrange(time_start, time_end))`: desde la migración 041 es `tstzrange(starts_at, ends_at)`. El evento `booking.transition_skipped` no existe.
- `/caja/devoluciones` como pantalla propia: es un redirect a `/caja/cuentas`.
- Feriado con tarifas especiales y exigir cancelar a mano los fijos de un día cerrado: solo se implementó "cerrado".
- Polling de 15 s (ADR-006): el código usa 30 s. Los prompts de testeo que asumen turnos de 60/120 min, PIN y penalidad configurable están desactualizados.

## No decidido / falta construir

- Decidido y sin construir (2026-12-26), "Se busca": **abrir un partido** desde un horario libre (la cancha sigue libre hasta que se completa y ahí se ocupa sola; si se ocupa antes, el partido se cae y se avisa) y sumar los avisos del complejo a la lista de `/rival`.
- Canchas divisibles o transformables (una grande entera o como dos): diseñada y pausada por el dueño el 2026-11-10 ("no es prioridad"). No hay código (ni `parent_court_id` ni tabla de grupos). No implementar sin que el dueño la reabra.
- Sin construir y sin decidir, no reproponer sin que el dueño lo pida: "cumpleaños y eventos a pedido" (botón "Festejá tu cumple" en la ficha), lista de espera (anotarse si el turno está ocupado) y barra de comando ("juan 21 c2").
- Sincronía Grilla -> RIVAL (propuesta de la Fase 1 de RIVAL): cambiar de cancha actualizaría el nombre, reprogramar avisaría por mail, cancelar el turno cancelaría solo esa instancia del partido sin tocar al Fijo. Hoy el vínculo es solo `rival_matchdays.booking_id` con ON DELETE SET NULL (migración 131, inerte hasta cargar `RIVAL_V2_ALLOWLIST`); ni `rescheduleBooking` ni la cancelación tocan RIVAL.
- Falta verificar a mano: que el caso "MercadoPago caído" muestre "Contactá al complejo"; que sin seña la confirmación tarde menos de 30 s con el jugador ya logueado; que el panel esté fuera de Vercel Analytics; y el comportamiento exacto del botón "Volver" (solo se verificó que la ruta existe).
- El tiempo de aviso al complejo por reserva ("llega en 8 h" en el copy de /para-complejos) es copy comercial, no un comportamiento del sistema.
