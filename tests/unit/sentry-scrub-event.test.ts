/**
 * H-8 de la auditoría de aislamiento del 2026-09-05
 * (`docs/audit/2026-09-05-aislamiento-rls.md`).
 *
 * El filtro previo al envío tocaba tres campos del evento: los extras, los
 * contextos y el usuario. Las migas de navegación —que incluyen lo que se
 * escribió por consola— y el propio objeto de excepción quedaban sin pasar por
 * el tapado. Combinado con H-7, el mismo texto con credenciales cifradas podía
 * viajar por más de un campo del mismo evento.
 *
 * Además, el tapado comparaba SÓLO nombres de clave, nunca contenido: un
 * mensaje de consulta fallida bajo una clave inocente (`error`, `message`,
 * `value`) pasaba entero. Ahora toda cadena que atraviesa el filtro pierde sus
 * parámetros.
 *
 * Todos los casos de este archivo estuvieron ROJOS antes del arreglo.
 */
import { describe, expect, it } from 'vitest'
import { scrubEvent, scrubObject } from '@/lib/sentry-pii-scrub'

const MENSAJE_DRIZZLE =
  'Failed query: update "tenants" set "mp_access_token" = $1 where "id" = $2\n' +
  'params: v1:9c4f2a:8a7d6e5c4b3a2f1e,tenant-1'

describe('scrubObject: también mira el contenido, no sólo los nombres de clave', () => {
  it('recorta los parámetros de una consulta fallida bajo una clave inocente', () => {
    const salida = scrubObject({ error: MENSAJE_DRIZZLE }) as { error: string }
    expect(salida.error).toContain('params: [REDACTED]')
    expect(salida.error).not.toContain('v1:9c4f2a')
  })

  it('sigue tapando por nombre de clave lo que ya tapaba', () => {
    const salida = scrubObject({ email: 'alguien@ejemplo.com' }) as { email: string }
    expect(salida.email).toBe('[REDACTED]')
  })
})

describe('scrubEvent', () => {
  it('tapa las migas de navegación', () => {
    const evento = {
      breadcrumbs: [
        { category: 'console', message: MENSAJE_DRIZZLE },
        { category: 'http', data: { email: 'alguien@ejemplo.com' } },
      ],
    }
    scrubEvent(evento)

    expect(JSON.stringify(evento)).not.toContain('v1:9c4f2a')
    expect(JSON.stringify(evento)).not.toContain('alguien@ejemplo.com')
  })

  it('tapa el objeto de excepción', () => {
    const evento = {
      exception: { values: [{ type: 'DrizzleQueryError', value: MENSAJE_DRIZZLE }] },
    }
    scrubEvent(evento)

    expect(JSON.stringify(evento)).not.toContain('v1:9c4f2a')
    // El tipo de la excepción se conserva: es lo que agrupa en el reporte.
    expect(JSON.stringify(evento)).toContain('DrizzleQueryError')
  })

  it('tapa la clave sensible aunque sea la PRIMERA de query_string (llega sin "?")', () => {
    const evento = { request: { query_string: 'token=abc&foo=1' } }
    scrubEvent(evento)

    expect(evento.request.query_string).toBe('token=[REDACTED]&foo=1')
  })

  it('conserva lo que ya hacía: extras, contextos, usuario, cabeceras y consulta de la URL', () => {
    const evento = {
      request: {
        data: { password: 'secreto' },
        headers: { cookie: 'a=1', Authorization: 'Bearer x', 'user-agent': 'curl' },
        query_string: 'foo=1&token=abc',
      },
      extra: { email: 'alguien@ejemplo.com' },
      contexts: { mp: { mp_access_token: 'APP_USR-1' } },
      user: { id: 'u1', email: 'alguien@ejemplo.com', ip_address: '1.2.3.4' },
    }
    scrubEvent(evento)

    expect(evento.request.data).toBeUndefined()
    expect(evento.request.headers.cookie).toBeUndefined()
    expect(evento.request.headers.Authorization).toBeUndefined()
    expect(evento.request.headers['user-agent']).toBe('curl')
    expect(evento.request.query_string).toBe('foo=1&token=[REDACTED]')
    expect(evento.extra.email).toBe('[REDACTED]')
    expect(evento.contexts.mp.mp_access_token).toBe('[REDACTED]')
    expect(evento.user).toEqual({ id: 'u1' })
  })

  it('un evento vacío no explota', () => {
    const evento = {}
    expect(() => scrubEvent(evento)).not.toThrow()
  })
})

