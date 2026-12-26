import { renderSubscriptionCanceled } from '@/modules/notifications/templates/subscription-canceled'
import { DEFAULT_EXPIRY_SECONDS } from '@/shared/jobs/definitions'
import { describe, expect, it } from 'vitest'
import {
  renderBookingConfirmed,
  renderBookingCanceled,
  renderBookingCanceledByComplex,
  renderBookingRescheduled,
  renderAdminNewBooking,
  renderTrialWelcome,
  renderTrialEnding,
  renderTrialExpired,
  renderDunningPaymentFailed,
  renderDunningReminder,
  renderDepositExpired,
  renderAdminLatePayment,
  renderPlayerLatePaymentRefunded,
  renderAdminTransferExpired,
  renderAdminRefundPendingReminder,
  renderOnboardingAbandoned,
  renderTemplate,
  isTemplateName,
} from '@/modules/notifications/templates'

const CONFIRMED_DATA = {
  playerFirstName: 'Tomás',
  courtName: 'Cancha 5',
  date: '02/06/2027',
  timeStart: '10:00',
  timeEnd: '11:00',
  tenantName: 'Complejo Norte',
  tenantAddress: 'Av. Libertador 1200',
}

describe('renderBookingConfirmed', () => {
  it('subject contains court and date', () => {
    const { subject } = renderBookingConfirmed(CONFIRMED_DATA)
    expect(subject).toContain('Cancha 5')
    expect(subject).toContain('02/06/2027')
  })

  it('html contains player name and address', () => {
    const { html } = renderBookingConfirmed(CONFIRMED_DATA)
    expect(html).toContain('Tomás')
    expect(html).toContain('Av. Libertador 1200')
  })

  it('text is defined and contains key info', () => {
    const { text } = renderBookingConfirmed(CONFIRMED_DATA)
    expect(text).toBeTruthy()
    expect(text).toContain('Tomás')
    expect(text).toContain('10:00')
  })

  /**
   * El mail decía "desde la app hasta 12 horas antes": no hay app, y el jugador cancela
   * hasta que termina el turno; las horas del complejo (configurables) solo deciden si
   * se devuelve la seña. Y la versión de texto ni lo mencionaba.
   */
  it('dice cómo cancelar sin prometer una app ni un plazo fijo, en html y en texto', () => {
    const { html, text } = renderBookingConfirmed(CONFIRMED_DATA)
    for (const body of [html, text]) {
      expect(body).toContain('«Mis reservas»')
      expect(body).toContain('con cuánta anticipación canceles')
      expect(body).not.toMatch(/desde la app|12 horas/)
    }
  })
})

describe('renderBookingCanceled', () => {
  const CANCELED_BASE = {
    playerFirstName: 'Tomás',
    courtName: 'Cancha 5',
    date: '02/06/2027',
    timeStart: '10:00',
    timeEnd: '11:00',
    tenantName: 'Complejo Norte',
    bookingCode: 'A1B2C3D4',
    tenantPhone: '+54 9 2323 346976',
    tenantWhatsapp: null,
    tenantEmail: 'contacto@complejo.test',
  }

  it('subject signals cancelation', () => {
    const { subject } = renderBookingCanceled({ ...CANCELED_BASE, canceledBy: 'player' })
    expect(subject.toLowerCase()).toContain('cancelad')
  })

  /**
   * El mail decía "contactá directamente al complejo" sin dar un solo canal, y
   * es justo el mail donde el jugador se entera de que le tienen que devolver
   * la seña. El teléfono y el email son NOT NULL en la base: siempre hay algo.
   */
  it('da los canales de contacto del complejo, no solo la frase', () => {
    const { html, text } = renderBookingCanceled({ ...CANCELED_BASE, canceledBy: 'player' })
    expect(html).toContain('+54 9 2323 346976')
    expect(html).toContain('contacto@complejo.test')
    // Sin WhatsApp propio cargado cae al teléfono, normalizado a formato wa.me.
    expect(html).toContain('https://wa.me/5492323346976')
    expect(text!).toContain('contacto@complejo.test')
  })

  it('incluye el código de reserva, que el complejo puede buscar', () => {
    const { html, text } = renderBookingCanceled({ ...CANCELED_BASE, canceledBy: 'player' })
    expect(html).toContain('A1B2C3D4')
    expect(text!).toContain('A1B2C3D4')
  })

  it('html includes reason when provided', () => {
    const { html } = renderBookingCanceled({
      ...CANCELED_BASE,
      canceledBy: 'admin',
      reason: 'Lluvia',
    })
    expect(html).toContain('Lluvia')
    // Ancla el assert negativo de abajo: 'Motivo' es la etiqueta real de la fila.
    // Sin esto, si la etiqueta cambiara, el par positivo/negativo daría falso verde.
    expect(html).toContain('Motivo')
  })

  it('html omits reason row when absent', () => {
    const { html } = renderBookingCanceled({ ...CANCELED_BASE, canceledBy: 'admin' })
    expect(html).not.toContain('Motivo')
  })
})

