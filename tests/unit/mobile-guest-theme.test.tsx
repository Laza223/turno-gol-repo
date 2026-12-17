// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, waitFor } from '@testing-library/react'
import ThemeProvider, { useMobileGuestTheme } from '@/components/theme/ThemeProvider'

function Portal({ guest }: { guest: boolean }) {
  useMobileGuestTheme(guest)
  return null
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.removeItem('theme')
  document.documentElement.classList.remove('light', 'dark')
  document.documentElement.style.colorScheme = ''
})

it.each([true, false])(
  'respeta el sistema solo para invitados en celular (mobile=%s)',
  async (mobile) => {
    localStorage.setItem('theme', 'dark')
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(width < 48rem)' && mobile,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
    const view = (guest: boolean) => (
      <ThemeProvider>
        <Portal guest={guest} />
      </ThemeProvider>
    )
    const { rerender } = render(view(true))
    const theme = () => document.documentElement.style.colorScheme
    await waitFor(() => expect(theme()).toBe(mobile ? 'light' : 'dark'))
    rerender(view(false))
    await waitFor(() => expect(theme()).toBe('dark'))
    rerender(view(true))
    await waitFor(() => expect(theme()).toBe(mobile ? 'light' : 'dark'))
    expect(localStorage.getItem('theme')).toBe('dark')
  },
)
