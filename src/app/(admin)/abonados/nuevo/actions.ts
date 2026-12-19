'use server'

import { redirect } from 'next/navigation'
import { z } from 'zod'
import { createAbonadoAction } from '../actions'
import { requireOperatorStaff } from '@/modules/staff/guards'
import { withTenantContext } from '@/shared/db/client'
import { adminRateLimited } from '@/shared/rate-limit/server-action'
import { generateSlotDates } from '@/modules/abonados/slot-generator'
import { todayART } from '@/shared/time/art-date'
import { paidPeriodCutoff } from '@/modules/bookings/paid-period.guard'
import {
  checkAbonadoSlotConflict,
  getAbonadoSlotConflicts,
} from '@/modules/abonados/abonado.service'
import type { CreateAbonadoInput } from '@/modules/abonados/abonado.types'

// #33: comparamos timeEnd > timeStart en segundos del dia. Acepta HH:MM y
// HH:MM:SS (la comparacion lexicografica fallaria al mezclar ambos formatos).
function timeToSeconds(t: string): number {
  const [h, m, s] = t.split(':').map(Number)
  return h * 3600 + m * 60 + (s ?? 0)
}

// Un turno fijo son reservas a FUTURO. Con una fecha de inicio pasada se
// generaban reservas retroactivas en 'confirmed' que el trigger de 24h pasaba a
// 'completed': partidos 'jugados' que nunca ocurrieron, contando plata en las
// métricas, y que ni pausar ni cancelar el abonado limpian después (las dos
// acciones solo borran reservas con date >= hoy). Decisión del dueño: bloquear
// (🟡 QA 2026-08-13). Va en el servidor además del min= del DatePicker porque el
// cliente no es la barrera.
const PAST_START_MSG = 'La fecha de inicio no puede ser anterior a hoy.'
const startsOnNotPast = (d: { startsOn: string }): boolean => d.startsOn >= todayART()

const TIME_RANGE_MSG = 'El horario de fin debe ser posterior al de inicio.'
const endAfterStart = (d: { timeStart: string; timeEnd: string }): boolean =>
  timeToSeconds(d.timeEnd) > timeToSeconds(d.timeStart)

const schema = z
  .object({
    courtId: z.guid('Elegí una cancha'),
    // H124: opcional — vínculo con un jugador ya registrado en este complejo,
    // elegido desde el autocomplete de AbonadoForm. playerBelongsToTenant lo
    // valida server-side dentro de createAbonado.
    playerId: z.guid().optional(),
    contactName: z.string().trim().min(1, 'Nombre requerido'),
    contactPhone: z.string().trim().optional(),
    dayOfWeek: z.coerce.number().int().min(0).max(6),
    // Accept HH:MM (form input) AND HH:MM:SS (DB value passed back by the
    // reactivate dialog, which renders the abonado row's stored time directly).
    timeStart: z.string().regex(/^\d{2}:\d{2}(?::\d{2})?$/, 'Horario inválido'),
    timeEnd: z.string().regex(/^\d{2}:\d{2}(?::\d{2})?$/, 'Horario inválido'),
    billingMode: z.enum(['per_session', 'monthly', 'pack']).default('per_session'),
    // El cliente (AbonadoForm/MoneyInput) ya manda CENTAVOS en este campo, no
    // pesos — z.coerce.number() porque FormData siempre entrega strings.
    pricePerSessionCents: z.coerce.number().int().min(0).default(0),
    agreedAmountCents: z.coerce.number().int().min(0).default(0),
    initialSettlementJson: z.string().optional(),
    clientIdempotencyKey: z.guid().optional(),
    startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida'),
    paymentMethod: z.enum(['cash', 'transfer']).default('cash'),
  })
  .refine(endAfterStart, { message: TIME_RANGE_MSG, path: ['timeEnd'] })
  .refine(startsOnNotPast, { message: PAST_START_MSG, path: ['startsOn'] })
  .refine((d) => d.billingMode === 'monthly' || Boolean(d.contactPhone?.trim()), {
    message: 'Teléfono requerido',
    path: ['contactPhone'],
  })
  .refine((d) => d.billingMode === 'monthly' || d.pricePerSessionCents > 0, {
    message: 'El precio por turno es requerido',
    path: ['pricePerSessionCents'],
  })

const previewSchema = z
  .object({
    courtId: z.guid('Elegí una cancha'),
    dayOfWeek: z.coerce.number().int().min(0).max(6),
    // Accept HH:MM (form input) AND HH:MM:SS (DB value passed back by the
    // reactivate dialog, which renders the abonado row's stored time directly).
    timeStart: z.string().regex(/^\d{2}:\d{2}(?::\d{2})?$/, 'Horario inválido'),
    timeEnd: z.string().regex(/^\d{2}:\d{2}(?::\d{2})?$/, 'Horario inválido'),
    startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida'),
    endsOn: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida')
      .optional(),
  })
  .refine(endAfterStart, { message: TIME_RANGE_MSG, path: ['timeEnd'] })
  .refine(startsOnNotPast, { message: PAST_START_MSG, path: ['startsOn'] })