describe('renderBookingCanceledByComplex', () => {
  const BASE = {
    playerFirstName: 'Tomás',
    courtName: 'Cancha 5',
    date: '02/06/2027',
    timeStart: '10:00',
    timeEnd: '11:00',
    tenantName: 'Complejo Norte',
    bookingCode: 'A1B2C3D4',
    tenantPhone: '+54 9 2323 346976',
    tenantWhatsapp: null,
    tenantEmail: 'contacto@complejo.test',
  }

  it('subject names the tenant', () => {
    const { subject } = renderBookingCanceledByComplex({ ...BASE, refundConfirmed: false })
    expect(subject).toContain('Complejo Norte')
    expect(subject.toLowerCase()).toContain('cancelad')
  })

  it('anuncia que corresponde la devolución cuando había seña', () => {
    const { html } = renderBookingCanceledByComplex({ ...BASE, refundConfirmed: true })
    // Exacto (no lowercase 'devoluc' suelto): alinea con el assert negativo,
    // así el par no puede dar verde si la línea cambia de forma.
    expect(html).toContain('Te corresponde la devolución de la seña')
  })

  /**
   * Antes decía "te devolvemos la seña de forma automática". No hay nada
   * automático: el reembolso por API falla siempre con 403 de permisos, así que
   * el mail prometía plata que nadie había mandado.
   */
  it('no promete que la devolución ya se hizo', () => {
    const { html, text } = renderBookingCanceledByComplex({ ...BASE, refundConfirmed: true })
    expect(html).not.toContain('forma automática')
    expect(html).not.toContain('Reembolso confirmado')
    expect(text ?? '').not.toContain('forma automática')
  })

  it('html omits refund line when refundConfirmed is false', () => {
    const { html } = renderBookingCanceledByComplex({ ...BASE, refundConfirmed: false })
    expect(html).not.toContain('Te corresponde la devolución')
  })

  it('text incluye la nota de devolución solo cuando refundConfirmed es true', () => {
    const yes = renderBookingCanceledByComplex({ ...BASE, refundConfirmed: true })
    const no = renderBookingCanceledByComplex({ ...BASE, refundConfirmed: false })
    expect(yes.text).toBeTruthy()
    expect(yes.text!).toContain('Te corresponde la devolución de la seña')
    expect(no.text ?? '').not.toContain('Te corresponde la devolución')
  })

  it('da los canales de contacto del complejo', () => {
    const { html } = renderBookingCanceledByComplex({ ...BASE, refundConfirmed: true })
    expect(html).toContain('+54 9 2323 346976')
    expect(html).toContain('contacto@complejo.test')
  })
})

describe('renderAdminNewBooking', () => {
  it('subject contains court name', () => {
    const { subject } = renderAdminNewBooking({
      courtName: 'Cancha 5',
      date: '02/06/2027',
      timeStart: '10:00',
      timeEnd: '11:00',
      playerName: 'Tomás García',
    })
    expect(subject).toContain('Cancha 5')
  })

  it('phone row absent when not provided', () => {
    const { html } = renderAdminNewBooking({
      courtName: 'Cancha 5',
      date: '02/06/2027',
      timeStart: '10:00',
      timeEnd: '11:00',
      playerName: 'Tomás',
    })
    expect(html).not.toContain('Teléfono')
  })

  it('phone row present when provided', () => {
    const { html } = renderAdminNewBooking({
      courtName: 'Cancha 5',
      date: '02/06/2027',
      timeStart: '10:00',
      timeEnd: '11:00',
      playerName: 'Tomás',
      playerPhone: '11-9999-8888',
    })
    expect(html).toContain('11-9999-8888')
  })
})

