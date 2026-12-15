'use client'

import { usePathname } from 'next/navigation'

/**
 * La ruta para lo que se dibuja en la home (cabecera, barra de abajo, "Ingresar").
 *
 * La home es ISR y, cuando Vercel la regenera, la dibuja como `/index`; el navegador está en `/`.
 * Con `usePathname()` a secas, servidor y navegador dibujaban distinto: React fallaba la
 * hidratación (#418) y volvía a dibujar la página entera en cada carga. No se ve en `pnpm dev`
 * ni en `pnpm start`, que la dibujan como `/`.
 */
export function usePortalPathname(): string {
  const pathname = usePathname() ?? ''
  return pathname === '/index' ? '/' : pathname
}
