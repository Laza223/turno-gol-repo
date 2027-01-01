'use client'

import Link from 'next/link'
import { unstable_rethrow, useRouter } from 'next/navigation'
import { Fragment, startTransition, useState, useTransition, type CSSProperties } from 'react'
import {
  ArrowCounterClockwiseIcon,
  CaretRightIcon,
  CompassIcon,
  CreditCardIcon,
  NavigationArrowIcon,
  PlusIcon,
  SwordIcon,
} from '@phosphor-icons/react/ssr'
import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import { formatLabel } from '@/components/public/courtFacets'
import { Button, buttonVariants } from '@/components/ui/button'
import { Pager } from '@/components/ui/pager'
import { SubmitButton } from '@/components/ui/submit-button'
import { bookingCode } from '@/lib/booking-code'
import { buildFichaHref, buildReservaHref } from '@/lib/booking/reserve-url'
import { formatArs } from '@/lib/format'
import type { StatusTone } from '@/lib/status-tone'
import { resolveTenantContact } from '@/lib/tenant-contact'
import { cn } from '@/lib/utils'
import { isDepositPaid } from '@/modules/bookings/booking.player-card'
import { fijoHeading } from '@/modules/rival/fijo-display'
import {
  fijoPointsLine,
  homeMatchBadge,
  homeMatchState,
  hoyHeadline,
  myPlaceLine,
  quotaSide,
  weekdayDay,
} from '@/modules/rival/hoy-display'
import type { Home, HomeBoardMatch, HomeFijo, HomeMatch } from '@/modules/rival/hoy.types'
import { matchdayDayTime } from '@/modules/rival/matchday-display'
import type { MatchdayRole } from '@/modules/rival/matchday.schema'
import { RIVAL_OFFLINE_MESSAGE } from '@/modules/rival/rival-copy'
import { isInRivalStartWindow } from '@/modules/rival/rival-window'
import type { PlayedMatch } from '@/modules/rival/safety.types'
import { searchSummary } from '@/modules/rival/search-display'
import type { SearchListItem } from '@/modules/rival/search.types'
import { addDays } from '@/shared/dates/art'
import {
  CancelBookingButton,
  type CancelMyBookingAction,
} from '../mis-reservas/CancelBookingButton'
import { LeaveReviewButton } from '../mis-reservas/LeaveReviewButton'
import type { PayDepositAction } from '../mis-reservas/MisReservasView'
import { RefundContactPanel } from '../mis-reservas/RefundContactPanel'
import { playerBookingVisual } from '../mis-reservas/status-visual'
import type { AcceptCardAndJoinAction, JoinMatchdayAction } from '../rival/matchday-actions'
import { GlassNicknameSheet } from './GlassNicknameSheet'
import {
  buildHistoryTimeline,
  buildUpcomingTimeline,
  pickUrgentNotice,
  type HoyBookingRow,
  type HoyUpcomingItem,
  type HoyUrgentNotice,
} from './hoy-unified'
import '@/components/world/portal-app.css'
import '@/components/booking/reserva.css'
import './hoy.css'

const AR_TZ = 'America/Argentina/Buenos_Aires'

const TAG_BY_TONE: Record<StatusTone, string> = {
  success: '',
  brand: '',
  info: '',
  warning: 'pa-tag--warn',
  destructive: 'pa-tag--bad',
  neutral: 'pa-tag--off',
  plus: 'pa-tag--off',
}

const RESERVE_AGAIN_STATUSES: ReadonlySet<string> = new Set([
  'completed',
  'canceled_refunded',
  'canceled_no_refund',
  'expired',
  'no_show',
])

const PRICE_STATUSES: ReadonlySet<string> = new Set([
  'confirmed',
  'pending_payment',
  'completed',
  'no_show',
])

const LINK = cn(
  buttonVariants({ variant: 'pill-link', size: 'pill-sm' }),
  'min-h-11 px-3.5 text-sm',
)

const rise = (i: number) => ({ '--i': Math.min(i, 10) }) as CSSProperties

function formatDate(dateStr: string): string {
  const parts = new Intl.DateTimeFormat('es-AR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: AR_TZ,
  }).formatToParts(new Date(`${dateStr}T12:00:00Z`))
  const pick = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return `${pick('weekday')} ${pick('day')} ${pick('month')}`
}

function dayLabel(date: string, today: string): string {
  if (date === today) return 'Hoy'
  if (date === addDays(today, 1)) return 'Mañana'
  const year = date.slice(0, 4)
  return year === today.slice(0, 4) ? formatDate(date) : `${formatDate(date)} ${year}`
}

function pageHref(tab: 'proximos' | 'historial', page: number): string {
  const search = new URLSearchParams()
  if (tab === 'historial') search.set('tab', tab)
  if (page > 0) search.set('pagina', String(page + 1))
  const qs = search.toString()
  return qs ? `/hoy?${qs}` : '/hoy'
}

function statusNote(b: HoyBookingRow): string | null {
  switch (b.status) {
    case 'pending_payment':
      if (b.pay_deposit === 'processing')
        return 'Tu pago se está procesando. Si se aprueba, el turno queda confirmado.'
      if (b.pay_deposit === 'open')
        return 'Falta pagar la seña. Si no se paga a tiempo, el turno se libera.'
      if (b.pay_deposit === 'unavailable')
        return 'Por ahora no se puede pagar la seña desde acá. Escribile al complejo.'
      return 'Se terminó el tiempo para pagar la seña. El turno se está liberando.'
    case 'expired':
      return 'No se pagó la seña a tiempo, así que el turno se liberó.'
    case 'no_show':
      return 'No te presentaste a este turno y el complejo lo marcó. Si fue un error, escribile al complejo.'
    case 'canceled_refunded':
    case 'canceled_no_refund':
      if (b.canceled_by === 'player') return 'La cancelaste vos.'
      if (b.canceled_by === 'admin' || b.canceled_by === 'system') return 'La canceló el complejo.'
      return null
    case 'confirmed':
      return b.ended ? 'Este turno ya terminó.' : null
    default:
      return null
  }
}

