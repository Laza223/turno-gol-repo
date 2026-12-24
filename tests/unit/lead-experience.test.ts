import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { LEAD_ORIGINS, leadDraftSchema, type LeadDraft } from '@/modules/leads/lead.schema'
import {
  firstIncompleteStep,
  markSeen,
  nextStep,
  prevStep,
  stepSegment,
} from '@/modules/leads/lead-machine'
import {
  buildLeadWhatsappMessage,
  buildOwnerShareMessage,
  courtsLabel,
  fixedLabel,
  hourLabel,
  openHours,
  parseLeadOrigin,
  parseSharedLead,
  priceLabel,
  scheduleLabel,
  sharedLeadSearch,
} from '@/modules/leads/lead-message'
import { courtCountListPricesCents } from '@/modules/billing/pricing'
import { GUIDE_LINES } from '@/app/(experiencia)/para-complejos/armar/guide-player'

const full: LeadDraft = {
  courts: '3',
  schedule: { openHour: 17, closeHour: 1 },
  fixed: { day: 2, hour: 21 },
  name: 'La Bombonerita',
  seen: ['perder', 'nico', 'rival', 'casa', 'dudas'],
}

describe('mensaje de WhatsApp de la experiencia', () => {
  it('arma el mensaje completo en primera persona, con el fijo y la pregunta del cuaderno', () => {
    expect(buildLeadWhatsappMessage(full)).toBe(
      'Hola, tengo el complejo La Bombonerita. Son 3 canchas y abrimos de las 17 a la 1 de la mañana. Quiero probar TurnoGol los 30 días gratis. Tengo fijos, por ejemplo los martes a las 21. ¿Les mando la foto del cuaderno?',
    )
  })

  it('suma la duda que abrió, dicha por el dueño', () => {
    expect(buildLeadWhatsappMessage({ courts: '2', doubt: 'acostumbran' })).toBe(
      'Hola, tengo un complejo de fútbol. Son 2 canchas. Quiero probar TurnoGol los 30 días gratis. Me quedó la duda de si mis clientes van a reservar por el link. ¿Les mando la foto del cuaderno?',
    )
  })

  it('no nombra a nadie de TurnoGol ni usa separadores prohibidos', () => {
    const msg = buildLeadWhatsappMessage({ ...full, doubt: 'encargado' })
    expect(msg).not.toMatch(/Lazar|—|–|--/)
  })

  it('con el borrador vacío igual sale un mensaje que se entiende', () => {
    expect(buildLeadWhatsappMessage({})).toBe(
      'Hola, tengo un complejo de fútbol. Quiero probar TurnoGol los 30 días gratis. ¿Les mando la foto del cuaderno?',
    )
  })

  it('con una sola cancha el mensaje va en singular', () => {
    expect(buildLeadWhatsappMessage({ courts: '1' })).toContain('Es 1 cancha.')
    expect(courtsLabel({ courts: '8+' })).toBe('más de 7 canchas')
  })

  it('las horas y los fijos se dicen como los dice un dueño', () => {
    expect(hourLabel(0)).toBe('medianoche')
    expect(hourLabel(1)).toBe('la 1 de la mañana')
    expect(hourLabel(2)).toBe('las 2 de la mañana')
    expect(hourLabel(23)).toBe('las 23')
    expect(hourLabel(25)).toBe('la 1 de la mañana')
    expect(scheduleLabel({ schedule: { openHour: 18, closeHour: 0 } })).toBe(
      'de las 18 a medianoche',
    )
    expect(fixedLabel({ day: 2, hour: 21 })).toBe('los martes a las 21')
    expect(fixedLabel({ day: 6, hour: 0 })).toBe('los sábados a medianoche')
    expect(fixedLabel({ day: 3, hour: 1 })).toBe('los miércoles a la 1 de la mañana')
  })

  it('las horas abiertas siguen pasada la medianoche sin cortar la noche', () => {
    expect(openHours({ openHour: 20, closeHour: 1 })).toEqual([20, 21, 22, 23, 24])
    expect(openHours({ openHour: 18, closeHour: 23 })).toEqual([18, 19, 20, 21, 22])
    expect(openHours({ openHour: 21, closeHour: 0 })).toEqual([21, 22, 23])
  })
})

