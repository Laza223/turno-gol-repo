// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { renderHook } from '@testing-library/react'
import {
  clearLeadDraft,
  patchLeadDraft,
  useLeadDraft,
} from '@/app/(experiencia)/para-complejos/armar/lead-draft-store'

const KEY = 'tg_lead_draft_v2'
const readDraft = () => renderHook(() => useLeadDraft()).result.current.draft

describe('de qué video llegó, en el borrador guardado', () => {
  // Vacío y no borrado: sin clave, el store cae a su respaldo en memoria, que pasa de un test a otro.
  beforeEach(() => localStorage.setItem(KEY, '{}'))

  it('queda guardado junto con lo que va cargando', () => {
    patchLeadDraft({ origin: 'ig' })
    patchLeadDraft({ courts: '3' })
    expect(JSON.parse(localStorage.getItem(KEY) ?? '{}')).toEqual({ origin: 'ig', courts: '3' })
    expect(readDraft()).toEqual({ origin: 'ig', courts: '3' })
  })

  it('empezar de nuevo borra lo cargado pero no de dónde vino', () => {
    patchLeadDraft({ origin: 'ig', courts: '3' })
    clearLeadDraft()
    expect(readDraft()).toEqual({ origin: 'ig' })
  })

  it('un origen guardado que no es Instagram se descarta', () => {
    localStorage.setItem(KEY, JSON.stringify({ origin: 'asado', courts: '3' }))
    expect(readDraft()).toEqual({ courts: '3' })
  })
})
