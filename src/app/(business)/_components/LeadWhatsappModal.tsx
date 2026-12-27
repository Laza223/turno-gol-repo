'use client'

import Link from 'next/link'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { track } from '@vercel/analytics'
import { ArrowRightIcon, XIcon } from '@phosphor-icons/react/ssr'
import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import { Input } from '@/components/ui/input'
import { contactWhatsappUrl } from '@/lib/contact'
import { readStoredReferralCode } from '@/lib/referral-storage'
import {
  COURT_BUCKETS,
  type LeadCourtBucket,
  type LeadCurrentSystem,
  type LeadDraft,
  type LeadEntrySource,
} from '@/modules/leads/lead.schema'
import { buildLeadWhatsappMessage, priceSummaryLine } from '@/modules/leads/lead-message'
import { referralCodeSchema } from '@/modules/referrals/referral.schema'
import { getLeadSessionToken, patchLeadDraft } from './lead-draft-store'
import './lead-modal.css'

const SYSTEM_OPTIONS: ReadonlyArray<{ value: LeadCurrentSystem; label: string }> = [
  { value: 'cuaderno', label: 'Cuaderno / papel' },
  { value: 'excel_whatsapp', label: 'Excel / WhatsApp' },
  { value: 'otro_sistema', label: 'Otro sistema' },
]

function persistLeadCapture(payload: {
  courts?: LeadCourtBucket
  currentSystem?: LeadCurrentSystem
  complexName?: string
  origin?: 'ig'
  entrySource?: LeadEntrySource
  referralCode?: string
  demoInteracted?: boolean
  whatsappClicked?: boolean
}): void {
  if (
    !payload.courts &&
    !payload.currentSystem &&
    !payload.complexName &&
    !payload.whatsappClicked
  ) {
    return
  }
  const body = JSON.stringify({
    sessionToken: getLeadSessionToken(),
    ...payload,
  })
  // `keepalive: true` evita que el navegador cancele el POST al abrir WhatsApp en el celular.
  void fetch('/api/public/leads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true,
  }).catch(() => {
    // Nunca frena al dueño para llegar a WhatsApp.
  })
}