describe('renderTrialWelcome', () => {
  const WELCOME_DATA = { ownerName: 'Marcelo', tenantName: 'Complejo Norte' }

  it('subject contains tenant name', () => {
    const { subject } = renderTrialWelcome(WELCOME_DATA)
    expect(subject).toContain('Complejo Norte')
  })

  // Decisión 2026-12-19: la prueba se dice directa, sin hablar de tarjetas.
  it.each([undefined, 30])('no habla de tarjetas (trialDays %s)', (trialDays) => {
    const { html, text } = renderTrialWelcome({ ...WELCOME_DATA, trialDays })
    expect(html + text).not.toMatch(/tarjeta/i)
    expect(html).toContain('probar todo.')
  })

  it('saluda al dueño y lleva un solo botón, a cargar los fijos', () => {
    const { html, text } = renderTrialWelcome(WELCOME_DATA)
    expect(html).toContain('Hola Marcelo,')
    expect(html).toContain('Cargar mis fijos')
    expect(html).toContain('/abonados?utm_source=mail')
    expect(text).toContain('/abonados')
  })

  // "Plan Completo" no existe (hay un solo plan) y el mail sale de no-reply@:
  // "respondé este mail" mandaba la respuesta a ninguna parte.
  it('no nombra un plan que no existe ni pide responder el mail', () => {
    const { html, text } = renderTrialWelcome(WELCOME_DATA)
    for (const body of [html, text ?? '']) {
      expect(body).not.toContain('Completo')
      expect(body.toLowerCase()).not.toContain('respondé')
      expect(body).toContain('wa.me/')
    }
  })

  // El copy tenía "30 días" fijo. El self-signup crea el trial en TRIAL_DAYS y a los
  // pilotos se les extiende después desde soporte, cuando este mail ya salió.
  it('sin días explícitos no afirma ningún plazo', () => {
    const { html, text } = renderTrialWelcome(WELCOME_DATA)
    expect(html).not.toMatch(/\d+ días?/)
    expect(text).not.toMatch(/\d+ días?/)
  })

  it('con días explícitos los dice, en html y en text', () => {
    const { html, text } = renderTrialWelcome({ ...WELCOME_DATA, trialDays: 90 })
    expect(html).toContain('90 días')
    expect(text).toContain('90 días')
  })

  it('singulariza un trial de un solo día', () => {
    const { html, text } = renderTrialWelcome({ ...WELCOME_DATA, trialDays: 1 })
    expect(html).toContain('1 día de prueba')
    expect(text).toContain('1 día de prueba')
    expect(html).not.toContain('1 días')
  })

  // `content` sale del JSONB de `notifications`: el tipo no rige en runtime.
  it.each([
    ['ausente', undefined],
    ['cero', 0],
    ['negativo', -5],
  ])('con trialDays %s cae en la frase sin número', (_caso, dias) => {
    const { html, text } = renderTrialWelcome({
      ...WELCOME_DATA,
      trialDays: dias as number | undefined,
    })
    expect(html).not.toContain('undefined')
    expect(text).not.toContain('undefined')
    expect(html).not.toMatch(/-?\d+ días? de prueba/)
  })
})

describe('saludo de los mails al dueño', () => {
  // Los workers mandaban `ownerName ?? 'Hola'` y salía "Hola Hola,".
  it.each([
    ['vacío', ''],
    ['la marca vieja', 'Hola'],
    ['ausente', undefined],
  ])('con nombre %s saluda "Hola," sin repetir', (_caso, name) => {
    const { html, text } = renderTrialExpired({
      ownerName: name as string,
      tenantName: 'Norte',
    })
    expect(html).toContain('<p>Hola,</p>')
    expect(text!.startsWith('Hola,\n')).toBe(true)
    expect(html + text).not.toMatch(/Hola Hola/i)
  })
})

describe('renderTrialEnding', () => {
  const BASE = { ownerName: 'Marcelo', tenantName: 'Norte', endsOn: '20/01/2027' }

  it('7 días, con uso: cuenta lo que hizo y que no se cobra hasta el fin de la prueba', () => {
    const { subject, html } = renderTrialEnding({
      ...BASE,
      daysLeft: 7,
      activity: { staffBookings: 12, fijos: 3, onlineBookings: 2 },
    })
    expect(subject).toBe('Te quedan 7 días de prueba en Norte')
    expect(html).toContain('12 turnos y 3 fijos')
    expect(html).toContain('te entraron 2 reservas online')
    expect(html).toContain('no se cobra nada hasta ese día')
    expect(html).toContain('20/01/2027')
    expect(html).toContain('/settings/facturacion')
  })

  it('7 días, sin uso: ofrece cargarle los fijos por WhatsApp', () => {
    const { subject, html } = renderTrialEnding({
      ...BASE,
      daysLeft: 7,
      activity: { staffBookings: 0, fijos: 0, onlineBookings: 0 },
    })
    expect(subject).toBe('Te quedan 7 días para probar TurnoGol')
    expect(html).toContain('Mandar la foto por WhatsApp')
    expect(html).toContain('wa.me/')
    expect(html).toContain('no se borra nada')
  })

  it('fila vieja sin actividad ni fecha: versión sin números', () => {
    const { html, text } = renderTrialEnding({
      ownerName: 'Marcelo',
      tenantName: 'Norte',
      daysLeft: 5,
    })
    expect(html).not.toContain('undefined')
    expect(text).not.toContain('undefined')
    expect(html).toContain('hasta que termine la prueba')
  })

  it('con solo reservas online no le dice que no hay nada cargado', () => {
    const { html } = renderTrialEnding({
      ...BASE,
      daysLeft: 7,
      activity: { staffBookings: 0, fijos: 0, onlineBookings: 4 },
    })
    expect(html).toContain('te entraron 4 reservas online')
    expect(html).not.toContain('todavía no hay turnos')
    expect(html).not.toMatch(/\b0 (turnos|fijos)/)
  })

  it('el último día dice qué se pausa mañana y que no se pierde nada', () => {
    const { subject, html } = renderTrialEnding({ ...BASE, daysLeft: 1 })
    expect(subject).toBe('Mañana se pausan las reservas online de Norte')
    expect(html).toContain('sin horarios')
    expect(html).toContain('no se pierde')
  })

  it('con 3 días usa el plural', () => {
    const { subject } = renderTrialEnding({ ...BASE, daysLeft: 3 })
    expect(subject).toContain('3 días')
  })

  // Decisión 2026-12-19: tampoco se habla de cómo salirse.
  it('avisa que el débito es automático sin hablar de la baja', () => {
    const { html, text } = renderTrialEnding({ ...BASE, daysLeft: 7 })
    expect(html).toContain('El débito es automático por Mercado Pago')
    expect(html + text).not.toMatch(/de baja|cuando quieras/i)
  })
})

