import type { ActionResult } from '@/shared/types/action-result'
import { EmptyState } from '@/components/ui/empty-state'
import { Notice } from '@/components/ui/notice'
import Link from 'next/link'
import { CaretLeftIcon } from '@phosphor-icons/react/ssr'
import { cn } from '@/lib/utils'
import { AdminTitleBar } from '@/components/layout/admin-title-bar'
import { capitalizeFirst, formatArs } from '@/lib/format'
import { bookingBadgeVisual } from '@/lib/booking/slot-visual'
import { LIST_CARD, ListCard, ListRow, type ListRowText } from '@/components/ui/list-row'
import { TONE_TEXT, type StatusTone } from '@/lib/status-tone'
import { PhoneLink } from '@/components/ui/phone-link'
import { artTodayStr } from '@/shared/dates/art'
import { Pager } from '@/components/ui/pager'
import { resolveDepositDisplayStatus } from '@/app/(admin)/reservas/deposit-display'
import type { BanCheckResult } from '@/modules/bans/ban.service'
import type { ManualBanDuration } from '@/modules/bans/ban.schema'
import type { BanReason } from '@/shared/ban-reasons'
import {
  PLAYER_HISTORY_PAGE_SIZE,
  type PlayerProfile,
  type PlayerStats,
  type PlayerBookingRow,
  type PlayerFixedSlotRow,
} from '../queries'
import { BanPlayerControls } from './BanPlayerControls'
import { PlayerTagsCard, type SetPlayerTagsFn } from './PlayerTagsCard'
import { PlayerFixedSlotsCard, type UnlinkContactFn } from './PlayerFixedSlotsCard'

const TYPE_LABELS: Record<string, string> = {
  spontaneous: 'Online',
  fixed: 'Turno fijo',
  block: 'Bloqueo',
}

/**
 * H128 (auditoría de coherencia 2026-09): el estado de la PLATA de cada turno
 * del historial, no el estado del sistema (regla del dueño #4, brief §8).
 * `null` cuando no hay nada cobrable que decir — un `no_show`/`expired` no es
 * deuda (veto "No-show NO es deuda") y una cancelación sin seña no tiene plata
 * que devolver.
 */
function paymentStatus(
  b: Pick<
    PlayerBookingRow,
    | 'status'
    | 'depositAmount'
    | 'depositStatus'
    | 'refundState'
    | 'pending'
    | 'totalPaid'
    | 'writtenOff'
  >,
): { text: string; tone: 'paid' | 'pending' | 'neutral' } | null {
  if (b.status === 'canceled_refunded' || b.status === 'canceled_no_refund') {
    if (b.depositAmount <= 0) return null
    const display = resolveDepositDisplayStatus(b.depositStatus, b.refundState)
    if (display === 'refunded') return { text: 'Devuelto', tone: 'neutral' }
    if (display === 'refund_pending') return { text: 'A devolver', tone: 'pending' }
    return null
  }
  if (b.status === 'no_show' || b.status === 'expired') return null
  if (b.pending > 0) return { text: 'Pendiente', tone: 'pending' }
  // Dado por perdido: nunca el verde de cobrado.
  if (b.writtenOff > 0) return { text: 'No pagó', tone: 'neutral' }
  if (b.totalPaid > 0) return { text: 'Cobrado', tone: 'paid' }
  return null
}

/**
 * La palabra de la derecha del renglón del historial: la plata si hay algo que
 * decir de ella; si no, el estado del turno (Ausente, Cancelada, Confirmada).
 * Antes iban las dos apiladas debajo del precio.
 */
