// @vitest-environment happy-dom
//
// "Voy" y "Quiero sumarme" sin tarjeta: el botón fijo se toca estando abajo y, si sale bien, la
// pantalla cambia. Tiene que subir a la confirmación; con un error, quedarse donde está.
import { useState, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { RivalFormResult } from '@/app/(player)/rival/actions'
import { VoyPanel } from '@/app/(player)/rival/p/[code]/VoyPanel'
import { RequestPanel } from '@/app/(player)/rival/partido/[id]/RequestPanel'

const TOP = { top: 0, behavior: 'instant' }
const accept = async () => ({ success: true as const })
const realLocation = Object.getOwnPropertyDescriptor(window, 'location')
let scrollTo: MockInstance

/**
 * La URL se fija a mano: los archivos del mismo worker comparten el `window` y alguno lo deja con
 * `window.location` reemplazado, donde `history.pushState` ya no la mueve.
 */
function at(path: string) {
  Object.defineProperty(window, 'location', {
    value: new URL(path, 'http://localhost'),
    writable: true,
    configurable: true,
  })
}

beforeEach(() => {
  scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  scrollTo.mockRestore()
  if (realLocation) Object.defineProperty(window, 'location', realLocation)
  else Reflect.deleteProperty(window, 'location')
})

type Send = () => Promise<RivalFormResult>

const PANELS: [string, string, (send: Send) => ReactNode][] = [
  [
    'VoyPanel',
    'Voy',
    (send) => (
      <VoyPanel
        code="ABCDEFGHJK"
        welcome={null}
        autoJoin={false}
        openWelcome={false}
        intentParam="rival_intent"
        joinAction={send}
        acceptAndJoinAction={accept}
      />
    ),
  ],
  [
    'RequestPanel',
    'Quiero sumarme',
    (send) => (
      <RequestPanel
        matchId="11111111-1111-4111-8111-111111111111"
        label="Quiero sumarme"
        welcome={null}
        requestAction={send}
        acceptAndRequestAction={accept}
      />
    ),
  ],
]

/** El servidor vuelve a dibujar sin el panel: ya quedó adentro, o el partido cambió y no hay botón. */
function Screen({
  panel,
  result,
  refresh = result.success,
}: {
  panel: (send: Send) => ReactNode
  result: RivalFormResult
  refresh?: boolean
}) {
  const [gone, setGone] = useState(false)
  if (gone) return <p>Lo que sigue</p>
  return panel(async () => {
    if (refresh) setGone(true)
    return result
  })
}

const FAILED: RivalFormResult = { success: false, error: 'El partido ya está completo.' }

describe.each(PANELS)('%s sin tarjeta', (_name, label, panel) => {
  it('si sale bien, la pantalla sube', async () => {
    render(<Screen panel={panel} result={{ success: true }} />)
    fireEvent.click(screen.getByRole('button', { name: label }))
    expect(await screen.findByText('Lo que sigue')).toBeTruthy()
    expect(scrollTo).toHaveBeenCalledWith(TOP)
  })

  it('con un error que cambia la pantalla y se lleva el botón, también sube', async () => {
    render(<Screen panel={panel} result={FAILED} refresh />)
    fireEvent.click(screen.getByRole('button', { name: label }))
    expect(await screen.findByText('Lo que sigue')).toBeTruthy()
    expect(scrollTo).toHaveBeenCalledWith(TOP)
  })

  it('con un error se queda donde está, también al irse después a otro lado', async () => {
    const view = render(<Screen panel={panel} result={FAILED} />)
    fireEvent.click(screen.getByRole('button', { name: label }))
    expect(await screen.findByRole('alert')).toBeTruthy()
    view.unmount()
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('"Atrás" con el envío en curso: el scroll de la otra página no se toca', () => {
    at('/rival/partido')
    const view = render(<Screen panel={panel} result={FAILED} />)
    fireEvent.click(screen.getByRole('button', { name: label }))
    at('/terminos')
    view.unmount()
    expect(scrollTo).not.toHaveBeenCalled()
  })
})
