import Link from 'next/link'
import { fijoHeading, fijoStatusLine } from '@/modules/rival/fijo-display'
import type { FijoListItem } from '@/modules/rival/fijo.types'
import { initialOf } from '@/modules/rival/matchday-display'
import { TeamsSwitch } from '../club/ClubView'
import { RivalLogo } from '../stadium/RivalLogo'

/** Mis Fijos (maqueta 1A). Con uno solo se saltea y abre el grupo (lo hace la página). */
export function FijoListView({
  fijos,
  now,
  canArm,
  myName,
  showClubSwitch = false,
}: {
  fijos: FijoListItem[]
  now: Date
  /** Está en la lista o ya tiene un Fijo: puede armar. */
  canArm: boolean
  myName: string
  /** Ve Mi Club: arriba va el switch Mis Fijos | Mi Club en vez del título. */
  showClubSwitch?: boolean
}) {
  return (
    <main className="rs-screen">
      <header className="rs-top">
        <RivalLogo />
        <Link href="/configuracion" className="rs-avatar" aria-label="Tu cuenta">
          {initialOf(myName)}
        </Link>
      </header>
      {showClubSwitch ? (
        <>
          <TeamsSwitch current="fijos" />
          <h1 className="sr-only">Mis Fijos</h1>
        </>
      ) : (
        <h1 className="rs-h1 rs-title">Mis Fijos</h1>
      )}

      {fijos.length === 0 ? (
        <div className="rs-empty">
          <h2>Todavía no estás en un Fijo</h2>
          <p>
            {canArm
              ? 'Armá el partido y elegí «Un Fijo»: el grupo que juega todas las semanas, con su tabla.'
              : 'Cuando te anotes en una fecha de un Fijo, lo ves acá.'}
          </p>
        </div>
      ) : (
        <ul>
          {fijos.map((f) => {
            const { title, subtitle } = fijoHeading(f)
            const status = fijoStatusLine(f, now)
            return (
              <li key={f.id}>
                <Link href={`/rival/fijos/${f.id}`} className="rs-fijo-card">
                  <span>
                    <b>{title}</b>
                    <small>{subtitle}</small>
                    <em data-pending={status.pending}>{status.text}</em>
                  </span>
                  <i aria-hidden="true">›</i>
                </Link>
              </li>
            )
          })}
        </ul>
      )}

      {canArm && fijos.length > 0 ? (
        <p className="rs-hint">
          ¿Jugás otro día con otro grupo? Armá el partido y elegí «Un Fijo».
        </p>
      ) : null}
      {canArm ? (
        <Link href="/rival/armar" className="rs-ghost mt-4 w-full">
          Armar partido
        </Link>
      ) : null}
    </main>
  )
}
