'use client'

import type { ActionResult } from '@/shared/types/action-result'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import dynamic from 'next/dynamic'
import { usePathname, useRouter } from 'next/navigation'
import {
  ArrowCounterClockwiseIcon,
  CalendarXIcon,
  FileXlsIcon,
  PencilSimpleIcon,
  SlidersHorizontalIcon,
  UserPlusIcon,
  UsersIcon,
  WalletIcon,
  XCircleIcon,
} from '@phosphor-icons/react/ssr'
import Link from 'next/link'
import type { AbonadoRow } from '@/modules/abonados/abonado.types'
import { formatYearMonthEs } from '@/lib/month-bounds'
import type {
  AbonadoBillingMode,
  AbonadoCoverageSummary,
  SettleAbonadoPeriodInput,
  SettlementActionResult,
  UpdateAbonadoAgreementResult,
} from '@/modules/settlements/settlement.types'
import type { AbonadoActionResult } from './actions'
import type { PreviewAbonadoSlotsInput, PreviewAbonadoSlotsResult } from './nuevo/actions'
import { Button, buttonVariants } from '@/components/ui/button'
import { Notice } from '@/components/ui/notice'
import { EmptyState } from '@/components/ui/empty-state'
import { ListCard, ListRow } from '@/components/ui/list-row'
import { PhoneLink } from '@/components/ui/phone-link'
import { formatArs, formatTime } from '@/lib/format'
import { abonadoStatusVisual } from './status-visual'
import { toast } from '@/hooks/use-toast'
import type {
  EditableCourt,
  PreviewUpdateAbonado,
  UpdateAbonadoFromDialog,
} from './AbonadoEditDialog'

// The reactivate/cancel dialogs pull in the Radix-backed ConfirmDialog and
// are only needed once an admin clicks a row action. Lazy-load the whole subtree
// and mount it only while a dialog is open, so ConfirmDialog stays out of the
// initial Abonados chunk.
const AbonadoDialogs = dynamic(() => import('./AbonadoDialogs').then((m) => m.AbonadoDialogs), {
  ssr: false,
})
// Mismo criterio para "Editar turno fijo": se baja recién al abrirlo.
const AbonadoEditDialog = dynamic(
  () => import('./AbonadoEditDialog').then((m) => m.AbonadoEditDialog),
  { ssr: false },
)

// Cobrar o saldar un mes o un pack, y cambiar cómo paga: también se bajan al abrirlos.
const AbonadoSettlementDialog = dynamic(
  () => import('./AbonadoSettlementDialog').then((m) => m.AbonadoSettlementDialog),
  { ssr: false },
)
const AbonadoAgreementDialog = dynamic(
  () => import('./AbonadoAgreementDialog').then((m) => m.AbonadoAgreementDialog),
  { ssr: false },
)

const DAY_NAMES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
const DAY_LABELS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

/** Returns today in ART (UTC-3) as YYYY-MM-DD */
function todayART(): string {
  const d = new Date(new Date().getTime() - 3 * 60 * 60 * 1000)
  return d.toISOString().slice(0, 10)
}

/** Returns today+7 in ART as YYYY-MM-DD */
function defaultCancelDate(): string {
  const d = new Date(new Date().getTime() - 3 * 60 * 60 * 1000 + 7 * 24 * 60 * 60 * 1000)
  return d.toISOString().slice(0, 10)
}

type DialogKind = 'reactivate' | 'cancel' | 'cancel-single' | 'edit' | 'settle' | 'agreement' | null

type RowState = {
  dialog: DialogKind
  /** Cancel-specific fields */
  cancelFromDate: string
  /** Reactivate preview data */
  reactivatePreviewDates: string[]
  reactivatePreviewConflicts: string[]
  reactivatePreviewLoading: boolean
  reactivatePreviewError: string | null
}

function defaultRowState(): RowState {
  return {
    dialog: null,
    cancelFromDate: defaultCancelDate(),
    reactivatePreviewDates: [],
    reactivatePreviewConflicts: [],
    reactivatePreviewLoading: false,
    reactivatePreviewError: null,
  }
}

/**
 * Las Server Actions llegan por PROP, no por import: ./actions y
 * ./nuevo/actions son `'use server'` y arrastran drizzle/postgres →
 * `node:async_hooks`, que rompe cualquier bundle de browser (Storybook).
 * Ver el comentario en ReservasPolicyForm.tsx.
 */