// El vínculo que confirma la reserva sola (`booking_intent`) puede viajar en la URL del request y en
// las migas de navegación (el `replaceState` de `AutoConfirm`) o de fetch (el pedido del enlace).
describe('scrubEvent: el vínculo de la reserva no sale en URLs del evento', () => {
  const token = 'eyJzbHVnIjoiY2x1Yi14In0-_Q.Zm9v-YmFy_YmF6'

  it('tapa request.url y las URLs de las migas', () => {
    const event = {
      request: { url: `https://turnogol.com/club-x/reservar?court=c1&booking_intent=${token}` },
      breadcrumbs: [
        {
          category: 'navigation',
          data: { from: `/club-x/reservar?booking_intent=${token}`, to: '/club-x/reservar' },
        },
        {
          category: 'fetch',
          data: {
            url: `https://x.supabase.co/auth/v1/otp?redirect_to=%2Fcb%3Fnext%3D%252Fx%2526booking_intent%253D${token}`,
          },
        },
      ],
    }
    scrubEvent(event)
    expect(JSON.stringify(event)).not.toContain(token)
    expect(event.request.url).toBe(
      'https://turnogol.com/club-x/reservar?court=c1&booking_intent=[REDACTED]',
    )
  })
})

describe('scrubEvent: el tapado de query strings en textos que no son una URL', () => {
  it('corta en el espacio: tapa el valor y deja el resto del mensaje', () => {
    const salida = scrubObject({
      message: 'GET /api/x?token=secreto failed with 500 after 3 retries',
    }) as { message: string }
    expect(salida.message).toBe('GET /api/x?token=[REDACTED] failed with 500 after 3 retries')
  })

  it('un valor con eses se tapa entero (la clase es espacio, no la letra s)', () => {
    expect(scrubObject({ u: '/x?token=sss-ssss&y=1' })).toEqual({ u: '/x?token=[REDACTED]&y=1' })
  })

  it('tapa el vínculo en el Referer', () => {
    const token = 'eyJzbHVnIjoiY2x1Yi14In0-_Q.Zm9v-YmFy_YmF6'
    const event = {
      request: {
        headers: {
          referer: `https://turnogol.com/club-x/reservar?court=c1&booking_intent=${token}`,
        },
      },
    }
    scrubEvent(event)
    expect(event.request.headers.referer).toBe(
      'https://turnogol.com/club-x/reservar?court=c1&booking_intent=[REDACTED]',
    )
  })
})

describe('link de entrega de un complejo (`/entrega/<token>`)', () => {
  // El token va en el PATH: con él, cualquiera reclama el complejo mientras no venza.
  const TOKEN = 'Zx9_aB-3kQ7mN2pR5tV8wY1cE4hJ6lO0sU3xA9dF2gH'

  it('tapa el token en la URL, el referer y los textos del evento', () => {
    const event = {
      request: {
        url: `https://turnogol.app/entrega/${TOKEN}`,
        headers: { referer: `https://turnogol.app/entrega/${TOKEN}?x=1` },
      },
      extra: { path: `/entrega/${TOKEN}` },
    }
    scrubEvent(event)
    expect(JSON.stringify(event)).not.toContain(TOKEN)
    expect(event.request.url).toBe('https://turnogol.app/entrega/[REDACTED]')
  })
})
