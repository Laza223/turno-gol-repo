// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { HorariosActionResult } from '@/app/(admin)/settings/horarios/actions'

// RemoveClosedDateForm usa useRouter() para refrescar tras el Deshacer (§6.2 clase A).
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}))

// useActionState/useFormStatus son undefined en vitest: mock para testear la
// presentacion del feedback (#19).
//
// React 19: useFormState (react-dom) pasó a ser useActionState (react), así que
// el mock tiene que ir a 'react'. useFormStatus NO se movió: sigue en react-dom.
// Ojo: si esto se dejara sólo en react-dom, el mock dejaría de interceptar y el
// test seguiría en verde sin testear nada.
const formState = vi.fn()
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>()
  return {
    ...actual,
    useActionState: (_action: unknown, initial: unknown) => [
      formState() ?? initial,
      vi.fn(),
      false,
    ],
  }
})
// Un guardado sin nada que revisar se avisa con un toast (avisos, 2026-12-04).
const toastMock = vi.fn()
vi.mock('@/hooks/use-toast', () => ({ toast: (...args: unknown[]) => toastMock(...args) }))
vi.mock('react-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-dom')>()
  return {
    ...actual,
    useFormStatus: () => ({ pending: false }),
  }
})

import { AddClosedDateForm } from '@/app/(admin)/settings/horarios/AddClosedDateForm'
import HorariosPage from '@/app/(admin)/settings/horarios/page'
import { HorariosForm } from '@/app/(admin)/settings/horarios/HorariosForm'
import { RemoveClosedDateForm } from '@/app/(admin)/settings/horarios/RemoveClosedDateForm'
import { requireAdminStaff } from '@/modules/staff/guards'
import { listCourts } from '@/modules/courts/court.service'

// Regresión 05-horarios-mindate-utc: la page usaba el reloj UTC crudo del
// server para "hoy" en vez de artTodayStr(). Se mockea el guard compuesto que
// usa la page (D6 la migró a requireAdminStaff — auth+tenant+role+lockout en
// una sola llamada) y se deja el reloj real de '@/shared/dates/art' para
// ejercitar la conversión ART de verdad.
vi.mock('@/modules/staff/guards', () => ({ requireAdminStaff: vi.fn() }))
vi.mock('@/modules/courts/court.service', () => ({ listCourts: vi.fn(async () => []) }))
// La page importa ./actions (Server Actions) para pasarlas como prop — esas
// actions importan '@/shared/rate-limit/server-action' y '@/shared/db/client',
// que arrastran @sentry/nextjs y postgres reales. Mismo mock que usa el resto
// del repo (ver booking-charge-action.test.ts, facturacion-page.test.tsx) para
// no pagar ese costo/colgarse en un test que nunca invoca las actions.
vi.mock('@/shared/rate-limit/server-action', () => ({ adminRateLimited: vi.fn() }))
vi.mock('@/shared/db/client', () => ({
  withTenantContext: vi.fn(async (_id: string, cb: (tx: unknown) => unknown) => cb({})),
}))

afterEach(() => cleanup())

// Ya no hace falta un vi.mock de '.../horarios/actions' para evitar cargar
// drizzle/postgres al importar los componentes: las Server Actions entran por
// prop (ver ReservasPolicyForm.tsx).
const noopAction = vi.fn(async (): Promise<HorariosActionResult> => ({ success: true }))

