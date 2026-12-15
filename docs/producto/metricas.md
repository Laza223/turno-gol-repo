---
tema: Métricas y reportes
verificado: 2026-12-13
codigo:
  - src/modules/reports/
  - src/modules/metrics/
  - src/app/(admin)/analiticas/
  - src/app/api/reports/revenue/
  - src/app/api/admin/metrics/
  - src/shared/jobs/workers/daily-summary.worker.ts
  - src/shared/jobs/workers/data-retention-cleanup.worker.ts
  - src/components/analytics/SiteAnalytics.tsx
---
# Métricas y reportes

> Fuente de verdad sobre métricas y reportes. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR.

## Qué es
Es la pantalla donde el dueño ve cuánta plata entró en el mes, qué cancha rindió más y qué tan ocupadas estuvieron. También incluye la exportación a CSV y el resumen semanal por mail. Es solo para el dueño.

## Cómo funciona hoy

### Acceso
- La pantalla es `/analiticas`; `/metricas` y `/reportes` redirigen ahí. En el menú lateral se rotula "Reportes" (src/app/(admin)/analiticas/page.tsx).
- Solo el dueño (`admin`). La página usa `requireAdminStaff` y `GET /api/admin/metrics` y `GET /api/reports/revenue` exigen rol `admin`; el Encargado rebota a `/dashboard` (src/app/api/admin/metrics/route.ts).
- No hay límites por plan: todos los planes ven los mismos reportes (solo se filtra por rol).

### Qué muestra
- Es un tablero del mes elegido, con flechas para cambiar de mes (no hay rango libre de fechas). Arriba, lo que entró y cada cancha ordenada de más a menos cobrado (monto, barra, turnos y % ocupada) (src/app/(admin)/analiticas/MonthBoard.tsx).
- Abajo, "Por dónde entró": Efectivo, MercadoPago y Transferencia siempre; "Otro" solo si hubo.
- "Con ajustes" aparece solo si hubo ajustes.
- Comparación: en el mes en curso dice "En todo <mes anterior>: $ X" sin porcentaje; con el mes cerrado muestra "% vs mes anterior".
- Una tarjeta "Por qué se cayeron turnos" con las cancelaciones del mes por motivo (motivo cerrado, dato del complejo y no de personas) cuando hay cancelaciones (src/app/(admin)/analiticas/CancelReasonsCard.tsx).
- Solo en el mes en curso, "Últimos 30 días": los 5 horarios de inicio más pedidos (cuentan también reservas canceladas) y la tasa de ausencias con tendencia contra los 30 días anteriores. La tendencia se omite si en alguna de las dos ventanas hay menos de 30 turnos terminados. Se refresca cada 60 s (src/modules/metrics/metrics.service.ts).
- Un mes vacío no muestra números de ejemplo ni "Exportar CSV".
- No hay gráficos (se sacaron los cuatro y `recharts` salió del proyecto), ni proyecciones, ni rentabilidad por horario, ni PDF. No existe "horas valle".

### Cómo se calcula
- Ingreso: suma de `cash_flows` de tipo `income`. Las métricas de plata siguen sumando `cash_flows`; lo cobrado es plata real y lo dado por perdido se muestra aparte. El saldo derivado (`summarizeBookingCharges` y sus espejos SQL) resta también lo dado por perdido (src/modules/reports/report.service.ts).
- Ocupación: minutos reservados sobre minutos disponibles, a un decimal (0 a 100). El numerador cuenta reservas `confirmed`, `completed` y `no_show`; el denominador suma las horas de apertura por día por cantidad de canchas `online`. Usa `effectiveCloseMins`, así que un complejo que cierra de madrugada no da 0% (src/modules/reports/report.utils.ts).
- En el mes en curso la ocupación cuenta del día 1 hasta hoy inclusive, no sobre todo el mes.
- Día operativo: los reportes agrupan por día operativo del complejo, no por día calendario UTC. `getMonthBounds(month, cutoffMins)` devuelve el período como días operativos (para `bookings.date`) e instantes (para `cash_flows.occurred_at`); `getRevenueReport` resuelve el período adentro; `getCashFlowsForExport` exige `cutoffMins`. El mes en curso también se calcula en día operativo (src/modules/reports/report.utils.ts).

