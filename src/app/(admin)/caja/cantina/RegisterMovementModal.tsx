'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Plus } from 'lucide-react'
import { SlideToConfirm } from '@/components/actions/slide-to-confirm'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { CashFlowActionResult } from '../actions'
import { occurredAtForDate } from './occurred-at'
import { isValidMovement } from './is-valid-movement'
import { toast } from '@/hooks/use-toast'
import { useUnconfirmedSubmit } from '@/hooks/use-unconfirmed-submit'
import { UnconfirmedRetry } from '@/components/admin/UnconfirmedRetry'
import { formatArs } from '@/lib/format'
import type { MethodKey } from '@/lib/payment-method'
import { PAYMENT_METHOD_OPTIONS } from '@/lib/payment-method'
import { choiceChipClass, SegmentedControl } from '@/components/ui/segmented-control'
import { cn } from '@/lib/utils'
import { MoneyInput } from '@/components/ui/money-input'
import type { CashFlowCategory, CreateCashFlowInput } from '@/modules/cashflow/cashflow.types'

/**
 * createCashFlowAction llega por PROP, no por import: '../actions' es
 * `'use server'` y arrastra drizzle/postgres → `node:async_hooks`, que Vite
 * externaliza en el browser (rompe Storybook). Ver CanteenQuickSale, que
 * comparte la misma action.
 */
export type CreateCashFlowAction = (input: CreateCashFlowInput) => Promise<CashFlowActionResult>

type CfType = 'income' | 'adjustment' | 'expense'

const TYPES: { value: CfType; label: string }[] = [
  { value: 'income', label: 'Ingreso' },
  { value: 'expense', label: 'Gasto' },
  { value: 'adjustment', label: 'Ajuste' },
]

const CATEGORIES: Record<CfType, { value: string; label: string }[]> = {
  // 'product_sale' (Cantina/Bar) NO se ofrece acá a propósito: el único camino
  // que descuenta stock y alimenta el ranking del ledger es /caja/cantina.
  // Cargarla desde acá infla `getCanteenTotalsByMethod`/`getCanteenDailyTotals`
  // sin que el ranking por stock_movements lo vea, y los dos paneles de
  // /caja/productos terminan contradiciéndose. El ENUM sigue existiendo
  // (categoryLabel sigue traduciendo el histórico) — esto es solo UI.
  income: [
    { value: 'booking', label: 'Cobro de turno' },
    { value: 'other', label: 'Otro ingreso' },
  ],
  // La UI nunca ofrece 'operating_expense' (legacy, solo display en historial —
  // ver categoryLabel en caja-lib.ts). Elegir "Gasto" auto-selecciona la
  // primera de esta lista (merchandise, cambio #7 migr. 050).
  expense: [
    { value: 'merchandise', label: 'Mercadería' },
    { value: 'salaries', label: 'Sueldos' },
    { value: 'utilities', label: 'Servicios' },
    { value: 'maintenance', label: 'Mantenimiento' },
    { value: 'other_expense', label: 'Otro gasto' },
  ],
  adjustment: [
    { value: 'no_show_correction', label: 'Corrección por ausencia' },
    { value: 'other', label: 'Otro' },
  ],
}

