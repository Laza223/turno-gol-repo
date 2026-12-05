import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as NotificationService from '@/modules/notifications/notification.service'
import { faker } from '@faker-js/faker'
import { closeSql } from '@/shared/db/client'
import { clearFeatureFlagCache } from '@/shared/feature-flags'
import { DAY_KEYS } from '@/shared/time/week-days'
import { addDays, artTodayStr } from '@/shared/dates/art'
import type { NormalizedWhatsappEvent } from '@/lib/kapso/events.schema'
import { sendWhatsappTemplate, sendWhatsappText } from '@/lib/kapso/client'
import { fetchInboundAudio } from '@/lib/kapso/media'
import { isGroqConfigured, transcribeAudio } from '@/lib/groq/transcribe'
import { captureException } from '@/lib/sentry'
import {
  dispatchEmail,
  enqueueTenantOwnerNotification,
} from '@/modules/notifications/notification.service'
import { BOT_FEATURE_FLAG } from '@/modules/whatsapp-bot/whatsapp-bot.connection'
import { ingestWhatsappEvents } from '@/modules/whatsapp-bot/whatsapp-bot.ingest'
import { processWhatsappTurn } from '@/modules/whatsapp-bot/whatsapp-bot.turn'
import { runAgent, type AgentResult, type BotTool } from '@/modules/whatsapp-bot/whatsapp-bot.agent'
import { adminSql } from '../helpers/admin-db'
import {
  asApp,
  createTestPlayer,
  createTestTenant,
  ensureRoles,
  linkPlayerToTenant,
} from '../helpers/tenant'
import {
  insertAbonado,
  insertBooking,
  insertCourt,
  insertWhatsappChat,
  insertWhatsappConnection,
} from '../helpers/factories'

/**
 * Ingesta y turno del bot de WhatsApp contra Postgres real. Se mockean SOLO los
 * bordes externos (Kapso, el modelo, el despacho de mails y Sentry): la base, los feature
 * flags, el RLS de las tablas y el armado del historial corren de verdad.
 */

vi.mock('@/lib/kapso/client', () => ({ sendWhatsappText: vi.fn(), sendWhatsappTemplate: vi.fn() }))
vi.mock('@/lib/kapso/media', () => ({ fetchInboundAudio: vi.fn() }))
vi.mock('@/lib/groq/transcribe', () => ({
  MAX_AUDIO_BYTES: 25 * 1024 * 1024,
  isGroqConfigured: vi.fn(),
  transcribeAudio: vi.fn(),
}))
// El mail al staff se encola de verdad (espía sobre la real); solo el despacho a pg-boss se corta.
vi.mock('@/modules/notifications/notification.service', async (importOriginal) => {
  const real = await importOriginal<typeof NotificationService>()
  return {
    ...real,
    enqueueTenantOwnerNotification: vi.fn(real.enqueueTenantOwnerNotification),
    dispatchEmail: vi.fn(),
  }
})
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn(), captureMessage: vi.fn() }))
// `ToolInputError` y el resto del módulo quedan reales: lo importa `whatsapp-bot.tools`.
vi.mock('@/modules/whatsapp-bot/whatsapp-bot.agent', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/modules/whatsapp-bot/whatsapp-bot.agent')>()),
  runAgent: vi.fn(),
}))

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const OWNER_PAUSE_MS = 6 * HOUR_MS
const BOT_ERROR_PAUSE_MS = 30 * MINUTE_MS

type InboundEvent = Extract<NormalizedWhatsappEvent, { kind: 'inbound' }>
type OwnerEvent = Extract<NormalizedWhatsappEvent, { kind: 'owner' }>

type Seed = { tenantId: string; phoneNumberId: string; phone: string }

type ChatRow = {
  id: string
  wa_phone: string
  display_name: string | null
  paused_until: Date | null
  pause_reason: string | null
  last_inbound_at: Date
}

type MessageRow = {
  id: string
  direction: 'inbound' | 'outbound' | 'owner'
  wa_message_id: string | null
  body: string | null
  processed_at: Date | null
  input_tokens: number | null
  cached_tokens: number | null
  output_tokens: number | null
}

// El pool de la app devuelve las columnas timestamptz como texto, no como Date.
type ChatRaw = Omit<ChatRow, 'paused_until' | 'last_inbound_at'> & {
  paused_until: string | null
  last_inbound_at: string
}
type MessageRaw = Omit<MessageRow, 'processed_at'> & { processed_at: string | null }

const toDate = (value: string | null): Date | null => (value === null ? null : new Date(value))

const randomPhone = () => `54911${faker.string.numeric(8)}`
// `wa_message_id` es UNIQUE y la base no se limpia entre corridas: los ids van siempre únicos.
const waId = (prefix: string) => `wamid.${prefix}.${faker.string.uuid()}`
const ago = (now: Date, ms: number) => new Date(now.getTime() - ms)

function agentResult(text: string, trace: AgentResult['trace'] = null): AgentResult {
  return {
    outcome: 'replied',
    text,
    usage: { inputTokens: 120, cachedTokens: 80, outputTokens: 30 },
    cacheWriteTokens: 0,
    toolsCalled: [],
    trace,
  }
}

/**
 * Complejo con el bot prendido: conexión `enabled` y override del flag
 * `whatsapp_bot` (el global es `false`, migración 096). `botFlag: false` deja
 * el flag como está en producción para un complejo sin el extra.
 */
async function seed(opts: { enabled?: boolean; botFlag?: boolean } = {}): Promise<Seed> {
  const sql = adminSql()
  const tenant = await createTestTenant(sql)
  await insertWhatsappConnection(sql, { tenantId: tenant.id, enabled: opts.enabled ?? true })
  if (opts.botFlag ?? true) {
    await sql`
      INSERT INTO feature_flags (key, value, tenant_id)
      VALUES (${BOT_FEATURE_FLAG}, true, ${tenant.id})
    `
  }
  const [conn] = await sql<{ phone_number_id: string }[]>`
    SELECT phone_number_id FROM whatsapp_connections WHERE tenant_id = ${tenant.id}
  `
  return { tenantId: tenant.id, phoneNumberId: conn!.phone_number_id, phone: randomPhone() }
}

async function addChat(s: Seed): Promise<string> {
  return insertWhatsappChat(adminSql(), { tenantId: s.tenantId, waPhone: s.phone })
}

/** Mensaje con `created_at` explícito (el default es el reloj de la base, no el de `now`). */
async function seedMessage(
  s: Seed,
  chatId: string,
  args: {
    direction: 'inbound' | 'outbound' | 'owner'
    body: string | null
    createdAt: Date
    processedAt?: Date | null
    kind?: 'text' | 'audio'
  },
): Promise<string> {
  const rows = await adminSql()<{ id: string }[]>`
    INSERT INTO whatsapp_messages (
      tenant_id, chat_id, direction, wa_message_id, kind, body, processed_at, created_at
    )
    VALUES (
      ${s.tenantId}, ${chatId}, ${args.direction}, ${waId('seed')}, ${args.kind ?? 'text'},
      ${args.body}, ${args.processedAt ?? null}, ${args.createdAt}
    )
    RETURNING id
  `
  return rows[0]!.id
}

async function pauseChat(chatId: string, until: Date, reason: string): Promise<void> {
  await adminSql()`
    UPDATE whatsapp_chats SET paused_until = ${until}, pause_reason = ${reason}
    WHERE id = ${chatId}
  `
}

async function setConnectionEnabled(tenantId: string, enabled: boolean): Promise<void> {
  await adminSql()`UPDATE whatsapp_connections SET enabled = ${enabled} WHERE tenant_id = ${tenantId}`
}

function inboundEvent(s: Seed, over: Partial<InboundEvent> = {}): InboundEvent {
  return {
    kind: 'inbound',
    phoneNumberId: s.phoneNumberId,
    waMessageId: waId('in'),
    from: s.phone,
    contactName: 'Juan Pérez',
    messageKind: 'text',
    text: 'hola, ¿hay turno?',
    ...over,
  }
}

function ownerEvent(s: Seed, over: Partial<OwnerEvent> = {}): OwnerEvent {
  return {
    kind: 'owner',
    phoneNumberId: s.phoneNumberId,
    waMessageId: waId('owner'),
    to: s.phone,
    text: 'Hola, soy del complejo',
    ...over,
  }
}

/**
 * Conteos con el superusuario a propósito: un "0" medido con el rol de la app
 * podría ser el RLS escondiendo la fila, y entonces no probaría nada.
 */
async function countRows(tenantId: string): Promise<{ chats: number; messages: number }> {
  const [row] = await adminSql()<{ chats: number; messages: number }[]>`
    SELECT (SELECT count(*) FROM whatsapp_chats WHERE tenant_id = ${tenantId})::int AS chats,
           (SELECT count(*) FROM whatsapp_messages WHERE tenant_id = ${tenantId})::int AS messages
  `
  return row!
}

/** Lecturas de post-condición con el rol de la app: lo que el panel de producción vería. */
async function readChats(tenantId: string): Promise<ChatRow[]> {
  const rows = await asApp(
    tenantId,
    (tx) => tx<ChatRaw[]>`
      SELECT id, wa_phone, display_name, paused_until, pause_reason, last_inbound_at
      FROM whatsapp_chats WHERE tenant_id = ${tenantId} ORDER BY created_at
    `,
  )
  return rows.map((r) => ({
    ...r,
    paused_until: toDate(r.paused_until),
    last_inbound_at: new Date(r.last_inbound_at),
  }))
}

async function readMessages(tenantId: string, chatId: string): Promise<MessageRow[]> {
  const rows = await asApp(
    tenantId,
    (tx) => tx<MessageRaw[]>`
      SELECT id, direction, wa_message_id, body, processed_at,
             input_tokens, cached_tokens, output_tokens
      FROM whatsapp_messages
      WHERE tenant_id = ${tenantId} AND chat_id = ${chatId}
      ORDER BY created_at, id
    `,
  )
  return rows.map((r) => ({ ...r, processed_at: toDate(r.processed_at) }))
}

async function readChat(tenantId: string, chatId: string): Promise<ChatRow> {
  const chat = (await readChats(tenantId)).find((c) => c.id === chatId)
  expect(chat, 'el chat tiene que existir').toBeDefined()
  return chat!
}