export function LeadWhatsappModal({
  open,
  onOpenChange,
  draft,
  prices,
  entrySource,
}: {
  open: boolean
  onOpenChange: (next: boolean) => void
  draft: LeadDraft
  prices: readonly number[]
  entrySource: LeadEntrySource
}) {
  const nameId = useId()
  // `null` = sigue lo que vino en `draft.complexName`; string = el usuario está editando acá.
  const [editedName, setEditedName] = useState<string | null>(null)
  const [referral] = useState(() => referralCodeSchema.safeParse(readStoredReferralCode()).data)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const openedRef = useRef(false)

  const nameInput = editedName ?? draft.complexName ?? ''

  const handleOpenChange = (next: boolean) => {
    if (!next) setEditedName(null)
    onOpenChange(next)
  }

  const sendSnapshot = useCallback(
    (overrides?: {
      courts?: LeadCourtBucket
      currentSystem?: LeadCurrentSystem
      complexName?: string
      whatsappClicked?: boolean
    }) => {
      const mergedCourts = overrides?.courts ?? draft.courts
      const mergedSystem = overrides?.currentSystem ?? draft.currentSystem
      const rawName = overrides?.complexName !== undefined ? overrides.complexName : nameInput
      const trimmedName = rawName.trim() || undefined
      persistLeadCapture({
        courts: mergedCourts,
        currentSystem: mergedSystem,
        complexName: trimmedName,
        origin: draft.origin,
        entrySource,
        referralCode: referral,
        demoInteracted: draft.demoInteracted,
        whatsappClicked: overrides?.whatsappClicked,
      })
    },
    [
      draft.courts,
      draft.currentSystem,
      draft.demoInteracted,
      draft.origin,
      entrySource,
      nameInput,
      referral,
    ],
  )

  // Si abrió el modal con canchas ya elegidas (ej. desde el bloque de precios), registramos el inicio.
  useEffect(() => {
    if (!open) {
      openedRef.current = false
      return
    }
    if (openedRef.current) return
    openedRef.current = true
    if (draft.courts || draft.currentSystem || draft.complexName) {
      sendSnapshot()
    }
  }, [open, draft.courts, draft.currentSystem, draft.complexName, sendSnapshot])

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [])

  const handleSelectCourts = (courts: LeadCourtBucket) => {
    patchLeadDraft({ courts })
    sendSnapshot({ courts })
  }

  const handleSelectSystem = (currentSystem: LeadCurrentSystem) => {
    patchLeadDraft({ currentSystem })
    sendSnapshot({ currentSystem })
  }

  const handleNameChange = (value: string) => {
    setEditedName(value)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      const trimmed = value.trim() || undefined
      patchLeadDraft({ complexName: trimmed })
      if (trimmed) sendSnapshot({ complexName: trimmed })
    }, 700)
  }

  const handleNameBlur = () => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    const trimmed = nameInput.trim() || undefined
    patchLeadDraft({ complexName: trimmed })
    if (trimmed) sendSnapshot({ complexName: trimmed })
  }

  const trimmedName = nameInput.trim() || undefined
  const activeDraft: LeadDraft = { ...draft, complexName: trimmedName }
  const priceLine = priceSummaryLine(activeDraft.courts, prices)
  const message = buildLeadWhatsappMessage(activeDraft, prices, referral)
  const waUrl = contactWhatsappUrl(message)

  const handleWhatsappClick = () => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    if (trimmedName !== draft.complexName) patchLeadDraft({ complexName: trimmedName })
    sendSnapshot({ complexName: trimmedName, whatsappClicked: true })
    track('complejos_whatsapp_click', {
      ...(activeDraft.courts && { canchas: activeDraft.courts }),
      ...(activeDraft.currentSystem && { sistema: activeDraft.currentSystem }),
      ...(activeDraft.origin && { origen: activeDraft.origin }),
      desde: entrySource,
      ...(activeDraft.demoInteracted && { probo_demo: true }),
    })
  }

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="lm-overlay" />
        <Dialog.Content className="lm-content" aria-describedby="lm-desc">
          <div className="lm-head">
            <div>
              <Dialog.Title className="lm-title">Te lo dejamos armado hoy</Dialog.Title>
              <Dialog.Description id="lm-desc" className="lm-sub">
                Completá estos datos y seguimos por WhatsApp. 30 días gratis.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button type="button" className="lm-close" aria-label="Cerrar">
                <XIcon size={20} aria-hidden />
              </button>
            </Dialog.Close>
          </div>

          <div className="lm-body">
            <div className="lm-field">
              <span className="lm-label" id="lm-courts-label">
                1. ¿Cuántas canchas tenés?
              </span>
              <div className="lm-courts" role="group" aria-labelledby="lm-courts-label">
                {COURT_BUCKETS.map((bucket) => (
                  <button
                    key={bucket}
                    type="button"
                    className="lm-chip"
                    aria-pressed={draft.courts === bucket}
                    onClick={() => handleSelectCourts(bucket)}
                  >
                    {bucket}
                  </button>
                ))}
              </div>
              {priceLine && (
                <p className="lm-price-pill" aria-live="polite">
                  {priceLine}
                </p>
              )}
            </div>

            <div className="lm-field">
              <span className="lm-label" id="lm-system-label">
                2. ¿Cómo llevás los turnos hoy?
              </span>
              <div className="lm-systems" role="group" aria-labelledby="lm-system-label">
                {SYSTEM_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className="lm-chip"
                    aria-pressed={draft.currentSystem === opt.value}
                    onClick={() => handleSelectSystem(opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="lm-field">
              <label htmlFor={nameId} className="lm-label">
                3. Nombre del complejo y localidad <span className="lm-opt">(opcional)</span>
              </label>
              <Input
                id={nameId}
                type="text"
                value={nameInput}
                onChange={(e) => handleNameChange(e.target.value)}
                onBlur={handleNameBlur}
                placeholder="Ej: La Esquina, Pilar"
                maxLength={120}
                autoComplete="organization"
                enterKeyHint="done"
                className="rounded-xl border-(--lm-edge) bg-(--lm-bg) text-(--lm-ink) placeholder:text-(--lm-body)/75"
              />
            </div>

            <div className="lm-preview">
              <span className="lm-preview__cap">Tu mensaje ya escrito</span>
              <p className="lm-preview__text">{message}</p>
            </div>
          </div>

          <div className="lm-foot">
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="lm-wa-btn"
              onClick={handleWhatsappClick}
            >
              <WhatsappIcon className="size-5 shrink-0" aria-hidden />
              Seguir por WhatsApp
              <ArrowRightIcon size={18} weight="bold" aria-hidden />
            </a>
            <p className="lm-self">
              ¿Preferís crear la cuenta solo?{' '}
              <Link href="/register" onClick={() => handleOpenChange(false)}>
                Crear cuenta
              </Link>
            </p>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
