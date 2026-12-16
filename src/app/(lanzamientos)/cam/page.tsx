import Image from 'next/image'
import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import { contactWhatsappUrl } from '@/lib/contact'
import { buildMetadata } from '@/lib/seo/metadata'
import { BrandLogo } from '../BrandLogo'
import { ClipDemo } from '../ClipDemo'
import {
  ClipExample,
  LaunchFooter,
  LaunchHeader,
  PhoneExample,
  PointList,
  WhatsappCta,
} from '../pieces'
import './cam.css'

export const metadata = buildMetadata({
  title: 'TurnoGol Cam, la cámara que graba los partidos de tu complejo de fútbol',
  titleAbsolute: true,
  description:
    'Una cámara fija graba los turnos de tu complejo. Tus jugadores abren un link, miran el partido y se llevan la jugada en el celular. Próximamente.',
  path: '/cam',
  image: '/cam/og-cam.jpg',
})

const WHATSAPP_URL = contactWhatsappUrl(
  'Hola, tengo un complejo y quiero TurnoGol Cam. ¿Me avisan cuando salga?',
)
const NOTE = 'Escribinos y te avisamos cuando salga.'

const FOOTER_LINKS = [
  { href: '/replay', label: 'Cómo lo ve el jugador' },
  { href: '/para-complejos', label: 'TurnoGol para complejos' },
  { href: '/organizadores', label: 'Organizo torneos' },
  { href: '/privacidad', label: 'Privacidad' },
  { href: '/terminos', label: 'Términos' },
]

/**
 * TurnoGol Cam, para el dueño del complejo. Solo promete lo que entra en la primera versión
 * (`docs/producto/turnogol-cam.md`): sin fecha, sin precios y sin decir si hace falta usar TurnoGol.
 */
export default function CamPage() {
  return (
    <>
      <main id="main-content">
        <ClipDemo readyTitle="Así se la lleva tu jugador.">
          <LaunchHeader brand="cam" />
          <div className="lz-copy">
            <h1>Que el gol no quede en la cancha.</h1>
            <p className="lz-lead">
              TurnoGol Cam es una cámara fija que graba los turnos de tu complejo de fútbol. Tus
              jugadores abren un link, miran el partido y se llevan la jugada en el celular.
            </p>
            <WhatsappCta href={WHATSAPP_URL} note={NOTE}>
              Quiero TurnoGol Cam
            </WhatsappCta>
          </div>
        </ClipDemo>
        <Jugadores />
        <LinkDelTurno />
        <Camara />
        <Decidis />
        <Preguntas />
        <Cierre />
      </main>
      <LaunchFooter brand="cam" links={FOOTER_LINKS} />
    </>
  )
}

function Jugadores() {
  return (
    <section className="lz-sec cam-play" aria-labelledby="jugadores">
      <div className="lz-w lz-split">
        <div>
          <h2 id="jugadores" className="lz-h2">
            Así lo viven tus jugadores.
          </h2>
          <PointList
            className="lz-list"
            points={[
              {
                title: 'Miran el partido en su celular',
                text: 'Sin bajar ninguna app y sin crear una cuenta.',
              },
              {
                title: 'Tocan el botón rojo',
                text: 'Cortan cuando quieren, hasta un minuto, con el sonido de la cancha.',
              },
              {
                title: 'Se llevan la jugada',
                text: 'La mandan al grupo o la descargan. Solo ahí entran con Google, una única vez.',
              },
            ]}
          />
          <p className="lz-ex">Imágenes de ejemplo.</p>
        </div>
        <div className="lz-stage">
          <PhoneExample cutting />
          <ClipExample />
        </div>
      </div>
    </section>
  )
}

function LinkDelTurno() {
  return (
    <section className="lz-sec cam-link" aria-labelledby="link">
      <div className="lz-w lz-split">
        <div>
          <h2 id="link" className="lz-h2">
            Cada turno tiene su link.
          </h2>
          <p className="lz-p">
            El jugador no busca complejo, cancha, día ni horario. El link sale del turno que
            cargaste en la grilla y abre directo su partido.
          </p>
          <p className="lz-p">Se lo mandás por WhatsApp desde el turno, o lo pasa uno del grupo.</p>
        </div>
        <div className="cam-chat lz-paint" aria-hidden>
          <div className="cam-turn">
            <b>21:00</b>
            <span>
              Tomás<em>Cancha 1</em>
            </span>
            <span className="cam-send">
              <WhatsappIcon />
              Mandar
            </span>
          </div>
          <div className="cam-msg">
            <div className="cam-msg__th">
              <Image src="/cam/jugada.webp" alt="" fill sizes="(width < 900px) 80vw, 470px" />
              <BrandLogo brand="replay" className="lz-mark" decorative />
            </div>
            <p>Tomás, acá está el partido de las 21.</p>
            <p>turnogol.app/replay</p>
          </div>
        </div>
      </div>
    </section>
  )
}