type ReactivateAbonadoAction = (id: string) => Promise<AbonadoActionResult>
type CancelAbonadoAction = (id: string, fromDate: string) => Promise<AbonadoActionResult>
type PreviewAbonadoSlotsAction = (
  input: PreviewAbonadoSlotsInput,
) => Promise<PreviewAbonadoSlotsResult>

type SettleAbonadoAction = (input: SettleAbonadoPeriodInput) => Promise<SettlementActionResult>
type UpdateAbonadoAgreementAction = (input: {
  abonadoId: string
  billingMode: AbonadoBillingMode
  pricePerSession: number
  agreedAmount: number
}) => Promise<UpdateAbonadoAgreementResult>

type Props = {
  abonados: AbonadoRow[]
  /** Meses saldados y packs vigentes por turno fijo. */
  coverageById?: Record<string, AbonadoCoverageSummary>
  /** Mes (AAAA-MM) desde el que ofrece "Saldar mes". */
  defaultYearMonth?: string
  /** Etiqueta del filtro activo (ej. "activos"), para un empty state que explique el vacío. */
  filterLabel?: string
  /** H054: viene de `?created=1` — page.tsx lo levanta del redirect de /abonados/nuevo. */
  justCreated?: boolean
  reactivateAction: ReactivateAbonadoAction
  cancelAction: CancelAbonadoAction
  previewSlotsAction: PreviewAbonadoSlotsAction
  /** Canchas del complejo, para el selector de "Editar turno fijo". */
  courts: EditableCourt[]
  previewUpdateAction: PreviewUpdateAbonado
  updateAction: UpdateAbonadoFromDialog
  settleAction?: SettleAbonadoAction
  updateAgreementAction?: UpdateAbonadoAgreementAction
}

const PILL =
  'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'

/** Lo que cuesta el turno fijo, para el monto de la derecha. */
function agreementLabel(a: AbonadoRow): string {
  return a.billingMode === 'monthly'
    ? a.agreedAmount > 0
      ? `${formatArs(a.agreedAmount)} por mes`
      : 'Por mes'
    : a.billingMode === 'pack'
      ? a.pricePerSession > 0
        ? `${formatArs(a.pricePerSession)} por turno`
        : 'Pack de turnos'
      : formatArs(a.pricePerSession)
}

/** Qué parte del turno fijo ya está saldada. */
function AbonadoAgreementInfo({
  abonado: a,
  coverage,
}: {
  abonado: AbonadoRow
  coverage?: AbonadoCoverageSummary
}) {
  const coveredMonths = coverage?.coveredMonths ?? []
  const remainingPack = coverage?.remainingPackSessions ?? 0
  const packTotal = coverage?.activePackTotalCredits ?? 0

  return (
    <span className="flex flex-wrap gap-1">
      {coveredMonths.length > 0 && (
        <span className={PILL}>Saldado: {coveredMonths.map(formatYearMonthEs).join(', ')}</span>
      )}
      {remainingPack > 0 && (
        <span className={PILL}>
          Pack: quedan {remainingPack}
          {packTotal > 0 ? ` de ${packTotal}` : ''}
        </span>
      )}
      {a.billingMode === 'monthly' && coveredMonths.length === 0 && remainingPack === 0 && (
        <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
          Mes sin saldar
        </span>
      )}
    </span>
  )
}

