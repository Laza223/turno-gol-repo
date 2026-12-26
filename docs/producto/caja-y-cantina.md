---
tema: Caja y cantina
verificado: 2026-12-26
codigo:
  - src/app/(admin)/caja
  - src/app/(admin)/dashboard/_components
  - src/components/dashboard
  - src/modules/cashflow
  - src/modules/canteen
  - src/modules/bookings/booking-balance.ts
  - src/modules/bookings/booking.charges.ts
  - src/modules/bookings/booking.charge-void.ts
  - src/modules/bookings/booking.write-off.ts
  - src/modules/bookings/booking.auto-credit.ts
  - src/components/booking/slot-panel
  - src/shared/time/operating-day.ts
  - src/shared/jobs/workers/auto-credit-unpaid.worker.ts
  - src/shared/db/schema/cash-flows.ts
  - src/shared/db/schema/canteen-products.ts
  - src/shared/db/schema/canteen-tabs.ts
  - src/shared/db/schema/stock-movements.ts
  - src/shared/db/schema/booking-write-offs.ts
---
# Caja y cantina

> Fuente de verdad sobre caja y cantina. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR.

## Qué es

Caja es el libro donde el complejo ve qué plata entró y salió, por qué medio y de qué (turnos, cantina, gastos). La cantina es el catálogo de productos con stock, la venta de mostrador y los fiados. No hay "cierre de caja" ni arqueo: el resumen de la noche se arma solo. Todo es plata del complejo; TurnoGol no la maneja ni la devuelve.

## Cómo funciona hoy

### Día operativo en Caja
- Caja, cantina y movimientos agrupan por día operativo con un único corte por complejo, `nightCutoffMins(openingHours, closesNextDay)`: el tramo de madrugada más largo entre los días que operan; vale 0 si el complejo no cierra pasada la medianoche (con 0 el día es el calendario ART). Helpers `operatingDateOf` y `operatingDayRangeUtc` (src/shared/time/operating-day.ts). Lo usan `getCashFlows`, `countCashFlows`, `getDaySummary` y las ventas (src/modules/cashflow/cashflow.service.ts).
- Un complejo que cierra de madrugada tiene esas ventas en el día anterior, y "hoy" es el día de trabajo.
- Con horarios muy dispares entre días, un movimiento de madrugada puede caer en el día anterior porque el corte usa el máximo semanal. El monto nunca se pierde ni se duplica; solo cambia de día.
- Si cambia el día operativo del complejo, los movimientos anteriores no se re-etiquetan (no hay backfill).
- `cutoffMins` viaja como número hasta el cliente (src/app/(admin)/caja/cantina/occurred-at.ts); no se manda el tenant entero.
- `getCanteenDailyTotals` agrega por día en JS sobre el resultado ya filtrado por rango, no con GROUP BY de una expresión cruda, para no meter una expresión no-leakproof bajo RLS (src/modules/canteen/canteen-report.service.ts). Hoy ninguna pantalla la muestra.

