import { describe, expect, it } from 'vitest'
import { leadDraftSchema, type LeadDraft } from '@/modules/leads/lead.schema'
import { firstIncompleteStep, nextStep, prevStep, stepSegment } from '@/modules/leads/lead-machine'
import { nightPreview } from '@/modules/leads/lead-night'
import {
  buildLeadWhatsappMessage,
  courtsLabel,
  hourLabel,
  scheduleLabel,
} from '@/modules/leads/lead-message'

const full: LeadDraft = {
  pain: 'siempre',
  courts: '3',
  formats: [7, 5],
  schedule: { openHour: 17, closeHour: 1 },
  name: 'La Bombonerita',
  nightSeen: true,
}

describe('la noche de ejemplo del complejo', () => {
  it('el cobro y la reserva caben en la única cancha y antes del cierre', () => {
    const night = nightPreview({ courts: '1', schedule: { openHour: 18, closeHour: 21 } })
    expect(night.hours).toEqual(['18:00', '19:00', '20:00'])
    expect(night.turn).toBe('20:00')
    expect(night.bookingCourt).toBe(1)
  })

  it('cruza la medianoche sin correr el turno a la madrugada ni incluir el cierre', () => {
    const night = nightPreview(full)
    expect(night.hours).toEqual(['19:00', '20:00', '21:00', '22:00', '23:00', '00:00'])
    expect(night.turn).toBe('21:00')
    expect(night.bookingCourt).toBe(2)
  })

  it('incluye todas las canchas de la muestra y conserva un turno visible al cerrar tarde', () => {
    const night = nightPreview({ courts: '8+', schedule: { openHour: 21, closeHour: 4 } })
    expect(night.courts).toBe(8)
    expect(night.hours).toContain(night.turn)
    expect(night.turn).toBe('22:00')
    expect(night.hours.at(-1)).toBe('03:00')
  })
})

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
