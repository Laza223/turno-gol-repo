import { sql, eq, and } from 'drizzle-orm'
import { activeCashFlowSql } from '@/modules/cashflow/cashflow.service'
import { abonados, auditLogs, bookings, tenants } from '@/shared/db/schema'
import type { DbTx } from '@/shared/db/client'
import { insertAuditLog } from '@/shared/db/audit'
import { ensurePTR, playerBelongsToTenant } from '@/modules/relationships/ptr.service'
import { lockPlayerRemoval } from '@/modules/relationships/player-removal-lock'
import { getCourtById } from '@/modules/courts/court.service'
import { generateSlotDates } from './slot-generator'
import { isExclusionViolation, slotIsPhysicallyNextDay } from '@/modules/bookings/booking.service'
import { paidPeriodCutoff } from '@/modules/bookings/paid-period.guard'
import { physicalRange } from '@/shared/time/physical-range'
import { findAbonadoBookingOverlaps } from '@/modules/bookings/booking.overlap'
import {
  AbonadoConflictError,
  AbonadoNotFoundError,
  AbonadoAlreadyCanceledError,
  ReactivationConflictError,
  CourtNotFoundError,
  PlayerNotClientError,
} from './abonado.errors'
import {
  assignSettlementCoverageForAbonado,
  lockAbonadoForCoverage,
  resolveAbonadoPeriodReplay,
  settleAbonadoPeriod,
} from '@/modules/settlements/settlement.service'
import { SettlementConflictError } from '@/modules/settlements/settlement.errors'
import { chargeConflictMessage } from '@/modules/cashflow/cashflow.service'
import type {
  AbonadoBillingMode,
  AbonadoRow,
  AbonadoStatus,
  AbonadoPaymentMethod,
  CreateAbonadoInput,
  UpdateAbonadoAgreementInput,
} from './abonado.types'

export function rowToAbonadoRow(r: typeof abonados.$inferSelect): AbonadoRow {
  return {
    id: r.id,
    tenantId: r.tenantId,
    courtId: r.courtId,
    playerId: r.playerId ?? null,
    contactName: r.contactName,
    contactPhone: r.contactPhone,
    dayOfWeek: r.dayOfWeek,
    timeStart: r.timeStart,
    timeEnd: r.timeEnd,
    pricePerSession: r.pricePerSession,
    startsOn: r.startsOn,
    endsOn: r.endsOn ?? null,
    status: r.status,
    paymentMethod: r.paymentMethod,
    billingMode: r.billingMode as AbonadoBillingMode,
    agreedAmount: r.agreedAmount,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  }
}

function artToday(): string {
  return new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10)
}

export async function getClosedDates(tenantId: string, tx: DbTx): Promise<string[]> {
  const rows = await tx
    .select({ closedDates: tenants.closedDates })
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1)
  return (rows[0]?.closedDates ?? []) as string[]
}

export async function checkAbonadoSlotConflict(
  courtId: string,
  dayOfWeek: number,
  timeStart: string,
  timeEnd: string,
  tenantId: string,
  excludeId: string | null,
  tx: DbTx,
): Promise<boolean> {
  // Misma regla que el constraint `no_overlapping_abonados` (migr. 004): se
  // pisan si el horario se SOLAPA, no solo si es idéntico. Con igualdad exacta,
  // un 20:00–23:00 sobre un 21:00–22:00 pasaba este chequeo y el INSERT
  // reventaba con 23P01 → pantalla de error en vez de AbonadoConflictError.
  const rows = await tx.execute(sql`
    SELECT id FROM abonados
    WHERE tenant_id = ${tenantId}
      AND court_id = ${courtId}
      AND day_of_week = ${dayOfWeek}
      AND time_start < ${timeEnd}::time
      AND time_end > ${timeStart}::time
      AND status = 'active'
      ${excludeId ? sql`AND id != ${excludeId}` : sql``}
    LIMIT 1
  `)
  return (rows as unknown[]).length > 0
}

/**
 * SELECT ... FOR UPDATE sobre la fila de la cancha: serializa transacciones
 * concurrentes que van a insertar bookings para este court. Mismo mecanismo
 * que `lockCourtOrThrow` (booking.service.ts) usa en createManualBooking/
 * createOnlineBooking, pero SIN su chequeo de status==='online' — los
 * abonados nunca lo exigieron (una cancha offline en mantenimiento no impide
 * dar de alta un turno fijo a futuro) y ampliar esa regla no es parte de este
 * fix. Cierra en el origen la ventana de carrera entre createAbonado/
 * reactivateAbonado concurrentes (o contra createManualBooking/
 * createOnlineBooking) sobre la misma cancha: mientras el lock está tomado,
 * ninguna otra transacción puede insertar un booking que el chequeo optimista de
 * solapamiento (`findAbonadoBookingOverlaps`) todavía no vio.
 */
