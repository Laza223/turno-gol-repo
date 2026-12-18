import type { ReactNode } from 'react'
import Link from 'next/link'
import { WarningIcon } from '@phosphor-icons/react/ssr'
import ReservaShell from '@/components/booking/ReservaDarkShell'
import { buttonVariants } from '@/components/ui/button'
import { PORTAL_LINK } from '@/components/world/portal-auth-styles'
import { buildFichaHref } from '@/lib/booking/reserve-url'
import { formatDayHeader } from '@/lib/format'
import { BAN_REASON_LABELS } from '@/shared/ban-reasons'
import { cn } from '@/lib/utils'

export type CheckoutErrorCode =
  | 'banned'
  | 'too_many_holds'
  | 'rate_limited'
  | 'unavailable'
  | 'date_out_of_range'
  | 'too_soon'
  | 'name_invalid'
  | 'phone_invalid'

const NOTICE_LINK = cn(
  PORTAL_LINK,
  'inline-flex min-h-11 items-center text-sm font-semibold text-portal-ink underline underline-offset-4',
)

/**
 * Aviso del checkout, en vidrio pintado con el tinte del error (`--portal-bad-*`, `.rv-notice`).
 * Todo lo que se avisa acá frena la reserva, así que es un error y no una advertencia: el ámbar es
 * de la escasez ("Queda 1") y de nada más. Dice qué pasó y deja una salida, salvo que ya esté en el lugar correcto (un aviso sin salida
 * obliga a usar el "atrás" del navegador).
 */
function Notice({
  href,
  action,
  children,
}: {
  href?: string
  action?: string
  children: ReactNode
}) {
  return (
    <div role="alert" className="rv-notice">
      <WarningIcon aria-hidden />
      <div>
        <p className="text-base">{children}</p>
        {href && action && (
          <Link href={href} className={NOTICE_LINK}>
            {action}
          </Link>
        )}
      </div>
    </div>
  )
}

function formatBannedUntilArt(iso: string): string | null {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleDateString('es-AR', {
    day: 'numeric',
    month: 'short',
    timeZone: 'America/Argentina/Buenos_Aires',
  })
}

/**
 * Los avisos que son un texto y, a lo sumo, una salida. `exit` dice adónde: `turn` = elegir otro
 * turno (la misma ficha que el "Volver"); `mis-reservas` = la reserva que espera la seña; sin
 * `exit` = ya está en el lugar correcto (esperar, o corregir los campos de abajo y reintentar).
 */
const NOTICES: Record<
  Exclude<CheckoutErrorCode, 'banned'>,
  { text: string; exit?: 'turn' | 'mis-reservas' }
> = {
  // Otro turno daría el mismo error: la salida es pagar o ver la reserva que está esperando.
  too_many_holds: {
    text: 'Tenés reservas esperando el pago de la seña en este complejo. Pagalas o esperá unos minutos a que se liberen.',
    exit: 'mis-reservas',
  },
  rate_limited: { text: 'Estás yendo muy rápido. Esperá unos segundos e intentá de nuevo.' },
  unavailable: {
    text: 'Este turno no se pudo reservar. Puede que alguien lo haya tomado. Probá con otro horario u otra cancha.',
    exit: 'turn',
  },
  date_out_of_range: {
    text: 'Ese día ya no se puede reservar online. Elegí otro turno.',
    exit: 'turn',
  },
  too_soon: {
    text: 'Este complejo pide reservar con más anticipación. Elegí un turno más adelante.',
    exit: 'turn',
  },
  name_invalid: { text: 'Revisá tu nombre y tu apellido. Solo letras, y al menos 2 en cada uno.' },
  phone_invalid: {
    text: 'El teléfono no parece completo. Poné el código de área y el número, o dejalo vacío.',
  },
}

/**
 * Banner de error del checkout — `createBookingAndCheckout` redirige de vuelta
 * a `/reservar?error=<code>` cuando la Server Action falla (booking.errors.ts).
 * Sin `error` (o un código desconocido) no renderiza nada.
 */
