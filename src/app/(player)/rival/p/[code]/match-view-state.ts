import type { RivalPublicMatch, RivalRosterEntry } from '@/modules/rival/rival.types'

/** Lo que dice el aviso de "recién armado" arriba del partido. */
function createdCopy(seeking: RivalPublicMatch['seeking']): { title: string; line: string } {
  // El título es uno solo; que quedó publicado lo dice la línea (y el bloque "Publicado en RIVAL").
  const title = 'Partido armado'
  if (seeking === 'players') {
    return {
      title,
      line: 'Ya está publicado en RIVAL. Pasale el link al grupo y los que vengan con vos confirman con un toque.',
    }
  }
  if (seeking === 'rival') {
    return {
      title,
      line: 'Ya está publicado en RIVAL. Mientras tanto, pasale el link a tu equipo.',
    }
  }
  return { title, line: 'Pasale el link al grupo. Cada uno confirma con un toque.' }
}

function canLeaveMatch(
  open: boolean,
  isOrganizer: boolean,
  me: RivalRosterEntry | undefined,
): boolean {
  if (!open || isOrganizer || me === undefined) return false
  return me.status === 'confirmed' || me.status === 'bench' || me.status === 'requested'
}

/** Todo lo que `MatchView` deriva del partido, el plantel y la hora: sin JSX ni efectos. */
export function deriveMatchView({
  match,
  roster,
  now,
  justCreated,
}: {
  match: RivalPublicMatch
  roster: RivalRosterEntry[]
  now: Date
  justCreated: boolean
}) {
  const canceled = match.status === 'canceled'
  const ended = !canceled && match.startsAt.getTime() <= now.getTime()
  const open = !canceled && !ended
  const me = roster.find((r) => r.isMe)
  // Quien se bajó vuelve por el link (spec §4); el organizador no "va" ni se baja: cancela.
  const canJoin = open && !match.isOrganizer && (!me || me.status === 'left')
  const canLeave = canLeaveMatch(open, match.isOrganizer, me)
  // Recién armado y del organizador: arriba sale el aviso con lo que sigue. El orden de la vista no cambia.
  const showCreated = justCreated && match.isOrganizer && open
  return {
    canceled,
    ended,
    open,
    me,
    confirmed: roster.filter((r) => r.status === 'confirmed'),
    bench: roster.filter((r) => r.status === 'bench'),
    requested: roster.filter((r) => r.status === 'requested'),
    canJoin,
    canLeave,
    full: match.confirmedCount >= match.capacity,
    showCreated,
    created: createdCopy(match.seeking),
  }
}
