import { describe, expect, it } from 'vitest'
import { courtCountListPricesCents } from '@/modules/billing/pricing'
import {
  leadCapturePayloadSchema,
  leadDraftSchema,
  type LeadDraft,
} from '@/modules/leads/lead.schema'
import {
  buildLeadWhatsappMessage,
  buildOwnerShareMessage,
  courtsLabel,
  parseCourtBucket,
  parseLeadOrigin,
  priceSummaryLine,
} from '@/modules/leads/lead-message'

const prices = courtCountListPricesCents()

const full: LeadDraft = {
  courts: '3',
  currentSystem: 'cuaderno',
  complexName: 'La Esquina, Pilar',
}

describe('mensaje de WhatsApp del modal de pre-alta', () => {
  it('arma el mensaje nutrido en primera persona con canchas, sistema y precio confirmado', () => {
    expect(buildLeadWhatsappMessage(full, prices)).toBe(
      'Hola, tengo el complejo La Esquina, Pilar. Son 3 canchas y hoy llevo los turnos en cuaderno / papel. Vi que después de los 30 días gratis sale $80.000 por mes y quiero probarlo. ¿Qué datos les paso para que me lo armen?',
    )
  })

  it('suma la frase de Instagram cuando llegó con ?o=ig', () => {
    expect(buildLeadWhatsappMessage({ ...full, origin: 'ig' }, prices)).toBe(
      'Hola, tengo el complejo La Esquina, Pilar. Son 3 canchas y hoy llevo los turnos en cuaderno / papel. Los vi en Instagram. Vi que después de los 30 días gratis sale $80.000 por mes y quiero probarlo. ¿Qué datos les paso para que me lo armen?',
    )
    expect(buildLeadWhatsappMessage(full, prices)).not.toContain('Instagram')
  })

  it('con una cancha va en singular y con 8+ pide cotización sin inventar precio', () => {
    expect(buildLeadWhatsappMessage({ courts: '1', currentSystem: 'excel_whatsapp' }, prices)).toBe(
      'Hola, tengo un complejo de fútbol. Es 1 cancha y hoy llevo los turnos en Excel / WhatsApp. Vi que después de los 30 días gratis sale $45.000 por mes y quiero probarlo. ¿Qué datos les paso para que me lo armen?',
    )
    expect(buildLeadWhatsappMessage({ courts: '8+', currentSystem: 'otro_sistema' }, prices)).toBe(
      'Hola, tengo un complejo de fútbol. Son más de 7 canchas y hoy llevo los turnos en otro sistema. Quiero probar TurnoGol los 30 días gratis y consultar el precio para más de 7 canchas. ¿Qué datos les paso para que me lo armen?',
    )
    expect(courtsLabel('8+')).toBe('más de 7 canchas')
  })

  it('con el borrador vacío igual arma un mensaje claro y nunca nombra personas ni frases prohibidas', () => {
    const emptyMsg = buildLeadWhatsappMessage({}, prices)
    expect(emptyMsg).toBe(
      'Hola, tengo un complejo de fútbol. Quiero probar TurnoGol los 30 días gratis. ¿Qué datos les paso para que me lo armen?',
    )
    expect(emptyMsg).not.toMatch(/Lazar|sin tarjeta|sin compromiso|sin contratos|—|–|--/i)
  })

  it('agrega el código de referido al final cuando existe', () => {
    expect(buildLeadWhatsappMessage({}, prices, 'AH2K9MZP')).toBe(
      'Hola, tengo un complejo de fútbol. Quiero probar TurnoGol los 30 días gratis. ¿Qué datos les paso para que me lo armen? Me recomendaron con el código AH2K9MZP.',
    )
    expect(buildLeadWhatsappMessage({}, prices, undefined)).not.toContain('código')
  })
})

describe('línea de precio en el modal', () => {
  const line = (courts: LeadDraft['courts']) =>
    priceSummaryLine(courts, prices)?.replace(/\u00a0/g, ' ')

  it('usa el catálogo real y distingue 1 cancha, 2–7 y 8+', () => {
    expect(line('1')).toBe('30 días gratis · después $ 45.000 por mes (precio final).')
    expect(line('3')).toBe(
      '30 días gratis · después $ 80.000 por mes · por cancha, menos que un turno.',
    )
    expect(line('8+')).toBe('30 días gratis · te pasamos cotización por WhatsApp.')
    expect(line(undefined)).toBeUndefined()
  })
})

describe('origen Instagram, canchas en URL y reenvío al dueño', () => {
  it('lee ?o=ig sin importar mayúsculas e ignora cualquier otro valor', () => {
    expect(parseLeadOrigin('?o=ig')).toBe('ig')
    expect(parseLeadOrigin('?canchas=3&o=IG')).toBe('ig')
    for (const s of ['', '?o=', '?o=asado', '?o=toString']) {
      expect(parseLeadOrigin(s)).toBeUndefined()
    }
  })

  it('lee ?canchas= válido y descarta valores inválidos', () => {
    expect(parseCourtBucket('3')).toBe('3')
    expect(parseCourtBucket('8+')).toBe('8+')
    expect(parseCourtBucket('9')).toBeUndefined()
    expect(parseCourtBucket('')).toBeUndefined()
  })

  it('el mensaje para reenviar al dueño termina en el link', () => {
    const url = 'https://turnogol.app/para-complejos?o=ig'
    const msg = buildOwnerShareMessage(url)
    expect(msg).toContain('30 días gratis')
    expect(msg.endsWith(url)).toBe(true)
  })
})

describe('validación del payload de captura', () => {
  const token = 'a'.repeat(48)

  it('acepta un borrador con al menos una señal o clic en WhatsApp', () => {
    expect(leadCapturePayloadSchema.safeParse({ sessionToken: token, courts: '3' }).success).toBe(
      true,
    )
    expect(
      leadCapturePayloadSchema.safeParse({ sessionToken: token, whatsappClicked: true }).success,
    ).toBe(true)
  })

  it('rechaza payloads sin señal, tokens cortos y valores fuera de enum', () => {
    expect(leadCapturePayloadSchema.safeParse({ sessionToken: token }).success).toBe(false)
    expect(leadCapturePayloadSchema.safeParse({ sessionToken: 'corto', courts: '3' }).success).toBe(
      false,
    )
    expect(leadDraftSchema.shape.courts.safeParse('9').success).toBe(false)
    expect(leadDraftSchema.shape.currentSystem.safeParse('otro').success).toBe(false)
    expect(leadDraftSchema.shape.origin.safeParse('tiktok').success).toBe(false)
  })
})
