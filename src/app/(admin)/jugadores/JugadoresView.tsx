import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import Link from 'next/link'
import { filterChipClass } from '@/components/ui/view-switch'
import { MagnifyingGlassIcon, UserCheckIcon, UsersIcon } from '@phosphor-icons/react/ssr'
import { Pager } from '@/components/ui/pager'
import { AdminTitleBar } from '@/components/layout/admin-title-bar'
import { ListCard, ListRow } from '@/components/ui/list-row'
import { EmptyState } from '@/components/ui/empty-state'
import { TONE_BADGE } from '@/lib/status-tone'
import { cn } from '@/lib/utils'
import { buildWhatsappUrl } from '@/lib/whatsapp'
import {
  DORMANT_AFTER_DAYS,
  DORMANT_FILTER_PARAM,
  DORMANT_MIN_BOOKINGS,
  lastSeenLabel,
  winBackMessage,
} from '@/modules/relationships/dormant'
import { ClientesTabs } from './ClientesTabs'
import { PlayerTagChips } from './PlayerTagChips'
import { REMOVED_CONTACT_NAME } from '@/modules/relationships/contact-identity'
import { LinkContactDialog, type LinkContactDialogProps } from './LinkContactDialog'
import { CLIENTES_PAGE_SIZE, type ClientListRow } from './queries'

/**
 * Vista presentacional de /jugadores: header, tabs, buscador (form GET, sin JS) y
 * el listado (una tarjeta de renglones, igual en todos los anchos). Extraída de page.tsx, que solo aporta
 * auth (requireOperatorStaff) + el fetch (listTenantClients).
 *
 * B13 — la lista es UNA sola de personas: las que tienen cuenta y las que el
 * complejo conoce solo como nombre y teléfono porque son titulares de un turno
 * fijo. Antes estas últimas no aparecían en ninguna parte.
 */
export type JugadoresViewProps = {
  clients: ClientListRow[]
  q?: string
  searchAction: LinkContactDialogProps['searchAction']
  linkAction: LinkContactDialogProps['linkAction']
  /** Página 0-based que se está viendo (B10). */
  page?: number
  /** Total de personas, sumando todas las páginas (B10). */
  total?: number
  /** Filtro "Dejaron de venir" puesto (`?filtro=dejaron-de-venir`). */
  dormant?: boolean
  /** Cuántas personas de esta búsqueda dejaron de venir: el número de la pastilla. */
  dormantTotal: number
  /** Nombre del complejo, para el mensaje precargado de WhatsApp. */
  tenantName: string
  /** Ficha pública del complejo (URL absoluta) o `null` si no hay base configurada. */
  publicUrl: string | null
  /** "Ahora" del render, para "Última vez hace 5 semanas" (fijo en las stories). */
  nowMs: number
}

/**
 * `/jugadores?…` preservando la búsqueda y el filtro. `?pagina=` es 1-based en
 * la URL. Cambiar de filtro vuelve a la página 1 (esos links pasan `page` 0).
 */
function pageHref(q: string | undefined, page: number, dormant = false): string {
  const search = new URLSearchParams()
  if (q) search.set('q', q)
  if (dormant) search.set('filtro', DORMANT_FILTER_PARAM)
  if (page > 0) search.set('pagina', String(page + 1))
  const qs = search.toString()
  return qs ? `/jugadores?${qs}` : '/jugadores'
}

const DORMANT_WEEKS = DORMANT_AFTER_DAYS / 7

/**
 * Pastilla de filtro: el patrón de `/abonados`, con 44 px de blanco táctil en
 * el teléfono. `aria-current` dice cuál está puesta sin depender del color.
 */
function FilterPill({
  href,
  active,
  children,
}: {
  href: string
  active: boolean
  children: React.ReactNode
}) {
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={filterChipClass(active)}
    >
      {children}
    </Link>
  )
}

/** "3 reservas · 1 fijo". Las unidades en singular cuando corresponde. */
function metaLine(c: ClientListRow): string {
  const parts = [`${c.bookingsCount} reserva${c.bookingsCount === 1 ? '' : 's'}`]
  if (c.fixedCount > 0) parts.push(`${c.fixedCount} fijo${c.fixedCount === 1 ? '' : 's'}`)
  return parts.join(' · ')
}

function SinCuentaBadge() {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold',
        TONE_BADGE.neutral,
      )}
      title="Sin ficha ni etiquetas hasta vincular a una cuenta"
    >
      Sin cuenta
    </span>
  )
}

