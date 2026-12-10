'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { CheckIcon } from '@phosphor-icons/react/ssr'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { FormField, FormQuestion, ModalSection } from '@/components/ui/form-field'
import { Notice } from '@/components/ui/notice'
import { MoneyInput } from '@/components/ui/money-input'
import { choiceChipClass, SegmentedControl } from '@/components/ui/segmented-control'
import {
  SplitPaymentFields,
  newChargeLine,
  type ChargeLine,
} from '@/components/admin/SplitPaymentFields'
import { DiscardRetry, UnconfirmedRetry } from '@/components/admin/UnconfirmedRetry'
import { useToast } from '@/hooks/use-toast'
import { formatArs } from '@/lib/format'
import { selectClass } from '@/components/booking/create-modal/styles'
import { formatYearMonthEs, listUpcomingYearMonths, monthNameEs } from '@/lib/month-bounds'
import type {
  AbonadoBillingMode,
  SettleAbonadoPeriodInput,
  SettlementActionResult,
  SettlementOutcome,
} from '@/modules/settlements/settlement.types'
import { discardSettlement, sendSettlement, useSettlementAttempt } from './unconfirmed-settlements'

export type AbonadoSettlementTarget = {
  abonadoId: string
  contactName: string
  pricePerSession: number
  billingMode: AbonadoBillingMode
  agreedAmount: number
  coveredMonths?: string[]
  remainingPackSessions?: number
}

type Props = {
  target: AbonadoSettlementTarget
  defaultYearMonth: string
  settleAction: (input: SettleAbonadoPeriodInput) => Promise<SettlementActionResult>
  onClose: () => void
  /** Recibe el saldado creado y los turnos que cubrió. */
  onSuccess: (outcome: SettlementOutcome) => void
}

type ScopeKind = 'pack' | 'monthly'
type PaymentMode = 'caja' | 'already_settled'

function pickInitialMonth(baseYm: string, coveredMonths: readonly string[] = []): string {
  const options = listUpcomingYearMonths(baseYm, 6)
  const firstOpen = options.find((o) => !coveredMonths.includes(o.value))
  return firstOpen?.value ?? options[0]!.value
}

function defaultAmountFor(
  scope: ScopeKind,
  credits: number,
  target: AbonadoSettlementTarget,
): number | null {
  if (scope === 'monthly') {
    if (target.agreedAmount > 0) return target.agreedAmount
    return target.pricePerSession > 0 ? target.pricePerSession * 4 : null
  }
  if (target.billingMode === 'pack' && target.agreedAmount > 0 && credits === 4) {
    return target.agreedAmount
  }
  return target.pricePerSession > 0 ? target.pricePerSession * credits : null
}

/** Cómo se nombra un saldado sin respuesta, según haya entrado plata o no. */
function retryCopy(input: SettleAbonadoPeriodInput, contactName: string) {
  return input.paymentOrigin === 'caja'
    ? ({
        what: `el cobro de ${formatArs(input.amount)} a ${contactName}`,
        retryLabel: 'Reintentar cobro',
        where: 'Caja',
      } as const)
    : ({
        what:
          input.kind === 'pack'
            ? `el pack de ${input.creditsTotal} turnos de ${contactName}`
            : `el mes de ${monthNameEs(input.month!)} de ${contactName}`,
        retryLabel: 'Reintentar',
        where: 'Turnos fijos',
      } as const)
}

/**
 * Diálogo único para cobrar o marcar como saldado un mes completo o un pack de N turnos
 * de un turno fijo existente. Funciona igual desde `/abonados` y desde Grilla/Hoy.
 */