function historyStatus(
  status: string,
  money: ReturnType<typeof paymentStatus>,
  visual: ReturnType<typeof bookingBadgeVisual>,
): ListRowText {
  if (!money)
    return visual.tone === 'destructive'
      ? { text: visual.label, tone: 'destructive' }
      : { text: visual.label }
  // Cancelada o esperando seña: el estado no se pierde detrás de la plata
  // ("Cancelada · A devolver" no es lo mismo que un turno vivo con saldo).
  const keepState =
    status === 'canceled_refunded' ||
    status === 'canceled_no_refund' ||
    status === 'pending_payment'
  const text = keepState ? `${visual.label} · ${money.text}` : money.text
  if (money.tone === 'paid') return { text, tone: 'success' }
  if (money.tone === 'pending') return { text, tone: 'warning' }
  return { text }
}

/**
 * La franja del renglón del historial: la de la palabra si tiene color; si no, la del estado del
 * turno cuando dice algo (ausente, cancelada, esperando seña). Confirmada y jugada van sin franja.
 */
function historyStripe(
  status: ListRowText,
  visual: ReturnType<typeof bookingBadgeVisual>,
): StatusTone | null {
  if (status.tone) return status.tone
  const t = visual.tone
  return t === 'destructive' || t === 'neutral' || t === 'warning' ? t : null
}

/** "4 dic" este año, "4 dic 2025" otro: el año repetido en cada renglón no dice nada. */
function formatDate(dateStr: string): string {
  const sameYear = dateStr.slice(0, 4) === artTodayStr().slice(0, 4)
  return capitalizeFirst(
    new Date(`${dateStr}T12:00:00Z`)
      .toLocaleDateString('es-AR', {
        day: 'numeric',
        month: 'short',
        ...(sameYear ? {} : { year: 'numeric' }),
        timeZone: 'UTC',
      })
      .replace(' de ', ' ')
      .replace(' de ', ' '),
  )
}

/**
 * `/jugadores/[playerId]?historial=` — la ficha no tiene otros filtros que
 * preservar. 1-based en la URL (igual que `?pagina=` de /jugadores); la
 * página 1 va sin query string.
 */
function historyHref(playerId: string, page: number): string {
  return page > 0 ? `/jugadores/${playerId}?historial=${page + 1}` : `/jugadores/${playerId}`
}

function formatDateArt(date: Date): string {
  return capitalizeFirst(
    date.toLocaleDateString('es-AR', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'America/Argentina/Buenos_Aires',
    }),
  )
}

type Props = {
  profile: PlayerProfile
  stats: PlayerStats
  history: PlayerBookingRow[]
  /** Página 0-based del historial que se está viendo. */
  historyPage: number
  /** Reservas totales de la persona, sumando todas las páginas del historial. */
  historyTotal: number
  ban: BanCheckResult
  fixedSlots: PlayerFixedSlotRow[]
  banPlayerAction: (
    playerId: string,
    reasonCode: BanReason,
    duration: ManualBanDuration,
  ) => Promise<ActionResult>
  liftPlayerBanAction: (playerId: string) => Promise<ActionResult>
  setPlayerTagsAction: SetPlayerTagsFn
  unlinkContactAction: UnlinkContactFn
}

/**
 * Vista presentacional de /jugadores/[playerId]: datos del jugador, stats,
 * indicador de softban (tenant_player_bans vía checkPlayerBanned) e historial
 * de reservas. Extraída de page.tsx, que solo aporta auth (requireOperatorStaff)
 * + el fetch (getPlayerProfile/getPlayerStats/getPlayerBookingHistory/checkPlayerBanned).
 */
