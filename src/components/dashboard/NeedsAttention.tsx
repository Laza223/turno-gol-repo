import { ArrowUUpLeftIcon, CaretRightIcon, PlugsIcon, XCircleIcon } from '@phosphor-icons/react/ssr'
import { ListCard, ListRow, LIST_ROW_PAD, rowStripe } from '@/components/ui/list-row'
import { TONE_BADGE, type StatusTone } from '@/lib/status-tone'
import { cn } from '@/lib/utils'
import { formatArs, relativeTimeEs } from '@/lib/format'
import type { AttentionItem } from '@/modules/home/home.types'

/**
 * Tono por alerta = ESTADO DE LA PLATA, no severidad genérica: ámbar es plata
 * que está trabada en las dos direcciones — la que el complejo debe devolver y
 * la seña que el jugador no llegó a pagar. El turno jugado sin cobrar (que era
 * la fila roja) salió de acá el 2026-09-19: se cobra desde el tablero "Turnos
 * de hoy", que es donde está el cliente esperando en el mostrador.
 */
const TONE_BY_KIND: Record<AttentionItem['kind'], StatusTone> = {
  // Rojo: cada reserva online que entra mientras tanto se pierde la seña.
  mp_disconnected: 'destructive',
  pending_refunds: 'warning',
  failed_deposit: 'warning',
}

const ICON_BY_KIND = {
  mp_disconnected: PlugsIcon,
  failed_deposit: XCircleIcon,
  pending_refunds: ArrowUUpLeftIcon,
} as const

/** Renglón principal: quién y dónde, o cuántas devoluciones (el monto va a la derecha). */
function headlineFor(item: AttentionItem): string {
  switch (item.kind) {
    case 'mp_disconnected':
      return 'Mercado Pago se desconectó'
    case 'failed_deposit':
      return `${item.contactName} · ${item.courtName}`
    case 'pending_refunds':
      return item.count === 1 ? '1 devolución pendiente' : `${item.count} devoluciones pendientes`
  }
}

/**
 * Segundo renglón: qué pasa y DESDE CUÁNDO. `since` ya llegaba en los tres
 * kinds y solo se usaba para ordenar (`sortAttentionItems`); pintarlo es lo
 * que deja ver de un vistazo si la seña se cayó recién o hace seis horas, que
 * es lo que decide si hay que llamar al jugador. Mismo helper que ya usan
 * `/caja/deudas` y `/caja/devoluciones`.
 */
function subtitleFor(item: AttentionItem, nowMs: number, isAdmin: boolean): string {
  const ago = relativeTimeEs(item.since.toISOString(), nowMs)
  switch (item.kind) {
    case 'mp_disconnected':
      return isAdmin
        ? `Las reservas online entran sin seña · ${ago}`
        : `Avisale al dueño para que lo reconecte · ${ago}`
    case 'failed_deposit':
      return `Seña rechazada · ${ago}`
    case 'pending_refunds':
      return `La más vieja, ${ago}`
  }
}

function actionFor(
  item: AttentionItem,
  isAdmin: boolean,
): { label: string; href: string; plain?: boolean } | null {
  switch (item.kind) {
    // Route handler que redirige a MP: `<a>` plano (un `Link` lo prefetchea) y solo
    // del dueño, porque oauth-start es solo admin.
    case 'mp_disconnected':
      return isAdmin ? { label: 'Reconectar', href: '/api/mp/oauth-start', plain: true } : null
    case 'failed_deposit':
      return { label: 'Ver reserva', href: `/reservas/${item.bookingId}` }
    // "Gestionar" no decía a dónde llevaba y era el único botón de la pantalla
    // que no nombraba su destino.
    case 'pending_refunds':
      return { label: 'Ver devoluciones', href: '/caja/cuentas' }
  }
}

/**
 * "Necesita tu atención" (Fase 2, contrato §4.1 + taxonomía
 * docs/decisions/2026-08-02-taxonomia-alertas-hoy.md): SOLO las anomalías de
 * la lista cerrada, cada una con su acción al lado.
 *
 * Va PRIMERO en la pantalla desde el rediseño del 2026-09-12: es el único
 * bloque que exige hacer algo, y estaba en el medio de dos bloques de lectura
 * (MASTER §9, serial position: lo crítico primero o último, nunca en el
 * medio). A las 17:00, con el cliente parado en el mostrador, el botón de
 * cobrar tiene que caer bajo el pulgar sin scrollear.
 *
 * Vacío no dibuja nada (decisión del dueño, 2026-09-24). Antes era una línea
 * verde, "Nada pendiente…", que ocupaba el primer renglón de la pantalla del
 * mostrador para decir "todo en orden" justo arriba de los turnos por cobrar
 * del tablero: dos mensajes que se contradecían a la vista.
 */
export function NeedsAttention({
  items,
  nowMs,
  isAdmin,
}: {
  items: AttentionItem[]
  nowMs: number
  isAdmin: boolean
}) {
  if (items.length === 0) return null

  return (
    <ListCard
      title="Necesita tu atención"
      meta={items.length === 1 ? '1 pendiente' : `${items.length} pendientes`}
    >
      {items.map((item) => {
        const Icon = ICON_BY_KIND[item.kind]
        const tone = TONE_BY_KIND[item.kind]
        const action = actionFor(item, isAdmin)
        const headline = headlineFor(item)
        // `pending_refunds` no tiene bookingId —es agregado— y además es
        // único por render, así que su propio kind alcanza.
        const key = 'bookingId' in item ? item.bookingId : item.kind
        const icon = (
          <span
            className={cn('flex size-9 items-center justify-center rounded-full', TONE_BADGE[tone])}
          >
            <Icon className="size-[18px]" aria-hidden="true" />
          </span>
        )
        const subtitle = (
          <span className="block whitespace-normal">{subtitleFor(item, nowMs, isAdmin)}</span>
        )
        const amount =
          item.kind === 'pending_refunds' ? { text: formatArs(item.totalCents) } : undefined
        // Toda la fila es la acción: el nombre accesible arranca por qué hace ("Ver reserva: …").
        // Va como texto oculto y no como `aria-label`: el nombre tiene que incluir todo lo que se
        // lee en la fila (axe, label-content-name-mismatch).
        const title = action ? (
          <>
            <span className="sr-only">{action.label}: </span>
            {headline}
          </>
        ) : (
          headline
        )

        // Route handler que redirige a MP: `<a>` plano (un `Link` lo prefetchea), así que
        // la fila se arma a mano con las mismas piezas que `ListRow`.
        if (action?.plain) {
          return (
            <li key={key} className={rowStripe(tone)}>
              <a
                href={action.href}
                className={cn(
                  'flex min-h-14 w-full items-start gap-3 text-left transition-colors hover:bg-accent/50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                  LIST_ROW_PAD,
                )}
              >
                <span className="mt-0.5 shrink-0">{icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-foreground">{title}</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    {subtitleFor(item, nowMs, isAdmin)}
                  </span>
                </span>
                <CaretRightIcon
                  aria-hidden
                  className="size-5 shrink-0 self-center text-muted-foreground/70"
                />
              </a>
            </li>
          )
        }
        return (
          <ListRow
            key={key}
            tone={tone}
            leading={icon}
            title={title}
            subtitle={subtitle}
            amount={amount}
            href={action?.href}
          />
        )
      })}
    </ListCard>
  )
}
