'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { initialOf } from '@/modules/rival/matchday-display'
import type { BlockedPerson } from '@/modules/rival/safety.types'
import type { UnblockPersonAction } from '../../safety-actions'
import { SheetError, useSheetAction } from '../../stadium/sheet-action'

/** "Personas bloqueadas" (maqueta 2E). */
export function BlockedView({
  people,
  unblockAction,
}: {
  people: BlockedPerson[]
  unblockAction: UnblockPersonAction
}) {
  const router = useRouter()
  const act = useSheetAction()

  return (
    <main className="rs-screen">
      <header className="rs-top">
        <Link href="/rival/perfil" className="rs-icon-btn" aria-label="Volver">
          <span aria-hidden="true">←</span>
        </Link>
      </header>
      <h1 className="rs-h1">Personas bloqueadas</h1>
      <p className="rs-when">Esta lista la ves solo vos.</p>

      <SheetError error={act.error} />
      {people.length === 0 ? (
        <p className="rs-note">No tenés a nadie bloqueado.</p>
      ) : (
        <ul>
          {people.map((p) => (
            <li key={p.blockId} className="rs-member">
              <span className="rs-avatar" aria-hidden="true">
                {initialOf(p.nickname)}
              </span>
              <b>{p.nickname}</b>
              <button
                type="button"
                className="rs-ghost"
                aria-label={`Desbloquear a ${p.nickname}`}
                disabled={act.pending}
                onClick={() =>
                  act.run(
                    () => unblockAction(p.blockId),
                    () => router.refresh(),
                  )
                }
              >
                Desbloquear
              </button>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