const byId = (rows: MessageRow[], id: string) => rows.find((m) => m.id === id)!

beforeAll(async () => {
  const sql = adminSql()
  await ensureRoles(sql)
  // Sin cleanupAll a propósito: cada test crea su propio complejo (ids únicos) y no
  // necesita la base vacía. El global `whatsapp_bot` lo siembra la migración 096, pero
  // un TRUNCATE ... CASCADE de otra suite lo borra: se repone para que "flag apagado"
  // mida la fila global real y no su ausencia.
  await sql`
    INSERT INTO feature_flags (key, value, tenant_id)
    SELECT ${BOT_FEATURE_FLAG}::text, false, NULL::uuid
    WHERE NOT EXISTS (
      SELECT 1 FROM feature_flags WHERE key = ${BOT_FEATURE_FLAG} AND tenant_id IS NULL
    )
  `
}, 30_000)

afterAll(async () => {
  await closeSql()
})

beforeEach(() => {
  // El caché de flags es por proceso (60 s): cada test arranca sin valores viejos.
  clearFeatureFlagCache()
  vi.mocked(sendWhatsappText).mockReset()
  vi.mocked(sendWhatsappTemplate).mockReset()
  vi.mocked(runAgent).mockReset()
  vi.mocked(enqueueTenantOwnerNotification).mockClear()
  vi.mocked(dispatchEmail).mockReset()
  vi.mocked(captureException).mockReset()
  vi.mocked(fetchInboundAudio).mockReset()
  vi.mocked(transcribeAudio).mockReset()
  // Sin respaldo de Groq por defecto: los audios sin texto de Kapso quedan sin transcribir.
  vi.mocked(isGroqConfigured).mockReturnValue(false)
  // `wa_message_id` es UNIQUE: cada envío simulado devuelve un id propio.
  vi.mocked(sendWhatsappText).mockImplementation(async () => ({
    waMessageId: waId('out'),
  }))
  vi.mocked(runAgent).mockResolvedValue(agentResult('Respuesta del bot'))
})

// ─── ingestWhatsappEvents ────────────────────────────────────────────────────

describe('ingestWhatsappEvents — bot apagado', () => {
  it('conexión con enabled=false: no guarda nada y cuenta el evento en botOff', async () => {
    const s = await seed({ enabled: false })
    const res = await ingestWhatsappEvents([inboundEvent(s)], new Date())

    expect(res).toEqual({ chatsToProcess: [], unknownNumbers: 0, botOff: 1 })
    expect(await countRows(s.tenantId)).toEqual({ chats: 0, messages: 0 })
  })

  it('flag whatsapp_bot apagado para el complejo: no guarda nada y cuenta el evento en botOff', async () => {
    const s = await seed({ botFlag: false })
    // Tripwire: el default de producción es el global en false. Si otra suite lo dejó
    // en true, este test mediría otra cosa.
    const [global] = await adminSql()<{ value: boolean }[]>`
      SELECT value FROM feature_flags WHERE key = ${BOT_FEATURE_FLAG} AND tenant_id IS NULL
    `
    expect(global?.value).toBe(false)

    const res = await ingestWhatsappEvents([inboundEvent(s)], new Date())

    expect(res).toEqual({ chatsToProcess: [], unknownNumbers: 0, botOff: 1 })
    expect(await countRows(s.tenantId)).toEqual({ chats: 0, messages: 0 })
  })

  it('número que no es de ningún complejo: cuenta unknownNumbers y no guarda nada', async () => {
    const s = await seed()
    const res = await ingestWhatsappEvents(
      [inboundEvent(s, { phoneNumberId: `pn-desconocido-${faker.string.uuid()}` })],
      new Date(),
    )

    expect(res).toEqual({ chatsToProcess: [], unknownNumbers: 1, botOff: 0 })
    expect(await countRows(s.tenantId)).toEqual({ chats: 0, messages: 0 })
  })
})

describe('ingestWhatsappEvents — entrantes', () => {
  it('crea el chat y el mensaje y devuelve el chat para encolar un turno', async () => {
    const s = await seed()
    const now = new Date()
    const event = inboundEvent(s, { text: 'hola, ¿hay turno?' })
    const res = await ingestWhatsappEvents([event], now)

    const [chat] = await readChats(s.tenantId)
    expect(chat).toMatchObject({
      wa_phone: s.phone,
      display_name: 'Juan Pérez',
      paused_until: null,
      pause_reason: null,
    })
    expect(chat!.last_inbound_at).toEqual(now)
    expect(res).toEqual({
      chatsToProcess: [{ tenantId: s.tenantId, chatId: chat!.id }],
      unknownNumbers: 0,
      botOff: 0,
    })

    const messages = await readMessages(s.tenantId, chat!.id)
    expect(messages).toHaveLength(1)
    expect(messages[0]).toMatchObject({
      direction: 'inbound',
      wa_message_id: event.waMessageId,
      body: 'hola, ¿hay turno?',
      processed_at: null,
    })
  })

  it('el mismo waMessageId de nuevo (reintento del webhook) no duplica ni vuelve a devolver el chat', async () => {
    const s = await seed()
    const event = inboundEvent(s)
    const first = await ingestWhatsappEvents([event], new Date())
    expect(first.chatsToProcess).toHaveLength(1)

    const retry = await ingestWhatsappEvents([event], new Date())

    expect(retry).toEqual({ chatsToProcess: [], unknownNumbers: 0, botOff: 0 })
    expect(await countRows(s.tenantId)).toEqual({ chats: 1, messages: 1 })
  })

  it('dos mensajes del mismo chat en un lote: un solo chat para encolar', async () => {
    const s = await seed()
    const res = await ingestWhatsappEvents(
      [inboundEvent(s, { text: 'hola' }), inboundEvent(s, { text: '¿hay turno hoy?' })],
      new Date(),
    )

    expect(res.chatsToProcess).toHaveLength(1)
    expect(await countRows(s.tenantId)).toEqual({ chats: 1, messages: 2 })
  })

  it('un evento sin nombre de perfil no pisa el displayName ya guardado', async () => {
    const s = await seed()
    await ingestWhatsappEvents([inboundEvent(s, { contactName: 'Juan Pérez' })], new Date())
    await ingestWhatsappEvents([inboundEvent(s, { contactName: null })], new Date())

    const chats = await readChats(s.tenantId)
    expect(chats).toHaveLength(1)
    expect(chats[0]!.display_name).toBe('Juan Pérez')
  })
})