function payNote(b: HoyBookingRow): string[] {
  const price = b.price_snapshot != null && PRICE_STATUSES.has(b.status) ? b.price_snapshot : null
  if (b.status === 'confirmed') {
    if (!isDepositPaid(b.deposit_status)) {
      return price != null
        ? ['Se paga en el complejo', `Turno ${formatArs(price)}`]
        : ['Se paga en el complejo']
    }
    const paid = `Seña pagada ${formatArs(b.deposit_amount)}`
    if (price == null) return [paid, 'Resto en el complejo']
    const rest = price - b.deposit_amount
    return rest > 0 ? [paid, `Falta ${formatArs(rest)}`] : [paid]
  }
  return price != null ? [`Turno ${formatArs(price)}`] : []
}

type JoinCallbacks = {
  myName: string
  joinAction?: JoinMatchdayAction
  acceptCardAndJoinAction?: AcceptCardAndJoinAction
}

function useHoyJoin(code: string, { joinAction, acceptCardAndJoinAction }: JoinCallbacks) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, startAction] = useTransition()
  const [askCard, setAskCard] = useState<MatchdayRole | null>(null)

  function join(role: MatchdayRole) {
    if (!joinAction) return
    setError(null)
    startAction(async () => {
      try {
        const res = await joinAction(code, role)
        if (res.success) {
          router.refresh()
          return
        }
        startTransition(() => {
          if ('code' in res && res.code === 'welcome_required') setAskCard(role)
          else setError(res.error)
        })
      } catch (err) {
        unstable_rethrow(err)
        startTransition(() => setError(RIVAL_OFFLINE_MESSAGE))
      }
    })
  }

  async function acceptAndJoin(nickname: string): Promise<{ error: string } | null> {
    if (!acceptCardAndJoinAction) return { error: RIVAL_OFFLINE_MESSAGE }
    const role = askCard ?? 'field'
    const res = await acceptCardAndJoinAction(code, role, nickname)
    if (!res.success) return { error: res.error }
    setAskCard(null)
    router.refresh()
    return null
  }

  return {
    error,
    pending,
    join,
    acceptAndJoin,
    askingCard: askCard !== null,
    closeCard: () => setAskCard(null),
  }
}

function UrgentNoticeBanner({
  notice,
  payDepositAction,
}: {
  notice: HoyUrgentNotice
  payDepositAction?: PayDepositAction
}) {
  if (notice.kind === 'pending_payment') {
    const b = notice.booking
    const canPay = b.pay_deposit === 'open' && payDepositAction != null
    return (
      <section
        aria-label="Falta pagar la seña"
        className="pa-note pa-note--warn hoy-urgent rv-rise"
        style={rise(2)}
      >
        <div className="min-w-0">
          <strong className="block text-[15px] font-semibold">Falta pagar la seña</strong>
          <span className="text-sm text-portal-muted">
            {b.tenant_name} · {b.court_name} · {b.time_start.slice(0, 5)}
          </span>
        </div>
        {canPay ? (
          <form action={payDepositAction}>
            <input type="hidden" name="bookingId" value={b.id} />
            <SubmitButton variant="default" pendingLabel="Abriendo Mercado Pago…">
              <CreditCardIcon aria-hidden />
              Pagar la seña
            </SubmitButton>
          </form>
        ) : (
          <a href={`#reserva-${b.id}`} className={LINK}>
            Ver turno
          </a>
        )}
      </section>
    )
  }

  if (notice.kind === 'canceled_match') {
    return (
      <section
        aria-label="Partido cancelado"
        className="pa-note pa-note--bad hoy-urgent rv-rise"
        style={rise(2)}
      >
        <div className="min-w-0">
          <strong className="block text-[15px] font-semibold">Se canceló el partido</strong>
          <span className="text-sm text-portal-muted">
            {matchdayDayTime(notice.startsAt)} · {notice.label}
          </span>
        </div>
        <Link href={`/rival/p/${notice.code}`} className={LINK}>
          Ver
        </Link>
      </section>
    )
  }

  return (
    <section
      aria-label="Falta el resultado"
      className="pa-note pa-note--warn hoy-urgent rv-rise"
      style={rise(2)}
    >
      <div className="min-w-0">
        <strong className="block text-[15px] font-semibold">Falta el resultado</strong>
        <span className="text-sm text-portal-muted">
          {matchdayDayTime(notice.startsAt).split(' · ')[0]} · {notice.label}
        </span>
      </div>
      <Link href={`/rival/p/${notice.code}`} className={LINK}>
        Cargar resultado
      </Link>
    </section>
  )
}

function MatchQuotaBlock({ match }: { match: HomeMatch }) {
  if (match.bookingState === 'lost') return null
  const side = quotaSide(match)
  return (
    <div className="hoy-quota">
      <div className="hoy-quota__row">
        <span>
          <strong>{match.startersCount}</strong> de {match.maxStarters} van
        </span>
        {match.playing ? null : (
          <em className="hoy-quota__side" data-tone={side.tone}>
            {side.text}
          </em>
        )}
      </div>
      <div className="hoy-meter" aria-hidden="true">
        {Array.from({ length: match.maxStarters }, (_, i) => (
          <i key={i} data-on={i < match.startersCount} />
        ))}
      </div>
    </div>
  )
}

