import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  ne,
  notInArray,
  sql,
} from 'drizzle-orm'
import type { DbTx } from '@/shared/db/client'
import { bookings, courts, whatsappMessages } from '@/shared/db/schema'
import { REMOVED_CONTACT_NAME } from '@/modules/relationships/contact-identity'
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

/**
 * Nombre de la última reserva que el bot hizo en este chat, de cualquier fecha
 * y estado. El bot lo PROPONE al reservar ("a nombre de X, como la otra vez?"),
 * nunca lo da por hecho: el teléfono puede ser compartido o reservar para otro.
 * Dura lo que dura el chat (se purga a los 30 días sin mensajes del jugador).
 */
export async function lastChatBookingName(
  tx: DbTx,
  tenantId: string,
  chatId: string,
): Promise<string | null> {
  const [row] = await tx
    .select({ name: bookings.guestName })
    .from(bookings)
    .where(
      and(
        eq(bookings.tenantId, tenantId),
        eq(bookings.whatsappChatId, chatId),
        isNotNull(bookings.guestName),
        // Defensa: un nombre ya anonimizado nunca se propone (hoy la anonimización
        // lo escribe en turnos fijos, que no nacen en el bot).
        ne(bookings.guestName, REMOVED_CONTACT_NAME),
      ),
    )
    .orderBy(desc(bookings.createdAt))
    .limit(1)
  const name = row?.name?.trim()
  return name ? name : null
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
