import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import { buildWhatsappUrl } from '@/lib/whatsapp'
import { cn } from '@/lib/utils'

/**
 * Un teléfono del panel que se toca para escribir por WhatsApp (auditoría mobile
 * 2026-12, P12). Antes era texto en el detalle de reserva y en la ficha, y el
 * WhatsApp del cliente solo se abría desde cuatro botones sueltos.
 *
 * Sin número marcable queda como texto: un `wa.me` roto es peor que ninguno.
 */
export function PhoneLink({
  phone,
  fallback = '—',
  className,
}: {
  phone: string | null | undefined
  /** Lo que se ve sin teléfono. */
  fallback?: string
  className?: string
}) {
  if (!phone) return <span className={className}>{fallback}</span>
  const href = buildWhatsappUrl(phone)
  if (!href) return <span className={className}>{phone}</span>
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Escribir por WhatsApp a ${phone}`}
      className={cn(
        '-my-2 inline-flex min-h-11 items-center gap-1.5 rounded-md font-medium text-emerald-800 underline-offset-4 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring dark:text-emerald-300',
        className,
      )}
    >
      <WhatsappIcon aria-hidden className="h-4 w-4 shrink-0" />
      {phone}
    </a>
  )
}
