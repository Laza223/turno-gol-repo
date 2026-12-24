import type { ReactNode } from 'react'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { isRivalEnabled } from '@/modules/rival/rival.flags'
import { getMySuspension } from '@/modules/rival/suspension.service'
import { SuspensionNotice } from './SuspensionNotice'

/**
 * Lo único que suma a las pantallas de RIVAL es el cartel de suspensión. Se espera acá, sin
 * `<Suspense>`: con uno, el `notFound()` de las páginas quedaría en 200 (ver `rival/page.tsx`).
 */
export default async function RivalLayout({ children }: { children: ReactNode }) {
  const user = await extractAuthUser().catch(() => null)
  const suspension =
    user?.type === 'player' && (await isRivalEnabled().catch(() => false))
      ? await getMySuspension(user.playerId)
      : null
  return (
    <>
      {suspension ? <SuspensionNotice suspension={suspension} /> : null}
      {children}
    </>
  )
}