export function JugadoresView({
  clients,
  q,
  searchAction,
  linkAction,
  page = 0,
  // Sin total explícito (stories viejas), se asume que lo que llegó es todo:
  // una sola página, el mismo comportamiento que el `hasMore=false` de antes.
  total = clients.length,
  dormant = false,
  dormantTotal,
  tenantName,
  publicUrl,
  nowMs,
}: JugadoresViewProps) {
  // Las pastillas no tienen sentido en un complejo sin ningún cliente: ahí va
  // el EmptyState de "Todavía no tenés clientes" y nada más.
  const showFilters = !(clients.length === 0 && !q && !dormant && page === 0)

  /**
   * Con el filtro puesto, la acción de la fila es escribirle: un `wa.me` con el
   * mensaje ya redactado, que el dueño o el encargado manda desde su teléfono.
   * Sin teléfono marcable no se ofrece (un `wa.me` roto es peor que ninguno).
   * "Vincular" sigue en "Todas".
   */
  const renderWhatsappButton = (c: ClientListRow) => {
    const href = buildWhatsappUrl(c.phone, winBackMessage({ name: c.name, tenantName, publicUrl }))
    if (!href) return null
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Escribirle por WhatsApp a ${c.name}`}
        className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-semibold text-foreground transition-colors hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring md:min-h-0 md:py-1.5"
      >
        <WhatsappIcon
          className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400"
          aria-hidden="true"
        />
        WhatsApp
      </a>
    )
  }

  const renderLastSeen = (c: ClientListRow) =>
    c.lastActiveAt ? (
      <p className="text-xs text-muted-foreground">
        Última vez{' '}
        <span className="font-medium text-foreground">{lastSeenLabel(c.lastActiveAt, nowMs)}</span>
      </p>
    ) : null

  const renderLinkButton = (c: ClientListRow) =>
    // «Jugador eliminado» no se vincula a nadie: esa persona borró su cuenta.
    c.kind === 'contact' && c.name !== REMOVED_CONTACT_NAME ? (
      <LinkContactDialog
        contactKey={c.key}
        contactName={c.name}
        contactPhone={c.phone}
        fixedCount={c.fixedCount}
        suggestedPlayerId={c.suggestedPlayerId}
        suggestedPlayerName={c.suggestedPlayerName}
        searchAction={searchAction}
        linkAction={linkAction}
      />
    ) : null

  const renderRowAction = (c: ClientListRow) =>
    dormant ? renderWhatsappButton(c) : renderLinkButton(c)

  return (
    <div className="space-y-3 lg:space-y-6">
      {/* Encabezados (2026-12-06): "Personas · Turnos fijos" nombra la pantalla y va en la barra,
          en el teléfono y en la compu. Personas no tiene acción principal. */}
      <h1 className="sr-only">Personas</h1>
      <AdminTitleBar title="Personas" nav={<ClientesTabs active="/jugadores" />} desk />

      <div className="card-entrance space-y-3" style={{ animationDelay: '120ms' }}>
        <form method="GET" className="relative max-w-md">
          <MagnifyingGlassIcon
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            type="search"
            name="q"
            aria-label="Buscar personas"
            defaultValue={q ?? ''}
            placeholder="Nombre, teléfono o email"
            className="w-full min-h-11 rounded-md border border-border py-2 pl-9 pr-3 text-base md:min-h-0 md:text-sm focus:border-emerald-600 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-emerald-500"
          />
          {/* Buscar no saca el filtro: el form GET manda solo sus campos. */}
          {dormant && <input type="hidden" name="filtro" value={DORMANT_FILTER_PARAM} />}
        </form>

        {showFilters && (
          <nav aria-label="Filtrar personas" className="flex flex-wrap gap-2">
            <FilterPill href={pageHref(q, 0)} active={!dormant}>
              Todas
            </FilterPill>
            <FilterPill href={pageHref(q, 0, true)} active={dormant}>
              Dejaron de venir <span className="tabular-nums">· {dormantTotal}</span>
            </FilterPill>
          </nav>
        )}
      </div>

      {clients.length === 0 ? (
        q ? (
          <EmptyState
            compact
            title="No encontramos personas con esa búsqueda."
            action={
              <Link
                href={pageHref('', 0, dormant)}
                className="inline-flex min-h-11 items-center font-medium text-foreground underline underline-offset-4 hover:text-primary focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
              >
                Borrar búsqueda
              </Link>
            }
          />
        ) : page > 0 ? (
          // Página fuera de rango (`?pagina=999`, o un link viejo después de que
          // bajó el total): el array de ESTA página está vacío, pero el complejo
          // sí tiene clientes. Antes caía en el EmptyState de "todavía no tenés
          // clientes" —y encima con el link "Anteriores" al lado, contradiciéndolo
          // en la misma pantalla (🟡 QA 2026-08-13).
          <p className="text-sm text-muted-foreground">
            No hay personas en esta página.{' '}
            <Link href={pageHref(q, 0, dormant)} className="font-medium text-foreground underline">
              Volver al principio
            </Link>
          </p>
        ) : dormant ? (
          <EmptyState
            icon={UserCheckIcon}
            title="Nadie dejó de venir"
            description={`Acá aparecen los clientes con ${DORMANT_MIN_BOOKINGS} reservas o más que hace ${DORMANT_WEEKS} semanas no reservan.`}
          />
        ) : (
          <EmptyState
            icon={UsersIcon}
            title="Todavía no tenés clientes"
            description="Aparecen acá cuando alguien reserva online o cuando cargás un turno fijo a su nombre. Compartí el link público de tu complejo para que empiecen a llegar."
            action={
              // JugadoresView solo recibe `clients`/`q` por prop (no slug ni
              // appUrl): armar el link público acá duplicaría buildPublicLinkUrl
              // fuera de su lugar. Menor acople: mandar al panel, que ya muestra
              // y copia ese link (OnboardingChecklist/dashboard).
              <Link
                href="/dashboard"
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 md:h-10"
              >
                Ir a Hoy para compartir tu link
              </Link>
            }
          />
        )
      ) : (
        <ListCard scrollLabel="Personas">
          {clients.map((c) =>
            c.kind === 'player' ? (
              <ListRow
                key={c.key}
                href={`/jugadores/${c.playerId}`}
                title={c.name}
                subtitle={`${c.phone ?? c.email} · ${metaLine(c)}`}
                // Con el filtro, el botón de WhatsApp ya va abajo y "Última vez" explica por
                // qué está en la lista: las ausencias no suman.
                status={
                  !dormant && c.noshowCount > 0
                    ? {
                        text: `${c.noshowCount} ausencia${c.noshowCount !== 1 ? 's' : ''}`,
                        tone: 'warning',
                      }
                    : undefined
                }
                below={
                  (dormant && c.lastActiveAt) || c.tags.length > 0 ? (
                    <>
                      {dormant && renderLastSeen(c)}
                      <PlayerTagChips tags={c.tags} className={dormant ? 'mt-1.5' : undefined} />
                    </>
                  ) : undefined
                }
                actions={dormant ? renderWhatsappButton(c) : undefined}
              />
            ) : (
              // El contacto sin cuenta no se toca: sus botones van en `actions`. El botón
              // "Vincular" queda fuera de cualquier <a>: un <button> dentro de un link es HTML
              // inválido y rompe la hidratación.
              <ListRow
                key={c.key}
                title={c.name}
                titleAside={<SinCuentaBadge />}
                subtitle={`${c.phone} · ${metaLine(c)}`}
                below={
                  (dormant && c.lastActiveAt) || (!dormant && c.suggestedPlayerName) ? (
                    <>
                      {dormant && renderLastSeen(c)}
                      {!dormant && c.suggestedPlayerName && (
                        <span className="block truncate text-xs text-emerald-700 dark:text-emerald-400">
                          Mismo teléfono que {c.suggestedPlayerName}
                        </span>
                      )}
                    </>
                  ) : undefined
                }
                actions={renderRowAction(c)}
              />
            ),
          )}
        </ListCard>
      )}

      {/* B10 — antes la lista se cortaba en 200 SIN decirlo: la persona 201 no
          existía para esta pantalla y el único modo de alcanzarla era adivinar
          su nombre en el buscador. Condicionado a que haya filas: una página
          fuera de rango ya tiene su propio link de vuelta arriba, así que acá
          abajo el paginador sería ruido (o peor, un "Anteriores" que lleva a
          otra página igual de vacía). */}
      {clients.length > 0 && (
        <Pager
          label="Paginación de personas"
          page={page}
          total={total}
          pageSize={CLIENTES_PAGE_SIZE}
          shown={clients.length}
          className="pt-4"
          hrefFor={(p) => pageHref(q, p, dormant)}
        />
      )}
    </div>
  )
}