function MatchStatePill({ match }: { match: HomeMatch }) {
  const state = homeMatchState(match)
  if (!state || match.bookingState === 'lost') return null
  // Sin jerga de grilla en la tarjeta principal: `Sin turno reservado` no se muestra como alerta.
  if (match.bookingState === 'unlinked' && !match.playing) return null
  const toneClass =
    state.tone === 'red' ? 'pa-tag--bad' : state.tone === 'amber' ? 'pa-tag--warn' : ''
  return <span className={cn('pa-tag', toneClass)}>{state.label}</span>
}

function BookingSecondaryLinks({
  b,
  featured,
  linkedMatchdayCode,
  cancelAction,
  describedBy,
  showPlainShare,
}: {
  b: HoyBookingRow
  featured: boolean
  linkedMatchdayCode?: string | null
  cancelAction: CancelMyBookingAction
  describedBy: string
  showPlainShare: boolean
}) {
  const when = `${b.time_start.slice(0, 5)} a ${b.time_end.slice(0, 5)}`
  const canCancel = b.status === 'confirmed' && !b.ended
  const canReview = b.status === 'completed' && !b.has_review
  const canReserveAgain = RESERVE_AGAIN_STATUSES.has(b.status)
  const contact =
    b.tenant_contact &&
    (b.status === 'confirmed' || b.status === 'pending_payment' || b.status === 'no_show')
      ? resolveTenantContact(
          b.tenant_contact,
          `Hola ${b.tenant_name}, te escribo por mi turno en ${b.court_name} del ${formatDate(b.starts_on)} a las ${b.time_start.slice(0, 5)}. Código ${bookingCode(b.id)}.`,
        )
      : null
  const contactHref = contact ? (contact.whatsappUrl ?? contact.telHref ?? contact.mailto) : null
  const showDirections = featured && b.directions_href != null
  const showShare = showPlainShare && b.share_href != null

  if (
    !showDirections &&
    !showShare &&
    !contactHref &&
    !canReview &&
    !canReserveAgain &&
    !canCancel
  ) {
    return null
  }

  return (
    <div className="pa-links relative z-10">
      {showDirections ? (
        <a
          href={b.directions_href!}
          target="_blank"
          rel="noopener noreferrer"
          aria-describedby={describedBy}
          className={LINK}
        >
          <NavigationArrowIcon aria-hidden />
          Cómo llegar
        </a>
      ) : null}
      {showShare ? (
        <a
          href={b.share_href!}
          target="_blank"
          rel="noopener noreferrer"
          aria-describedby={describedBy}
          data-ghost
          className={LINK}
        >
          <WhatsappIcon aria-hidden />
          Avisar turno
        </a>
      ) : null}
      {contactHref ? (
        <a
          href={contactHref}
          target={contactHref.startsWith('http') ? '_blank' : undefined}
          rel="noopener noreferrer"
          aria-describedby={describedBy}
          data-ghost
          className={LINK}
        >
          <WhatsappIcon aria-hidden />
          {contact?.whatsappUrl || contact?.mailto === contactHref
            ? 'Escribir al complejo'
            : 'Llamar al complejo'}
        </a>
      ) : null}
      {canReview ? (
        <LeaveReviewButton bookingId={b.id} tenantName={b.tenant_name} describedBy={describedBy} />
      ) : null}
      {canReserveAgain ? (
        <Link
          href={buildFichaHref(b.tenant_slug, { date: b.date, formato: b.court_format })}
          aria-describedby={describedBy}
          data-ghost
          className={LINK}
        >
          <ArrowCounterClockwiseIcon aria-hidden />
          Reservar de nuevo
        </Link>
      ) : null}
      {canCancel ? (
        <CancelBookingButton
          bookingId={b.id}
          courtName={b.court_name}
          dateLabel={formatDate(b.starts_on)}
          timeLabel={when}
          cancellationOutcome={b.cancellation_outcome}
          depositAmountCents={b.deposit_amount}
          lateCancel={b.late_cancel ?? null}
          lastMinuteText={b.last_minute_text ?? null}
          tenantName={b.tenant_name}
          policyHours={b.cancellation_policy_hours}
          isFixed={b.type === 'fixed'}
          linkedMatchdayCode={linkedMatchdayCode}
          describedBy={describedBy}
          action={cancelAction}
        />
      ) : null}
    </div>
  )
}

