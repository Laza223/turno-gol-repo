import Link from 'next/link'
import { withTenantContext } from '@/shared/db/client'
import {
  countCashFlows,
  getCashFlows,
  getDaySummary,
  getWrittenOffForDay,
} from '@/modules/cashflow/cashflow.service'
import { getStreetMoney, sumStreetMoney } from '@/modules/cashflow/street-money.service'
import {
  DEFAULT_STREET_MONEY_WINDOW,
  STREET_MONEY_DEFAULT_MONTHS,
} from '@/modules/cashflow/street-money-window'
import { lowStockCount } from '@/modules/canteen/canteen.service'
import { listPendingRefunds } from '@/modules/payments/refund.service'
import { track } from '@/shared/observability/breadcrumbs'
import { Pager } from '@/components/ui/pager'
import { CajaTabs } from '../components/CajaTabs'
import { isCanteenEnabled } from '@/modules/tenants/tenant.utils'
import { AddMovementButton } from '../cantina/AddMovementButton'
import { PendingRefundsList } from '../devoluciones/PendingRefundsList'
import { markRefundSettledAction } from '../devoluciones/actions'
import { createCashFlowAction } from '../actions'
import { requireCajaContext } from '../queries'
import { addDays, parseCajaDay, shortDateLabel } from '../caja-lib'
import { CuentasPending } from './CuentasPending'
import { PeriodPicker } from '@/components/admin/PeriodPicker'
import { DATE_TOKEN } from '@/components/admin/period-token'
import { NightLedger } from './NightLedger'
import { NightSummary } from './NightSummary'
import { toLedgerRow } from './ledger'

/**
 * Movimientos por página. Una noche entera entra en una (en el Vagón, entre 36 y
 * 70): el libro se agrupa por hora y se filtra sobre lo que trae la página.
 */
const MOVEMENTS_PAGE_SIZE = 100

/** `?mov=` es 1-based en la URL (igual que `?pagina=` de /jugadores). Basura → 1. */
function parseMovementsPage(raw: string | undefined): number {
  const n = Number(raw)
  return Number.isInteger(n) && n > 1 ? n - 1 : 0
}

/**
 * Cuentas: el libro de la noche (diseño elegido por el dueño entre variantes el
 * 2026-09-25, `docs/decisions/2026-09-25-caja-libro-de-la-noche.md`).
 *
 * Arriba, cuánto entró y por dónde. Después, lo que falta cobrar en un renglón
 * por tipo (fiados y turnos no cobrados), que abre su lista en un modal. Y
 * abajo, a todo el ancho, los movimientos del día agrupados por hora. Antes los
 * movimientos quedaban detrás de una tabla de 25 filas de lo sin cobrar, y en
 * el teléfono, al final de todo.
 *
 * El día es el OPERATIVO del complejo (`cutoffMins`) y se elige en la píldora de la barra:
 * a la hora del corte la noche que terminó pasa a "Ayer" en vez de desaparecer.
 * Lo sin cobrar no depende del día que se mira: es todo lo pendiente.
 */
