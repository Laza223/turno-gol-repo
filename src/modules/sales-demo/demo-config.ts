import type { CourtRow } from '@/modules/courts/court.types'
import type { TenantRow } from '@/modules/tenants/tenant.types'
import { generateSlug, isCanteenEnabled } from '@/modules/tenants/tenant.utils'
import { hasOperableDay } from '@/shared/time/operating-day'
import type { DemoConfig } from './demo.types'

/**
 * Lo único que la demo toma del borrador: nombre, dirección, canchas, precios y
 * horario. Se arma en el servidor y viaja al navegador tal cual, así que acá NO
 * entra nada de personas (mail, teléfono, WhatsApp) ni de cuentas (MercadoPago).
 */
export function demoConfigFromDraft(tenant: TenantRow, courts: CourtRow[]): DemoConfig {
  const hours = hasOperableDay(tenant.openingHours, tenant.closesNextDay)
    ? tenant.openingHours
    : null
  return {
    name: tenant.name,
    // El del borrador es provisorio (`borrador-<id>`) y da 404: la placa de horarios muestra el
    // que se arma con el nombre al entregarlo (si está tomado, la entrega le suma un número).
    slug: generateSlug(tenant.name),
    address: tenant.address,
    city: tenant.city,
    province: tenant.province,
    openingHours: hours,
    closesNextDay: tenant.closesNextDay,
    courts: courts
      .filter((c) => c.status === 'online')
      .map((c) => ({ id: c.id, name: c.name, format: c.format, pricing: c.pricing })),
    canteenEnabled: isCanteenEnabled(tenant.settings),
  }
}