describe('renderTrialExpired', () => {
  it('subject and body do not promise a data-retention deadline', () => {
    const { subject, html, text } = renderTrialExpired({
      ownerName: 'Marcelo',
      tenantName: 'Norte',
    })
    // La transición que dispara este mail no fija scheduled_deletion_at —
    // prometer un plazo acá sería mentirle al dueño.
    expect(subject + html + text).not.toMatch(/\d+\s*días?/)
  })

  it('html greets owner and names the tenant', () => {
    const { html } = renderTrialExpired({ ownerName: 'Marcelo', tenantName: 'Complejo Norte' })
    expect(html).toContain('Marcelo')
    expect(html).toContain('Complejo Norte')
  })
})

describe('renderDunningPaymentFailed', () => {
  it('avisa el problema y la fecha en que el panel pasa a solo lectura', () => {
    const { subject, html } = renderDunningPaymentFailed({
      ownerName: 'Marcelo',
      tenantName: 'Norte',
      suspendsOn: '22/06/2027',
    })
    expect(subject).toBe('No se pudo cobrar el plan de Norte')
    expect(html).toContain('22/06/2027')
    // Desde el primer rechazo se puede pagar con otra tarjeta (2026-12-19).
    expect(html).toContain('Pagar con otra tarjeta')
    expect(html).toContain('/reactivar?utm_source=mail&amp;utm_campaign=mora_0')
  })

  // Las filas encoladas antes traían `retryDate`: una fecha inventada (rechazo +
  // 3 días) que no era la de Mercado Pago. Ya no se muestra.
  it('una fila vieja con retryDate no muestra esa fecha', () => {
    const { html, text } = renderDunningPaymentFailed({
      ownerName: 'Marcelo',
      tenantName: 'Norte',
      retryDate: '15/06/2027',
    } as Parameters<typeof renderDunningPaymentFailed>[0])
    expect(html + text).not.toContain('15/06/2027')
    expect(html + text).not.toContain('undefined')
  })
})

describe('renderDunningReminder', () => {
  it('día 3: sigue pendiente, con la fecha de solo lectura y botón para pagar', () => {
    const { subject, html } = renderDunningReminder({
      ownerName: 'Marcelo',
      tenantName: 'Norte',
      step: 1,
      suspendsOn: '22/06/2027',
    })
    expect(subject).toBe('El cobro de Norte sigue pendiente')
    expect(html).toContain('funciona normal hasta el 22/06/2027')
    expect(html).toContain('Pagar con otra tarjeta')
    expect(html).toContain('utm_campaign=mora_1')
  })

  it('día 6: dice qué pasa mañana y que no se pierden los turnos', () => {
    const { subject, html } = renderDunningReminder({
      ownerName: 'Marcelo',
      tenantName: 'Norte',
      step: 2,
      suspendsOn: '22/06/2027',
    })
    expect(subject).toBe('Mañana se pausa el panel de Norte')
    expect(html).toContain('no pierden sus turnos confirmados')
    expect(html).toContain('utm_campaign=mora_2')
  })

  it('sin fecha no deja huecos', () => {
    const { html, text } = renderDunningReminder({ ownerName: '', tenantName: 'Norte', step: 1 })
    expect(html + text).not.toContain('undefined')
    expect(html + text).not.toContain('hasta el .')
  })
})

