import type { MetadataRoute } from 'next'
import { absoluteUrl } from '@/lib/seo/metadata'

/**
 * Rutas privadas o sin valor para buscadores.
 *
 * Las fichas de los complejos viven en la RAÍZ (`/{slug}`), y robots.txt compara
 * por PREFIJO: `Disallow: /caja` también tapa `/cajamarca-futbol`, `/canchas-el-potrero`
 * o `/torneos-del-oeste`, fichas públicas que quedaban invisibles sin ningún error.
 * Por eso cada ruta sin barra final se emite como tres reglas: `/caja$` (la ruta exacta;
 * Google y Bing respetan el `$` como fin de URL), `/caja?` (la misma con parámetros, como
 * `/login?next=…`) y `/caja/` (todo lo que cuelga). Las que ya terminan en `/` se emiten
 * tal cual: ahí solo importa lo de adentro.
 */
const PRIVATE_PATHS: readonly string[] = [
  '/api/',
  // Panel del complejo. `(admin)` es un route GROUP: no aparece en la URL, así que
  // `/admin/` no bloqueaba nada. La lista se verifica contra el árbol real de `(admin)`
  // en tests/unit/admin-routes-reachable.test.ts: una página admin nueva que no quede
  // cubierta acá rompe ese test.
  '/dashboard',
  '/grilla',
  '/reservas',
  '/caja',
  '/abonados',
  '/jugadores',
  '/torneos',
  '/analiticas',
  '/settings',
  // Rutas legacy que sólo redirigen, pero siguen siendo URLs servidas.
  '/canchas',
  '/staff',
  '/metricas',
  '/reportes',
  '/deudas',
  '/select-tenant',
  '/sin-acceso',
  // Área del jugador. `(player)` también es route group.
  '/mis-reservas',
  // `/rival` pelado es el tablón (indexable): solo se bloquea lo de adentro.
  '/rival/',
  '/perfil',
  '/configuracion',
  '/eliminar-cuenta',
  '/reserva/',
  '/super-admin',
  '/vendedor',
  '/aceptar-terminos',
  '/entrega/',
  '/ingresar',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/verify',
  '/onboarding',
  '/monitoring',
  // No va `/auth/`: `(auth)` también es route group y el callback vive en
  // `/api/auth/...`, ya cubierto por la regla `/api/` de arriba.
  '/mock-mp',
  // Landing de referidos: nombra a UN complejo puntual, sin valor SEO propio — la
  // página también manda `noindex` (defensa en profundidad).
  '/r/',
]

function toDisallowRules(path: string): string[] {
  return path.endsWith('/') ? [path] : [`${path}$`, `${path}?`, `${path}/`]
}

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        // Las páginas legales viven en `/privacidad` y `/terminos` (castellano);
        // `/privacy` y `/terms` no existen.
        allow: ['/', '/explorar', '/privacidad', '/terminos'],
        disallow: PRIVATE_PATHS.flatMap(toDisallowRules),
      },
    ],
    sitemap: absoluteUrl('/sitemap.xml'),
  }
}
