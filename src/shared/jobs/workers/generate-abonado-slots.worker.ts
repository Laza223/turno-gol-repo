import type { PgBoss } from 'pg-boss'
import { and, eq, sql as drizzleSql } from 'drizzle-orm'
import { getWorkerSql, withTenantContext } from '@/shared/db/client'
import { pgErrorMeta } from '@/shared/db/pg-errors'
import { abonados } from '@/shared/db/schema'
import { generateSlotDates } from '@/modules/abonados/slot-generator'
import { getAbonadoSlotConflicts, rowToAbonadoRow } from '@/modules/abonados/abonado.service'
import { slotIsPhysicallyNextDay } from '@/modules/bookings/booking.service'
import {
  assignSettlementCoverageForAbonado,
  lockAbonadoForCoverage,
} from '@/modules/settlements/settlement.service'
import { paidPeriodCutoffFrom } from '@/modules/bookings/paid-period.guard'
import { physicalRange } from '@/shared/time/physical-range'
import { logger } from '@/shared/lib/logger'
import { CRON_WORK_OPTIONS } from '../definitions'

const JOB_NAME = 'generate-abonado-slots'

function artToday(): string {
  return new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10)
}

export async function runRollingSlotGeneration(): Promise<void> {
  // Cross-tenant scan (Fable 5 P0) — needs the service-role pool, otherwise a
  // restricted app role sees 0 active abonados under RLS. Per-abonado reads
  // and the slot INSERT below run tenant-scoped instead.
  const sql = getWorkerSql()
  const today = artToday()

  // De acá solo salen QUÉ fijos mirar y los datos del complejo. Los del fijo
  // (precio, modo, cancha, horario, titular) se leen adentro de su transacción.
  const abonadoRows = await sql<
    {
      id: string
      tenant_id: string
      tenant_status: string
      current_period_end: string | null
      closed_dates: string[] | null
    }[]
  >`
    SELECT a.id, a.tenant_id,
           t.status AS tenant_status,
           s.current_period_end,
           ARRAY(SELECT (d::date)::text FROM unnest(t.closed_dates) AS d) AS closed_dates
    FROM abonados a
    JOIN tenants t ON t.id = a.tenant_id
    LEFT JOIN tenant_subscriptions s ON s.tenant_id = a.tenant_id
    WHERE a.status = 'active'
  `

  // `canceled` NO está acá (2026-08-20): el complejo dado de baja sigue operando
  // hasta el fin del período que ya pagó, así que sus turnos fijos se le siguen
  // generando — recortados en el corte por `paidPeriodCutoffFrom` más abajo.
  // Antes se lo saltaba entero y los clientes con turno fijo se quedaban sin
  // sesiones desde el día uno de una baja con dos meses pagos por delante.
  // `trial_expired` (y su alias `free`): el panel está en solo lectura y no se
  // cargan turnos nuevos, así que los fijos dejan de generar fechas. Las ya
  // cargadas quedan en la grilla; al pagar se vuelven a generar.
  const SKIP_STATUSES = new Set([
    'suspended',
    'blocked',
    'churned',
    'deleted',
    'trial_expired',
    'free',
    // Un borrador no tiene turnos fijos: se cargan después de la entrega.
    'draft',
  ])

  const candidates = abonadoRows.filter((a) => !SKIP_STATUSES.has(a.tenant_status))

  // El estado futuro de TODOS los abonados en una sola consulta cross-tenant,
  // antes del loop. Antes cada abonado abría su propio `withTenantContext`
  // (transacción + SET LOCAL) solo para preguntar cuántas sesiones futuras
  // tenía y cuál era la última — dos consultas por abonado, y la transacción se
  // abría incluso para los que salían en el acto por tener el cupo lleno, que
  // en régimen estable son la mayoría. Ahora esos ni entran.
  const futureByAbonado = new Map<string, { n: number; last: string | null }>()
  if (candidates.length > 0) {
    const futureRows = await sql<{ abonado_id: string; n: number; last: string | null }[]>`
      SELECT abonado_id, COUNT(*)::int AS n, MAX(date::text) AS last
      FROM bookings
      WHERE abonado_id = ANY(${candidates.map((a) => a.id)}::uuid[])
        AND date >= ${today}::date
      GROUP BY abonado_id
    `
    for (const r of futureRows) futureByAbonado.set(r.abonado_id, { n: r.n, last: r.last })
  }

  // Un fijo que falla (otro puesto lo tiene tomado más que el `lock_timeout`) no
  // deja sin fechas a los que siguen. El job igual termina en error.
  let failed = 0

  for (const candidate of candidates) {
    const future = futureByAbonado.get(candidate.id) ?? { n: 0, last: null }
    if (future.n >= 4) continue

    try {
      // Tenant is known per-abonado — the reads and the INSERT below run
      // tenant-scoped (Fable 5 P0), not on the service-role pool above.
      const generated = await withTenantContext(candidate.tenant_id, async (tx) => {
        // Una baja o una edición pueden estar en vuelo, o haber commiteado después
        // de armar la lista: se toma el fijo (se espera a la otra transacción) y
        // recién ahí se lee, en otra sentencia. La FK del INSERT sola no alcanza:
        // espera, pero no vuelve a mirar el estado.
        const locked = await lockAbonadoForCoverage(candidate.tenant_id, candidate.id, tx)
        if (locked?.status !== 'active') return 0
        const [row] = await tx
          .select()
          .from(abonados)
          .where(and(eq(abonados.id, candidate.id), eq(abonados.tenantId, candidate.tenant_id)))
        const abonado = rowToAbonadoRow(row!)

        const lastDate = future.last

        // fromDate = day after last booking (7 days later, same weekday), or today
        let fromDate: string
        if (lastDate) {
          const ms = new Date(`${lastDate}T00:00:00Z`).getTime() + 7 * 86_400_000
          fromDate = new Date(ms).toISOString().slice(0, 10)
        } else {
          fromDate = today
        }

        const closedDates = (candidate.closed_dates ?? []).filter(Boolean)
        const slotDates = generateSlotDates({
          dayOfWeek: abonado.dayOfWeek,
          startsOn: abonado.startsOn.toISOString().slice(0, 10),
          endsOn: abonado.endsOn ? abonado.endsOn.toISOString().slice(0, 10) : null,
          fromDate,
          count: 4,
          closedDates,
        })

        const cutoff = paidPeriodCutoffFrom(candidate.tenant_status, candidate.current_period_end)
        const bookableDates = cutoff === null ? slotDates : slotDates.filter((d) => d <= cutoff)

        // Madrugada/día-operativo: mismo cálculo que insertBookingsForSlots
        // (abonado.service.ts) — recurrencia semanal, mismo día calendario en
        // todas las fechas generadas, así que se resuelve una sola vez.
        const physicallyNextDay =
          bookableDates.length > 0
            ? await slotIsPhysicallyNextDay(
                abonado.tenantId,
                bookableDates[0]!,
                abonado.timeStart,
                tx,
              )
            : false

        // Un chequeo de conflicto para las 4 fechas (reusa el mismo predicado
        // por día + franja horaria que la vista previa del alta) y un INSERT
        // multi-fila, en vez de dos consultas por fecha.
        const conflicting = new Set(
          await getAbonadoSlotConflicts(
            abonado.tenantId,
            abonado.courtId,
            abonado.timeStart,
            abonado.timeEnd,
            bookableDates,
            tx,
          ),
        )
        const freeDates = bookableDates.filter((d) => !conflicting.has(d))
        if (freeDates.length === 0) return 0

        const values = drizzleSql.join(
          freeDates.map((dateStr) => {
            const { startsAt, endsAt } = physicalRange({
              date: dateStr,
              timeStart: abonado.timeStart,
              timeEnd: abonado.timeEnd,
              physicallyNextDay,
            })
            // Sin jugador vinculado, la sesión rodante también lleva el nombre
            // del abonado como guest_name — mismo criterio que insertBookingsForSlots
            // (abonado.service.ts): BookingCard.bookingDisplayName mira guestName
            // antes que playerFirstName.
            const guestName = abonado.playerId ? null : abonado.contactName
            const sessionPrice = abonado.billingMode === 'monthly' ? 0 : abonado.pricePerSession
            const guestPhone = abonado.playerId ? null : abonado.contactPhone
            return drizzleSql`(
            ${abonado.tenantId}, ${abonado.courtId}, ${abonado.playerId}, ${abonado.id},
            ${dateStr}::date, ${abonado.timeStart}::time, ${abonado.timeEnd}::time,
            ${startsAt.toISOString()}::timestamptz, ${endsAt.toISOString()}::timestamptz,
            'fixed', 'confirmed', ${sessionPrice}, 0, 'not_required', ${guestName}, ${guestPhone}
          )`
          }),
          drizzleSql`, `,
        )

        // `ON CONFLICT DO NOTHING` cubre el exclusion constraint igual que antes:
        // si otra transacción ganó una de estas horas entre el chequeo optimista
        // y este INSERT, esa fila se saltea sin voltear las demás.
        const inserted = await tx.execute(drizzleSql`
        INSERT INTO bookings (
          tenant_id, court_id, player_id, abonado_id,
          date, time_start, time_end,
          starts_at, ends_at,
          type, status, price_snapshot, deposit_amount, deposit_status, guest_name, guest_phone
        ) VALUES ${values}
        ON CONFLICT DO NOTHING
        RETURNING id
      `)
        const count = (inserted as unknown as unknown[]).length
        if (count > 0) {
          await assignSettlementCoverageForAbonado(abonado.tenantId, abonado.id, tx)
        }
        return count
      })

      if (generated > 0) {
        logger.info('generated abonado slots', {
          module: 'generate-abonado-slots',
          abonadoId: candidate.id,
          count: generated,
        })
      }
    } catch (err) {
      // Por fuera de `withTenantContext`: el rollback de ese fijo ya corrió.
      failed++
      logger.error('failed abonado slot generation', {
        module: 'generate-abonado-slots',
        tenantId: candidate.tenant_id,
        abonadoId: candidate.id,
        ...pgErrorMeta(err),
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }

  if (failed > 0) {
    throw new Error(`abonado slot generation failed for ${failed}/${candidates.length} abonado(s)`)
  }
}

export async function registerGenerateAbonadoSlotsWorker(boss: PgBoss): Promise<void> {
  await boss.schedule(JOB_NAME, '0 6 * * *', {})
  await boss.work(JOB_NAME, CRON_WORK_OPTIONS, async () => {
    await runRollingSlotGeneration()
  })
  logger.info('registered queue', { module: 'workers', queue: JOB_NAME })
}
