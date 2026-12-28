import type { TenantSettings } from './tenant.types'

/**
 * Segmentos de primer nivel del App Router (los route groups no aportan path,
 * así que sus hijos también son top-level). Un tenant con uno de estos slugs
 * quedaría shadowed: Next resuelve la ruta estática antes que (public)/[slug]
 * y su página pública sería inalcanzable. Mantener en sync al agregar rutas
 * top-level en src/app. Incluye `c` por el prefijo de link público /c/{slug}.
 *
 * "Mantener en sync a mano" no funcionó: al auditarla en Fase 4 le faltaban
 * TRES segmentos que existían hacía rato (`analiticas`, `deudas`, `reactivar`).
 * Ahora la sincronía la verifica `tests/unit/reserved-slugs.test.ts`, que lee
 * el árbol de `src/app`: agregar una ruta top-level sin reservarla pone ese
 * test en rojo, en vez de esperar a que un complejo se llame así.
 */
/**
 * ¿El complejo oculta sus precios al jugador? (`settings.hide_public_prices`,
 * pedido del piloto 2026-10-14). Default false: un complejo que nunca tocó la
 * opción los muestra. Único punto de lectura de la key.
 */
export function arePublicPricesHidden(
  settings: Pick<TenantSettings, 'hide_public_prices'>,
): boolean {
  return settings.hide_public_prices ?? false
}

/**
 * Horas mínimas de anticipación para reservar online
 * (`settings.booking_min_advance_hours`, pedido de un complejo, 2026-10-17).
 * Ausente o fuera de rango = 0, sin límite. Único punto de lectura de la key.
 */
export function bookingMinAdvanceHours(
  settings: Pick<TenantSettings, 'booking_min_advance_hours'>,
): number {
  const h = settings.booking_min_advance_hours
  return typeof h === 'number' && Number.isInteger(h) && h > 0 && h <= 48 ? h : 0
}

/**
 * ¿El complejo vende en buffet o kiosco? (`settings.canteen_enabled`). Ausente
 * cuenta como sí: los complejos que ya existen no cambian. Único punto de lectura de la key.
 */
export function isCanteenEnabled(settings: Pick<TenantSettings, 'canteen_enabled'>): boolean {
  return settings.canteen_enabled !== false
}

export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  'notificaciones',
  // raíz
  'api',
  'home',
  'hoy',
  'jugador-del-dia',
  'mock-mp',
  'onboarding',
  'para-jugadores',
  'reserva',
  'select-tenant',
  'icon-192',
  'icon-512',
  'icon-512-maskable',
  // (admin)
  'abonados',
  'actions',
  'analiticas',
  'caja',
  'canchas',
  'dashboard',
  'deudas',
  'grilla',
  'jugadores',
  'metricas',
  'reportes',
  'reservas',
  'settings',
  'staff',
  'torneos',
  // (auth)
  'aceptar-terminos',
  'entrega',
  'forgot-password',
  'ingresar',
  'login',
  'register',
  'reset-password',
  'sin-acceso',
  'verify',
  // (business)
  'alternativas-alquila-tu-cancha',
  'blog',
  'para-complejos',
  'precios',
  'vs',
  // (lanzamientos)
  'cam',
  'organizadores',
  'replay',
  // (player)
  'configuracion',
  'eliminar-cuenta',
  'mis-reservas',
  'rival',
  'perfil',
  // (public)
  'explorar',
  'privacidad',
  'reactivar',
  'suspended',
  'terminos',
  // (super-admin)
  'super-admin',
  // (seller) — panel del vendedor
  'vendedor',
  // prefijo de link público
  'c',
  // (business) — landing pública de un código de referido, /r/<CODE>
  'r',
])

export function generateSlug(name: string): string {
  const result = name
    .normalize('NFD')
    .replace(/̀-ͯ/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
  return result || 'complejo'
}