export function CheckoutErrorBanner({
  turnHref,
  error,
  until,
  reason,
}: {
  /**
   * La salida de "Elegir otro turno": la misma ficha que el "Volver" de la página, con el día, la
   * hora y el formato que eligió (a esa hora puede haber otra cancha libre). La arma la page.
   */
  turnHref: string
  error: CheckoutErrorCode | string | undefined
  /** ISO — solo aplica a `error=banned`, cuándo termina el softban. */
  until?: string
  /**
   * Motivo real del ban (ENS-10). `checkPlayerBanned` lo calcula (ban global,
   * ban manual del complejo o el softban automático de `applyNoShowStrike`);
   * antes se asumía siempre "ausencias", que es falso para un ban manual con
   * otro motivo. R3-5: NUNCA lo pasa `page.tsx` desde el query string — lo
   * relee de DB server-side vía `getActiveBanReason` (misma fuente que
   * `checkPlayerBanned`), porque un `?reason=...` en la URL es fabricable
   * (ingeniería social en dominio legítimo) y se filtra a logs/referrers.
   */
  reason?: string
}) {
  if (error === 'banned') {
    const untilLabel = until ? formatBannedUntilArt(until) : null
    // El bloqueo es del complejo, no de TurnoGol: lo dice como tal, con el motivo si hay uno.
    const sentence = untilLabel
      ? `No podés reservar en este complejo hasta el ${untilLabel}.`
      : 'No podés reservar en este complejo.'
    // "Otro motivo" no le dice nada a la persona: se avisa el bloqueo sin motivo.
    const shownReason = reason === BAN_REASON_LABELS.other ? undefined : reason
    return (
      // Reservar en OTRO turno de este complejo daría el mismo error: la salida es otro complejo.
      <Notice href="/explorar" action="Buscar otro complejo">
        {shownReason ? `${sentence} Motivo: ${shownReason.replace(/\.$/, '')}.` : sentence}
      </Notice>
    )
  }
  const notice = error ? NOTICES[error as Exclude<CheckoutErrorCode, 'banned'>] : undefined
  if (!notice) return null
  const exit =
    notice.exit === 'turn'
      ? { href: turnHref, action: 'Elegir otro turno' }
      : notice.exit === 'mis-reservas'
        ? { href: '/mis-reservas', action: 'Ver mis reservas' }
        : {}
  return <Notice {...exit}>{notice.text}</Notice>
  return null
}

/** Por qué no se puede mostrar la pantalla de confirmar. Cada uno dice qué pasó y adónde seguir. */
export type CheckoutInvalidKind =
  | 'no-online'
  | 'missing'
  | 'not-found'
  | 'taken'
  | 'taken-on-return'

const INVALID: Record<CheckoutInvalidKind, { title: string; message?: string; cta: string }> = {
  'no-online': {
    title: 'Este complejo no toma reservas online por ahora',
    message: 'Consultá con el complejo para reservar tu turno.',
    cta: 'Ver el complejo',
  },
  missing: {
    title: 'No pudimos abrir este turno',
    message: 'Falta el día, la hora o la cancha. Elegilos de nuevo desde la página del complejo.',
    cta: 'Elegir un turno',
  },
  'not-found': {
    title: 'No encontramos ese turno',
    message: 'Puede que la cancha o el horario hayan cambiado. Elegí otro turno.',
    cta: 'Elegir otro turno',
  },
  taken: {
    title: 'Ese turno ya no está disponible',
    message: 'Otra persona lo reservó o ya pasó la hora. Elegí otro horario.',
    cta: 'Elegir otro turno',
  },
  // El jugador entró para confirmar (tocó "Continuar" y volvió del ingreso) y alguien se adelantó.
  // Sin mensaje: el título lo dice todo; la salida es el mismo día, sin la hora que ya no está.
  'taken-on-return': {
    title: 'Ese turno se ocupó mientras entrabas',
    cta: 'Ver otros horarios',
  },
}

/**
 * Estado inválido de la pantalla de confirmar, en vidrio (`.empty` del estado "ocupado" de
 * `reservar.html`: título, qué pasó y la salida). Complejo sin reservas online, datos faltantes,
 * turno inexistente o ya no libre). `ReservarPage` lo usa antes de validar el slot. La salida de
 * "no encontramos" y "ya no está" es la misma ficha que el "Volver" (`turnHref`): con el día, la
 * hora y el formato que eligió, no la ficha pelada. La de "se ocupó mientras entrabas" es la ficha
 * de ese día SIN la hora (`turnHref` la arma la page) y lo dice con el día: "Ver otras horas del
 * sábado 14 de marzo".
 */
export function CheckoutInvalidState({
  slug,
  kind,
  turnHref,
  date,
}: {
  slug: string
  kind: CheckoutInvalidKind
  /** Solo se usa en los estados donde el turno ya se validó (`not-found`, `taken` y `taken-on-return`). */
  turnHref?: string
  /** YYYY-MM-DD: el día que nombra la salida de `taken-on-return`. */
  date?: string
}) {
  const { title, message, cta } = INVALID[kind]
  const href =
    (kind === 'not-found' || kind === 'taken' || kind === 'taken-on-return'
      ? turnHref
      : undefined) ?? buildFichaHref(slug, {})
  const label = kind === 'taken-on-return' && date ? `${cta} del ${formatDayHeader(date)}` : cta
  return (
    <ReservaShell>
      <div className="grid min-h-[50dvh] content-center">
        <section aria-labelledby="checkout-invalid-title" className="rv-empty glass-painted">
          <h1 id="checkout-invalid-title" className="rv-h2">
            {title}
          </h1>
          {message && <p className="rv-sub">{message}</p>}
          <Link
            transitionTypes={['nav-back']}
            href={href}
            className={cn(buttonVariants({ variant: 'pill', size: 'pill' }), 'mt-3')}
          >
            {label}
          </Link>
        </section>
      </div>
    </ReservaShell>
  )
}
