import { describe, expect, it } from 'vitest'
import {
  decideFollowupStep,
  followupEventKey,
  followupStepFromEventKey,
  type FollowupSignals,
  type FollowupStep,
} from '@/modules/onboarding/trial-followup'

const START = new Date('2026-12-10T13:00:00Z')
const DAY_MS = 24 * 60 * 60 * 1000

function atDay(day: number, extraHours = 0): Date {
  return new Date(START.getTime() + day * DAY_MS + extraHours * 60 * 60 * 1000)
}

function signals(overrides: Partial<FollowupSignals> = {}): FollowupSignals {
  return {
    status: 'trialing',
    trialStartedAt: START,
    trialEndsAt: atDay(30),
    hasCourts: true,
    hasSchedule: true,
    publicLinkShared: false,
    onlineBookings: 0,
    staffBookings: 0,
    sentSteps: new Set<FollowupStep>(),
    lastSentAt: null,
    ...overrides,
  }
}

describe('decideFollowupStep', () => {
  it('no manda nada los primeros dos días', () => {
    expect(decideFollowupStep(signals(), atDay(0, 1))).toBeNull()
    expect(decideFollowupStep(signals(), atDay(2, 23))).toBeNull()
  })

  it('sugiere compartir el link del día 3 al 6 si no lo compartió ni tuvo reservas online', () => {
    expect(decideFollowupStep(signals(), atDay(3))).toEqual({ step: 'share_link' })
    expect(decideFollowupStep(signals(), atDay(6, 23))).toEqual({ step: 'share_link' })
  })

  it('no sugiere el link si ya lo compartió', () => {
    expect(decideFollowupStep(signals({ publicLinkShared: true }), atDay(4))).toBeNull()
  })

  it('no sugiere el link si faltan canchas u horarios', () => {
    expect(decideFollowupStep(signals({ hasCourts: false }), atDay(4))).toBeNull()
    expect(decideFollowupStep(signals({ hasSchedule: false }), atDay(4))).toBeNull()
  })

  it('no repite un paso ya mandado', () => {
    const sent = signals({ sentSteps: new Set<FollowupStep>(['share_link']) })
    expect(decideFollowupStep(sent, atDay(5))).toBeNull()
  })

  it('festeja la primera reserva online antes que cualquier otro paso', () => {
    expect(decideFollowupStep(signals({ onlineBookings: 1 }), atDay(4))).toEqual({
      step: 'first_booking',
    })
    expect(decideFollowupStep(signals({ onlineBookings: 1 }), atDay(7))).toEqual({
      step: 'first_booking',
    })
  })

  it('festeja la primera reserva online también en la última semana', () => {
    expect(decideFollowupStep(signals({ onlineBookings: 3 }), atDay(27))).toEqual({
      step: 'first_booking',
    })
  })

  it('manda el balance de la primera semana del día 7 al 13, con la versión que corresponde', () => {
    expect(decideFollowupStep(signals(), atDay(7))).toEqual({ step: 'week_one', variant: 'idle' })
    expect(decideFollowupStep(signals({ staffBookings: 4 }), atDay(7))).toEqual({
      step: 'week_one',
      variant: 'active',
    })
    expect(
      decideFollowupStep(
        signals({ onlineBookings: 2, sentSteps: new Set<FollowupStep>(['first_booking']) }),
        atDay(13, 23),
      ),
    ).toEqual({ step: 'week_one', variant: 'active' })
  })

  it('pasado el día 13 ya no manda el balance de la primera semana', () => {
    expect(decideFollowupStep(signals(), atDay(14))).toBeNull()
  })

  it('el día 7 el balance le gana al link, que ya no se manda', () => {
    expect(decideFollowupStep(signals(), atDay(7))).toEqual({ step: 'week_one', variant: 'idle' })
    const afterWeekOne = signals({ sentSteps: new Set<FollowupStep>(['week_one']) })
    expect(decideFollowupStep(afterWeekOne, atDay(8))).toBeNull()
  })

  it('un mensaje por día: no manda otro si el último salió hace menos de 20 horas', () => {
    const justSent = signals({
      onlineBookings: 1,
      sentSteps: new Set<FollowupStep>(['first_booking']),
      lastSentAt: atDay(7),
    })
    expect(decideFollowupStep(justSent, atDay(7, 1))).toBeNull()
    expect(decideFollowupStep(justSent, atDay(8))).toEqual({ step: 'week_one', variant: 'active' })
  })

  it('se calla si el complejo ya no está en prueba', () => {
    for (const status of ['active', 'trial_expired', 'canceled', 'draft', 'past_due']) {
      expect(decideFollowupStep(signals({ status, onlineBookings: 1 }), atDay(7))).toBeNull()
    }
  })

  it('en la última semana se callan los consejos para no pisar el aviso de fin de prueba', () => {
    // Prueba corta de 14 días: el día 7 quedan 7 y ya sale "te quedan 7 días".
    const shortTrial = signals({ trialEndsAt: atDay(14) })
    expect(decideFollowupStep(shortTrial, atDay(7))).toBeNull()
    expect(decideFollowupStep(shortTrial, atDay(6))).toEqual({ step: 'share_link' })
  })

  it('un complejo entregado por un vendedor cuenta los días desde el reclamo', () => {
    // El borrador se creó diez días antes; lo que importa es `trialStartedAt`.
    const claimed = signals({ trialStartedAt: atDay(10), trialEndsAt: atDay(40) })
    expect(decideFollowupStep(claimed, atDay(12))).toBeNull()
    expect(decideFollowupStep(claimed, atDay(13))).toEqual({ step: 'share_link' })
  })

  it('no manda nada si la prueba todavía no arrancó', () => {
    expect(decideFollowupStep(signals({ trialStartedAt: atDay(1) }), atDay(0))).toBeNull()
  })
})

describe('followupEventKey', () => {
  it('va y vuelve para cada paso, y descarta claves ajenas', () => {
    expect(followupStepFromEventKey(followupEventKey('share_link'))).toBe('share_link')
    expect(followupStepFromEventKey(followupEventKey('week_one'))).toBe('week_one')
    expect(followupStepFromEventKey('trial:otra_cosa')).toBeNull()
    expect(followupStepFromEventKey('agenda:2026-12-10:1')).toBeNull()
  })
})
