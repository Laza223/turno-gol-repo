import { describe, expect, it } from 'vitest'
import { leadDraftSchema, type LeadDraft } from '@/modules/leads/lead.schema'
import { firstIncompleteStep, nextStep, prevStep, stepSegment } from '@/modules/leads/lead-machine'
import {
  buildLeadWhatsappMessage,
  courtsLabel,
  hourLabel,
  priceLabel,
  scheduleLabel,
} from '@/modules/leads/lead-message'
import { courtCountListPricesCents } from '@/modules/billing/pricing'

const full: LeadDraft = {
  pain: 'siempre',
  courts: '3',
  formats: [7, 5],
  schedule: { openHour: 17, closeHour: 1 },
  name: 'La Bombonerita',
  nightSeen: true,
}

describe('mensaje de WhatsApp de la experiencia', () => {
  it('arma el mensaje completo en primera persona, con formatos ordenados', () => {
    expect(buildLeadWhatsappMessage(full)).toBe(
      'Hola, tengo el complejo La Bombonerita. Son 3 canchas de fútbol 5 y fútbol 7 y abrimos de las 17 a la 1 de la mañana. Quiero probar TurnoGol los 30 días gratis.',
    )
  })

  it('no nombra a nadie de TurnoGol ni usa separadores prohibidos', () => {
    const msg = buildLeadWhatsappMessage(full)
    expect(msg).not.toMatch(/Lazar|—|–|--/)
  })

  it('con el borrador vacío igual sale un mensaje que se entiende', () => {
    expect(buildLeadWhatsappMessage({})).toBe(
      'Hola, tengo un complejo de fútbol. Quiero probar TurnoGol los 30 días gratis.',
    )
  })

  it('sin formatos ni nombre igual dice canchas y horario', () => {
    expect(
      buildLeadWhatsappMessage({ courts: '3', schedule: { openHour: 17, closeHour: 1 } }),
    ).toBe(
      'Hola, tengo un complejo de fútbol. Son 3 canchas y abrimos de las 17 a la 1 de la mañana. Quiero probar TurnoGol los 30 días gratis.',
    )
  })

  it('con una sola cancha el mensaje va en singular', () => {
    expect(buildLeadWhatsappMessage({ courts: '1', formats: [5] })).toBe(
      'Hola, tengo un complejo de fútbol. Es 1 cancha de fútbol 5. Quiero probar TurnoGol los 30 días gratis.',
    )
  })

  it('singular, más de 7 y tres formatos', () => {
    expect(courtsLabel({ courts: '1', formats: [5] })).toBe('1 cancha de fútbol 5')
    expect(courtsLabel({ courts: '8+' })).toBe('más de 7 canchas')
    expect(courtsLabel({ courts: '4', formats: [11, 5, 7] })).toBe(
      '4 canchas de fútbol 5, fútbol 7 y fútbol 11',
    )
  })

  it('las horas se dicen como las dice un dueño', () => {
    expect(hourLabel(0)).toBe('medianoche')
    expect(hourLabel(1)).toBe('la 1 de la mañana')
    expect(hourLabel(2)).toBe('las 2 de la mañana')
    expect(hourLabel(23)).toBe('las 23')
    expect(scheduleLabel({ schedule: { openHour: 18, closeHour: 0 } })).toBe(
      'de las 18 a medianoche',
    )
  })
})

describe('precio del cierre', () => {
  const prices = courtCountListPricesCents()
  // formatArs separa el signo con un espacio duro.
  const label = (draft: LeadDraft) => priceLabel(draft, prices)?.replace(/\u00a0/g, ' ')

  it('dice el precio de la lista para las canchas que tocó', () => {
    expect(label({ courts: '1' })).toBe('Después de la prueba, $ 45.000 por mes por tu cancha.')
    expect(label({ courts: '3' })).toBe('Después de la prueba, $ 80.000 por mes por tus 3 canchas.')
    expect(label({ courts: '7' })).toBe(
      'Después de la prueba, $ 135.000 por mes por tus 7 canchas.',
    )
  })

  it('con más de 7 se cotiza y sin dato no inventa un número', () => {
    expect(label({ courts: '8+' })).toBe('Con más de 7 canchas, te pasamos el precio por WhatsApp.')
    expect(label({})).toBeUndefined()
    expect(priceLabel({ courts: '3' }, [])).toBeNull()
  })
})

describe('código de referido en el mensaje', () => {
  it('va al final cuando llegó recomendado, y no aparece si no', () => {
    expect(buildLeadWhatsappMessage({}, 'AH2K9MZP')).toBe(
      'Hola, tengo un complejo de fútbol. Quiero probar TurnoGol los 30 días gratis. Me recomendaron con el código AH2K9MZP.',
    )
    expect(buildLeadWhatsappMessage({}, undefined)).not.toContain('código')
  })
})

describe('pasos de la experiencia', () => {
  it('sin respuestas arranca por la entrada', () => {
    expect(firstIncompleteStep({})).toBe('entrada')
  })

  it('retoma en el primer dato que falta', () => {
    expect(firstIncompleteStep({ pain: 'siempre' })).toBe('canchas')
    expect(firstIncompleteStep({ courts: '3' })).toBe('horario')
    expect(firstIncompleteStep({ ...full, name: undefined, nightSeen: undefined })).toBe('nombre')
    expect(firstIncompleteStep({ ...full, nightSeen: undefined })).toBe('noche')
    expect(
      firstIncompleteStep({ ...full, name: undefined, nameSkipped: true, nightSeen: undefined }),
    ).toBe('noche')
    expect(firstIncompleteStep(full)).toBe('cierre')
  })

  it('avanza y retrocede sin salirse de los extremos', () => {
    expect(nextStep('entrada')).toBe('mensajes')
    expect(nextStep('canchas')).toBe('horario')
    expect(nextStep('cierre')).toBe('cierre')
    expect(prevStep('entrada')).toBe('entrada')
    expect(prevStep('noche')).toBe('nombre')
    expect(stepSegment('entrada')).toBe(0)
    expect(stepSegment('cierre')).toBe(4)
  })
})

describe('schema del borrador', () => {
  it('rechaza formatos fuera de fútbol 4 a 11, repetidos y horarios imposibles', () => {
    expect(leadDraftSchema.shape.formats.safeParse([3]).success).toBe(false)
    expect(leadDraftSchema.shape.formats.safeParse([5, 5]).success).toBe(false)
    expect(leadDraftSchema.shape.formats.safeParse([4, 11]).success).toBe(true)
    expect(leadDraftSchema.shape.schedule.safeParse({ openHour: 18, closeHour: 10 }).success).toBe(
      false,
    )
    expect(leadDraftSchema.shape.courts.safeParse('9').success).toBe(false)
    expect(leadDraftSchema.shape.name.safeParse(' a ').success).toBe(false)
  })
})
