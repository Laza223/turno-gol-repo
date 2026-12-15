'use client'

import { useEffect } from 'react'
import { navidadOnInBrowser } from '@/shared/season/navidad'

/**
 * Sostiene `data-season="navidad"` en `<html>` (Navidad 2026, `src/shared/season/navidad.ts`).
 *
 * El script de arranque la pone antes de pintar, pero si la hidratación falla en algún lugar de la
 * página React vuelve a dibujar todo desde la raíz y le saca a `<html>` los atributos que no son
 * suyos: la decoración se veía un instante y desaparecía (pasó en producción el 2026-12-14). Este
 * componente la vuelve a poner después de que React dibuja y si alguien la vuelve a sacar.
 */
export function SeasonGate() {
  useEffect(() => {
    const html = document.documentElement
    const on = navidadOnInBrowser({
      nowMs: Date.now(),
      search: window.location.search,
      cookie: document.cookie,
      webdriver: navigator.webdriver === true,
    })
    if (!on) return
    const apply = () => {
      if (html.getAttribute('data-season') !== 'navidad')
        html.setAttribute('data-season', 'navidad')
    }
    apply()
    const mo = new MutationObserver(apply)
    mo.observe(html, { attributes: true, attributeFilter: ['data-season'] })
    return () => mo.disconnect()
  }, [])
  return null
}