### Navegación
- Caja tiene dos destinos colgados del encabezado del panel (no pestañas del cuerpo): **Cuentas** (/caja/cuentas) y **Productos** (/caja/productos). /caja redirige a /caja/cuentas (y a /caja/productos si trae `configureCanteen=true`) (src/app/(admin)/caja/page.tsx, components/CajaTabs.tsx). Vender no es destino de Caja.
- /caja/deudas y /caja/devoluciones redirigen a /caja/cuentas; /caja/cantina redirige a Hoy (/dashboard). Sus componentes y Server Actions siguen en esas carpetas y los usa Cuentas.
- Las secciones van en tarjetas (`card-premium`), con contenedor de 1600 px para /caja/*, y la sección de devoluciones solo aparece si hay algo que devolver.

### Vender
- Vender es una acción del panel, no una pantalla: el modal (`VenderProvider` + `VenderDialog`) vive en el layout de (admin) y se abre desde cualquier vista con el botón "Vender" del riel (en el celular, el del medio de la barra de abajo) o la tecla V (src/app/(admin)/layout.tsx, src/app/(admin)/dashboard/_components/VenderProvider.tsx). Sin buffet (`canteen_enabled` en false) o con el plan no activo no hay botón ni tecla; sin buffet tampoco está la pestaña Productos.
- Rubros a la izquierda, "Más vendidos" primero (30 días, `getTopSellerIds` / `getSalesRanking`), la venta a la derecha. Usa `sellTicketAction`, el mismo stock y ledger que toda venta de cantina: no es una segunda caja.
- El catálogo se pide al abrir (`loadVenderCatalogAction`) y se reusa 60 segundos (`CATALOG_TTL_MS`).
- El diálogo no se cierra con una venta sin confirmar (el ticket guarda la clave de reintento y desmontarlo la pierde): se bloquea el cierre al tocar afuera y se ofrece reintentar o "Descartar".
- `canteen_products.category` es opcional (texto de hasta 40 letras, migración 093); el modal agrupa por rubro. No existe "Recientes".

### Caja > Cuentas (el libro de la noche)
- Una sola columna. Flechas de día (`?dia=`, `parseCajaDay`: una fecha mal escrita, imposible o futura vuelve a hoy) (src/app/(admin)/caja/caja-lib.ts).
- Arriba, el resumen automático "Entró hoy" (`NightSummary`): usa `collectedByMethod` y muestra siempre efectivo, MercadoPago y transferencia. No cuenta billetes ni pide declarar nada.
- Una línea por tipo de lo sin cobrar (fiados, turnos no cobrados) que abre su modal con el cobro. Lo sin cobrar no depende del día que se mira.
- Los movimientos van agrupados por hora, del más nuevo al más viejo, con chips Todo / Turnos / Cantina (y Gastos solo si hay), de a 100 por página (`NightLedger`). "Registrar movimiento" solo aparece en hoy.
- El libro nunca dice "deuda" ni muestra la descripción guardada de un cobro de turno: lo nombra por quién pagó (o "Turno" / "Seña del turno") (src/app/(admin)/caja/cuentas/ledger.ts). El diálogo de cobro dice "Turno no cobrado · pendiente $X". "Deudas" pasó a "Sin cobrar".
- El total de lo sin cobrar sale de una sola fuente (`sumStreetMoney` sobre las mismas filas de la lista). La consulta tiene ventana por defecto de 12 meses (`DEFAULT_STREET_MONEY_WINDOW`, src/modules/cashflow/street-money-window.ts): acota la consulta, no la deuda.
- **"Tenés que devolver"** (encabezado de la lista de señas a devolver): solo aparece con filas y nunca se netea contra lo sin cobrar (plata que entra y plata que sale son dos listas con dos totales). La devolución no es automática ni por API: "Marcar devuelta" solo registra que el complejo ya devolvió por fuera; si el complejo devuelve desde el panel de MercadoPago, la devolución se marca sola. Marcar devuelta no pide escribir "DEVOLVER": el diálogo muestra consecuencias y monto en el botón ("Marcar devuelta · $X") (src/app/(admin)/caja/devoluciones).
- Los fiados se cobran desde Cuentas (`settleTabAction` / `chargeDebtAction`), no desde Vender.
- `DaySummary` (src/modules/cashflow/day-summary.ts) tiene dos desgloses por método: `byMethod` es neto (un gasto resta de su método; suma el balance) y `collectedByMethod` excluye egresos (suma lo cobrado). "Entró hoy" usa `collectedByMethod`. `totals.ts` (`collectedFrom`, `balanceFrom`) es la única fuente de las dos cuentas.
- Paginación: movimientos de a 100 (por URL), ledger de stock de a 20, catálogo de productos de a 40. `getCashFlows` / `countCashFlows` aceptan limit y offset. Las listas largas scrollean adentro con tope de alto (`ScrollRegion`).
- No hay exportación de Caja. Lo único exportable es el CSV de ingresos de /api/reports/revenue (src/app/api/reports/revenue/revenue-csv.ts).

### Caja > Productos (vista semanal)
- Arriba "Para reponer": productos activos en su mínimo o agotados, del que se acaba primero, con noches que alcanzan al ritmo de 7 días (stock x 7 / unidades vendidas en 7 días) o "no se vendió esta semana".
- Catálogo de a 40 por página con stock en palabras y acciones Reponer, Editar y menú ⋯ (Salida de stock, Pausar / Reactivar; en el celular el menú suma Reponer y Editar). "Lo que más salió" (8 productos, chips 7 / 30 días). Ledger de stock plegado y paginado. Punto ámbar de stock bajo en la pestaña Productos.
- "Cobrado por método" y "Por día" se sacaron de esta pantalla (decisión del dueño, 2026-09-26): las funciones `getCanteenTotalsByMethod` / `getCanteenDailyTotals` quedan sin pantalla.
- El alta de producto controla stock por defecto (`trackStock` arranca en true); el modal tiene dos bloques ("El producto" / "Stock") y dice la ganancia por unidad en palabras.

### Modelo de la cantina
- Tablas reales (migraciones 048 a 051): `canteen_products` (precio, costo opcional, stock y mínimo opcionales, `category` opcional, baja lógica con `is_active`), `canteen_tabs` (fiados) y `stock_movements` (ledger append-only con REVOKE UPDATE/DELETE; las correcciones son ajustes compensatorios). El catálogo no se guarda en `tenants.settings` (se migró y eliminó el JSONB). La tabla vieja `products` no existe.
- Una venta de ticket multi-ítem (`sellTicketAction`) genera 1 fila en `cash_flows` (income / product_sale) más N líneas de `stock_movements`. No hay tabla de ventas ni endpoints REST /api/products. Toda venta escribe líneas aunque el producto no controle stock (auditoría y fuente del ranking). Tipos de `stock_movements`: purchase, sale, waste, courtesy, internal_use, adjustment.
- Una venta de un producto que controla stock y no alcanza se rechaza (`InsufficientStockError`): no se vende con stock 0.
- **Fiados**: nombre libre; el stock sale al entregar (líneas con `tab_id`, sin cash_flow) y la plata entra al cobrar (`settleTab` crea el cash_flow con `occurred_at` ahora). El ranking cuenta por entrega y la caja por cobro. `canteen_tab_status`: open, paid, canceled. El fiado no pide nota libre (sin texto libre sobre personas, Ley 25.326); la columna `canteen_tabs.note` sigue en la base con lo cargado antes y la lista no la publica. Las salidas de stock y ajustes sí piden motivo.
- Concurrencia de stock: `FOR UPDATE` por fila de producto, siempre `ORDER BY id` (anti-deadlock), con `lockProducts` compartido entre venta y fiado. Idempotencia por clave en `cash_flows` (se chequea el duplicado antes de validar stock) y clave propia para fiados (src/modules/canteen/canteen-sale.service.ts, canteen-tab.service.ts).
- **Consumos anotados al turno** (migración 116): un anotado es un `canteen_tabs` con `booking_id`. `createTab` anota (sale stock, sin caja), `settleTab` cobra (idempotente), `cancelTab` deshace. El nombre lo arma el servidor ("Consumo de turno · Cancha N · HH:MM"); solo turnos confirmed o completed que no sean bloqueo ni torneo. `settleTab` solo admite efectivo, transferencia y MercadoPago. El saldo del turno solo mira `category = booking`: un consumo (product_sale) nunca baja lo pendiente de la cancha.

### Movimientos de plata (`cash_flows`)
- `cashflow_type`: income, adjustment, expense. Categorías válidas por tipo (CHECK `chk_cashflow_type_category` y `validateCashFlowCombo`): income con booking, product_sale, other o tournament; adjustment con other o no_show_correction; expense con operating_expense (legacy, la UI no lo ofrece), merchandise, salaries, utilities, maintenance u other_expense (src/modules/cashflow/cashflow.service.ts).
- La UI de movimiento manual ofrece solo "Cobro de turno" y "Otro ingreso" (product_sale solo sale de la cantina), las 5 categorías de gasto y "Corrección por ausencia" / "Otro". No se ofrece "Cantina/Bar" ni "Gasto operativo".
- Métodos de pago (`payment_method`): cash, transfer, mercadopago, other. No hay tarjeta ni cheque.
- Reponer stock puede pagarse de la caja como gasto merchandise en la misma operación.
- `tournament` y `tournament_team_id` van siempre juntos (CHECK bidireccional, migración 066); la única vía es el pago de inscripción. Torneos están detrás del flag `tournaments` (global false).
- Los montos van en centavos. `amount` es positivo salvo las anulaciones (`reverses_cash_flow_id`, migración 125), que llevan monto negativo; el CHECK `chk_cashflow_amount_sign` y el trigger `cash_flows_reversal_guard` impiden cualquier otro negativo.
- Para sumar se incluye todo (la anulación netea sola); para listar o contar filas se usa `activeCashFlowSql(alias)`. Nunca se filtra `amount > 0` para "solo cobros".
- Idempotencia: `client_idempotency_key` (índice único parcial global, sin tenant_id, migración 023). `createCashFlow` hace INSERT ... ON CONFLICT DO NOTHING y compara contenido. Reservas, caja, abonados y deudas atrapan `CashFlowIdempotencyConflictError`; `settleTabAction` (cantina) y las acciones de torneos no lo mapean.
- Ningún movimiento se bloquea por "caja cerrada": no existen `assertDayOpen`, `DayAlreadyClosedError` ni `allowClosedDay`, y no hay gate de escritura por día.

### Cobro de un turno
- Todo es derivado, no se guarda: seña contada = `deposit_amount` si `deposit_status` es paid o captured; `charges_total` = suma de cash_flows income con `booking_id` (sin la seña, netea anulaciones); `totalPaid` = seña + cobros; pendiente = max(0, precio - totalPaid - dado por perdido), y 0 si el turno está saldado (`settlement_id`) (src/modules/bookings/booking-balance.ts, booking.charges.ts). Cada cobro es una fila de cash_flows (income / booking) sin UNIQUE: se admiten cobros parciales y pago dividido en varios métodos.
- Cobro parcial (`addBookingChargeAction`, admin o encargado vía `requireOperatorStaff`): solo sobre reservas confirmed y completed, no sobre no_show, canceladas, expiradas ni pending_payment. Recalcula el pendiente en el servidor con el turno bloqueado. Las tres actions de cobro (`addBookingChargeAction`, `completeAndChargeBookingAction`, `chargeDebtAction`) tienen bloqueo de fila, recálculo en servidor e idempotencia por línea (incluye el equipo).
- La seña pendiente se cobra a mano con "Cobrar seña $X" (`confirmDepositPaymentAction`) desde el modal de Hoy y la página del turno.
- **Caja Rápida** (decisión 2026-12-04): una sola columna de 480 px (hoja desde abajo en el celular), sin pestañas ni selects, con un botón al pie: "Cobrar $ X" si el monto cubre todo lo que falta, "Sumar pago de $ X" si es menos. Se usa en Hoy, Grilla y el detalle de la reserva. "No pagó", "Marcar ausente" y "Cancelar reserva" van en el menú ⋯ de la cabecera; no existe "Quedó debiendo" (src/components/booking/slot-panel/QuickCharge.tsx, quick-charge.ts).
- Regla del botón (`planQuickCharge`): monto = lo que falta, salda cada consumo anotado y cobra la cancha. Monto <= cancha y menor que lo que falta: solo cancha ("Sumar pago"). Un monto entre la cancha y el total con cantina no se puede ("cobrá todo o hasta $ Y de la cancha"). Más de lo que falta no se puede. Cantina con "Otro" no se puede. Con cantina anotada y cobro por equipo, cada equipo paga su mitad de la cancha y la cantina se cobra con el cobro que cierra la cuenta; "+ Cantina" solo anota. Un monto escrito a mano con equipo elegido queda anotado como de ese equipo.
- **Por equipo / por jugador**: la mitad redondea para arriba (`halfOfPending`) y se calcula sobre lo que se cobra en el mostrador (precio menos seña, que no es de ningún equipo). El equipo se guarda en `cash_flows.booking_team` (1, 2 o vacío, migración 092); lo no atribuido (cobros viejos o "Todo junto") llena primero al Equipo 1. La parte de un jugador sale del precio del turno dividido por `courts.capacity` (formato x 2), redondea para arriba; sin capacidad no se ofrece. Cuántos jugadores pagó un cobro se guarda en `booking_player_count` (migración 125). El sistema no guarda quién pagó cada peso, solo equipo y cantidad de jugadores; si hay que reclamar, se le reclama a quien reservó. Se admite cobrar a varios pagadores.
- Cobro combinado de turno y consumos anotados: lo orquesta el cliente en dos pasos idempotentes (primero `settleTab` de cada anotado, después la action de cobro del turno). Si falla el segundo, el consumo ya quedó cobrado.
- Reintento tras un corte de red: el cobro de turno (y solo el reintento) manda `expectedPendingCents` y `expectedPaidCents`, y la action los compara con el turno bloqueado (`rejectIfBalanceChanged`). Solo se puede reenviar el mismo intento con la misma clave, que rota recién cuando el servidor contesta. Si quedó sin respuesta, se puede salir; la duda queda guardada en memoria (recargar la olvida), con "Reintentar" y "Descartar" siempre disponibles y aviso de revisar Caja. No se bloquea el cierre (src/components/booking/slot-panel/use-slot-charges.ts, unconfirmed-charges.ts).
- **Anular un pago** (migración 125): con un asiento en contra (fila negativa con `reverses_cash_flow_id`), nunca con UPDATE ni DELETE; lo hacen dueño y encargado con confirmación. Solo cobros de turno de la misma noche operativa; nunca la seña, un turno saldado, uno con "No pagó", uno ya acreditado solo a las 24 h, ni turnos que no estén confirmed o completed (`chargeVoidBlock`, src/modules/bookings/booking.charge-void.ts). El libro muestra el pago anulado tachado con "Anulado" y no lista la fila negativa.

### Lo no cobrado: rojo, 24 horas y "No pagó"
- Un turno jugado y sin cobrar es urgente y va en rojo ("No cobrado" en la Grilla, "Cobrar $X" y "Turnos no cobrados" en Hoy y Caja), nunca como deuda. Un turno que se está jugando todavía no va en rojo; lo pagado entero va en verde. Es plata que todavía no entró.
- **Se acredita solo a las 24 h**: el cron `auto-credit-unpaid` (cada hora, minuto 15) registra en efectivo, como income / booking con la descripción "Acreditado solo: sin cobro registrado a las 24 h", lo que le falta a un turno completed cuando pasaron 24 h desde `ends_at` y desde `updated_at` (decisión del dueño 2026-09-26). Corre cross-tenant con el pool del worker, a nombre del primer admin activo, con audit log `booking.auto_credited` e idempotencia por la clave `auto-credit-24h-<bookingId>`; un complejo sin admin activo se saltea con aviso a Sentry. Cae en la caja de la noche en que corre y excluye lo dado por perdido. Corre en trialing, active, past_due, trial_expired y free; un complejo suspendido, bloqueado, cancelado o dado de baja no se toca (src/shared/jobs/workers/auto-credit-unpaid.worker.ts, src/modules/bookings/booking.auto-credit.ts). Acredita solo el turno, no los consumos anotados.
- **"No pagó"** (antes "Dar por perdido"; el botón cambió el 2026-11-28): cierra un turno ya jugado con lo que entró; lo que falta deja de estar en rojo, sale de "Turnos no cobrados" y nunca se acredita solo. Se guarda en `booking_write_offs` (migración 108: una fila por turno, UNIQUE(`booking_id`), monto en centavos, `written_off_by`, sin motivo por Ley 25.326; `turnogol_app` solo SELECT, INSERT y DELETE) porque el trigger `enforce_booking_invariants_fn` bloquea todo UPDATE de un turno completed. El servidor calcula el monto bajo SELECT FOR UPDATE con `expectedPendingCents`; audit log `booking.written_off`; se puede deshacer solo desde el aviso durante 15 minutos (validado en el servidor); un no_show borra el write-off (src/modules/bookings/booking.write-off.ts).
- Un turno saldado no se da por perdido y uno dado por perdido no se salda: lo impone la capa de servicio (`writeOffBooking`, `settleBookingsBatch`), no la DB; la migración 121 agrega la excepción del GUC `app.booking_settlement=on` a `enforce_booking_invariants_fn`.
- Un no-show no es deuda (ver CLAUDE.md): el castigo es el softban por reincidencia, no plata.

### Hoy y cobrar varios
- Hoy es un tablero con una fila por cancha: muestra el turno que terminó sin cobrarse (rojo, "Cobrar $X"); si no, el que se juega; si no, el próximo. Lo pagado entero va en verde sobre blanco. Lo de días anteriores es un renglón con el total que abre "Turnos no cobrados". Se refresca cada 60 s. Cobrar y vender se hacen desde ahí (src/app/(admin)/dashboard/_components/HoyShell.tsx).
- En la Grilla, el aviso "N sin cobrar · $X" (lo jugado y no cobrado) abre "Cobrar varios" si se mira la noche vigente; en otro día resalta esos turnos. En Hoy, el botón rojo "Cobrar los N · $X" existe con 2 o más turnos en rojo; con 1 turno hay texto "1 sin cobrar".
- Si en la tarjeta de un cobro bajan el monto, aparece lo que falta con "Los cobro después" (marcada de entrada) o "No los van a pagar", que cobra lo que entró y da por perdido lo que falta en el mismo toque.
- **Cobrar juntos en Caja** (`settleBookingsBatch`, 2026-12-09): el monto de la ventana es libre (un precio acordado, decisión 2026-11-27), pero el servidor compara la suma de lo que faltaba y lo ya cobrado con los turnos bloqueados (`assertBalanceUnchanged`). Si otro puesto cobró, anuló o cambió el precio, no se anota nada, el aviso dice lo que falta ahora y la ventana pasa a ese monto. "Ya estaban saldados" no mueve Caja.
- Al registrar un mes, un pack o marcar saldado (abonados), el staff elige "Cobrar ahora en Caja" (ingreso real hoy por el monto acordado, aunque difiera de N x tarifa) o "Ya estaba saldado" (marca saldados sin ingreso en Caja, para que a las 24 h el sistema no invente efectivo). Un "Ya estaba saldado" se puede deshacer; un saldado con plata en Caja no se borra solo. En el alta de un fijo por mes, pack o varias fechas el cobro es una sola línea con un solo medio; no existe "Tarjeta / MP".

## Por qué
- **Sin cierre de caja** (2026-09-11): la "Caja del día" (apertura, cierre inmutable, arqueo) se eliminó y no se repone, ni opcional. El "cierre" es el resumen automático de Cuentas (2026-09-25). Un "efectivo esperado en el cajón" sería el arqueo con otro nombre.
- **Cuentas como libro de la noche** (2026-09-25) y **dos destinos + Vender como modal** (2026-09-24, 2026-10-26): menos pantallas, la plata se cobra donde se mira.
- **El estado de la plata, no del sistema** (2026-09-25): un turno cobrado y uno impago no pueden verse iguales; por eso el rojo "No cobrado".
- **Acreditación a las 24 h** (2026-09-26): si nadie anota el cobro, se da por cobrado en efectivo (se había propuesto 7 días).
- **Catálogo en tablas, no en `tenants.settings`** (2026-07-22). Los cierres legacy de `daily_cash_closes` con `expected_cash` NULL usan la fórmula vieja y nunca se reinterpretan.
- **Cobrar a varios pagadores y pagos parciales** (2026-09-15) reemplazan la regla de un pagador por transacción de 2026-08-01.
- **Caja Rápida** (2026-12-04) reemplaza todos los modos de cobro anteriores.
- **Fuera de alcance de la cantina** (decidido con el dueño, 2026-07-22): recetas/BOM, combos con desglose, activos operativos con caución, historial de precios de costo y arqueo físico de stock. Fuera de alcance de Caja: facturación electrónica AFIP (ADR-011), integración contable externa, cierre por turno de personal, impresión de ticket, rendición entre socios.

## Lo que ya no es así
- La "Caja del día" (apertura con fondo inicial, cierre con arqueo, `CierreCard`, `closeDayAction` y frase CERRAR, mail y audit log `cashflow.daily_close`, "La caja del X ya fue cerrada", ajustes posteriores al cierre, `allowClosedDay`) se eliminó el 2026-09-11. Las tablas `daily_cash_opens` y `daily_cash_closes` quedan solo con datos históricos, sin UI ni escritura (`daily_cash_closes` conserva UNIQUE por tenant y fecha y REVOKE UPDATE/DELETE; el worker `data-retention-cleanup` las borra al dar de baja un tenant). Tampoco existe la alerta "caja de ayer sin cerrar". Los guards de escritura por día del 2026-07-24 (`assertDayOpen`, fecha futura de apertura/cierre) ya no existen; quedan comentarios viejos que los nombran en canteen-tab.service.ts, reservas/actions.ts y tournament-payment.service.ts.
- Todo lo documentado sobre cierre diario (ritual de 90 segundos, "cierre diario unificado", lista de funcionalidades de 2026-09-01) quedó superado por esa eliminación.
- El veto del 2026-09-12 de no reponer navegación por fecha en Caja quedó superado: desde 2026-09-25 hay flechas de día (`?dia=`). Siguen vetados apertura, cierre y arqueo.
- Caja con tres destinos (Vender raíz, Cuentas, Productos) y la pantalla Vender dentro de Caja se reemplazaron el 2026-09-24 por dos destinos y Vender como modal.
- El veto de no agregar `category` a `canteen_products` se superó con la migración 093 (2026-09-25).
- Cuentas con tabla de deudas a la izquierda y diario a la derecha (densidad de la spec caja v3.0) se reemplazó por el libro de una columna (2026-09-25). Los tamaños de página ya no son 25/20/25 sino 100/20/40.
- La cantina sin stock en JSONB, la tabla `products`, la venta rápida que no descuenta stock y el inventario "candidato v1.5" ya no existen: el stock con ledger está construido.
- La visión de unificar Caja, cantina, fiados, torneos y turnos sin cobrar en una corriente con vista "Plata en la calle" se descartó; hoy es "Sin cobrar" en Cuentas.
- Cobro de turno: "Equipo 1 / Equipo 2" deducido del orden de cobros (`teamSplit`), "Pagaron 4 de 10", "Dividir pago por equipo", "Cobrar la mitad", el panel de la Grilla con tres modos y el modal de Hoy "Todo junto / Por equipo / Por jugador" se reemplazaron por la Caja Rápida (2026-12-04). "Cobrar ahora" conviviendo con "Anotar al turno" también.
- La decisión D2 (2026-08-01) de un pagador por transacción, la visión v2 de un solo movimiento para turno más cantina sin pagos parciales ni métodos mixtos, y el "sin pago dividido" ya no valen.
- Métodos de la spec original (tarjeta crédito/débito, cheque) y "finalizar con saldo pendiente lo deja como deuda del jugador": hoy son cuatro métodos y un turno jugado sin cobrar no es deuda.
- El reporte de caja exportable a Excel y PDF filtrable por fechas no existe en esa forma. Tampoco el conteo "Hoy: $X" en la barra lateral.
- Hoy sin cifras de plata y con "vender en Caja", y la columna fija de Vender de 380 px, quedaron superados: Hoy muestra el monto en "Cobrar $X" y abre Vender como modal. La Grilla ya no tiene "Por cobrar hoy"; es "N sin cobrar · $X".
- El ámbar "Por cobrar" para lo jugado y no cobrado: ahora es rojo.
- El despliegue pendiente del worker que excluye lo perdido ya está en main.

## No decidido
- Nada abierto de Caja y cantina en los hechos relevados.
