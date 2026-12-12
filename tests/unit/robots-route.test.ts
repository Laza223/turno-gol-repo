import { describe, expect, it } from 'vitest'
import robots from '@/app/robots'

describe('robots()', () => {
  const r = robots()

  it('has a single rule for userAgent *', () => {
    expect(Array.isArray(r.rules)).toBe(true)
    const rules = Array.isArray(r.rules) ? r.rules : [r.rules]
    expect(rules).toHaveLength(1)
    expect(rules[0]!.userAgent).toBe('*')
  })

  it('allows public routes', () => {
    const rules = Array.isArray(r.rules) ? r.rules : [r.rules]
    const allow = rules[0]!.allow as string[]
    expect(allow).toContain('/')
    expect(allow).toContain('/explorar')
  })

  it('disallows private + sensitive routes', () => {
    const rules = Array.isArray(r.rules) ? r.rules : [r.rules]
    const disallow = rules[0]!.disallow as string[]
    // Mismo criterio que Google y Bing: prefijo, salvo `$` al final (fin de URL).
    const blocked = (path: string) =>
      disallow.some((rule) =>
        rule.endsWith('$') ? path === rule.slice(0, -1) : path.startsWith(rule),
      )

    expect(blocked('/api/bookings')).toBe(true)
    expect(blocked('/super-admin/tenants')).toBe(true)
    expect(blocked('/monitoring')).toBe(true)

    // `(admin)` y `(player)` son route GROUPS: no aparecen en la URL, así que
    // `/admin/` y `/player/` no bloqueaban absolutamente nada y las rutas
    // reales quedaban sin declarar. Ahora se listan una por una.
    for (const route of ['/dashboard', '/grilla', '/caja', '/reservas', '/settings']) {
      expect(blocked(route), `falta la ruta admin ${route}`).toBe(true)
      expect(blocked(`${route}/algo`), `falta lo de adentro de ${route}`).toBe(true)
    }
    for (const route of ['/mis-reservas', '/perfil', '/configuracion']) {
      expect(blocked(route), `falta la ruta de jugador ${route}`).toBe(true)
    }
    expect(blocked('/login?next=%2Fgrilla')).toBe(true)
    expect(blocked('/super-admin')).toBe(true)
    expect(blocked('/aceptar-terminos')).toBe(true)
    expect(blocked('/entrega/abc123')).toBe(true)
    expect(blocked('/ingresar?redirect=%2Fmis-reservas')).toBe(true)

    // Las fichas viven en la raíz: un complejo cuyo slug EMPIEZA con una ruta
    // privada no puede quedar tapado (robots compara por prefijo).
    for (const slug of [
      '/canchas-el-potrero',
      '/caja-de-agua-futbol',
      '/torneos-del-oeste',
      '/perfil-futbol',
      '/login-futbol-5',
      '/reservas-norte',
      '/staff-arena',
    ]) {
      expect(blocked(slug), `${slug} es una ficha y quedó bloqueada`).toBe(false)
    }

    // `/rival` pelado es el tablón (indexable) y, como prefijo, bloquearía un slug como `/rival-futbol`.
    expect(disallow).not.toContain('/rival')
    expect(disallow).not.toContain('/rival$')
    expect(blocked('/rival')).toBe(false)
    expect(blocked('/rival/tablon')).toBe(true)
    expect(blocked('/rival/nuevo')).toBe(true)
    expect(blocked('/rival/p/ABC234')).toBe(true)
    expect(blocked('/rival-futbol')).toBe(false)
    expect(disallow).not.toContain('/admin/')
    expect(disallow).not.toContain('/player/')
  })

  it('references a sitemap URL', () => {
    expect(r.sitemap).toBeDefined()
    expect(String(r.sitemap)).toContain('/sitemap.xml')
  })
})
