'use client'

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { PortalSession } from '@/modules/players/portal-session'

export type PortalSessionContextValue = {
  /** null mientras hidrata o si no hay jugador logueado (anónimo/staff). */
  session: PortalSession | null
  /** Complejos favoritos del jugador (vacío para anónimos). */
  favoriteTenantIds: ReadonlySet<string>
  /**
   * Ruta al panel cuando la sesión es de un COMPLEJO (staff o superadmin).
   * null para anónimo, para jugador y mientras hidrata. Es solo una ruta: no
   * viaja email, ni nombre, ni id de complejo.
   */
  staffPanelPath: string | null
  /** Flag global de RIVAL. `false` mientras hidrata: el HTML estático nunca lo muestra. */
  rivalEnabled: boolean
  /** El jugador ya aceptó la bienvenida de RIVAL (versión vigente): el nav lo manda directo al tablón. */
  rivalWelcomed: boolean
  /** Jugador en la lista de RIVAL: ve Hoy y la barra de 4 pestañas. `false` para todos los demás. */
  rivalV2: boolean
  /** De un club sin estar en la lista (con el modelo nuevo prendido): "Mi Club" en la barra. */
  rivalClub: boolean
}

/** Semilla del provider (Storybook, tests, layout del jugador): los campos de RIVAL caen en `false`. */
export type PortalSessionSeed = Omit<
  PortalSessionContextValue,
  'rivalEnabled' | 'rivalWelcomed' | 'rivalV2' | 'rivalClub'
> & {
  rivalEnabled?: boolean
  rivalWelcomed?: boolean
  rivalV2?: boolean
  rivalClub?: boolean
}

const EMPTY_FAVORITES: ReadonlySet<string> = new Set()

// Default sin provider (p. ej. componentes fuera del portal): anónimo estable.
const PortalSessionContext = createContext<PortalSessionContextValue>({
  session: null,
  favoriteTenantIds: EMPTY_FAVORITES,
  staffPanelPath: null,
  rivalEnabled: false,
  rivalWelcomed: false,
  rivalV2: false,
  rivalClub: false,
})

type SessionPayload = {
  data?: {
    session?: PortalSession | null
    favoriteTenantIds?: string[]
    staffPanelPath?: string | null
    rivalEnabled?: boolean
    rivalWelcomed?: boolean
    rivalV2?: boolean
    rivalClub?: boolean
  }
}

const SESSION_FETCH_TIMEOUT_MS = 8_000

const ANON_SESSION: PortalSessionContextValue = {
  session: null,
  favoriteTenantIds: EMPTY_FAVORITES,
  staffPanelPath: null,
  rivalEnabled: false,
  rivalWelcomed: false,
  rivalV2: false,
  rivalClub: false,
}

let cachedSessionValue: PortalSessionContextValue | null = null

type InFlightSessionFetch = {
  promise: Promise<PortalSessionContextValue>
  controller: AbortController
  subscribers: number
}
let inFlightFetch: InFlightSessionFetch | null = null

function isSameFavorites(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a === b) return true
  if (a.size !== b.size) return false
  for (const id of a) {
    if (!b.has(id)) return false
  }
  return true
}

function isSameSession(a: PortalSession | null, b: PortalSession | null): boolean {
  if (a === b) return true
  if (!a || !b) return false
  return (
    a.playerId === b.playerId &&
    a.firstName === b.firstName &&
    a.lastName === b.lastName &&
    a.avatarUrl === b.avatarUrl &&
    a.email === b.email
  )
}

function isSameSessionValue(a: PortalSessionContextValue, b: PortalSessionContextValue): boolean {
  return (
    a === b ||
    (isSameSession(a.session, b.session) &&
      a.staffPanelPath === b.staffPanelPath &&
      a.rivalEnabled === b.rivalEnabled &&
      a.rivalWelcomed === b.rivalWelcomed &&
      a.rivalV2 === b.rivalV2 &&
      a.rivalClub === b.rivalClub &&
      isSameFavorites(a.favoriteTenantIds, b.favoriteTenantIds))
  )
}

