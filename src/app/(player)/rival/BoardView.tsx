import Link from 'next/link'
import { PlusIcon } from '@phosphor-icons/react/ssr'
import type { CSSProperties } from 'react'
import { formatLabel } from '@/components/public/courtFacets'
import { cn } from '@/lib/utils'
import {
  artTimeOf,
  dayLabel,
  groupBoardByDay,
  matchTypeLabel,
  missingLabel,
  RIVAL_LEVEL_LABELS,
  whenLabel,
  type BoardGroupKey,
} from '@/modules/rival/rival-display'
import type { RivalBoardItem } from '@/modules/rival/rival.types'
import { searchTitle } from '@/modules/rival/search-display'
import type { OpenSearchItem } from '@/modules/rival/search.types'
import { artDateOf } from '@/shared/time/art-date'
import { AlertOptIn } from './AlertOptIn'
import type { RivalFormResult } from './actions'
import { CupoBar, StampBadge } from './MatchBits'
import { RIVAL_ACTION, RIVAL_GHOST } from './rival-classes'
import type { SendRivalMagicLink, StartGoogleLoginFromRival } from './p/[code]/login-actions'
import { RivalEntryGate } from './RivalEntryGate'
import { RivalScreen } from './RivalScreen'
import { RivalTabs } from './RivalTabs'
import './board.css'

const rise = (i: number) => ({ '--i': Math.min(i, 10) }) as CSSProperties

/** Selector de complejo: "Todos" y los complejos que tienen publicaciones. Es navegación (`?complejo=`). */
function TenantFilter({
  tenants,
  selectedId,
}: {
  tenants: { id: string; name: string }[]
  selectedId: string | null
}) {
  return (
    // En el celular es una fila que scrollea; con mouse (lg) se envuelve: la barra está oculta y el resto sería inalcanzable.
    <nav
      aria-label="Complejo"
      className="-mx-5 flex gap-2 overflow-x-auto px-5 py-1 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0"
    >
      <Link
        href="/rival"
        aria-current={selectedId === null ? 'page' : undefined}
        className="ri-chip"
      >
        Todos
      </Link>
      {tenants.map((t) => (
        <Link
          key={t.id}
          href={`/rival?complejo=${t.id}`}
          title={t.name}
          aria-current={selectedId === t.id ? 'page' : undefined}
          className="ri-chip max-w-[80vw] lg:max-w-full"
        >
          <span className="truncate">{t.name}</span>
        </Link>
      ))}
    </nav>
  )
}

/**
 * Tarjeta de la lista: un link a `/rival/partido/<id>`. No lleva personas. La hora manda; el día
 * solo sale bajo "Próximos días" (en Hoy y Mañana ya lo dice el título del grupo). El cupo se dice
 * una vez: la etiqueta ("Faltan 3") y su barra; "ya son X de Y" solo cuando la etiqueta no trae el
 * número ("Se busca arquero"). Un equipo que busca rival ya está completo: sin barra. La píldora va
 * sin relleno: el verde de la pantalla es uno solo, "Armar un partido".
 */