describe('HorariosForms — feedback (#19)', () => {
  it('HorariosForm muestra el error que devuelve la action', () => {
    formState.mockReturnValue({ success: false, error: 'Formato HH:MM' })
    render(<HorariosForm hours={{}} action={noopAction} />)
    expect(screen.getByRole('alert').textContent).toContain('Formato HH:MM')
  })

  it('AddClosedDateForm muestra el error que devuelve la action', () => {
    formState.mockReturnValue({ success: false, error: 'Fecha inválida.' })
    render(<AddClosedDateForm minDate="2026-06-09" action={noopAction} />)
    expect(screen.getByRole('alert').textContent).toContain('Fecha inválida.')
  })

  it('RemoveClosedDateForm muestra el error que devuelve la action', () => {
    formState.mockReturnValue({ success: false, error: 'PIN requerido.' })
    render(<RemoveClosedDateForm date="2026-06-09" action={noopAction} />)
    expect(screen.getByRole('alert').textContent).toContain('PIN requerido.')
  })

  it('sin error no renderiza ninguna alerta', () => {
    formState.mockReturnValue({ success: true })
    render(<HorariosForm hours={{}} action={noopAction} />)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  // Auto-relleno de precios al cambiar el horario (decisión del dueño): el
  // dueño tiene que enterarse de que algo se completó solo, no descubrirlo
  // después con un jugador chocándose con un turno sin precio.
  it('avisa cuántos horarios se completaron solos cuando el cambio de horario dejó huecos', () => {
    formState.mockReturnValue({
      success: true,
      pricingFilled: { courts: 2, cells: 5 },
    })
    render(<HorariosForm hours={{}} action={noopAction} />)
    fireEvent.submit(screen.getByRole('button', { name: 'Guardar horarios' }).closest('form')!)
    expect(screen.getByRole('status').textContent).toMatch(
      /Completamos 5 horarios sin precio en 2 canchas/,
    )
  })

  // Un complejo abrió el domingo sin precio y el bot no pudo reservar (2026-10-24):
  // ese horario ya no se guarda. El form nombra el día y pide el precio de cada
  // cancha ahí mismo, con la tarifa de siempre a la vista.
  it('sin precio no guarda: nombra los días y pide el precio de cada cancha', () => {
    formState.mockReturnValue({
      success: false,
      error: 'Falta el precio de los días que abrís.',
      needsPrices: {
        days: ['sat', 'sun'],
        courts: [
          { id: 'c1', name: 'Cancha 1', suggestedCents: 8_400_000 },
          { id: 'c2', name: 'Cancha 2', suggestedCents: null },
        ],
      },
    })
    render(<HorariosForm hours={{}} action={noopAction} />)
    const alert = screen.getByRole('alert')
    expect(alert.textContent).toContain('Falta el precio del sábado y del domingo.')
    expect(alert.textContent).toContain('el horario todavía no se guardó')
    expect(screen.getByLabelText('Cancha 1')).toHaveValue('84.000')
    expect(screen.getByLabelText('Cancha 2')).toHaveValue('')
    expect(screen.getByLabelText('Cancha 2')).toBeRequired()
    expect(
      (document.querySelector('input[type="hidden"][name="price_c1"]') as HTMLInputElement).value,
    ).toBe('8400000')
    expect(screen.getByRole('button', { name: 'Guardar horarios y precios' })).toBeInTheDocument()
    // Un solo aviso: el error genérico no se repite debajo en rojo.
    expect(screen.getAllByRole('alert')).toHaveLength(1)
  })

  it('sin huecos que completar, el guardado se avisa con un toast que no menciona precios', () => {
    toastMock.mockClear()
    formState.mockReturnValue(undefined)
    const { rerender } = render(<HorariosForm hours={{}} action={noopAction} />)
    expect(toastMock).not.toHaveBeenCalled()
    // La action devolvió un resultado nuevo.
    formState.mockReturnValue({ success: true })
    rerender(<HorariosForm hours={{}} action={noopAction} />)
    expect(toastMock).toHaveBeenCalledWith({ title: 'Horarios guardados.', variant: 'success' })
    expect(screen.queryByRole('status')).toBeNull()
  })
})

describe('HorariosPage — minDate en ART (regresión 05-horarios-mindate-utc)', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('usa el día ART de hoy: no oculta el cierre de hoy ni adelanta el mínimo del form', async () => {
    // Timeout ampliado (default 10s): esta page importa ./actions, que arrastra
    // drizzle/postgres reales aunque estén mockeados los efectos — el cold
    // transform de ese grafo de módulos puede pasar el default en máquinas lentas.
    // 2026-06-13T01:30:00Z = 2026-06-12T22:30 ART (UTC-3): el reloj UTC crudo
    // ya cayó en el día calendario siguiente, pero en ART todavía es 06-12.
    // Solo se fakea `Date`: fakear setTimeout/MessageChannel también cuelga
    // el render de React (scheduler interno los usa y nunca los avanzamos).
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-06-13T01:30:00.000Z'))

    formState.mockReturnValue({ success: true })
    vi.mocked(requireAdminStaff).mockResolvedValue({
      user: { type: 'staff', staffUserId: 'staff-1' },
      tenant: {
        settings: {},
        openingHours: {},
        closedDates: ['2026-06-11', '2026-06-12', '2026-06-13'],
        closesNextDay: false,
      },
    } as never)

    render(await HorariosPage())

    // El cierre de HOY (ART 06-12) sigue en la lista — con el bug, minDate
    // caía en 06-13 y este filtro (`d >= minDate`) lo hacía desaparecer.
    // Formato corto (chip compacto, Cambio 3 rediseño horarios): "12 de jun de 2026".
    expect(screen.getByText(/12 de jun de 2026/)).toBeTruthy()
    // El cierre vencido (06-11, anterior a hoy ART) sigue filtrado de la lista.
    expect(screen.queryByText(/11 de jun de 2026/)).toBeNull()

    // "Agregar día cerrado" acepta hoy en ART, no un día adelantado por el
    // reloj UTC del server: el calendario del DatePicker deshabilita el día
    // anterior al mínimo (11) y deja habilitado el posterior (13).
    fireEvent.click(screen.getByLabelText('Agregar día cerrado'))
    const day11 = await screen.findByRole('button', { name: '11' })
    const day13 = screen.getByRole('button', { name: '13' })
    expect(day11).toBeDisabled()
    expect(day13).not.toBeDisabled()
  }, 20_000)
})

describe('HorariosPage — complejo que le armaron sin horario o sin precio', () => {
  const COURTS = [
    { id: 'c5', name: 'Cancha 1', format: 5, pricing: { rules: [] } },
    { id: 'c7', name: 'Cancha 2', format: 7, pricing: { rules: [] } },
  ]
  const abrir = async (settings: Record<string, unknown>) => {
    formState.mockReturnValue(undefined)
    vi.mocked(listCourts).mockResolvedValue(COURTS as never)
    vi.mocked(requireAdminStaff).mockResolvedValue({
      user: { type: 'staff', staffUserId: 'staff-1' },
      tenant: { id: 't1', settings, openingHours: {}, closedDates: [], closesNextDay: false },
    } as never)
    render(await HorariosPage())
  }

  it('lo que nadie dijo va vacío: ni horario ni precio de relleno', async () => {
    await abrir({ pending_setup: ['hours', 'prices'] })
    expect(screen.getByLabelText('Abre')).toHaveValue('')
    expect(screen.getByLabelText('Cierra')).toHaveValue('')
    expect(screen.getByLabelText('Cancha 1, de 5')).toHaveValue('')
    expect(screen.getByLabelText('Cancha 2, de 7')).toHaveValue('')
  }, 20_000)

  it('lo que el dueño ya había dicho va puesto', async () => {
    await abrir({
      pending_setup: ['prices'],
      onboarding_draft_hours: { openHour: 15, closeHour: 2 },
      onboarding_draft_prices: { '5': { dayPrice: 4_000_000 } },
    })
    expect(screen.getByLabelText('Abre')).toHaveValue('15:00')
    expect(screen.getByLabelText('Cierra')).toHaveValue('02:00')
    expect(screen.getByLabelText('Cancha 1, de 5')).toHaveValue('40.000')
    expect(screen.getByLabelText('Cancha 2, de 7')).toHaveValue('')
  }, 20_000)
})

describe('AddClosedDateForm — DatePicker (#19)', () => {
  it('el botón "Agregar" arranca deshabilitado y se habilita al elegir una fecha, que viaja en el FormData', async () => {
    formState.mockReturnValue({ success: true })
    render(<AddClosedDateForm minDate="2026-06-09" action={noopAction} />)

    const submit = screen.getByRole('button', { name: 'Agregar' })
    expect(submit).toBeDisabled()

    fireEvent.click(screen.getByLabelText('Agregar día cerrado'))
    const hoy = await screen.findByRole('button', { name: 'Hoy' })
    fireEvent.click(hoy)

    expect(submit).not.toBeDisabled()

    const form = submit.closest('form')!
    const hiddenInput = form.querySelector('input[name="date"]') as HTMLInputElement
    expect(hiddenInput.value).not.toBe('')
    expect(new FormData(form).get('date')).toBe(hiddenInput.value)
  })
})
