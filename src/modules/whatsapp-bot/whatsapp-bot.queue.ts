import { getBoss } from '@/shared/jobs/boss'
import {
  QUEUE_WHATSAPP_TURN,
  whatsappTurnSendOptions,
  type WhatsappTurnJobData,
} from '@/shared/jobs/definitions'

/**
 * Encola un turno del bot por chat. `send` devuelve null cuando ya hay uno
 * esperando para ese chat (cola singleton): no es un error, ese job va a
 * leer también los mensajes nuevos.
 *
 * `greetingOnly`: lo único nuevo del chat es un saludo; el turno espera un poco
 * más porque casi siempre el pedido llega atrás (ver `whatsappTurnSendOptions`).
 */
export async function enqueueWhatsappTurns(
  chats: (WhatsappTurnJobData & { greetingOnly?: boolean })[],
): Promise<void> {
  if (chats.length === 0) return
  const boss = await getBoss()
  await Promise.all(
    chats.map(({ tenantId, chatId, greetingOnly }) =>
      boss.send(
        QUEUE_WHATSAPP_TURN,
        { tenantId, chatId } satisfies WhatsappTurnJobData,
        whatsappTurnSendOptions(chatId, { greetingOnly }),
      ),
    ),
  )
}