describe('ingestWhatsappEvents — eco del dueño', () => {
  it('una reentrega tardía respeta las seis horas desde el envío original', async () => {
    const s = await seed()
    const now = new Date()
    const sentAtMs = now.getTime() - 2 * 60 * MINUTE_MS
    const echo = ownerEvent(s, { sentAtMs })
    await ingestWhatsappEvents([echo], now)
    await ingestWhatsappEvents([echo], new Date(now.getTime() + MINUTE_MS))
    const [chat] = await readChats(s.tenantId)
    expect(chat?.paused_until).toEqual(new Date(sentAtMs + OWNER_PAUSE_MS))
  })
  // El 29/10 el bot le contestó encima al dueño en charlas que había abierto él.
  it('a un número SIN chat (el dueño abre la charla): crea el chat pausado, sin nombre ni texto', async () => {
    const s = await seed()
    const now = new Date()
    const res = await ingestWhatsappEvents([ownerEvent(s)], now)

    expect(res).toEqual({ chatsToProcess: [], unknownNumbers: 0, botOff: 0 })
    expect(await countRows(s.tenantId)).toEqual({ chats: 1, messages: 0 })
    const [chat] = await readChats(s.tenantId)
    expect(chat).toMatchObject({ wa_phone: s.phone, display_name: null })
    expect(chat!.pause_reason).toBe('owner_replied')
    expect(chat!.paused_until).toEqual(new Date(now.getTime() + OWNER_PAUSE_MS))
  })

  it('charla abierta por el dueño: su texto no se guarda hasta que el jugador escribe, y el bot no se mete', async () => {
    const s = await seed()
    const now = new Date()
    // El echo trae el celular sin el 9: el chat queda como llega el entrante.
    await ingestWhatsappEvents([ownerEvent(s, { to: `54${s.phone.slice(3)}` })], now)
    await ingestWhatsappEvents([ownerEvent(s, { text: '¿Venís el jueves?' })], now)
    expect(await countRows(s.tenantId)).toEqual({ chats: 1, messages: 0 })

    const res = await ingestWhatsappEvents([inboundEvent(s, { text: 'sí, ahí voy' })], now)
    const [chat] = await readChats(s.tenantId)
    expect(res.chatsToProcess).toEqual([])
    const afterPause = new Date(now.getTime() + OWNER_PAUSE_MS + 1)
    expect(await processWhatsappTurn({ tenantId: s.tenantId, chatId: chat!.id }, afterPause)).toBe(
      'nothing_pending',
    )
    expect(runAgent).not.toHaveBeenCalled()

    // Ya escribió el jugador: lo que contesta el dueño entra al historial.
    await ingestWhatsappEvents([ownerEvent(s, { text: 'Dale, te espero' })], now)
    const owner = (await readMessages(s.tenantId, chat!.id)).filter((m) => m.direction === 'owner')
    expect(owner.map((m) => m.body)).toEqual(['Dale, te espero'])
  })

  it('si el entrante llega sin el 9, cae en el chat pausado que abrió el dueño', async () => {
    const s = await seed()
    const now = new Date()
    await ingestWhatsappEvents([ownerEvent(s)], now)
    await ingestWhatsappEvents([inboundEvent(s, { from: `54${s.phone.slice(3)}` })], now)

    const chats = await readChats(s.tenantId)
    expect(chats).toHaveLength(1)
    expect(chats[0]!.pause_reason).toBe('owner_replied')
  })

  it('a un chat donde el jugador ya escribió: guarda el mensaje owner ya procesado y pausa 6 h con owner_replied', async () => {
    const s = await seed()
    const chatId = await addChat(s)
    const now = new Date()
    await seedMessage(s, chatId, {
      direction: 'inbound',
      body: 'hola',
      createdAt: ago(now, MINUTE_MS),
      processedAt: ago(now, MINUTE_MS),
    })

    const echo = ownerEvent(s, { text: 'Dale, te espero' })
    const res = await ingestWhatsappEvents([echo], now)

    // El eco no despierta al bot: ningún turno que encolar.
    expect(res.chatsToProcess).toEqual([])
    const messages = (await readMessages(s.tenantId, chatId)).filter((m) => m.direction === 'owner')
    expect(messages).toHaveLength(1)
    expect(messages[0]).toMatchObject({
      direction: 'owner',
      wa_message_id: echo.waMessageId,
      body: 'Dale, te espero',
    })
    expect(messages[0]!.processed_at).toEqual(now)

    const chat = await readChat(s.tenantId, chatId)
    expect(chat.paused_until).toEqual(new Date(now.getTime() + OWNER_PAUSE_MS))
    expect(chat.pause_reason).toBe('owner_replied')
  })

  it('el echo con el celular sin el 9 (54… en vez de 549…) pausa el mismo chat', async () => {
    const s = await seed()
    const chatId = await addChat(s)
    const now = new Date()

    await ingestWhatsappEvents([ownerEvent(s, { to: `54${s.phone.slice(3)}` })], now)

    const chat = await readChat(s.tenantId, chatId)
    expect(chat.pause_reason).toBe('owner_replied')
    expect(chat.paused_until).toEqual(new Date(now.getTime() + OWNER_PAUSE_MS))
  })

  it('con el chat ya pausado por más tiempo: guarda el mensaje pero no le acorta la pausa', async () => {
    const s = await seed()
    const chatId = await addChat(s)
    const now = new Date()
    const handoffUntil = new Date(now.getTime() + 12 * HOUR_MS)
    await pauseChat(chatId, handoffUntil, 'handoff_other')
    await seedMessage(s, chatId, {
      direction: 'inbound',
      body: 'quiero hablar con alguien',
      createdAt: ago(now, MINUTE_MS),
      processedAt: ago(now, MINUTE_MS),
    })

    await ingestWhatsappEvents([ownerEvent(s)], now)

    const chat = await readChat(s.tenantId, chatId)
    expect(chat.paused_until).toEqual(handoffUntil)
    expect(chat.pause_reason).toBe('owner_replied')
    const messages = await readMessages(s.tenantId, chatId)
    expect(messages.filter((m) => m.direction === 'owner')).toHaveLength(1)
  })

  it('con el chat pausado por menos tiempo: extiende la pausa a 6 h', async () => {
    const s = await seed()
    const chatId = await addChat(s)
    const now = new Date()
    await pauseChat(chatId, new Date(now.getTime() + 30 * MINUTE_MS), 'bot_error')

    await ingestWhatsappEvents([ownerEvent(s)], now)

    const chat = await readChat(s.tenantId, chatId)
    expect(chat.paused_until).toEqual(new Date(now.getTime() + OWNER_PAUSE_MS))
    expect(chat.pause_reason).toBe('owner_replied')
  })

  it('auto-respuesta de bienvenida de WhatsApp Business: NO pausa el chat ni silencia el audio entrante', async () => {
    const s = await seed()
    const now = new Date()
    const greeting =
      'Hola! Gracias por escribirnos. ⚽ estamos probando nueva plataforma para mejorar nuestro servicio, cualquier duda a disposición!!!\n\nhttps://turnogol.app/el-vagon-deportivo'

    const res = await ingestWhatsappEvents(
      [inboundEvent(s, { messageKind: 'audio', text: null }), ownerEvent(s, { text: greeting })],
      now,
    )

    expect(res.chatsToProcess).toHaveLength(1)
    const chatId = res.chatsToProcess[0]!.chatId
    const chat = await readChat(s.tenantId, chatId)
    expect(chat.paused_until).toBeNull()
    expect(chat.pause_reason).toBeNull()
    const messages = await readMessages(s.tenantId, chatId)
    expect(messages.filter((m) => m.direction === 'owner')).toHaveLength(0)
    expect(messages.find((m) => m.direction === 'inbound')?.processed_at).toBeNull()
  })

  it('auto-respuesta genérica repetida en >= 2 chats distintos del complejo: no pausa al 3er cliente', async () => {
    const s = await seed()
    const now = new Date()
    const autoText =
      'Bienvenido a Complejo Test. En instantes te respondemos por este medio con los turnos libres.'

    for (const phone of ['5491155550001', '5491155550002']) {
      const cId = await insertWhatsappChat(adminSql(), { tenantId: s.tenantId, waPhone: phone })
      await seedMessage(s, cId, {
        direction: 'inbound',
        body: 'hola',
        createdAt: ago(now, 10 * MINUTE_MS),
      })
      await seedMessage(s, cId, {
        direction: 'owner',
        body: autoText,
        createdAt: ago(now, 9 * MINUTE_MS),
      })
    }

    const res = await ingestWhatsappEvents(
      [
        inboundEvent(s, { from: '5491155550003', messageKind: 'audio', text: null }),
        ownerEvent(s, { to: '5491155550003', text: autoText }),
      ],
      now,
    )

    expect(res.chatsToProcess).toHaveLength(1)
    const chatId = res.chatsToProcess[0]!.chatId
    const chat = await readChat(s.tenantId, chatId)
    expect(chat.paused_until).toBeNull()
    const messages = await readMessages(s.tenantId, chatId)
    expect(messages.find((m) => m.direction === 'inbound')?.processed_at).toBeNull()
  })
})

// ─── processWhatsappTurn ─────────────────────────────────────────────────────

