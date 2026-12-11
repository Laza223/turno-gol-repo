import { formatArs } from '@/lib/format'
import { AdminTitleBar } from '@/components/layout/admin-title-bar'
import { PeriodPicker } from '@/components/admin/PeriodPicker'
import type { RevenueReport } from '@/modules/reports/report.types'
import { ExportCsvButton } from './ExportCsvButton'
import MetricsDashboard from './MetricsDashboard'
import { MethodSummary, MonthBoard, MonthEmpty } from './MonthBoard'
import type { MonthPeriod } from './month-period'
import { CancelReasonsCard, type CancelReasonsSummary } from './CancelReasonsCard'

/**
 * Lo que dibuja `/analiticas`, separado de la página para que la story use la
 * misma composición (la página es async y lee la base). Ver el comentario de
 * `page.tsx` para qué muestra y por qué.
 */
export function AnaliticasView({
  report,
  month,
  isCurrent,
  isEmpty,
  canSeeSystem,
  period,
  csv,
  writtenOff,
  cancelReasons,
}: {
  report: RevenueReport
  /** 'YYYY-MM' elegido. */
  month: string
  /** Es el mes en curso (en día operativo del complejo). */
  isCurrent: boolean
  isEmpty: boolean
  canSeeSystem: boolean
  /** La píldora del mes (`monthPeriod`). */
  period: MonthPeriod
  /** Días operativos del mes, inclusive, para el export. */
  csv: { from: string; to: string }
  /** Lo dado por perdido en el mes (aparte de lo cobrado); sin nada no se dibuja. */
  writtenOff?: { totalCents: number; count: number }
  /** Por qué se cancelaron turnos en el mes; sin cancelaciones con motivo no se dibuja. */
  cancelReasons?: CancelReasonsSummary
}) {
  return (
    <div className="space-y-3 lg:space-y-5">
      {/* La barra es navegación: el título lo tiene que encontrar igual el lector de pantalla. */}
      <h1 className="sr-only">Reportes</h1>
      {/* La barra dice "Reportes" y lleva el mes, en el teléfono y en la compu (encabezados,
          2026-12-06). El logo del teléfono se va para que entren. */}
      <AdminTitleBar
        title="Reportes"
        desk
        hideLogo
        actions={
          <>
            <PeriodPicker title="Elegí un mes" optionsColumns={3} {...period} />
            {/* Sin movimientos no hay nada que exportar. */}
            {!isEmpty && (
              <ExportCsvButton from={csv.from} to={csv.to} className="hidden lg:inline-flex" />
            )}
          </>
        }
      />

      {isEmpty ? (
        <MonthEmpty month={month} isCurrent={isCurrent} />
      ) : (
        <MonthBoard report={report} month={month} isCurrent={isCurrent} />
      )}

      {writtenOff && writtenOff.count > 0 && (
        <p className="px-1 text-sm text-muted-foreground">
          No pagaron en el mes:{' '}
          <span className="font-medium tabular-nums text-foreground">
            {formatArs(writtenOff.totalCents)}
          </span>{' '}
          en {writtenOff.count === 1 ? '1 turno' : `${writtenOff.count} turnos`}
        </p>
      )}

      {/* Un bloque ausente no deja hueco: `empty:hidden` (sin hijos no hay fila). */}
      <div className="grid grid-cols-1 items-start gap-3 lg:gap-5 empty:hidden lg:grid-cols-2">
        {!isEmpty && <MethodSummary report={report} />}
        {cancelReasons && cancelReasons.total > 0 && <CancelReasonsCard summary={cancelReasons} />}
        {(isCurrent || canSeeSystem) && (
          <MetricsDashboard canSeeSystem={canSeeSystem} showRecent={isCurrent} />
        )}
      </div>

      {!isEmpty && <ExportCsvButton from={csv.from} to={csv.to} className="w-full lg:hidden" />}
    </div>
  )
}
