'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import { captureClientException } from '@/lib/sentry-client'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { FIELD_BOX, FormField, ModalSection, fieldDescription } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { PhoneInput } from '@/components/ui/phone-input'
import { SelectMenu } from '@/components/ui/select-menu'
import { MoneyInput } from '@/components/ui/money-input'
import { Notice } from '@/components/ui/notice'
import { CaretDownIcon } from '@phosphor-icons/react/ssr'
import {
  abonadoPriceChecks,
  useHighPriceConfirm,
} from '@/components/booking/use-high-price-confirm'
import { durationHours } from '@/components/booking/create-modal/time-options'
import { toast } from '@/hooks/use-toast'
import { priceForWeekdayRange } from '@/lib/booking/pricing'
import { formatTime } from '@/lib/format'
import type { AbonadoRow, UpdateAbonadoInput } from '@/modules/abonados/abonado.types'
import type { CourtPricingData } from '@/modules/courts/court.types'
import type { PreviewUpdateAbonadoActionResult, UpdateAbonadoActionResult } from './actions'

/**
 * Editar un turno fijo en TODAS sus fechas futuras (spec 2026-11-08). No es el
 * "editar reserva" de la grilla, que vale para una sola fecha: acá cada texto
 * dice "todas las fechas".
 *
 * Las Server Actions llegan por PROP (ver el comentario de AbonadosList.tsx).
 */

export type PreviewUpdateAbonado = (
  id: string,
  changes: UpdateAbonadoInput,
) => Promise<PreviewUpdateAbonadoActionResult>
export type UpdateAbonadoFromDialog = (
  id: string,
  changes: UpdateAbonadoInput,
) => Promise<UpdateAbonadoActionResult>

export type EditableCourt = { id: string; name: string; pricing?: CourtPricingData }

const DAYS_LONG = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const DEBOUNCE_MS = 350

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  abonado: AbonadoRow
  courts: EditableCourt[]
  previewAction: PreviewUpdateAbonado
  updateAction: UpdateAbonadoFromDialog
}

/** `2030-01-16` → `16/01`. */
function shortDate(iso: string): string {
  const [, m, d] = iso.split('-')
  return `${d}/${m}`
}

function fechas(n: number): string {
  return n === 1 ? '1 fecha' : `${n} fechas`
}

/** Horas en punto de 00:00 a 24:00, más el valor actual si no cae en una. */
function hourOptions(current: string, from: 0 | 1): string[] {
  const out: string[] = []
  for (let h = from; h <= 24; h++) out.push(`${String(h).padStart(2, '0')}:00`)
  if (!out.includes(current)) out.push(current)
  return out.sort()
}

