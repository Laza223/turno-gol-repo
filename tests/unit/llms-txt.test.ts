import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  MAX_CATALOG_COURTS,
  PLUS_LIST_MONTHLY_CENTS,
  monthlyListAmount,
} from '@/modules/billing/pricing'
import { TRIAL_DAYS } from '@/shared/constants'

/**
 * `public/llms.txt` es lo que leen los asistentes de IA cuando describen a TurnoGol.
 * Es texto a mano, así que se queda viejo sin avisar: el plan del 31/10 lo dejó con
 * promesas que ya no eran ciertas. Este test lo ata a la lista que cobra el checkout.
 */
const text = readFileSync(path.join(process.cwd(), 'public/llms.txt'), 'utf8')

const pesos = (cents: number) => `$${(cents / 100).toLocaleString('es-AR')}`

describe('public/llms.txt', () => {
  it('el precio por cantidad de canchas es el que cobra el sistema', () => {
    const params = { priceFirstCourtCents: 0, priceExtraCourtCents: 0, byCourtCount: true as const }
    for (let courts = 1; courts <= MAX_CATALOG_COURTS; courts++) {
      const label = courts === 1 ? '1 cancha' : `${courts}`
      expect(text, `precio de ${courts} canchas`).toContain(
        `${label} ${pesos(monthlyListAmount(courts, params))}`,
      )
    }
    expect(text).toContain(`${MAX_CATALOG_COURTS + 1} canchas o más, a cotizar`)
  })

  it('el asistente de WhatsApp y la prueba dicen lo vigente', () => {
    expect(text).toContain(`Asistente de WhatsApp: ${pesos(PLUS_LIST_MONTHLY_CENTS)} por mes`)
    expect(text).toContain(`Prueba gratis de ${TRIAL_DAYS} días.`)
  })

  it('TurnoGol Cam figura como próximamente, sin precio ni fecha', () => {
    const cam = text.split('## Próximamente')[1]?.split('## Precio')[0] ?? ''
    expect(cam).toContain('TurnoGol Cam')
    expect(cam).toContain('Todavía no está a la venta')
    expect(cam).not.toMatch(/\$|20\d\d/)
  })

  it('no promete lo que no existe ni nombra competidores', () => {
    const lower = text.toLowerCase()
    for (const vetado of [
      'notificación',
      'push',
      'recordatorio',
      'torneo',
      'plan gratis',
      'sin permanencia',
      'tarjeta',
      'sin contratos',
      'cuando se quiera',
      'fútbol 5, 7 y 11',
      'atc',
      'turnito',
    ]) {
      expect(lower, `llms.txt no puede decir "${vetado}"`).not.toContain(vetado)
    }
  })
})