function Camara() {
  return (
    <section className="lz-sec cam-cam" aria-labelledby="camara">
      <div className="lz-w">
        <Image
          src="/cam/camara.webp"
          alt="Cámara de exterior colgada de un poste"
          width={2000}
          height={1600}
          sizes="(width < 900px) 640px, 1180px"
          className="cam-photo"
        />
        <div className="cam-cam__t">
          <h2 id="camara" className="lz-h2">
            En tu complejo queda solo la cámara.
          </h2>
          <PointList
            className="lz-three"
            points={[
              {
                title: 'Se cuelga en una esquina, en altura',
                text: 'Una cancha de 5 lleva una cámara. Una de 7 puede necesitar dos.',
              },
              {
                title: 'Se enchufa y se conecta al wifi',
                text: 'Sin computadora y sin otro aparato en el mostrador.',
              },
              {
                title: 'La instala un electricista',
                text: 'Puede ser el tuyo. Si necesitás uno, te pasamos un contacto. Cobra aparte.',
              },
            ]}
          />
          <p className="cam-req">
            <b>Qué internet hace falta.</b> Cada cámara necesita 2 Mbps de subida como mínimo.
            Recomendamos 4.
          </p>
        </div>
      </div>
    </section>
  )
}

function Decidis() {
  return (
    <section className="lz-sec cam-dec" aria-labelledby="decidis">
      <div className="lz-w lz-split">
        <div>
          <h2 id="decidis" className="lz-h2">
            Vos decidís qué se graba.
          </h2>
          <PointList
            className="lz-list"
            points={[
              {
                title: 'Todos saben que se graba',
                text: 'Un cartel en la cancha lo avisa, con imagen y sonido.',
              },
              {
                title: 'Las escuelitas arrancan sin grabar',
                text: 'Esos turnos vienen en “No grabar” y la cámara no guarda nada.',
              },
              {
                title: 'El video se borra a los 7 días',
                text: 'No aparece en Google y cualquiera puede pedir que lo bajen antes.',
              },
            ]}
          />
        </div>
        <div className="cam-turns" aria-hidden>
          <div className="cam-ctl lz-paint">
            <p>
              19:00, escuelita<em>Cancha 2. La cámara no guarda este turno.</em>
            </p>
            <div>
              No grabar este turno
              <span className="cam-sw" />
            </div>
          </div>
          <div className="cam-ctl lz-paint">
            <p>
              21:00, Tomás<em>Cancha 1. El video está listo.</em>
            </p>
            <div>Ver el video</div>
            <div>Mandar el link por WhatsApp</div>
            <div className="cam-ctl__bad">Borrar el video</div>
          </div>
        </div>
      </div>
    </section>
  )
}

const FAQ = [
  { q: '¿Cuánto sale?', a: 'Todavía no está a la venta. Escribinos y te contamos.' },
  {
    q: '¿Y si se corta internet?',
    a: 'Ese rato no queda grabado. Lo vas a ver en tu panel, en el estado de la cámara.',
  },
  {
    q: '¿Se puede descargar el partido entero?',
    a: 'No. El partido se mira con el link durante 7 días y se descargan jugadas de hasta un minuto.',
  },
]

function Preguntas() {
  return (
    <section className="lz-sec cam-faq" aria-labelledby="preguntas">
      <div className="lz-w lz-split">
        <h2 id="preguntas" className="lz-h2">
          Lo que te vas a preguntar.
        </h2>
        <ul className="lz-faq">
          {FAQ.map(({ q, a }) => (
            <li key={q}>
              <h3>{q}</h3>
              <p>{a}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

function Cierre() {
  return (
    <section className="lz-sec cam-end" aria-labelledby="cierre">
      <Image src="/bg-owner.webp" alt="" fill sizes="100vw" className="cam-end__bg" />
      <div className="lz-w">
        <h2 id="cierre" className="lz-h2">
          El próximo golazo, que quede grabado.
        </h2>
        <WhatsappCta href={WHATSAPP_URL} note={NOTE}>
          Quiero TurnoGol Cam
        </WhatsappCta>
      </div>
    </section>
  )
}
