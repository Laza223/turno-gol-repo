// @vitest-environment happy-dom
import React from 'react'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { PhoneInput } from '@/components/ui/phone-input'
import { parsePhoneNumber, formatFullPhone, COUNTRIES } from '@/lib/phone'

afterEach(() => cleanup())

describe('PhoneInput & Helpers', () => {
  describe('parsePhoneNumber', () => {
    it('defaults to Argentina when input is empty or null', () => {
      const res1 = parsePhoneNumber(null)
      expect(res1.country.code).toBe('AR')
      expect(res1.nationalNumber).toBe('')

      const res2 = parsePhoneNumber('')
      expect(res2.country.code).toBe('AR')
      expect(res2.nationalNumber).toBe('')
    })

    it('parses international number with + prefix correctly', () => {
      const res1 = parsePhoneNumber('+598 99 123 456')
      expect(res1.country.code).toBe('UY')
      expect(res1.nationalNumber).toBe('99 123 456')

      const res2 = parsePhoneNumber('+55 11 98765-4321')
      expect(res2.country.code).toBe('BR')
      expect(res2.nationalNumber).toBe('11 98765-4321')
    })

    it('strips redundant leading 9 in AR numbers', () => {
      const res = parsePhoneNumber('+54 9 11 1234-5678')
      expect(res.country.code).toBe('AR')
      expect(res.nationalNumber).toBe('11 1234-5678')
    })

    it('parses national number without + as AR fallback', () => {
      const res = parsePhoneNumber('11 1234-5678')
      expect(res.country.code).toBe('AR')
      expect(res.nationalNumber).toBe('11 1234-5678')
    })
  })

  describe('formatFullPhone', () => {
    it('returns empty string if national number is empty', () => {
      expect(formatFullPhone(COUNTRIES[0], '')).toBe('')
    })

    it('combines dialCode and national number', () => {
      expect(formatFullPhone(COUNTRIES[0], '11 1234 5678')).toBe('+54 11 1234 5678')
    })
  })

  describe('PhoneInput Component', () => {
    it('renders with label and default Argentina flag', () => {
      render(<PhoneInput label="Teléfono de contacto" defaultValue="+54 11 1234 5678" />)
      expect(screen.getByText('Teléfono de contacto')).toBeTruthy()
      const button = screen.getByRole('button', { name: /Seleccionar código de país/i })
      expect(button.textContent).toContain('🇦🇷')
      expect(button.textContent).toContain('+54')
      expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('11 1234 5678')
    })

    it('opens dropdown and allows selecting a different country', () => {
      const handleChange = vi.fn()
      render(<PhoneInput defaultValue="11 1234 5678" onChange={handleChange} />)

      const countryBtn = screen.getByRole('button', { name: /Seleccionar código de país/i })
      fireEvent.click(countryBtn)

      // Dropdown should be open
      expect(screen.getByPlaceholderText('Buscar país o código...')).toBeTruthy()

      // Click Uruguay
      const uyOption = screen.getByText('Uruguay')
      fireEvent.click(uyOption)

      // Country should now be UY (+598)
      expect(countryBtn.textContent).toContain('🇺🇾')
      expect(countryBtn.textContent).toContain('+598')
      expect(handleChange).toHaveBeenCalledWith('+598 11 1234 5678')
    })

    it('filters countries when searching in dropdown', () => {
      render(<PhoneInput />)
      const countryBtn = screen.getByRole('button', { name: /Seleccionar código de país/i })
      fireEvent.click(countryBtn)

      const searchInput = screen.getByPlaceholderText('Buscar país o código...')
      fireEvent.change(searchInput, { target: { value: 'Brasil' } })

      expect(screen.getByText('Brasil')).toBeTruthy()
      expect(screen.queryByText('Uruguay')).toBeNull()
    })

    it('updates hidden input value for form submission', () => {
      const { container } = render(<PhoneInput name="phone" defaultValue="+54 11 9999 8888" />)
      const hiddenInput = container.querySelector(
        'input[type="hidden"][name="phone"]',
      ) as HTMLInputElement
      expect(hiddenInput).toBeTruthy()
      expect(hiddenInput.value).toBe('+54 11 9999 8888')
    })
  })
})

describe('PhoneInput — buscador de país', () => {
  const openPicker = () => {
    const onChange = vi.fn()
    render(<PhoneInput defaultValue="11 1234 5678" onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: /Seleccionar código de país/i }))
    return { onChange, search: screen.getByPlaceholderText('Buscar país o código...') }
  }

  it('encuentra un país sin importar los acentos ni las mayúsculas', () => {
    const { search } = openPicker()
    fireEvent.change(search, { target: { value: 'peru' } })
    expect(screen.getByText('Perú')).toBeTruthy()
    fireEvent.change(search, { target: { value: 'MEXICO' } })
    expect(screen.getByText('México')).toBeTruthy()
    expect(screen.queryByText('Perú')).toBeNull()
  })

  it('se elige con el teclado: flechas para moverse y Enter para elegir', () => {
    const { onChange, search } = openPicker()
    fireEvent.change(search, { target: { value: 'a' } })
    // Argentina es la primera de la lista filtrada: ↓ pasa a la siguiente y Enter la elige.
    const options = screen.getAllByRole('option')
    const second = options[1]!.textContent ?? ''
    fireEvent.keyDown(search, { key: 'ArrowDown' })
    fireEvent.keyDown(search, { key: 'Enter' })
    const full = onChange.mock.calls.at(-1)?.[0] as string
    const chosen = COUNTRIES.find((c) => second.includes(c.name))!
    expect(full.startsWith(chosen.dialCode + ' ')).toBe(true)
  })

  it('Enter en el buscador elige el país y no envía el formulario', () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault())
    render(
      <form onSubmit={onSubmit}>
        <PhoneInput defaultValue="11 1234 5678" />
      </form>,
    )
    fireEvent.click(screen.getByRole('button', { name: /Seleccionar código de país/i }))
    const search = screen.getByPlaceholderText('Buscar país o código...')
    fireEvent.change(search, { target: { value: 'uruguay' } })
    const notPrevented = fireEvent.keyDown(search, { key: 'Enter' })
    expect(notPrevented).toBe(false)
    expect(
      screen.getByRole('button', { name: /Seleccionar código de país/i }).textContent,
    ).toContain('+598')
  })

  it('el error se anuncia y queda asociado al campo', () => {
    render(<PhoneInput id="tel" error="El teléfono no es válido" />)
    expect(screen.getByRole('alert').textContent).toBe('El teléfono no es válido')
    const input = screen.getByRole('textbox')
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(input.getAttribute('aria-describedby')).toBe(screen.getByRole('alert').id)
  })
})