export async function lockCourtRow(courtId: string, tx: DbTx): Promise<void> {
  await tx.execute(sql`SELECT id FROM courts WHERE id = ${courtId} FOR UPDATE`)
}

async function insertBookingsForSlots(
  slotDates: string[],
  abonado: AbonadoRow,
  tenantId: string,
  tx: DbTx,
): Promise<{ slotsGenerated: number; conflictDates: string[] }> {
  const conflictDates: string[] = []
  const validRows: Array<{ dateStr: string; startsAt: Date; endsAt: Date }> = []

  const physicallyNextDay =
    slotDates.length > 0
      ? await slotIsPhysicallyNextDay(tenantId, slotDates[0]!, abonado.timeStart, tx)
      : false

  // Los rangos de todas las fechas primero, y una sola consulta de solapamiento
  // para el lote. Antes había un SELECT por fecha: 8 fijos por alta o
  // reactivación de abonado (`count: 8` más abajo). El predicado que usa
  // `findAbonadoBookingOverlaps` es el ANCHO —cualquier reserva no cancelada
  // ocupa el turno—, idéntico al de la función fila-por-fila que reemplaza.
  const candidates = slotDates.map((dateStr) => {
    const { startsAt, endsAt } = physicalRange({
      date: dateStr,
      timeStart: abonado.timeStart,
      timeEnd: abonado.timeEnd,
      physicallyNextDay,
    })
    return { courtId: abonado.courtId, dateStr, startsAt, endsAt }
  })

  const taken = await findAbonadoBookingOverlaps(candidates, tx)
  candidates.forEach((c, i) => {
    if (taken.has(i)) conflictDates.push(c.dateStr)
    else validRows.push({ dateStr: c.dateStr, startsAt: c.startsAt, endsAt: c.endsAt })
  })

  if (validRows.length === 0) {
    return { slotsGenerated: 0, conflictDates }
  }

  const rowFor = ({ dateStr, startsAt, endsAt }: (typeof validRows)[number]) => ({
    tenantId,
    courtId: abonado.courtId,
    playerId: abonado.playerId ?? null,
    abonadoId: abonado.id,
    date: new Date(`${dateStr}T00:00:00Z`),
    timeStart: abonado.timeStart,
    timeEnd: abonado.timeEnd,
    startsAt,
    endsAt,
    type: 'fixed' as const,
    status: 'confirmed' as const,
    // Sin jugador vinculado, la sesión muestra el nombre del abonado en la
    // grilla (BookingCard.bookingDisplayName mira guestName antes que
    // playerFirstName) — criterio obligatorio del evento semanal sin cuenta.
    guestName: abonado.playerId ? null : abonado.contactName,
    // Mismo criterio que el nombre: sin cuenta, el teléfono del fijo viaja a cada
    // fecha (deudas y WhatsApp leen `guest_phone`, no el del fijo).
    guestPhone: abonado.playerId ? null : abonado.contactPhone,
    priceSnapshot: abonado.billingMode === 'monthly' ? 0 : abonado.pricePerSession,
    depositAmount: 0,
    depositStatus: 'not_required' as const,
    paymentMethod: null,
  })

  try {
    // Bajo savepoint (tx.transaction anidado = SAVEPOINT en postgres-js): si el
    // exclusion constraint revienta, un ROLLBACK TO SAVEPOINT deja la
    // transacción externa sana para el fallback de abajo. Un catch sin
    // savepoint la dejaría abortada ("current transaction is aborted") para
    // cualquier query posterior, incluida la del fallback.
    await tx.transaction(async (tx2) => {
      await tx2.insert(bookings).values(validRows.map(rowFor))
    })
    return { slotsGenerated: validRows.length, conflictDates }
  } catch (err) {
    if (!isExclusionViolation(err)) throw err
    // Otro proceso ganó alguno de estos slots entre el chequeo optimista de
    // solapamiento de arriba y este INSERT (misma carrera que
    // createManualBooking/createOnlineBooking cierran con
    // isExclusionViolation) — el batch entero abortó en Postgres. Reintentar
    // fila por fila, cada una en su propio savepoint, para no perder las
    // fechas que sí eran válidas: la que revienta con 23P01 pasa a
    // conflictDates, las demás se insertan igual.
    let slotsGenerated = 0
    for (const candidate of validRows) {
      try {
        await tx.transaction(async (tx2) => {
          await tx2.insert(bookings).values(rowFor(candidate))
        })
        slotsGenerated++
      } catch (rowErr) {
        if (!isExclusionViolation(rowErr)) throw rowErr
        conflictDates.push(candidate.dateStr)
      }
    }
    return { slotsGenerated, conflictDates }
  }
}