describe('precio del cierre', () => {
  const prices = courtCountListPricesCents()
  // formatArs separa el signo con un espacio duro.
  const label = (draft: LeadDraft) => priceLabel(draft, prices)?.replace(/\u00a0/g, ' ')

  it('dice el precio de la lista para las canchas que tocó', () => {
    expect(label({ courts: '1' })).toBe('Después de la prueba, $ 45.000 por mes.')
    expect(label({ courts: '3' })).toBe(
      'Después de la prueba, $ 80.000 por mes por tus 3 canchas. Por cancha, menos de lo que sale un turno.',
    )
    expect(label({ courts: '7' })).toBe(
      'Después de la prueba, $ 135.000 por mes por tus 7 canchas. Por cancha, menos de lo que sale un turno.',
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
      'Hola, tengo un complejo de fútbol. Quiero probar TurnoGol los 30 días gratis. ¿Les mando la foto del cuaderno? Me recomendaron con el código AH2K9MZP.',
    )
    expect(buildLeadWhatsappMessage({}, undefined)).not.toContain('código')
  })
})

describe('de qué video llegó', () => {
  it('lee una palabra de la lista, escrita con mayúsculas, tilde o eñe', () => {
    expect(parseLeadOrigin('?o=asado')).toBe('asado')
    expect(parseLeadOrigin('?canchas=3&o=ASADO')).toBe('asado')
    expect(parseLeadOrigin(`?o=${encodeURIComponent('PÁDEL')}`)).toBe('padel')
    expect(parseLeadOrigin(`?o=${encodeURIComponent('Seña')}`)).toBe('sena')
  })

  it('ignora una palabra desconocida y la dirección sin origen', () => {
    for (const search of ['', '?canchas=3', '?o=', '?o=otra', '?o=toString', '?o=asado2']) {
      expect(parseLeadOrigin(search)).toBeUndefined()
    }
  })

  it('suma su frase al mensaje, antes de pedir la prueba', () => {
    expect(buildLeadWhatsappMessage({ ...full, origin: 'asado' })).toBe(
      'Hola, tengo el complejo La Bombonerita. Son 3 canchas y abrimos de las 17 a la 1 de la mañana. Vi el video del asado. Quiero probar TurnoGol los 30 días gratis. Tengo fijos, por ejemplo los martes a las 21. ¿Les mando la foto del cuaderno?',
    )
    expect(buildLeadWhatsappMessage(full)).not.toContain('video')
  })

  it('cada palabra tiene su propia frase', () => {
    const messages = LEAD_ORIGINS.map((origin) => buildLeadWhatsappMessage({ origin }))
    expect(new Set(messages).size).toBe(LEAD_ORIGINS.length)
    for (const msg of messages) expect(msg).toMatch(/ Vi el video [^.]+\. Quiero probar /)
  })

  it('viaja en el link que recibe el dueño, y sin origen el link queda igual', () => {
    const search = sharedLeadSearch({ ...full, origin: 'padel' })
    expect(search).toBe('?canchas=3&abre=17&cierra=1&dia=2&hora=21&o=padel')
    expect(parseLeadOrigin(search)).toBe('padel')
    expect(parseSharedLead(search)).toEqual(parseSharedLead(sharedLeadSearch(full)))
  })
})

