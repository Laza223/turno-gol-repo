'use client'

import { useCallback, useState } from 'react'

/** Lo que el usuario mandó en el último envío, campo por campo (solo texto). */
export type SubmittedValues = Readonly<Record<string, string>>

/**
 * Devuelve lo tipeado a un `<form action={…}>` cuando la action termina.
 *
 * React 19 resetea el formulario al terminar una action, también cuando el servidor la rechaza:
 * un campo no controlado vuelve a su `defaultValue` y el usuario ve el error con el formulario
 * vacío (o con el dato viejo), sin lo que acababa de escribir. Un grupo de radios con
 * `defaultChecked` vuelve a la opción de arranque, y se reenvía sin que nadie lo note.
 *
 * Se usa así: la action que se le pasa a `useActionState` llama a `keep(formData)` antes de hablar
 * con el servidor, y cada campo lee `defaultValue={submitted?.campo ?? valorDeSiempre}`. React
 * hace el reset ya con el `defaultValue` nuevo, y el campo queda como estaba.
 */
export function useSubmittedValues(): readonly [
  submitted: SubmittedValues | null,
  keep: (formData: FormData) => void,
] {
  const [submitted, setSubmitted] = useState<SubmittedValues | null>(null)
  const keep = useCallback((formData: FormData) => {
    const next: Record<string, string> = {}
    for (const [name, value] of formData.entries()) {
      if (typeof value === 'string') next[name] = value
    }
    setSubmitted(next)
  }, [])
  return [submitted, keep] as const
}