/** Los datos del acuerdo tal como se guardan: lo que no viene toma su valor por defecto. */
function agreementOf(input: CreateAbonadoInput) {
  const billingMode: AbonadoBillingMode = input.billingMode ?? 'per_session'
  return {
    billingMode,
    pricePerSession: billingMode === 'monthly' ? 0 : input.pricePerSession,
    agreedAmount: input.agreedAmount ?? 0,
    paymentMethod: input.paymentMethod ?? 'cash',
  }
}

function sameContact(abonado: AbonadoRow, input: CreateAbonadoInput): boolean {
  return (
    abonado.playerId === (input.playerId ?? null) &&
    abonado.contactName === input.contactName &&
    abonado.contactPhone === (input.contactPhone ?? null)
  )
}

/** `true` si ese turno fijo es, tal como está hoy, el que pide este alta. */
function matchesAlta(abonado: AbonadoRow, input: CreateAbonadoInput): boolean {
  const agreement = agreementOf(input)
  return (
    abonado.status === 'active' &&
    sameContact(abonado, input) &&
    abonado.courtId === input.courtId &&
    abonado.dayOfWeek === input.dayOfWeek &&
    abonado.timeStart.slice(0, 5) === input.timeStart &&
    abonado.timeEnd.slice(0, 5) === input.timeEnd &&
    abonado.startsOn.toISOString().slice(0, 10) === input.startsOn &&
    (abonado.endsOn?.toISOString().slice(0, 10) ?? null) === (input.endsOn ?? null) &&
    abonado.billingMode === agreement.billingMode &&
    abonado.pricePerSession === agreement.pricePerSession &&
    abonado.agreedAmount === agreement.agreedAmount &&
    abonado.paymentMethod === agreement.paymentMethod
  )
}

async function findAbonado(
  tenantId: string,
  abonadoId: string,
  tx: DbTx,
): Promise<AbonadoRow | null> {
  const rows = await tx
    .select()
    .from(abonados)
    .where(and(eq(abonados.id, abonadoId), eq(abonados.tenantId, tenantId)))
    .limit(1)
  return rows[0] ? rowToAbonadoRow(rows[0]) : null
}

/**
 * La cancha, el horario y el precio que pidió un alta, tal como quedan en su
 * auditoría: reconocen el reenvío aunque el turno fijo haya cambiado desde entonces.
 * Sin los datos de la persona: esos se comparan contra el turno fijo, y la baja de
 * una cuenta los borra.
 */
function requestedTerms(input: CreateAbonadoInput): string {
  const agreement = agreementOf(input)
  return JSON.stringify([
    input.courtId,
    input.dayOfWeek,
    input.timeStart,
    input.timeEnd,
    input.startsOn,
    input.endsOn ?? null,
    agreement.billingMode,
    agreement.pricePerSession,
    agreement.agreedAmount,
    agreement.paymentMethod,
  ])
}

type CreatedAbonado = { abonado: AbonadoRow; slotsGenerated: number; conflictDates: string[] }

/**
 * Lo que contestó el alta de ese turno fijo. Cuántas fechas entraron, cuáles se
 * saltearon, qué se pidió y si se creó saldando algo quedó en su auditoría, escrita
 * en la misma transacción: la respuesta repetida dice lo mismo.
 */
async function readAltaOutcome(
  tenantId: string,
  abonado: AbonadoRow,
  tx: DbTx,
): Promise<{ outcome: CreatedAbonado; settledOrigin: string | null; terms: string | null }> {
  const [log] = await tx
    .select({ metadata: auditLogs.metadata })
    .from(auditLogs)
    .where(
      and(
        eq(auditLogs.tenantId, tenantId),
        eq(auditLogs.resourceType, 'abonado'),
        eq(auditLogs.resourceId, abonado.id),
        eq(auditLogs.action, 'abonado.created'),
      ),
    )
    .limit(1)
  const { slotsGenerated, conflictDates, settledOrigin, terms } = log!.metadata as {
    slotsGenerated: number
    conflictDates: string[]
    settledOrigin?: string | null
    terms?: string
  }
  return {
    outcome: { abonado, slotsGenerated, conflictDates },
    settledOrigin: settledOrigin ?? null,
    terms: terms ?? null,
  }
}

/**
 * El alta ya hecha si este pedido es un reenvío, o `null` si hay que hacerla.
 *
 * Con saldado, la clave lleva al saldado (por su cobro en Caja o por su id): la
 * misma clave con otro cobro u otro turno fijo (también si el que se creó cambió o
 * se dio de baja desde entonces) es un conflicto. Sin saldado, la clave es el id
 * del turno fijo (`sameKey`) y es un reenvío si pide lo mismo que aquel alta, haya
 * cambiado o no el turno fijo desde entonces. Con otra cancha, horario o precio (el
 * formulario se editó), o si aquel se creó saldando algo, sigue como alta nueva.
 * Si lo único distinto es el contacto no se sabe si cambió el formulario o el turno
 * fijo: es un conflicto, nunca un segundo turno fijo.
 *
 * Un `null` solo vale con la cancha ya bloqueada (ver `resolveCajaReplay`).
 */
