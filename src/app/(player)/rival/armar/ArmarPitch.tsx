import { cn } from '@/lib/utils'
import type { ListPlayer } from '@/modules/rival/match-list'
import { isDensePitch, landscapeSlots, type PitchSlot } from '@/modules/rival/matchday-pitch'
import { initialOf } from '@/modules/rival/matchday-display'

type Seat = { slot: PitchSlot; who: 'me' | ListPlayer | null }

/** El primer lugar de campo: los dos primeros son los arcos. */
export const FIRST_FIELD_SEAT = 2

/**
 * Mi lugar, si sigue existiendo con este cupo. `null` = lo armo pero no juego. Se guarda contando los
 * dos arcos aunque roten: al volver a "Con arqueros" sigo en el mismo lugar. Rotando, el dibujo no
 * tiene arcos y se cuenta desde el primero de campo.
 */
export function seatWithin(
  seat: number | null,
  maxStarters: number,
  rotating: boolean,
): number | null {
  if (seat === null) return null
  const drawn = rotating ? Math.max(0, seat - FIRST_FIELD_SEAT) : seat
  return drawn >= maxStarters ? (rotating ? 0 : FIRST_FIELD_SEAT) : drawn
}

/** Yo donde toqué, los arqueros de la lista en los arcos y el resto en el campo, en orden. */
function seatPlayers(
  maxStarters: number,
  mySeat: number | null,
  list: readonly ListPlayer[],
  rotating: boolean,
): Seat[] {
  const seats: Seat[] = landscapeSlots(maxStarters, rotating).map((slot, i) => ({
    slot,
    who: i === mySeat ? 'me' : null,
  }))
  const free = (kind: PitchSlot['kind']) =>
    seats.find((s) => s.who === null && s.slot.kind === kind)
  for (const p of list.filter((x) => x.goalkeeper)) {
    const seat = free('goalkeeper') ?? free('field')
    if (seat) seat.who = p
  }
  for (const p of list.filter((x) => !x.goalkeeper)) {
    const seat = free('field') ?? free('goalkeeper')
    if (seat) seat.who = p
  }
  return seats
}

export function GloveIcon() {
  return (
    <svg
      viewBox="10 8 28 30"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      aria-hidden="true"
    >
      <path d="M17 35V24l-3-3c-2-2 1-5 3-3l2 2v-7c0-3 4-3 4 0v-1c0-3 4-3 4 0v1c0-3 4-3 4 0v2c0-2 3-2 3 0v12c0 4-2 6-3 8z" />
      <path d="M17 31h14" />
    </svg>
  )
}

function seatLabel({ slot, who }: Seat, n: number, rotating: boolean): string {
  const place = slot.kind === 'goalkeeper' ? `Arco ${n + 1}` : `Lugar ${rotating ? n + 1 : n - 1}`
  if (who === 'me') return `${place}, vos`
  return who ? `${place}, ${who.name}` : `${place}, libre`
}

/** La cancha de Armar: tocás un lugar y es el tuyo. Con la lista pegada, muestra a los demás. */
export function ArmarPitch({
  maxStarters,
  mySeat,
  myName,
  list,
  rotating,
  onSeat,
}: {
  maxStarters: number
  mySeat: number | null
  myName: string
  list: readonly ListPlayer[]
  /** Rotan el arco: sin arcos para elegir. */
  rotating: boolean
  onSeat: (seat: number) => void
}) {
  const seats = seatPlayers(maxStarters, mySeat, list, rotating)
  return (
    <div
      className={cn(
        'ra-pitch',
        isDensePitch(maxStarters, rotating) && 'ra-pitch--dense',
        // Rotando, hasta 20 son 5 columnas: el nombre entra igual.
        rotating && maxStarters <= 20 && 'ra-pitch--names',
      )}
    >
      <svg
        className="ra-lines"
        viewBox="0 0 358 232"
        preserveAspectRatio="none"
        fill="none"
        aria-hidden="true"
      >
        <rect x="10" y="10" width="338" height="212" rx="3" />
        <path d="M179 10V222M10 66H52V166H10M348 66H306V166H348M52 98A22 22 0 0 1 52 134M306 98A22 22 0 0 0 306 134" />
        <circle cx="179" cy="116" r="32" />
      </svg>
      <ul aria-label="Elegí tu lugar">
        {seats.map((seat, i) => {
          const { slot, who } = seat
          const mine = who === 'me'
          return (
            <li key={i} style={{ left: `${slot.x}%`, top: `${slot.y}%` }}>
              <button
                type="button"
                className="ra-seat"
                aria-pressed={mine}
                onClick={() => onSeat(rotating ? i + FIRST_FIELD_SEAT : i)}
              >
                <span className="sr-only">{seatLabel(seat, i, rotating)}</span>
                <span
                  className="ra-chip"
                  aria-hidden="true"
                  data-who={mine ? 'me' : who ? 'list' : 'free'}
                >
                  {mine ? (
                    initialOf(myName)
                  ) : who ? (
                    initialOf(who.name)
                  ) : slot.kind === 'goalkeeper' ? (
                    <GloveIcon />
                  ) : (
                    '+'
                  )}
                </span>
                {who ? <small aria-hidden="true">{mine ? 'Vos' : who.name}</small> : null}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
