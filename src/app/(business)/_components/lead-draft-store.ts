'use client'

import { useSyncExternalStore } from 'react'
import { leadDraftSchema, type LeadDraft } from '@/modules/leads/lead.schema'

const DRAFT_KEY = 'tg_lead_draft_v3'
const SESSION_KEY = 'tg_lead_session_v1'
const EMPTY: LeadDraft = {}

let listeners: Array<() => void> = []
let cachedRaw: string | null | undefined
let cachedDraft: LeadDraft = EMPTY
let memoryDraft: LeadDraft = EMPTY
let memorySessionToken: string | null = null

function parseRaw(raw: string | null): LeadDraft {
  if (!raw) return EMPTY
  try {
    const obj: unknown = JSON.parse(raw)
    if (!obj || typeof obj !== 'object') return EMPTY
    const rawObj = obj as Record<string, unknown>
    const shape = leadDraftSchema.shape
    const out: LeadDraft = {}
    const courts = shape.courts.safeParse(rawObj.courts)
    if (courts.success && courts.data) out.courts = courts.data
    const currentSystem = shape.currentSystem.safeParse(rawObj.currentSystem)
    if (currentSystem.success && currentSystem.data) out.currentSystem = currentSystem.data
    const complexName = shape.complexName.safeParse(rawObj.complexName)
    if (complexName.success && complexName.data) out.complexName = complexName.data
    const origin = shape.origin.safeParse(rawObj.origin)
    if (origin.success && origin.data) out.origin = origin.data
    const demoInteracted = shape.demoInteracted.safeParse(rawObj.demoInteracted)
    if (demoInteracted.success && demoInteracted.data) out.demoInteracted = demoInteracted.data
    return out
  } catch {
    return EMPTY
  }
}

function readSnapshot(): LeadDraft {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY)
    if (raw === cachedRaw) return cachedDraft
    cachedRaw = raw
    cachedDraft = raw === null ? memoryDraft : parseRaw(raw)
    return cachedDraft
  } catch {
    return memoryDraft
  }
}

function emit(): void {
  for (const l of listeners) l()
}

function subscribe(listener: () => void): () => void {
  listeners = [...listeners, listener]
  return () => {
    listeners = listeners.filter((l) => l !== listener)
  }
}

export function patchLeadDraft(patch: Partial<LeadDraft>): LeadDraft {
  const current = readSnapshot()
  const next: LeadDraft = { ...current }
  if ('courts' in patch) next.courts = patch.courts
  if ('currentSystem' in patch) next.currentSystem = patch.currentSystem
  if ('complexName' in patch) next.complexName = patch.complexName
  if ('origin' in patch && patch.origin) next.origin = patch.origin
  if ('demoInteracted' in patch && patch.demoInteracted) next.demoInteracted = true

  memoryDraft = next
  const serialized = JSON.stringify(next)
  cachedRaw = serialized
  cachedDraft = next
  try {
    window.localStorage.setItem(DRAFT_KEY, serialized)
  } catch {
    // Modo privado o sin storage: sigue en memoria durante la visita.
  }
  emit()
  return next
}

/** Genera o recupera un token aleatorio por navegador para no duplicar filas en `lead_inquiries`. */
export function getLeadSessionToken(): string {
  if (memorySessionToken) return memorySessionToken
  try {
    const stored = window.localStorage.getItem(SESSION_KEY)
    if (stored && /^[a-zA-Z0-9_-]{24,128}$/.test(stored)) {
      memorySessionToken = stored
      return stored
    }
  } catch {
    // Sin acceso a storage.
  }

  const bytes = new Uint8Array(24)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256)
  }
  const token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  memorySessionToken = token
  try {
    window.localStorage.setItem(SESSION_KEY, token)
  } catch {
    // Sigue en memoria.
  }
  return token
}

const getServerSnapshot = (): LeadDraft => EMPTY

export function useLeadDraft(): LeadDraft {
  return useSyncExternalStore(subscribe, readSnapshot, getServerSnapshot)
}