/** Tarjeta protagonista para un partido RIVAL (suelto, Fijo o unificado con su reserva). */
function ProtagonistMatchCard({
  match,
  booking,
  now,
  cancelAction,
  joinCallbacks,
}: {
  match: HomeMatch
  booking?: HoyBookingRow
  now: Date
  cancelAction: CancelMyBookingAction
  joinCallbacks: JoinCallbacks
}) {
  const joining = useHoyJoin(match.code, joinCallbacks)
  const href = `/rival/p/${match.code}`
  const full = match.startersCount >= match.maxStarters
  const lost = match.bookingState === 'lost'
  const needsConfirm = match.myStatus === null && !lost && !match.playing
  const mine = lost ? null : myPlaceLine(match)
  const headline = hoyHeadline(match.startsAt, now)
  const pay = booking ? payNote(booking) : []
  const whenId = booking ? `reserva-${booking.id}-cuando` : `partido-${match.code}-cuando`
  const whereId = booking ? `reserva-${booking.id}-donde` : `partido-${match.code}-donde`
  const describedBy = `${whenId} ${whereId}`

  return (
    <>
      <article
        id={booking ? `reserva-${booking.id}` : undefined}
        className="pa-bk hoy-hero glass-painted rv-rise mt-5"
        style={rise(2)}
        aria-label={lost ? `Turno cancelado, ${headline}` : headline}
      >
        <div className="pa-bk__top">
          <div className="flex flex-wrap items-center gap-2">
            <span className="pa-tag">{homeMatchBadge(match)}</span>
            {booking ? <span className="pa-tag pa-tag--off">Cancha reservada</span> : null}
            <MatchStatePill match={match} />
          </div>
          {booking ? (
            <Link
              href={buildReservaHref(booking.id, 'exito')}
              className="text-sm font-semibold text-portal-slot-ink underline underline-offset-4"
            >
              Ver turno
            </Link>
          ) : null}
        </div>

        <h2 id={whenId} className="hoy-hero__time">
          {lost ? (
            <>
              Turno cancelado <s>{headline}</s>
            </>
          ) : (
            headline
          )}
        </h2>

        <p id={whereId} className="text-[15px] text-portal-muted">
          <strong className="font-semibold text-portal-ink">{match.tenantName}</strong>
          {match.courtName ? ` · ${match.courtName}` : ''}
          {` · ${formatLabel(match.format)}`}
          {booking?.address ? ` · ${booking.address}` : ''}
        </p>

        <MatchQuotaBlock match={match} />

        {mine ? (
          <p className="text-sm font-semibold text-portal-slot-ink" role="status">
            {mine}
          </p>
        ) : null}

        {needsConfirm ? (
          <div className="grid gap-2">
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="pill"
                size="pill"
                className="flex-1"
                disabled={joining.pending}
                aria-busy={joining.pending || undefined}
                onClick={() => joining.join('field')}
              >
                {joining.pending ? 'Anotándote…' : full ? 'Voy al banco' : 'Voy'}
              </Button>
              {!full && !match.rotatingGoal && match.goalkeepersCount < 2 ? (
                <Button
                  type="button"
                  variant="pill-glass"
                  size="pill"
                  className="flex-none backdrop-filter-none"
                  disabled={joining.pending}
                  onClick={() => joining.join('goalkeeper')}
                >
                  Voy al arco
                </Button>
              ) : null}
            </div>
            <Link href={href} className={cn(LINK, 'justify-self-center')}>
              Ver partido
            </Link>
          </div>
        ) : (
          <Link
            href={href}
            className={cn(buttonVariants({ variant: 'pill', size: 'pill' }), 'w-full')}
          >
            Ver partido
          </Link>
        )}

        {joining.error ? (
          <p role="alert" className="rv-err">
            {joining.error}
          </p>
        ) : null}

        {pay.length > 0 ? (
          <p className="pa-bk__pay tabular-nums">
            {pay.map((part, i) => (
              <Fragment key={part}>
                {i > 0 && ' · '}
                <span className="whitespace-nowrap">{part}</span>
              </Fragment>
            ))}
          </p>
        ) : null}

        {booking ? (
          <div className="border-t border-portal-inner-line pt-3">
            <BookingSecondaryLinks
              b={booking}
              featured
              linkedMatchdayCode={match.code}
              cancelAction={cancelAction}
              describedBy={describedBy}
              showPlainShare={false}
            />
          </div>
        ) : null}
      </article>

      <GlassNicknameSheet
        open={joining.askingCard}
        onOpenChange={(o) => {
          if (!o) joining.closeCard()
        }}
        defaultNickname={joinCallbacks.myName}
        submitLabel={full ? 'Listo, voy al banco' : 'Listo, voy'}
        onSubmit={joining.acceptAndJoin}
      />
    </>
  )
}

