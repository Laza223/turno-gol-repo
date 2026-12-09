import { type NextRequest, NextResponse } from 'next/server'
import { createHmac } from 'node:crypto'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { getStaffTenant } from '@/modules/tenants/tenant.service'
import { getStaffRole } from '@/modules/staff/staff.service'
import {
  BLOCKED_TENANT_STATUSES,
  isExpiredStatus,
  READ_ONLY_TENANT_STATUSES,
} from '@/modules/tenants/tenant.lifecycle'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Conectar MercadoPago es Configuración/facturación: solo admin (audit_report.md
// 3-04/3-08/3-17) — un manager podría re-vincular el MP del tenant.
export async function GET(req: NextRequest): Promise<NextResponse> {
  const user = await extractAuthUser()
  if (!user || user.type !== 'staff' || !user.staffUserId) {
    return NextResponse.redirect(new URL('/login', req.url))
  }

  const tenant = await getStaffTenant(user.staffUserId, user.tenantId)
  if (!tenant) {
    return NextResponse.redirect(new URL('/onboarding', req.url))
  }

  const role = await getStaffRole(tenant.id, user.staffUserId)
  if (role !== 'admin') {
    return NextResponse.redirect(new URL('/dashboard?error=mp_forbidden', req.url))
  }

  // Conectar MP escribe las credenciales del complejo: en solo lectura
  // (decisión 2026-10-22) o bloqueado no arranca, igual que una Server Action
  // (`requireAdminStaff`). Basta con cortar acá: el callback solo acepta un
  // `state` firmado por este handler, que vence a los 10 minutos.
  if (BLOCKED_TENANT_STATUSES.has(tenant.status)) {
    return NextResponse.redirect(new URL('/suspended', req.url))
  }
  if (READ_ONLY_TENANT_STATUSES.has(tenant.status)) {
    return NextResponse.redirect(new URL('/reactivar', req.url))
  }
  // Borrador (migr. 126): las credenciales de MP las conecta el dueño, después
  // de reclamarlo. Nunca se escriben sobre un complejo sin dueño.
  if (tenant.status === 'draft') {
    return NextResponse.redirect(new URL('/dashboard?error=mp_forbidden', req.url))
  }
  // Plan no activo: sin reserva online, no hay seña que cobrar con MP.
  if (isExpiredStatus(tenant.status)) {
    return NextResponse.redirect(new URL('/reactivar', req.url))
  }

  const clientId = process.env.MP_CLIENT_ID
  if (!clientId) {
    return NextResponse.redirect(
      new URL('/settings/reservas?error=mp_not_configured#mercado-pago', req.url),
    )
  }

  // Falla CERRADO: sin la variable, NUNCA se firma con clave vacía (un valor
  // que cualquiera puede reproducir). El `?? ''` de antes dejaba la protección
  // anti-CSRF apagada en silencio en vez de romper el flujo (hallazgo #5,
  // campaña de mutación — mismo patrón que el incidente de ENCRYPTION_KEY).
  const secret = process.env.MP_CLIENT_SECRET
  if (!secret) {
    return NextResponse.redirect(
      new URL('/settings/reservas?error=mp_config_missing#mercado-pago', req.url),
    )
  }
  const payload = Buffer.from(`${tenant.id}:${Date.now()}`).toString('base64url')
  const sig = createHmac('sha256', secret).update(payload).digest('base64url')
  const state = `${payload}.${sig}`

  const appUrl = process.env.NEXT_PUBLIC_APP_URL
  if (!appUrl) {
    return NextResponse.redirect(
      new URL('/settings/reservas?error=mp_config_missing#mercado-pago', req.url),
    )
  }
  const redirectUri = `${appUrl}/api/mp/callback`

  // Host de Argentina a propósito: `auth.mercadopago.com` (sin `.com.ar`) mete
  // un interstitial "Seleccione el país" antes de la pantalla de autorizar, y
  // recién después valida la redirect_uri. Un click de fricción evitable en el
  // camino de la plata, para un producto que sólo opera en Argentina.
  const mpAuthUrl = new URL('https://auth.mercadopago.com.ar/authorization')
  mpAuthUrl.searchParams.set('client_id', clientId)
  mpAuthUrl.searchParams.set('response_type', 'code')
  mpAuthUrl.searchParams.set('platform_id', 'mp')
  mpAuthUrl.searchParams.set('state', state)
  mpAuthUrl.searchParams.set('redirect_uri', redirectUri)

  return NextResponse.redirect(mpAuthUrl)
}
