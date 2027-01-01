import type { ReactNode } from 'react'
import { signOutAction } from '@/modules/auth/sign-out.action'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { getPortalSession } from '@/modules/players/portal-session'
import { isRivalEnabled, isRivalListMember } from '@/modules/rival/rival.flags'
import { isClubNavMember } from '@/modules/rival/club.service'
import { getRivalWelcomeState } from '@/modules/rival/rival.service'
import PortalShell from '@/components/site/PortalShell'

export default async function PlayerLayout({ children }: { children: ReactNode }) {
  // Sin guard acá: el layout no conoce el pathname del pedido (el middleware no lo expone), así que
  // un redirect desde acá perdería el destino. Cada page.tsx del grupo (`mis-reservas`,
  // `configuracion`, `eliminar-cuenta`; `perfil` redirige a `configuracion`) hace su propio guard
  // con su `next=`; `tests/unit/player-pages-guard.test.ts` lo fija.
  // MEJORA-UX QA: sembrar la sesión del jugador (si la hay; `getPortalSession` da null sin sesión) evita el flash de header anónimo (`PortalShell` la
  // pinta como estado inicial en vez de esperar el round-trip a
  // /api/player/session). `getPortalSession()` reusa `extractAuthUser()`
  // (React.cache: no repite la lectura de auth) y solo agrega la query de
  // `getPlayerHeaderInfo`, ya cacheada por request para el resto del árbol.
  // `favoriteTenantIds` sigue hidratando client-side como siempre — no es lo
  // que este hallazgo señala y no vale la query extra acá.
  //
  // Con la sesión sembrada el provider NO consulta /api/player/session, así que el flag de RIVAL
  // se siembra acá también (si no, la barra inferior perdería "Rival" en estas páginas). Este
  // layout ya es dinámico por las cookies: no cambia nada del cacheo de las rutas públicas.
  const [session, rivalEnabled] = await Promise.all([
    getPortalSession(),
    isRivalEnabled().catch(() => false),
  ])

  // `extractAuthUser` es `React.cache`: no repite la lectura de auth.
  const user = session ? await extractAuthUser().catch(() => null) : null
  const [rivalWelcomed, rivalV2] = await Promise.all([
    session && rivalEnabled
      ? getRivalWelcomeState(session.playerId)
          .then((s) => s?.welcomed === true)
          .catch(() => false)
      : Promise.resolve(false),
    user?.type === 'player' ? isRivalListMember(user.email) : Promise.resolve(false),
  ])
  // De un club sin estar en la lista: "Mi Club" en la barra de siempre.
  const rivalClub = session && !rivalV2 ? await isClubNavMember(session.playerId) : false

  return (
    <PortalShell
      signOutAction={signOutAction}
      initialSession={
        session
          ? {
              session,
              favoriteTenantIds: new Set(),
              staffPanelPath: null,
              rivalEnabled,
              rivalWelcomed,
              rivalV2,
              rivalClub,
            }
          : undefined
      }
    >
      {/* Bordes de campo y foco a 3:1 en todo el grupo, diálogos incluidos (ver globals.css). */}
      <div data-portal-fields className="contents">
        {children}
      </div>
    </PortalShell>
  )
}
