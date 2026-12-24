import { useMemo, useSyncExternalStore } from 'react'
import { leadDraftSchema, type LeadDraft } from '@/modules/leads/lead.schema'

/**
 * Borrador de la experiencia de venta en `localStorage`. Mismo patrón que el del alta
 * (`register/signup-draft.ts`): respaldo en memoria si el storage no anda y validación por bloque.
 * Solo guarda datos del complejo, ningún dato de la persona.
 */
// v2 desde el guion del 2026-12-17: un borrador del recorrido viejo no sirve para retomar este.
const KEY = 'tg_lead_draft_v2'

let memoryRaw: string | null = null
const listeners = new Set<() => void>()

function readRaw(): string | null {
  try {
    return localStorage.getItem(KEY) ?? memoryRaw
  } catch {
    return memoryRaw
  }
}

function writeRaw(raw: string | null): void {
  memoryRaw = raw
  try {
    if (raw === null) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, raw)
  } catch {
    // storage lleno o bloqueado: queda en memoria
  }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

function parseLeadDraft(raw: string | null): LeadDraft {
  if (!raw) return {}
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch {
    return {}
  }
  if (typeof json !== 'object' || json === null) return {}
  const source = json as Record<string, unknown>
  const shape = leadDraftSchema.shape
  const out: LeadDraft = {}
  const courts = shape.courts.safeParse(source.courts)
  if (courts.success && courts.data) out.courts = courts.data
  const schedule = shape.schedule.safeParse(source.schedule)
  if (schedule.success && schedule.data) out.schedule = schedule.data
  const fixed = shape.fixed.safeParse(source.fixed)
  if (fixed.success && fixed.data) out.fixed = fixed.data
  const name = shape.name.safeParse(source.name)
  if (name.success && name.data) out.name = name.data
  const doubt = shape.doubt.safeParse(source.doubt)
  if (doubt.success && doubt.data) out.doubt = doubt.data
  const origin = shape.origin.safeParse(source.origin)
  if (origin.success && origin.data) out.origin = origin.data
  const seen = shape.seen.safeParse(source.seen)
  if (seen.success && seen.data) out.seen = seen.data
  return out
}

export function patchLeadDraft(patch: LeadDraft): void {
  writeRaw(JSON.stringify({ ...parseLeadDraft(readRaw()), ...patch }))
}

/** Borra lo que cargó. De qué video llegó se conserva: no es una respuesta suya. */
export function clearLeadDraft(): void {
  const { origin } = parseLeadDraft(readRaw())
  writeRaw(origin ? JSON.stringify({ origin }) : null)
}

/** `ready` es false en el servidor y durante la hidratación (todavía no se puede leer el storage). */
export function useLeadDraft(): { ready: boolean; draft: LeadDraft } {
  const raw = useSyncExternalStore(subscribe, readRaw, () => undefined)
  const draft = useMemo(() => parseLeadDraft(raw ?? null), [raw])
  return { ready: raw !== undefined, draft }
}
