import type { EmailContent } from './index'
import { escapeHtml } from './html-escape'
import { appLink } from './app-link'
import { contactWhatsappUrl } from '@/lib/contact'

/**
 * Saludo de los mails al dueño. Los workers mandaban `ownerName ?? 'Hola'` y la
 * plantilla armaba "Hola {nombre},": sin nombre cargado salía "Hola Hola,".
 * Ahora mandan `''`, y las filas viejas que ya están encoladas con `'Hola'`
 * (el `content` sale del JSONB, así que el tipo no rige) caen igual en "Hola,".
 */
export function greeting(name: unknown): string {
  const clean = typeof name === 'string' ? name.trim() : ''
  if (clean === '' || clean.toLowerCase() === 'hola') return 'Hola,'
  return `Hola ${clean},`
}

/** Link a una pantalla del panel con la marca de qué mail lo trajo (para medir clics). */
export function mailLink(path: string, campaign: string): string {
  const sep = path.includes('?') ? '&' : '?'
  return appLink(`${path}${sep}utm_source=mail&utm_campaign=${encodeURIComponent(campaign)}`)
}

/** WhatsApp de TurnoGol. Los mails salen de no-reply@: no se pueden responder. */
export function supportWhatsapp(message?: string): string {
  return contactWhatsappUrl(message)
}

/** Un párrafo, o una lista con viñetas. Todo va en texto plano: se escapa al armar el html. */
export type MailBlock = string | { list: string[] }

export type MailButton = { label: string; href: string }

/**
 * Cuerpo común de los mails de plan y cuenta al dueño: saludo, párrafos, un botón
 * principal (o una columna de botones, para elegir un motivo), párrafos de cierre,
 * la línea de ayuda por WhatsApp y la firma. El preview es el texto que muestra la
 * bandeja de entrada debajo del asunto.
 */
export function renderLifecycleMail(args: {
  subject: string
  preview: string
  ownerName: unknown
  body: MailBlock[]
  cta?: MailButton
  choices?: MailButton[]
  after?: MailBlock[]
  /** Por defecto sí. Se apaga cuando el botón principal ya es el WhatsApp. */
  helpLine?: boolean
}): EmailContent {
  const { subject, preview, body, cta, choices = [], after = [], helpLine = true } = args
  const hello = greeting(args.ownerName)
  const help = supportWhatsapp()

  const blockHtml = (b: MailBlock): string =>
    typeof b === 'string'
      ? `<p>${escapeHtml(b)}</p>`
      : `<ul>${b.list.map((li) => `<li style="margin-bottom:6px">${escapeHtml(li)}</li>`).join('')}</ul>`
  const blockText = (b: MailBlock): string =>
    typeof b === 'string' ? b : b.list.map((li) => `- ${li}`).join('\n')

  const button = (b: MailButton, primary: boolean): string =>
    `<p style="text-align:center;margin:${primary ? '24px' : '10px'} 0"><a href="${escapeHtml(b.href)}" style="display:inline-block;min-width:240px;background:${primary ? '#0369a1' : '#f1f5f9'};color:${primary ? '#fff' : '#0f172a'};padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:600">${escapeHtml(b.label)}</a></p>`

  const html = `
<!DOCTYPE html>
<html lang="es">
<body style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#1e293b;line-height:1.5">
  <div style="display:none;max-height:0;overflow:hidden">${escapeHtml(preview)}</div>
  <p>${escapeHtml(hello)}</p>
  ${body.map(blockHtml).join('\n  ')}
  ${cta ? button(cta, true) : ''}
  ${choices.map((c) => button(c, false)).join('\n  ')}
  ${after.map(blockHtml).join('\n  ')}
  ${helpLine ? `<p style="color:#64748b;font-size:14px">¿Dudas? <a href="${escapeHtml(help)}" style="color:#0369a1">Escribinos por WhatsApp</a> y te ayudamos.</p>` : ''}
  <p style="color:#64748b;font-size:14px">El equipo de TurnoGol</p>
</body>
</html>`

  const text = [
    hello,
    '',
    ...body.map(blockText).flatMap((t) => [t, '']),
    ...(cta ? [`${cta.label}: ${cta.href}`, ''] : []),
    ...choices.flatMap((c) => [`${c.label}: ${c.href}`]),
    ...(choices.length > 0 ? [''] : []),
    ...after.map(blockText).flatMap((t) => [t, '']),
    ...(helpLine ? [`¿Dudas? Escribinos por WhatsApp: ${help}`, ''] : []),
    'El equipo de TurnoGol',
  ].join('\n')

  return { subject, html, text }
}