### Exportar CSV
- `GET /api/reports/revenue?from&to&format=csv` baja `reporte-{from}-{to}.csv` (src/app/api/reports/revenue/route.ts, src/app/api/reports/revenue/revenue-csv.ts).
- Con BOM, separador `;`, saltos CRLF y columnas Fecha;Tipo;Categoría;Monto;Método;Descripción;Cancha. El monto va en pesos con coma decimal (no en centavos) y el gasto en negativo.
- Rechaza con 400 `VALIDATION_ERROR` o `INVALID_RANGE`, y `RANGE_TOO_LARGE` si el rango pasa de 366 días. Tiene rate-limit `adminCrud`.

### Resumen semanal por mail
- Llega el lunes al dueño, es opt-in por complejo y va solo a administradores.
- Trae solo lo que entró (igual que Métricas, sin egresos ni ajustes), el desglose efectivo / MercadoPago / transferencia ("Otro" solo si hubo) y el % contra la semana anterior (sin comparación si la anterior no tuvo ingresos).
- Cuelga del cron diario de las 08:00 ART (src/modules/reports/weekly-summary.ts, src/shared/jobs/workers/daily-summary.worker.ts).

### Datos de analítica y retención
- La tabla `analytics_events` (migración 072) se retiene 12 meses y se purga con `purgeOldAnalyticsEvents` dentro de `data-retention-cleanup` (src/shared/jobs/workers/data-retention-cleanup.worker.ts).
- La web pública sí tiene analítica de visitas: `@vercel/analytics` y el componente `SiteAnalytics` (src/components/analytics/SiteAnalytics.tsx).

### Cómo se mide el éxito (PRODUCT.md)
- Portal: funciona si entran reservas que no pasaron por el WhatsApp del complejo y el jugador reserva solo y rápido. El rediseño del portal se mide contra la línea base del 2026-10-14.
- Panel: funciona si de 20 a 22 el encargado registra cada cobro y venta sin errores de plata.
- No se inventan volúmenes, entrevistas, testimonios ni cupos.
- Las métricas del Crack del día (jugadores por día, retorno, compartidos, llegadas que reservan) son para decidir y no se usan en ventas ni marketing hasta estar medidas.
- Foto de fricción del portal al 2026-10-14 (dato histórico, del commit ece4ef34, no re-medido tras el rediseño): reservar un turno de hoy sin seña en celular de 390 px costaba 6 pantallas y 5 toques a un jugador nuevo con Google, 7 y 6 con email, y 3 y 2 a quien vuelve con sesión; 40 de 70 textos de error y estado no decían qué pasó o qué hacer.

## Por qué
- 2026-08-07: los reportes cortan por día operativo (corte hacia adelante, sin re-bucketing de datos). Los históricos cambiaron de valor y los complejos con `closes_next_day` pasaron de 0% de ocupación a la ocupación real.
- 2026-09-26, "canchas primero": se rediseñó Métricas alrededor de las canchas y se eliminaron los gráficos. El dueño del piloto no entraba nunca a Métricas en 8 días medidos; si la pantalla nueva se usa o no se mide aparte.
- 2026-10-22: el resumen semanal por mail existe con el contenido de arriba (solo ingresos, desglose y comparación).
- 2026-11-07: lo dado por perdido se muestra aparte y resta del saldo derivado, no de lo cobrado.

## Lo que ya no es así
- Los reportes ya no van en UTC calendario: desde 2026-08-07 usan día operativo. `.claude/rules/caja.md` todavía dice que `reports/` sigue en UTC; está desactualizado.
- La visión v2 de organizar Métricas por preguntas con mapa de calor semana por hora quedó superada el 2026-09-26 por "canchas primero".
- El "Reporte del lunes" soñado (reservas entradas solas, fuera de horario, turnos y clientes recuperados) no es el contenido real: el semanal existe con otro contenido (decisión 2026-10-22). Descartados: ocupación por cancha, reservas online y "te deben hoy".
- Las estadísticas del plan de negocio están solo en parte: hay ocupación y cobrado por cancha, horarios más pedidos y tasa de ausencias; no hay desglose por día de semana ni franja de baja demanda ni clientes más frecuentes.
- La vieja user story de Reportes pedía rango libre de fechas, egreso y balance neto: hoy el selector es mensual y "Con ajustes" reemplaza al saldo.
- La nota de ideas del 2026-11-08 que decía que la web no tenía analítica de visitas está vieja.