export function RegisterMovementModal({
  open,
  onClose,
  date,
  cutoffMins,
  createCashFlowAction,
}: {
  open: boolean
  onClose: () => void
  date: string
  /** Día operativo (ver operating-day.ts): occurredAtForDate lo necesita para "hoy". */
  cutoffMins: number
  createCashFlowAction: CreateCashFlowAction
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [type, setType] = useState<CfType>('income')
  const [category, setCategory] = useState('booking')
  const [method, setMethod] = useState<MethodKey>('cash')
  const [amountCents, setAmountCents] = useState<number | null>(null)
  const [description, setDescription] = useState('')
  // Fix #55: la clave de idempotencia deja que el server ignore un reenvío.
  const attempt = useUnconfirmedSubmit<Omit<CreateCashFlowInput, 'clientIdempotencyKey'>>()
  const retry = attempt.retryPayload

  // Fase 4 UX: el botón "Guardar" arranca deshabilitado con campos vacíos, en
  // vez de recién avisar el error al clickear.
  const isValid = isValidMovement(amountCents, description)

  function reset() {
    setType('income')
    setCategory('booking')
    setMethod('cash')
    setAmountCents(null)
    setDescription('')
    setError(null)
  }

  // Cambiar de tipo re-selecciona la primera categoría válida del combo
  // (contrato VALID_COMBOS del service: una categoría del tipo anterior es 400).
  function selectType(t: CfType) {
    setType(t)
    setCategory(CATEGORIES[t][0]!.value)
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    void save()
  }

  /** `false` si no se guardó: el deslizable vuelve al principio (el error lo muestra el modal). */
  function save(): Promise<boolean> {
    setError(null)
    if (amountCents == null || amountCents <= 0) {
      setError('Ingresá un monto mayor a $ 0.')
      return Promise.resolve(false)
    }
    if (description.trim().length < 1) {
      setError('Ingresá una descripción.')
      return Promise.resolve(false)
    }
    return run({
      type,
      category: category as CashFlowCategory,
      method: method as 'cash' | 'transfer' | 'mercadopago' | 'other',
      amount: amountCents,
      description: description.trim(),
      occurredAt: occurredAtForDate(date, cutoffMins),
    })
  }

  function run(input: Omit<CreateCashFlowInput, 'clientIdempotencyKey'>): Promise<boolean> {
    setError(null)
    return new Promise((resolve) => {
      startTransition(async () => {
        // Una action que tira no puede dejar el modal trabado en "Guardando…"
        // (eso también traba el cerrar): `send` la atrapa y la deja para reintentar.
        const res = await attempt.send(input, (payload, clientIdempotencyKey) =>
          createCashFlowAction({ ...payload, clientIdempotencyKey }),
        )
        resolve(res?.success === true)
        if (!res) return
        if (res.success) {
          toast({ title: 'Movimiento registrado', variant: 'success' })
          reset()
          router.refresh()
          // El mismo modal registra `expense`, que no cambia "Hoy" (income +
          // adjustments): el fetch extra devuelve el mismo valor.
          onClose()
        } else {
          // Después del await, un set* suelto ya no es parte de la transición: se pintaba un
          // render antes de que `pending` bajara, con los controles todavía deshabilitados.
          startTransition(() => setError(res.error))
        }
      })
    })
  }

  function handleOpenChange(next: boolean) {
    if (isPending) return
    if (!next) {
      reset()
      onClose()
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent size="wide">
        <DialogHeader>
          <DialogTitle>Registrar movimiento</DialogTitle>
        </DialogHeader>
        {retry && (
          <DialogBody>
            <UnconfirmedRetry
              what={`el movimiento de ${formatArs(retry.amount)}`}
              retryLabel="Reintentar movimiento"
              isPending={isPending}
              onRetry={() => run(retry)}
              rejection={attempt.retryRejection}
              onDiscard={() => {
                attempt.discard()
                reset()
                router.refresh()
                onClose()
              }}
            />
          </DialogBody>
        )}
        {/* El form abarca el cuerpo y el pie del molde: el deslizable de abajo es su submit. */}
        <form
          onSubmit={handleSubmit}
          className="flex min-h-0 flex-1 flex-col"
          hidden={retry !== null}
        >
          <DialogBody>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
              {/* Columna Izquierda: Tipo y Categoría */}
              <div className="space-y-4">
                <fieldset>
                  <legend className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Tipo
                  </legend>
                  <div className="grid grid-cols-3 gap-2">
                    {TYPES.map((t) => (
                      <button
                        key={t.value}
                        type="button"
                        disabled={isPending}
                        aria-pressed={type === t.value}
                        onClick={() => selectType(t.value)}
                        // De a tres en fila: sin circulito, el elegido con tilde (rediseño 2026-12-02).
                        className={cn(choiceChipClass(type === t.value, { dot: false }), 'px-2')}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </fieldset>

                <fieldset>
                  <legend className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Categoría
                  </legend>
                  <div className="grid grid-cols-2 gap-2">
                    {CATEGORIES[type].map((c) => (
                      <button
                        key={c.value}
                        type="button"
                        disabled={isPending}
                        aria-pressed={category === c.value}
                        onClick={() => setCategory(c.value)}
                        // De a dos por renglón: con circulito.
                        className={cn(choiceChipClass(category === c.value), 'justify-start px-3')}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </fieldset>

                {type === 'income' && category === 'booking' && (
                  <p className="text-xs text-muted-foreground">
                    Suma plata a la caja, pero no marca ningún turno como cobrado. Para cobrar un
                    turno, abrilo desde Hoy o la Grilla.
                  </p>
                )}
                {type === 'adjustment' && (
                  <p className="text-xs text-muted-foreground">Suma a lo que entró en el día.</p>
                )}
                {type === 'expense' && (
                  <p className="text-xs text-muted-foreground">
                    No baja el número de “Entró hoy”. Se resta del medio con el que pagaste.
                  </p>
                )}
                {type === 'income' && (
                  <p className="text-xs text-muted-foreground">
                    ¿Vendiste algo de la cantina?{' '}
                    <Link
                      href="/dashboard"
                      className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                    >
                      Vendelo desde Hoy
                    </Link>{' '}
                    para que descuente el stock.
                  </p>
                )}
              </div>

              {/* Columna Derecha: Método, Monto y Descripción */}
              <div className="space-y-3">
                <fieldset>
                  <legend className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {type === 'expense' ? '¿Con qué pagaste?' : 'Método de pago'}
                  </legend>
                  {/* De a dos por renglón: con circulito (PaymentMethodChips lo saca con 3 o más). */}
                  <SegmentedControl
                    className="grid grid-cols-2 gap-2"
                    aria-label="Método de pago"
                    value={method}
                    onValueChange={setMethod}
                    options={PAYMENT_METHOD_OPTIONS}
                    itemClassName={(active) => cn(choiceChipClass(active), 'justify-start px-3')}
                    disabled={isPending}
                  />
                </fieldset>

                <div className="space-y-1">
                  <label htmlFor="cf-amount" className="text-xs font-medium text-foreground">
                    Monto (pesos)
                  </label>
                  <MoneyInput
                    id="cf-amount"
                    valueCents={amountCents}
                    onValueChange={setAmountCents}
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="cf-desc" className="text-xs font-medium text-foreground">
                    Descripción
                  </label>
                  <textarea
                    id="cf-desc"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={2}
                    placeholder={
                      type === 'income'
                        ? 'Ej: Alquiler de pecheras, ingreso extra'
                        : type === 'expense'
                          ? 'Ej: Pago de luz, compra de hielo, sueldo del encargado'
                          : 'Ej: Diferencia de caja, corrección'
                    }
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-hidden focus:ring-2 focus:ring-ring resize-none"
                  />
                </div>
              </div>
            </div>
          </DialogBody>

          {/* Mueve plata de la caja: se desliza (en la computadora, un clic) y "Cancelar" va abajo.
              El error va pegado a los botones, siempre a la vista (molde de modales). */}
          <DialogFooter>
            {error && (
              <p role="alert" className="text-[13px] text-red-700 dark:text-red-300">
                {error}
              </p>
            )}
            <SlideToConfirm
              label={
                isValid && amountCents != null ? `Guardar ${formatArs(amountCents)}` : 'Guardar'
              }
              icon={<Plus aria-hidden className="size-4.5" strokeWidth={2.5} />}
              disabled={!isValid}
              onConfirm={save}
            />
            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={isPending}
              onClick={() => handleOpenChange(false)}
            >
              Cancelar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