export function AbonadoSettlementDialog({
  target,
  defaultYearMonth,
  settleAction,
  onClose,
  onSuccess,
}: Props) {
  const { toast } = useToast()
  const initialScope: ScopeKind = target.billingMode === 'monthly' ? 'monthly' : 'pack'
  const [scope, setScope] = useState<ScopeKind>(initialScope)
  const [credits, setCredits] = useState(4)
  const [month, setMonth] = useState(() => pickInitialMonth(defaultYearMonth, target.coveredMonths))
  const [paymentOrigin, setPaymentOrigin] = useState<PaymentMode>('caja')
  const [amountCents, setAmountCents] = useState<number | null>(() =>
    defaultAmountFor(initialScope, 4, target),
  )
  const [lines, setLines] = useState<ChargeLine[]>(() => [
    newChargeLine(defaultAmountFor(initialScope, 4, target), 'cash'),
  ])
  const [error, setError] = useState<string | null>(null)
  const [discardError, setDiscardError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const router = useRouter()
  const attempt = useSettlementAttempt(target.abonadoId)
  // Con un envío sin respuesta (o que sigue en camino desde otra apertura) la pantalla
  // solo ofrece ese: los campos pueden no coincidir con lo que se mandó.
  const unresolved = attempt && (attempt.inDoubt || !isPending) ? attempt : null
  const retry = unresolved ? retryCopy(unresolved.input, target.contactName) : null

  const monthOptions = listUpcomingYearMonths(defaultYearMonth, 6)
  const coveredSet = new Set(target.coveredMonths ?? [])
  const linesTotal = lines.reduce((sum, l) => sum + (l.amountCents ?? 0), 0)

  function handleScopeChange(next: ScopeKind) {
    setScope(next)
    setError(null)
    const nextAmount = defaultAmountFor(next, credits, target)
    setAmountCents(nextAmount)
    if (paymentOrigin === 'caja') {
      setLines([newChargeLine(nextAmount, lines[0]?.method ?? 'cash')])
    }
  }

  function handleCreditsChange(nextCredits: number) {
    const safe = Math.max(1, Math.min(52, Math.trunc(nextCredits) || 1))
    setCredits(safe)
    const nextAmount = defaultAmountFor('pack', safe, target)
    setAmountCents(nextAmount)
    if (paymentOrigin === 'caja' && lines.length <= 1) {
      setLines([newChargeLine(nextAmount, lines[0]?.method ?? 'cash')])
    }
  }

  function handlePaymentOriginChange(next: PaymentMode) {
    setPaymentOrigin(next)
    setError(null)
    if (next === 'caja') {
      setLines([newChargeLine(amountCents, lines[0]?.method ?? 'cash')])
    }
  }

  function handleLinesChange(next: ChargeLine[]) {
    setError(null)
    setLines(next)
    const total = next.reduce((sum, l) => sum + (l.amountCents ?? 0), 0)
    if (total > 0) setAmountCents(total)
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (isPending) return

    const finalAmount = paymentOrigin === 'caja' ? linesTotal : (amountCents ?? 0)

    if (paymentOrigin === 'caja') {
      const hasInvalidLine = lines.some((l) => !l.amountCents || l.amountCents <= 0)
      if (lines.length === 0 || hasInvalidLine || finalAmount <= 0) {
        setError('Ingresá un monto mayor a $ 0 y su método de pago.')
        return
      }
    }

    send({
      abonadoId: target.abonadoId,
      kind: scope,
      paymentOrigin,
      amount: finalAmount,
      ...(scope === 'pack' ? { creditsTotal: credits } : { month }),
      ...(paymentOrigin === 'caja'
        ? { charges: lines.map((l) => ({ amount: l.amountCents!, method: l.method })) }
        : {}),
    })
  }

  /** La clave la pone `sendSettlement`: un reintento repite la del envío que no volvió. */
  function send(input: SettleAbonadoPeriodInput) {
    setError(null)
    setDiscardError(null)
    startTransition(async () => {
      const outcome = await sendSettlement(input, settleAction)
      if (!outcome) return
      const { sent, res } = outcome
      if (!res.success) {
        startTransition(() => setError(res.error))
        return
      }
      const covered = res.coveredBookingIds.length
      toast({
        title:
          sent.kind === 'monthly'
            ? `Mes ${formatYearMonthEs(sent.month!)} saldado`
            : `Pack de ${sent.creditsTotal} turnos saldado`,
        description:
          covered > 0
            ? `${covered} turno${covered === 1 ? '' : 's'} marcado${covered === 1 ? '' : 's'} como saldado${covered === 1 ? '' : 's'}.`
            : 'Las próximas fechas se cubren automáticamente al generarse.',
        variant: 'success',
      })
      onSuccess(res)
      onClose()
    })
  }

  function discard() {
    setDiscardError(null)
    discardSettlement(
      target.abonadoId,
      () => {
        onClose()
        router.refresh()
      },
      () => setDiscardError('Sin conexión: descartalo cuando vuelva.'),
    )
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Saldar o cobrar · {target.contactName}</DialogTitle>
        </DialogHeader>

        {unresolved && retry && (
          <DialogBody>
            <UnconfirmedRetry
              {...retry}
              isPending={unresolved.sending}
              onRetry={() => send(unresolved.input)}
              rejection={unresolved.rejection}
              onDiscard={discard}
            />
            {/* Está desde el primer corte (decisión del dueño, 2026-12-03): nadie queda
                obligado a reintentar. Con rechazo ya la dibuja `UnconfirmedRetry`. */}
            {!unresolved.rejection && (
              <DiscardRetry disabled={unresolved.sending} onDiscard={discard} where={retry.where} />
            )}
            {discardError && <Notice tone="error">{discardError}</Notice>}
          </DialogBody>
        )}

        {/* El form abarca el cuerpo y el pie del molde: el botón verde es su submit. */}
        <form
          onSubmit={handleSubmit}
          className="flex min-h-0 flex-1 flex-col"
          hidden={unresolved !== null}
        >
          {/* Modal A (formularios, 2026-12-04): qué se cubre y cómo entra a Caja, separados con una
              línea de lado a lado. */}
          <DialogBody className="gap-0 py-0">
            <ModalSection>
              {target.coveredMonths?.length || target.remainingPackSessions ? (
                <div className="space-y-0.5 text-[13px] leading-snug text-muted-foreground">
                  {target.coveredMonths && target.coveredMonths.length > 0 && (
                    <p>
                      Meses ya saldados:{' '}
                      <strong className="text-foreground">
                        {target.coveredMonths.map(formatYearMonthEs).join(', ')}
                      </strong>
                    </p>
                  )}
                  {target.remainingPackSessions != null && target.remainingPackSessions > 0 && (
                    <p>
                      Pack vigente:{' '}
                      <strong className="text-foreground">
                        quedan {target.remainingPackSessions} turno
                        {target.remainingPackSessions === 1 ? '' : 's'} por jugar
                      </strong>
                    </p>
                  )}
                </div>
              ) : null}

              <FormQuestion label="¿Qué querés cubrir?">
                <SegmentedControl<ScopeKind>
                  className="grid grid-cols-2 gap-1.5"
                  aria-label="Tipo de cobertura"
                  value={scope}
                  onValueChange={handleScopeChange}
                  itemClassName={choiceChipClass}
                  options={[
                    { value: 'pack', label: 'Pack de turnos' },
                    { value: 'monthly', label: 'Todo el mes' },
                  ]}
                />
              </FormQuestion>

              {scope === 'pack' ? (
                <FormField
                  label="Cantidad de turnos"
                  htmlFor="settle-pack-count"
                  hint="Si cancelan un turno con aviso, el crédito pasa al siguiente. Si no vienen, se consume."
                >
                  <div className="flex items-center gap-1.5">
                    {[4, 8].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => handleCreditsChange(n)}
                        className={choiceChipClass(credits === n)}
                      >
                        {n} turnos
                      </button>
                    ))}
                    <input
                      id="settle-pack-count"
                      type="number"
                      min={1}
                      max={52}
                      value={credits}
                      onChange={(e) => handleCreditsChange(Number(e.target.value))}
                      aria-describedby="settle-pack-count-ayuda"
                      className="h-11 w-20 rounded-lg border border-input bg-card px-2.5 text-center text-base tabular-nums md:h-10 md:text-sm"
                    />
                  </div>
                </FormField>
              ) : (
                <FormField
                  label="Mes calendario"
                  htmlFor="settle-month"
                  hint="Cubre todas las fechas del mes elegido, tenga 4 o 5 semanas."
                >
                  <select
                    id="settle-month"
                    value={month}
                    onChange={(e) => setMonth(e.target.value)}
                    aria-describedby="settle-month-ayuda"
                    className={selectClass}
                  >
                    {monthOptions.map((m) => (
                      <option key={m.value} value={m.value} disabled={coveredSet.has(m.value)}>
                        {m.label}
                        {coveredSet.has(m.value) ? ' (ya saldado)' : ''}
                      </option>
                    ))}
                  </select>
                </FormField>
              )}
            </ModalSection>

            <ModalSection>
              <FormQuestion label="¿Cómo lo registrás en Caja?">
                <SegmentedControl<PaymentMode>
                  className="grid grid-cols-2 gap-1.5"
                  aria-label="Registro en Caja"
                  value={paymentOrigin}
                  onValueChange={handlePaymentOriginChange}
                  itemClassName={choiceChipClass}
                  options={[
                    { value: 'caja', label: 'Cobrar ahora en Caja' },
                    { value: 'already_settled', label: 'Ya estaba saldado' },
                  ]}
                />
              </FormQuestion>

              {paymentOrigin === 'caja' ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-medium text-foreground">Monto y método</p>
                    {linesTotal > 0 && (
                      <span className="text-sm font-semibold tabular-nums text-foreground">
                        Total {formatArs(linesTotal)}
                      </span>
                    )}
                  </div>
                  <SplitPaymentFields
                    idPrefix="abonado-settle"
                    lines={lines}
                    onChange={handleLinesChange}
                    maxLines={5}
                  />
                </div>
              ) : (
                <FormField
                  label="Monto acordado"
                  htmlFor="settled-ref-amount"
                  optional
                  hint="Marca los turnos como saldados sin sumar plata nueva en Caja hoy."
                >
                  <MoneyInput
                    id="settled-ref-amount"
                    valueCents={amountCents}
                    onValueChange={setAmountCents}
                    minCents={0}
                    placeholder="0"
                    aria-describedby="settled-ref-amount-ayuda"
                  />
                </FormField>
              )}
            </ModalSection>
          </DialogBody>

          {/* Los dos botones en el pie fijo (molde de modales, 2026-12-04); el de guardar ocupa lo que
              sobra para que su texto no se corte. */}
          <DialogFooter>
            {error && <Notice tone="error">{error}</Notice>}
            <div className="flex gap-2.5">
              <Button
                type="button"
                variant="outline"
                className="shrink-0 px-6"
                onClick={onClose}
                disabled={isPending}
              >
                Cancelar
              </Button>
              <Button type="submit" className="min-w-0 flex-1" disabled={isPending}>
                <CheckIcon aria-hidden />
                {isPending
                  ? 'Guardando…'
                  : paymentOrigin === 'caja'
                    ? `Registrar ${linesTotal > 0 ? formatArs(linesTotal) : 'cobro'}`
                    : 'Marcar como saldado'}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
