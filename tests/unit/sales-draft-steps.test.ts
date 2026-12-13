import { describe, expect, it } from 'vitest'
import { SELLER_SALES_PATHS, SUPER_ADMIN_SALES_PATHS } from '@/modules/sales/draft-steps'

const ID = '11111111-1111-4111-8111-111111111111'
const BASE = `/super-admin/venta/${ID}`
const paths = SUPER_ADMIN_SALES_PATHS

describe('rutas de la carga del borrador', () => {
  it('cada paso cuelga del borrador con el mismo slug del alta', () => {
    expect(paths.draft(ID)).toBe(BASE)
    expect(paths.step(ID, 1)).toBe(`${BASE}/complejo`)
    expect(paths.step(ID, 2)).toBe(`${BASE}/canchas`)
    expect(paths.step(ID, 5)).toBe(`${BASE}/tu-complejo`)
    expect(paths.demo(ID)).toBe(`${BASE}/demo`)
  })

  it('después de un paso va al siguiente, y el último vuelve a la ficha (el resumen)', () => {
    expect(paths.afterStep(ID, 1, 1)).toBe(`${BASE}/canchas`)
    expect(paths.afterStep(ID, 4, 3)).toBe(`${BASE}/tu-complejo`)
    expect(paths.afterStep(ID, 5, 4)).toBe(BASE)
  })

  it('con todo cargado, corregir el nombre o los precios vuelve directo a la ficha', () => {
    expect(paths.afterStep(ID, 1, 5)).toBe(BASE)
    expect(paths.afterStep(ID, 4, 5)).toBe(BASE)
    // Canchas y horario no acortan: invalidan los precios.
    expect(paths.afterStep(ID, 2, 5)).toBe(`${BASE}/horarios`)
  })

  it('el vendedor tiene el mismo árbol colgado de /vendedor', () => {
    expect(SELLER_SALES_PATHS.base).toBe('/vendedor')
    expect(SELLER_SALES_PATHS.newDraft).toBe('/vendedor/nuevo')
    expect(SELLER_SALES_PATHS.step(ID, 2)).toBe(`/vendedor/${ID}/canchas`)
    expect(SELLER_SALES_PATHS.afterStep(ID, 5, 4)).toBe(`/vendedor/${ID}`)
  })
})
