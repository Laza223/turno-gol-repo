/**
 * La Grilla en el celular y la tablet (rediseño mobile, 2026-12-07). Viven
 * acá y no en los componentes para que esos archivos exporten solo
 * componentes (Fast Refresh).
 */

const shortDateFormatter = new Intl.DateTimeFormat('es-AR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'America/Argentina/Buenos_Aires',
})

/** "Dom 6 dic": la fecha del celular, que comparte la barra de arriba con Hoy, compartir y la vista. */
export function shortDateLabel(date: string): string {
  const parts = shortDateFormatter.formatToParts(new Date(`${date}T12:00:00Z`))
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    (parts.find((p) => p.type === type)?.value ?? '').replace('.', '')
  const weekday = get('weekday')
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${get('day')} ${get('month')}`
}

/**
 * Ancho mínimo de cada cancha en el celular y la tablet. Hasta 3 canchas
 * entran todas sin scroll lateral (`minmax(0, 1fr)`); con 4 o más, 112 px
 * cada una y la columna de horas fija mientras se scrollea de costado.
 */
export function phoneColClass(courtCount: number): string {
  return courtCount <= 3 ? '[--tg-col:0px]' : '[--tg-col:7rem]'
}
