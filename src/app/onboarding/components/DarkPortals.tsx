'use client'

import { useEffect } from 'react'

/**
 * El alta es siempre oscura, pero lo que Radix abre en un portal (los menús de hora,
 * el selector de país del celular) se monta en `<body>`, fuera del marco `.dark`: con
 * el tema del sistema en claro salía un menú blanco sobre la pantalla negra. Mientras el
 * marco está montado, `<body>` lleva `dark dark-surface`, así los portales resuelven los
 * tokens y las variantes `dark:` igual que el marco. Al salir del alta se saca.
 */
export function DarkPortals() {
  useEffect(() => {
    const { classList } = document.body
    const hadDark = classList.contains('dark')
    const hadSurface = classList.contains('dark-surface')
    classList.add('dark', 'dark-surface')
    return () => {
      if (!hadDark) classList.remove('dark')
      if (!hadSurface) classList.remove('dark-surface')
    }
  }, [])
  return null
}
