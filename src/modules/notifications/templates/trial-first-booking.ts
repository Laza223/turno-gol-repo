import type { EmailContent } from './index'
import { escapeHtml } from './html-escape'
import { appLink } from './app-link'

export type TrialFirstBookingData = {
  ownerName: string
  tenantName: string
  slug: string
}

/**
 * Seguimiento de la prueba: entró la primera reserva online del complejo. Sale
 * a la mañana siguiente y no en el momento, porque en el momento ya llega el
 * mail de reserva nueva (`admin_new_booking`). No lleva datos del jugador.
 */
export function renderTrialFirstBooking(data: TrialFirstBookingData): EmailContent {
  const publicLink = appLink(`/${data.slug}`)
  const subject = `Entró la primera reserva online de ${data.tenantName}`
  const html = `
<!DOCTYPE html>
<html lang="es">
<body style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#1e293b">
  <h2 style="color:#15803d">Tu primera reserva online</h2>
  <p>Hola ${escapeHtml(data.ownerName)},</p>
  <p>Un jugador reservó solo en <strong>${escapeHtml(data.tenantName)}</strong> desde tu link, sin escribirte. El turno ya está en tu grilla.</p>
  <p>Cuanta más gente tenga tu link, más turnos entran así. Volvé a pegarlo en tu estado de WhatsApp y en Instagram.</p>
  <p style="background:#f1f5f9;padding:12px 16px;border-radius:6px;word-break:break-all"><a href="${publicLink}" style="color:#0369a1">${escapeHtml(publicLink)}</a></p>
  <p style="text-align:center;margin:24px 0">
    <a href="${appLink('/grilla')}" style="background:#0369a1;color:#fff;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:600">Abrir mi grilla</a>
  </p>
  <p style="color:#64748b;font-size:14px">El equipo de TurnoGol</p>
</body>
</html>`
  const text = `Tu primera reserva online\n\nHola ${data.ownerName},\n\nUn jugador reservó solo en ${data.tenantName} desde tu link, sin escribirte. El turno ya está en tu grilla.\n\nCuanta más gente tenga tu link, más turnos entran así. Volvé a pegarlo en tu estado de WhatsApp y en Instagram.\n${publicLink}\n\nTu grilla\n${appLink('/grilla')}\n\nEl equipo de TurnoGol`
  return { subject, html, text }
}
