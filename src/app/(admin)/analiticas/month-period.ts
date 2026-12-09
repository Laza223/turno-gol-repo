import { formatMonthLabel, prevMonthStr } from '@/modules/reports/report.utils'

const SHORT_MONTHS = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
]

/** Cuántos meses se ofrecen a mano en el selector (el último año). */
const MONTHS_OFFERED = 12

/** "Mar 2026": el botón de un mes. */
function shortMonth(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return `${SHORT_MONTHS[m - 1]} ${y}`
}

/**
 * Lo que necesita la píldora del mes de Reportes (encabezados, 2026-12-06): qué dice, qué meses
 * ofrece y adónde lleva cada uno. Pura, para que la página y la story armen lo mismo.
 *
 * - `month`: el mes que se mira (`YYYY-MM`); `thisMonth`: el mes en curso, en día operativo.
 * - Los meses van del más viejo al más nuevo, de a tres por renglón, terminando en el actual.
 */
export function monthPeriod(month: string, thisMonth: string) {
  const isCurrent = month === thisMonth
  const label = formatMonthLabel(month)
  const sameYear = month.slice(0, 4) === thisMonth.slice(0, 4)
  const months: string[] = []
  let m = thisMonth
  for (let i = 0; i < MONTHS_OFFERED; i++) {
    months.unshift(m)
    m = prevMonthStr(m)
  }
  return {
    isCurrent,
    // Teléfono: "Este mes", "Febrero" o, de otro año, "Dic 2025".
    label: isCurrent ? 'Este mes' : sameYear ? label.split(' ')[0] : shortMonth(month),
    deskLabel: isCurrent ? `Este mes · ${label}` : label,
    options: months.map((mm) => ({
      key: mm,
      label: shortMonth(mm),
      href: `/analiticas?month=${mm}`,
      active: mm === month,
    })),
    reset: { label: 'Volver a este mes', href: '/analiticas' },
  }
}

export type MonthPeriod = ReturnType<typeof monthPeriod>
