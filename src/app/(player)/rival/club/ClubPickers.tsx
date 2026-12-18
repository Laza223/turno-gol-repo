'use client'

import { CaretRightIcon } from '@phosphor-icons/react/ssr'
import { useId, useRef, useState } from 'react'
import { CLUB_GRID_NUMBERS, isClubNumber } from '@/modules/rival/club-display'
import {
  CLUB_COLOR_KEYS,
  CLUB_COLOR_LABELS,
  CLUB_COLORS,
  CLUB_PATTERN_LABELS,
  CLUB_PATTERNS,
  CLUB_SHIELD_LABELS,
  CLUB_SHIELDS,
  type ClubColor,
  type ClubLook,
  type ClubPattern,
  type ClubShield,
} from '@/modules/rival/club-visual'
import { StadiumSheet } from '../stadium/StadiumSheet'
import { ClubCrest, ClubKit } from './ClubArt'

/**
 * Las piezas que se eligen al fundar y al cambiar el escudo: número, forma, colores, diseño de la
 * camiseta y complejo local. Botones con `aria-pressed`: un toque elige.
 */

/** La grilla de números: del 1 al 11 y "Otro" (12 a 99). Los tomados, tachados. */
export function NumberPicker({
  value,
  onChange,
  taken,
  label = 'Elegí tu número',
}: {
  value: number | null
  onChange: (n: number | null) => void
  taken: readonly number[]
  label?: string
}) {
  const id = useId()
  const isOther = value !== null && value > 11
  const [other, setOther] = useState(isOther)
  const [raw, setRaw] = useState(isOther ? String(value) : '')
  const otherRef = useRef<HTMLInputElement | null>(null)
  const takenSet = new Set(taken)
  const rawNumber = Number(raw)
  const outOfRange = raw !== '' && (rawNumber < 12 || rawNumber > 99)
  const otherTaken = raw !== '' && !outOfRange && takenSet.has(rawNumber)
  const otherError = outOfRange
    ? 'Con "Otro" va del 12 al 99. Del 1 al 11, elegilo arriba.'
    : otherTaken
      ? `El ${rawNumber} ya lo tiene alguien.`
      : null
  return (
    <div>
      <p className="rs-label" id={id}>
        {label}
      </p>
      <div className="rc-numbers" role="group" aria-labelledby={id}>
        {CLUB_GRID_NUMBERS.map((n) => (
          <button
            key={n}
            type="button"
            disabled={takenSet.has(n)}
            aria-pressed={!other && value === n}
            aria-label={takenSet.has(n) ? `${n}, ya lo tiene alguien` : String(n)}
            onClick={() => {
              setOther(false)
              onChange(n)
            }}
          >
            {n}
          </button>
        ))}
        <button
          type="button"
          className="rc-other"
          aria-pressed={other}
          onClick={() => {
            setOther(true)
            requestAnimationFrame(() => otherRef.current?.focus())
            onChange(isClubNumber(rawNumber) && rawNumber > 11 && !otherTaken ? rawNumber : null)
          }}
        >
          Otro
        </button>
      </div>
      {other ? (
        <div className="rs-field">
          <label htmlFor={`${id}-other`}>Del 12 al 99</label>
          <input
            id={`${id}-other`}
            ref={otherRef}
            className="rs-input rc-other-input"
            inputMode="numeric"
            autoComplete="off"
            maxLength={2}
            value={raw}
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, '').slice(0, 2)
              setRaw(v)
              const n = Number(v)
              onChange(v !== '' && n >= 12 && n <= 99 && !takenSet.has(n) ? n : null)
            }}
            aria-invalid={otherError ? true : undefined}
            aria-describedby={otherError ? `${id}-taken` : undefined}
          />
          {otherError ? (
            <p id={`${id}-taken`} className="rs-error">
              {otherError}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

export function ShieldPicker({
  look,
  onChange,
}: {
  look: ClubLook
  onChange: (s: ClubShield) => void
}) {
  const id = useId()
  return (
    <div className="rs-field">
      <p className="rs-label" id={id}>
        Forma
      </p>
      <div className="rc-picks" role="group" aria-labelledby={id}>
        {CLUB_SHIELDS.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={look.shield === s}
            aria-label={CLUB_SHIELD_LABELS[s]}
            onClick={() => onChange(s)}
          >
            <ClubCrest look={{ ...look, shield: s, initials: '' }} size={40} />
          </button>
        ))}
      </div>
    </div>
  )
}

export function ColorPicker({
  label,
  value,
  other,
  onChange,
}: {
  label: string
  value: ClubColor
  /** El otro color: no se puede repetir. */
  other: ClubColor
  onChange: (c: ClubColor) => void
}) {
  const id = useId()
  return (
    <div className="rs-field">
      <p className="rs-label" id={id}>
        {label}
      </p>
      <div className="rc-picks rc-colors" role="group" aria-labelledby={id}>
        {CLUB_COLOR_KEYS.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={value === c}
            aria-label={
              other === c ? `${CLUB_COLOR_LABELS[c]}, ya es el otro color` : CLUB_COLOR_LABELS[c]
            }
            disabled={other === c}
            onClick={() => onChange(c)}
          >
            <span className="rc-swatch" style={{ background: CLUB_COLORS[c] }} />
          </button>
        ))}
      </div>
    </div>
  )
}

export function PatternPicker({
  look,
  onChange,
}: {
  look: ClubLook
  onChange: (p: ClubPattern) => void
}) {
  const id = useId()
  return (
    <div className="rs-field">
      <p className="rs-label" id={id}>
        Diseño de la camiseta
      </p>
      <div className="rc-picks rc-picks--4" role="group" aria-labelledby={id}>
        {CLUB_PATTERNS.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={look.pattern === p}
            aria-label={CLUB_PATTERN_LABELS[p]}
            onClick={() => onChange(p)}
          >
            <ClubKit look={{ ...look, pattern: p }} size={56} />
          </button>
        ))}
      </div>
    </div>
  )
}

export type HomeTenant = { id: string; name: string; city: string }

/** "¿Dónde son locales?": un botón que abre la lista de complejos. Opcional. */
export function TenantPicker({
  tenants,
  value,
  onChange,
}: {
  tenants: HomeTenant[]
  value: string | null
  onChange: (id: string | null) => void
}) {
  const [open, setOpen] = useState(false)
  const current = tenants.find((t) => t.id === value) ?? null
  return (
    <div className="rs-field">
      <p className="rs-label">¿Dónde son locales?</p>
      <button type="button" className="rc-tenant" onClick={() => setOpen(true)}>
        <span>
          {current ? current.name : 'Elegí el complejo'}
          {current ? <small> · {current.city}</small> : null}
        </span>
        <CaretRightIcon aria-hidden="true" />
      </button>
      <StadiumSheet open={open} onOpenChange={setOpen} title="¿Dónde son locales?">
        <div className="rc-tenant-list">
          {tenants.map((t) => (
            <button
              key={t.id}
              type="button"
              className="rs-menu-item"
              aria-pressed={t.id === value}
              onClick={() => {
                onChange(t.id)
                setOpen(false)
              }}
            >
              {t.name} <small>{t.city}</small>
            </button>
          ))}
          <button
            type="button"
            className="rs-menu-item"
            aria-pressed={value === null}
            onClick={() => {
              onChange(null)
              setOpen(false)
            }}
          >
            Todavía no sabemos
          </button>
        </div>
      </StadiumSheet>
    </div>
  )
}