async function resolveCreateAbonadoReplay(
  tenantId: string,
  input: CreateAbonadoInput,
  sameKey: AbonadoRow | null,
  tx: DbTx,
): Promise<CreatedAbonado | null> {
  if (!input.initialSettlement) {
    if (!sameKey) return null
    const made = await readAltaOutcome(tenantId, sameKey, tx)
    if (made.settledOrigin || made.terms !== requestedTerms(input)) return null
    if (!sameContact(sameKey, input)) throw new AbonadoConflictError()
    return made.outcome
  }

  const replay = await resolveAbonadoPeriodReplay(
    tenantId,
    { ...input.initialSettlement, startsFromDate: input.startsOn },
    tx,
  )
  if (!replay) return null

  const { abonadoId, amount } = replay.settlement
  const abonado = abonadoId ? await findAbonado(tenantId, abonadoId, tx) : null
  if (!abonado || !matchesAlta(abonado, input)) {
    throw new SettlementConflictError(chargeConflictMessage(amount))
  }
  return (await readAltaOutcome(tenantId, abonado, tx)).outcome
}

export async function createAbonado(
  tenantId: string,
  staffUserId: string,
  input: CreateAbonadoInput,
  tx: DbTx,
): Promise<{ abonado: AbonadoRow; slotsGenerated: number; conflictDates: string[] }> {
  // El courtId lo manda el cliente: sin este chequeo, un staff de otro tenant
  // podría crear un abonado (y 8 semanas de bookings confirmados) contra una
  // cancha ajena. getCourtById ya filtra por tenant_id en la query.
  const court = await getCourtById(input.courtId, tenantId, tx)
  if (!court) throw new CourtNotFoundError(input.courtId)
  // Misma clase que el `courtId` de arriba, y el mismo hallazgo H-1 de la
  // auditoría de aislamiento del 2026-09-05: sin esto, un abonado a nombre de
  // un jugador ajeno llegaba al `ensurePTR` del final y le fabricaba la
  // relación que destraba leerle nombre, correo y teléfono.
  if (input.playerId) {
    await lockPlayerRemoval(input.playerId, 'attach', tx)
    if (!(await playerBelongsToTenant(tenantId, input.playerId, tx))) {
      throw new PlayerNotClientError()
    }
  }

  // Cierra la ventana de carrera con OTRA createAbonado/reactivateAbonado (o
  // con createManualBooking/createOnlineBooking) concurrente sobre la misma
  // cancha: ver lockCourtRow arriba.
  await lockCourtRow(input.courtId, tx)

  // Con la cancha ya bloqueada (el reenvío que llegó con el primer pedido en vuelo
  // esperó acá) y antes del choque de horario: un reenvío choca con su propio alta.
  const key = input.clientIdempotencyKey
  const sameKey = key ? await findAbonado(tenantId, key, tx) : null
  const replay = await resolveCreateAbonadoReplay(tenantId, input, sameKey, tx)
  if (replay) return replay

  const hasConflict = await checkAbonadoSlotConflict(
    input.courtId,
    input.dayOfWeek,
    input.timeStart,
    input.timeEnd,
    tenantId,
    null,
    tx,
  )
  if (hasConflict) throw new AbonadoConflictError()

  const { billingMode, pricePerSession, agreedAmount, paymentMethod } = agreementOf(input)

  const rows = await tx
    .insert(abonados)
    .values({
      // La clave del envío es el id del turno fijo. Si ese id ya está usado (el
      // formulario se editó después de un envío que había entrado), lo pone la base.
      id: sameKey ? undefined : key,
      tenantId,
      courtId: input.courtId,
      playerId: input.playerId ?? null,
      contactName: input.contactName,
      contactPhone: input.contactPhone ?? null,
      dayOfWeek: input.dayOfWeek,
      timeStart: input.timeStart,
      timeEnd: input.timeEnd,
      pricePerSession,
      billingMode,
      agreedAmount,
      startsOn: new Date(`${input.startsOn}T00:00:00Z`),
      endsOn: input.endsOn ? new Date(`${input.endsOn}T00:00:00Z`) : null,
      status: 'active' as const,
      paymentMethod,
    })
    .returning()

  const abonado = rowToAbonadoRow(rows[0]!)

  const closedDates = await getClosedDates(tenantId, tx)
  const slotDates = generateSlotDates({
    dayOfWeek: input.dayOfWeek,
    startsOn: input.startsOn,
    endsOn: input.endsOn ?? null,
    fromDate: input.startsOn,
    count: 8,
    closedDates,
  })

  // Complejo dado de baja: las sesiones se generan hasta el fin del período que
  // ya pagó y ni una más. Acá se RECORTA en vez de rechazar (a diferencia de la
  // carga manual o de las horas de torneo) porque el pedido es "todas las que
  // entren", el resultado sale a la vista en `slotsGenerated`, y es lo mismo
  // que hace el worker de generación rodante. `null` = sin tope que aplicar.
  const cutoff = await paidPeriodCutoff(tenantId, tx)
  const bookableDates = cutoff === null ? slotDates : slotDates.filter((d) => d <= cutoff)

  const { slotsGenerated, conflictDates } = await insertBookingsForSlots(
    bookableDates,
    abonado,
    tenantId,
    tx,
  )

  if (input.initialSettlement) {
    await settleAbonadoPeriod(
      tenantId,
      staffUserId,
      {
        abonadoId: abonado.id,
        kind: input.initialSettlement.kind,
        paymentOrigin: input.initialSettlement.paymentOrigin,
        amount: input.initialSettlement.amount,
        creditsTotal: input.initialSettlement.creditsTotal,
        month: input.initialSettlement.month,
        startsFromDate: input.startsOn,
        charges: input.initialSettlement.charges,
        clientIdempotencyKey: input.initialSettlement.clientIdempotencyKey,
      },
      tx,
    )
  }

  if (input.playerId) {
    await ensurePTR(input.playerId, tenantId, tx)
  }

  await insertAuditLog(tx, {
    tenantId,
    actorId: staffUserId,
    actorType: 'staff',
    action: 'abonado.created',
    resourceType: 'abonado',
    resourceId: abonado.id,
    metadata: {
      slotsGenerated,
      conflictDates,
      billingMode,
      agreedAmount,
      settledOrigin: input.initialSettlement?.paymentOrigin ?? null,
      terms: requestedTerms(input),
    },
  })

  return { abonado, slotsGenerated, conflictDates }
}