export type PreviewAbonadoSlotsInput = z.infer<typeof previewSchema>

export type PreviewAbonadoSlotsResult =
  | { success: true; dates: string[]; conflicts: string[] }
  | { success: false; error: string }

export async function previewAbonadoSlotsAction(
  input: PreviewAbonadoSlotsInput,
): Promise<PreviewAbonadoSlotsResult> {
  const parsed = previewSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos.' }
  }

  // B10 — mismo guard que `createAbonadoAction`, que es lo que este preview
  // antecede. Antes autenticaba a mano, y una Server Action que autentica a mano
  // NO hereda nada del layout de `(admin)` (ver el hallazgo R2 en guards.ts): se
  // quedaba sin el chequeo de lifecycle del tenant, así que un complejo
  // `blocked` por falta de pago seguía pudiendo consultar disponibilidad.
  const auth = await requireOperatorStaff()
  if (!auth.ok) return { success: false, error: auth.error }
  const { tenant } = auth

  const limited = await adminRateLimited(tenant.id)
  if (limited) return { success: false, error: limited }

  const { courtId, dayOfWeek, timeStart, timeEnd, startsOn, endsOn } = parsed.data

  const closedDates = (tenant.closedDates ?? []) as string[]
  const dates = generateSlotDates({
    dayOfWeek,
    startsOn,
    endsOn: endsOn ?? null,
    fromDate: startsOn,
    count: 8,
    closedDates,
  })

  const result = await withTenantContext(tenant.id, async (tx) => {
    // #34: el preview tambien debe detectar un abonado ACTIVO en el mismo
    // court/dia/horario (getAbonadoSlotConflicts solo mira bookings). Sin esto
    // el choque recien explotaba al confirmar (createAbonado lanza
    // AbonadoConflictError) en vez de avisarse en la vista previa.
    const abonadoConflict = await checkAbonadoSlotConflict(
      courtId,
      dayOfWeek,
      timeStart,
      timeEnd,
      tenant.id,
      null,
      tx,
    )
    if (abonadoConflict) return { abonadoConflict: true as const }

    // H055: mismo corte que createAbonado (`paidPeriodCutoff`) — sin esto la
    // vista previa prometía N turnos y la creación real generaba menos sin
    // avisar, porque createAbonado recorta por esto y acá no se aplicaba.
    const cutoff = await paidPeriodCutoff(tenant.id, tx)
    const bookableDates = cutoff === null ? dates : dates.filter((d) => d <= cutoff)

    const conflicts = await getAbonadoSlotConflicts(
      tenant.id,
      courtId,
      timeStart,
      timeEnd,
      bookableDates,
      tx,
    )
    return { abonadoConflict: false as const, dates: bookableDates, conflicts }
  })

  if (result.abonadoConflict) {
    // Mismo mensaje que AbonadoConflictError (la barrera del create path).
    return { success: false, error: 'Ya existe un turno fijo activo en ese horario.' }
  }

  return { success: true, dates: result.dates, conflicts: result.conflicts }
}

export type NewAbonadoState = { status: 'idle' } | { status: 'error'; message: string }

export async function submitNewAbonado(
  _prev: NewAbonadoState,
  formData: FormData,
): Promise<NewAbonadoState> {
  const parsed = schema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) {
    return { status: 'error', message: parsed.error.issues[0]?.message ?? 'Datos inválidos.' }
  }
  const d = parsed.data
  let initialSettlement: CreateAbonadoInput['initialSettlement']
  if (d.initialSettlementJson) {
    try {
      initialSettlement = JSON.parse(
        d.initialSettlementJson,
      ) as CreateAbonadoInput['initialSettlement']
    } catch {
      return { status: 'error', message: 'No pudimos leer el detalle del cobro inicial.' }
    }
  }
  const input: CreateAbonadoInput = {
    courtId: d.courtId,
    playerId: d.playerId,
    contactName: d.contactName,
    ...(d.contactPhone?.trim() ? { contactPhone: d.contactPhone.trim() } : {}),
    dayOfWeek: d.dayOfWeek,
    timeStart: d.timeStart,
    timeEnd: d.timeEnd,
    billingMode: d.billingMode,
    // Ya viene en centavos (ver el comentario del schema) — CreateAbonadoInput
    // usa `pricePerSession` como nombre de campo, pero su unidad es centavos.
    pricePerSession: d.billingMode === 'monthly' ? 0 : d.pricePerSessionCents,
    agreedAmount: d.billingMode === 'per_session' ? 0 : d.agreedAmountCents,
    ...(initialSettlement ? { initialSettlement } : {}),
    ...(d.clientIdempotencyKey ? { clientIdempotencyKey: d.clientIdempotencyKey } : {}),
    startsOn: d.startsOn,
    paymentMethod: d.paymentMethod,
  }

  const result = await createAbonadoAction(input)
  if (!result.success) return { status: 'error', message: result.error }
  // H054: redirect() corta la ejecución acá (throw NEXT_REDIRECT) — no hay
  // forma de devolver estado al cliente para mostrar el toast ahí. El query
  // param lo levanta AbonadosList al montar y limpia la URL después.
  redirect('/abonados?created=1')
}