describe('mandáselo al dueño', () => {
  it('el link lleva canchas, horario y fijo, y nunca el nombre', () => {
    const search = sharedLeadSearch(full)
    expect(search).toBe('?canchas=3&abre=17&cierra=1&dia=2&hora=21')
    expect(search).not.toContain('Bombonerita')
    expect(parseSharedLead(search)).toEqual({
      courts: '3',
      schedule: { openHour: 17, closeHour: 1 },
      fixed: { day: 2, hour: 21 },
    })
  })

  it('un link roto o incompleto no arma nada', () => {
    expect(parseSharedLead('')).toBeNull()
    expect(parseSharedLead('?canchas=3')).toBeNull()
    expect(parseSharedLead('?canchas=9&dia=2&hora=21')).toBeNull()
    expect(parseSharedLead('?canchas=3&dia=8&hora=21')).toBeNull()
    expect(parseSharedLead('?canchas=3&dia=2&hora=21.5')).toBeNull()
    // Sin horario válido igual se arma, con el horario de ejemplo.
    expect(parseSharedLead('?canchas=2&dia=2&hora=21&abre=22&cierra=10')).toEqual({
      courts: '2',
      fixed: { day: 2, hour: 21 },
    })
  })

  it('el mensaje dice el fijo y termina en el link', () => {
    const msg = buildOwnerShareMessage(full, 'https://x.test/para-complejos/armar?canchas=3')
    expect(msg).toContain('Ya está cargado el fijo de los martes a las 21.')
    expect(msg.endsWith('https://x.test/para-complejos/armar?canchas=3')).toBe(true)
    expect(msg).not.toContain('Bombonerita')
  })
})

describe('pasos de la experiencia', () => {
  it('sin nada hecho arranca por el mensaje de las 21:30', () => {
    expect(firstIncompleteStep({})).toBe('perder')
  })

  it('retoma en lo primero que falta', () => {
    expect(firstIncompleteStep({ seen: ['perder'] })).toBe('canchas')
    expect(firstIncompleteStep({ courts: '3' })).toBe('horario')
    expect(firstIncompleteStep({ ...full, schedule: undefined })).toBe('horario')
    expect(firstIncompleteStep({ ...full, fixed: undefined })).toBe('fijo')
    expect(firstIncompleteStep({ ...full, seen: ['perder'] })).toBe('nico')
    expect(firstIncompleteStep({ ...full, seen: ['perder', 'nico', 'rival'] })).toBe('casa')
    expect(firstIncompleteStep(full)).toBe('cierre')
  })

  it('avanza y retrocede sin salirse de los extremos', () => {
    expect(nextStep('perder')).toBe('canchas')
    expect(nextStep('fijo')).toBe('nico')
    expect(nextStep('cierre')).toBe('cierre')
    expect(prevStep('perder')).toBe('perder')
    expect(prevStep('nico')).toBe('fijo')
    expect(stepSegment('perder')).toBe(0)
    expect(stepSegment('cierre')).toBe(4)
  })

  it('marcar una escena vista no la repite', () => {
    expect(markSeen({ seen: ['perder'] }, 'perder')).toEqual(['perder'])
    expect(markSeen({}, 'nico')).toEqual(['nico'])
  })
})

describe('schema del borrador', () => {
  it('rechaza fijos, canchas, nombres y horarios imposibles', () => {
    const shape = leadDraftSchema.shape
    expect(shape.fixed.safeParse({ day: 7, hour: 21 }).success).toBe(false)
    expect(shape.fixed.safeParse({ day: 2, hour: 24 }).success).toBe(false)
    expect(shape.schedule.safeParse({ openHour: 18, closeHour: 10 }).success).toBe(false)
    expect(shape.courts.safeParse('9').success).toBe(false)
    expect(shape.name.safeParse(' a ').success).toBe(false)
    expect(shape.doubt.safeParse('otra').success).toBe(false)
    expect(shape.origin.safeParse('otra').success).toBe(false)
  })
})

describe('voz del personaje', () => {
  it('hay un audio por cada frase y no sobra ninguno', () => {
    const dir = join(process.cwd(), 'public', 'audios', 'guia')
    const files = readdirSync(dir)
      .filter((f) => f.endsWith('.mp3'))
      .map((f) => f.replace(/\.mp3$/, ''))
      .sort()
    expect(files).toEqual([...GUIDE_LINES].sort())
  })
})
