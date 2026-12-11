'use server'

import { revalidatePath } from 'next/cache'
import { sql } from 'drizzle-orm'
import { z } from 'zod'
import { uuid, moneyCents } from '@/shared/validation/primitives'
import { requireOperatorStaff } from '@/modules/staff/guards'
import { withTenantContext } from '@/shared/db/client'
import { adminRateLimited } from '@/shared/rate-limit/server-action'
import {
  chargeSplitPayment,
  rejectChargeConflict,
  resolveIdempotentCharges,
} from '@/modules/cashflow/cashflow.service'
import { summarizeBookingCharges } from '@/modules/bookings/booking.charges'
import {
  undoWriteOffBooking,
  writeOffBooking,
  WRITTEN_OFF_CHARGE_ERROR,
} from '@/modules/bookings/booking.write-off'
import {
  rejectIfBalanceChanged,
  retryBalanceFields,
} from '@/modules/bookings/booking.retry-balance'
import { BookingValidationError } from '@/modules/bookings/booking.errors'
import { rejectUncheckedKey, type ActionResult } from '@/shared/types/action-result'
import { formatArs } from '@/lib/format'
import { getBookingCharges } from '@/app/(admin)/reservas/queries'

const chargeLineSchema = z.object({
  amount: moneyCents.refine((v) => v > 0, 'El monto debe ser mayor a 0.'),
  method: z.enum(['cash', 'transfer', 'mercadopago', 'other']),
  /** Cobro por equipo (decisión del dueño 2026-09-25): a qué equipo se atribuye esta línea. */
  team: z.union([z.literal(1), z.literal(2)]).optional(),
  // Migr. 125: cuántos jugadores pagó esta línea (Caja Rápida).
  players: z.number().int().min(1).max(22).optional(),
})

const chargeDebtSchema = z.object({
  bookingId: uuid,
  charges: z.array(chargeLineSchema).min(1, 'Debes ingresar al menos un cobro.').max(10),
  clientIdempotencyKey: uuid.optional(),
  ...retryBalanceFields,
})

export type ChargeDebtInput = z.input<typeof chargeDebtSchema>

export type ChargeDebtResult = { success: true } | { success: false; error: string }

export async function chargeDebtAction(input: ChargeDebtInput): Promise<ChargeDebtResult> {
  const parsed = chargeDebtSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos.' }
  }
  const auth = await requireOperatorStaff({ allowExpired: true })
  if (!auth.ok) return rejectUncheckedKey(auth.error)
  const { user, tenant } = auth

  const limited = await adminRateLimited(tenant.id)
  if (limited) return rejectUncheckedKey(limited)

  const { bookingId, charges, clientIdempotencyKey } = parsed.data
  // El wire habla `team` (mismo nombre que manda el cliente); el service habla
  // `bookingTeam` (nombre calificado de CreateCashFlowInput/SplitCharge).
  const splitCharges = charges.map((c) => ({
    amount: c.amount,
    method: c.method,
    bookingTeam: c.team,
    bookingPlayerCount: c.players,
  }))

  const result: ChargeDebtResult = await withTenantContext(tenant.id, async (tx) => {
    // 1. El turno se lee YA BLOQUEADO: todo lo que decide el cobro (estado,
    // precio, seña, saldado) sale de esta lectura. Leerlo sin lock y bloquear
    // después dejaba validar contra una foto vieja: otro puesto saldaba el turno
    // o lo marcaba ausente en el medio y el cobro entraba igual. El lock además
    // serializa los cobros (dos concurrentes no leen el mismo pendiente), y un
    // reenvío que llega con el primero en vuelo espera y lo reconoce por su key.
    const bookingRes = await tx.execute(sql`
      SELECT price_snapshot AS "priceSnapshot", deposit_amount AS "depositAmount",
             deposit_status AS "depositStatus", status, settlement_id AS "settlementId"
      FROM bookings WHERE id = ${bookingId} AND tenant_id = ${tenant.id}
      FOR UPDATE
    `)
    const booking = (
      bookingRes as unknown as Array<{
        priceSnapshot: number
        depositAmount: number
        depositStatus: string
        status: string
        settlementId: string | null
      }>
    )[0]

    if (!booking) {
      return { success: false as const, error: 'No se encontró la reserva.' }
    }

    // 🟡 4 de la revisión de la tanda #319-#324: acá se comparaba el total
    // COMPLETO de `charges` contra el pendiente, sin excluir las líneas ya
    // insertadas por key — el fix que su función hermana
    // (`addBookingChargeAction`, reservas/actions.ts) ya documentaba como
    // corregido y que nunca se propagó hasta acá. Un reintento idéntico se
    // rechazaba con un error falso ("ya no tiene saldo pendiente" / "supera lo
    // pendiente") aunque el cobro hubiera entrado; uno con otro monto caía en
    // el mismo silencio del 🔴 1. Las dos usan ahora la misma fuente única.
    const idempotent = await resolveIdempotentCharges(
      tenant.id,
      splitCharges,
      clientIdempotencyKey,
      tx,
    )
    if (!idempotent.ok) {
      return { success: false as const, error: idempotent.error }
    }
    const newCharging = idempotent.newChargingCents

    // El estado se exige solo para plata NUEVA, y después de mirar la clave: el
    // reintento de un cobro que ya entró contesta éxito aunque el turno haya
    // cambiado desde entonces.
    if (newCharging > 0 && booking.status !== 'completed') {
      return {
        success: false as const,
        error: 'Este turno cambió de estado y ya no se cobra desde acá. Actualizá la página.',
      }
    }

    // Solo se valida lo NUEVO: un reintento sin líneas nuevas ya fue aceptado.
    if (newCharging > 0) {
      const { chargesTotal, writtenOff } = await getBookingCharges(tenant.id, bookingId, tx)
      const balance = summarizeBookingCharges({
        priceSnapshot: booking.priceSnapshot,
        depositAmount: booking.depositAmount,
        depositStatus: booking.depositStatus,
        chargesTotal,
        writtenOff,
        settlementId: booking.settlementId,
      })

      const changed = rejectIfBalanceChanged(parsed.data, balance)
      if (changed) return changed

      const { pending } = balance
      if (pending <= 0) {
        if (writtenOff > 0) {
          return { success: false as const, error: WRITTEN_OFF_CHARGE_ERROR }
        }
        return { success: false as const, error: 'Esta reserva ya no tiene saldo pendiente.' }
      }

      if (newCharging > pending) {
        return {
          success: false as const,
          error: `El cobro total (${formatArs(newCharging)}) supera lo pendiente (${formatArs(pending)}).`,
        }
      }
    }

    // 2. Register each charge line — chargeSplitPayment (D2, Fase 1) es la
    // misma fuente única que usan settleTab/registerInscriptionPayment: una
    // línea por cash_flow, idempotente por separado (`${key}-${i}`).
    await chargeSplitPayment(
      tenant.id,
      user.staffUserId,
      splitCharges,
      (_charge, i) => ({
        type: 'income',
        category: 'booking',
        description:
          charges.length === 1
            ? 'Cobro de deuda atrasada'
            : `Cobro de deuda atrasada (${i + 1}/${charges.length})`,
        bookingId,
      }),
      clientIdempotencyKey,
      tx,
    )

    return { success: true as const }
  }).catch(rejectChargeConflict)

  if (result.success) {
    // `/deudas` era un stub de redirect: revalidarlo no refrescaba ninguna
    // lista real (🟢 de la auditoría 2026-08-01 §7). La lista viva es
    // `/caja/deudas`.
    revalidatePath('/caja/cuentas')
    revalidatePath('/caja')
    revalidatePath('/reservas')
    revalidatePath(`/reservas/${bookingId}`)
  }

  return result
}