describe('subjects de plan y cuenta', () => {
  // Regla de textos (skill turnogol-copy): sin guiones largos ni dos puntos
  // como separador en lo que lee el dueño.
  const owner = { ownerName: 'Ana', tenantName: 'El Complejo' }
  it.each([
    ['trial_welcome', owner],
    ['trial_ending', { ...owner, daysLeft: 7 }],
    ['trial_ending', { ...owner, daysLeft: 1 }],
    ['trial_expired', owner],
    ['dunning_payment_failed', owner],
    ['dunning_reminder', { ...owner, step: 1 }],
    ['dunning_reminder', { ...owner, step: 2 }],
    ['subscription_suspended', owner],
    ['plan_not_active', { ...owner, reason: 'dunning' }],
    ['trial_followup', { ...owner, step: 1 }],
    ['trial_followup', { ...owner, step: 2 }],
    ['trial_followup', { ...owner, step: 3, daysLeft: 18 }],
    ['trial_first_charge', { ...owner, endsOn: '20/01/2027', authorized: true }],
    ['trial_first_charge', { ...owner, endsOn: '20/01/2027', authorized: false }],
    ['expired_followup', { ...owner, step: 1, contactClicks: 4 }],
    ['expired_followup', { ...owner, step: 1, contactClicks: 0 }],
    ['expired_followup', { ...owner, step: 2 }],
    ['expired_followup', { ...owner, step: 2, fromDunning: true }],
    ['expired_followup', { ...owner, step: 3 }],
    ['annual_renewal', { ...owner, renewsOn: '20/01/2027' }],
  ] as const)('%s', (name, data) => {
    const { subject, html, text } = renderTemplate(name, data)
    expect(subject).not.toMatch(/[—–:]|--/)
    expect(html + (text ?? '')).not.toContain('undefined')
    expect(html).not.toMatch(/Hola Hola/)
  })
})

describe('mails de seguimiento (lifecycle-emails)', () => {
  const owner = { ownerName: 'Marcelo', tenantName: 'Norte' }

  it('P1 ofrece cargarle los fijos por WhatsApp con el mensaje escrito', () => {
    const { html } = renderTemplate('trial_followup', { ...owner, step: 1 })
    expect(html).toContain('Mandar la foto por WhatsApp')
    expect(html).toContain(encodeURIComponent('Les mando la foto de mis fijos'))
  })

  it('P2 lleva a Hoy, donde está la imagen de horarios libres', () => {
    const { html } = renderTemplate('trial_followup', { ...owner, step: 2 })
    expect(html).toContain('/dashboard?utm_source=mail&amp;utm_campaign=prueba_link')
  })

  it('P3 dice cuántos días de prueba quedan, en singular y plural', () => {
    expect(renderTemplate('trial_followup', { ...owner, step: 3, daysLeft: 1 }).html).toContain(
      'Te queda 1 día de prueba.',
    )
    expect(renderTemplate('trial_followup', { ...owner, step: 3, daysLeft: 18 }).html).toContain(
      'Te quedan 18 días de prueba.',
    )
  })

  it('P6 dice el monto que tiene Mercado Pago; sin monto, no inventa uno', () => {
    const con = renderTemplate('trial_first_charge', {
      ...owner,
      endsOn: '20/01/2027',
      authorized: true,
      amountCents: 4_700_000,
      cycle: 'mensual',
    })
    expect(con.subject).toBe('Tu plan arranca el 20/01/2027')
    expect(con.html).toMatch(/47\.000/)
    expect(con.html).toContain('(mensual)')
    const sin = renderTemplate('trial_first_charge', {
      ...owner,
      endsOn: '20/01/2027',
      authorized: true,
    })
    expect(sin.html).not.toContain('$')
  })

  it('P6b pide terminar la activación y aclara que no se cobra antes', () => {
    const { subject, html } = renderTemplate('trial_first_charge', {
      ...owner,
      endsOn: '20/01/2027',
      authorized: false,
    })
    expect(subject).toBe('Te faltó un paso para activar Norte')
    expect(html).toContain('No se cobra nada hasta el 20/01/2027')
    expect(html).toContain('Terminar la activación')
  })

  it('E1 con clics cuenta las veces; con uno solo, en singular', () => {
    expect(
      renderTemplate('expired_followup', { ...owner, step: 1, contactClicks: 4 }).subject,
    ).toBe('4 veces quisieron escribirte desde tu ficha')
    expect(
      renderTemplate('expired_followup', { ...owner, step: 1, contactClicks: 1 }).subject,
    ).toBe('Una vez quisieron escribirte desde tu ficha')
  })

  it('E2 abre WhatsApp con el motivo escrito; la versión ex cliente pregunta por la tarjeta', () => {
    const e2 = renderTemplate('expired_followup', { ...owner, step: 2 })
    expect(e2.html).toContain('No tuve tiempo de cargar todo')
    expect(e2.html).toContain(encodeURIComponent('Mis jugadores no reservan online.'))
    const e2b = renderTemplate('expired_followup', { ...owner, step: 2, fromDunning: true })
    expect(e2b.subject).toBe('¿Qué pasó con el plan de Norte?')
    expect(e2b.html).toContain('Se cortó por la tarjeta')
  })

  it('E3 avisa que es el último y lleva a activar', () => {
    const { html } = renderTemplate('expired_followup', { ...owner, step: 3 })
    expect(html).toContain('último mail')
    expect(html).toContain('/reactivar?utm_source=mail&amp;utm_campaign=vencido_3')
  })
})