export default async function CajaCuentasPage(props: {
  searchParams: Promise<{ todas?: string; mov?: string; dia?: string }>
}) {
  const { tenant, cutoffMins, today } = await requireCajaContext()
  const searchParams = await props.searchParams

  // B11: por defecto los últimos 12 meses. Lo viejo NO desaparece ni deja de
  // deberse — `?todas=1` lo trae entero. Ver street-money-window.ts.
  const showAll = searchParams.todas === '1'
  const window = showAll ? 'all' : DEFAULT_STREET_MONEY_WINDOW
  const movPage = parseMovementsPage(searchParams.mov)
  const day = parseCajaDay(searchParams.dia, today)
  const isToday = day === today

  const { summary, movRows, movTotal, streetMoneyRows, refunds, lowStock, writtenOff } =
    await withTenantContext(tenant.id, async (tx) => {
      const [s, cf, n, sm, rf, ls, wo] = await Promise.all([
        getDaySummary(tenant.id, day, cutoffMins, tx),
        getCashFlows(tenant.id, day, cutoffMins, tx, {
          limit: MOVEMENTS_PAGE_SIZE,
          offset: movPage * MOVEMENTS_PAGE_SIZE,
        }),
        // El total del paginador: "Mostrando 101–140 de 140".
        countCashFlows(tenant.id, day, cutoffMins, tx),
        getStreetMoney(tenant.id, tx, window),
        listPendingRefunds(tenant.id, tx),
        // Cuentas no carga el catálogo: el aviso de stock sale de un COUNT.
        lowStockCount(tenant.id, tx),
        getWrittenOffForDay(tenant.id, day, cutoffMins, tx),
      ])
      return {
        summary: s,
        movRows: cf,
        movTotal: n,
        streetMoneyRows: sm,
        refunds: rf,
        lowStock: ls,
        writtenOff: wo,
      }
    })

  // Proxy "plata en la calle: tendencia ↓ por tenant" (§11) — misma fuente que
  // la pantalla, así que el dato instrumentado nunca puede divergir del que se ve.
  track.cashflow('street_money.viewed', {
    tenantId: tenant.id,
    totalCents: sumStreetMoney(streetMoneyRows),
  })

  /** La URL de Cuentas con sus tres estados. Cambiar de día vuelve a la primera página. */
  function cuentasHref({
    all = showAll,
    mov = movPage,
    dia = day,
  }: {
    all?: boolean
    mov?: number
    dia?: string
  }) {
    const qs = new URLSearchParams()
    if (dia !== today) qs.set('dia', dia)
    if (all) qs.set('todas', '1')
    if (mov > 0) qs.set('mov', String(mov + 1))
    const s = qs.toString()
    return s ? `/caja/cuentas?${s}` : '/caja/cuentas'
  }

  const yesterday = addDays(today, -1)
  const dayName = shortDateLabel(day)
  /** "Jue 22": el día de la semana y el número, para la píldora del teléfono y los botones rápidos. */
  const chipLabel = (d: string) => {
    const [weekday = '', num = ''] = shortDateLabel(d).split(' ')
    return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${num}`
  }
  const relLabel = (d: string) => (d === today ? 'Hoy' : d === yesterday ? 'Ayer' : chipLabel(d))
  // El selector de la noche (encabezados, 2026-12-06): hoy, ayer y las cinco noches anteriores
  // a mano; cualquier otra, en el calendario. No hay noches que vengan.
  const nights = Array.from({ length: 7 }, (_, i) => addDays(today, -i))
  const dayPicker = (
    <PeriodPicker
      title="¿Qué noche querés ver?"
      label={relLabel(day)}
      deskLabel={isToday ? `Hoy · ${dayName}` : day === yesterday ? `Ayer · ${dayName}` : dayName}
      isCurrent={isToday}
      options={nights.map((d) => ({
        key: d,
        label: relLabel(d),
        href: cuentasHref({ dia: d, mov: 0 }),
        active: d === day,
      }))}
      calendar={{
        value: day,
        hrefTemplate: cuentasHref({ dia: DATE_TOKEN, mov: 0 }),
        max: today,
      }}
      reset={{ label: 'Volver a hoy', href: cuentasHref({ dia: today, mov: 0 }) }}
    />
  )
  const heading = isToday ? 'Entró hoy' : day === yesterday ? 'Entró ayer' : `Entró el ${dayName}`

  return (
    <div className="space-y-3 lg:space-y-5">
      {/* La noche que se mira va en la barra, al lado de las pestañas, en el teléfono y en la
          compu (encabezados, 2026-12-06). */}
      <CajaTabs
        active="/caja/cuentas"
        lowStock={lowStock}
        canteenEnabled={isCanteenEnabled(tenant.settings)}
        actions={dayPicker}
      />

      <PendingRefundsList rows={refunds} action={markRefundSettledAction} />

      <NightSummary heading={heading} summary={summary} writtenOff={writtenOff} />

      <CuentasPending
        rows={streetMoneyRows}
        windowNote={
          showAll ? (
            <>
              Se ve todo lo registrado.{' '}
              <Link
                href={cuentasHref({ all: false })}
                className="underline underline-offset-4 hover:text-foreground"
              >
                Ver solo los últimos {STREET_MONEY_DEFAULT_MONTHS} meses
              </Link>
            </>
          ) : (
            <>
              Se ven los últimos {STREET_MONEY_DEFAULT_MONTHS} meses.{' '}
              <Link
                href={cuentasHref({ all: true })}
                className="underline underline-offset-4 hover:text-foreground"
              >
                Ver los anteriores
              </Link>
            </>
          )
        }
      />

      <NightLedger
        rows={movRows.map(toLedgerRow)}
        total={movTotal}
        actions={
          // Registrar un movimiento es cosa del día que corre: en un día pasado
          // quedaría con la hora de ahora y fuera de ese día.
          isToday && (
            <AddMovementButton
              label="Registrar movimiento"
              date={today}
              cutoffMins={cutoffMins}
              createCashFlowAction={createCashFlowAction}
            />
          )
        }
        {...(movPage > 0 && movRows.length === 0
          ? {
              // Página fuera de rango (`?mov=9` de un link viejo): no es "sin
              // movimientos", es "esa página no existe".
              emptyTitle: 'Esa página no existe',
              emptyDescription: 'No hay tantos movimientos en este día.',
            }
          : isToday
            ? {
                emptyTitle: 'Todavía no entró plata hoy',
                emptyDescription:
                  'Los cobros de turnos y las ventas de cantina aparecen acá a medida que se registran.',
              }
            : {
                emptyTitle: 'Ese día no hubo movimientos',
                emptyDescription: 'No se registraron cobros, ventas ni gastos.',
              })}
        footer={
          movTotal > MOVEMENTS_PAGE_SIZE && (
            <Pager
              label="Paginación de movimientos del día"
              page={movPage}
              total={movTotal}
              pageSize={MOVEMENTS_PAGE_SIZE}
              shown={movRows.length}
              hrefFor={(page) => cuentasHref({ mov: page })}
            />
          )
        }
      />
    </div>
  )
}