/** Tarjeta de una reserva (protagonista o secundaria / historial). */
function BookingGlassCard({
  b,
  today,
  featured,
  index,
  rivalEnabled,
  cancelAction,
  payDepositAction,
}: {
  b: HoyBookingRow
  today: string
  featured: boolean
  index: number
  rivalEnabled: boolean
  cancelAction: CancelMyBookingAction
  payDepositAction?: PayDepositAction
}) {
  const visual = playerBookingVisual(b.status, b.deposit_status)
  const when = `${b.time_start.slice(0, 5)} a ${b.time_end.slice(0, 5)}`
  const whenId = `reserva-${b.id}-cuando`
  const whereId = `reserva-${b.id}-donde`
  const describedBy = `${whenId} ${whereId}`
  const href = b.status === 'confirmed' ? buildReservaHref(b.id, 'exito') : null
  const note = statusNote(b)
  const pay = payNote(b)
  const pendingPayment = b.status === 'pending_payment'
  const canPayDeposit = pendingPayment && b.pay_deposit === 'open' && payDepositAction != null
  const past = RESERVE_AGAIN_STATUSES.has(b.status)
  const initial = Array.from(b.tenant_name.trim())[0]?.toUpperCase() ?? ''

  const canArmRival =
    rivalEnabled &&
    b.status === 'confirmed' &&
    !b.ended &&
    !b.rival_match_code &&
    isInRivalStartWindow(b.starts_on, today)

  const linkedMatchdayCode =
    b.rival_match_source === 'matchday' && b.rival_match_code ? b.rival_match_code : null

  const title = (
    <>
      <span>{dayLabel(b.starts_on, today)}</span>
      {' · '}
      <span className="whitespace-nowrap">{when}</span>
    </>
  )

  return (
    <article
      id={`reserva-${b.id}`}
      className={cn(
        'pa-bk glass-painted rv-rise',
        featured && !past && 'hoy-hero mt-5',
        past && 'pa-bk--past',
      )}
      style={rise(index + 2)}
    >
      <div className="pa-bk__top">
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn('pa-tag', TAG_BY_TONE[visual.tone])}>{visual.label}</span>
          {b.type === 'fixed' ? <span className="pa-tag pa-tag--off">Turno fijo</span> : null}
        </div>
        <div id={whenId} className="pa-bk__when">
          {href ? (
            <Link
              href={href}
              className="rounded-sm after:absolute after:inset-0 after:rounded-[28px] focus-visible:outline-hidden focus-visible:after:outline-2 focus-visible:after:outline-solid focus-visible:after:outline-portal-green"
            >
              {title}
            </Link>
          ) : (
            title
          )}
        </div>
      </div>

      <div id={whereId} className="pa-bk__main">
        <span aria-hidden className="pa-bk__pic">
          {initial}
        </span>
        <div className="min-w-0">
          <span className="pa-bk__name">{b.tenant_name}</span>
          <span className="pa-bk__meta">
            <span>
              {b.court_name} · {formatLabel(b.court_format)}
            </span>
            {featured && b.address !== '' ? (
              <>
                {' · '}
                <span>{b.address}</span>
              </>
            ) : null}
          </span>
        </div>
      </div>

      {pay.length > 0 ? (
        <p className="pa-bk__pay tabular-nums">
          {pay.map((part, i) => (
            <Fragment key={part}>
              {i > 0 && ' · '}
              <span className="whitespace-nowrap">{part}</span>
            </Fragment>
          ))}
        </p>
      ) : null}

      {note ? (
        pendingPayment ? (
          <div
            className={cn(
              'pa-note relative z-10',
              b.pay_deposit !== 'processing' && 'pa-note--warn',
            )}
          >
            <span>{note}</span>
            {canPayDeposit ? (
              <form action={payDepositAction}>
                <input type="hidden" name="bookingId" value={b.id} />
                <SubmitButton
                  variant="default"
                  aria-describedby={describedBy}
                  pendingLabel="Abriendo Mercado Pago…"
                >
                  <CreditCardIcon aria-hidden />
                  Pagar la seña
                </SubmitButton>
              </form>
            ) : null}
          </div>
        ) : (
          <p className="pa-bk__pay">{note}</p>
        )
      ) : null}

      {b.refund ? (
        <div className="pa-note relative z-10">
          <p className="text-base font-semibold text-portal-ink">
            {b.refund.state === 'pending' ? 'Devolución pendiente' : 'Devolución confirmada'}
          </p>
          <RefundContactPanel refund={b.refund} />
        </div>
      ) : null}

      {featured && canArmRival ? (
        <div className="relative z-10 grid gap-1.5">
          <Link
            href={`/rival/armar?reserva=${b.id}`}
            className={cn(buttonVariants({ variant: 'pill', size: 'pill' }), 'w-full')}
          >
            <SwordIcon aria-hidden />
            Armar lista para el grupo
          </Link>
          <p className="rv-small text-center">Armás el link y cada uno confirma con un toque.</p>
        </div>
      ) : null}

      {featured && b.rival_match_code && !past ? (
        <div className="relative z-10">
          <Link
            href={`/rival/p/${b.rival_match_code}`}
            className={cn(buttonVariants({ variant: 'pill', size: 'pill' }), 'w-full')}
          >
            <SwordIcon aria-hidden />
            Ver partido
          </Link>
        </div>
      ) : null}

      <BookingSecondaryLinks
        b={b}
        featured={featured}
        linkedMatchdayCode={linkedMatchdayCode}
        cancelAction={cancelAction}
        describedBy={describedBy}
        showPlainShare={featured && !b.rival_match_code}
      />

      {!featured && (canArmRival || b.rival_match_code) ? (
        <div className="relative z-10 border-t border-portal-inner-line pt-3">
          <Link
            href={
              b.rival_match_code ? `/rival/p/${b.rival_match_code}` : `/rival/armar?reserva=${b.id}`
            }
            data-ghost
            className={LINK}
          >
            <SwordIcon aria-hidden />
            {b.rival_match_code ? 'Ver partido' : 'Armar lista para el grupo'}
          </Link>
        </div>
      ) : null}
    </article>
  )
}

