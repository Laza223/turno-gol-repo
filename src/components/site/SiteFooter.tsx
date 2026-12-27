import { ArrowRightIcon, ArrowUpIcon } from '@phosphor-icons/react/ssr'
import Link from 'next/link'
import { Logo } from '@/components/ui/logo'
import { ContactChannels } from './ContactChannels'
import { FooterPlayerLinks } from './FooterPlayerLinks'
import styles from './SiteFooter.module.css'

export default function SiteFooter({ business = false }: { business?: boolean } = {}) {
  return (
    <footer className={styles.footer}>
      <div className="mx-auto max-w-[1216px] px-5 md:px-6 lg:px-12">
        <nav aria-label="Pie de página" className={styles.navigation}>
          <div className={styles.brand}>
            <Link href="/" aria-label="TurnoGol, inicio">
              <Logo
                textClassName="text-white text-[2.125rem]"
                accentClassName="text-(--footer-accent)"
              />
            </Link>
            <p className="mt-1 hidden text-[#b6c0cf] lg:block">
              {business ? 'Gestioná tu complejo de fútbol.' : 'Reservá tu cancha de fútbol online.'}
            </p>
          </div>
          <div>
            {business ? (
              <>
                <h2>TurnoGol</h2>
                <ul>
                  <li>
                    <Link href="/para-complejos?empezar=1">Probar 30 días gratis</Link>
                  </li>
                  <li>
                    <Link href="/login">Ingresar</Link>
                  </li>
                  <li>
                    <Link href="/blog">Blog</Link>
                  </li>
                </ul>
              </>
            ) : (
              <>
                <h2>Jugadores</h2>
                <ul>
                  <li>
                    <Link href="/explorar" className="gap-2 font-semibold">
                      Buscar canchas
                      <ArrowRightIcon
                        aria-hidden
                        weight="bold"
                        className="size-4 text-(--footer-accent)"
                      />
                    </Link>
                  </li>
                  <FooterPlayerLinks />
                </ul>
              </>
            )}
          </div>
          <div>
            <h2>Complejos</h2>
            <ul>
              <li>
                <Link href="/para-complejos">Sumá tu complejo</Link>
              </li>
              <li>
                <Link href="/precios">Precios</Link>
              </li>
              {business ? (
                <>
                  <li>
                    <Link href="/cam">TurnoGol Cam</Link>
                  </li>
                  <li>
                    <Link href="/organizadores">Organizo torneos</Link>
                  </li>
                </>
              ) : (
                <li>
                  <Link href="/blog">Blog</Link>
                </li>
              )}
            </ul>
          </div>
          <div className="col-span-full sm:col-span-1">
            <h2>Contacto</h2>
            <ContactChannels showLabels linkClassName="gap-2 sm:gap-3" />
          </div>
        </nav>
        <div className={styles.legal}>
          <span>© {new Date().getFullYear()} TurnoGol</span>
          <div className="flex gap-5 sm:gap-7">
            <Link href="/terminos">Términos</Link>
            <Link href="/privacidad">Privacidad</Link>
          </div>
          <a href="#top" aria-label="Volver arriba" className={styles.backToTop}>
            <span className="hidden sm:inline">Volver arriba</span>
            <span className="grid size-11 place-items-center rounded-full border border-white/25">
              <ArrowUpIcon aria-hidden className="size-5" />
            </span>
          </a>
        </div>
      </div>
    </footer>
  )
}