describe('renderDepositExpired', () => {
  it('subject signals expiry', () => {
    const { subject } = renderDepositExpired({
      playerFirstName: 'Tomás',
      courtName: 'Cancha 5',
      date: '02/06/2027',
      timeStart: '10:00',
      tenantName: 'Complejo Norte',
    })
    expect(subject.toLowerCase()).toContain('expiró')
  })
})

describe('renderAdminLatePayment', () => {
  const DATA = {
    bookingId: 'abcdef12-3456-7890-aaaa-bbbbbbbbbbbb',
    amountArs: '3.000,00',
    currentStatus: 'expired',
    courtName: 'Cancha 5',
    date: '02/06/2027',
  }

  it('subject flags required action and the booking ref', () => {
    const { subject } = renderAdminLatePayment(DATA)
    expect(subject.toLowerCase()).toContain('pago tardío')
    expect(subject).toContain('abcdef12')
  })

  it('html shows the amount and demands manual action', () => {
    const { html } = renderAdminLatePayment(DATA)
    expect(html).toContain('3.000,00')
    expect(html).toContain('acción manual')
    expect(html).toContain('Cancha 5')
  })

  it('text omits optional detail rows when absent', () => {
    const { text } = renderAdminLatePayment({
      bookingId: 'abcdef12-3456-7890-aaaa-bbbbbbbbbbbb',
      amountArs: '500,00',
      currentStatus: 'canceled_no_refund',
    })
    expect(text).toContain('500,00')
    expect(text).not.toContain('Cancha')
  })

  // Los PR #203/#212 eliminaron el reembolso automático por API (el scope
  // payments:refunds de MercadoPago da 403 con cuentas de terceros), pero este
  // mail conservó el copy de cuando existía y afirmaba una mentira: que
  // TurnoGol ya le pidió la devolución a MercadoPago y que el complejo no
  // tiene que hacer nada. Lo único que ocurre de verdad sobre una reserva
  // `expired` es que queda REGISTRADA una fila de devolución pendiente en
  // Caja y Cantina → Devoluciones; el que tiene que devolver la plata sigue
  // siendo el complejo. Los otros estados terminales SÍ siguen necesitando
  // acción manual explícita, por eso la copy es condicional y no un reemplazo.
  it('con refundIssued avisa que la devolución quedó pendiente en Devoluciones, en subject, html y text', () => {
    const { subject, html, text } = renderAdminLatePayment({ ...DATA, refundIssued: true })
    for (const value of [subject, html, text]) {
      expect(value).not.toContain('automáticamente')
      expect(value).not.toContain('reembolsado')
      expect(value).not.toContain('No tenés que hacer nada')
      expect(value).not.toContain('pidió la devolución')
    }
    expect(subject.toLowerCase()).toContain('pendiente')
    for (const value of [html, text]) {
      expect(value).toContain('Devoluciones')
      expect(value).toContain('3.000,00')
      expect(value).toContain('abcdef12')
      expect(value).toContain('expired')
      // En POSITIVO lo que el complejo tiene que saber y hacer. Sólo con las
      // aserciones negativas de arriba, un copy "tranquilizador" que evite las
      // frases prohibidas sin decirle que la plata no volvió ni que la devuelve
      // él pasaba igual (la revisión adversarial lo demostró con un mutante).
      // Cada frase está respaldada por código: el aviso al jugador y la fila
      // pendiente en payment.service.ts (handleApproved / prepareRefund), la
      // pestaña en CajaTabs.tsx, y el "se marca sola" en la detección de
      // devolución externa del mismo service.
      expect(value).toContain('se le avisó al jugador')
      expect(value).toContain('La plata todavía no volvió')
      expect(value).toContain('devolvésela vos')
      expect(value).toContain('marcala en Caja y Cantina → Devoluciones')
      expect(value).toContain('Si la devolvés desde el panel de MercadoPago, se marca sola')
    }
  })

  it('con refundIssued conserva el nombre de cancha escapado en el html', () => {
    const { html } = renderAdminLatePayment({
      ...DATA,
      courtName: 'Cancha <5> & Río',
      refundIssued: true,
    })
    expect(html).not.toContain('<5>')
    expect(html).toContain('&lt;5&gt;')
    expect(html).toContain('&amp;')
  })

  it('sin refundIssued (ausente) sigue pidiendo acción manual', () => {
    const { subject, html, text } = renderAdminLatePayment(DATA)
    expect(subject).toContain('acción requerida')
    expect(html).toContain('acción manual')
    expect(text).toContain('acción manual')
  })

  it('duplicate: avisa de la seña cobrada dos veces, sin decir que el turno se liberó', () => {
    const { subject, html, text } = renderAdminLatePayment({
      ...DATA,
      currentStatus: 'confirmed',
      refundIssued: true,
      duplicate: true,
    })
    expect(subject).toContain('Seña cobrada dos veces')
    expect(html).toContain('El turno sigue confirmado')
    expect(text).toContain('devolución pendiente')
    expect(`${html}${text}`).not.toContain('liberado')
    expect(text).not.toContain('<strong>')
  })

  it('con refundIssued: false explícito sigue pidiendo acción manual', () => {
    const { subject, html, text } = renderAdminLatePayment({ ...DATA, refundIssued: false })
    expect(subject).toContain('acción requerida')
    expect(html).toContain('acción manual')
    expect(text).toContain('acción manual')
  })
})