function AfterItemCard({
  item,
  today,
  index,
  rivalEnabled,
  cancelAction,
  payDepositAction,
}: {
  item: HoyUpcomingItem
  today: string
  index: number
  rivalEnabled: boolean
  cancelAction: CancelMyBookingAction
  payDepositAction?: PayDepositAction
}) {
  if (item.kind === 'booking') {
    return (
      <li>
        <BookingGlassCard
          b={item.booking}
          today={today}
          featured={false}
          index={index}
          rivalEnabled={rivalEnabled}
          cancelAction={cancelAction}
          payDepositAction={payDepositAction}
        />
      </li>
    )
  }

  if (item.kind === 'linked') {
    const { booking, match } = item
    const when = `${booking.time_start.slice(0, 5)} a ${booking.time_end.slice(0, 5)}`
    const whenId = `reserva-${booking.id}-cuando`
    const whereId = `reserva-${booking.id}-donde`
    const describedBy = `${whenId} ${whereId}`
    const mine = myPlaceLine(match)
    return (
      <li>
        <article
          id={`reserva-${booking.id}`}
          className="pa-bk glass-painted rv-rise"
          style={rise(index + 3)}
        >
          <div className="pa-bk__top">
            <div className="flex flex-wrap items-center gap-2">
              <span className="pa-tag">{homeMatchBadge(match)}</span>
              <span className="pa-tag pa-tag--off">Cancha reservada</span>
            </div>
            <div id={whenId} className="pa-bk__when">
              {dayLabel(booking.starts_on, today)} ·{' '}
              <span className="whitespace-nowrap">{when}</span>
            </div>
          </div>
          <div id={whereId} className="grid gap-1">
            <span className="pa-bk__name">{match.tenantName}</span>
            <span className="pa-bk__meta">
              {booking.court_name} · {formatLabel(booking.court_format)} · {match.startersCount} de{' '}
              {match.maxStarters} van
            </span>
            {mine ? (
              <span className="text-sm font-semibold text-portal-slot-ink">{mine}</span>
            ) : match.myStatus === null ? (
              <span className="text-sm font-semibold text-portal-warn">Te falta confirmar</span>
            ) : null}
          </div>
          <div className="pa-links relative z-10">
            <Link href={`/rival/p/${match.code}`} className={LINK}>
              <SwordIcon aria-hidden />
              Ver partido
            </Link>
            <Link href={buildReservaHref(booking.id, 'exito')} data-ghost className={LINK}>
              Ver turno
            </Link>
            <BookingSecondaryLinks
              b={booking}
              featured={false}
              linkedMatchdayCode={match.code}
              cancelAction={cancelAction}
              describedBy={describedBy}
              showPlainShare={false}
            />
          </div>
        </article>
      </li>
    )
  }

  if (item.kind === 'match') {
    const m = item.match
    const detail = [
      m.nameIsCustom ? m.fijoName : null,
      m.tenantName,
      `${m.startersCount} de ${m.maxStarters}`,
    ]
      .filter(Boolean)
      .join(' · ')
    const note = m.playing
      ? 'Se está jugando'
      : m.bookingState === 'lost'
        ? 'Turno cancelado'
        : m.myStatus === null
          ? 'Te falta confirmar'
          : m.myStatus === 'starter'
            ? 'Vas'
            : 'Estás en el banco'
    const pending = m.bookingState === 'lost' || m.myStatus === null
    return (
      <li>
        <Link href={`/rival/p/${m.code}`} className="hoy-row glass-painted">
          <span className="min-w-0">
            <span className="hoy-row__title">{matchdayDayTime(m.startsAt)}</span>
            <span className="hoy-row__meta">{detail}</span>
            <span className="hoy-row__note" data-pending={pending}>
              {note}
            </span>
          </span>
          <CaretRightIcon className="size-5 shrink-0 text-portal-soft" aria-hidden />
        </Link>
      </li>
    )
  }

  if (item.kind === 'fijo') {
    const f = item.fijo
    const detail = f.nameIsCustom ? `${f.name} · ${f.tenantName}` : f.tenantName
    return (
      <li>
        <Link href={`/rival/armar?fijo=${f.id}`} className="hoy-row glass-painted">
          <span className="min-w-0">
            <span className="hoy-row__title">{matchdayDayTime(item.startsAt)}</span>
            <span className="hoy-row__meta">{detail}</span>
            <span className="hoy-row__note" data-pending="true">
              Falta armar la fecha
            </span>
          </span>
          <CaretRightIcon className="size-5 shrink-0 text-portal-soft" aria-hidden />
        </Link>
      </li>
    )
  }

  const b = item.board
  return (
    <li>
      <Link href={`/rival/partido/${b.id}`} className="hoy-row glass-painted">
        <span className="min-w-0">
          <span className="hoy-row__title">{matchdayDayTime(b.startsAt)}</span>
          <span className="hoy-row__meta">
            {b.tenantName} · {b.confirmed} de {b.capacity}
          </span>
          <span className="hoy-row__note" data-pending={b.pending}>
            {b.pending ? 'Pedido enviado' : 'Vas'}
          </span>
        </span>
        <CaretRightIcon className="size-5 shrink-0 text-portal-soft" aria-hidden />
      </Link>
    </li>
  )
}

function FijoRow({ fijo }: { fijo: HomeFijo }) {
  const { title, subtitle } = fijoHeading(fijo)
  const ranked = fijo.rank !== null && fijo.dates > 0
  return (
    <Link href={`/rival/fijos/${fijo.id}`} className="hoy-row glass-painted">
      <span className="flex min-w-0 items-center gap-3">
        {ranked ? <strong className="hoy-rank">{fijo.rank}.º</strong> : null}
        <span className="min-w-0">
          <span className="hoy-row__title">{title}</span>
          <span className="hoy-row__meta">{ranked ? fijoPointsLine(fijo) : subtitle}</span>
        </span>
      </span>
      <CaretRightIcon className="size-5 shrink-0 text-portal-soft" aria-hidden />
    </Link>
  )
}

function AppliedRow({ item }: { item: SearchListItem }) {
  return (
    <Link href={item.href} className="hoy-row glass-painted">
      <span className="min-w-0">
        <span className="hoy-row__title">{matchdayDayTime(item.startsAt)}</span>
        <span className="hoy-row__meta">
          {item.tenantName} · {searchSummary(item)}
        </span>
        <span className="hoy-row__note" data-pending="true">
          Esperando respuesta
        </span>
      </span>
      <CaretRightIcon className="size-5 shrink-0 text-portal-soft" aria-hidden />
    </Link>
  )
}

