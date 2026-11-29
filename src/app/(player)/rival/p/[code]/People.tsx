import { ViewTransition } from 'react'
import { cn } from '@/lib/utils'
import type { RivalPublicMatch, RivalRosterEntry } from '@/modules/rival/rival.types'
import type { ActionResult } from '@/shared/types/action-result'
import { canAcceptRequest } from './organizer-rules'
import { rowFacts } from './people-facts'
import { RemoveRowAction, RequestRowActions } from './RowActions'
import './partido.css'

function initialsOf(shortName: string): string {
  return shortName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
}

function Avatar({ entry }: { entry: RivalRosterEntry }) {
  return entry.avatarUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={entry.avatarUrl} alt="" className="ri-avatar" />
  ) : (
    <span aria-hidden className="ri-avatar">
      {initialsOf(entry.shortName)}
    </span>
  )
}

/**
 * Lo que el organizador decide en las filas: aceptar, rechazar y sacar. La denuncia no va en la
 * fila: es una sola entrada al final de la vista (`ReportEntry`).
 */
export type RowActionProps = {
  match: Pick<RivalPublicMatch, 'capacity' | 'confirmedCount'>
  /** Todo el plantel (para saber si ya hay un capitán rival confirmado). */
  roster: RivalRosterEntry[]
  decideAction: (participantId: string, d: 'accept' | 'decline') => Promise<ActionResult>
  removeAction: (participantId: string) => Promise<ActionResult>
}

/** Las acciones de una fila, o `null` si no le toca ninguna (la propia, o un estado sin acción). */
function rowActions(entry: RivalRosterEntry, actions: RowActionProps | undefined) {
  if (!actions || entry.isMe) return null
  if (entry.status === 'requested') {
    return (
      <RequestRowActions
        participantId={entry.participantId}
        canAccept={canAcceptRequest(entry, actions.match, actions.roster)}
        decideAction={actions.decideAction}
      />
    )
  }
  if (entry.status === 'confirmed' || entry.status === 'bench') {
    return (
      <RemoveRowAction
        participantId={entry.participantId}
        name={entry.shortName}
        removeAction={actions.removeAction}
      />
    )
  }
  return null
}

function PersonName({ entry }: { entry: RivalRosterEntry }) {
  return (
    <p className="break-words font-semibold text-portal-ink">
      {entry.role === 'rival_captain' ? 'Equipo rival: ' : ''}
      {entry.shortName}
      {entry.isMe && <span className="font-normal text-portal-soft"> (vos)</span>}
    </p>
  )
}

/**
 * Una fila del plantel. Con `detail` (solo el organizador) suma la ficha de la spec §6, salvo en la
 * propia. El estado no se repite en la fila: lo dice el título de la sección.
 */
function PersonRow({
  entry,
  detail,
  actions,
}: {
  entry: RivalRosterEntry
  detail: boolean
  actions?: RowActionProps
}) {
  const facts = rowFacts(entry, detail)
  const buttons = rowActions(entry, actions)
  return (
    <li className="ri-req">
      <Avatar entry={entry} />
      <div className="min-w-0">
        <PersonName entry={entry} />
        {facts.length > 0 && <p className="rv-small tabular-nums">{facts.join(' · ')}</p>}
      </div>
      {buttons && <div className="pa-links ri-req__actions">{buttons}</div>}
    </li>
  )
}

export function PeopleSection({
  title,
  entries,
  detail,
  actions,
}: {
  title: string
  entries: RivalRosterEntry[]
  detail: boolean
  actions?: RowActionProps
}) {
  if (entries.length === 0) return null
  return (
    <section aria-label={title} className="rv-panel glass-painted rv-rise gap-1">
      <h2 className="rv-h2">{title}</h2>
      <ul>
        {/* Un pedido aceptado o rechazado sale de la lista: la fila se cierra y las demás suben. */}
        {entries.map((e) => (
          <ViewTransition
            key={e.participantId}
            exit="portal-cerrar"
            update="portal-mover"
            default="none"
          >
            <PersonRow entry={e} detail={detail} actions={actions} />
          </ViewTransition>
        ))}
      </ul>
    </section>
  )
}

/** Mi estado cuando juego o pedí sumarme (el resultado de "Voy", en palabras de la spec §5.2). */
export function myStatusLine(status: RivalRosterEntry['status']): string | null {
  switch (status) {
    case 'confirmed':
      return 'Listo, estás adentro. Nos vemos en la cancha.'
    case 'bench':
      return 'Quedaste en el banco. Si alguien se baja, entrás vos. Lo ves en Mis partidos.'
    case 'requested':
      return 'Pedido enviado. Te avisamos por mail si te aceptan.'
    case 'declined':
      return 'Esta vez no hubo lugar.'
    default:
      return null
  }
}

/**
 * Mi estado, arriba del cupo: es la respuesta al toque ("Voy", "Quiero sumarme") y lo primero que
 * tiene que leerse. En verde solo cuando ya estoy adentro; el resto, en la nota neutra.
 */
export function MyStatusNote({ line, inside }: { line: string; inside: boolean }) {
  return (
    <p role="status" className={cn('pa-note font-semibold text-portal-ink', inside && 'rp-place')}>
      {line}
    </p>
  )
}
