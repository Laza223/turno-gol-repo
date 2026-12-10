'use client'

import * as React from 'react'
import { Input, type InputProps } from '@/components/ui/input'

export interface IntegerInputProps extends Omit<
  InputProps,
  'type' | 'value' | 'defaultValue' | 'onChange' | 'min' | 'max'
> {
  /** El número vigente. `null` = todavía no hay uno (el campo está vacío). */
  value: number | null
  /**
   * Avisa cada vez que lo escrito es un número válido, y `null` mientras el campo está vacío o a
   * medio escribir por debajo del mínimo. Al salir del campo, un número menor al mínimo sube al
   * mínimo y un campo vacío vuelve al último número válido, o al mínimo si no había (salvo
   * `allowEmpty`).
   */
  onValueChange: (value: number | null) => void
  min?: number
  max?: number
  /** El campo puede quedar vacío al salir (un dato opcional). Por defecto vuelve al mínimo. */
  allowEmpty?: boolean
}

/** Teclas que un `type="number"` deja escribir y que no existen en un entero sin signo. */
const BLOCKED_KEYS = new Set(['e', 'E', '+', '-', '.', ','])

/**
 * Campo para un entero chico (cantidad de turnos, días, horas, canchas). Lo que se ve mientras se
 * escribe es un texto aparte del número que se informa, y por eso se puede BORRAR para escribir
 * otro: un `onChange={(e) => set(Number(e.target.value))}` a mano convierte el campo vacío en 0
 * (`Number('')`), y entonces el campo salta al mínimo y el "8" que se quería escribir termina siendo
 * "18". Para plata se usa `MoneyInput`; este es para lo que no es plata.
 */
export const IntegerInput = React.forwardRef<HTMLInputElement, IntegerInputProps>(
  function IntegerInput(
    { value, onValueChange, min = 0, max, allowEmpty = false, onBlur, onKeyDown, ...rest },
    ref,
  ) {
    // Lo que se está escribiendo. `null` = nada en edición: el campo muestra el valor vigente.
    const [draft, setDraft] = React.useState<string | null>(null)

    // Si el valor cambia desde afuera (un botón de atajo, un reset) y ya no coincide con lo
    // escrito, se descarta el borrador. Va durante el render y no en un efecto para no pintar un
    // frame con el número viejo.
    const [lastValue, setLastValue] = React.useState(value)
    if (value !== lastValue) {
      setLastValue(value)
      if (draft !== null && parse(draft) !== value) setDraft(null)
    }

    const shown = draft ?? (value == null ? '' : String(value))

    function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
      const raw = e.target.value
      if (raw === '') {
        setDraft('')
        onValueChange(null)
        return
      }
      const n = parse(raw)
      if (n == null) return
      // Un número por encima del tope no puede llegar a ser válido escribiendo más dígitos.
      if (max != null && n > max) {
        setDraft(String(max))
        onValueChange(max)
        return
      }
      setDraft(raw)
      onValueChange(n < min ? null : n)
    }

    function handleBlur(e: React.FocusEvent<HTMLInputElement>) {
      const typed = draft == null ? value : parse(draft)
      setDraft(null)
      if (typed == null) {
        // Vacío al salir: un dato opcional queda vacío; si no, vuelve al último número válido
        // (o al mínimo si todavía no había ninguno).
        if (!allowEmpty && value == null) onValueChange(min)
      } else {
        const next = Math.max(min, typed)
        if (next !== value) onValueChange(next)
      }
      onBlur?.(e)
    }

    return (
      <Input
        {...rest}
        ref={ref}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        step={1}
        value={shown}
        onChange={handleChange}
        onBlur={handleBlur}
        onKeyDown={(e) => {
          if (BLOCKED_KEYS.has(e.key) && !e.ctrlKey && !e.metaKey) e.preventDefault()
          onKeyDown?.(e)
        }}
      />
    )
  },
)

/** "12" → 12; cualquier cosa que no sea un entero sin signo → null. */
function parse(raw: string): number | null {
  if (!/^\d+$/.test(raw.trim())) return null
  return Number(raw)
}
