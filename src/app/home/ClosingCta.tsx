import Link from 'next/link'
import { ArrowRightIcon } from '@phosphor-icons/react/ssr'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { Foto } from './Escena'

/**
 * El cierre para complejos de la home (`home.html`, `.cta`): el mismo barrio, con una cancha
 * apagada que es la del que todavía no está. Lleva a /para-complejos.
 */
export function ClosingCta() {
  return (
    <section className="home-cierre" aria-labelledby="cierre-title">
      <div className="home-cierre__in">
        <div
          className="home-escena home-escena--cierre"
          role="img"
          aria-label="Dibujo del barrio con las canchas encendidas y una apagada"
        >
          <Foto base="cierre-noche" width={624} height={620} className="hidden dark:block" />
          <Foto base="cierre-dia" width={624} height={620} className="dark:hidden" />
          <span className="home-escena__velo" aria-hidden />
          <span className="home-apagada" aria-hidden>
            ¿Y tu cancha?
          </span>
        </div>
        <div className="home-wrap home-cierre__txt home-reveal">
          <h2 id="cierre-title" className="home-h2">
            Tus jugadores reservan solos. <span>Tu noche se ordena sola.</span>
          </h2>
          <p className="home-lead2">
            Agenda, cobros y caja del complejo en el mismo lugar donde te encuentran. Probalo 30
            días gratis.
          </p>
          <Link
            href="/para-complejos"
            className={cn(
              buttonVariants({ variant: 'pill', size: 'pill' }),
              'group mt-7 text-center leading-tight text-balance whitespace-normal',
            )}
          >
            Ver TurnoGol para complejos
            <ArrowRightIcon
              className="size-4.5 shrink-0 transition-transform duration-(--dur-2) group-hover:translate-x-[3px]"
              aria-hidden
            />
          </Link>
        </div>
      </div>
    </section>
  )
}
