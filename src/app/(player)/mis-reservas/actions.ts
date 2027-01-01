'use server'

import { revalidatePath } from 'next/cache'
import { after } from 'next/server'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { uuid } from '@/shared/validation/primitives'
import { cancelReasonSchema, PLAYER_CANCEL_REASONS } from '@/shared/cancel-reasons'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { enforce } from '@/shared/rate-limit'
import { dispatchEmail } from '@/modules/notifications/notification.service'
import {
  cancelBookingForPlayer,
  type PlayerBookingRow,
  type RefundContactInfo,
} from '@/modules/bookings/booking.player-cancel'
import type { BookingStatus, CancellationActor } from '@/modules/bookings/booking.types'
import { captureMessage } from '@/lib/sentry'
import { cancelMatchday } from '@/modules/rival/matchday.service'
import { isMatchdayCode } from '@/modules/rival/matchday.schema'
import type { CancelReason } from '@/shared/cancel-reasons'
import { withTimeout } from '@/shared/utils/async'

const cancelSchema = z.object({
  bookingId: uuid,
  // El jugador no elige 'cancha no disponible' ni 'evento del complejo': son del complejo.
  reasonCode: cancelReasonSchema.refine((r) => PLAYER_CANCEL_REASONS.includes(r)),
})

// Lo declara el servicio de cancelación; las pantallas lo importan desde acá.
export type { RefundContactInfo }

export type CancelMyBookingOptions = {
  /** Si la reserva tiene un partido RIVAL abierto vinculado, también lo cancela en el mismo flujo. */
  cancelMatchdayCode?: string
}

export type PlayerBookingActionResult =
  | {
      success: true
      booking: PlayerBookingRow
      refund?: RefundContactInfo
      /** `true` si se canceló también el partido RIVAL vinculado pedido por el jugador. */
      canceledMatchday?: boolean
    }
  | {
      success: false
      error: string
      /**
       * Error de ESTADO (cancelada, jugada, vencida): reintentar no sirve. La UI lo
       * avisa con un toast y cierra el diálogo; sin esto queda inline.
       */
      stale?: true
    }

async function requirePlayer() {
  const user = await extractAuthUser()
  if (!user || user.type !== 'player') redirect('/ingresar')
  return user
}

/** Tope del despacho del mail; pasado esto se loguea y lo levanta el cron de send-email. */
const EMAIL_DISPATCH_TIMEOUT_MS = 15_000

const NOT_CANCELABLE_DEFAULT =
  'Este turno ya no se puede cancelar desde acá. Escribile al complejo desde su tarjeta.'

/** Qué le pasó a la reserva (todo `booking_status` menos `confirmed`). `canceledBy: 'player'` no llega: es su replay. */
function notCancelableCopy(status: BookingStatus, canceledBy: CancellationActor | null): string {
  switch (status) {
    case 'canceled_refunded':
    case 'canceled_no_refund':
      return canceledBy === 'admin' || canceledBy === 'system'
        ? 'El complejo ya canceló esta reserva.'
        : 'Esta reserva ya está cancelada.'
    case 'completed':
      return 'Este turno ya se jugó.'
    case 'no_show':
      return 'Este turno ya pasó.'
    case 'expired':
      return 'Esta reserva venció.'
    case 'pending_payment':
    case 'confirmed':
      return NOT_CANCELABLE_DEFAULT
  }
}

/** Error de estado: refresca la lista (la tarjeta quedó vieja) y lo marca `stale`. */
function staleError(error: string): PlayerBookingActionResult {
  revalidatePath('/hoy')
  revalidatePath('/mis-reservas')
  return { success: false, error, stale: true }
}