describe('processWhatsappTurn — respuesta', () => {
  it('con un pendiente más viejo que la última respuesta del bot, el historial termina en el user pendiente', async () => {
    const s = await seed()
    const chatId = await addChat(s)
    const now = new Date()
    // M1 ya contestado; M2 llegó antes de R1 pero R1 no lo vio (sigue pendiente).
    const m1 = await seedMessage(s, chatId, {
      direction: 'inbound',
      body: 'hola',
      createdAt: ago(now, 50 * MINUTE_MS),
      processedAt: ago(now, 49 * MINUTE_MS),
    })
    const m2 = await seedMessage(s, chatId, {
      direction: 'inbound',
      body: '¿cuánto sale el turno?',
      createdAt: ago(now, 40 * MINUTE_MS),
    })
    await seedMessage(s, chatId, {
      direction: 'outbound',
      body: '¡Hola! ¿En qué te ayudo?',
      createdAt: ago(now, 30 * MINUTE_MS),
    })
    vi.mocked(runAgent).mockResolvedValue(agentResult('El turno sale $20.000'))
    const sentId = waId('out')
    vi.mocked(sendWhatsappText).mockResolvedValue({ waMessageId: sentId })

    const outcome = await processWhatsappTurn({ tenantId: s.tenantId, chatId }, now)

    expect(outcome).toBe('replied')
    expect(runAgent).toHaveBeenCalledTimes(1)
    const { historyBeforePending, pendingUserItems } = vi.mocked(runAgent).mock.calls[0]![0]
    expect(historyBeforePending).toEqual([
      { role: 'user', content: expect.stringContaining('hola') },
      { role: 'assistant', content: '¡Hola! ¿En qué te ayudo?' },
    ])
    expect(pendingUserItems).toEqual([
      { role: 'user', content: expect.stringContaining('¿cuánto sale el turno?') },
    ])

    expect(sendWhatsappText).toHaveBeenCalledTimes(1)
    expect(sendWhatsappText).toHaveBeenCalledWith({
      phoneNumberId: s.phoneNumberId,
      to: s.phone,
      body: 'El turno sale $20.000',
    })

    const messages = await readMessages(s.tenantId, chatId)
    const sent = messages.find((m) => m.wa_message_id === sentId)
    expect(sent).toMatchObject({
      direction: 'outbound',
      body: 'El turno sale $20.000',
      input_tokens: 120,
      cached_tokens: 80,
      output_tokens: 30,
    })
    expect(byId(messages, m2).processed_at).toEqual(now)
    // M1 ya estaba procesado: el turno no le pisa la fecha.
    expect(byId(messages, m1).processed_at).toEqual(ago(now, 49 * MINUTE_MS))
    expect((await readChat(s.tenantId, chatId)).paused_until).toBeNull()
    expect(enqueueTenantOwnerNotification).not.toHaveBeenCalled()
  })

  it('el contexto lleva el precio de cada franja y solo las reservas vigentes de ESTE chat', async () => {
    const sql = adminSql()
    const s = await seed()
    const chatId = await addChat(s)
    const otherChatId = await insertWhatsappChat(sql, {
      tenantId: s.tenantId,
      waPhone: randomPhone(),
    })
    const courtId = await insertCourt(sql, s.tenantId)
    const rules = [
      { days: [...DAY_KEYS], from: '00:00', to: '18:00', price: 2_800_000 },
      { days: [...DAY_KEYS], from: '18:00', to: '00:00', price: 3_500_000 },
    ]
    await sql`UPDATE courts SET name = 'Cancha Uno', pricing = ${sql.json({ rules })} WHERE id = ${courtId}`
    const mine = await insertBooking(sql, {
      tenantId: s.tenantId,
      courtId,
      timeStart: '21:00',
      timeEnd: '22:00',
      status: 'confirmed',
    })
    const other = await insertBooking(sql, {
      tenantId: s.tenantId,
      courtId,
      timeStart: '19:00',
      timeEnd: '20:00',
      status: 'confirmed',
    })
    await sql`UPDATE bookings SET whatsapp_chat_id = ${chatId} WHERE id = ${mine}`
    await sql`UPDATE bookings SET whatsapp_chat_id = ${otherChatId} WHERE id = ${other}`
    const now = new Date()
    await seedMessage(s, chatId, {
      direction: 'inbound',
      body: '¿cuánto sale a la noche?',
      createdAt: ago(now, MINUTE_MS),
    })

    expect(await processWhatsappTurn({ tenantId: s.tenantId, chatId }, now)).toBe('replied')

    const { staticComplexContext, dynamicTurnContext } = vi.mocked(runAgent).mock.calls[0]![0]
    // Con solo el "desde", el bot no sabía cuánto sale la noche y lo inventaba.
    expect(staticComplexContext).toMatch(/- Cancha Uno \(.*\)\. Precio del turno:/)
    expect(staticComplexContext).toMatch(/de 00:00 a 18:00: \$\s*28\.000/)
    expect(staticComplexContext).toMatch(/de 18:00 a 00:00: \$\s*35\.000/)
    expect(dynamicTurnContext).toContain(
      'a las 21:00, Cancha Uno: confirmada, se paga en el complejo',
    )
    expect(dynamicTurnContext).not.toContain('a las 19:00')
  })

  // El 29/10 el bot le dijo "no figura ninguna reserva a tu nombre" a un jugador
  // con turno para hoy: solo veía lo que se había reservado por el chat.
  it('el contexto lista los turnos de ESTE teléfono que no salieron del chat (staff, cuenta, turno fijo)', async () => {
    const sql = adminSql()
    const s = await seed()
    const chatId = await addChat(s)
    const courtId = await insertCourt(sql, s.tenantId)
    await sql`UPDATE courts SET name = 'Cancha Tel' WHERE id = ${courtId}`
    const d8 = s.phone.slice(-8)
    const at = (timeStart: string, date?: string) =>
      insertBooking(sql, {
        tenantId: s.tenantId,
        courtId,
        timeStart,
        timeEnd: `${String(Number(timeStart.slice(0, 2)) + 1).padStart(2, '0')}:00`,
        status: 'confirmed',
        date,
      })

    // Cargado por el staff, con el teléfono escrito como lo escribe la gente.
    const staff = await at('10:00')
    await sql`UPDATE bookings SET guest_phone = ${`+54 9 11 ${d8.slice(0, 4)}-${d8.slice(4)}`} WHERE id = ${staff}`
    // Reserva de un jugador con cuenta: el teléfono está en `players`.
    const player = await createTestPlayer(sql)
    await sql`UPDATE players SET phone = ${`11${d8}`} WHERE id = ${player.id}`
    await linkPlayerToTenant(sql, s.tenantId, player.id)
    const web = await at('11:00')
    await sql`UPDATE bookings SET player_id = ${player.id} WHERE id = ${web}`
    // Sesión de un turno fijo sin cuenta: el teléfono está en `abonados`.
    const abonadoId = await insertAbonado(sql, s.tenantId, courtId)
    await sql`UPDATE abonados SET contact_phone = ${`(11) ${d8}`} WHERE id = ${abonadoId}`
    const fixed = await at('12:00')
    await sql`UPDATE bookings SET type = 'fixed', abonado_id = ${abonadoId} WHERE id = ${fixed}`

    // Lo que NO va: otro teléfono, uno cancelado, uno que ya pasó, uno de este chat
    // (ese va en "Reservas de este chat"), una seña sin pagar y otro complejo.
    const otherPhone = await at('13:00')
    await sql`UPDATE bookings SET guest_phone = ${'5491100000000'} WHERE id = ${otherPhone}`
    // El teléfono va antes de cancelar: una reserva terminal ya no se puede editar.
    const canceled = await at('14:00')
    await sql`UPDATE bookings SET guest_phone = ${s.phone} WHERE id = ${canceled}`
    await sql`UPDATE bookings SET status = 'canceled_no_refund', canceled_at = now() WHERE id = ${canceled}`
    const past = await at('15:00', addDays(artTodayStr(), -2))
    await sql`UPDATE bookings SET guest_phone = ${s.phone} WHERE id = ${past}`
    const fromChat = await at('16:00')
    await sql`UPDATE bookings SET guest_phone = ${s.phone}, whatsapp_chat_id = ${chatId} WHERE id = ${fromChat}`
    // Una seña sin pagar todavía no es un turno.
    const unpaid = await insertBooking(sql, {
      tenantId: s.tenantId,
      courtId,
      timeStart: '17:00',
      timeEnd: '18:00',
      status: 'pending_payment',
      depositStatus: 'pending',
      depositAmount: 240000,
    })
    await sql`UPDATE bookings SET guest_phone = ${s.phone} WHERE id = ${unpaid}`
    // El mismo teléfono en OTRO complejo: nunca cruza.
    const otherTenant = await createTestTenant(sql)
    const otherCourt = await insertCourt(sql, otherTenant.id)
    const foreign = await insertBooking(sql, {
      tenantId: otherTenant.id,
      courtId: otherCourt,
      timeStart: '18:00',
      timeEnd: '19:00',
      status: 'confirmed',
    })
    await sql`UPDATE bookings SET guest_phone = ${s.phone} WHERE id = ${foreign}`

    const now = new Date()
    await seedMessage(s, chatId, {
      direction: 'inbound',
      body: 'quiero mover mi turno',
      createdAt: ago(now, MINUTE_MS),
    })

    expect(await processWhatsappTurn({ tenantId: s.tenantId, chatId }, now)).toBe('replied')

    const { dynamicTurnContext } = vi.mocked(runAgent).mock.calls[0]![0]
    const [chatPart, phonePart] = dynamicTurnContext.split('# Otros turnos de este teléfono\n')
    expect(phonePart).toBeDefined()
    expect(phonePart).toContain('a las 10:00, Cancha Tel\n')
    expect(phonePart).toContain('a las 11:00, Cancha Tel\n')
    expect(phonePart).toContain('a las 12:00, Cancha Tel (turno fijo)')
    for (const hour of ['13:00', '14:00', '15:00', '16:00', '17:00', '18:00']) {
      expect(phonePart).not.toContain(`a las ${hour}`)
    }
    expect(chatPart).toContain('a las 16:00, Cancha Tel: confirmada')
  })

  it('con el pendiente ya viejo, un entrante nuevo no frena la respuesta y queda para el próximo turno', async () => {
    const s = await seed()
    const chatId = await addChat(s)
    const now = new Date()
    const read = await seedMessage(s, chatId, {
      direction: 'inbound',
      body: 'hola',
      createdAt: ago(now, 5 * MINUTE_MS),
    })
    // El jugador escribe otra vez MIENTRAS el modelo "piensa": entra por la ingesta real.
    vi.mocked(runAgent).mockImplementationOnce(async () => {
      const late = await ingestWhatsappEvents(
        [inboundEvent(s, { text: 'una cosa más' })],
        new Date(),
      )
      expect(late.chatsToProcess).toEqual([{ tenantId: s.tenantId, chatId }])
      return agentResult('Respuesta al primer mensaje')
    })

    const outcome = await processWhatsappTurn({ tenantId: s.tenantId, chatId }, now)

    expect(outcome).toBe('replied')
    const messages = await readMessages(s.tenantId, chatId)
    expect(byId(messages, read).processed_at).toEqual(now)
    const late = messages.find((m) => m.body === 'una cosa más')
    expect(late, 'el mensaje tardío tiene que estar guardado').toBeDefined()
    expect(late!.processed_at).toBeNull()

    // El próximo job lo recoge: el historial termina en lo último que dijo el jugador.
    vi.mocked(runAgent).mockClear()
    const next = await processWhatsappTurn({ tenantId: s.tenantId, chatId }, new Date())
    expect(next).toBe('replied')
    const { pendingUserItems } = vi.mocked(runAgent).mock.calls[0]![0]
    expect(pendingUserItems.at(-1)).toEqual({
      role: 'user',
      content: expect.stringContaining('una cosa más'),
    })
  })

  it('si el dueño contesta mientras corre el modelo, la respuesta del bot no sale', async () => {
    const s = await seed()
    const chatId = await addChat(s)
    const now = new Date()
    const ownerAt = new Date(now.getTime() + 1)
    const pending = await seedMessage(s, chatId, {
      direction: 'inbound',
      body: 'hola',
      createdAt: ago(now, MINUTE_MS),
    })
    vi.mocked(runAgent).mockImplementationOnce(async () => {
      await ingestWhatsappEvents([ownerEvent(s)], ownerAt)
      return agentResult('Respuesta del bot')
    })

    const outcome = await processWhatsappTurn({ tenantId: s.tenantId, chatId }, now)

    expect(outcome).toBe('paused')
    expect(sendWhatsappText).not.toHaveBeenCalled()
    const messages = await readMessages(s.tenantId, chatId)
    expect(byId(messages, pending).processed_at).toEqual(ownerAt)
    expect(messages.filter((m) => m.direction === 'outbound')).toEqual([])
  })

  it('si el dueño contesta mientras corre el modelo durante una derivación, un intento de reserva tampoco envía respuesta', async () => {
    const s = await seed()
    const chatId = await addChat(s)
    const now = new Date()
    await seedMessage(s, chatId, {
      direction: 'inbound',
      body: 'reservame la de las 21 a nombre de Juan',
      createdAt: ago(now, MINUTE_MS),
    })
    vi.mocked(runAgent).mockImplementationOnce(async () => {
      // Simula el commit que hizo la herramienta antes de la intervención.
      const sql = adminSql()
      const courtId = await insertCourt(sql, s.tenantId)
      const bookingId = await insertBooking(sql, {
        tenantId: s.tenantId,
        courtId,
        status: 'confirmed',
      })
      await sql`UPDATE bookings SET whatsapp_chat_id = ${chatId} WHERE id = ${bookingId}`
      await pauseChat(chatId, new Date(now.getTime() + 12 * 60 * MINUTE_MS), 'handoff_other')
      await ingestWhatsappEvents([ownerEvent(s)], new Date())
      return { ...agentResult('Listo, quedó reservado'), toolsCalled: ['reservar'] }
    })

    const outcome = await processWhatsappTurn({ tenantId: s.tenantId, chatId }, now)

    expect(outcome).toBe('paused')
    expect(sendWhatsappText).not.toHaveBeenCalled()
    const grid = await asApp(
      s.tenantId,
      (tx) => tx`
      SELECT status FROM bookings WHERE whatsapp_chat_id = ${chatId} AND tenant_id = ${s.tenantId}
    `,
    )
    expect(grid).toEqual([{ status: 'confirmed' }])
    expect(
      (await readMessages(s.tenantId, chatId)).filter((m) => m.direction === 'outbound'),
    ).toEqual([])
  })

  it('las herramientas de un turno se guardan y el turno siguiente las vuelve a ver', async () => {
    const s = await seed()
    const chatId = await addChat(s)
    const now = new Date()
    await seedMessage(s, chatId, {
      direction: 'inbound',
      body: '¿hay a las 21?',
      createdAt: ago(now, 5 * MINUTE_MS),
    })
    const trace: AgentResult['trace'] = {
      v: 1,
      provider: 'openai_responses',
      items: [
        {
          type: 'function_call',
          call_id: 'call_1',
          name: 'ver_disponibilidad',
          arguments: JSON.stringify({ fecha: '2026-10-23' }),
        },
        {
          type: 'function_call_output',
          call_id: 'call_1',
          output: '{"canchas":[]}',
        },
        { role: 'assistant', content: 'A las 21 no hay' },
      ],
    }
    vi.mocked(runAgent).mockResolvedValueOnce(agentResult('A las 21 no hay', trace))
    expect(await processWhatsappTurn({ tenantId: s.tenantId, chatId }, now)).toBe('replied')

    const storedTrace = async () =>
      (
        await adminSql()<{ tool_trace: unknown }[]>`
          SELECT tool_trace FROM whatsapp_messages
          WHERE chat_id = ${chatId} AND direction = 'outbound' ORDER BY created_at
        `
      ).map((r) => r.tool_trace)
    // Vuelve como objeto, no como string con el JSON adentro (doble stringify).
    expect(await storedTrace()).toEqual([trace])

    await ingestWhatsappEvents([inboundEvent(s, { text: '¿y a las 22?' })], new Date())
    vi.mocked(runAgent).mockClear()
    expect(await processWhatsappTurn({ tenantId: s.tenantId, chatId }, new Date())).toBe('replied')

    const { historyBeforePending, pendingUserItems } = vi.mocked(runAgent).mock.calls[0]![0]
    expect(historyBeforePending).toEqual([
      { role: 'user', content: expect.stringContaining('¿hay a las 21?') },
      ...trace.items,
    ])
    expect(pendingUserItems).toEqual([
      { role: 'user', content: expect.stringContaining('¿y a las 22?') },
    ])
    // La segunda respuesta no usó herramientas (trace null en el mock): no guarda trace.
    expect(await storedTrace()).toEqual([trace, null])
  })
})

