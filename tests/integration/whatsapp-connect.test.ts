import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { faker } from '@faker-js/faker'
import { closeSql } from '@/shared/db/client'
import { clearFeatureFlagCache } from '@/shared/feature-flags'
import {
  BOT_FEATURE_FLAG,
  getWhatsappPlusState,
  setWhatsappOwnerAlertPhone,
  registerWhatsappConnection,
  setWhatsappBotEnabled,
} from '@/modules/whatsapp-bot/whatsapp-bot.connection'
import { toWhatsappDigits } from '@/lib/whatsapp'
import { withTenantContext } from '@/shared/db/client'
import { adminSql } from '../helpers/admin-db'
import { createTestTenant, ensureRoles, type TestTenant } from '../helpers/tenant'

/**
 * Conexión del número desde Ajustes contra Postgres real (RLS, uniques, upsert).
 * Se mockea SOLO `@/lib/kapso/platform`: es el borde externo.
 */

const h = vi.hoisted(() => ({
  numbers: new Map<
    string,
    { customerId: string; displayPhoneNumber: string; businessAccountId: string }
  >(),
}))

vi.mock('@/lib/kapso/platform', () => ({
  KapsoPlatformError: class KapsoPlatformError extends Error {
    constructor(
      readonly status: number,
      message: string,
    ) {
      super(message)
    }
  },
  // El id del cliente de Kapso es derivado del tenant: así cada complejo "es dueño" de lo suyo.
  findKapsoCustomer: vi.fn(async (externalId: string) => ({ id: `cust-${externalId}` })),
  getKapsoPhoneNumber: vi.fn(async (phoneNumberId: string) => {
    const n = h.numbers.get(phoneNumberId)
    return n
      ? {
          phoneNumberId,
          businessAccountId: n.businessAccountId,
          customerId: n.customerId,
          displayPhoneNumber: n.displayPhoneNumber,
          isCoexistence: true,
        }
      : null
  }),
  ensureKapsoMessageWebhook: vi.fn(async () => undefined),
  findOrCreateKapsoCustomer: vi.fn(),
  createKapsoSetupLink: vi.fn(),
  listKapsoPhoneNumbers: vi.fn(),
}))

/** Quien conecta: `audit_logs.actor_id` es uuid sin FK. */
const ACTOR = faker.string.uuid()

async function connectedAudits(tenantId: string): Promise<{ actor_id: string }[]> {
  return adminSql()<{ actor_id: string }[]>`
    SELECT actor_id FROM audit_logs
    WHERE tenant_id = ${tenantId} AND action = 'whatsapp.connected'
  `
}

type Row = { phone_number_id: string; display_phone_number: string | null; enabled: boolean }

async function connectionOf(tenantId: string): Promise<Row | undefined> {
  const [row] = await adminSql()<Row[]>`
    SELECT phone_number_id, display_phone_number, enabled
    FROM whatsapp_connections WHERE tenant_id = ${tenantId}
  `
  return row
}

/** Alta del número en el "Kapso" de mentira, a nombre del complejo. */
function kapsoNumber(tenant: TestTenant, display = '+54 9 11 1111-1111'): string {
  const id = `pn-${faker.string.alphanumeric(12)}`
  h.numbers.set(id, {
    customerId: `cust-${tenant.id}`,
    displayPhoneNumber: display,
    businessAccountId: 'waba-1',
  })
  return id
}

beforeAll(async () => {
  await ensureRoles(adminSql())
}, 30_000)

afterAll(async () => {
  await closeSql()
})

beforeEach(() => {
  // CI corre integración solo con DATABASE_URL; `unstubEnvs` las limpia después de cada test.
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'http://localhost:3000')
  vi.stubEnv('KAPSO_WEBHOOK_SECRET', 'test-webhook-secret')
  h.numbers.clear()
  clearFeatureFlagCache()
})

describe('registerWhatsappConnection (Postgres real)', () => {
  it('crea la fila con el asistente apagado', async () => {
    const tenant = await createTestTenant(adminSql())
    const pn = kapsoNumber(tenant)

    expect(await registerWhatsappConnection(tenant, pn, ACTOR)).toEqual({ ok: true })
    expect(await connectionOf(tenant.id)).toEqual({
      phone_number_id: pn,
      display_phone_number: '+54 9 11 1111-1111',
      enabled: false,
    })
    // El audit va en la misma transacción que la fila.
    expect(await connectedAudits(tenant.id)).toEqual([{ actor_id: ACTOR }])
  })

  it('volver a conectar es idempotente, actualiza el número y respeta enabled', async () => {
    const tenant = await createTestTenant(adminSql())
    const first = kapsoNumber(tenant)
    await registerWhatsappConnection(tenant, first, ACTOR)
    await withTenantContext(tenant.id, (tx) => setWhatsappBotEnabled(tenant.id, true, tx))

    expect(await registerWhatsappConnection(tenant, first, ACTOR)).toEqual({ ok: true })
    const second = kapsoNumber(tenant, '+54 9 11 2222-2222')
    expect(await registerWhatsappConnection(tenant, second, ACTOR)).toEqual({ ok: true })

    const [{ count }] = await adminSql()<{ count: string }[]>`
      SELECT count(*)::text AS count FROM whatsapp_connections WHERE tenant_id = ${tenant.id}
    `
    expect(count).toBe('1')
    expect(await connectionOf(tenant.id)).toEqual({
      phone_number_id: second,
      display_phone_number: '+54 9 11 2222-2222',
      enabled: true,
    })
  })

  it('el mismo número en otro complejo es numero_de_otro_complejo', async () => {
    const a = await createTestTenant(adminSql())
    const b = await createTestTenant(adminSql())
    const pn = kapsoNumber(a)
    await registerWhatsappConnection(a, pn, ACTOR)
    // Kapso lo muestra también a nombre de B (caso de datos cruzados): la base es la red.
    h.numbers.set(pn, { ...h.numbers.get(pn)!, customerId: `cust-${b.id}` })

    expect(await registerWhatsappConnection(b, pn, ACTOR)).toEqual({
      ok: false,
      error: 'numero_de_otro_complejo',
    })
    expect(await connectionOf(b.id)).toBeUndefined()
    expect(await connectedAudits(b.id)).toEqual([])
  })
})

