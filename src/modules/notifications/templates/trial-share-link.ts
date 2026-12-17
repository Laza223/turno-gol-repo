import type { EmailContent } from './index'
import { escapeHtml } from './html-escape'
import { appLink } from './app-link'

export type TrialShareLinkData = {
  ownerName: string
  tenantName: string
  /** Slug del complejo: con él se arma el link público `/{slug}`. */
  slug: string
}

/**
 * Seguimiento de la prueba, días 3 a 6: el complejo ya tiene canchas y
 * horarios, pero no compartió el link ni recibió reservas online.
 */
export function renderTrialShareLink(data: TrialShareLinkData): EmailContent {
  const publicLink = appLink(`/${data.slug}`)
  const subject = `El link de reservas de ${data.tenantName} está listo para compartir`
  const html = `
<!DOCTYPE html>
<html lang="es">
<body style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#1e293b">
  <h2 style="color:#0369a1">Tus jugadores todavía no tienen tu link</h2>
  <p>Hola ${escapeHtml(data.ownerName)},</p>
  <p><strong>${escapeHtml(data.tenantName)}</strong> ya tiene canchas y horarios cargados. Falta que tus jugadores sepan dónde reservar.</p>
  <p>Este es tu link.</p>
  <p style="background:#f1f5f9;padding:12px 16px;border-radius:6px;word-break:break-all"><a href="${publicLink}" style="color:#0369a1">${escapeHtml(publicLink)}</a></p>
  <p>Pegalo en tu estado de WhatsApp y en la bio de Instagram. El que entra ve tus horarios libres, reserva solo y el turno cae directo en tu grilla.</p>
  <p style="text-align:center;margin:24px 0">
    <a href="${publicLink}" style="background:#0369a1;color:#fff;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:600">Ver mi página de reservas</a>
  </p>
  <p style="color:#64748b;font-size:14px">El equipo de TurnoGol</p>
</body>
</html>`
  const text = `Tus jugadores todavía no tienen tu link\n\nHola ${data.ownerName},\n\n${data.tenantName} ya tiene canchas y horarios cargados. Falta que tus jugadores sepan dónde reservar.\n\nEste es tu link.\n${publicLink}\n\nPegalo en tu estado de WhatsApp y en la bio de Instagram. El que entra ve tus horarios libres, reserva solo y el turno cae directo en tu grilla.\n\nEl equipo de TurnoGol`
  return { subject, html, text }
}
