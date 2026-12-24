'use client'

import Link from 'next/link'
import { useState } from 'react'
import { track } from '@vercel/analytics'
import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import {
  LEAD_DOUBTS,
  leadDraftSchema,
  type LeadDoubt,
  type LeadDraft,
} from '@/modules/leads/lead.schema'
import {
  buildLeadWhatsappMessage,
  buildOwnerShareMessage,
  courtsLabel,
  fixedLabel,
  priceLabel,
  sharedLeadSearch,
} from '@/modules/leads/lead-message'
import { referralCodeSchema } from '@/modules/referrals/referral.schema'
import { contactWhatsappUrl } from '@/lib/contact'
import { readStoredReferralCode } from '@/lib/referral-storage'
import { patchSignupDraft } from '@/app/(auth)/register/signup-draft'
import { GoButton, Talk } from './parts'

/** Suma a un evento de medición el video por el que llegó, si se sabe. */
const originProps = ({ origin }: LeadDraft) => (origin ? { origen: origin } : undefined)

/* ───────── 8 · ¿Qué te frena? ───────── */

const DOUBTS: Record<LeadDoubt, { q: string; a: string }> = {
  acostumbran: {
    q: '¿Y si no se acostumbran?',
    a: 'El que quiere reserva solo. El que no, te escribe como siempre y lo anotás en la grilla con el nombre. No perdés ningún turno en el camino.',
  },
  whatsapp: {
    q: 'Mi WhatsApp no para',
    a: 'Al que te pregunta horarios le pasás tu link y reserva solo, a cualquier hora. Al que prefiere escribirte lo seguís atendiendo como siempre.',
  },
  faltan: {
    q: '¿Y si reservan y no vienen?',
    a: 'Le marcás la falta. Con dos en 90 días no puede reservar online en tu complejo por 14 días. Y si querés, pedís una seña.',
  },
  mercadopago: {
    q: 'No quiero Mercado Pago',
    a: 'No hace falta. La seña online viene apagada. Cobrás en efectivo o por transferencia, como siempre.',
  },
  encargado: {
    q: '¿Qué ve mi encargado?',
    a: 'Tiene su usuario. Carga turnos, cobra y vende. No cambia tus tarifas ni ve los números del mes.',
  },
}

export function Dudas({
  draft,
  onDoubt,
  onNext,
}: {
  draft: LeadDraft
  onDoubt: (doubt: LeadDoubt) => void
  onNext: () => void
}) {
  const [open, setOpen] = useState<LeadDoubt | null>(null)
  const toggle = (doubt: LeadDoubt) => {
    if (open === doubt) return setOpen(null)
    // Lo que más tocan es lo que hay que decir en los anuncios.
    track('experiencia_duda', { duda: doubt, ...originProps(draft) })
    onDoubt(doubt)
    setOpen(doubt)
  }
  return (
    <div className="xp-scene">
      <div className="xp-show xp-show--fit">
        <h2 className="xp-title xp-title--top">¿Qué te frena?</h2>
      </div>
      <div className="xp-act xp-act--fill">
        <div className="xp-doubts">
          {LEAD_DOUBTS.map((key) => (
            <div key={key} className="xp-doubt" data-on={open === key ? 'true' : undefined}>
              <button
                type="button"
                aria-expanded={open === key}
                aria-controls={`xp-duda-${key}`}
                onClick={() => toggle(key)}
              >
                {DOUBTS[key].q}
                <span aria-hidden>{open === key ? '−' : '+'}</span>
              </button>
              {open === key && <p id={`xp-duda-${key}`}>{DOUBTS[key].a}</p>}
            </div>
          ))}
        </div>
        <GoButton onClick={onNext}>
          {draft.doubt ? 'Listo, quiero probarlo' : 'Nada, quiero probarlo'}
        </GoButton>
      </div>
    </div>
  )
}

/* ───────── 9 · Cierre ───────── */

/** "2 canchas · Fijo los martes a las 21". */
function summaryParts(draft: LeadDraft): string[] {
  return [courtsLabel(draft), draft.fixed && `Fijo ${fixedLabel(draft.fixed)}`].filter(
    (part): part is string => Boolean(part),
  )
}

