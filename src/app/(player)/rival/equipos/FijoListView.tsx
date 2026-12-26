import Link from 'next/link'
import { fijoHeading, fijoStatusLine } from '@/modules/rival/fijo-display'
import type { FijoListItem } from '@/modules/rival/fijo.types'
import { TeamsSwitch } from '../club/ClubView'
import { ProfileAvatar } from '../stadium/ProfileAvatar'
import { RivalLogo } from '../stadium/RivalLogo'

/** Mis Fijos (maqueta 1A). Con uno solo se saltea y abre el grupo (lo hace la página). */
export function FijoListView({
  fijos,
  now,
  canArm,
  myName,
  showClubSwitch = false,
  justLeft = false,
}: {
  fijos: FijoListItem[]
  now: Date
  /** Está en la lista o ya tiene un Fijo: puede armar. */
  canArm: boolean
  myName: string
  /** Ve Mi Club: arriba va el switch Mis Fijos | Mi Club en vez del título. */
  showClubSwitch?: boolean
  /** Vuelve de "Salir del grupo". */
  justLeft?: boolean
}) {
  return (
    <main className="rs-screen">
      <header className="rs-top">
        <RivalLogo />
        <ProfileAvatar name={myName} />
      </header>
      {showClubSwitch ? (
        <>
          <TeamsSwitch current="fijos" />
          <h1 className="sr-only">Mis Fijos</h1>
        </>
      ) : (
        <h1 className="rs-h1 rs-title">Mis Fijos</h1>
      )}

      {justLeft ? (
        <p role="status" className="rs-note">
          Listo, saliste del grupo.
        </p>
      ) : null}

      {fijos.length === 0 ? (
        <div className="rs-empty">
          <h2>Todavía no estás en un Fijo</h2>
          <p>
            {canArm
              ? 'Un Fijo es el grupo que juega todas las semanas y tiene su tabla.'
              : 'Un Fijo es el grupo que juega todas las semanas y tiene su tabla. Entrás cuando tocás «Voy» en un partido de ellos.'}
          </p>
          {canArm ? null : (
            <Link href="/rival" className="rs-cta">
              Ver partidos
            </Link>
          )}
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
        <p className="rs-hint">¿Jugás otro día con otro grupo?</p>
      ) : null}
      {canArm ? (
        <Link href="/rival/armar?fijo=nuevo" className="rs-ghost mt-4 w-full">
          Armar un Fijo nuevo
        </Link>
      ) : null}
    </main>
  )
}
