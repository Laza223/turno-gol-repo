import { startTransition } from 'react'
import type { WelcomeAction } from './welcome-card/welcome-copy'

type Failure = { error: string; code?: string }

/**
 * La acción de la tarjeta al sumarse guarda la bienvenida y recién después suma. Si lo segundo
 * falla (tope de pedidos, bloqueo del complejo), el servidor ya no pide la tarjeta: se va con su
 * error adentro. El panel se queda con una copia para mostrarlo junto al botón que queda.
 */
export function reportCardFailure(
  action: WelcomeAction,
  report: (failure: Failure | null) => void,
): WelcomeAction {
  return async (prev, formData) => {
    const res = await action(prev, formData)
    startTransition(() => report(res.success ? null : { error: res.error, code: res.code }))
    return res
  }
}
