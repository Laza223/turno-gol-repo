import { DEFAULT_EXPIRY_SECONDS } from '@/shared/jobs/definitions'
import type { EmailContent } from './index'
import { escapeHtml } from './html-escape'

export type AdminTransferExpiredData = {
  courtName: string
  date: string
  timeStart: string
  bookingId: string
}

/** Minutos que se guarda un turno mientras entra la seña online. */
const HOLD_MINUTES = DEFAULT_EXPIRY_SECONDS / 60

/**
 * Admin alert (Hallazgo 2): a booking whose deposit payment was still
 * `in_process` in MP when the hold expired. The slot was freed. The payment is
 * not necessarily a bank transfer (checkout excludes them; it can be a card
 * under review), so the copy says "pago".
 */
export function renderAdminTransferExpired(data: AdminTransferExpiredData): EmailContent {
  const subject = `Seña sin acreditar, turno liberado (${data.courtName}, ${data.date})`
  const ref = data.bookingId.slice(0, 8)
  const html = `
<!DOCTYPE html>
<html lang="es">
<body style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#1e293b">
  <h2 style="color:#d97706">La seña no se acreditó a tiempo</h2>
  <p>El pago de una seña quedó en proceso en Mercado Pago y no se acreditó en los <strong>${HOLD_MINUTES} minutos</strong> que se guarda el turno. El horario quedó libre otra vez.</p>
  <table style="width:100%;border-collapse:collapse;margin:16px 0">
    <tr><td style="padding:8px 0;border-bottom:1px solid #e2e8f0;font-weight:600;width:40%">Cancha</td><td style="padding:8px 0;border-bottom:1px solid #e2e8f0">${escapeHtml(data.courtName)}</td></tr>
    <tr><td style="padding:8px 0;border-bottom:1px solid #e2e8f0;font-weight:600">Fecha</td><td style="padding:8px 0;border-bottom:1px solid #e2e8f0">${data.date}</td></tr>
    <tr><td style="padding:8px 0;border-bottom:1px solid #e2e8f0;font-weight:600">Horario</td><td style="padding:8px 0;border-bottom:1px solid #e2e8f0">${data.timeStart}</td></tr>
    <tr><td style="padding:8px 0;font-weight:600">Reserva</td><td style="padding:8px 0">#${ref}</td></tr>
  </table>
  <p>Si el pago se acredita más tarde, te llega un aviso de <strong>pago tardío</strong> y vas a tener que devolverle la plata al jugador.</p>
  <p style="color:#64748b;font-size:14px">— TurnoGol</p>
</body>
</html>`
  const text = `La seña no se acreditó a tiempo\n\nEl pago de una seña quedó en proceso en Mercado Pago y no se acreditó en los ${HOLD_MINUTES} minutos que se guarda el turno. El horario quedó libre otra vez.\n\nCancha: ${data.courtName}\nFecha: ${data.date}\nHorario: ${data.timeStart}\nReserva: #${ref}\n\nSi el pago se acredita más tarde, te llega un aviso de pago tardío y vas a tener que devolverle la plata al jugador.\n\n— TurnoGol`
  return { subject, html, text }
}
