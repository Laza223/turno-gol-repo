import { fireEvent, screen } from '@testing-library/react'

/**
 * Los desplegables del sistema (`SelectMenu`) son un menú de Radix con un botón de disparo, no un
 * `<select>`: no sirve `fireEvent.change` ni `selectOptions`. Se abre con el `pointerdown` que
 * Radix espera y se elige la opción por su nombre.
 */
export async function pickOption(trigger: HTMLElement, name: string | RegExp): Promise<void> {
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false })
  fireEvent.click(await screen.findByRole('menuitemradio', { name }))
}

/** Los nombres de las opciones que ofrece un `SelectMenu`, en orden (lo abre y lo vuelve a cerrar). */
export async function optionsOf(trigger: HTMLElement): Promise<string[]> {
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false })
  const items = await screen.findAllByRole('menuitemradio')
  const names = items.map((item) => item.textContent ?? '')
  fireEvent.keyDown(items[0]!, { key: 'Escape' })
  return names
}
