// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn() }))
vi.mock('@/app/(admin)/settings/use-success-toast', () => ({ useSuccessToast: vi.fn() }))

import { InviteStaffDialog } from '@/app/(admin)/settings/equipo/InviteStaffDialog'
import { MpPayerEmailSection } from '@/app/(admin)/settings/facturacion/MpPayerEmailSection'
import { TenantProfileForm } from '@/app/(admin)/settings/perfil/TenantProfileForm'

/**
 * React 19 resetea un `<form action={…}>` al terminar la action, también cuando el servidor la
 * rechaza: un campo no controlado vuelve a su `defaultValue`. Resultado: el error aparecía con el
 * formulario vacío (o con el dato de antes) y había que tipear todo de nuevo. En "Invitar al
 * equipo", además, el rol elegido volvía al de arranque y se reenviaba así sin que nadie lo notara.
 *
 * Estos tests mandan el form con una action que falla y miran que los campos sigan como estaban.
 */

afterEach(() => cleanup())

const submit = async (form: HTMLFormElement) => {
  await act(async () => {
    fireEvent.submit(form)
  })
}

describe('forms de Ajustes — el error del servidor no borra lo tipeado', () => {
  it('Invitar al equipo conserva nombre, apellido, mail y rol', async () => {
    const action = vi.fn(async () => ({
      success: false as const,
      error: 'Ese email ya es parte del equipo.',
    }))
    render(<InviteStaffDialog inviteAction={action} onClose={() => {}} />)

    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Tomás' } })
    fireEvent.change(screen.getByLabelText('Apellido'), { target: { value: 'Ibáñez' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'tomas@example.com' } })
    // El rol de arranque es Encargado: se elige el otro, el dueño.
    const radios = screen.getAllByRole('radio') as HTMLInputElement[]
    const chosen = radios.find((r) => !r.checked)!
    fireEvent.click(chosen)
    const chosenValue = chosen.value

    await submit(screen.getByLabelText('Nombre').closest('form')!)
    await waitFor(() => expect(action).toHaveBeenCalled())
    await screen.findByText(/ya es parte del equipo/i)

    expect((screen.getByLabelText('Nombre') as HTMLInputElement).value).toBe('Tomás')
    expect((screen.getByLabelText('Apellido') as HTMLInputElement).value).toBe('Ibáñez')
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe('tomas@example.com')
    const checked = (screen.getAllByRole('radio') as HTMLInputElement[]).find((r) => r.checked)
    expect(checked?.value).toBe(chosenValue)
  })

  it('Mercado Pago: el mail que se tipeó sigue en el campo si el servidor lo rechaza', async () => {
    const action = vi.fn(async () => ({
      success: false as const,
      error: 'Ese mail no parece válido.',
    }))
    render(
      <MpPayerEmailSection
        currentEmail="viejo@example.com"
        ownerEmail="dueno@example.com"
        action={action}
      />,
    )
    const field = screen.getByLabelText(/email de tu cuenta de mercado pago/i) as HTMLInputElement
    fireEvent.change(field, { target: { value: 'nuevo@example' } })

    await submit(field.closest('form')!)
    await waitFor(() => expect(action).toHaveBeenCalled())
    await screen.findByText(/no parece válido/i)

    expect(
      (screen.getByLabelText(/email de tu cuenta de mercado pago/i) as HTMLInputElement).value,
    ).toBe('nuevo@example')
  })

  it('Datos del complejo: el mail corregido sigue en el campo si el servidor lo rechaza', async () => {
    const action = vi.fn(async () => ({
      success: false as const,
      error: 'Ese email ya está en uso.',
    }))
    render(
      <TenantProfileForm
        currentPhone="+54 11 1234-5678"
        currentEmail="actual@example.com"
        currentWhatsapp={null}
        currentAddress=""
        currentCity=""
        currentProvince=""
        currentLatitude={null}
        currentLongitude={null}
        action={action}
      />,
    )
    const field = screen.getByLabelText('Email de contacto') as HTMLInputElement
    fireEvent.change(field, { target: { value: 'otro@example.com' } })

    await submit(field.closest('form')!)
    await waitFor(() => expect(action).toHaveBeenCalled())
    await screen.findByText(/ya está en uso/i)

    expect((screen.getByLabelText('Email de contacto') as HTMLInputElement).value).toBe(
      'otro@example.com',
    )
  })
})
