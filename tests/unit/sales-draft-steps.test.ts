import { describe, expect, it } from 'vitest'
import { draftPath, draftPathAfterStep, draftStepPath } from '@/modules/sales/draft-steps'

const ID = '11111111-1111-4111-8111-111111111111'
const BASE = `/super-admin/venta/${ID}`

describe('rutas de la carga del borrador', () => {
  it('cada paso cuelga del borrador con el mismo slug del alta', () => {
    expect(draftPath(ID)).toBe(BASE)
    expect(draftStepPath(ID, 1)).toBe(`${BASE}/complejo`)
    expect(draftStepPath(ID, 2)).toBe(`${BASE}/canchas`)
    expect(draftStepPath(ID, 5)).toBe(`${BASE}/tu-complejo`)
  })

  it('después de un paso va al siguiente, y el último vuelve a la ficha (el resumen)', () => {
    expect(draftPathAfterStep(ID, 1, 1)).toBe(`${BASE}/canchas`)
    expect(draftPathAfterStep(ID, 4, 3)).toBe(`${BASE}/tu-complejo`)
    expect(draftPathAfterStep(ID, 5, 4)).toBe(BASE)
  })

  it('con todo cargado, corregir el nombre o los precios vuelve directo a la ficha', () => {
    expect(draftPathAfterStep(ID, 1, 5)).toBe(BASE)
    expect(draftPathAfterStep(ID, 4, 5)).toBe(BASE)
    // Canchas y horario no acortan: invalidan los precios.
    expect(draftPathAfterStep(ID, 2, 5)).toBe(`${BASE}/horarios`)
  })
})