describe('processWhatsappTurn — fallas', () => {
  it('si Kapso no entrega: handed_off_on_error, pendientes procesados (sin loop), pausa de 30 min y mail al staff', async () => {
    const s = await seed()
    const chatId = await addChat(s)
    const now = new Date()
    const pending = await seedMessage(s, chatId, {
      direction: 'inbound',
      body: 'hola',
      createdAt: ago(now, 5 * MINUTE_MS),
    })
    const kapsoError = new Error('Kapso respondió 500')
    vi.mocked(sendWhatsappText).mockRejectedValue(kapsoError)

    const outcome = await processWhatsappTurn({ tenantId: s.tenantId, chatId }, now)

    expect(outcome).toBe('handed_off_on_error')
    expect(runAgent).toHaveBeenCalledTimes(1)
    expect(sendWhatsappText).toHaveBeenCalledTimes(1)
    expect(captureException).toHaveBeenCalledWith(kapsoError)

    const messages = await readMessages(s.tenantId, chatId)
    // No hay respuesta guardada (nunca se entregó) y el pendiente no se reprocesa.
    expect(messages.filter((m) => m.direction === 'outbound')).toHaveLength(0)
    expect(byId(messages, pending).processed_at).toEqual(now)

    const chat = await readChat(s.tenantId, chatId)
    expect(chat.paused_until).toEqual(new Date(now.getTime() + BOT_ERROR_PAUSE_MS))
    expect(chat.pause_reason).toBe('bot_error')

    expect(enqueueTenantOwnerNotification).toHaveBeenCalledTimes(1)
    expect(enqueueTenantOwnerNotification).toHaveBeenCalledWith(
      {
        tenantId: s.tenantId,
        templateName: 'staff_alert',
        triggerEvent: 'whatsapp.handoff',
        content: {
          title: 'WhatsApp: te necesitan en un chat',
          body: expect.any(String),
          url: '/settings/whatsapp',
        },
      },
      expect.anything(),
    )

    // Un nuevo job para el mismo chat (el rescate) no vuelve a llamar al modelo.
    vi.mocked(runAgent).mockClear()
    expect(await processWhatsappTurn({ tenantId: s.tenantId, chatId }, now)).toBe('nothing_pending')
    expect(runAgent).not.toHaveBeenCalled()
  })

  it('si el modelo falla: manda el texto de fallback, handed_off_on_error y pausa de 30 min', async () => {
    const s = await seed()
    const chatId = await addChat(s)
    const now = new Date()
    const pending = await seedMessage(s, chatId, {
      direction: 'inbound',
      body: 'hola',
      createdAt: ago(now, 5 * MINUTE_MS),
    })
    const modelError = new Error('modelo caído')
    vi.mocked(runAgent).mockRejectedValue(modelError)

    const outcome = await processWhatsappTurn({ tenantId: s.tenantId, chatId }, now)

    expect(outcome).toBe('handed_off_on_error')
    expect(captureException).toHaveBeenCalledWith(modelError)
    expect(sendWhatsappText).toHaveBeenCalledTimes(1)
    expect(sendWhatsappText).toHaveBeenCalledWith({
      phoneNumberId: s.phoneNumberId,
      to: s.phone,
      body: expect.stringContaining('no puedo responderte'),
    })

    const messages = await readMessages(s.tenantId, chatId)
    const fallback = messages.find((m) => m.direction === 'outbound')
    expect(fallback?.body).toContain('no puedo responderte')
    // El fallback no vino del modelo: sin tokens que contar.
    expect(fallback).toMatchObject({ input_tokens: null, cached_tokens: null, output_tokens: null })
    expect(byId(messages, pending).processed_at).toEqual(now)

    const chat = await readChat(s.tenantId, chatId)
    expect(chat.paused_until).toEqual(new Date(now.getTime() + BOT_ERROR_PAUSE_MS))
    expect(chat.pause_reason).toBe('bot_error')
    expect(enqueueTenantOwnerNotification).toHaveBeenCalledTimes(1)
  })

  // Si el modelo ya pasó el chat a humano (6 h, tool `pasar_a_humano`) y después el envío falla,
  // la pausa de 30 min de `bot_error` no puede acortarla: a la media hora el bot volvería a
  // contestar un chat que debía atender una persona. `pauseChatForHuman` usa GREATEST, como el eco.
  it('un pase a humano de 6 h no se acorta si el envío falla después', async () => {
    const s = await seed()
    const chatId = await addChat(s)
    const now = new Date()
    await seedMessage(s, chatId, {
      direction: 'inbound',
      body: 'está lloviendo, ¿se juega?',
      createdAt: ago(now, MINUTE_MS),
    })
    // El modelo llama a la tool REAL `pasar_a_humano` (pausa 6 h) y después Kapso no entrega.
    vi.mocked(runAgent).mockImplementationOnce(async ({ tools }) => {
      await tools
        .find((t) => t.definition.name === 'pasar_a_humano')!
        .run({
          motivo_corto: 'Consulta por lluvia',
          nombre_jugador: null,
          mensaje_al_jugador: 'Le aviso a alguien del complejo.',
        })
      return { ...agentResult('Le aviso a alguien del complejo.'), outcome: 'handoff' }
    })
    vi.mocked(sendWhatsappText).mockRejectedValue(new Error('Kapso respondió 500'))

    expect(await processWhatsappTurn({ tenantId: s.tenantId, chatId }, now)).toBe(
      'handed_off_on_error',
    )

    const chat = await readChat(s.tenantId, chatId)
    expect(chat.paused_until!.getTime()).toBeGreaterThanOrEqual(now.getTime() + 6 * HOUR_MS)
  })
})