export async function reactivateAbonado(
  tenantId: string,
  abonadoId: string,
  staffUserId: string,
  tx: DbTx,
): Promise<{ abonado: AbonadoRow; slotsGenerated: number }> {
  const existing = await tx
    .select()
    .from(abonados)
    .where(and(eq(abonados.id, abonadoId), eq(abonados.tenantId, tenantId)))
    .limit(1)

  if (existing.length === 0) throw new AbonadoNotFoundError(abonadoId)
  const current = existing[0]!
  if (current.status === 'canceled') throw new AbonadoAlreadyCanceledError()
  if (current.status === 'active') return { abonado: rowToAbonadoRow(current), slotsGenerated: 0 }

  // Cierra la ventana de carrera con OTRA createAbonado/reactivateAbonado (o
  // con createManualBooking/createOnlineBooking) concurrente sobre la misma
  // cancha: ver lockCourtRow arriba.
  await lockCourtRow(current.courtId, tx)

  const hasConflict = await checkAbonadoSlotConflict(
    current.courtId,
    current.dayOfWeek,
    current.timeStart,
    current.timeEnd,
    tenantId,
    abonadoId,
    tx,
  )
  if (hasConflict) throw new ReactivationConflictError()

  const updated = await tx
    .update(abonados)
    .set({ status: 'active', updatedAt: new Date() })
    .where(eq(abonados.id, abonadoId))
    .returning()

  const abonado = rowToAbonadoRow(updated[0]!)
  const today = artToday()
  const closedDates = await getClosedDates(tenantId, tx)

  const slotDates = generateSlotDates({
    dayOfWeek: abonado.dayOfWeek,
    startsOn: abonado.startsOn.toISOString().slice(0, 10),
    endsOn: abonado.endsOn ? abonado.endsOn.toISOString().slice(0, 10) : null,
    fromDate: today,
    count: 8,
    closedDates,
  })

  // Complejo dado de baja: las sesiones se generan hasta el fin del período que
  // ya pagó y ni una más. Acá se RECORTA en vez de rechazar (a diferencia de la
  // carga manual o de las horas de torneo) porque el pedido es "todas las que
  // entren", el resultado sale a la vista en `slotsGenerated`, y es lo mismo
  // que hace el worker de generación rodante. `null` = sin tope que aplicar.
  const cutoff = await paidPeriodCutoff(tenantId, tx)
  const bookableDates = cutoff === null ? slotDates : slotDates.filter((d) => d <= cutoff)

  const { slotsGenerated } = await insertBookingsForSlots(bookableDates, abonado, tenantId, tx)
  if (slotsGenerated > 0) {
    await assignSettlementCoverageForAbonado(tenantId, abonadoId, tx)
  }

  await insertAuditLog(tx, {
    tenantId,
    actorId: staffUserId,
    actorType: 'staff',
    action: 'abonado.reactivated',
    resourceType: 'abonado',
    resourceId: abonadoId,
    metadata: { slotsGenerated },
  })

  return { abonado, slotsGenerated }
}

