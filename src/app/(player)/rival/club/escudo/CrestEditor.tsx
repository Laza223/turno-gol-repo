'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { clubDayMonth } from '@/modules/rival/club-display'
import type { MyClub } from '@/modules/rival/club.types'
import type { ClubLook } from '@/modules/rival/club-visual'
import type { SetClubVisualAction } from '../../club-actions'
import { SheetError, useSheetAction } from '../../stadium/sheet-action'
import { ClubCrest, ClubKit } from '../ClubArt'
import {
  ColorPicker,
  PatternPicker,
  ShieldPicker,
  TenantPicker,
  type HomeTenant,
} from '../ClubPickers'

/** Escudo y camiseta del club: libre en formación; ya oficial, una vez cada 30 días. */
export function CrestEditor({
  club,
  tenants,
  now,
  saveAction,
}: {
  club: MyClub
  tenants: HomeTenant[]
  now: Date
  saveAction: SetClubVisualAction
}) {
  const router = useRouter()
  const [look, setLook] = useState<ClubLook>(club.look)
  const [home, setHome] = useState<string | null>(club.homeTenantId)
  const { error, pending, run } = useSheetAction()
  const locked = club.visualChangeFrom !== null && club.visualChangeFrom > now
  const unchanged =
    look.shield === club.look.shield &&
    look.pattern === club.look.pattern &&
    look.colorA === club.look.colorA &&
    look.colorB === club.look.colorB &&
    home === club.homeTenantId

  return (
    <main className="rs-screen">
      <header className="rs-top">
        <Link href="/rival/club" className="rs-icon-btn" aria-label="Volver">
          <span aria-hidden="true">←</span>
        </Link>
      </header>
      <h1 className="rs-h1 rs-title">Escudo y camiseta</h1>
      <div className="rc-preview">
        <ClubCrest look={look} size={150} className="rc-glow" />
        <ClubKit look={look} number={club.myNumber} size={130} className="rc-glow" />
      </div>
      {locked && club.visualChangeFrom ? (
        <p className="rs-hint">
          Lo podés volver a cambiar desde el {clubDayMonth(club.visualChangeFrom)}.
        </p>
      ) : (
        <>
          <ShieldPicker look={look} onChange={(shield) => setLook((l) => ({ ...l, shield }))} />
          <ColorPicker
            label="Color principal"
            value={look.colorA}
            other={look.colorB}
            onChange={(colorA) => setLook((l) => ({ ...l, colorA }))}
          />
          <ColorPicker
            label="Segundo color"
            value={look.colorB}
            other={look.colorA}
            onChange={(colorB) => setLook((l) => ({ ...l, colorB }))}
          />
          <PatternPicker look={look} onChange={(pattern) => setLook((l) => ({ ...l, pattern }))} />
          <TenantPicker tenants={tenants} value={home} onChange={setHome} />
          <p className="rs-hint">
            {club.state === 'forming'
              ? 'Mientras el club está en formación lo cambiás cuando quieras. Ya oficial, una vez cada 30 días.'
              : 'Ya oficial, se cambia una vez cada 30 días. Cuenta todo junto: el escudo, la camiseta y el complejo.'}
          </p>
          <SheetError error={error} />
          <div className="rs-dock">
            <button
              type="button"
              className="rs-cta"
              disabled={pending || unchanged}
              aria-busy={pending}
              onClick={() =>
                run(
                  () => saveAction(club.id, { ...look, homeTenantId: home }),
                  () => {
                    router.push('/rival/club')
                    router.refresh()
                  },
                )
              }
            >
              {pending ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </>
      )}
    </main>
  )
}