export type UnifiedHoyViewProps = {
  bookings: HoyBookingRow[]
  home: Home
  board?: HomeBoardMatch[]
  applied?: SearchListItem[]
  played?: PlayedMatch[]
  tab: 'proximos' | 'historial'
  today: string
  now: Date
  page: number
  totalBookings: number
  pageSize: number
  upcomingBookingsCount: number
  rivalEnabled: boolean
  myName: string
  cancelAction: CancelMyBookingAction
  payDepositAction?: PayDepositAction
  joinAction?: JoinMatchdayAction
  acceptCardAndJoinAction?: AcceptCardAndJoinAction
}

/**
 * `/hoy`: agenda unificada del jugador en vidrio Nocturna (IA-RIVAL.md §3.1).
 * Combina reservas + partidos RIVAL deduplicados por `booking_id`, Fijos propios y postulaciones
 * activas. Sin feed "Se busca" (vive en `/rival`) ni "Mi Club".
 */
export function UnifiedHoyView({
  bookings,
  home,
  board = [],
  applied = [],
  played = [],
  tab,
  today,
  now,
  page,
  totalBookings,
  pageSize,
  upcomingBookingsCount,
  rivalEnabled,
  myName,
  cancelAction,
  payDepositAction,
  joinAction,
  acceptCardAndJoinAction,
}: UnifiedHoyViewProps) {
  const { protagonist, after } =
    tab === 'proximos'
      ? buildUpcomingTimeline(bookings, home, board, page)
      : { protagonist: null, after: [] }

  const urgent =
    tab === 'proximos' && page === 0 ? pickUrgentNotice(bookings, home, protagonist) : null
  const historyItems = tab === 'historial' ? buildHistoryTimeline(bookings, played, page) : []

  const totalUpcomingVisible =
    tab === 'proximos'
      ? (protagonist ? 1 : 0) + after.length
      : upcomingBookingsCount + home.matches.length

  const joinCallbacks: JoinCallbacks = { myName, joinAction, acceptCardAndJoinAction }

  return (
    <div className="portal-ambient min-h-[88vh]">
      <div className="pa-col">
        <header className="hoy-head rv-rise" style={rise(0)}>
          <div className="min-w-0">
            <h1 className="rv-h1">Hoy</h1>
            <p className="rv-sub">
              {totalUpcomingVisible > 0
                ? 'Tus próximos partidos y reservas en un solo lugar.'
                : 'Tus partidos, reservas y grupos semanales.'}
            </p>
          </div>
          {rivalEnabled ? (
            <Link
              href="/rival/armar"
              className={cn(
                buttonVariants({ variant: 'pill-glass', size: 'pill-sm' }),
                'min-h-11 shrink-0 px-4 backdrop-filter-none',
              )}
            >
              <PlusIcon className="size-4" aria-hidden />
              Armar
            </Link>
          ) : null}
        </header>

        <nav aria-label="Tu agenda" className="pa-seg glass-painted rv-rise mt-5" style={rise(1)}>
          <span
            aria-hidden
            className="segmented-pill"
            style={{ '--i': tab === 'proximos' ? 0 : 1, '--n': 2 } as CSSProperties}
          />
          <Link href="/hoy" aria-current={tab === 'proximos' ? 'page' : undefined}>
            Próximos
          </Link>
          <Link href="/hoy?tab=historial" aria-current={tab === 'historial' ? 'page' : undefined}>
            Historial
          </Link>
        </nav>

        {urgent ? <UrgentNoticeBanner notice={urgent} payDepositAction={payDepositAction} /> : null}

        {tab === 'proximos' ? (
          <>
            {protagonist ? (
              protagonist.kind === 'linked' ? (
                <ProtagonistMatchCard
                  match={protagonist.match}
                  booking={protagonist.booking}
                  now={now}
                  cancelAction={cancelAction}
                  joinCallbacks={joinCallbacks}
                />
              ) : protagonist.kind === 'match' ? (
                <ProtagonistMatchCard
                  match={protagonist.match}
                  now={now}
                  cancelAction={cancelAction}
                  joinCallbacks={joinCallbacks}
                />
              ) : protagonist.kind === 'booking' ? (
                <BookingGlassCard
                  b={protagonist.booking}
                  today={today}
                  featured
                  index={0}
                  rivalEnabled={rivalEnabled}
                  cancelAction={cancelAction}
                  payDepositAction={payDepositAction}
                />
              ) : protagonist.kind === 'fijo' ? (
                <article className="pa-bk hoy-hero glass-painted rv-rise mt-5" style={rise(2)}>
                  <div className="pa-bk__top">
                    <span className="pa-tag">{fijoHeading(protagonist.fijo).title}</span>
                  </div>
                  <h2 className="hoy-hero__time">
                    Falta armar el {weekdayDay(protagonist.startsAt)}
                  </h2>
                  <p className="text-[15px] text-portal-muted">
                    {protagonist.fijo.tenantName} · {protagonist.fijo.localTime}
                  </p>
                  <p className="rv-small">Armá la fecha y pasale el link al grupo.</p>
                  <Link
                    href={`/rival/armar?fijo=${protagonist.fijo.id}`}
                    className={cn(buttonVariants({ variant: 'pill', size: 'pill' }), 'w-full')}
                  >
                    Armar próximo partido
                  </Link>
                </article>
              ) : (
                <article className="pa-bk hoy-hero glass-painted rv-rise mt-5" style={rise(2)}>
                  <div className="pa-bk__top">
                    <span className="pa-tag">Partido abierto</span>
                  </div>
                  <h2 className="hoy-hero__time">{hoyHeadline(protagonist.startsAt, now)}</h2>
                  <p className="text-[15px] text-portal-muted">{protagonist.board.tenantName}</p>
                  <p className="text-sm font-semibold text-portal-slot-ink">
                    {protagonist.board.pending ? 'Pedido enviado: falta que te acepten' : 'Vas'}
                  </p>
                  <Link
                    href={`/rival/partido/${protagonist.board.id}`}
                    className={cn(buttonVariants({ variant: 'pill', size: 'pill' }), 'w-full')}
                  >
                    Ver partido
                  </Link>
                </article>
              )
            ) : page > 0 && after.length === 0 ? (
              <section
                className="rv-empty glass-painted rv-rise mt-5"
                style={rise(2)}
                aria-labelledby="hoy-vacio"
              >
                <h2 className="rv-h2" id="hoy-vacio">
                  Esa página no existe
                </h2>
                <p className="rv-sub">Volvé al principio de Próximos.</p>
                <Link
                  href="/hoy"
                  className={cn(buttonVariants({ variant: 'pill', size: 'pill' }), 'mt-3')}
                >
                  Volver al principio
                </Link>
              </section>
            ) : after.length === 0 ? (
              <section
                className="rv-empty glass-painted rv-rise mt-5"
                style={rise(2)}
                aria-labelledby="hoy-vacio"
              >
                <h2 className="rv-h2" id="hoy-vacio">
                  Todavía no tenés partidos próximos
                </h2>
                <p className="rv-sub">
                  Reservá una cancha o armá un partido para compartir el link con tu grupo.
                </p>
                <div className="mt-4 grid w-full max-w-xs gap-2.5">
                  <Link
                    href="/explorar"
                    className={cn(buttonVariants({ variant: 'pill', size: 'pill' }), 'w-full')}
                  >
                    <CompassIcon className="size-5" aria-hidden />
                    Reservar cancha
                  </Link>
                  {rivalEnabled ? (
                    <Link
                      href="/rival/armar"
                      className={cn(
                        buttonVariants({ variant: 'pill-glass', size: 'pill' }),
                        'w-full backdrop-filter-none',
                      )}
                    >
                      <SwordIcon className="size-5" aria-hidden />
                      Armar partido
                    </Link>
                  ) : null}
                </div>
              </section>
            ) : null}

            {after.length > 0 ? (
              <section aria-labelledby="hoy-despues">
                <h2 id="hoy-despues" className="hoy-section">
                  Después
                </h2>
                <ul className="hoy-rows">
                  {after.map((item, i) => (
                    <AfterItemCard
                      key={item.id}
                      item={item}
                      today={today}
                      index={i}
                      rivalEnabled={rivalEnabled}
                      cancelAction={cancelAction}
                      payDepositAction={payDepositAction}
                    />
                  ))}
                </ul>
              </section>
            ) : null}

            {page === 0 && home.fijos.length > 0 ? (
              <section aria-labelledby="hoy-fijos">
                <h2 id="hoy-fijos" className="hoy-section">
                  Tus Fijos
                </h2>
                <ul className="hoy-rows">
                  {home.fijos.map((f) => (
                    <li key={f.id}>
                      <FijoRow fijo={f} />
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {page === 0 && applied.length > 0 ? (
              <section aria-labelledby="hoy-postulaciones">
                <h2 id="hoy-postulaciones" className="hoy-section">
                  Te postulaste
                </h2>
                <ul className="hoy-rows">
                  {applied.map((item) => (
                    <li key={item.href}>
                      <AppliedRow item={item} />
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </>
        ) : historyItems.length === 0 ? (
          <section
            className="rv-empty glass-painted rv-rise mt-5"
            style={rise(2)}
            aria-labelledby="hoy-historial-vacio"
          >
            <h2 className="rv-h2" id="hoy-historial-vacio">
              {page > 0 ? 'Esa página no existe' : 'Todavía no hay partidos en tu historial'}
            </h2>
            <p className="rv-sub">
              {page > 0
                ? 'Volvé al principio de Historial.'
                : 'Acá vas a ver tus turnos jugados, partidos anteriores y cancelaciones.'}
            </p>
            <Link
              href={page > 0 ? '/hoy?tab=historial' : '/explorar'}
              className={cn(buttonVariants({ variant: 'pill', size: 'pill' }), 'mt-3')}
            >
              {page > 0 ? 'Volver al principio' : 'Reservar cancha'}
            </Link>
          </section>
        ) : (
          <ul className="pa-list">
            {historyItems.map((item, i) =>
              item.kind === 'booking' ? (
                <li key={item.id}>
                  <BookingGlassCard
                    b={item.booking}
                    today={today}
                    featured={false}
                    index={i}
                    rivalEnabled={rivalEnabled}
                    cancelAction={cancelAction}
                    payDepositAction={payDepositAction}
                  />
                </li>
              ) : (
                <li key={item.id}>
                  <Link href={`/rival/p/${item.match.code}`} className="hoy-row glass-painted">
                    <span className="min-w-0">
                      <span className="hoy-row__title">{matchdayDayTime(item.match.startsAt)}</span>
                      <span className="hoy-row__meta">{item.match.tenantName}</span>
                      <span className="hoy-row__note">Partido jugado</span>
                    </span>
                    <CaretRightIcon className="size-5 shrink-0 text-portal-soft" aria-hidden />
                  </Link>
                </li>
              ),
            )}
          </ul>
        )}

        {bookings.length > 0 ? (
          <div className="mt-6">
            <Pager
              label="Paginación de tu agenda"
              page={page}
              total={totalBookings}
              pageSize={pageSize}
              shown={bookings.length}
              hrefFor={(p) => pageHref(tab, p)}
            />
          </div>
        ) : null}
      </div>
    </div>
  )
}