export async function cancelAbonado(
  tenantId: string,
  abonadoId: string,
  fromDate: string,
  staffUserId: string,
  tx: DbTx,
): Promise<{ abonado: AbonadoRow; keptDates: string[] }> {
  // ORDEN DE LOCKS (ver `lockAbonadoForCoverage`): primero el turno fijo y
  // después sus fechas. Al revés, la baja se cruzaba con saldar y con la
  // cobertura automática y Postgres cortaba a una de las dos.
  const current = await lockAbonadoForCoverage(tenantId, abonadoId, tx)
  if (!current) throw new AbonadoNotFoundError(abonadoId)
  if (current.status === 'canceled') throw new AbonadoAlreadyCanceledError()

  // Corte por instante físico ADEMÁS de date >= fromDate (hallazgo #4, campaña
  // de mutación): `date` es el día operativo, no
  // cuándo pasó de verdad, así que cancelar con fromDate=hoy borraba una sesión
  // ya jugada. El instante se liga desde JS y no con `NOW()`, mismo motivo de
  // un solo reloj (mezclarlo con NOW() de Postgres rompe cualquier test que
  // simule el tiempo: vi.setSystemTime congela el de JS y no el del server).
  const nowIso = new Date().toISOString()

  // Las fechas se bloquean en una sentencia y se borran en la SIGUIENTE: un
  // `NOT EXISTS` dentro de la misma que espera el lock mira la foto de antes, así
  // que un cobro que commiteó mientras tanto quedaba invisible y el DELETE
  // reventaba contra la FK. Las ya saldadas no se toman: no se borran, y
  // "Deshacer saldado" las bloquea en otro orden.
  await tx.execute(sql`
    SELECT b.id FROM bookings b
    WHERE b.tenant_id = ${tenantId}
      AND b.abonado_id = ${abonadoId}
      AND b.date >= ${fromDate}::date
      AND b.starts_at >= ${nowIso}::timestamptz
      AND b.status IN ('confirmed','pending_payment')
      AND b.settlement_id IS NULL
    ORDER BY b.starts_at ASC, b.id ASC
    FOR UPDATE
  `)

  // Una sesión con plata cargada (cobro en caja o pago) NO se borra: `cash_flows`
  // y `payments` apuntan a `bookings` sin ON DELETE, así que el DELETE entero
  // reventaba con una violación de FK y el fijo no se cancelaba. Esas fechas
  // quedan en la grilla y se devuelven en `keptDates` para avisarlo.
  // Un turno cubierto por un pack, un mes o un "ya estaba saldado" (`settlement_id`) también
  // tiene plata cargada, aunque el cobro cuelgue del acuerdo y no del turno: se queda.
  await tx.execute(sql`
    DELETE FROM bookings b
    WHERE b.tenant_id = ${tenantId}
      AND b.abonado_id = ${abonadoId}
      AND b.date >= ${fromDate}::date
      AND b.starts_at >= ${nowIso}::timestamptz
      AND b.status IN ('confirmed','pending_payment')
      AND b.settlement_id IS NULL
      AND NOT EXISTS (SELECT 1 FROM cash_flows cf WHERE cf.booking_id = b.id)
      AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.booking_id = b.id)
  `)

  // Lo que quedó en pie con el mismo filtro de arriba: son las que tienen plata.
  const keptRows = await tx.execute<{ date_str: string }>(sql`
    SELECT b.date::text AS date_str
    FROM bookings b
    WHERE b.tenant_id = ${tenantId}
      AND b.abonado_id = ${abonadoId}
      AND b.date >= ${fromDate}::date
      AND b.starts_at >= ${nowIso}::timestamptz
      AND b.status IN ('confirmed','pending_payment')
    ORDER BY b.date
  `)
  const keptDates = [...keptRows].map((r) => r.date_str)

  const updated = await tx
    .update(abonados)
    .set({ status: 'canceled', updatedAt: new Date() })
    .where(eq(abonados.id, abonadoId))
    .returning()

  await insertAuditLog(tx, {
    tenantId,
    actorId: staffUserId,
    actorType: 'staff',
    action: 'abonado.canceled',
    resourceType: 'abonado',
    resourceId: abonadoId,
    metadata: { fromDate, keptDates },
  })

  return { abonado: rowToAbonadoRow(updated[0]!), keptDates }
}

/**
 * Returns the subset of `dates` that have at least one conflicting booking
 * (same overlap semantics as `findAbonadoBookingOverlaps`, but keyed by
 * calendar date + time instead of physical instants).
 * Used by the preview action before creating an abonado.
 */