function BoardCard({
  item,
  groupKey,
  now,
  index,
}: {
  item: RivalBoardItem
  groupKey: BoardGroupKey
  now: Date
  index: number
}) {
  const seeksRival = item.seeking === 'rival'
  const type = matchTypeLabel({
    seeking: item.seeking,
    seekingPosition: item.seekingPosition,
    capacity: item.capacity,
    confirmedCount: item.confirmedCount,
  })
  const filled = Math.min(item.confirmedCount, item.capacity)
  const time = artTimeOf(item.startsAt)
  // La etiqueta ya dice cuántos faltan salvo en "Se busca arquero".
  const countInTag = type === missingLabel(item.capacity - item.confirmedCount)
  return (
    <li>
      <Link
        transitionTypes={['nav-forward']}
        href={`/rival/partido/${item.id}`}
        className="ri-match glass-painted rv-rise h-full"
        style={rise(index)}
      >
        <div className="ri-match__k">
          <span className={cn('pa-tag', seeksRival && 'ri-tag--neutral')}>{type}</span>
          {item.hasStamp && <StampBadge />}
          <span className="ri-match__t">
            {formatLabel(item.format)} ·{' '}
            {/* El día y la hora no se separan al partir el renglón. */}
            <span className="whitespace-nowrap">
              {groupKey === 'week' ? `${dayLabel(artDateOf(item.startsAt))} · ${time}` : time}
            </span>
          </span>
        </div>
        <span className="ri-match__m">
          {item.tenantName} · {RIVAL_LEVEL_LABELS[item.level]}
          {!seeksRival && !countInTag && ` · ya son ${filled} de ${item.capacity}`}
        </span>
        {!seeksRival && (
          <CupoBar
            filled={item.confirmedCount}
            capacity={item.capacity}
            className="ri-match__bar"
          />
        )}
        <span className="ri-match__cta">
          {seeksRival ? 'Anotar a mi equipo' : 'Quiero sumarme'}
        </span>
        {/* Sin aria-label (WCAG 2.5.3): el nombre del link es lo visible más el cuándo. */}
        <span className="sr-only">{whenLabel(item.startsAt, now)}</span>
      </Link>
    </li>
  )
}

/**
 * Un aviso "Se busca", con el mismo dibujo que un partido del tablón. No lleva cupo ni nivel: el
 * título ya dice cuántos faltan.
 */
function SearchCard({
  item,
  groupKey,
  now,
  index,
}: {
  item: OpenSearchItem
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
          <span className={cn('pa-tag', item.rival && 'ri-tag--neutral')}>
            {searchTitle(item, item.clubName)}
          </span>
          {/* Un aviso solo se publica con turno reservado. */}
          <StampBadge />
          <span className="ri-match__t">
            {formatLabel(item.format)} ·{' '}
            <span className="whitespace-nowrap">
              {groupKey === 'week' ? `${dayLabel(artDateOf(item.startsAt))} · ${time}` : time}
            </span>
          </span>
        </div>
        <span className="ri-match__m">{item.tenantName}</span>
        <span className="ri-match__cta">
          {item.rival ? 'Anotar a mi equipo' : 'Quiero sumarme'}
        </span>
        <span className="sr-only">{whenLabel(item.startsAt, now)}</span>
      </Link>
    </li>
  )
}

/** Lo que el estado vacío necesita para ofrecer el aviso "cuando haya partido". */
export type BoardAlertProps = {
  /** Complejos elegibles para la alerta. */
  alertTenants: { id: string; name: string }[]
  signedIn: boolean
  subscribed: { tenantId: string; onlyGoalkeeper: boolean }[]
  subscribeAction: (prev: RivalFormResult, formData: FormData) => Promise<RivalFormResult>
  unsubscribeAction: (prev: RivalFormResult, formData: FormData) => Promise<RivalFormResult>
}

/** Las actions del ingreso de RIVAL: entran por prop (`login-actions` es `'use server'`, ver `RivalEntryGate`). */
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

function EmptyBoard({ alert, entry }: { alert: BoardAlertProps; entry: BoardEntryProps }) {
  return (
    <>
      <section className="rv-empty glass-painted rv-rise lg:mx-auto lg:w-full lg:max-w-lg">
        <h2 className="rv-h2">Todavía no hay partidos publicados.</h2>
        <p className="rv-sub max-w-[36ch]">
          Cuando alguien publique uno, lo vas a ver acá. Mientras tanto, armá el tuyo.
        </p>
      </section>
      {alert.alertTenants.length > 0 && <BoardAlert alert={alert} entry={entry} />}
    </>
  )
}

