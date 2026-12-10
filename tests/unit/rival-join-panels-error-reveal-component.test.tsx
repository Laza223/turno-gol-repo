// @vitest-environment happy-dom
//
// "Voy" y "Quiero sumarme" se tocan en la barra fija, estando al fondo de la pantalla, y el error
// general sale mucho más arriba: tiene que traerse a la vista, directo y desde la tarjeta.
import { useState, type ReactNode } from 'react'
import type * as NextNavigation from 'next/navigation'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { RivalFormResult } from '@/app/(player)/rival/actions'
import { FormError } from '@/app/(player)/rival/FormError'
import { VoyPanel, type VoyWelcome } from '@/app/(player)/rival/p/[code]/VoyPanel'
import { RequestPanel } from '@/app/(player)/rival/partido/[id]/RequestPanel'
import { RIVAL_OFFLINE_MESSAGE } from '@/modules/rival/rival-copy'

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof NextNavigation>()),
  usePathname: () => '/rival/p/ABCDEFGHJK',
  useSearchParams: () => new URLSearchParams(),
}))

let scrollIntoView: MockInstance
let reducedMotion = false
/** Qué elemento se trajo a la vista en cada llamada, y cómo. */
let revealed: { text: string; options: unknown }[] = []

beforeEach(() => {
  revealed = []
  reducedMotion = false
  scrollIntoView = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(function (
    this: HTMLElement,
    options,
  ) {
    revealed.push({ text: this.textContent ?? '', options })
  })
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) => ({ matches: reducedMotion && query.includes('reduce') }) as MediaQueryList,
  )
})
afterEach(() => {
  cleanup()
  scrollIntoView.mockRestore()
  vi.restoreAllMocks()
})

type Send = () => Promise<RivalFormResult>

/** Solo falta el perfil: la tarjeta manda zona y posición, con el botón en la barra fija. */
const WELCOME: VoyWelcome = {
  firstName: 'Juan',
  position: 'any',
  zone: 'Luján',
  needs: { identity: false, name: false, profile: true, position: true },
}
const accept = async () => ({ success: true as const })

function voy(send: Send, welcome: VoyWelcome | null): ReactNode {
  return (
    <VoyPanel
      code="ABCDEFGHJK"
      welcome={welcome}
      autoJoin={false}
      openWelcome={welcome !== null}
      intentParam="rival_intent"
      joinAction={send}
      acceptAndJoinAction={send}
    />
  )
}

function request(send: Send, welcome: VoyWelcome | null): ReactNode {
  return (
    <RequestPanel
      matchId="11111111-1111-4111-8111-111111111111"
      label="Quiero sumarme"
      welcome={welcome}
      requestAction={send}
      acceptAndRequestAction={welcome ? send : accept}
    />
  )
}

const SESSION: RivalFormResult = {
  success: false,
  error: 'Ingresá a tu cuenta para seguir.',
  code: 'no_session',
}

const PANELS: [string, (send: Send) => ReactNode, () => void][] = [
  ['"Voy" directo', (send) => voy(send, null), () => tap('Voy')],
  ['"Voy" desde la tarjeta', (send) => voy(send, WELCOME), () => tap('Voy')],
  ['"Quiero sumarme" directo', (send) => request(send, null), () => tap('Quiero sumarme')],
  [
    '"Quiero sumarme" desde la tarjeta',
    (send) => request(send, WELCOME),
    // El primer toque abre la tarjeta; después el botón de la tarjeta tiene el mismo nombre.
    () => {
      if (!document.getElementById('rival-bienvenida')) tap('Quiero sumarme')
      tap('Quiero sumarme')
    },
  ],
]

function tap(name: string) {
  fireEvent.click(screen.getByRole('button', { name }))
}

/** Las veces que se trajo a la vista el bloque del error (la tarjeta también usa el scroll al abrirse). */
const errorReveals = (message: string) => revealed.filter((r) => r.text.startsWith(message))

