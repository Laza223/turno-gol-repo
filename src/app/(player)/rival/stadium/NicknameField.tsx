'use client'

import { useEffect, useId, useRef } from 'react'
import { SheetError } from './sheet-action'

const MAX = 18

/** El campo Apodo con su contador, para el primer ingreso y para editar Tu Carta. */
export function NicknameField({
  value,
  onChange,
  error,
}: {
  value: string
  onChange: (value: string) => void
  error: string | null
}) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  // El botón se deshabilita mientras guarda y pierde el foco: con un error, vuelve al campo.
  useEffect(() => {
    if (error) input.current?.focus()
  }, [error])
  return (
    <div className="rs-field">
      <div className="flex items-baseline justify-between">
        <label htmlFor={id}>Apodo</label>
        <span className="rs-label" aria-hidden="true">
          {value.length}/{MAX}
        </span>
      </div>
      <input
        ref={input}
        id={id}
        className="rs-input"
        value={value}
        maxLength={MAX}
        autoComplete="nickname"
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
      />
      <div id={`${id}-error`}>
        <SheetError error={error} />
      </div>
    </div>
  )
}