export function AbonadoEditDialog({
  open,
  onOpenChange,
  abonado,
  courts,
  previewAction,
  updateAction,
}: Props) {
  const initial = useMemo(
    () => ({
      name: abonado.contactName,
      phone: abonado.contactPhone ?? '',
      price: abonado.pricePerSession,
      courtId: abonado.courtId,
      dayOfWeek: abonado.dayOfWeek,
      timeStart: formatTime(abonado.timeStart),
      timeEnd: formatTime(abonado.timeEnd),
    }),
    [abonado],
  )

  const [name, setName] = useState(initial.name)
  const [phone, setPhone] = useState(initial.phone)
  const [price, setPrice] = useState<number | null>(initial.price)
  const [courtId, setCourtId] = useState(initial.courtId)
  const [dayOfWeek, setDayOfWeek] = useState(initial.dayOfWeek)
  const [timeStart, setTimeStart] = useState(initial.timeStart)
  const [timeEnd, setTimeEnd] = useState(initial.timeEnd)

  // Un error por vez, el primero que falte, y debajo de su campo (formularios, 2026-12-04).
  const fieldIssue: { field: 'name' | 'phone' | 'price' | 'time'; message: string } | null =
    name.trim() === ''
      ? { field: 'name', message: 'Ingresá el nombre.' }
      : initial.phone !== '' && phone.trim() === ''
        ? { field: 'phone', message: 'Ingresá un teléfono de contacto.' }
        : price === null || price <= 0
          ? { field: 'price', message: 'El precio tiene que ser mayor a cero.' }
          : timeEnd <= timeStart
            ? { field: 'time', message: 'El horario de fin tiene que ser posterior al de inicio.' }
            : null
  const fieldError = fieldIssue?.message ?? null

  // Solo lo que cambió: es lo que viaja al server y lo que mira la vista previa.
  const changes = useMemo<UpdateAbonadoInput>(() => {
    const c: UpdateAbonadoInput = {}
    if (name.trim() !== initial.name) c.contactName = name.trim()
    if (phone.trim() !== initial.phone && phone.trim() !== '') c.contactPhone = phone.trim()
    if (price !== null && price !== initial.price) c.pricePerSession = price
    if (courtId !== initial.courtId) c.courtId = courtId
    if (dayOfWeek !== initial.dayOfWeek) c.dayOfWeek = dayOfWeek
    if (timeStart !== initial.timeStart || timeEnd !== initial.timeEnd) {
      c.timeStart = timeStart
      c.timeEnd = timeEnd
    }
    return c
  }, [name, phone, price, courtId, dayOfWeek, timeStart, timeEnd, initial])

  const hasChanges = Object.keys(changes).length > 0
  const slotChanges =
    changes.courtId !== undefined ||
    changes.dayOfWeek !== undefined ||
    changes.timeStart !== undefined
  const key = JSON.stringify(changes)

  // La respuesta se guarda con la clave de los cambios que la pidieron: si la
  // clave actual es otra, todavía estamos esperando (sin setState síncrono en el
  // efecto).
  const [previewState, setPreviewState] = useState<{
    key: string
    res: PreviewUpdateAbonadoActionResult
  } | null>(null)

  useEffect(() => {
    if (!hasChanges || fieldError !== null) return
    let alive = true
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const res = await previewAction(abonado.id, changes)
          if (alive) setPreviewState({ key, res })
        } catch (err) {
          captureClientException(err)
          if (alive) {
            setPreviewState({
              key,
              res: { success: false, error: 'No pudimos revisar las fechas. Intentá de nuevo.' },
            })
          }
        }
      })()
    }, DEBOUNCE_MS)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [abonado.id, changes, hasChanges, fieldError, key, previewAction])

  const preview = previewState?.key === key ? previewState.res : null
  const previewLoading = hasChanges && fieldError === null && preview === null
  const previewData = preview?.success ? preview.preview : null
  const blocked =
    previewData !== null && (previewData.conflictDates.length > 0 || previewData.fixedConflict)

  // El error del servidor vale para los cambios que lo provocaron: si el encargado
  // sigue editando (otra `key`), se descarta y manda la vista previa nueva.
  const [serverErrorState, setServerErrorState] = useState<{
    key: string
    error: string
    conflictDates?: string[]
    fixedConflict?: boolean
  } | null>(null)
  const serverError = serverErrorState?.key === key ? serverErrorState : null
  const [isPending, startTransition] = useTransition()
  const { confirmIfHigh, highPriceDialog } = useHighPriceConfirm()

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (isPending || !hasChanges || fieldError !== null || blocked) return
    setServerErrorState(null)
    const pricing = courts.find((c) => c.id === courtId)?.pricing
    const save = () =>
      startTransition(async () => {
        try {
          const res = await updateAction(abonado.id, changes)
          if (!res.success) {
            startTransition(() => setServerErrorState({ ...res, key }))
            return
          }
          const n = Math.max(res.counts.moved, res.counts.priceUpdated)
          toast({
            title:
              n > 0 ? `Turno fijo actualizado. Cambió en ${fechas(n)}.` : 'Turno fijo actualizado.',
            variant: 'success',
          })
          onOpenChange(false)
        } catch (err) {
          captureClientException(err)
          startTransition(() =>
            setServerErrorState({
              key,
              error: 'No pudimos guardar los cambios. Revisá tu conexión e intentá de nuevo.',
            }),
          )
        }
      })
    confirmIfHigh(
      abonadoPriceChecks({
        billingMode: 'per_session',
        sessionCents: changes.pricePerSession ?? null,
        agreedCents: null,
        referenceCents: pricing
          ? priceForWeekdayRange(pricing, dayOfWeek, timeStart, timeEnd)
          : null,
        packCredits: 0,
        hours: durationHours(timeStart, timeEnd),
      }),
      save,
    )
  }

  /** El error de un campo, solo si el encargado ya tocó algo (sin cambios no se valida). */
  const errorOf = (field: NonNullable<typeof fieldIssue>['field']) =>
    hasChanges && fieldIssue?.field === field ? fieldIssue.message : undefined
  const nameHint = abonado.playerId
    ? 'Este fijo está a nombre de una cuenta. El nombre que ve el jugador sale de su cuenta.'
    : undefined

  const conflictDates = serverError?.conflictDates ?? previewData?.conflictDates ?? []
  const fixedConflict = serverError?.fixedConflict ?? previewData?.fixedConflict ?? false

  return (
    <Dialog open={open} onOpenChange={(v) => !isPending && onOpenChange(v)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Editar el fijo de {abonado.contactName} ({DAYS_LONG[abonado.dayOfWeek]}{' '}
            {formatTime(abonado.timeStart)})
          </DialogTitle>
          <DialogDescription>
            Los cambios valen para todas las fechas que vienen. Las fechas pasadas no cambian.
          </DialogDescription>
        </DialogHeader>

        {/* El form abarca el cuerpo y el pie del molde: guardar es su submit. */}
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          {/* Modal A (formularios, 2026-12-04): las partes se separan con una línea de lado a lado. */}
          <DialogBody className="gap-0 py-0">
            <ModalSection>
              <FormField
                label="Precio por turno"
                htmlFor="edit-fijo-price"
                error={errorOf('price')}
              >
                <MoneyInput
                  id="edit-fijo-price"
                  aria-label="Precio por turno"
                  aria-invalid={errorOf('price') ? true : undefined}
                  aria-describedby={fieldDescription('edit-fijo-price', {
                    error: errorOf('price'),
                  })}
                  valueCents={price}
                  onValueChange={setPrice}
                  minCents={1}
                  disabled={isPending}
                />
              </FormField>

              <div className="grid gap-5 sm:grid-cols-2">
                <FormField
                  label="Nombre"
                  htmlFor="edit-fijo-name"
                  hint={nameHint}
                  error={errorOf('name')}
                >
                  <Input
                    id="edit-fijo-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    disabled={isPending}
                    maxLength={120}
                    autoCapitalize="words"
                    aria-invalid={errorOf('name') ? true : undefined}
                    aria-describedby={fieldDescription('edit-fijo-name', {
                      hint: nameHint,
                      error: errorOf('name'),
                    })}
                  />
                </FormField>
                <FormField label="Teléfono" htmlFor="edit-fijo-phone" error={errorOf('phone')}>
                  <PhoneInput
                    id="edit-fijo-phone"
                    name=""
                    value={phone}
                    onChange={setPhone}
                    disabled={isPending}
                    aria-invalid={errorOf('phone') ? true : undefined}
                    aria-describedby={fieldDescription('edit-fijo-phone', {
                      error: errorOf('phone'),
                    })}
                  />
                </FormField>
              </div>
            </ModalSection>

            {/* Plegado si no se mueve nada: el título de la parte es lo que se toca para abrirlo. */}
            <ModalSection>
              <details className="group" open={slotChanges}>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-base font-semibold text-foreground [&::-webkit-details-marker]:hidden">
                  Día, horario y cancha
                  <CaretDownIcon
                    className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <div className="mt-5 grid gap-5 sm:grid-cols-2">
                  <FormField label="Día" htmlFor="edit-fijo-day">
                    <SelectMenu
                      id="edit-fijo-day"
                      value={String(dayOfWeek)}
                      onChange={(v) => setDayOfWeek(Number(v))}
                      disabled={isPending}
                      className={FIELD_BOX}
                      options={DAYS_LONG.map((d, i) => ({ value: String(i), label: d }))}
                    />
                  </FormField>
                  {courts.length > 1 && (
                    <FormField label="Cancha" htmlFor="edit-fijo-court">
                      <SelectMenu
                        id="edit-fijo-court"
                        value={courtId}
                        onChange={setCourtId}
                        disabled={isPending}
                        className={FIELD_BOX}
                        options={courts.map((c) => ({ value: c.id, label: c.name }))}
                      />
                    </FormField>
                  )}
                  <FormField label="Desde" htmlFor="edit-fijo-start">
                    <SelectMenu
                      id="edit-fijo-start"
                      value={timeStart}
                      onChange={setTimeStart}
                      disabled={isPending}
                      className={FIELD_BOX}
                      options={hourOptions(initial.timeStart, 0)
                        .filter((t) => t !== '24:00')
                        .map((t) => ({ value: t, label: t }))}
                    />
                  </FormField>
                  <FormField label="Hasta" htmlFor="edit-fijo-end" error={errorOf('time')}>
                    <SelectMenu
                      id="edit-fijo-end"
                      value={timeEnd}
                      onChange={setTimeEnd}
                      disabled={isPending}
                      aria-invalid={errorOf('time') ? true : undefined}
                      aria-describedby={fieldDescription('edit-fijo-end', {
                        error: errorOf('time'),
                      })}
                      className={FIELD_BOX}
                      options={hourOptions(initial.timeEnd, 1).map((t) => ({ value: t, label: t }))}
                    />
                  </FormField>
                </div>
              </details>
            </ModalSection>

            <ModalSection className="space-y-3">
              <div aria-live="polite" className="space-y-1 text-sm">
                {!hasChanges && <p className="text-muted-foreground">No cambiaste nada.</p>}
                {previewLoading && <p className="text-muted-foreground">Revisando las fechas…</p>}
                {preview && !preview.success && <Notice tone="error">{preview.error}</Notice>}
                {previewData && previewData.futureSessions === 0 && (
                  <p className="text-muted-foreground">
                    Este turno fijo no tiene fechas por venir. Los cambios valen para las próximas
                    que se generen.
                  </p>
                )}
                {previewData && previewData.priceUpdated > 0 && (
                  <p>El precio cambia en {fechas(previewData.priceUpdated)}.</p>
                )}
                {previewData && previewData.moved > 0 && !blocked && (
                  <p>Se mueven {fechas(previewData.moved)}.</p>
                )}
                {previewData && previewData.notMoved > 0 && !blocked && (
                  <Notice tone="warning">
                    {previewData.notMoved === 1
                      ? '1 fecha se queda en su horario actual porque ya pasó, está en un día cerrado, se movió a mano o es posterior al fin del turno fijo.'
                      : `${previewData.notMoved} fechas se quedan en su horario actual porque ya pasaron, están en un día cerrado, se movieron a mano o son posteriores al fin del turno fijo.`}
                  </Notice>
                )}
                {previewData && previewData.keptOwnPrice > 0 && (
                  <p className="text-muted-foreground">
                    {previewData.keptOwnPrice === 1
                      ? '1 fecha se queda con el precio que le pusiste a mano.'
                      : `${previewData.keptOwnPrice} fechas se quedan con el precio que les pusiste a mano.`}
                  </p>
                )}
                {previewData && previewData.keptPaid > 0 && (
                  <p className="text-muted-foreground">
                    {previewData.keptPaid === 1
                      ? '1 fecha ya tiene cobros por más que el precio nuevo. Se queda como está.'
                      : `${previewData.keptPaid} fechas ya tienen cobros por más que el precio nuevo. Se quedan como están.`}
                  </p>
                )}
              </div>

              {(conflictDates.length > 0 || fixedConflict) && (
                <Notice tone="warning" role="alert">
                  {fixedConflict && <p>Ya hay otro turno fijo en ese día, horario y cancha.</p>}
                  {conflictDates.length > 0 && (
                    <>
                      <p>
                        No se puede mover porque hay fechas que no están disponibles. Liberalas o
                        elegí otro horario.
                      </p>
                      <ul className="flex flex-wrap gap-1.5 text-xs">
                        {conflictDates.map((d) => (
                          <li key={d} className="rounded-full bg-muted px-2 py-0.5">
                            {shortDate(d)}
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </Notice>
              )}
            </ModalSection>
          </DialogBody>

          {/* Los dos botones en el pie fijo (molde de modales, 2026-12-04); el de guardar ocupa lo que
              sobra para que su texto no se corte. */}
          <DialogFooter>
            {serverError && conflictDates.length === 0 && !fixedConflict && (
              <Notice tone="error">{serverError.error}</Notice>
            )}
            <div className="flex gap-2.5">
              <Button
                type="button"
                variant="outline"
                className="shrink-0 px-6"
                onClick={() => onOpenChange(false)}
                disabled={isPending}
              >
                Volver
              </Button>
              <Button
                type="submit"
                className="min-w-0 flex-1"
                disabled={
                  isPending || !hasChanges || fieldError !== null || previewLoading || blocked
                }
              >
                {isPending
                  ? 'Guardando…'
                  : slotChanges
                    ? 'Mover todas las fechas'
                    : 'Guardar en todas las fechas'}
              </Button>
            </div>
          </DialogFooter>
        </form>
        {highPriceDialog}
      </DialogContent>
    </Dialog>
  )
}