export async function cancelMyBookingAction(
  bookingId: string,
  reasonCode: CancelReason,
  options?: CancelMyBookingOptions,
): Promise<PlayerBookingActionResult> {
  const parsed = cancelSchema.safeParse({ bookingId, reasonCode })
  if (!parsed.success) return { success: false, error: 'Datos inválidos.' }
  const user = await requirePlayer()

  const rl = await enforce('playerBooking', user.playerId)
  if (!rl.ok) return { success: false, error: 'Demasiadas solicitudes. Esperá un momento.' }

  const result = await cancelBookingForPlayer({
    bookingId: parsed.data.bookingId,
    playerId: user.playerId,
    reasonCode: parsed.data.reasonCode,
  })
  if (!result.ok) {
    switch (result.reason) {
      case 'not_found':
        return { success: false, error: 'Reserva no encontrada.' }
      case 'not_owned':
        return { success: false, error: 'No tenés permiso para cancelar esta reserva.' }
      case 'not_cancelable':
        return staleError(
          result.state
            ? notCancelableCopy(result.state.status, result.state.canceledBy)
            : NOT_CANCELABLE_DEFAULT,
        )
      case 'already_ended':
        return staleError(
          'El turno ya terminó. Si hay algo para aclarar, escribile al complejo desde su tarjeta.',
        )
      case 'tenant_inactive':
        return { success: false, error: 'El complejo no está disponible para cancelar online.' }
    }
  }

  // Cancelación coordinada (IA-RIVAL §3.1): si el jugador eligió cancelar también el partido RIVAL
  // vinculado, se ejecuta best-effort para que nunca falle ni revierta la cancelación del turno.
  let canceledMatchday: boolean | undefined
  const matchCode = options?.cancelMatchdayCode
  if (matchCode && isMatchdayCode(matchCode)) {
    try {
      await cancelMatchday(user.playerId, matchCode)
      canceledMatchday = true
    } catch (err) {
      canceledMatchday = false
      captureMessage('linked rival matchday cancel failed after booking cancellation', {
        level: 'warning',
        extra: {
          bookingId: parsed.data.bookingId,
          matchCode,
          error: err instanceof Error ? err.message : String(err),
        },
      })
    }
  }

  revalidatePath('/hoy')
  revalidatePath('/mis-reservas')

  const { booking } = result
  if (result.replayed) {
    return {
      success: true,
      booking,
      ...(canceledMatchday !== undefined ? { canceledMatchday } : {}),
    }
  }

  // docs/producto/cancelaciones-y-bans.md Flujo 4: el mail se despacha ya commiteada la tx, y en `after()`:
  // `dispatchEmail` arranca pg-boss en frío (`getBoss` → `boss.start()`) y esperarlo
  // dejó al jugador sin respuesta en 4G (2026-10-14). Si falla o vence, la
  // cancelación sigue válida y el cron de send-email levanta la 'queued'.
  const { notificationIds } = result
  if (notificationIds.length > 0) {
    after(async () => {
      try {
        await withTimeout(
          Promise.all(notificationIds.map((id) => dispatchEmail(id))),
          EMAIL_DISPATCH_TIMEOUT_MS,
          `dispatchEmail no terminó en ${EMAIL_DISPATCH_TIMEOUT_MS} ms`,
        )
      } catch (err) {
        // `captureMessage` de `@/lib/sentry` y no `logger.error`: el sink del logger solo
        // existe si Sentry ya se inicializó en esta invocación y no hace flush, y Vercel
        // congela la función apenas termina este callback (el evento se pierde). Éste
        // inicializa, captura y agenda el flush con un `after()` anidado, que Next permite.
        captureMessage('email dispatch failed after player cancellation', {
          level: 'warning',
          extra: {
            bookingId: parsed.data.bookingId,
            tenantId: result.tenantId,
            notificationIds,
            error: err instanceof Error ? err.message : String(err),
          },
        })
      }
    })
  }

  return {
    success: true,
    booking,
    ...(result.refund ? { refund: result.refund } : {}),
    ...(canceledMatchday !== undefined ? { canceledMatchday } : {}),
  }
}
