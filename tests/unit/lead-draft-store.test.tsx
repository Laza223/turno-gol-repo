// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { renderHook } from '@testing-library/react'
import {
  getLeadSessionToken,
  patchLeadDraft,
  useLeadDraft,
} from '@/app/(business)/_components/lead-draft-store'

const KEY = 'tg_lead_draft_v3'
const readDraft = () => renderHook(() => useLeadDraft()).result.current

describe('borrador del modal de WhatsApp y origen de Instagram', () => {
  beforeEach(() => localStorage.setItem(KEY, '{}'))

  it('guarda canchas, sistema, nombre y origen de Instagram juntos', () => {
    patchLeadDraft({ origin: 'ig' })
    patchLeadDraft({ courts: '3', currentSystem: 'cuaderno', complexName: 'La Esquina' })
    expect(JSON.parse(localStorage.getItem(KEY) ?? '{}')).toEqual({
      origin: 'ig',
      courts: '3',
      currentSystem: 'cuaderno',
      complexName: 'La Esquina',
    })
    expect(readDraft()).toEqual({
      origin: 'ig',
      courts: '3',
      currentSystem: 'cuaderno',
      complexName: 'La Esquina',
    })
  })

  it('descarta un origen o sistema guardado que no esté en la lista permitida', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({ origin: 'asado', courts: '3', currentSystem: 'inventado' }),
    )
    expect(readDraft()).toEqual({ courts: '3' })
  })

  it('genera y recuerda un token de sesión estable por navegador', () => {
    const first = getLeadSessionToken()
    const second = getLeadSessionToken()
    expect(first).toMatch(/^[a-zA-Z0-9_-]{24,128}$/)
    expect(second).toBe(first)
  })
})
