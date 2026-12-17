import { describe, expect, it } from 'vitest'
import {
  isTemplateName,
  renderTemplate,
  renderTrialFirstBooking,
  renderTrialShareLink,
  renderTrialWeekOne,
} from '@/modules/notifications/templates'

const BASE = { ownerName: 'Marcelo', tenantName: 'Complejo Norte', slug: 'complejo-norte' }

/** Regla de copy del proyecto: nada de rayas como separador en texto visible. */
function expectNoDashSeparators(...parts: string[]) {
  for (const part of parts) {
    expect(part).not.toMatch(/—|–| -- /)
  }
}

describe('renderTrialShareLink', () => {
  it('lleva el link público del complejo en el mail y en el texto plano', () => {
    const { subject, html, text } = renderTrialShareLink(BASE)
    expect(subject).toContain('Complejo Norte')
    for (const body of [html, text!]) {
      expect(body).toContain('Marcelo')
      expect(body).toMatch(/https?:\/\/[^\s"<]+\/complejo-norte/)
    }
    expectNoDashSeparators(subject, text!)
  })

  it('escapa el nombre del complejo', () => {
    const { html } = renderTrialShareLink({ ...BASE, tenantName: 'F5 <b>Norte</b>' })
    expect(html).not.toContain('<b>Norte</b>')
    expect(html).toContain('&lt;b&gt;Norte&lt;/b&gt;')
  })
})

describe('renderTrialFirstBooking', () => {
  it('cuenta que entró una reserva online y lleva a la grilla, sin datos del jugador', () => {
    const { subject, html, text } = renderTrialFirstBooking(BASE)
    expect(subject).toContain('primera reserva online')
    expect(subject).toContain('Complejo Norte')
    for (const body of [html, text!]) {
      expect(body).toContain('/grilla')
      expect(body).toMatch(/\/complejo-norte/)
    }
    expectNoDashSeparators(subject, text!)
  })
})

describe('renderTrialWeekOne', () => {
  it('versión "lo usó": muestra los números con su singular y plural', () => {
    const many = renderTrialWeekOne({
      ...BASE,
      variant: 'active',
      staffBookings: 12,
      onlineBookings: 3,
    })
    expect(many.html).toContain('12 turnos cargados en la grilla')
    expect(many.html).toContain('3 reservas online')
    expect(many.text).toContain('12 turnos cargados en la grilla')

    const one = renderTrialWeekOne({
      ...BASE,
      variant: 'active',
      staffBookings: 1,
      onlineBookings: 1,
    })
    expect(one.html).toContain('1 turno cargado en la grilla')
    expect(one.html).toContain('1 reserva online')
    expectNoDashSeparators(many.subject, many.text!)
  })

  it('versión "lo usó" sin reservas online: vuelve a ofrecer el link', () => {
    const { html, text } = renderTrialWeekOne({
      ...BASE,
      variant: 'active',
      staffBookings: 5,
      onlineBookings: 0,
    })
    for (const body of [html, text!]) {
      expect(body).toContain('0 reservas online')
      expect(body).toMatch(/\/complejo-norte/)
    }
  })

  it('versión "lo usó" con reservas online: lo que sigue son los fijos, sin repetir el link', () => {
    const { html } = renderTrialWeekOne({
      ...BASE,
      variant: 'active',
      staffBookings: 5,
      onlineBookings: 2,
    })
    expect(html).toContain('fijos')
    expect(html).not.toMatch(/\/complejo-norte/)
  })

  it('versión "no lo usó": ofrece cargarle el cuaderno y lleva a WhatsApp, sin números', () => {
    const { subject, html, text } = renderTrialWeekOne({
      ...BASE,
      variant: 'idle',
      staffBookings: 0,
      onlineBookings: 0,
    })
    expect(subject).toContain('Complejo Norte')
    for (const body of [html, text!]) {
      expect(body).toContain('cuaderno')
      expect(body).toContain('wa.me')
      expect(body).not.toContain('0 turnos')
    }
    expectNoDashSeparators(subject, text!)
  })

  it('un contenido viejo o roto en la cola no imprime "undefined" ni "NaN"', () => {
    const out = renderTemplate('trial_week_one', { ...BASE, variant: 'active' })
    expect(out.html).not.toMatch(/undefined|NaN/)
    expect(out.html).toContain('0 turnos cargados en la grilla')
  })
})

describe('plantillas del seguimiento por nombre, como las despacha send-email', () => {
  it.each(['trial_share_link', 'trial_first_booking', 'trial_week_one'])('%s existe', (name) => {
    expect(isTemplateName(name)).toBe(true)
    if (!isTemplateName(name)) return
    const out = renderTemplate(name, {
      ...BASE,
      variant: 'idle',
      staffBookings: 0,
      onlineBookings: 0,
    })
    expect(out.subject).toBeTruthy()
    expect(out.html).toContain('Complejo Norte')
  })
})