function acquireSessionFetch(): InFlightSessionFetch {
  if (inFlightFetch) {
    inFlightFetch.subscribers += 1
    return inFlightFetch
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), SESSION_FETCH_TIMEOUT_MS)
  const promise = fetch('/api/player/session', {
    cache: 'no-store',
    signal: controller.signal,
  })
    .then(async (res): Promise<PortalSessionContextValue> => {
      if (!res.ok) return ANON_SESSION
      const json = (await res.json()) as SessionPayload
      return {
        session: json.data?.session ?? null,
        favoriteTenantIds: new Set(json.data?.favoriteTenantIds ?? []),
        staffPanelPath: json.data?.staffPanelPath ?? null,
        rivalEnabled: json.data?.rivalEnabled === true,
        rivalWelcomed: json.data?.rivalWelcomed === true,
        rivalV2: json.data?.rivalV2 === true,
        rivalClub: json.data?.rivalClub === true,
      }
    })
    .catch((): PortalSessionContextValue => ANON_SESSION)
    .finally(() => {
      clearTimeout(timer)
      if (inFlightFetch === flight) inFlightFetch = null
    })
  const flight: InFlightSessionFetch = { promise, controller, subscribers: 1 }
  inFlightFetch = flight
  return flight
}

/**
 * Hidrata la sesión del jugador client-side. El shell del portal renderiza el
 * estado anónimo en el HTML (lo que habilita ISR/estático en las rutas
 * públicas: nada del árbol server lee cookies) y, tras montar, consulta
 * GET /api/player/session; si hay jugador logueado aparecen avatar, bottom-nav
 * y favoritos. Fail-open: cualquier error deja el portal en modo anónimo.
 */
export function PortalSessionProvider({
  children,
  initialValue,
}: {
  children: ReactNode
  /** Storybook/tests: siembra el estado y corta el fetch a /api/player/session. */
  initialValue?: PortalSessionSeed
}) {
  const [value, setValue] = useState<PortalSessionContextValue>(() => {
    return (
      (initialValue && {
        ...initialValue,
        rivalEnabled: initialValue.rivalEnabled ?? false,
        rivalWelcomed: initialValue.rivalWelcomed ?? false,
        rivalV2: initialValue.rivalV2 ?? false,
        rivalClub: initialValue.rivalClub ?? false,
      }) ??
      cachedSessionValue ??
      ANON_SESSION
    )
  })

  useEffect(() => {
    if (initialValue) {
      // Quien ya viene sembrado con sesión desde `(player)/layout.tsx` evita el parpadeo a
      // anónimo al pasar a rutas públicas mientras se revalida la sesión.
      if (initialValue.session) cachedSessionValue = value
      return
    }
    let active = true
    const flight = acquireSessionFetch()
    void flight.promise.then((next) => {
      if (!active) return
      cachedSessionValue = next
      setValue((prev) => (isSameSessionValue(prev, next) ? prev : next))
    })
    return () => {
      active = false
      flight.subscribers -= 1
      if (flight.subscribers <= 0 && inFlightFetch === flight) {
        flight.controller.abort()
        inFlightFetch = null
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initialValue es un seed de una sola vez (Storybook/tests), no debe re-disparar el fetch si el caller pasa un objeto nuevo por render.
  }, [])

  // La semilla entra una sola vez al estado, pero `rivalWelcomed` cambia en plena sesión: aceptar la
  // bienvenida revalida el layout del jugador, que vuelve a sembrar sin remontar el provider. Con
  // semilla no hay fetch, así que la semilla de este render es la verdad.
  const seededWelcomed = initialValue?.rivalWelcomed
  const current = useMemo(
    () =>
      seededWelcomed === undefined || seededWelcomed === value.rivalWelcomed
        ? value
        : { ...value, rivalWelcomed: seededWelcomed },
    [value, seededWelcomed],
  )

  return <PortalSessionContext.Provider value={current}>{children}</PortalSessionContext.Provider>
}

export function usePortalSession(): PortalSessionContextValue {
  return useContext(PortalSessionContext)
}
