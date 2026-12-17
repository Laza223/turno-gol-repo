import type { EmailContent } from './index'
import { escapeHtml } from './html-escape'
import { appLink } from './app-link'
import { SUPPORT_WHATSAPP_URL } from '@/shared/constants'

export type TrialWeekOneData = {
  ownerName: string
  tenantName: string
  slug: string
  /** `active` = cargó turnos o recibió reservas; `idle` = todavía no usó la grilla. */
  variant: 'active' | 'idle'
  /** Turnos cargados por el complejo desde que arrancó la prueba, sin cancelados. */
  staffBookings: number
  /** Reservas online desde que arrancó la prueba. */
  onlineBookings: number
}

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

/**
 * Seguimiento de la prueba, días 7 a 13: balance de la primera semana. Dos
 * versiones: al que la usó se le muestra lo que hizo y el paso que sigue; al
 * que no, se le ofrece cargarle el cuaderno.
 */
export function renderTrialWeekOne(data: TrialWeekOneData): EmailContent {
  // `content` llega del JSONB de `notifications`: el tipo no garantiza nada en
  // runtime, así que un número que no es número cae en cero.
  const staffBookings = Number.isFinite(data.staffBookings) ? data.staffBookings : 0
  const onlineBookings = Number.isFinite(data.onlineBookings) ? data.onlineBookings : 0
  const publicLink = appLink(`/${data.slug}`)

  if (data.variant === 'idle') {
    const subject = `¿Te damos una mano con ${data.tenantName}?`
    const html = `
<!DOCTYPE html>
<html lang="es">
<body style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#1e293b">
  <h2 style="color:#0369a1">¿Te damos una mano para arrancar?</h2>
  <p>Hola ${escapeHtml(data.ownerName)},</p>
  <p>Pasó una semana y <strong>${escapeHtml(data.tenantName)}</strong> todavía no tiene turnos cargados.</p>
  <p>Si no tuviste tiempo, mandanos una foto de tu cuaderno o de tu planilla y te dejamos los fijos cargados. Vos seguís atendiendo el complejo.</p>
  <p style="text-align:center;margin:24px 0">
    <a href="${SUPPORT_WHATSAPP_URL}" style="background:#15803d;color:#fff;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:600">Escribinos por WhatsApp</a>
  </p>
  <p style="color:#64748b;font-size:14px">Si preferís cargarlos vos, entrá a <a href="${appLink('/grilla')}" style="color:#0369a1">tu grilla</a>.</p>
  <p style="color:#64748b;font-size:14px">El equipo de TurnoGol</p>
</body>
</html>`
    const text = `¿Te damos una mano para arrancar?\n\nHola ${data.ownerName},\n\nPasó una semana y ${data.tenantName} todavía no tiene turnos cargados.\n\nSi no tuviste tiempo, mandanos una foto de tu cuaderno o de tu planilla y te dejamos los fijos cargados. Vos seguís atendiendo el complejo.\n\nEscribinos por WhatsApp\n${SUPPORT_WHATSAPP_URL}\n\nSi preferís cargarlos vos, entrá a tu grilla\n${appLink('/grilla')}\n\nEl equipo de TurnoGol`
    return { subject, html, text }
  }

  const nextHtml =
    onlineBookings === 0
      ? `<p>Todavía no entró ninguna reserva online. Pegá tu link en tu estado de WhatsApp y en la bio de Instagram para que tus jugadores reserven solos.</p>
  <p style="background:#f1f5f9;padding:12px 16px;border-radius:6px;word-break:break-all"><a href="${publicLink}" style="color:#0369a1">${escapeHtml(publicLink)}</a></p>`
      : `<p>Lo que sigue son tus fijos. Los cargás una sola vez, con su día, su hora y su cancha, y desde ahí aparecen solos en tu grilla todas las semanas.</p>`
  const nextText =
    onlineBookings === 0
      ? `Todavía no entró ninguna reserva online. Pegá tu link en tu estado de WhatsApp y en la bio de Instagram para que tus jugadores reserven solos.\n${publicLink}`
      : `Lo que sigue son tus fijos. Los cargás una sola vez, con su día, su hora y su cancha, y desde ahí aparecen solos en tu grilla todas las semanas.`

  const staffLine = count(
    staffBookings,
    'turno cargado en la grilla',
    'turnos cargados en la grilla',
  )
  const onlineLine = count(onlineBookings, 'reserva online', 'reservas online')

  const subject = `La primera semana de ${data.tenantName} en TurnoGol`
  const html = `
<!DOCTYPE html>
<html lang="es">
<body style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#1e293b">
  <h2 style="color:#0369a1">Tu primera semana</h2>
  <p>Hola ${escapeHtml(data.ownerName)},</p>
  <p>Así viene <strong>${escapeHtml(data.tenantName)}</strong> desde que arrancaste.</p>
  <ul>
    <li><strong>${staffLine}</strong></li>
    <li><strong>${onlineLine}</strong></li>
  </ul>
  ${nextHtml}
  <p style="text-align:center;margin:24px 0">
    <a href="${appLink('/dashboard')}" style="background:#0369a1;color:#fff;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:600">Abrir mi panel</a>
  </p>
  <p style="color:#64748b;font-size:14px">El equipo de TurnoGol</p>
</body>
</html>`
  const text = `Tu primera semana\n\nHola ${data.ownerName},\n\nAsí viene ${data.tenantName} desde que arrancaste.\n\n${staffLine}\n${onlineLine}\n\n${nextText}\n\nTu panel\n${appLink('/dashboard')}\n\nEl equipo de TurnoGol`
  return { subject, html, text }
}
