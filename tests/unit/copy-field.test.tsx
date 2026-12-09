// @vitest-environment happy-dom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CopyField } from '@/components/actions/copy-field'

afterEach(() => {
  vi.unstubAllGlobals()
})

function stubClipboard(writeText: (text: string) => Promise<void>) {
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
}

describe('CopyField', () => {
  it('muestra el link y copia el valor completo', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    stubClipboard(writeText)
    const onCopied = vi.fn()
    render(
      <CopyField
        value="https://turnogol.app/r/ABC"
        display="turnogol.app/r/ABC"
        onCopied={onCopied}
      />,
    )
    expect(screen.getByText('turnogol.app/r/ABC')).toBeTruthy()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copiar link' }))
    })
    expect(writeText).toHaveBeenCalledWith('https://turnogol.app/r/ABC')
    expect(onCopied).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Copiado' })).toBeTruthy()
  })

  it('si el navegador no deja copiar, lo dice', async () => {
    stubClipboard(vi.fn().mockRejectedValue(new Error('denied')))
    render(<CopyField value="x" />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copiar link' }))
    })
    expect(screen.getByRole('alert').textContent).toMatch(/copialo a mano/)
  })
})
