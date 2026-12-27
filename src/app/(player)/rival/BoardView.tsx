import Link from 'next/link'
import { BellSimpleIcon, BuildingOfficeIcon, PlusIcon } from '@phosphor-icons/react/ssr'
import type { CSSProperties } from 'react'
import { formatLabel } from '@/components/public/courtFacets'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import {
  ROLE_FILTER_OPTIONS,
  roleFilterParam,
  type RivalRoleFilter,
  type UnifiedBoardItem,
} from '@/modules/rival/board-unified'
import {
  artTimeOf,
  dayLabel,
  groupBoardByDay,
  whenLabel,
  type BoardGroupKey,
} from '@/modules/rival/rival-display'
import { artDateOf } from '@/shared/time/art-date'
import { AlertOptIn } from './AlertOptIn'
import type { RivalFormResult } from './actions'
import { StampBadge } from './MatchBits'
import type { SendRivalMagicLink, StartGoogleLoginFromRival } from './p/[code]/login-actions'
import { RivalEntryGate } from './RivalEntryGate'
import { RivalScreen } from './RivalScreen'
import './board.css'

const rise = (i: number) => ({ '--i': Math.min(i, 10) }) as CSSProperties

function boardHref(opts: { tenantId: string | null; role: RivalRoleFilter }): string {
  const qs = new URLSearchParams()
  const roleParam = roleFilterParam(opts.role)
  if (roleParam) qs.set('rol', roleParam)
  if (opts.tenantId) qs.set('complejo', opts.tenantId)
  const str = qs.toString()
  return str ? `/rival?${str}` : '/rival'
}

/** Filtros simples en 1 fila scrolleable: rol (Todos · Jugador · Arquero · Rival) y complejo. */
function FilterStrip({
  role,
  tenants,
  selectedTenantId,
}: {
  role: RivalRoleFilter
  tenants: { id: string; name: string }[]
  selectedTenantId: string | null
}) {
  return (
    <div className="grid gap-2 rv-rise" style={rise(1)}>
      <nav
        aria-label="Qué buscás"
        className="-mx-5 flex gap-2 overflow-x-auto px-5 py-1 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0"
      >
        {ROLE_FILTER_OPTIONS.map((opt) => (
          <Link
            key={opt.value}
            href={boardHref({ tenantId: selectedTenantId, role: opt.value })}
            aria-current={role === opt.value ? 'page' : undefined}
            className="ri-chip"
          >
            {opt.label}
          </Link>
        ))}
      </nav>
      {tenants.length > 0 ? (
        <nav
          aria-label="Complejo"
          className="-mx-5 flex gap-2 overflow-x-auto px-5 py-1 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0"
        >
          <Link
            href={boardHref({ tenantId: null, role })}
            aria-current={selectedTenantId === null ? 'page' : undefined}
            className="ri-chip"
          >
            Todos los complejos
          </Link>
          {tenants.map((t) => (
            <Link
              key={t.id}
              href={boardHref({ tenantId: t.id, role })}
              title={t.name}
              aria-current={selectedTenantId === t.id ? 'page' : undefined}
              className="ri-chip max-w-[80vw] lg:max-w-full"
            >
              <span className="truncate">{t.name}</span>
            </Link>
          ))}
        </nav>
      ) : null}
    </div>
  )
}

function ComplexPublisherBadge() {
  return (
    <span className="pa-tag pa-tag--off inline-flex items-center gap-1.5">
      <BuildingOfficeIcon className="size-3.5 shrink-0" aria-hidden />
      Publicado por el complejo
    </span>
  )
}

/**
 * Tarjeta única del tablón `/rival` (IA-RIVAL §3.3): sirve igual para avisos de jugadores y para
 * `match_calls` del complejo (con badge explícito). Nunca muestra nombres ni teléfonos.
 */
function UnifiedCard({
  item,
  groupKey,
  now,
  index,
}: {
  item: UnifiedBoardItem
  groupKey: BoardGroupKey
  now: Date
  index: number
}) {
  const time = artTimeOf(item.startsAt)
  return (
    <li>
      <Link
        transitionTypes={['nav-forward']}
        href={item.href}
        className="ri-match glass-painted rv-rise h-full"
        style={rise(index)}
      >
        <div className="ri-match__k">
          <span className={cn('pa-tag', item.isRival && 'ri-tag--neutral')}>{item.badge}</span>
          {item.source === 'complex' ? <ComplexPublisherBadge /> : <StampBadge />}
          <span className="ri-match__t">
            {formatLabel(item.format)} ·{' '}
            <span className="whitespace-nowrap">
              {groupKey === 'week' ? `${dayLabel(artDateOf(item.startsAt))} · ${time}` : time}
            </span>
          </span>
        </div>
        <span className="ri-match__m">{item.tenantName}</span>
        <span className="ri-match__cta">{item.ctaLabel}</span>
        <span className="sr-only">{whenLabel(item.startsAt, now)}</span>
      </Link>
    </li>
  )
}

export type BoardAlertProps = {
  alertTenants: { id: string; name: string }[]
  signedIn: boolean
  subscribed: { tenantId: string; onlyGoalkeeper: boolean }[]
  subscribeAction: (prev: RivalFormResult, formData: FormData) => Promise<RivalFormResult>
  unsubscribeAction: (prev: RivalFormResult, formData: FormData) => Promise<RivalFormResult>
}

