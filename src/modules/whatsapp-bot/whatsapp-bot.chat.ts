import { and, asc, eq, gt, inArray, isNull, notInArray, sql } from 'drizzle-orm'
import type { DbTx } from '@/shared/db/client'
import { bookings, courts, whatsappMessages } from '@/shared/db/schema'
import type { ChatBooking } from './whatsapp-bot.prompt'

/** Lecturas del chat que comparten el turno y las herramientas. */

/** Reservas vigentes de este chat: las que el bot puede nombrar, cancelar o mover. */
export async function listActiveChatBookings(
  tx: DbTx,
  tenantId: string,
  chatId: string,
  now: Date,
): Promise<ChatBooking[]> {
  const rows = await tx
    .select({
      date: sql<string>`to_char(${bookings.date}, 'YYYY-MM-DD')`,
      timeStart: bookings.timeStart,
      courtName: courts.name,
      status: bookings.status,
      depositStatus: bookings.depositStatus,
    })
    .from(bookings)
    .innerJoin(courts, eq(courts.id, bookings.courtId))
    .where(
      and(
        eq(bookings.tenantId, tenantId),
        eq(bookings.whatsappChatId, chatId),
        inArray(bookings.status, ['confirmed', 'pending_payment']),
        gt(bookings.endsAt, now),
      ),
    )
    .orderBy(asc(bookings.startsAt))
    // Holgado a propósito: una lista cortada se leería como completa.
    .limit(20)
  return rows.map((b) => ({ ...b, status: b.status as ChatBooking['status'] }))
}

/** ¿El jugador mandó algo que este turno no leyó? */
export async function hasUnseenInbound(
  tx: DbTx,
  tenantId: string,
  chatId: string,
  seenIds: string[],
): Promise<boolean> {
  const [unseen] = await tx
    .select({ id: whatsappMessages.id })
    .from(whatsappMessages)
    .where(
      and(
        eq(whatsappMessages.tenantId, tenantId),
        eq(whatsappMessages.chatId, chatId),
        eq(whatsappMessages.direction, 'inbound'),
        isNull(whatsappMessages.processedAt),
        notInArray(whatsappMessages.id, seenIds),
      ),
    )
    .limit(1)
  return !!unseen
}