const writeOffSchema = z.object({
  bookingId: uuid,
  /** El saldo que vio el staff: si cambió en el medio, se rechaza en vez de resignar otro número. */
  expectedPendingCents: moneyCents.refine((v) => v > 0, 'El monto debe ser mayor a 0.'),
})

export type WriteOffBookingInput = z.input<typeof writeOffSchema>

export type WriteOffBookingResult = ActionResult<{ amount: number }>

/** "Dar por perdido": el staff resigna lo que falta de un turno jugado. Ver `booking.write-off.ts`. */
export async function writeOffBookingAction(
  input: WriteOffBookingInput,
): Promise<WriteOffBookingResult> {
  const parsed = writeOffSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos.' }
  }
  const auth = await requireOperatorStaff({ allowExpired: true })
  if (!auth.ok) return { success: false, error: auth.error }
  const { user, tenant } = auth

  const limited = await adminRateLimited(tenant.id)
  if (limited) return { success: false, error: limited }

  const { bookingId, expectedPendingCents } = parsed.data
  // El error de dominio ESCAPA de withTenantContext (rollback real: si el turno
  // se completó en esta tx, no queda completado a medias) y se mapea afuera.
  try {
    const { amount } = await withTenantContext(tenant.id, (tx) =>
      writeOffBooking(tenant.id, user.staffUserId, bookingId, expectedPendingCents, tx),
    )
    revalidateAfterWriteOff(bookingId)
    return { success: true, amount }
  } catch (err) {
    if (err instanceof BookingValidationError) return { success: false, error: err.message }
    throw err
  }
}

export type UndoWriteOffResult = ActionResult

/** Deshace un "Dar por perdido" (la UI solo lo ofrece en el aviso, en el momento). */
export async function undoWriteOffAction(input: {
  bookingId: string
}): Promise<UndoWriteOffResult> {
  const parsed = z.object({ bookingId: uuid }).safeParse(input)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos.' }
  }
  const auth = await requireOperatorStaff()
  if (!auth.ok) return { success: false, error: auth.error }
  const { user, tenant } = auth

  const limited = await adminRateLimited(tenant.id)
  if (limited) return { success: false, error: limited }

  const { bookingId } = parsed.data
  try {
    await withTenantContext(tenant.id, (tx) =>
      undoWriteOffBooking(tenant.id, user.staffUserId, bookingId, tx),
    )
  } catch (err) {
    if (err instanceof BookingValidationError) return { success: false, error: err.message }
    throw err
  }
  revalidateAfterWriteOff(bookingId)
  return { success: true }
}

function revalidateAfterWriteOff(bookingId: string): void {
  revalidatePath('/caja/cuentas')
  revalidatePath('/caja')
  revalidatePath('/reservas')
  revalidatePath(`/reservas/${bookingId}`)
}
