import { describe, expect, it } from 'vitest'
import { renderTemplate } from '@/modules/notifications/templates'

describe('mail "Subiste del banco" (RIVAL Fase 1)', () => {
  it('dice que entró, cuándo y dónde, con el link al partido y sin precios', () => {
    const mail = renderTemplate('rival_md_promoted', {
      tenantName: 'Complejo <Norte>',
      dateLabel: 'Martes 15 · 21:00',
      url: 'https://turnogol.app/rival/p/ABCDEFGH23KM',
    })
    expect(mail.subject).toBe('Entraste al partido en Complejo <Norte>')
    expect(mail.text).toContain('Martes 15 · 21:00')
    expect(mail.text).toContain('https://turnogol.app/rival/p/ABCDEFGH23KM')
    expect(mail.html).toContain('Complejo &lt;Norte&gt;')
    expect(mail.text).not.toMatch(/\$/)
  })
})