describe('renderPlayerLatePaymentRefunded', () => {
  const DATA = {
    playerFirstName: 'Tomás',
    courtName: 'Cancha 5',
    date: '02/06/2027',
    timeStart: '20:00',
    tenantName: 'Complejo Norte',
    amountArs: '3.000,00',
  }

  it('le dice al jugador que la plata vuelve, con monto y turno', () => {
    const { subject, html, text } = renderPlayerLatePaymentRefunded(DATA)
    expect(subject).toContain('Cancha 5')
    expect(html).toContain('3.000,00')
    expect(html).toContain('Complejo Norte')
    expect(html).toContain('20:00')
    expect(text).toContain('3.000,00')
  })

  it('escapa el nombre del complejo (viene de input del dueño)', () => {
    const { html } = renderPlayerLatePaymentRefunded({
      ...DATA,
      tenantName: '<script>alert(1)</script>',
    })
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
  })
})

describe('renderAdminTransferExpired', () => {
  it('dice los minutos reales que se guarda el turno, en html y en texto', () => {
    const { subject, html, text } = renderAdminTransferExpired({
      courtName: 'Cancha 5',
      date: '02/06/2027',
      timeStart: '10:00',
      bookingId: 'abcdef12-3456-7890-aaaa-bbbbbbbbbbbb',
    })
    expect(subject).toContain('Cancha 5')
    const minutes = `${DEFAULT_EXPIRY_SECONDS / 60} minutos`
    expect(html).toContain(minutes)
    expect(text).toContain(minutes)
    expect(html + text).not.toMatch(/48 ?h/)
    expect(html).toContain('abcdef12')
  })
})

describe('renderAdminRefundPendingReminder', () => {
  const BASE = {
    refundPaymentId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    bookingId: '11111111-2222-4333-8444-555555555555',
    amountArs: '5.000,00',
    daysPending: 9,
    playerName: 'Tomás García',
    courtName: 'Cancha 5',
    date: '14/08/2026',
  }

  it('dice cuántos días lleva y cuánto se debe', () => {
    const { subject, html, text } = renderAdminRefundPendingReminder(BASE)
    expect(subject).toContain('9 días')
    expect(subject).toContain('5.000,00')
    expect(html).toContain('Tomás García')
    expect(text!).toContain('9 días')
  })

  /**
   * Es el único aviso de devolución sin saldar, y cubre las señas cobradas en
   * efectivo, para las que el panel de MercadoPago no sirve de nada. Por eso
   * tiene que mandar a la pantalla propia y ofrecer los tres medios.
   */
  it('manda a Devoluciones y no asume que la plata salió por MercadoPago', () => {
    const { html } = renderAdminRefundPendingReminder(BASE)
    expect(html).toContain('Devoluciones')
    expect(html).toContain('transferencia o efectivo')
    expect(html).not.toContain('Se requiere acción manual')
  })

  it('sin datos del turno no rompe ni inventa filas vacías', () => {
    const { html } = renderAdminRefundPendingReminder({
      refundPaymentId: BASE.refundPaymentId,
      bookingId: null,
      amountArs: '5.000,00',
      daysPending: 8,
    })
    expect(html).not.toContain('Cancha')
    expect(html).not.toContain('undefined')
  })
})

describe('renderTemplate dispatcher', () => {
  it('routes booking_confirmed to correct renderer', () => {
    const result = renderTemplate('booking_confirmed', CONFIRMED_DATA)
    expect(result.subject).toContain('Cancha 5')
    expect(result.html).toContain('Tomás')
  })

  // Un mapeo mal cableado en RENDERERS pasaría desapercibido sin probar el dispatcher.
  it('routes booking_canceled_by_complex to its renderer', () => {
    const result = renderTemplate('booking_canceled_by_complex', {
      ...CONFIRMED_DATA,
      bookingCode: 'A1B2C3D4',
      tenantPhone: '+54 9 2323 346976',
      tenantWhatsapp: null,
      tenantEmail: 'contacto@complejo.test',
      refundConfirmed: true,
    })
    expect(result.subject).toContain('Complejo Norte')
    expect(result.html).toContain('Te corresponde la devolución de la seña')
  })
})

