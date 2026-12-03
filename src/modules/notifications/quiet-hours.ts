/**
 * Horario silencioso de los avisos que salen solos (mails de RIVAL hoy; avisos
 * al complejo por WhatsApp después).
 *
 * Un jugador reserva a las 2am: si el aviso sale de madrugada, molesta. Regla:
 * durante la madrugada (00:00–08:00 en la timezone dada) el aviso no sale en el
 * momento sino que se agenda para las 08:00 locales.
 *
 * Función pura: dada la hora actual y la timezone, devuelve el instante (UTC) en
 * que debe salir el aviso, o `null` si puede salir ya.
 */

/** Hora local (inclusive) a partir de la cual el aviso sale en el momento. */
const QUIET_HOURS_END = 8

type ZonedParts = {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

function zonedParts(date: Date, timeZone: string): ZonedParts {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
  const map: Record<string, number> = {}
  for (const p of dtf.formatToParts(date)) {
    if (p.type !== 'literal') map[p.type] = Number(p.value)
  }
  return {
    year: map.year!,
    month: map.month!,
    day: map.day!,
    // Intl puede emitir '24' a la medianoche en algunos runtimes; normalizamos.
    hour: (map.hour ?? 0) % 24,
    minute: map.minute ?? 0,
    second: map.second ?? 0,
  }
}

/**
 * Offset de la timezone (local − UTC) en ms, evaluado en `date`. Para zonas sin
 * DST (Argentina = UTC-3) es constante; para el resto es exacto en ese instante.
 */
function tzOffsetMs(timeZone: string, date: Date): number {
  const p = zonedParts(date, timeZone)
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
  return asUtc - date.getTime()
}

/** Convierte una hora de pared local (en `timeZone`) al instante UTC equivalente. */
function zonedToUtc(p: ZonedParts, timeZone: string): Date {
  const guessUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
  const offset = tzOffsetMs(timeZone, new Date(guessUtc))
  return new Date(guessUtc - offset)
}

/**
 * Devuelve el instante (UTC) en que debe salir un aviso respetando el horario
 * silencioso, o `null` si debe enviarse en el momento.
 *
 * @param now hora actual (UTC)
 * @param timeZone timezone del complejo (ej. 'America/Argentina/Buenos_Aires')
 */
export function quietHoursReleaseAt(now: Date, timeZone: string): Date | null {
  const local = zonedParts(now, timeZone)
  if (local.hour >= QUIET_HOURS_END) return null
  return zonedToUtc(
    {
      year: local.year,
      month: local.month,
      day: local.day,
      hour: QUIET_HOURS_END,
      minute: 0,
      second: 0,
    },
    timeZone,
  )
}
