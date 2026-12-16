import Image from 'next/image'
import Link from 'next/link'
import { absoluteUrl, buildMetadata } from '@/lib/seo/metadata'
import { ClipDemo } from '../ClipDemo'
import {
  ClipExample,
  LaunchFooter,
  LaunchHeader,
  PhoneExample,
  PointList,
  WhatsappCta,
} from '../pieces'
import './replay.css'

// Sin indexar hasta que haya un complejo grabando: hoy solo se llega desde `/cam` o por un link.
export const metadata = buildMetadata({
  title: 'TurnoGol Replay, volvé a ver tu partido y llevate la jugada',
  titleAbsolute: true,
  description:
    'Abrís el link de tu turno, mirás el partido en el celular y te llevás tu jugada. Próximamente en las canchas.',
  path: '/replay',
  image: '/cam/og-replay.jpg',
  noIndex: true,
})

/** Sin número: WhatsApp pide a quién mandárselo, y el jugador elige el chat de su complejo. */
const SHARE_URL = `https://wa.me/?text=${encodeURIComponent(
  `Hola, ¿van a poner TurnoGol Replay en las canchas? Graba el turno y cada uno se lleva su jugada.\n${absoluteUrl('/replay')}`,
)}`

const FOOTER_LINKS = [
  { href: '/explorar', label: 'Reservar cancha' },
  { href: '/privacidad', label: 'Privacidad' },
  { href: '/terminos', label: 'Términos' },
]

/**
 * TurnoGol Replay, para el jugador. El jugador nunca lee el nombre que compra el complejo: lo cuida
 * la story de esta página. Deja lista la dirección de los links de partido (`/replay/<código>`).
 */
export default function ReplayPage() {
  return (
    <>
      <main id="main-content" className="rp">
        <ClipDemo readyTitle="Esta es tu jugada.">
          <LaunchHeader brand="replay" />
          <div className="lz-copy">
            <h1>Hay goles que merecen verse más de una vez.</h1>
            <p className="lz-lead">
              Abrís el link de tu turno, mirás el partido y te llevás tu jugada.
            </p>
            <WhatsappCta href={SHARE_URL} note="Te abrimos WhatsApp con el mensaje escrito.">
              Pedilo en tu complejo
            </WhatsappCta>
          </div>
        </ClipDemo>

        <section className="rp-beat">
          <div className="lz-w">
            <div>
              <h2>Jugá.</h2>
              <p className="lz-p">
                Vos jugá tranquilo. La cancha graba tu turno, con imagen y sonido.
              </p>
            </div>
            <div className="rp-pic">
              <Image src="/bg-hero-2.webp" alt="" fill sizes="(width < 900px) 92vw, 600px" />
            </div>
          </div>
        </section>
        <section className="rp-beat">
          <div className="lz-w">
            <div>
              <h2>Reviví.</h2>
              <p className="lz-p">
                El partido está en el link de tu turno. Lo abrís en el celular, sin bajar nada, y lo
                mirás las veces que quieras durante 7 días.
              </p>
            </div>
            <PhoneExample />
          </div>
        </section>
        <section className="rp-beat">
          <div className="lz-w">
            <div>
              <h2>Compartí.</h2>
              <p className="lz-p">
                Botón rojo para empezar, botón rojo para cortar. La jugada sale lista para el grupo.
              </p>
            </div>
            <ClipExample />
          </div>
        </section>

        <section className="lz-sec" aria-labelledby="simple">
          <div className="lz-w">
            <h2 id="simple" className="lz-h2">
              Simple para todo el equipo.
            </h2>
            <PointList
              className="lz-list rp-facts"
              points={[
                {
                  title: 'Mirar es libre',
                  text: 'El que tiene el link, mira. Para descargar o compartir una jugada entrás con Google, una sola vez.',
                },
                {
                  title: 'Solo con el link',
                  text: 'El partido no aparece en Google ni en ninguna lista.',
                },
                {
                  title: '¿No querés salir?',
                  text: 'En la página del partido podés pedir que lo bajen.',
                },
              ]}
            />
            <p className="lz-ex">Imágenes de ejemplo.</p>
          </div>
        </section>

        <section className="rp-ask" aria-labelledby="pedilo">
          <div className="lz-w">
            <div className="lz-paint">
              <div>
                <h2 id="pedilo" className="lz-h2">
                  ¿Todavía no está en tu cancha?
                </h2>
                <p className="lz-p">Mandale el mensaje al complejo donde jugás.</p>
                <p className="lz-small">
                  ¿Tenés un complejo? <Link href="/cam">Llevalo a tus canchas</Link>
                </p>
              </div>
              <WhatsappCta href={SHARE_URL}>Pedilo en tu complejo</WhatsappCta>
            </div>
          </div>
        </section>
      </main>
      <LaunchFooter brand="replay" links={FOOTER_LINKS} />
    </>
  )
}
