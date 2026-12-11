/**
 * El día operativo escrito para la barra de Hoy: "jue 4 de diciembre" y, en el
 * teléfono, "jue 4 dic". Siempre en hora de Argentina.
 */
export function dayLabelsArt(date: string): { medium: string; short: string } {
  const noon = new Date(`${date}T12:00:00-03:00`)
  const tz = { timeZone: 'America/Argentina/Buenos_Aires' } as const
  const weekday = noon.toLocaleDateString('es-AR', { weekday: 'short', ...tz }).replace('.', '')
  const day = noon.toLocaleDateString('es-AR', { day: 'numeric', ...tz })
  const month = noon.toLocaleDateString('es-AR', { month: 'long', ...tz })
  return {
    medium: `${weekday} ${day} de ${month}`,
    short: `${weekday} ${day} ${month.slice(0, 3)}`,
  }
}