describe('setWhatsappOwnerAlertPhone (Postgres real)', () => {
  const phoneOf = async (tenantId: string) => {
    const [row] = await adminSql()<{ owner_alert_phone: string | null }[]>`
      SELECT owner_alert_phone FROM whatsapp_connections WHERE tenant_id = ${tenantId}
    `
    return row?.owner_alert_phone
  }

  async function connectedTenant() {
    const tenant = await createTestTenant(adminSql())
    await registerWhatsappConnection(tenant, kapsoNumber(tenant), ACTOR)
    return tenant
  }

  it('guarda con + solo en el complejo que lo carga, y el texto vacío lo borra', async () => {
    const a = await connectedTenant()
    const b = await connectedTenant()

    expect(await setWhatsappOwnerAlertPhone(a.id, '011 15 5555-4444', ACTOR)).toEqual({
      ok: true,
      phone: '+5491155554444',
    })
    expect(await phoneOf(a.id)).toBe('+5491155554444')
    expect(await phoneOf(b.id)).toBeNull()

    expect(await setWhatsappOwnerAlertPhone(a.id, '   ', ACTOR)).toEqual({ ok: true, phone: null })
    expect(await phoneOf(a.id)).toBeNull()
  })

  it('un número de otro país no se relee como argentino al volver a normalizarlo', async () => {
    const tenant = await connectedTenant()
    await setWhatsappOwnerAlertPhone(tenant.id, '+598 99 123 456', ACTOR)
    const stored = await phoneOf(tenant.id)
    expect(stored).toBe('+59899123456')
    expect(toWhatsappDigits(stored)).toBe('59899123456')
  })

  it.each([
    ['demasiado corto', '5555', 'telefono_invalido'],
    ['más de 15 dígitos', '+1 2345 6789 0123 4567', 'telefono_invalido'],
    ['texto', 'mi celu', 'telefono_invalido'],
    ['un celular argentino con un dígito de menos', '11 2345 678', 'telefono_invalido'],
    ['un número que empieza con + y 0', '+011 15 2345 6789', 'telefono_invalido'],
    ['un porteño con un + de más', '+11 2345 6789', 'telefono_invalido'],
    ['un porteño con 9 y un + de más', '+9 11 2345 6789', 'telefono_invalido'],
    ['el número del asistente', '11 1111-1111', 'numero_del_asistente'],
  ])('rechaza %s sin pisar el que estaba', async (_label, raw, error) => {
    const tenant = await connectedTenant()
    await setWhatsappOwnerAlertPhone(tenant.id, '11 5555-4444', ACTOR)

    expect(await setWhatsappOwnerAlertPhone(tenant.id, raw, ACTOR)).toEqual({ ok: false, error })
    expect(await phoneOf(tenant.id)).toBe('+5491155554444')
  })

  it('reconectar el asistente conserva el número de avisos, salvo que pase a ser ese', async () => {
    const tenant = await connectedTenant()
    await setWhatsappOwnerAlertPhone(tenant.id, '11 5555-4444', ACTOR)

    await registerWhatsappConnection(tenant, kapsoNumber(tenant, '+54 9 11 3333-3333'), ACTOR)
    expect(await phoneOf(tenant.id)).toBe('+5491155554444')

    await registerWhatsappConnection(tenant, kapsoNumber(tenant, '+54 9 11 5555-4444'), ACTOR)
    expect(await phoneOf(tenant.id)).toBeNull()
  })

  it('sin conexión devuelve sin_conexion', async () => {
    const tenant = await createTestTenant(adminSql())
    expect(await setWhatsappOwnerAlertPhone(tenant.id, '11 5555-4444', ACTOR)).toEqual({
      ok: false,
      error: 'sin_conexion',
    })
  })
})

describe('getWhatsappPlusState (Postgres real)', () => {
  it('distingue flag apagado, flag prendido sin conexión y con conexión', async () => {
    const tenant = await createTestTenant(adminSql())

    expect(await getWhatsappPlusState(tenant.id)).toBeNull()

    await adminSql()`
      INSERT INTO feature_flags (key, value, tenant_id)
      VALUES (${BOT_FEATURE_FLAG}, true, ${tenant.id})
    `
    clearFeatureFlagCache()
    expect(await getWhatsappPlusState(tenant.id)).toEqual({ connection: null })

    await registerWhatsappConnection(tenant, kapsoNumber(tenant), ACTOR)
    expect(await getWhatsappPlusState(tenant.id)).toEqual({
      connection: {
        displayPhoneNumber: '+54 9 11 1111-1111',
        connected: true,
        enabled: false,
        ownerAlertPhone: null,
      },
    })
  })
})
