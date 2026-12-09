import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'

/**
 * La tarjeta de bienvenida y los botones de sumarse se tocan abajo (al final de una pantalla larga
 * o en la barra fija) y se van cuando la pantalla cambia. El navegador conserva el scroll: quedaba
 * a la vista el pie, con la confirmación o el paso que sigue arriba.
 *
 * Devuelve `leave()`, para llamar al enviar o cerrar: si lo que usa el hook se desmonta, la página
 * sube. No sube en dos casos:
 * - `failure` (el error que devolvió el envío) llegó a pintarse: todo sigue en pantalla. El efecto
 *   no corre si la misma respuesta se lleva lo que usa el hook, y ahí sí sube.
 * - La URL ya es otra: el jugador se fue ("Atrás") con el envío en curso y el scroll es de esa página.
 */
export function useTopOnLeave(failure: object | null) {
  const leftFrom = useRef<string | null>(null)

  useLayoutEffect(
    () => () => {
      if (leftFrom.current === window.location.pathname) {
        window.scrollTo({ top: 0, behavior: 'instant' })
      }
    },
    [],
  )

  useEffect(() => {
    if (failure) leftFrom.current = null
  }, [failure])

  return useCallback(() => {
    leftFrom.current = window.location.pathname
  }, [])
}