describe('renderBookingRescheduled', () => {
  const DATA = {
    playerFirstName: 'Nicolás',
    tenantName: 'Complejo San Telmo',
    fromCourtName: 'Cancha 1',
    fromDate: '06/08/2026',
    fromTimeStart: '18:00',
    fromTimeEnd: '19:00',
    toCourtName: 'Cancha 3',
    toDate: '07/08/2026',
    toTimeStart: '21:00',
    toTimeEnd: '22:00',
    price: '$ 25.000,00',
    priceChanged: false,
  }

  it('el subject dice a dónde quedó el turno, no de dónde salió', () => {
    const { subject } = renderBookingRescheduled(DATA)
    expect(subject).toContain('Cancha 3')
    expect(subject).toContain('21:00')
    expect(subject).not.toContain('Cancha 1')
  })

  it('muestra el origen y el destino, para poder leer el cambio de un vistazo', () => {
    const { html, text } = renderBookingRescheduled(DATA)
    for (const body of [html, text!]) {
      expect(body).toContain('Nicolás')
      expect(body).toContain('Cancha 1')
      expect(body).toContain('18:00')
      expect(body).toContain('Cancha 3')
      expect(body).toContain('21:00')
    }
  })

  it('destaca el cambio de precio solo cuando el precio cambió', () => {
    const igual = renderBookingRescheduled(DATA)
    expect(igual.html).not.toContain('El precio del turno cambió')
    expect(igual.html).toContain('$ 25.000,00')

    const distinto = renderBookingRescheduled({ ...DATA, priceChanged: true })
    expect(distinto.html).toContain('El precio del turno cambió')
    expect(distinto.text).toContain('El precio del turno cambió')
  })

  it('se puede renderizar por nombre, como lo hace el worker de envío', () => {
    expect(isTemplateName('booking_rescheduled')).toBe(true)
    const out = renderTemplate('booking_rescheduled', DATA)
    expect(out.subject).toBeTruthy()
    expect(out.html).toContain('Tu turno se movió')
  })

  it('complejo con precios ocultos: el mail no menciona el precio, ni si cambió', () => {
    for (const priceChanged of [false, true]) {
      const { html, text } = renderBookingRescheduled({ ...DATA, price: null, priceChanged })
      for (const body of [html, text!]) {
        expect(body).not.toMatch(/precio/i)
        expect(body).not.toContain('$')
        expect(body).toContain('Cancha 3')
      }
    }
  })
})

describe('renderOnboardingAbandoned', () => {
  const DATA = { ownerName: 'Marcelo', tenantName: 'Complejo Norte', lastStepLabel: 'Horarios' }

  it('subject nombra el complejo', () => {
    const { subject } = renderOnboardingAbandoned(DATA)
    expect(subject).toContain('Complejo Norte')
  })

  it('html dice en qué paso quedó, sin fingir que fue más lejos', () => {
    const { html, text } = renderOnboardingAbandoned(DATA)
    for (const body of [html, text!]) {
      expect(body).toContain('Marcelo')
      expect(body).toContain('Horarios')
    }
  })

  it('se puede renderizar por nombre, como lo hace el worker de abandono', () => {
    expect(isTemplateName('onboarding_abandoned')).toBe(true)
    const out = renderTemplate('onboarding_abandoned', DATA)
    expect(out.subject).toBeTruthy()
    expect(out.html).toContain('Horarios')
  })
})

describe('isTemplateName', () => {
  it('returns true for all valid template names', () => {
    const valid = [
      'booking_confirmed',
      'booking_canceled',
      'booking_canceled_by_complex',
      'booking_rescheduled',
      'admin_new_booking',
      'trial_welcome',
      'trial_ending',
      'dunning_payment_failed',
      'dunning_reminder',
      'trial_followup',
      'trial_first_charge',
      'expired_followup',
      'annual_renewal',
      'deposit_expired',
      'admin_late_payment',
      'admin_transfer_expired',
      'onboarding_abandoned',
    ]
    for (const name of valid) {
      expect(isTemplateName(name)).toBe(true)
    }
  })

  it('returns false for unknown names', () => {
    expect(isTemplateName('unknown_template')).toBe(false)
    expect(isTemplateName('')).toBe(false)
    expect(isTemplateName('BOOKING_CONFIRMED')).toBe(false)
  })
})

describe('subscription_canceled', () => {
  const BASE = { ownerName: 'Marcelo', tenantName: 'Norte', accessUntil: '20/01/2027' }

  it('con acceso por delante dice hasta cuándo', () => {
    const { html, text } = renderSubscriptionCanceled(BASE)
    expect(html).toContain('20/01/2027')
    expect(text).toContain('20/01/2027')
  })

  it('con la prueba ya vencida no promete acceso ni una fecha pasada', () => {
    const { html, text } = renderSubscriptionCanceled({ ...BASE, accessEnded: true })
    expect(html + text).not.toMatch(/continúa hasta|20\/01\/2027/)
    expect(html).toContain('El plan quedó no activo')
    expect(text).toContain('El plan quedó no activo')
  })
})
