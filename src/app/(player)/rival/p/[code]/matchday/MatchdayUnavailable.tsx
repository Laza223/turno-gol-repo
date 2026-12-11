import Link from 'next/link'
import { StadiumRoot } from '../../../stadium/StadiumRoot'

/**
 * Un link de partido de RIVAL Fase 1 que no se puede mostrar: no existe, el complejo no está
 * visible o el modelo nuevo está apagado. No dice cuál de los tres (no filtra nada).
 */
export function MatchdayUnavailable({ fontClassName }: { fontClassName?: string }) {
  return (
    <StadiumRoot fontClassName={fontClassName}>
      <main className="rs-screen">
        <header className="rs-top">
          <span className="rs-brand">
            RIVAL<small>powered by TurnoGol</small>
          </span>
        </header>
        <h1 className="rs-h1 mt-6">Este partido no está disponible</h1>
        <p className="rs-when">
          Puede que el link esté incompleto o que el partido ya no exista. Pedile el link de nuevo a
          quien lo armó.
        </p>
        <Link href="/" className="rs-ghost mt-6 w-full">
          Ir al inicio
        </Link>
      </main>
    </StadiumRoot>
  )
}
