'use client'

import { ThemeProvider as NextThemeProvider, useTheme } from 'next-themes'
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react'
import { useMediaQuery } from '@/hooks/use-client-value'

type SystemTheme = 'light' | 'dark' | undefined
const ThemeOverride = createContext<Dispatch<SetStateAction<SystemTheme>> | null>(null)

/** Un visitante en el celu sigue al sistema sin pisar la elección guardada en Cuenta. */
export function useMobileGuestTheme(guest: boolean) {
  const setOverride = useContext(ThemeOverride)
  const { theme, systemTheme } = useTheme()
  const mobile = useMediaQuery('(width < 48rem)', false)
  useEffect(() => {
    if (!setOverride || !mobile || !guest || !theme || theme === 'system') return
    setOverride((prev) => (prev === systemTheme ? prev : systemTheme))
    return () => setOverride((prev) => (prev === undefined ? prev : undefined))
  }, [guest, mobile, theme, systemTheme, setOverride])
}

/**
 * Proveedor de tema (Sistema/Claro/Oscuro). Pone/saca la clase `.dark` en
 * <html>. Default = system: primera visita sigue la preferencia del SO.
 * Las páginas always-dark se blindan con su propio wrapper `.dark` de layout,
 * así quedan oscuras sin importar este tema.
 */
export default function ThemeProvider({ children }: { children: ReactNode }) {
  const [override, setOverride] = useState<SystemTheme>()
  return (
    <NextThemeProvider
      forcedTheme={override}
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      <ThemeOverride.Provider value={setOverride}>{children}</ThemeOverride.Provider>
    </NextThemeProvider>
  )
}
