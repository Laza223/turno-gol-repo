# Caja Rápida: cobrar un turno en una columna, sin pestañas ni scroll

**Fecha**: 2026-12-04 · **Decide**: el dueño (el pedido y las 7 respuestas de abajo) + esta sesión (cómo)

## Origen

El cobro de un turno (el mismo modal en Hoy, en la Grilla y, desde el PR 3, en el detalle de la
reserva) tenía tres pestañas (Todo junto / Por equipo / Por jugador), varios verdes compitiendo, hasta
seis botones de ancho completo apilados y scroll adentro en la notebook del mostrador (en 1366 × 768
quedan unos 618 px útiles). En hora pico se cobra en tres segundos o no se cobra.

## Qué se decide

Una sola columna de 480 px (`DialogContent size="default"`; en el celular sigue la hoja desde abajo del
molde) que descuenta del saldo hasta llegar a $ 0. De arriba abajo:

1. **Cabecera**: el ⋯ a la izquierda con todas las excepciones, el nombre, "Cancha 1 F7 · 19:00 a 20:00"
   y "Terminó hace 16 min", la X a la derecha.
2. **Resumen**: "Falta cobrar $ X" en grande (rojo si ya se jugó) o "Pagado" en verde; también
   "Saldado", "Por mes", "Sin costo", "No pagó $ X" y "No vino". La línea "Total · Cobrado" aparece solo
   si hubo un pago, seña o cantina. El botón de contorno "Cantina" va en este bloque.
3. **Pagos registrados**: renglones chicos ("$ 42.000 · Efectivo · Equipo 1") con una × para deshacer
   cada uno, la seña (sin ×) y la cantina anotada ("Cantina $ 4.000 · 2 × Cerveza", × = quitar del
   turno). Dos renglones a la vista y "Ver los N" para no romper el alto.
4. **Cobro**: atajos "Todo · Equipo 1 · Equipo 2" (el equipo que pagó queda quieto con "Equipo N pagó"
   y se elige el otro), el contador "− 1 jug. $ 6.000 +", un solo campo de monto que los atajos
   precargan y se puede pisar, y los medios de pago en un toque.
5. **Un solo botón verde** al pie: "Cobrar $ X" si el monto cubre todo (se desliza en el celular, un clic
   con mouse) o "Sumar pago de $ X" si es menos (un toque; el modal sigue abierto con lo que resta).
   Enter en el monto cobra (con el dedo, solo los parciales: cobrar todo no se esquiva con Enter).
6. **"Siguiente para cobrar"** al pie, como antes.

Sin pestañas, sin `<select>`, sin "+ Agregar otro medio de pago" (un pago mixto son dos pagos
seguidos) y sin botones secundarios de ancho completo.

## Las respuestas del dueño (2026-12-04)

1. **"No pagó" queda, en el ⋯**, con la lógica de siempre (dar por perdido). No se crea "Quedó
   debiendo".
2. **La × anula un pago**: asiento en contra, nada se borra. **Solo los pagos de la misma noche
   operativa**, con confirmación ("¿Anular este pago?").
3. **Anulan el dueño y el encargado.**
4. **Con cantina y cobro por equipo**: cada equipo paga su mitad de la cancha; la cantina se cobra con el
   cobro que cierra la cuenta.
5. **Después de un pago por jugador queda otro jugador elegido**; después de cualquier otro parcial, lo
   que resta (o el otro equipo, si uno quedó pago).
6. **"+ Cantina" solo anota al turno.** Para cobrar algo suelto en el momento está Vender. Deja sin
   efecto el "Cobrar ahora convive con Anotar al turno" del 2026-11-18
   ([consumos anotados](2026-11-17-consumos-anotados-al-turno.md)).
7. **La Caja Rápida va en Hoy, Grilla y el detalle de la reserva**; el código de pestañas se borra.

## Qué se guarda (migración 125)

- **Equipo**: ya se guardaba (`cash_flows.booking_team`, migr. 092).
- **Jugadores**: columna nueva `cash_flows.booking_player_count` (1 a 22, solo cobros de turno). El
  renglón muestra "Equipo 1", "2 jugadores", "2 jugadores · Equipo 1" o nada.
- **Completo o parcial no se guarda**: sale de la cuenta. Guardado podría contradecir el saldo si después
  se edita el precio o se anula otro pago.
- **Anular**: `cash_flows.reverses_cash_flow_id`. La anulación es una fila con el monto en negativo que
  apunta al pago (índice único: se anula una sola vez; un trigger exige que sea espejo exacto: mismo
  turno, medio, equipo, jugadores y `occurred_at`). Casi todos los lectores **suman** `cash_flows`
  (saldo, equipos, auto-acreditación, Caja, métricas, reportes) y se netean solos; los que **listan o
  cuentan** usan `activeCashFlowSql`. En Caja › Cuentas el pago anulado queda tachado con "Anulado".
- **No se anula** la seña, un pago de otra noche, un turno saldado, uno cerrado con "No pagó" ni uno que
  ya se acreditó solo a las 24 h (la clave fija del cron lo haría entrar en un bucle). Un turno jugado
  que queda debiendo por una anulación sigue la regla de siempre: si no se vuelve a cobrar, se acredita
  solo en efectivo a las 24 h de terminado (el diálogo lo avisa).

## Regla del botón (pura, `src/components/booking/slot-panel/quick-charge.ts`)

`cancha` = lo que falta de la cancha; `cantina` = lo anotado; falta = la suma.

| Monto en el campo                  | Qué hace                                                                    |
| ---------------------------------- | --------------------------------------------------------------------------- |
| = falta                            | Salda cada anotado y cobra la cancha por la acción de siempre: "Cobrar $ X" |
| ≤ cancha y < falta                 | Solo cancha, la cantina espera: "Sumar pago de $ X"                         |
| entre cancha y falta (con cantina) | No se puede: "Con la cantina, cobrá todo o hasta $ Y de la cancha"          |
| > falta                            | No se puede: "Es más de lo que falta"                                       |
| cantina con "Otro"                 | No se puede: `settleTab` no lo admite                                       |

## Qué deja sin efecto

- [Molde de modales](2026-12-04-molde-modales.md): el cobro a 672 px con los equipos lado a lado y un
  botón por equipo.
- [Rediseño de botones](2026-12-02-rediseno-botones.md), sección Hoy: "Pagó uno", las pestañas de tres
  opciones, el rótulo "y dar por jugado" y los botones de contorno debajo del cobro. "Cancelar reserva"
  estaba a la vista porque escondido en el ⋯ el mostrador no lo encontraba; vuelve al ⋯ por pedido
  explícito del dueño en este rediseño.
- Un parcial sobre un turno ya terminado lo sigue dando por jugado (lo hace la acción de siempre); el
  rótulo ya no lo dice.

## Detalles de uso (decisión del dueño, 2026-12-05)

- Con un equipo elegido, un monto escrito a mano igual queda anotado como de ese equipo: suele ser lo
  que puso ese equipo.
- La × de un anotado de cantina lo saca del turno sin confirmación (como antes): se vuelve a anotar en
  dos toques.

## Riesgos aceptados

- **Orden del deploy**: la migración 125 va sola y se mergea antes que el código. El código nuevo
  escribe `cash_flows` nombrando las columnas nuevas, así que contra la base vieja fallaría el cobro.
  Con la web vieja un rato sobre la base nueva, Caja puede mostrar un renglón negativo; los totales no
  cambian.
- **Un lector nuevo que filtre `amount > 0` o cuente filas** se equivoca: lo frena la regla en
  `.claude/rules/plata.md`, y el CHECK y el trigger impiden negativos que no sean anulaciones.