/** Link que abre el dueño: la misma experiencia, con sus canchas y su fijo ya cargados. */
function ownerShareHref(draft: LeadDraft): string {
  // Se dibuja solo en el navegador (el servidor siempre dibuja la primera escena).
  const origin = typeof window === 'undefined' ? '' : window.location.origin
  const url = `${origin}/para-complejos/armar${sharedLeadSearch(draft)}`
  return `https://wa.me/?text=${encodeURIComponent(buildOwnerShareMessage(draft, url))}`
}

export function Cierre({
  draft,
  prices,
  onName,
  onRestart,
}: {
  draft: LeadDraft
  prices: readonly number[]
  onName: (name: string | undefined) => void
  onRestart: () => void
}) {
  const [value, setValue] = useState(draft.name ?? '')
  // El storage es input no confiable: solo entra al mensaje un código con formato válido.
  const [referral] = useState(() => referralCodeSchema.safeParse(readStoredReferralCode()).data)
  const name = leadDraftSchema.shape.name.safeParse(value).data
  const message = buildLeadWhatsappMessage({ ...draft, name }, referral)
  const price = priceLabel(draft, prices)
  return (
    <div className="xp-scene">
      <div className="xp-close">
        <div className="xp-summary">
          <h2>Tu complejo ya está armado.</h2>
          <p>{summaryParts(draft).join(' · ')}</p>
          <button type="button" className="xp-link xp-link--restart" onClick={onRestart}>
            Empezar de nuevo
          </button>
        </div>
        <p className="xp-offer">
          <b>30 días gratis.</b> Mandanos una foto del cuaderno y te lo dejamos cargado.
        </p>
        {price && (
          <p className="xp-price">
            {price} <Link href="/precios">Ver precios</Link>
          </p>
        )}
        <div className="xp-msg">
          <small>Tu mensaje, ya escrito</small>
          {message}
        </div>
        <input
          className="xp-input"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onBlur={() => onName(name)}
          placeholder="Nombre del complejo, si querés"
          aria-label="Nombre del complejo, opcional"
          maxLength={100}
          autoComplete="organization"
          enterKeyHint="done"
        />
        <p className="xp-cam">
          <span>Próximamente</span> Los videos que te viven pidiendo, con TurnoGol Cam.
        </p>
      </div>
      <div className="xp-send">
        <a
          className="xp-btn xp-btn--wa"
          href={contactWhatsappUrl(message)}
          onClick={() => track('experiencia_whatsapp', originProps(draft))}
        >
          <WhatsappIcon className="xp-wa-icon" />
          Enviar por WhatsApp
        </a>
        <a
          className="xp-btn"
          href={ownerShareHref(draft)}
          onClick={() => track('experiencia_mandar_dueno', originProps(draft))}
        >
          Mandáselo al dueño
        </a>
        <Link
          href="/register"
          className="xp-link"
          onClick={() => draft.schedule && patchSignupDraft({ schedule: draft.schedule })}
        >
          Prefiero crear mi cuenta solo
        </Link>
      </div>
    </div>
  )
}

/* ───────── Lo que abre el dueño ───────── */

export function Dueno({ draft, onNext }: { draft: LeadDraft; onNext: () => void }) {
  return (
    <div className="xp-scene">
      <div className="xp-show xp-show--center">
        <p className="xp-kicker">Solo para complejos de fútbol</p>
        <h1 className="xp-title">Ya te dejaron el complejo armado.</h1>
        <div className="xp-summary xp-summary--big">
          <h2>
            {summaryParts(draft).map((part, i) => (
              <span key={part}>
                {i > 0 && <br />}
                {part}
              </span>
            ))}
          </h2>
        </div>
      </div>
      <div className="xp-act">
        <Talk state="habla" line="22-faltas-vos">
          Faltás vos. Mirá cómo entra un turno sin que toques nada.
        </Talk>
        <GoButton onClick={onNext}>Mostrame</GoButton>
      </div>
    </div>
  )
}
