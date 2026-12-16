import Image from 'next/image'
import { contactWhatsappUrl } from '@/lib/contact'
import { buildMetadata } from '@/lib/seo/metadata'
import { LaunchFooter, LaunchHeader, WhatsappCta } from '../pieces'
import './organizadores.css'

// Solo el anuncio (decisión del 2026-12-15): sin funciones, sin fecha y sin indexar.
export const metadata = buildMetadata({
  title: '¿Organizás torneos de fútbol? Próximamente en TurnoGol',
  titleAbsolute: true,
  description: 'Estamos preparando algo para quienes organizan torneos de fútbol. Escribinos.',
  path: '/organizadores',
  noIndex: true,
})

const WHATSAPP_URL = contactWhatsappUrl(
  'Hola, organizo torneos de fútbol y quiero contarles cómo son. ¿Me avisan cuando salga?',
)

const FOOTER_LINKS = [
  { href: '/explorar', label: 'Buscar cancha' },
  { href: '/privacidad', label: 'Privacidad' },
  { href: '/terminos', label: 'Términos' },
]

export default function OrganizadoresPage() {
  return (
    <>
      <main id="main-content">
        <section className="lz-hero org">
          <div className="lz-hero__bg" aria-hidden>
            <Image src="/bg-owner.webp" alt="" fill preload sizes="(width < 900px) 200vw, 100vw" />
          </div>
          <LaunchHeader brand="turnogol" />
          <div className="lz-copy">
            <h1>¿Organizás torneos de fútbol?</h1>
            <p className="lz-lead">Estamos preparando algo para vos.</p>
            <WhatsappCta href={WHATSAPP_URL} note="Escribinos y te avisamos cuando salga.">
              Contanos qué torneo armás
            </WhatsappCta>
          </div>
        </section>
      </main>
      <LaunchFooter brand="turnogol" links={FOOTER_LINKS} />
    </>
  )
}
