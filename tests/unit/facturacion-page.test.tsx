// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'

// ENS-25: la sección de baja voluntaria (CancelSubscriptionSection) se cablea
// en /settings/facturacion, visible solo en estados cancelables.
//
// 2026-09-07: el "Sin plan elegido" de trialing que ENS-25 pedía no tocar se
// CAMBIÓ (autorizado por el dueño del producto) porque era un bug, no una
// decisión — todo tenant en trial ya tiene un plan_id real desde el alta, y
// ese copy le escondía al dueño que le iban a cobrar. Ahora se muestra el
// nombre real del plan calificado con "todavía no se cobra". Se deja este
// comentario en vez de borrar el rastro de ENS-25.

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`)
  }),
  useRouter: () => ({ refresh: vi.fn() }),
}))
// B10 — la page pasó de `extractAuthUser` + `getStaffTenant` a mano al guard
// `requireAdminStaff()`, que además lee el rol contra `tenant_staff_members`.
// Se mockea el guard y no las dos funciones de abajo: es lo que la page llama.
vi.mock('@/modules/staff/guards', () => ({ requireAdminStaff: vi.fn() }))
// El mail del dueño: la página ofrece reenviar el link si todavía no lo confirmó.
vi.mock('@/modules/auth/email-verification.service', () => ({
  getEmailVerificationState: vi.fn(async () => ({ email: 'dueno@test.local', verified: true })),
}))
vi.mock('@/app/(admin)/actions/email-verification', () => ({
  resendVerificationEmailAction: vi.fn(),
  changeUnverifiedEmailAction: vi.fn(),
}))
// listCourts (llamada desde FacturacionPage para defaultCourts) hace
// tx.select().from(courts).where(...).orderBy(...) — el tx fake tiene que
// implementar esa cadena, no un objeto vacío.
function fakeTx() {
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
  withTenantContext: vi.fn(async (_id: string, cb: (tx: unknown) => unknown) => cb(fakeTx())),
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
  // Precio lineal por cancha (migr. 090/091, decisión 2026-09-17): sin estos
  // tres campos `firstCuotaPricing` devuelve null y la página cae al estado
  // "Todavía no tenés una suscripción activa" aunque SÍ haya `sub` — por eso
  // no alcanza con `[]` como antes de la migración.
  listActivePlans: vi.fn(async () => [
    { priceFirstCourtCents: 4_700_000, priceExtraCourtCents: 3_000_000, annualDiscountBps: 1000 },
  ]),
  // docs/tecnico/testing-y-ci.md: historial de pagos SaaS. Sin este mock, `page.tsx` llama
  // `undefined(...)` — el `try/catch` de ahí lo traga en silencio y las
  // tests de este archivo pasarían igual sin haber tocado nunca la rama con
  // datos (hallazgo de la verificación adversarial, 2026-08-27).
  listInvoices: vi.fn(async () => []),
  // En prueba con preapproval, la página le pregunta a MP si es un débito
  // vivo o un checkout que nunca se pagó. Default: débito vivo (lo de siempre).
  isTrialCheckoutUnpaid: vi.fn(async () => false),
}))
// getBillingGateway() construye el gateway REAL de MP (SDK + circuit breaker).
// La page lo pasa a `listInvoices`, que acá está mockeado y nunca lo toca —
// alcanza con que no explote al llamarse.
vi.mock('@/modules/billing/billing.gateway', () => ({
  getBillingGateway: vi.fn(() => ({})),
}))

import FacturacionPage from '@/app/(admin)/settings/facturacion/page'
import { requireAdminStaff } from '@/modules/staff/guards'
import {
  getSubscriptionState,
  isTrialCheckoutUnpaid,
  listInvoices,
} from '@/modules/billing/billing.service'

const STAFF_USER = {
  type: 'staff',
  staffUserId: 'staff-1',
  tenantId: 't-1',
  id: 'auth-1',
  email: 'a@b.com',
}

// trialEndsAt (2026-10-07) se elige DISTINTA de currentPeriodEnd (2026-09-13,
// ver sub() abajo) a propósito: si un test llegara a leer la columna
// equivocada (tenant_subscriptions.current_period_end en vez de
// tenants.trial_ends_at) para "Fin de la prueba", la fecha mostrada no
// coincidiría y el assert lo detectaría.
const TRIAL_ENDS_AT = new Date('2026-10-07T12:00:00.000Z')

function tenant() {
  return { id: 't-1', mpConnectedAt: null, trialEndsAt: TRIAL_ENDS_AT }
}

function sub(status: string) {
  return {
    tenantId: 't-1',
    status,
    planId: 'plan-1',
    planSlug: 'predio',
    planName: 'Predio',
    billingCycle: 'monthly' as const,
    // Precio lineal por cancha (migr. 090): CuotaSection y el desglose de
    // sólo-lectura leen `billedCourts`/`pendingBilledCourts` directo de acá —
    // sin esto `buildPriceBreakdown` explota (INVALID_BILLED_COURTS, courts
    // indefinido no es un entero >= 1).
    billedCourts: 3,
    pendingBilledCourts: null as number | null,
    plus: { enabled: false, monthlyCents: 2_000_000, accessUntil: null, quote: null },
    currentPeriodStart: new Date('2026-08-13T12:00:00.000Z'),
    currentPeriodEnd: new Date('2026-09-13T12:00:00.000Z'),
    mpSubscriptionId: 'mp-1',
    pendingPlanChange: null,
    pendingChangeAt: null,
    canceledAt: null,
    cancellationReason: null,
    scheduledDeletionAt: null,
    dunningStartedAt: null,
    lastPaymentFailedAt: null,
    lastPaymentAt: null,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(requireAdminStaff).mockResolvedValue({
    user: STAFF_USER,
    tenant: tenant(),
  } as never)
})

describe('/settings/facturacion — CancelSubscriptionSection por estado', () => {
  // Desde el precio lineal por cancha (2026-09-17) la página ya no nombra un
  // plan — el "Predio · todavía no se cobra" de antes ahora es el estado de
  // `SUBSCRIPTION_STATUS_LABEL` calificado igual.
  it('trialing con débito: plan Completo en prueba, sin cobro, y la baja hasta el fin de la prueba', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-09-20T12:00:00.000Z') })
    onTestFinished(() => void vi.useRealTimers())
    vi.mocked(getSubscriptionState).mockResolvedValue(sub('trialing') as never)

    render(await FacturacionPage())

    expect(screen.getByRole('heading', { name: 'Plan Completo' })).toBeTruthy()
    expect(screen.getByText('En prueba')).toBeTruthy()
    expect(screen.getByText('Todavía no se cobra.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Dar de baja' })).toBeTruthy()
    // trial_ends_at, no current_period_end (13 de septiembre).
    expect(
      screen.getByText(
        /Seguís usando todo hasta el 7 de octubre de 2026, cuando termina la prueba/,
      ),
    ).toBeTruthy()
  })

  it('prueba vencida esperando el primer cobro: ofrece la baja sin prometer acceso', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-08T12:00:00.000Z') })
    onTestFinished(() => void vi.useRealTimers())
    vi.mocked(getSubscriptionState).mockResolvedValue(sub('trialing') as never)

    render(await FacturacionPage())

    expect(screen.getByRole('button', { name: 'Dar de baja' })).toBeTruthy()
    expect(screen.queryByText(/Seguís usando todo/)).toBeNull()
  })

  it('trialing sin débito: no ofrece la baja', async () => {
    vi.mocked(getSubscriptionState).mockResolvedValue({
      ...sub('trialing'),
      mpSubscriptionId: null,
    } as never)

    render(await FacturacionPage())

    expect(screen.queryByRole('button', { name: 'Dar de baja' })).toBeNull()
  })

  it('active: muestra el desglose de la cuota (CuotaSection) y el botón de cancelar suscripción', async () => {
    vi.mocked(getSubscriptionState).mockResolvedValue(sub('active') as never)

    render(await FacturacionPage())

    // `active` con suscripción ya cargada en MP es modo "manage": el CTA de
    // CuotaSection es "Guardar", no "Activar"/"Reactivar". Se scopea a la
    // section de CuotaSection porque "Guardar" también es el label del form
    // de MpPayerEmailSection, más abajo en la misma página.
    const cuotaHeading = screen.getByRole('heading', { name: 'Tu cuota' })
    const cuotaSection = cuotaHeading.closest('section') as HTMLElement
    expect(within(cuotaSection).getByRole('button', { name: 'Guardar' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Dar de baja' })).toBeTruthy()
  })

  it('active con Plus facturado: la cuota suma la fila del Asistente y aparece su sección', async () => {
    vi.mocked(getSubscriptionState).mockResolvedValue({
      ...sub('active'),
      plus: { enabled: true, monthlyCents: 2_000_000, accessUntil: null, quote: null },
    } as never)

    render(await FacturacionPage())

    expect(screen.getByText(/Incluido en tu cuota: .*20\.000 por mes/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Dar de baja el Asistente' })).toBeTruthy()
  })

  it('active sin Plus: no hay sección del Asistente ni fila en la cuota', async () => {
    vi.mocked(getSubscriptionState).mockResolvedValue(sub('active') as never)

    render(await FacturacionPage())

    expect(screen.queryByText(/Asistente de WhatsApp/)).toBeNull()
  })

  it('canceled: muestra el texto de baja + link a /reactivar, sin el botón', async () => {
    vi.mocked(getSubscriptionState).mockResolvedValue(sub('canceled') as never)

    render(await FacturacionPage())

    expect(screen.getByText(/Te diste de baja: seguís usando todo hasta el/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Dar de baja' })).toBeNull()
  })

  it('sin suscripción (sub null): no rompe, no muestra la sección de cancelar', async () => {
    vi.mocked(getSubscriptionState).mockRejectedValue(new Error('not found'))

    render(await FacturacionPage())

    expect(
      screen.getByText(/No pudimos leer tu suscripción\. Probá de nuevo en un rato/),
    ).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Dar de baja' })).toBeNull()
  })
})

describe('/settings/facturacion — historial de pagos (docs/tecnico/testing-y-ci.md)', () => {
  it('con cobros, renderiza la tabla con fecha/monto/estado', async () => {
    vi.mocked(getSubscriptionState).mockResolvedValue(sub('active') as never)
    vi.mocked(listInvoices).mockResolvedValue([
      {
        mpPaymentId: 'mp-pay-1',
        status: 'approved',
        amount: 8_500_000,
        date: new Date('2026-08-01T12:00:00.000Z'),
      },
    ] as never)

    render(await FacturacionPage())

    expect(screen.getByText('Historial de pagos')).toBeTruthy()
    expect(screen.getByText('Aprobado')).toBeTruthy()
    expect(screen.queryByText('Todavía no hay pagos registrados')).toBeNull()
  })

  it('sin cobros (o si MP falla), muestra el estado vacío en vez de romper', async () => {
    vi.mocked(getSubscriptionState).mockResolvedValue(sub('active') as never)
    vi.mocked(listInvoices).mockRejectedValue(new Error('MP down'))

    render(await FacturacionPage())

    expect(screen.getByText('Historial de pagos')).toBeTruthy()
    expect(screen.getByText('Todavía no hay pagos registrados')).toBeTruthy()
  })
})

describe('/settings/facturacion — fecha de fin de prueba (dos fechas distintas en la misma pantalla)', () => {
  it('trialing: "Fin de la prueba" sale de tenants.trial_ends_at, no de current_period_end', async () => {
    vi.mocked(getSubscriptionState).mockResolvedValue(sub('trialing') as never)

    render(await FacturacionPage())

    // TRIAL_ENDS_AT (7 de octubre) es la fecha correcta: la misma que
    // extendTrial mueve y la que ve el worker de expiración / super admin.
    expect(screen.getByText('7 de octubre de 2026')).toBeTruthy()
    // currentPeriodEnd del fixture sub() (13 de septiembre) es la fecha
    // vieja/incorrecta que mostraba el bug reportado — no debe aparecer acá.
    expect(screen.queryByText('13 de septiembre de 2026')).toBeNull()
  })

  it('active: "Próximo cobro" sigue saliendo de current_period_end (acá sí es la fecha correcta)', async () => {
    vi.mocked(getSubscriptionState).mockResolvedValue(sub('active') as never)

    render(await FacturacionPage())

    expect(screen.getByText('13 de septiembre de 2026')).toBeTruthy()
  })
})

describe('/settings/facturacion — aviso de suscripción de MercadoPago ya creada', () => {
  it('con mpSubscriptionId, avisa que ya hay una suscripción de MercadoPago creada', async () => {
    vi.mocked(getSubscriptionState).mockResolvedValue(sub('trialing') as never)

    render(await FacturacionPage())

    expect(
      screen.getByText(/Ya hay una suscripción de Mercado Pago creada para tu cuota/),
    ).toBeTruthy()
  })

  it('sin mpSubscriptionId, no muestra el aviso', async () => {
    vi.mocked(getSubscriptionState).mockResolvedValue({
      ...sub('trialing'),
      mpSubscriptionId: null,
    } as never)

    render(await FacturacionPage())

    expect(
      screen.queryByText(/Ya hay una suscripción de MercadoPago creada para este plan/),
    ).toBeNull()
  })
})

// Tener un preapproval guardado no es tener la tarjeta cargada. Caso real (prod,
// 2026-09-27): el dueño tocó "Activar plan", nunca pagó el checkout, y la pantalla lo
// trataba como suscripto: sin botón para pagar y con el aviso de "ya hay una
// suscripción creada". Así no tenía cómo cargar la tarjeta antes de que
// venciera la prueba.
describe('/settings/facturacion — checkout creado pero nunca pagado', () => {
  it('destaca el importe a pagar por año y aclara dónde se confirma el pago', async () => {
    vi.mocked(getSubscriptionState).mockResolvedValue(sub('trialing') as never)
    vi.mocked(isTrialCheckoutUnpaid).mockResolvedValueOnce(true)

    render(await FacturacionPage())
    fireEvent.click(screen.getByRole('radio', { name: /^Anual/ }))

    // El deslizable de Activar también dice "por año" en su segunda línea: el total es el de afuera.
    const total = screen.getAllByText('por año').find((el) => !el.closest('button'))
    expect(total?.parentElement?.textContent).toMatch(/1\.155\.600 por año/)
    expect(screen.getByText(/Equivale a .*96\.300 por mes/)).toBeTruthy()
    // Activar mueve plata: se desliza (rediseño de botones 2026-12-03) y dice el monto y el período.
    const activar = screen.getByRole('button', { name: /^Activar · .*1\.155\.600 por año$/ })
    // "Confirmás el pago en Mercado Pago." describe al botón, no queda suelto.
    const help = screen.getByText('Confirmás el pago en Mercado Pago.')
    expect(activar.getAttribute('aria-describedby')?.split(' ')).toContain(help.id)
  })

  it('en prueba con un checkout sin pagar: ofrece Activar y no dice que ya hay suscripción', async () => {
    vi.mocked(getSubscriptionState).mockResolvedValue(sub('trialing') as never)
    vi.mocked(isTrialCheckoutUnpaid).mockResolvedValueOnce(true)

    render(await FacturacionPage())

    const cuotaSection = screen
      .getByRole('heading', { name: 'Cuota al activar' })
      .closest('section')
    expect(
      within(cuotaSection as HTMLElement).getByRole('button', { name: /^Activar ·/ }),
    ).toBeTruthy()
    expect(screen.queryByText(/Ya hay una suscripción de MercadoPago creada/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Dar de baja' })).toBeNull()
    expect(vi.mocked(isTrialCheckoutUnpaid)).toHaveBeenCalledWith('t-1', 'mp-1', expect.anything())
  })

  it('en prueba con el débito ya cargado: sigue sin ofrecer Activar', async () => {
    vi.mocked(getSubscriptionState).mockResolvedValue(sub('trialing') as never)

    render(await FacturacionPage())

    expect(screen.queryByRole('button', { name: /^Activar ·/ })).toBeNull()
    expect(screen.getByText(/Ya hay una suscripción de Mercado Pago creada/)).toBeTruthy()
  })

  it('con la suscripción activa no le pregunta nada a MP', async () => {
    vi.mocked(getSubscriptionState).mockResolvedValue(sub('active') as never)

    render(await FacturacionPage())

    expect(vi.mocked(isTrialCheckoutUnpaid)).not.toHaveBeenCalled()
  })
})
