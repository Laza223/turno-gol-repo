import Link from 'next/link'
import { suspensionReasonText, suspensionTitle } from '@/modules/rival/suspension-copy'
import type { Suspension } from '@/modules/rival/suspension.types'

const BUTTON =
  'inline-flex min-h-11 items-center rounded-xl border border-white/30 px-4 font-semibold'

/** Arriba de toda pantalla de RIVAL mientras dura la suspensión: hasta cuándo, por qué y a quién escribir. */
export function SuspensionNotice({ suspension }: { suspension: Suspension }) {
  return (
    <aside
      aria-label="Suspensión en RIVAL"
      className="border-b border-[#f2c21a]/50 bg-[#1b1f2a] px-5 py-4 text-[15px] leading-relaxed text-white"
    >
      <div className="mx-auto max-w-[720px] space-y-1">
        <p className="font-semibold">{suspensionTitle(suspension)}</p>
        <p>
          {suspensionReasonText(suspension)} No podés armar, sumarte ni publicar. Sí podés bajarte
          de un partido o cancelarlo, y tus reservas no cambian.
        </p>
        <p>Si creés que es un error, escribinos a privacidad@turnogol.app.</p>
        <p className="flex flex-wrap gap-2 pt-1">
          <a href="mailto:privacidad@turnogol.app" className={BUTTON}>
            Escribinos
          </a>
          <Link href="/rival/reglas" className={BUTTON}>
            Ver las reglas
          </Link>
        </p>
      </div>
    </aside>
  )
}