export async function getAbonadoSlotConflicts(
  tenantId: string,
  courtId: string,
  timeStart: string,
  timeEnd: string,
  dates: string[],
  tx: DbTx,
): Promise<string[]> {
  if (dates.length === 0) return []

  // Build a single query: for each date check if there is a conflicting booking.
  // We use ANY(ARRAY[...]) to avoid N+1. tenant context is already set via SET LOCAL.
  const rows = await tx.execute(sql`
    SELECT DISTINCT date::text AS date_str
    FROM bookings
    WHERE court_id = ${courtId}
      AND date = ANY(ARRAY[${sql.join(
        dates.map((d) => sql`${d}::date`),
        sql`, `,
      )}])
      -- Mismo predicado que findAbonadoBookingOverlaps: expired queda afuera
      -- (AUD-02), un hold abandonado no le come la sesion al cliente fijo.
      -- (Sin backticks en este comentario: cierran el template literal de JS.)
      AND status NOT IN ('canceled_refunded','canceled_no_refund','expired')
      AND time_start < ${timeEnd}::time
      AND time_end > ${timeStart}::time
  `)

  const conflictSet = new Set(
    (rows as unknown as Array<{ date_str: string }>).map((r) => r.date_str),
  )
  return dates.filter((d) => conflictSet.has(d)).sort()
}

/**
 * Los turnos fijos del complejo.
 *
 * `opts.limit` / `opts.offset` paginan `/abonados` de a 25: los `canceled` NUNCA
 * se borran (dar de baja es un UPDATE de estado, no un DELETE) y un complejo con
 * meses de uso acumula cientos de filas sin techo. Sin `limit` la query queda
 * como antes —trae todo— pero ya nadie debería llamarla así desde una pantalla;
 * el total para "Mostrando N de M" sale de `countAbonados`, con el MISMO WHERE,
 * para que el número de arriba nunca contradiga a la lista.
 *
 * El `ORDER BY` suma `id` como desempate: dos abonados con el mismo
 * day_of_week/time_start (canchas distintas) no tienen un orden estable entre sí
 * sin él, y una página podía repetir una fila que la anterior ya había mostrado
 * o saltearse una.
 *
 * Lo que ya estaba arreglado sigue igual: el `SELECT *` prometía una forma
 * exacta de fila que la query no garantizaba. Nombrar las columnas convierte un
 * renombre o un DROP en un error de Postgres —ruidoso, en el deploy— en vez de
 * un campo `undefined` con tipo no-nullable llegando a la UI. `abonados.notes`
 * se dropeó en la 074 y este `SELECT *` no se enteró; la próxima puede no ser
 * tan barata.
 */
export async function getAbonados(
  tenantId: string,
  filters: { status?: AbonadoStatus },
  tx: DbTx,
  opts: { limit?: number; offset?: number } = {},
): Promise<AbonadoRow[]> {
  // Mismo clamp que getCashFlows: un `?pagina=` con basura no puede pedirle a
  // Postgres más de 500 filas de un tirón.
  const limit = opts.limit == null ? null : Math.min(Math.max(opts.limit, 1), 500)
  const offset = Math.max(opts.offset ?? 0, 0)
  const rows = await tx.execute<{
    id: string
    tenant_id: string
    court_id: string
    player_id: string | null
    contact_name: string
    contact_phone: string | null
    day_of_week: number
    time_start: string
    time_end: string
    price_per_session: number
    // B8: `date`/`timestamptz` por `tx.execute` llegan STRING, no Date (tabla de
    // tipos en `src/shared/db/client.ts`). El `new Date(...)` de abajo ya era
    // correcto; los tipos eran los que mentían.
    starts_on: string
    ends_on: string | null
    status: AbonadoStatus
    payment_method: AbonadoPaymentMethod
    billing_mode: AbonadoBillingMode
    agreed_amount: number
    created_at: string
    updated_at: string
  }>(sql`
    SELECT id, tenant_id, court_id, player_id, contact_name, contact_phone,
           day_of_week, time_start, time_end, price_per_session,
           billing_mode, agreed_amount,
           starts_on, ends_on, status, payment_method, created_at, updated_at
    FROM abonados
    WHERE tenant_id = ${tenantId}
    ${filters.status ? sql`AND status = ${filters.status}` : sql``}
    ORDER BY day_of_week, time_start, id
    ${limit == null ? sql`` : sql`LIMIT ${limit} OFFSET ${offset}`}
  `)

  return [...rows].map((r) => ({
    id: r.id,
    tenantId: r.tenant_id,
    courtId: r.court_id,
    playerId: r.player_id,
    contactName: r.contact_name,
    contactPhone: r.contact_phone,
    dayOfWeek: r.day_of_week,
    timeStart: r.time_start,
    timeEnd: r.time_end,
    pricePerSession: r.price_per_session,
    billingMode: r.billing_mode,
    agreedAmount: r.agreed_amount,
    startsOn: new Date(r.starts_on),
    endsOn: r.ends_on ? new Date(r.ends_on) : null,
    status: r.status,
    paymentMethod: r.payment_method,
    createdAt: new Date(r.created_at),
    updatedAt: new Date(r.updated_at),
  }))
}