export function JugadorProfileView({
  profile,
  stats,
  history,
  historyPage,
  historyTotal,
  ban,
  fixedSlots,
  banPlayerAction,
  liftPlayerBanAction,
  setPlayerTagsAction,
  unlinkContactAction,
}: Props) {
  // H126 (auditoría de coherencia 2026-09): la tasa de ausencia sin la base
  // del cálculo no se puede leer (Nielsen #1) y necesita el tratamiento
  // visual de advertencia que le falta (LEY-von-restorff, MASTER §9) cuando
  // el jugador acumula ausencias — no la misma tarjeta neutra que las demás.
  // H135 (auditoría de coherencia 2026-09): cuando la cuenta no tiene
  // teléfono cargado, se deriva del turno fijo vinculado — mismo patrón de
  // derivación que ya usa /jugadores para las personas "Sin cuenta".
  const derivedPhone = profile.phone ?? fixedSlots.find((s) => s.contactPhone)?.contactPhone ?? null
  const played = stats.completed + stats.noShow
  const noShowWarning = played > 0 && stats.noShowRate >= 50
  const statCards: Array<{ label: string; value: string; subtitle?: string; warn?: boolean }> = [
    { label: 'Reservas totales', value: String(stats.total) },
    { label: 'Completadas', value: String(stats.completed) },
    { label: 'Ausencias', value: String(stats.noShow) },
    {
      label: 'Tasa de ausencia',
      value: `${stats.noShowRate}%`,
      subtitle:
        played > 0
          ? `${stats.noShow} de ${played} turnos jugados o ausentes`
          : 'Sin turnos jugados ni ausencias',
      warn: noShowWarning,
    },
  ]

  return (
    // Una columna en mobile (el orden de lectura de siempre). En `lg`: los datos
    // del jugador arriba a la izquierda, el historial a la derecha ocupando las
    // filas 2-4, y etiquetas + turnos fijos debajo de los datos; la última fila
    // (1fr) absorbe la altura sobrante del historial para que la columna
    // izquierda no se abra en huecos. `grid-cols-1` explícito: sin columna, la
    // implícita crece con el texto más largo y desborda. Sin turnos fijos (la
    // card devuelve null) el historial ocupa una fila menos y sobra una pista
    // vacía menos: una pista vacía igual paga sus dos `gap`.
    <div
      className={cn(
        'grid grid-cols-1 gap-3 lg:gap-6 lg:grid-cols-2 lg:items-start',
        fixedSlots.length > 0
          ? 'lg:grid-rows-[auto_auto_auto_1fr]'
          : 'lg:grid-rows-[auto_auto_1fr]',
      )}
    >
      <AdminTitleBar title={profile.name} back={{ href: '/jugadores', label: 'Personas' }} />
      <Link
        href="/jugadores"
        className="col-span-full inline-flex items-center gap-1.5 justify-self-start max-lg:hidden text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <CaretLeftIcon className="h-4 w-4" aria-hidden /> Personas
      </Link>

      <div className="space-y-3 lg:space-y-6">
        <div className={cn(LIST_CARD, 'p-4 lg:p-6')}>
          {/* En el teléfono el nombre va en la barra superior (AdminTitleBar). */}
          <h1 className="text-2xl font-semibold text-foreground max-lg:sr-only">{profile.name}</h1>
          {/* `min-w-0` + `break-words`: en media columna un email largo se pisaba con el
              teléfono (las dos columnas de acá son por viewport, no por la card). */}
          <dl className="grid lg:mt-3 grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2 [&>div]:min-w-0 [&_dd]:break-words">
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted-foreground">Email</dt>
              <dd className="text-foreground">{profile.email}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted-foreground">Teléfono</dt>
              <dd className="text-foreground">
                <PhoneLink phone={derivedPhone} />
              </dd>
            </div>
            {profile.firstSeenAt && (
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                  Cliente desde
                </dt>
                <dd className="text-foreground">{formatDateArt(new Date(profile.firstSeenAt))}</dd>
              </div>
            )}
          </dl>
        </div>

        {ban.banned && (
          <Notice tone="warning" title="Bloqueado para reservar online">
            {ban.reason.replace(/\.$/, '')}.
            {ban.until ? ` Hasta el ${formatDateArt(ban.until)}.` : ' Sin fecha de fin.'}
          </Notice>
        )}

        <BanPlayerControls
          playerId={profile.playerId}
          playerName={profile.name}
          ban={ban}
          banPlayerAction={banPlayerAction}
          liftPlayerBanAction={liftPlayerBanAction}
        />
      </div>

      {/*
        H133/H128 (auditoría de coherencia 2026-09): regla del dueño #4
        (brief §8) — la app muestra el estado de la PLATA antes que las
        estadísticas de comportamiento. El historial con montos y cobro sube
        acá arriba; los 4 KPIs analíticos (regla #1: "ocasionales") bajan al
        final de la ficha.
      */}
      <div
        className={cn(
          'lg:col-start-2 lg:row-start-2',
          fixedSlots.length > 0 ? 'lg:row-span-3' : 'lg:row-span-2',
        )}
      >
        {history.length === 0 ? (
          <ListCard title="Historial de reservas" bare>
            {historyPage > 0 ? (
              // Página fuera de rango (un link viejo, o el historial se achicó):
              // no es "nunca jugó acá" — decirlo igual mentiría con un
              // historial que en realidad tiene filas en otra página.
              <p className="p-4 text-sm text-muted-foreground lg:px-5">
                Esa página no existe.{' '}
                <Link
                  href={historyHref(profile.playerId, 0)}
                  className="font-medium text-foreground underline"
                >
                  Volver al principio
                </Link>
              </p>
            ) : (
              <EmptyState compact className="p-4" title="Todavía no tiene reservas." />
            )}
          </ListCard>
        ) : (
          <>
            <ListCard
              title="Historial de reservas"
              meta={historyTotal}
              scrollLabel="Lista del historial de reservas"
            >
              {history.map((b) => {
                const visual = bookingBadgeVisual(b)
                const status = historyStatus(b.status, paymentStatus(b), visual)
                return (
                  <ListRow
                    key={b.id}
                    href={`/reservas/${b.id}`}
                    tone={historyStripe(status, visual)}
                    title={`${formatDate(b.date)} · ${b.timeStart.slice(0, 5)}–${b.timeEnd.slice(0, 5)}`}
                    subtitle={`${b.courtName} · ${TYPE_LABELS[b.type] ?? b.type}`}
                    amount={{ text: formatArs(b.priceSnapshot) }}
                    status={status}
                  />
                )
              })}
            </ListCard>
            {/* Antes el historial se cortaba en 20 SIN forma de ver las
                reservas anteriores — el Pager en modo total dice cuántas hay
                en total y numera. */}
            <Pager
              label="Paginación del historial"
              page={historyPage}
              total={historyTotal}
              pageSize={PLAYER_HISTORY_PAGE_SIZE}
              shown={history.length}
              className="mt-4"
              hrefFor={(p) => historyHref(profile.playerId, p)}
            />
          </>
        )}
      </div>

      <PlayerTagsCard
        playerId={profile.playerId}
        tags={profile.tags}
        setPlayerTagsAction={setPlayerTagsAction}
      />

      <PlayerFixedSlotsCard
        playerId={profile.playerId}
        playerName={profile.name}
        slots={fixedSlots}
        unlinkContactAction={unlinkContactAction}
      />

      {/* Una sola tarjeta con las cuatro cifras separadas por líneas finas (`gap-px` sobre el
          borde): 2×2 en el teléfono, en fila desde `sm`. La alerta se dice con el color del
          número, sin fondo. */}
      <div
        className={cn(LIST_CARD, 'col-span-full grid grid-cols-2 gap-px bg-border sm:grid-cols-4')}
      >
        {statCards.map((card) => (
          <div key={card.label} className="bg-card p-4 lg:px-5">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">{card.label}</p>
            <p
              className={cn(
                'mt-1 text-xl font-semibold',
                card.warn ? TONE_TEXT.warning : 'text-foreground',
              )}
            >
              {card.value}
            </p>
            {card.subtitle && (
              <p className="mt-0.5 text-xs text-muted-foreground">{card.subtitle}</p>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
