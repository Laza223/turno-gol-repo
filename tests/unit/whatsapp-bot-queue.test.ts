import { beforeEach, describe, expect, it, vi } from 'vitest'

const { send } = vi.hoisted(() => ({ send: vi.fn() }))
vi.mock('@/shared/jobs/boss', () => ({ getBoss: vi.fn(async () => ({ send })) }))

import { enqueueWhatsappTurns } from '@/modules/whatsapp-bot/whatsapp-bot.queue'
import { QUEUE_WHATSAPP_TURN } from '@/shared/jobs/definitions'

beforeEach(() => {
  send.mockReset()
})

describe('enqueueWhatsappTurns', () => {
  it('un chat que solo saludó espera 10 s; el resto 4 s; el job lleva solo tenant y chat', async () => {
    await enqueueWhatsappTurns([
      { tenantId: 't1', chatId: 'saludo', greetingOnly: true },
      { tenantId: 't1', chatId: 'pedido', greetingOnly: false },
      { tenantId: 't1', chatId: 'rescate' },
    ])

    expect(send).toHaveBeenCalledTimes(3)
    const byChat = new Map(send.mock.calls.map((c) => [c[1].chatId, c]))
    expect(byChat.get('saludo')).toEqual([
      QUEUE_WHATSAPP_TURN,
      { tenantId: 't1', chatId: 'saludo' },
      expect.objectContaining({ singletonKey: 'saludo', startAfter: 10 }),
    ])
    expect(byChat.get('pedido')![2]).toMatchObject({ singletonKey: 'pedido', startAfter: 4 })
    // El rescate no sabe qué llegó: usa la espera normal.
    expect(byChat.get('rescate')![2]).toMatchObject({ singletonKey: 'rescate', startAfter: 4 })
  })

  it('sin chats no toca la cola', async () => {
    await enqueueWhatsappTurns([])
    expect(send).not.toHaveBeenCalled()
  })
})