/**
 * Actualiza el acuerdo (por turno / por mes / pack), tarifa y contacto de un abonado,
 * propagando el nuevo precio por sesión a los turnos futuros aún sin cobrar ni saldar.
 */
export async function updateAbonadoAgreement(
  tenantId: string,
  staffUserId: string,
  input: UpdateAbonadoAgreementInput,
  tx: DbTx,
): Promise<{ abonado: AbonadoRow; updatedBookings: number }> {
  const existing = await tx.execute(sql`
    SELECT id, status, billing_mode, price_per_session, agreed_amount
    FROM abonados
    WHERE id = ${input.abonadoId} AND tenant_id = ${tenantId}
    FOR UPDATE
  `)
  const current = (
    existing as unknown as Array<{
      id: string
      status: AbonadoStatus
      billing_mode: AbonadoBillingMode
      price_per_session: number
      agreed_amount: number
    }>
  )[0]
  if (!current) throw new AbonadoNotFoundError(input.abonadoId)
  if (current.status === 'canceled') throw new AbonadoAlreadyCanceledError()

  const nextPricePerSession = input.billingMode === 'monthly' ? 0 : input.pricePerSession

  const updated = await tx
    .update(abonados)
    .set({
      billingMode: input.billingMode,
      pricePerSession: nextPricePerSession,
      agreedAmount: input.agreedAmount,
      updatedAt: new Date(),
    })
    .where(and(eq(abonados.id, input.abonadoId), eq(abonados.tenantId, tenantId)))
    .returning()

  let updatedBookings = 0
  if (
    current.price_per_session !== nextPricePerSession ||
    current.billing_mode !== input.billingMode
  ) {
    // app.booking_edit permite actualizar `price_snapshot` en turnos `confirmed` futuros sin cobros.
    await tx.execute(sql`SET LOCAL app.booking_edit = 'on'`)
    const nowIso = new Date().toISOString()
    // Primero se bloquean las fechas y en OTRA sentencia se miran sus cobros: un
    // `NOT EXISTS` dentro del UPDATE que espera el lock mira la foto de antes, y
    // al turno que se estaba cobrando le pisaba el precio (ver
    // `filterUnpaidBookings`, settlement.service.ts). Las ya saldadas no se toman:
    // no cambian de precio, y "Deshacer saldado" las bloquea en otro orden.
    await tx.execute(sql`
      SELECT b.id FROM bookings b
      WHERE b.tenant_id = ${tenantId}
        AND b.abonado_id = ${input.abonadoId}
        AND b.status = 'confirmed'
        AND b.settlement_id IS NULL
        AND b.starts_at >= ${nowIso}::timestamptz
      ORDER BY b.starts_at ASC, b.id ASC
      FOR UPDATE
    `)
    const touched = (await tx.execute(sql`
      UPDATE bookings b
      SET price_snapshot = ${nextPricePerSession}, updated_at = NOW()
      WHERE b.tenant_id = ${tenantId}
        AND b.abonado_id = ${input.abonadoId}
        AND b.status = 'confirmed'
        AND b.settlement_id IS NULL
        AND b.starts_at >= ${nowIso}::timestamptz
        AND b.deposit_status NOT IN ('paid', 'captured')
        AND NOT EXISTS (
          SELECT 1 FROM cash_flows cf
          WHERE cf.booking_id = b.id
            AND cf.tenant_id = b.tenant_id
            AND cf.type = 'income'
            AND cf.category = 'booking'
            AND ${activeCashFlowSql('cf')}
        )
      RETURNING b.id
    `)) as unknown as Array<{ id: string }>
    updatedBookings = touched.length
  }

  await insertAuditLog(tx, {
    tenantId,
    actorId: staffUserId,
    actorType: 'staff',
    action: 'abonado.agreement_updated',
    resourceType: 'abonado',
    resourceId: input.abonadoId,
    metadata: {
      previousBillingMode: current.billing_mode,
      billingMode: input.billingMode,
      pricePerSession: nextPricePerSession,
      agreedAmount: input.agreedAmount,
      updatedBookings,
    },
  })

  return { abonado: rowToAbonadoRow(updated[0]!), updatedBookings }
}

/**
 * Cuántos turnos fijos tiene el complejo con este filtro: el total del
 * paginador de /abonados ("Mostrando 26–50 de 63"). MISMO WHERE que
 * getAbonados — si se desalinean, el subtítulo del encabezado puede
 * contradecir a la lista.
 */
export async function countAbonados(
  tenantId: string,
  filters: { status?: AbonadoStatus },
  tx: DbTx,
): Promise<number> {
  const rows = await tx.execute<{ n: number }>(sql`
    SELECT COUNT(*)::int AS n
    FROM abonados
    WHERE tenant_id = ${tenantId}
    ${filters.status ? sql`AND status = ${filters.status}` : sql``}
  `)
  return [...rows][0]?.n ?? 0
}
