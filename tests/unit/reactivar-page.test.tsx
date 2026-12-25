// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

// ENS-20: /reactivar es el destino del recovery por UI del ciclo de dunning.
// Cubre las 5 ramas del contrato: sin sesión → /login; active/trialing →
// /dashboard; rol no-admin → mensaje sin botón; estado elegible → botón de
// reactivar (endpoint /api/billing/reactivate); deadline vencido → fallback
// de soporte sin botón.

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`)
  }),
  // Fix 2 (R2-4 residual): CancelSubscriptionSection ahora se renderiza acá
  // también (misma necesidad que facturacion-page.test.tsx) — usa useRouter
  // para refrescar tras cancelar.
  useRouter: () => ({ refresh: vi.fn() }),
}))
vi.mock('@/modules/auth/auth.middleware', () => ({ extractAuthUser: vi.fn() }))
// AUD-01: la página ofrece "Cambiar de complejo" al staff multi-complejo.
vi.mock('@/modules/auth/auth.service', () => ({ resolveStaffTenants: vi.fn(async () => []) }))
vi.mock('@/modules/tenants/tenant.service', () => ({ getStaffTenant: vi.fn() }))
vi.mock('@/modules/staff/staff.service', () => ({ getStaffRole: vi.fn() }))
// El mail del dueño: la página ofrece reenviar el link si todavía no lo confirmó.
vi.mock('@/modules/auth/email-verification.service', () => ({
  getEmailVerificationState: vi.fn(async () => ({ email: 'dueno@test.local', verified: true })),
}))
vi.mock('@/app/(admin)/actions/email-verification', () => ({
  resendVerificationEmailAction: vi.fn(),
  changeUnverifiedEmailAction: vi.fn(),
}))
// listCourts (llamada desde ReactivarPage para defaultCourts) hace
// tx.select().from(courts).where(...).orderBy(...) — el tx fake tiene que
// implementar esa cadena, no un objeto vacío.
function fakeTenantTx() {
  return {
    select: vi.fn(() => ({
      from: vi.fn(() => ({
        where: vi.fn(() => ({
          orderBy: vi.fn(async () => []),
        })),
      })),
    })),
  }
}

vi.mock('@/shared/db/client', () => ({
  withTenantContext: vi.fn(async (_id: string, cb: (tx: unknown) => unknown) => cb(fakeTenantTx())),
  getDb: vi.fn(),
}))
// La página monta MpPayerEmailSection (migr. 078), un client component con
// useActionState/useFormStatus — ambos undefined en vitest si no se mockean
// (mismo patrón que horarios-forms.test.tsx). React 19: useActionState vive en
// 'react'; useFormStatus siguió en 'react-dom'.
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>()
  return {
    ...actual,
    useActionState: (_action: unknown, initial: unknown) => [initial, vi.fn(), false],
  }
})
vi.mock('react-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-dom')>()
  return {
    ...actual,
    useFormStatus: () => ({ pending: false }),
  }
})

vi.mock('@/modules/billing/billing.service', () => ({
  getSubscriptionState: vi.fn(),
  // Migr. 078: la página lee con qué cuenta de MercadoPago se paga.
  getBillingPayerEmail: vi.fn(async () => ({
    effective: 'a@b.com',
    override: null,
    ownerEmail: 'a@b.com',
  })),
}))

import ReactivarPage from '@/app/(public)/reactivar/page'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { getStaffTenant } from '@/modules/tenants/tenant.service'
import { getStaffRole } from '@/modules/staff/staff.service'
import { getDb } from '@/shared/db/client'
import { getSubscriptionState } from '@/modules/billing/billing.service'

const STAFF_USER = {
  type: 'staff',
  staffUserId: 'staff-1',
  tenantId: 't-1',
  id: 'auth-1',
  email: 'a@b.com',
}
// Precio lineal por cancha (migr. 090/091, decisión 2026-09-17): `loadCuotaPricing`
// lee estas tres columnas directo de `plans` — sin ellas `firstCuotaPricing`
// no las ve `null` (son `undefined`, no pasan el filtro) y arma un
// `PricingParams` con `undefined` que revienta el desglose en "$ NaN".
const PLANS = [
  {
    priceFirstCourtCents: 4_700_000,
    priceExtraCourtCents: 3_000_000,
    annualDiscountBps: 1000,
  },
]

function tenant(status: string) {
  return { id: 't-1', status, settings: {}, mpConnectedAt: null }
}

function sub(status: string, scheduledDeletionAt: Date | null = null) {
  return {
    tenantId: 't-1',
    status,
    planId: 'plan-predio',
    planSlug: 'predio',
    planName: 'Predio',
    billingCycle: 'monthly' as const,
    currentPeriodStart: new Date('2027-01-01'),
    currentPeriodEnd: new Date('2027-02-01'),
    mpSubscriptionId: 'mp-1',
    pendingPlanChange: null,
    pendingChangeAt: null,
    canceledAt: null,
    cancellationReason: null,
    scheduledDeletionAt,
    dunningStartedAt: null,
    lastPaymentFailedAt: null,
    lastPaymentAt: null,
    plus: { enabled: false, monthlyCents: 2_000_000, accessUntil: null, quote: null },
  }
}

function makeDbMock(rows: unknown[]) {
  const orderBy = vi.fn().mockResolvedValue(rows)
  const where = vi.fn().mockReturnValue({ orderBy })
  const from = vi.fn().mockReturnValue({ where })
  const select = vi.fn().mockReturnValue({ from })
  return { select } as unknown as ReturnType<typeof getDb>
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(extractAuthUser).mockResolvedValue(STAFF_USER as never)
  vi.mocked(getStaffRole).mockResolvedValue('admin')
  vi.mocked(getDb).mockReturnValue(makeDbMock(PLANS))
})

describe('/reactivar — guards de sesión y estado', () => {
  it('sin sesión staff → redirect a /login', async () => {
    vi.mocked(extractAuthUser).mockResolvedValue(null)
    await expect(ReactivarPage()).rejects.toThrow('REDIRECT:/login')
  })

  it('sin tenant → redirect a /login', async () => {
    vi.mocked(getStaffTenant).mockResolvedValue(null)
    await expect(ReactivarPage()).rejects.toThrow('REDIRECT:/login')
  })

  it('tenant active → redirect a /dashboard (nada que reactivar)', async () => {
    vi.mocked(getStaffTenant).mockResolvedValue(tenant('active') as never)
    await expect(ReactivarPage()).rejects.toThrow('REDIRECT:/dashboard')
  })

  it('tenant trialing → redirect a /dashboard', async () => {
    vi.mocked(getStaffTenant).mockResolvedValue(tenant('trialing') as never)
    await expect(ReactivarPage()).rejects.toThrow('REDIRECT:/dashboard')
  })
})

describe('/reactivar — baja en prueba con días por delante', () => {
  const daysFromNow = (n: number) => new Date(Date.now() + n * 86_400_000)

  async function renderCanceled(trialEndsAt: Date, lastPaymentAt: Date | null) {
    vi.mocked(extractAuthUser).mockResolvedValue(STAFF_USER as never)
    vi.mocked(getStaffTenant).mockResolvedValue({ ...tenant('canceled'), trialEndsAt } as never)
    vi.mocked(getStaffRole).mockResolvedValue('admin')
    vi.mocked(getDb).mockReturnValue(makeDbMock(PLANS))
    vi.mocked(getSubscriptionState).mockResolvedValue({
      ...sub('canceled'),
      lastPaymentAt,
    } as never)
    render(await ReactivarPage())
  }

  it('avisa que el primer cobro sale al terminar la prueba', async () => {
    await renderCanceled(daysFromNow(20), null)
    expect(screen.getByText(/el primer cobro sale recién el/)).toBeTruthy()
  })

  it.each([
    ['ya pagó alguna vez', 20, new Date('2026-11-01T12:00:00Z')],
    ['la prueba ya terminó', -1, null],
  ])('no lo promete si %s', async (_caso, days, lastPaymentAt) => {
    await renderCanceled(daysFromNow(days), lastPaymentAt)
    expect(screen.queryByText(/el primer cobro sale recién/)).toBeNull()
  })
})

describe('/reactivar — rol no-admin', () => {
  it('manager ve el mensaje "pedile al dueño", sin botón de reactivar', async () => {
    vi.mocked(getStaffTenant).mockResolvedValue(tenant('suspended') as never)
    vi.mocked(getStaffRole).mockResolvedValue('manager')
    vi.mocked(getSubscriptionState).mockResolvedValue(sub('suspended') as never)

    render(await ReactivarPage())

    expect(screen.getByText(/Pedile al dueño del complejo/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Reactivar ·/ })).toBeNull()
  })
})

describe('/reactivar — admin en estado elegible', () => {
  it('suspended por mora: muestra el botón de reactivar apuntando a /api/billing/reactivate', async () => {
    vi.mocked(getStaffTenant).mockResolvedValue(tenant('suspended') as never)
    vi.mocked(getSubscriptionState).mockResolvedValue({
      ...sub('suspended'),
      dunningStartedAt: new Date('2027-01-05'),
    } as never)

    render(await ReactivarPage())

    expect(screen.getByText('Tu cuenta está suspendida')).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Reactivar ·/ })).toBeTruthy()
  })

  // Decisión 2026-10-22: la prueba vencida queda en `suspended` sin
  // `dunning_started_at` (solo lectura). No es una mora: no se le habla de pago
  // fallido, se le dice que la prueba terminó y que active el plan.
  it('suspended por prueba vencida: habla de la prueba, no de la mora, y ofrece el botón', async () => {
    vi.mocked(getStaffTenant).mockResolvedValue(tenant('suspended') as never)
    vi.mocked(getSubscriptionState).mockResolvedValue(sub('suspended') as never)

    render(await ReactivarPage())

    expect(screen.getByText('Tu prueba terminó')).toBeTruthy()
    expect(screen.queryByText('Tu cuenta está suspendida')).toBeNull()
    expect(screen.getByRole('button', { name: /^Reactivar ·/ })).toBeTruthy()
  })

  it('con Plus prendido, el monto que muestra es el que cobra reactivate() (plan + Plus)', async () => {
    vi.mocked(getStaffTenant).mockResolvedValue(tenant('suspended') as never)
    vi.mocked(getSubscriptionState).mockResolvedValue({
      ...sub('suspended'),
      plus: { enabled: true, monthlyCents: 2_000_000, accessUntil: null, quote: null },
    } as never)

    render(await ReactivarPage())

    // 1 cancha: $47.000 del plan + $20.000 de Plus.
    expect(screen.getByRole('button', { name: /^Reactivar · .*67\.000/ })).toBeTruthy()
  })

  it('con Plus apagado no suma Plus aunque haya precio especial guardado', async () => {
    vi.mocked(getStaffTenant).mockResolvedValue(tenant('suspended') as never)
    vi.mocked(getSubscriptionState).mockResolvedValue({
      ...sub('suspended'),
      plus: { enabled: false, monthlyCents: 1_500_000, accessUntil: null, quote: null },
    } as never)

    render(await ReactivarPage())

    expect(screen.getByRole('button', { name: /^Reactivar · .*47\.000/ })).toBeTruthy()
  })

  it('blocked: muestra el botón de reactivar', async () => {
    vi.mocked(getStaffTenant).mockResolvedValue(tenant('blocked') as never)
    vi.mocked(getSubscriptionState).mockResolvedValue(sub('blocked') as never)

    render(await ReactivarPage())

    expect(screen.getByText('Tu cuenta está bloqueada')).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Reactivar ·/ })).toBeTruthy()
  })

  it('churned con deadline futuro: muestra la fecha límite y el botón', async () => {
    vi.mocked(getStaffTenant).mockResolvedValue(tenant('churned') as never)
    const future = new Date(Date.now() + 5 * 86_400_000)
    vi.mocked(getSubscriptionState).mockResolvedValue(sub('churned', future) as never)

    render(await ReactivarPage())

    expect(screen.getByText(/Tenés hasta el/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Reactivar ·/ })).toBeTruthy()
  })

  it('churned con deadline vencido: NO muestra el botón, muestra fallback de soporte', async () => {
    vi.mocked(getStaffTenant).mockResolvedValue(tenant('churned') as never)
    const past = new Date(Date.now() - 86_400_000)
    vi.mocked(getSubscriptionState).mockResolvedValue(sub('churned', past) as never)

    render(await ReactivarPage())

    expect(screen.getByText(/El plazo para reactivar venció/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Reactivar ·/ })).toBeNull()
    expect(screen.getByText('Contactar a soporte')).toBeTruthy()
  })
})

describe('/reactivar — past_due (pagar con otra tarjeta desde el primer rechazo)', () => {
  it('ofrece pagar con otra tarjeta y deja volver al panel', async () => {
    vi.mocked(getStaffTenant).mockResolvedValue(tenant('past_due') as never)
    vi.mocked(getSubscriptionState).mockResolvedValue(sub('past_due') as never)

    render(await ReactivarPage())

    expect(screen.getByText('No se pudo cobrar tu último pago')).toBeTruthy()
    // El plan nunca se desactivó: el botón dice "Pagar", no "Reactivar".
    expect(screen.getByRole('button', { name: /^Pagar ·/ })).toBeTruthy()
    expect(screen.getByText('Volver al panel')).toBeTruthy()
    expect(screen.queryByText('Contactar a soporte')).toBeNull()
  })
})

// Fix 2 (R2-4 residual): `/settings/facturacion` (donde vive el botón de baja
// normal, ENS-25) manda a todo `suspended` acá — sin esto, un dueño en mora no
// tenía NINGÚN camino de UI a la baja voluntaria (Res. 424/2020). `/reactivar`
// reutiliza `CancelSubscriptionSection` gateada por el mismo `CANCELABLE` que
// usa `/settings/facturacion`.
describe('/reactivar — sección de baja (Fix 2, R2-4 residual)', () => {
  it('suspended por mora: ve el botón de "Dar de baja" además del de reactivar', async () => {
    vi.mocked(getStaffTenant).mockResolvedValue(tenant('suspended') as never)
    vi.mocked(getSubscriptionState).mockResolvedValue({
      ...sub('suspended'),
      dunningStartedAt: new Date('2027-01-05'),
    } as never)

    render(await ReactivarPage())

    expect(screen.getByRole('button', { name: /^Reactivar ·/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Dar de baja' })).toBeTruthy()
  })

  // Decisión 2026-10-22: la prueba vencida queda en `suspended`, que está en
  // `CANCELABLE`. Igual que `trialing`, nunca eligió plan: la baja no se ofrece.
  it('suspended por prueba vencida: NO ve el botón de cancelar', async () => {
    vi.mocked(getStaffTenant).mockResolvedValue(tenant('suspended') as never)
    vi.mocked(getSubscriptionState).mockResolvedValue(sub('suspended') as never)

    render(await ReactivarPage())

    expect(screen.getByRole('button', { name: /^Reactivar ·/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Dar de baja' })).toBeNull()
  })

  it('blocked: NO ve el botón de cancelar (blocked no es una transición válida de cancel())', async () => {
    vi.mocked(getStaffTenant).mockResolvedValue(tenant('blocked') as never)
    vi.mocked(getSubscriptionState).mockResolvedValue(sub('blocked') as never)

    render(await ReactivarPage())

    expect(screen.getByRole('button', { name: /^Reactivar ·/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Dar de baja' })).toBeNull()
  })

  it('churned (deadline futuro): NO ve el botón de cancelar (mismo motivo que blocked)', async () => {
    vi.mocked(getStaffTenant).mockResolvedValue(tenant('churned') as never)
    const future = new Date(Date.now() + 5 * 86_400_000)
    vi.mocked(getSubscriptionState).mockResolvedValue(sub('churned', future) as never)

    render(await ReactivarPage())

    expect(screen.queryByRole('button', { name: 'Dar de baja' })).toBeNull()
  })

  it('past_due: ve el botón de cancelar (CANCELABLE lo incluye)', async () => {
    vi.mocked(getStaffTenant).mockResolvedValue(tenant('past_due') as never)
    vi.mocked(getSubscriptionState).mockResolvedValue(sub('past_due') as never)

    render(await ReactivarPage())

    expect(screen.getByText('Volver al panel')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Dar de baja' })).toBeTruthy()
  })
})