describe('processWhatsappTurn — cortes sin llamar al modelo', () => {
  it('chat pausado: paused y marca el pendiente como procesado', async () => {
    const s = await seed()
    const chatId = await addChat(s)
    const now = new Date()
    const until = new Date(now.getTime() + HOUR_MS)
    await pauseChat(chatId, until, 'handoff_other')
    const pending = await seedMessage(s, chatId, {
      direction: 'inbound',
      body: 'hola',
      createdAt: ago(now, MINUTE_MS),
    })

    const outcome = await processWhatsappTurn({ tenantId: s.tenantId, chatId }, now)

    expect(outcome).toBe('paused')
    expect(runAgent).not.toHaveBeenCalled()
    expect(sendWhatsappText).not.toHaveBeenCalled()
    expect(byId(await readMessages(s.tenantId, chatId), pending).processed_at).toEqual(now)
    expect((await readChat(s.tenantId, chatId)).paused_until).toEqual(until)
  })

  it('pausa ya vencida: el bot vuelve a contestar', async () => {
    const s = await seed()
    const chatId = await addChat(s)
    const now = new Date()
    await pauseChat(chatId, ago(now, MINUTE_MS), 'owner_replied')
    await seedMessage(s, chatId, {
      direction: 'inbound',
      body: 'hola',
      createdAt: ago(now, 30_000),
    })

    expect(await processWhatsappTurn({ tenantId: s.tenantId, chatId }, now)).toBe('replied')
    expect(runAgent).toHaveBeenCalledTimes(1)
  })

  it('audio sin transcribir: contesta que no escucha audios, sin modelo y sin pausar el chat', async () => {
    const s = await seed()
    const chatId = await addChat(s)
    const now = new Date()
    const pending = await seedMessage(s, chatId, {
      direction: 'inbound',
      kind: 'audio',
      body: null,
      createdAt: ago(now, 30_000),
    })

    expect(await processWhatsappTurn({ tenantId: s.tenantId, chatId }, now)).toBe('replied')

    expect(runAgent).not.toHaveBeenCalled()
    expect(sendWhatsappText).toHaveBeenCalledTimes(1)
    expect(vi.mocked(sendWhatsappText).mock.calls[0]![0].body).toMatch(/no puedo escuchar audios/)
    expect(byId(await readMessages(s.tenantId, chatId), pending).processed_at).toEqual(now)
    expect((await readChat(s.tenantId, chatId)).paused_until).toBeNull()
  })

  it('audio sin transcribir junto a un texto: lo contesta el modelo', async () => {
    const s = await seed()
    const chatId = await addChat(s)
    const now = new Date()
    await seedMessage(s, chatId, {
      direction: 'inbound',
      kind: 'audio',
      body: null,
      createdAt: ago(now, 40_000),
    })
    await seedMessage(s, chatId, {
      direction: 'inbound',
      body: 'hay turno a las 21?',
      createdAt: ago(now, 30_000),
    })

    expect(await processWhatsappTurn({ tenantId: s.tenantId, chatId }, now)).toBe('replied')
    expect(runAgent).toHaveBeenCalledTimes(1)
  })

  it('audio sin texto de Kapso: lo transcribe Groq, lo contesta el modelo y queda guardado', async () => {
    const s = await seed()
    const chatId = await addChat(s)
    const now = new Date()
    const pending = await seedMessage(s, chatId, {
      direction: 'inbound',
      kind: 'audio',
      body: null,
      createdAt: ago(now, 30_000),
    })
    vi.mocked(isGroqConfigured).mockReturnValue(true)
    vi.mocked(fetchInboundAudio).mockResolvedValue({
      kind: 'file',
      audio: new Blob(['ogg'], { type: 'audio/ogg' }),
      filename: 'audio.ogg',
    })
    vi.mocked(transcribeAudio).mockResolvedValue('tenés turno hoy a las 21?')

    expect(await processWhatsappTurn({ tenantId: s.tenantId, chatId }, now)).toBe('replied')

    expect(vi.mocked(fetchInboundAudio).mock.calls[0]![0]).toMatchObject({
      phoneNumberId: s.phoneNumberId,
    })
    expect(runAgent).toHaveBeenCalledTimes(1)
    const { pendingUserItems } = vi.mocked(runAgent).mock.calls[0]![0]
    expect(JSON.stringify(pendingUserItems.at(-1))).toContain(
      'Audio transcripto]: tenés turno hoy a las 21?',
    )
    const saved = byId(await readMessages(s.tenantId, chatId), pending)
    expect(saved.body).toBe('tenés turno hoy a las 21?')
    expect(saved.processed_at).toEqual(now)
  })

  it('audio con transcripción tardía de Kapso: la usa sin pasar por Groq', async () => {
    const s = await seed()
    const chatId = await addChat(s)
    const now = new Date()
    await seedMessage(s, chatId, {
      direction: 'inbound',
      kind: 'audio',
      body: null,
      createdAt: ago(now, 30_000),
    })
    vi.mocked(isGroqConfigured).mockReturnValue(true)
    vi.mocked(fetchInboundAudio).mockResolvedValue({ kind: 'transcript', text: 'quiero reservar' })

    expect(await processWhatsappTurn({ tenantId: s.tenantId, chatId }, now)).toBe('replied')

    expect(transcribeAudio).not.toHaveBeenCalled()
    const { pendingUserItems } = vi.mocked(runAgent).mock.calls[0]![0]
    expect(JSON.stringify(pendingUserItems.at(-1))).toContain('quiero reservar')
  })

  it('si la transcripción de respaldo falla, contesta que no escucha audios como antes', async () => {
    const s = await seed()
    const chatId = await addChat(s)
    const now = new Date()
    const pending = await seedMessage(s, chatId, {
      direction: 'inbound',
      kind: 'audio',
      body: null,
      createdAt: ago(now, 30_000),
    })
    vi.mocked(isGroqConfigured).mockReturnValue(true)
    vi.mocked(fetchInboundAudio).mockRejectedValue(new Error('Kapso respondió 500'))

    expect(await processWhatsappTurn({ tenantId: s.tenantId, chatId }, now)).toBe('replied')

    expect(runAgent).not.toHaveBeenCalled()
    expect(vi.mocked(sendWhatsappText).mock.calls[0]![0].body).toMatch(/no puedo escuchar audios/)
    const saved = byId(await readMessages(s.tenantId, chatId), pending)
    expect(saved.body).toBeNull()
    expect((await readChat(s.tenantId, chatId)).paused_until).toBeNull()
  })

  it('audio que Groq oye como silencio: contesta que no escucha audios', async () => {
    const s = await seed()
    const chatId = await addChat(s)
    const now = new Date()
    await seedMessage(s, chatId, {
      direction: 'inbound',
      kind: 'audio',
      body: null,
      createdAt: ago(now, 30_000),
    })
    vi.mocked(isGroqConfigured).mockReturnValue(true)
    vi.mocked(fetchInboundAudio).mockResolvedValue({
      kind: 'file',
      audio: new Blob(['ogg'], { type: 'audio/ogg' }),
      filename: 'audio.ogg',
    })
    vi.mocked(transcribeAudio).mockResolvedValue(null)

    expect(await processWhatsappTurn({ tenantId: s.tenantId, chatId }, now)).toBe('replied')

    expect(runAgent).not.toHaveBeenCalled()
    expect(vi.mocked(sendWhatsappText).mock.calls[0]![0].body).toMatch(/no puedo escuchar audios/)
  })

  it('ráfaga de audios: transcribe solo los 3 más recientes', async () => {
    const s = await seed()
    const chatId = await addChat(s)
    const now = new Date()
    const ids: string[] = []
    for (let i = 5; i >= 1; i--) {
      ids.push(
        await seedMessage(s, chatId, {
          direction: 'inbound',
          kind: 'audio',
          body: null,
          createdAt: ago(now, i * 10_000),
        }),
      )
    }
    const waIds = await adminSql()<{ id: string; wa_message_id: string }[]>`
      SELECT id, wa_message_id FROM whatsapp_messages WHERE id = ANY(${ids})
    `
    const waIdOf = new Map(waIds.map((r) => [r.id, r.wa_message_id]))
    vi.mocked(isGroqConfigured).mockReturnValue(true)
    vi.mocked(fetchInboundAudio).mockResolvedValue({ kind: 'transcript', text: 'hola' })

    expect(await processWhatsappTurn({ tenantId: s.tenantId, chatId }, now)).toBe('replied')

    const fetched = vi.mocked(fetchInboundAudio).mock.calls.map((c) => c[0].waMessageId)
    expect(fetched.sort()).toEqual(
      ids
        .slice(-3)
        .map((id) => waIdOf.get(id)!)
        .sort(),
    )
    const rows = await readMessages(s.tenantId, chatId)
    expect(ids.map((id) => byId(rows, id).body)).toEqual([null, null, 'hola', 'hola', 'hola'])
  })

  it('sin pendientes: nothing_pending y no llama al modelo', async () => {
    const s = await seed()
    const chatId = await addChat(s)
    const now = new Date()
    await seedMessage(s, chatId, {
      direction: 'inbound',
      body: 'hola',
      createdAt: ago(now, 10 * MINUTE_MS),
      processedAt: ago(now, 9 * MINUTE_MS),
    })

    expect(await processWhatsappTurn({ tenantId: s.tenantId, chatId }, now)).toBe('nothing_pending')
    // Un chat que no existe (purgado entre el encolado y el turno) tampoco hace nada.
    expect(
      await processWhatsappTurn({ tenantId: s.tenantId, chatId: faker.string.uuid() }, now),
    ).toBe('nothing_pending')
    expect(runAgent).not.toHaveBeenCalled()
    expect(sendWhatsappText).not.toHaveBeenCalled()
  })

  it('conexión apagada al momento del turno: disabled y marca el pendiente como procesado', async () => {
    const s = await seed()
    const chatId = await addChat(s)
    const now = new Date()
    const pending = await seedMessage(s, chatId, {
      direction: 'inbound',
      body: 'hola',
      createdAt: ago(now, MINUTE_MS),
    })
    await setConnectionEnabled(s.tenantId, false)

    expect(await processWhatsappTurn({ tenantId: s.tenantId, chatId }, now)).toBe('disabled')
    expect(runAgent).not.toHaveBeenCalled()
    expect(sendWhatsappText).not.toHaveBeenCalled()
    expect(byId(await readMessages(s.tenantId, chatId), pending).processed_at).toEqual(now)
  })
})

describe('processWhatsappTurn — tope de respuestas por hora', () => {
  /** `count` salientes del bot repartidos desde `firstMinutesAgo` hacia atrás, de a un minuto. */
  async function seedReplies(
    s: Seed,
    chatId: string,
    now: Date,
    count: number,
    firstMinutesAgo: number,
  ) {
    for (let i = 0; i < count; i++) {
      await seedMessage(s, chatId, {
        direction: 'outbound',
        body: `respuesta ${i}`,
        createdAt: ago(now, (firstMinutesAgo + i) * MINUTE_MS),
      })
    }
  }

  it('con 30 salientes en la última hora: rate_limited, marca procesado y no llama al modelo', async () => {
    const s = await seed()
    const chatId = await addChat(s)
    const now = new Date()
    await seedReplies(s, chatId, now, 30, 1)
    const pending = await seedMessage(s, chatId, {
      direction: 'inbound',
      body: 'hola',
      createdAt: ago(now, 30_000),
    })

    const outcome = await processWhatsappTurn({ tenantId: s.tenantId, chatId }, now)

    expect(outcome).toBe('rate_limited')
    expect(runAgent).not.toHaveBeenCalled()
    expect(sendWhatsappText).not.toHaveBeenCalled()
    expect(byId(await readMessages(s.tenantId, chatId), pending).processed_at).toEqual(now)
  })

  it('con 29 salientes en la última hora: todavía contesta', async () => {
    const s = await seed()
    const chatId = await addChat(s)
    const now = new Date()
    await seedReplies(s, chatId, now, 29, 1)
    await seedMessage(s, chatId, {
      direction: 'inbound',
      body: 'hola',
      createdAt: ago(now, 30_000),
    })

    expect(await processWhatsappTurn({ tenantId: s.tenantId, chatId }, now)).toBe('replied')
    expect(runAgent).toHaveBeenCalledTimes(1)
  })

  it('30 salientes de hace más de una hora no cuentan para el tope', async () => {
    const s = await seed()
    const chatId = await addChat(s)
    const now = new Date()
    await seedReplies(s, chatId, now, 30, 61)
    await seedMessage(s, chatId, {
      direction: 'inbound',
      body: 'hola',
      createdAt: ago(now, 30_000),
    })

    expect(await processWhatsappTurn({ tenantId: s.tenantId, chatId }, now)).toBe('replied')
    expect(runAgent).toHaveBeenCalledTimes(1)
  })
})

// ─── P8: el bot se calla cuando el complejo no está al día ──────────────────