export type BoardEntryProps = {
  sendMagicLink: SendRivalMagicLink
  startGoogle: StartGoogleLoginFromRival
  inAppBrowser?: boolean
}

function BoardAlert({
  alert,
  entry,
  defaultTenantId,
}: {
  alert: BoardAlertProps
  entry: BoardEntryProps
  defaultTenantId?: string
}) {
  return (
    <div id="avisame" className="scroll-mt-24">
      <AlertOptIn
        tenants={alert.alertTenants}
        signedIn={alert.signedIn}
        subscribed={alert.subscribed}
        defaultTenantId={defaultTenantId}
        action={alert.subscribeAction}
        unsubscribeAction={alert.unsubscribeAction}
        entry={entry}
      />
    </div>
  )
}

function ArmarButton({
  signedIn,
  entry,
  variant = 'header',
}: {
  signedIn: boolean
  entry: BoardEntryProps
  variant?: 'header' | 'empty'
}) {
  const className =
    variant === 'header'
      ? cn(
          buttonVariants({ variant: 'pill-glass', size: 'pill-sm' }),
          'min-h-11 shrink-0 px-4 backdrop-filter-none',
        )
      : cn(buttonVariants({ variant: 'pill-glass', size: 'pill' }), 'w-full backdrop-filter-none')

  if (signedIn) {
    return (
      <Link href="/rival/armar" className={className}>
        <PlusIcon className="size-4" aria-hidden />
        {variant === 'header' ? 'Armar' : 'Armar partido'}
      </Link>
    )
  }

  return (
    <RivalEntryGate
      next="/rival/armar"
      label={variant === 'header' ? '+ Armar' : 'Armar partido'}
      purpose="armar"
      sendMagicLink={entry.sendMagicLink}
      startGoogle={entry.startGoogle}
      inAppBrowser={entry.inAppBrowser}
      className={className}
    />
  )
}

export function BoardView({
  items,
  tenants,
  selectedTenantId,
  selectedRole = 'all',
  now,
  alert,
  entry,
}: {
  items: UnifiedBoardItem[]
  tenants: { id: string; name: string }[]
  selectedTenantId: string | null
  selectedRole?: RivalRoleFilter
  now: Date
  alert: BoardAlertProps
  entry: BoardEntryProps
}) {
  const groups = groupBoardByDay(items, now)
  const hasFilters = selectedTenantId !== null || selectedRole !== 'all'

  return (
    <RivalScreen>
      <header className="flex items-start justify-between gap-3 rv-rise">
        <div className="min-w-0">
          <p className="pa-eyebrow max-md:hidden">RIVAL powered by TurnoGol</p>
          <h1 className="rv-h1">Rival</h1>
          <p className="rv-sub">
            Partidos donde falta gente, arquero o rival para sumarte hoy o esta semana.
          </p>
        </div>
        <ArmarButton signedIn={alert.signedIn} entry={entry} variant="header" />
      </header>

      {(items.length > 0 || hasFilters || tenants.length > 0) && (
        <FilterStrip role={selectedRole} tenants={tenants} selectedTenantId={selectedTenantId} />
      )}

      {groups.length === 0 ? (
        <>
          <section className="rv-empty glass-painted rv-rise lg:mx-auto lg:w-full lg:max-w-lg">
            <h2 className="rv-h2">
              {hasFilters
                ? 'No hay avisos con ese filtro por ahora.'
                : 'Todavía no hay partidos abiertos.'}
            </h2>
            <p className="rv-sub max-w-[36ch]">
              {hasFilters
                ? 'Probá con otro filtro o activá un aviso para enterarte apenas se publique uno.'
                : 'Activá el aviso por mail para enterarte apenas falte alguien, o armá tu partido.'}
            </p>
            <div className="mt-4 grid w-full max-w-xs gap-2.5">
              {alert.alertTenants.length > 0 ? (
                <a
                  href="#avisame"
                  className={cn(buttonVariants({ variant: 'pill', size: 'pill' }), 'w-full')}
                >
                  <BellSimpleIcon className="size-5" aria-hidden />
                  Avisame cuando haya
                </a>
              ) : null}
              <ArmarButton signedIn={alert.signedIn} entry={entry} variant="empty" />
            </div>
          </section>
          {alert.alertTenants.length > 0 ? (
            <BoardAlert
              key={selectedTenantId ?? 'todos'}
              alert={alert}
              entry={entry}
              {...(selectedTenantId ? { defaultTenantId: selectedTenantId } : {})}
            />
          ) : null}
        </>
      ) : (
        <>
          {groups.map((g) => (
            <section key={g.key} aria-labelledby={`grupo-${g.key}`}>
              <h2 id={`grupo-${g.key}`} className="ri-group">
                {g.label}
              </h2>
              <ul className="grid gap-3 lg:grid-cols-2">
                {g.items.map((item, i) => (
                  <UnifiedCard key={item.id} item={item} groupKey={g.key} now={now} index={i} />
                ))}
              </ul>
            </section>
          ))}
          {alert.alertTenants.length > 0 ? (
            <BoardAlert
              key={selectedTenantId ?? 'todos'}
              alert={alert}
              entry={entry}
              {...(selectedTenantId ? { defaultTenantId: selectedTenantId } : {})}
            />
          ) : null}
        </>
      )}
    </RivalScreen>
  )
}