export function AbonadosList({
  abonados,
  coverageById,
  defaultYearMonth,
  filterLabel,
  justCreated,
  reactivateAction,
  cancelAction,
  previewSlotsAction,
  courts,
  previewUpdateAction,
  updateAction,
  settleAction,
  updateAgreementAction,
}: Props) {
  const router = useRouter()
  const pathname = usePathname()

  // H054: crear un abonado no mostraba ningún aviso al volver a /abonados,
  // la única de las 4 acciones del módulo sin confirmación visible. El toast
  // vive acá (no en la Server Action: redirect() corta la ejecución antes de
  // que el cliente pueda leer un estado de éxito). Limpia el query param para
  // que un refresh no vuelva a disparar el toast.
  useEffect(() => {
    if (!justCreated) return
    toast({ title: 'Turno fijo creado.', variant: 'success' })
    router.replace(pathname, { scroll: false })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [justCreated])

  if (abonados.length === 0) {
    return (
      <EmptyState
        icon={UsersIcon}
        title={filterLabel ? `Sin turnos fijos ${filterLabel}` : 'Sin turnos fijos registrados'}
        description={
          filterLabel
            ? 'No hay turnos fijos con este estado. Probá otro filtro o cargá uno nuevo.'
            : 'Creá el primer turno fijo para que aparezca acá.'
        }
        action={
          <div className="flex flex-col gap-2 sm:flex-row">
            <Link href="/abonados/nuevo" data-icon-start="" className={buttonVariants()}>
              <UserPlusIcon aria-hidden="true" />
              Nuevo turno fijo
            </Link>
            {/* Un complejo que recién arranca suele traer los fijos en una planilla. */}
            {!filterLabel && (
              <Link href="/abonados/importar" className={buttonVariants({ variant: 'outline' })}>
                <FileXlsIcon aria-hidden="true" />
                Importar planilla
              </Link>
            )}
          </div>
        }
      />
    )
  }

  return (
    <div className="space-y-3 lg:space-y-4">
      <Notice
        tone="info"
        action={
          <Link href="/grilla" className="shrink-0 font-semibold underline">
            Ir a la Grilla
          </Link>
        }
      >
        <strong>¿Avisan que no vienen un día?</strong> Cancelá solo ese turno desde la{' '}
        <strong>Grilla</strong> o la <strong>Agenda</strong>. El turno fijo sigue. Para cambiar
        todas las fechas, usá <strong>Editar turno fijo</strong>.
      </Notice>

      <ListCard title="Turnos fijos" meta={abonados.length} scrollLabel="Lista de turnos fijos">
        {abonados.map((a) => (
          <AbonadoListRow
            key={a.id}
            abonado={a}
            courtName={courts.find((c) => c.id === a.courtId)?.name}
            coverage={coverageById?.[a.id]}
            settleAction={settleAction}
            updateAgreementAction={updateAgreementAction}
            defaultYearMonth={defaultYearMonth}
            reactivateAction={reactivateAction}
            cancelAction={cancelAction}
            previewSlotsAction={previewSlotsAction}
            courts={courts}
            previewUpdateAction={previewUpdateAction}
            updateAction={updateAction}
          />
        ))}
      </ListCard>
    </div>
  )
}

type AbonadoServerActions = {
  reactivateAction: ReactivateAbonadoAction
  cancelAction: CancelAbonadoAction
  previewSlotsAction: PreviewAbonadoSlotsAction
  courts: EditableCourt[]
  previewUpdateAction: PreviewUpdateAbonado
  updateAction: UpdateAbonadoFromDialog
  settleAction?: SettleAbonadoAction
  updateAgreementAction?: UpdateAbonadoAgreementAction
  defaultYearMonth?: string
}

/**
 * Estado + handlers de las acciones de un abonado. Compartido por la fila de
 * la tabla (desktop) y la card (mobile): cada vista instancia el suyo, pero la
 * lógica vive una sola vez acá.
 */
function useAbonadoActions(a: AbonadoRow, actions: AbonadoServerActions) {
  const [state, setState] = useState<RowState>(defaultRowState)
  // Buttons are disabled when a dialog is open (ConfirmDialog handles its own pending state).
  const isPending = state.dialog !== null

  function openDialog(dialog: DialogKind) {
    setState((prev) => ({ ...prev, dialog }))
  }

  function closeDialog() {
    setState(defaultRowState)
  }

  // ── Reactivate ────────────────────────────────────────────────────────────
  async function openReactivate() {
    setState((prev) => ({
      ...prev,
      dialog: 'reactivate',
      reactivatePreviewLoading: true,
      reactivatePreviewError: null,
      reactivatePreviewDates: [],
      reactivatePreviewConflicts: [],
    }))

    const preview = await actions.previewSlotsAction({
      courtId: a.courtId,
      dayOfWeek: a.dayOfWeek,
      timeStart: a.timeStart,
      timeEnd: a.timeEnd,
      startsOn: todayART(),
      // #15: respetar la fecha de fin del abonado para que el preview genere los
      // mismos slots que reactivateAbonado (que usa abonado.endsOn). Mismo formato
      // YYYY-MM-DD que abonado.service.ts para evitar drift de timezone.
      endsOn: a.endsOn ? a.endsOn.toISOString().slice(0, 10) : undefined,
    })

    setState((prev) => ({
      ...prev,
      reactivatePreviewLoading: false,
      reactivatePreviewDates: preview.success ? preview.dates : [],
      reactivatePreviewConflicts: preview.success ? preview.conflicts : [],
      reactivatePreviewError: preview.success ? null : preview.error,
    }))
  }

  async function onConfirmReactivate(): Promise<ActionResult> {
    const res = await actions.reactivateAction(a.id)
    if (!res.success) {
      return { success: false, error: res.error }
    }
    const n = res.slotsGenerated ?? 0
    toast({
      title: `Turno fijo reactivado. Se cargaron ${n} turno${n !== 1 ? 's' : ''}.`,
      variant: 'success',
    })
    return { success: true }
  }

  // ── Cancel ────────────────────────────────────────────────────────────────
  async function onConfirmCancel(): Promise<ActionResult> {
    const res = await actions.cancelAction(a.id, state.cancelFromDate)
    if (!res.success) {
      return { success: false, error: res.error }
    }
    const kept = res.keptDates?.length ?? 0
    toast({
      title: 'Turno fijo cancelado',
      description:
        kept > 0
          ? `${kept === 1 ? '1 fecha tiene' : `${kept} fechas tienen`} un cobro cargado y no se borró. Cancelala desde la Grilla.`
          : undefined,
      variant: 'default',
    })
    return { success: true }
  }

  function setCancelFromDate(date: string) {
    setState((prev) => ({ ...prev, cancelFromDate: date }))
  }

  return {
    state,
    isPending,
    openDialog,
    closeDialog,
    openReactivate,
    onConfirmReactivate,
    onConfirmCancel,
    setCancelFromDate,
  }
}

/** Portal de dialogs (reactivar/cancelar), montado solo mientras hay uno abierto. */
function AbonadoActionDialogs({
  abonado: a,
  actions,
  server,
  coverage,
}: {
  abonado: AbonadoRow
  actions: ReturnType<typeof useAbonadoActions>
  server: AbonadoServerActions
  coverage?: AbonadoCoverageSummary
}) {
  const router = useRouter()
  if (actions.state.dialog === null) return null
  if (actions.state.dialog === 'settle') {
    if (!server.settleAction) return null
    return createPortal(
      <AbonadoSettlementDialog
        target={{
          abonadoId: a.id,
          contactName: a.contactName,
          pricePerSession: a.pricePerSession,
          billingMode: a.billingMode,
          agreedAmount: a.agreedAmount,
          coveredMonths: coverage?.coveredMonths,
          remainingPackSessions: coverage?.remainingPackSessions,
        }}
        defaultYearMonth={server.defaultYearMonth ?? todayART().slice(0, 7)}
        settleAction={server.settleAction}
        onClose={actions.closeDialog}
        onSuccess={() => router.refresh()}
      />,
      document.body,
    )
  }
  if (actions.state.dialog === 'agreement') {
    if (!server.updateAgreementAction) return null
    return createPortal(
      <AbonadoAgreementDialog
        abonado={a}
        pricing={server.courts.find((c) => c.id === a.courtId)?.pricing}
        updateAction={server.updateAgreementAction}
        onClose={actions.closeDialog}
        onSuccess={() => router.refresh()}
      />,
      document.body,
    )
  }
  if (actions.state.dialog === 'edit') {
    return createPortal(
      <AbonadoEditDialog
        open
        onOpenChange={(open) => {
          if (!open) actions.closeDialog()
        }}
        abonado={a}
        courts={server.courts}
        previewAction={server.previewUpdateAction}
        updateAction={server.updateAction}
      />,
      document.body,
    )
  }
  return createPortal(
    <AbonadoDialogs
      abonadoId={a.id}
      abonadoLabel={`${a.contactName}, ${DAY_LABELS[a.dayOfWeek]} ${formatTime(a.timeStart)}`}
      dialog={actions.state.dialog}
      cancelFromDate={actions.state.cancelFromDate}
      onCancelFromDateChange={actions.setCancelFromDate}
      reactivatePreviewLoading={actions.state.reactivatePreviewLoading}
      reactivatePreviewDates={actions.state.reactivatePreviewDates}
      reactivatePreviewConflicts={actions.state.reactivatePreviewConflicts}
      reactivatePreviewError={actions.state.reactivatePreviewError}
      onClose={actions.closeDialog}
      onConfirmReactivate={actions.onConfirmReactivate}
      onConfirmCancel={actions.onConfirmCancel}
    />,
    document.body,
  )
}

/**
 * Las acciones de un turno fijo, para la fila de la tabla y la card (rediseño de botones
 * 2026-12-03): editar y cancelar una fecha en contorno, cancelar el fijo en contorno rojo y
 * reactivar en verde. Cada una con su ícono y su palabra.
 */
function AbonadoRowActions({
  abonado: a,
  actions,
  server,
  size,
}: {
  abonado: AbonadoRow
  actions: ReturnType<typeof useAbonadoActions>
  server: AbonadoServerActions
  size?: 'sm'
}) {
  const isActive = a.status === 'active'
  const isPaused = a.status === 'paused'
  if (!isActive && !isPaused) return null
  const disabled = actions.isPending
  return (
    <>
      {isActive && (
        <>
          {server.settleAction && (
            <Button
              type="button"
              variant="outline"
              size={size}
              disabled={disabled}
              onClick={() => actions.openDialog('settle')}
            >
              <WalletIcon aria-hidden="true" />
              Cobrar o saldar
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size={size}
            disabled={disabled}
            onClick={() => actions.openDialog('edit')}
          >
            <PencilSimpleIcon aria-hidden="true" />
            Editar turno fijo
          </Button>
          {server.updateAgreementAction && (
            <Button
              type="button"
              variant="outline"
              size={size}
              disabled={disabled}
              onClick={() => actions.openDialog('agreement')}
            >
              <SlidersHorizontalIcon aria-hidden="true" />
              Cómo paga
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size={size}
            disabled={disabled}
            onClick={() => actions.openDialog('cancel-single')}
          >
            <CalendarXIcon aria-hidden="true" />
            Cancelar una sola fecha
          </Button>
        </>
      )}
      {isPaused && (
        <Button
          type="button"
          size={size}
          disabled={disabled}
          onClick={() => void actions.openReactivate()}
        >
          <ArrowCounterClockwiseIcon aria-hidden="true" />
          Reactivar
        </Button>
      )}
      <Button
        type="button"
        variant="destructive"
        size={size}
        disabled={disabled}
        onClick={() => actions.openDialog('cancel')}
      >
        <XCircleIcon aria-hidden="true" />
        Cancelar turno fijo
      </Button>
    </>
  )
}

/**
 * Un turno fijo en la lista (tarjetas y listas, 2026-12-05): franja y palabra del estado, el día
 * y el horario de título, quién y la cancha abajo, el teléfono, el precio a la derecha y los
 * botones decididos en `actions` (uno por renglón en el teléfono, en fila en la compu).
 */
function AbonadoListRow({
  abonado: a,
  courtName,
  coverage,
  ...serverActions
}: {
  abonado: AbonadoRow
  courtName?: string
  coverage?: AbonadoCoverageSummary
} & AbonadoServerActions) {
  const actions = useAbonadoActions(a, serverActions)
  const visual = abonadoStatusVisual(a.status)
  const isOpen = a.status === 'active' || a.status === 'paused'
  const hasExtras =
    (coverage?.coveredMonths.length ?? 0) > 0 ||
    (coverage?.remainingPackSessions ?? 0) > 0 ||
    a.billingMode === 'monthly'

  return (
    <>
      <ListRow
        title={`${DAY_NAMES[a.dayOfWeek]} ${formatTime(a.timeStart)}–${formatTime(a.timeEnd)}`}
        subtitle={[a.contactName, courtName].filter(Boolean).join(' · ')}
        below={
          <>
            {a.contactPhone && <PhoneLink phone={a.contactPhone} className="text-xs" />}
            {hasExtras && <AbonadoAgreementInfo abonado={a} coverage={coverage} />}
          </>
        }
        amount={{ text: agreementLabel(a) }}
        status={{ text: visual.label, tone: visual.tone }}
        actions={
          isOpen ? (
            <AbonadoRowActions abonado={a} actions={actions} server={serverActions} />
          ) : undefined
        }
      />
      <AbonadoActionDialogs
        abonado={a}
        actions={actions}
        server={serverActions}
        coverage={coverage}
      />
    </>
  )
}