describe('el bot según el estado del complejo (TurnoGol Plus, P8)', () => {
  /**
   * Pone al complejo en `status`. Para `canceled` deja una suscripción con el
   * fin de período que se pida: es lo único que decide si todavía pagó el mes.
   */
  async function setTenantStatus(
    tenantId: string,
    status: string,
    periodEnd: Date | null = null,
  ): Promise<void> {
    const sql = adminSql()
    await sql`UPDATE tenants SET status = ${status}::tenant_status WHERE id = ${tenantId}`
    if (periodEnd) {
      const [plan] = await sql<{ id: string }[]>`
        SELECT id FROM plans WHERE is_active = true ORDER BY sort_order LIMIT 1
      `
      await sql`
        INSERT INTO tenant_subscriptions (
          tenant_id, plan_id, billing_cycle, billed_courts, status,
          current_period_start, current_period_end
        ) VALUES (
          ${tenantId}, ${plan!.id}, 'monthly', 1, 'canceled'::subscription_status,
          ${new Date(periodEnd.getTime() - 30 * 86_400_000)}, ${periodEnd}
        )
      `
    }
  }

  const SILENT = ['suspended', 'blocked', 'churned'] as const

  it.each(SILENT)('ingesta: en %s no guarda nada y cuenta el evento en botOff', async (status) => {
    const s = await seed()
    await setTenantStatus(s.tenantId, status)

    const res = await ingestWhatsappEvents([inboundEvent(s)], new Date())

    expect(res).toEqual({ chatsToProcess: [], unknownNumbers: 0, botOff: 1 })
    expect(await countRows(s.tenantId)).toEqual({ chats: 0, messages: 0 })
  })

  it.each(SILENT)(
    'turno: en %s no llama al modelo ni envía, y marca el pendiente',
    async (status) => {
      const s = await seed()
      const chatId = await addChat(s)
      const now = new Date()
      const pending = await seedMessage(s, chatId, {
        direction: 'inbound',
        body: 'hola',
        createdAt: ago(now, MINUTE_MS),
      })
      await setTenantStatus(s.tenantId, status)

      expect(await processWhatsappTurn({ tenantId: s.tenantId, chatId }, now)).toBe('disabled')
      expect(runAgent).not.toHaveBeenCalled()
      expect(sendWhatsappText).not.toHaveBeenCalled()
      expect(byId(await readMessages(s.tenantId, chatId), pending).processed_at).toEqual(now)
    },
  )

  it('canceled con el período VENCIDO también se calla (ingesta y turno)', async () => {
    const s = await seed()
    const chatId = await addChat(s)
    const now = new Date()
    await seedMessage(s, chatId, {
      direction: 'inbound',
      body: 'hola',
      createdAt: ago(now, MINUTE_MS),
    })
    await setTenantStatus(s.tenantId, 'canceled', ago(now, 24 * HOUR_MS))

    expect((await ingestWhatsappEvents([inboundEvent(s)], now)).botOff).toBe(1)
    expect(await processWhatsappTurn({ tenantId: s.tenantId, chatId }, now)).toBe('disabled')
    expect(runAgent).not.toHaveBeenCalled()
  })

  it('controles positivos: past_due y canceled con el período vigente SIGUEN contestando', async () => {
    const pastDue = await seed()
    await setTenantStatus(pastDue.tenantId, 'past_due')
    const resPastDue = await ingestWhatsappEvents([inboundEvent(pastDue)], new Date())
    expect(resPastDue.botOff).toBe(0)
    expect(resPastDue.chatsToProcess).toHaveLength(1)

    const canceled = await seed()
    const chatId = await addChat(canceled)
    const now = new Date()
    await seedMessage(canceled, chatId, {
      direction: 'inbound',
      body: 'hola',
      createdAt: ago(now, MINUTE_MS),
    })
    await setTenantStatus(canceled.tenantId, 'canceled', new Date(now.getTime() + 5 * 86_400_000))
    expect(await processWhatsappTurn({ tenantId: canceled.tenantId, chatId }, now)).toBe('replied')
    expect(runAgent).toHaveBeenCalledTimes(1)
  })
})

// ─── Alerta de derivación: cada complejo, a su teléfono ──────────────────────

