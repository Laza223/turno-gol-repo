// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  NAVIDAD_BOOT_SCRIPT,
  isNavidad,
  navidadGreeting,
  navidadOnInBrowser,
} from '@/shared/season/navidad'

describe('isNavidad', () => {
  it('va del 8/12 al 6/1 inclusive', () => {
    expect(isNavidad('2026-12-07')).toBe(false)
    expect(isNavidad('2026-12-08')).toBe(true)
    expect(isNavidad('2026-12-25')).toBe(true)
    expect(isNavidad('2027-01-06')).toBe(true)
    expect(isNavidad('2027-01-07')).toBe(false)
  })

  it('es solo esta vez: el año que viene no vuelve', () => {
    expect(isNavidad('2027-12-25')).toBe(false)
  })
})

describe('navidadGreeting', () => {
  it('saluda solo el 24, 25, 31 y 1', () => {
    expect(navidadGreeting('2026-12-24')).toMatch(/Navidad/)
    expect(navidadGreeting('2026-12-25')).toMatch(/Navidad/)
    expect(navidadGreeting('2026-12-31')).toMatch(/año nuevo/)
    expect(navidadGreeting('2027-01-01')).toMatch(/año nuevo/)
    expect(navidadGreeting('2026-12-23')).toBeNull()
    expect(navidadGreeting('2027-01-02')).toBeNull()
  })

  it('no saluda fuera de la temporada aunque sea la misma fecha', () => {
    expect(navidadGreeting('2027-12-24')).toBeNull()
  })
})

describe('NAVIDAD_BOOT_SCRIPT', () => {
  const run = (opts: { now: string; webdriver?: boolean; search?: string }) => {
    vi.setSystemTime(new Date(opts.now))
    Object.defineProperty(navigator, 'webdriver', {
      value: opts.webdriver ?? false,
      configurable: true,
    })
    window.history.replaceState(null, '', `/${opts.search ?? ''}`)
    document.documentElement.removeAttribute('data-season')
    new Function(NAVIDAD_BOOT_SCRIPT)()
    return document.documentElement.getAttribute('data-season')
  }

  beforeEach(() => {
    vi.useFakeTimers()
    document.cookie = 'tg_temporada=; max-age=0; path=/'
  })
  afterEach(() => {
    vi.useRealTimers()
    document.cookie = 'tg_temporada=; max-age=0; path=/'
  })

  it('prende en temporada y se apaga a las 00:00 ART del 7/1', () => {
    expect(run({ now: '2026-12-14T15:00:00Z' })).toBe('navidad')
    // 23:59 del 6/1 en Argentina.
    expect(run({ now: '2027-01-07T02:59:00Z' })).toBe('navidad')
    // 00:00 del 7/1 en Argentina.
    expect(run({ now: '2027-01-07T03:00:00Z' })).toBeNull()
    // 23:59 del 7/12 en Argentina, todavía no.
    expect(run({ now: '2026-12-08T02:59:00Z' })).toBeNull()
  })

  it('en navegadores automatizados queda apagado (regresión visual estable)', () => {
    expect(run({ now: '2026-12-25T15:00:00Z', webdriver: true })).toBeNull()
  })

  it('?temporada=on lo prende fuera de fecha y queda guardado en la cookie', () => {
    expect(run({ now: '2027-03-01T15:00:00Z', search: '?temporada=on' })).toBe('navidad')
    expect(run({ now: '2027-03-01T15:00:00Z' })).toBe('navidad')
    expect(run({ now: '2027-03-01T15:00:00Z', webdriver: true })).toBe('navidad')
  })

  it('?temporada=off lo apaga en temporada', () => {
    expect(run({ now: '2026-12-25T15:00:00Z', search: '?temporada=off' })).toBeNull()
    expect(run({ now: '2026-12-25T15:00:00Z' })).toBeNull()
  })
})

describe('navidadOnInBrowser (la red de SeasonGate) decide igual que el script', () => {
  const at = (iso: string, extra: Partial<Parameters<typeof navidadOnInBrowser>[0]> = {}) =>
    navidadOnInBrowser({
      nowMs: Date.parse(iso),
      search: '',
      cookie: '',
      webdriver: false,
      ...extra,
    })

  it('respeta la ventana en hora argentina', () => {
    expect(at('2026-12-14T15:00:00Z')).toBe(true)
    expect(at('2027-01-07T02:59:00Z')).toBe(true)
    expect(at('2027-01-07T03:00:00Z')).toBe(false)
  })

  it('cookie y URL mandan; webdriver lo apaga', () => {
    expect(at('2027-03-01T15:00:00Z', { cookie: 'a=1; tg_temporada=on' })).toBe(true)
    expect(at('2026-12-25T15:00:00Z', { search: '?temporada=off' })).toBe(false)
    expect(at('2026-12-25T15:00:00Z', { webdriver: true })).toBe(false)
  })
})