export function BoardView({
  items,
  searches = [],
  tenants,
  selectedTenantId,
  nextHref,
  now,
  alert,
  entry,
}: {
  items: RivalBoardItem[]
  /** Los avisos "Se busca", mezclados por hora con los partidos. */
  searches?: OpenSearchItem[]
  /** Complejos con publicaciones (para el selector). */
  tenants: { id: string; name: string }[]
  selectedTenantId: string | null
  /** Link a la página siguiente (`?despues=`); `null` = no hay más. */
  nextHref: string | null
  now: Date
  alert: BoardAlertProps
  /** Sin sesión, "Armar un partido" abre el ingreso de RIVAL (crea la cuenta y vuelve a armar). */
  entry: BoardEntryProps
}) {
  const groups = groupBoardByDay(
    [
      ...items.map((match) => ({ id: match.id, startsAt: match.startsAt, match, search: null })),
      ...searches.map((search) => ({
        id: search.id,
        startsAt: search.startsAt,
        match: null,
        search,
      })),
    ],
    now,
  )
  // Un solo botón para armar (decisión del 2026-11-29): qué necesitás lo pregunta el paso 1 del form.
  // Sin sesión abre el ingreso de RIVAL, que vuelve a `/rival/nuevo`.
  const arm = { label: 'Armar partido', next: '/rival/nuevo' }
  const armClass = cn(RIVAL_ACTION, 'md:w-auto')
  return (
    <RivalScreen>
      <header className="rv-rise">
        <p className="pa-eyebrow max-md:hidden">RIVAL powered by TurnoGol</p>
        <h1 className="rv-h1">Partidos</h1>
      </header>
      {/* Las pestañas van bajo el título, en el mismo lugar que en Mis partidos. */}
      <RivalTabs current="tablon" />

      <div className="grid md:flex rv-rise" style={rise(1)}>
        {alert.signedIn ? (
          <Link href={arm.next} className={armClass}>
            <PlusIcon className="size-4" aria-hidden />
            {arm.label}
          </Link>
        ) : (
          <RivalEntryGate
            next={arm.next}
            label={arm.label}
            purpose="armar"
            sendMagicLink={entry.sendMagicLink}
            startGoogle={entry.startGoogle}
            inAppBrowser={entry.inAppBrowser}
            className={armClass}
          />
        )}
      </div>

      {groups.length === 0 && selectedTenantId === null ? (
        <EmptyBoard alert={alert} entry={entry} />
      ) : (
        <>
          {tenants.length > 0 && <TenantFilter tenants={tenants} selectedId={selectedTenantId} />}
          {groups.length === 0 ? (
            <>
              <section className="rv-empty glass-painted rv-rise lg:mx-auto lg:w-full lg:max-w-lg">
                <h2 className="rv-h2">Este complejo no tiene partidos publicados por ahora.</h2>
              </section>
              {selectedTenantId && alert.alertTenants.length > 0 && (
                <BoardAlert
                  key={selectedTenantId}
                  alert={alert}
                  entry={entry}
                  defaultTenantId={selectedTenantId}
                />
              )}
            </>
          ) : (
            groups.map((g) => (
              <section key={g.key} aria-labelledby={`grupo-${g.key}`}>
                <h2 id={`grupo-${g.key}`} className="ri-group">
                  {g.label}
                </h2>
                <ul className="grid gap-3 lg:grid-cols-2">
                  {g.items.map((row, i) =>
                    row.search ? (
                      <SearchCard
                        key={row.id}
                        item={row.search}
                        groupKey={g.key}
                        now={now}
                        index={i}
                      />
                    ) : (
                      <BoardCard
                        key={row.id}
                        item={row.match}
                        groupKey={g.key}
                        now={now}
                        index={i}
                      />
                    ),
                  )}
                </ul>
              </section>
            ))
          )}
          {nextHref && (
            <Link href={nextHref} className={cn(RIVAL_GHOST, 'w-full')}>
              Ver más partidos
            </Link>
          )}
          {/* Con partidos ajenos a la vista también se puede pedir aviso del complejo de uno. */}
          {groups.length > 0 && alert.alertTenants.length > 0 && (
            <BoardAlert
              key={selectedTenantId ?? 'todos'}
              alert={alert}
              entry={entry}
              {...(selectedTenantId ? { defaultTenantId: selectedTenantId } : {})}
            />
          )}
        </>
      )}
    </RivalScreen>
  )
}