describe('pasar_a_humano — la alerta por WhatsApp nunca cruza de complejo', () => {
  // La variable global que existía antes. Queda cargada a propósito: si el turno
  // volviera a leerla, estos tests se ponen rojos.
  const GLOBAL_PHONE = '+5491100000000'

  beforeEach(() => {
    vi.stubEnv('WHATSAPP_OWNER_ALERT_PHONE', GLOBAL_PHONE)
    vi.mocked(sendWhatsappTemplate).mockResolvedValue({ waMessageId: waId('alert') })
    // El modelo es lo único falso: corre la herramienta REAL que arma el turno.
    vi.mocked(runAgent).mockImplementation(async ({ tools }) => {
      await tools
        .find((t) => t.definition.name === 'pasar_a_humano')!
        .run({
          tipo: 'reclamo',
          motivo_corto: 'Quiere hablar con el encargado',
          nombre_jugador: 'Juan',
          mensaje_al_jugador: 'Lo chequeo con el encargado y te respondo por acá.',
        })
      return { ...agentResult('Lo chequeo y te respondo por acá.'), outcome: 'handoff' }
    })
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  async function handoffTurn(s: Seed): Promise<void> {
    const chatId = await addChat(s)
    const now = new Date()
    await seedMessage(s, chatId, {
      direction: 'inbound',
      body: 'quiero hablar con alguien',
      createdAt: ago(now, MINUTE_MS),
    })
    expect(await processWhatsappTurn({ tenantId: s.tenantId, chatId }, now)).toBe('handoff')
  }

  const setAlertPhone = (tenantId: string, phone: string) => adminSql()`
    UPDATE whatsapp_connections SET owner_alert_phone = ${phone} WHERE tenant_id = ${tenantId}
  `

  const alerts = () => vi.mocked(sendWhatsappTemplate).mock.calls.map(([params]) => params)

  it('dos complejos con teléfono: cada alerta sale solo al del propio complejo', async () => {
    const a = await seed()
    const b = await seed()
    await setAlertPhone(a.tenantId, '+5491111111111')
    await setAlertPhone(b.tenantId, '+5491122222222')

    await handoffTurn(a)
    await handoffTurn(b)

    expect(alerts().map((p) => [p.to, p.bodyParameters[0]])).toEqual([
      ['5491111111111', `Juan (+${a.phone})`],
      ['5491122222222', `Juan (+${b.phone})`],
    ])
  })

  it('el complejo sin teléfono no manda ningún WhatsApp: queda el mail, solo el suyo', async () => {
    const withPhone = await seed()
    const without = await seed()
    await setAlertPhone(withPhone.tenantId, '+5491111111111')
    vi.mocked(enqueueTenantOwnerNotification).mockClear()

    await handoffTurn(without)

    expect(sendWhatsappTemplate).not.toHaveBeenCalled()
    expect(
      vi.mocked(enqueueTenantOwnerNotification).mock.calls.map(([params]) => params.tenantId),
    ).toEqual([without.tenantId])
  })
})

// ─── mensajes cruzados ───────────────────────────────────────────────────────

describe('processWhatsappTurn — mensajes cruzados', () => {
  const DATE = addDays(artTodayStr(), 2)
  const SLOT = { cancha: 'Cancha 1', fecha: DATE, hora: '20:00' }
  const BOOK = { ...SLOT, nombre: 'Juan Pérez', confirmado_por_jugador: true }
  const CONFIRMED_AT_20 = [{ status: 'confirmed', time_start: '20:00:00' }]

  /** Complejo que toma reservas online sin seña, con 'Cancha 1' abierta de 08 a 23. */
  async function seedBookable(): Promise<Seed & { courtId: string }> {
    const s = await seed()
    const sql = adminSql()
    const hours = Object.fromEntries(DAY_KEYS.map((k) => [k, { open: '08:00', close: '23:00' }]))
    const settings = {
      requires_deposit: false,
      allow_online_booking: true,
      booking_advance_days: 6,
    }
    await sql`
      UPDATE tenants
      SET status = 'active', opening_hours = ${sql.json(hours)},
          settings = settings || ${sql.json(settings)}
      WHERE id = ${s.tenantId}
    `
    const rules = [{ days: [...DAY_KEYS], from: '00:00', to: '00:00', price: 800_000 }]
    const [court] = await sql<{ id: string }[]>`
      INSERT INTO courts (tenant_id, name, capacity, pricing, status)
      VALUES (${s.tenantId}, 'Cancha 1', 10, ${sql.json({ rules })}, 'online')
      RETURNING id
    `
    return { ...s, courtId: court!.id }
  }

  async function seedChatBooking(s: Seed & { courtId: string }, chatId: string): Promise<void> {
    const sql = adminSql()
    const id = await insertBooking(sql, {
      tenantId: s.tenantId,
      courtId: s.courtId,
      date: DATE,
      timeStart: '20:00',
      timeEnd: '21:00',
      status: 'confirmed',
    })
    await sql`
      UPDATE bookings SET whatsapp_chat_id = ${chatId}, guest_phone = ${s.phone} WHERE id = ${id}
    `
  }

  const readBookings = async (tenantId: string) => [
    ...(await adminSql()<{ status: string; time_start: string }[]>`
      SELECT status, time_start::text AS time_start FROM bookings
      WHERE tenant_id = ${tenantId} ORDER BY time_start
    `),
  ]

  const toolByName = (tools: BotTool[], name: string) =>
    tools.find((t) => t.definition.name === name)!

  const writeNow = (s: Seed, text: string) =>
    ingestWhatsappEvents([inboundEvent(s, { text })], new Date())

  const freshInbound = (s: Seed, chatId: string, body: string) =>
    seedMessage(s, chatId, { direction: 'inbound', body, createdAt: ago(new Date(), 10_000) })

  const turn = (s: Seed, chatId: string) =>
    processWhatsappTurn({ tenantId: s.tenantId, chatId }, new Date())

  it('si llega otro mensaje mientras piensa, no contesta y el turno siguiente lee los dos', async () => {
    const s = await seed()
    const chatId = await addChat(s)
    await freshInbound(s, chatId, 'hay turno mañana?')
    vi.mocked(runAgent).mockImplementationOnce(async () => {
      await writeNow(s, 'a las 20')
      return agentResult('¿A qué hora?')
    })

    expect(await turn(s, chatId)).toBe('superseded')
    expect(sendWhatsappText).not.toHaveBeenCalled()
    const messages = await readMessages(s.tenantId, chatId)
    expect(messages.map((m) => [m.direction, m.processed_at])).toEqual([
      ['inbound', null],
      ['inbound', null],
    ])

    expect(await turn(s, chatId)).toBe('replied')
    const seen = JSON.stringify(vi.mocked(runAgent).mock.calls[1]![0].pendingUserItems)
    expect(seen).toContain('hay turno mañana?')
    expect(seen).toContain('a las 20')
  })

  it('una corrección que llega antes de reservar frena la reserva; el turno siguiente sí reserva', async () => {
    const s = await seedBookable()
    const chatId = await addChat(s)
    await freshInbound(s, chatId, 'reservame a las 20, soy Juan Pérez')
    const outputs: string[] = []
    const reserve =
      (meanwhile?: string) =>
      async ({ tools }: Parameters<typeof runAgent>[0]): Promise<AgentResult> => {
        if (meanwhile) await writeNow(s, meanwhile)
        const res = await toolByName(tools, 'reservar').run(BOOK)
        outputs.push(res.output)
        return res.kind === 'superseded'
          ? { ...agentResult(''), outcome: 'superseded' }
          : agentResult('Reservado')
      }

    vi.mocked(runAgent).mockImplementationOnce(reserve('cancha 1 eh'))
    expect(await turn(s, chatId)).toBe('superseded')
    expect(await readBookings(s.tenantId)).toEqual([])
    expect(sendWhatsappText).not.toHaveBeenCalled()

    vi.mocked(runAgent).mockImplementationOnce(reserve())
    expect(await turn(s, chatId)).toBe('replied')
    expect(JSON.parse(outputs[1]!)).toMatchObject({ estado: 'confirmada' })
    expect(await readBookings(s.tenantId)).toEqual(CONFIRMED_AT_20)
  })

  it('si el turno ya reservó, contesta lo hecho pero no vuelve a escribir sin leer lo nuevo', async () => {
    const s = await seedBookable()
    const chatId = await addChat(s)
    await freshInbound(s, chatId, 'reservame a las 20 y a las 21, soy Juan Pérez')
    const outputs: string[] = []
    vi.mocked(runAgent).mockImplementationOnce(async ({ tools }) => {
      const reservar = toolByName(tools, 'reservar')
      outputs.push((await reservar.run(BOOK)).output)
      await writeNow(s, 'pará, la de las 21 no')
      outputs.push((await reservar.run({ ...BOOK, hora: '21:00' })).output)
      return agentResult('Reservé la de las 20')
    })

    expect(await turn(s, chatId)).toBe('replied')
    expect(JSON.parse(outputs[0]!)).toMatchObject({ estado: 'confirmada' })
    expect(JSON.parse(outputs[1]!)).toMatchObject({ error: 'llego_un_mensaje_nuevo' })
    expect(await readBookings(s.tenantId)).toEqual(CONFIRMED_AT_20)
    expect(sendWhatsappText).toHaveBeenCalledTimes(1)
    const messages = await readMessages(s.tenantId, chatId)
    expect(messages.find((m) => m.body === 'pará, la de las 21 no')!.processed_at).toBeNull()
  })

  it('si el jugador ya espera de más, no reserva con algo sin leer pero contesta', async () => {
    const s = await seedBookable()
    const chatId = await addChat(s)
    await seedMessage(s, chatId, {
      direction: 'inbound',
      body: 'reservame a las 20, soy Juan Pérez',
      createdAt: ago(new Date(), 5 * MINUTE_MS),
    })
    const outputs: string[] = []
    vi.mocked(runAgent).mockImplementationOnce(async ({ tools }) => {
      await writeNow(s, 'cancha 1 eh')
      outputs.push((await toolByName(tools, 'reservar').run(BOOK)).output)
      return agentResult('¿Sigo con esa?')
    })

    expect(await turn(s, chatId)).toBe('replied')
    expect(JSON.parse(outputs[0]!)).toMatchObject({ error: 'llego_un_mensaje_nuevo' })
    expect(await readBookings(s.tenantId)).toEqual([])
    expect(sendWhatsappText).toHaveBeenCalledTimes(1)
  })

  it.each(['handoff', 'handed_off_on_error'] as const)(
    'un turno que termina en %s avisa igual aunque haya entrado otro mensaje',
    async (expected) => {
      const s = await seed()
      const chatId = await addChat(s)
      await freshInbound(s, chatId, 'llueve, se juega?')
      vi.mocked(runAgent).mockImplementationOnce(async () => {
        await writeNow(s, 'hola?')
        if (expected === 'handed_off_on_error') throw new Error('modelo caído')
        return { ...agentResult('Le aviso al complejo.'), outcome: 'handoff' }
      })

      expect(await turn(s, chatId)).toBe(expected)
      expect(sendWhatsappText).toHaveBeenCalledTimes(1)
    },
  )

  it('con un mensaje a medio guardar, la reserva espera al webhook y no escribe', async () => {
    const s = await seedBookable()
    const chatId = await addChat(s)
    await freshInbound(s, chatId, 'reservame a las 20, soy Juan Pérez')
    let finishedBeforeCommit: boolean | undefined
    let kind: string | undefined
    vi.mocked(runAgent).mockImplementationOnce(async ({ tools }) => {
      let running: ReturnType<BotTool['run']> | undefined
      let finished = false
      await adminSql().begin(async (tx) => {
        // Como la ingesta: toca la fila del chat y guarda el entrante, todavía sin commit.
        await tx`UPDATE whatsapp_chats SET last_inbound_at = now() WHERE id = ${chatId}`
        await tx`
          INSERT INTO whatsapp_messages (tenant_id, chat_id, direction, wa_message_id, kind, body)
          VALUES (${s.tenantId}, ${chatId}, 'inbound', ${waId('late')}, 'text', 'pará')
        `
        running = toolByName(tools, 'reservar')
          .run(BOOK)
          .finally(() => (finished = true))
        await new Promise((resolve) => setTimeout(resolve, 500))
        finishedBeforeCommit = finished
      })
      kind = (await running!).kind
      return { ...agentResult(''), outcome: 'superseded' }
    })

    expect(await turn(s, chatId)).toBe('superseded')
    expect({ finishedBeforeCommit, kind }).toEqual({
      finishedBeforeCommit: false,
      kind: 'superseded',
    })
    expect(await readBookings(s.tenantId)).toEqual([])
  })

  it('con un mensaje sin leer, ni cancelar ni reprogramar tocan la reserva', async () => {
    const s = await seedBookable()
    const chatId = await addChat(s)
    await seedChatBooking(s, chatId)
    await freshInbound(s, chatId, 'cancelá')
    const kinds: string[] = []
    vi.mocked(runAgent).mockImplementationOnce(async ({ tools }) => {
      await writeNow(s, 'no, pará')
      kinds.push((await toolByName(tools, 'cancelar').run({ ...SLOT, confirmar: true })).kind)
      const move = await toolByName(tools, 'reprogramar').run({
        cancha_actual: 'Cancha 1',
        fecha_actual: DATE,
        hora_actual: '20:00',
        nueva_cancha: 'Cancha 1',
        nueva_fecha: DATE,
        nueva_hora: '21:00',
        confirmado_por_jugador: true,
      })
      kinds.push(move.kind)
      return { ...agentResult(''), outcome: 'superseded' }
    })

    expect(await turn(s, chatId)).toBe('superseded')
    expect(kinds).toEqual(['superseded', 'superseded'])
    expect(await readBookings(s.tenantId)).toEqual(CONFIRMED_AT_20)
  })

  // El caso del 05/11: el "sí" que no era un sí.
  it('un mensaje escrito antes de la pregunta no confirma la cancelación; uno posterior sí', async () => {
    const s = await seedBookable()
    const chatId = await addChat(s)
    await seedChatBooking(s, chatId)
    const outputs: string[] = []
    // Cada turno llama a `cancelar` con esos `confirmar` y devuelve la traza como el agente real.
    const cancel =
      (calls: boolean[], meanwhile?: string) =>
      async ({ tools }: Parameters<typeof runAgent>[0]): Promise<AgentResult> => {
        const items: NonNullable<AgentResult['trace']>['items'] = []
        for (const confirmar of calls) {
          const args = { ...SLOT, confirmar }
          const res = await toolByName(tools, 'cancelar').run(args)
          outputs.push(res.output)
          const call_id = `call_${outputs.length}`
          items.push(
            { type: 'function_call', call_id, name: 'cancelar', arguments: JSON.stringify(args) },
            { type: 'function_call_output', call_id, output: res.output },
          )
        }
        if (meanwhile) await writeNow(s, meanwhile)
        items.push({ role: 'assistant', content: '¿La cancelo?' })
        return agentResult('¿La cancelo?', { v: 1, provider: 'openai_responses', items })
      }

    // Turno 1: cuenta la consecuencia. El pendiente es viejo, así que la pregunta sale
    // aunque el jugador haya escrito otra cosa mientras tanto.
    await seedMessage(s, chatId, {
      direction: 'inbound',
      body: 'quiero cancelar',
      createdAt: ago(new Date(), 5 * MINUTE_MS),
    })
    vi.mocked(runAgent).mockImplementationOnce(cancel([false], 'la de las 20'))
    expect(await turn(s, chatId)).toBe('replied')

    // Turno 2: lee lo escrito antes de la pregunta, intenta ejecutar, rebota y repregunta.
    vi.mocked(runAgent).mockImplementationOnce(cancel([true, false]))
    expect(await turn(s, chatId)).toBe('replied')
    expect(JSON.stringify(vi.mocked(runAgent).mock.calls[1]![0].pendingUserItems)).toContain(
      'escrito antes de tu última respuesta',
    )
    expect(JSON.parse(outputs[1]!)).toMatchObject({ error: 'falta_confirmacion_del_jugador' })
    expect(await readBookings(s.tenantId)).toEqual(CONFIRMED_AT_20)

    // Turno 3: ahora sí contesta la pregunta.
    await writeNow(s, 'sí, cancelala')
    vi.mocked(runAgent).mockImplementationOnce(cancel([true]))
    expect(await turn(s, chatId)).toBe('replied')
    expect(JSON.parse(outputs[3]!)).toMatchObject({
      estado: 'cancelada',
      turnos_que_le_quedan_en_este_chat: [],
    })
    expect((await readBookings(s.tenantId))[0]!.status).toMatch(/^canceled_/)
  })
})