describe.each(PANELS)('%s', (_name, panel, send) => {
  it('sin conexión: el error se trae al centro', async () => {
    render(
      panel(async () => {
        throw new TypeError('Failed to fetch')
      }),
    )
    send()
    await waitFor(() => expect(errorReveals(RIVAL_OFFLINE_MESSAGE)).toHaveLength(1))
    expect(errorReveals(RIVAL_OFFLINE_MESSAGE)[0]!.options).toEqual({
      block: 'center',
      behavior: 'smooth',
    })
  })

  it('con la sesión vencida viene a la vista con su "Ingresar", y vuelve en el reintento', async () => {
    const action = vi.fn(async () => ({ ...SESSION }))
    render(panel(action))
    send()
    await waitFor(() => expect(errorReveals('Ingresá a tu cuenta')).toHaveLength(1))
    expect(errorReveals('Ingresá a tu cuenta')[0]!.text).toContain('Ingresar')
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /^(Voy|Quiero sumarme)$/ })).toHaveProperty(
        'disabled',
        false,
      ),
    )
    send()
    await waitFor(() => expect(errorReveals('Ingresá a tu cuenta')).toHaveLength(2))
  })
})

/** El servidor ya guardó la bienvenida y recién ahí falló: la pantalla vuelve sin pedir la tarjeta. */
function SavedThenFailed({ panel }: { panel: typeof voy }) {
  const [welcome, setWelcome] = useState<VoyWelcome | null>(WELCOME)
  return panel(async () => {
    setWelcome(null)
    return { success: false, error: 'Ya tenés 5 pedidos pendientes.', code: 'rival_limit_requests' }
  }, welcome)
}

describe.each([
  ['"Voy"', voy, 'Voy'],
  ['"Quiero sumarme"', request, 'Quiero sumarme'],
] as const)('%s: la tarjeta se guarda y después no puede sumar', (_name, panel, label) => {
  it('el error no se pierde con la tarjeta: queda junto al botón, a la vista', async () => {
    render(<SavedThenFailed panel={panel} />)
    if (!document.getElementById('rival-bienvenida')) tap(label)
    tap(label)
    expect((await screen.findByRole('alert')).textContent).toBe('Ya tenés 5 pedidos pendientes.')
    expect(document.getElementById('rival-bienvenida')).toBeNull()
    expect(screen.getByRole('link', { name: 'Ver mis partidos' })).toBeTruthy()
    // El scroll sale de un `useEffect`, que React corre en una tarea aparte: el error puede estar
    // pintado y el scroll todavía no.
    await waitFor(() => expect(errorReveals('Ya tenés 5 pedidos')).not.toHaveLength(0))
  })
})

describe('el error a la vista', () => {
  it('con "reducir movimiento" va sin animación', async () => {
    reducedMotion = true
    render(voy(async () => ({ ...SESSION }), null))
    tap('Voy')
    await waitFor(() => expect(errorReveals('Ingresá a tu cuenta')).toHaveLength(1))
    expect(errorReveals('Ingresá a tu cuenta')[0]!.options).toEqual({
      block: 'center',
      behavior: 'auto',
    })
  })

  it('con un error de campo manda el campo, no el bloque del error', async () => {
    render(voy(async () => ({ success: false, error: 'Elegí tu zona', field: 'zone' }), WELCOME))
    tap('Voy')
    expect((await screen.findByRole('alert')).textContent).toBe('Elegí tu zona')
    await waitFor(() => expect(document.activeElement?.id).toBe('rival-zona'))
    // El único scroll con "center" es el del campo.
    expect(
      revealed.filter((r) => (r.options as ScrollIntoViewOptions).block === 'center'),
    ).toHaveLength(1)
    expect(errorReveals('Elegí tu zona')).toHaveLength(0)
  })

  it('sin `revealOn` (errores al lado de su botón) no mueve la pantalla', () => {
    render(<FormError error="No pudimos guardar." />)
    expect(revealed).toHaveLength(0)
  })
})
