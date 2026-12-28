import Image from 'next/image'
import Reveal from '@/components/site/Reveal'
import { ExampleTag } from './ExampleTag'
import { OwnerAudios } from './OwnerAudios'
import tally from './cal/nueve.webp'
import playMobile from './cal/medio-celular.webp'
import playDesktop from './cal/medio-compu.webp'

type Aviso = { hora: string; de: string; texto: string; tono?: 'perdido' | 'reservado' }

function Avisos({ avisos }: { avisos: Aviso[] }) {
  return (
    <ul>
      {avisos.map((a) => (
        <li key={a.hora} className="pc-msg" data-tone={a.tono}>
          <span className="pc-msg__top">
            <b>{a.de}</b>
            <time>{a.hora}</time>
          </span>
          {a.texto}
        </li>
      ))}
    </ul>
  )
}

/**
 * El mismo turno en las dos mitades de la cancha. Hoy: Nico escribe a la tarde, nadie le contesta y
 * se va a otra. Con TurnoGol: reserva solo a las 23:40, entra la reserva y se prenden las luces. No
 * poner un mensaje a esa hora: nadie escribe si sabe que no le contestan. Los nombres son de
 * ejemplo. Sin JavaScript o con "reducir movimiento" se ven los dos finales, quietos.
 */
export function TurnoPerdido() {
  return (
    <section aria-labelledby="perdido-title" className="pc-half">
      <div className="pc-half__off">
        <i className="pc-half__circle" aria-hidden />
        <Reveal>
          <h2 id="perdido-title" className="pc-h2 pc-chalk">
            Ese turno era tuyo.
          </h2>
          <p className="pc-lead">
            Cada mensaje que contestás tarde es un turno que se juega en otra cancha.
          </p>
        </Reveal>
        <Reveal className="pc-half__case">
          <h3>Hoy</h3>
          <Avisos
            avisos={[
              { hora: '19:10', de: 'Nico', texto: '¿Tenés cancha mañana a las 9?' },
              {
                hora: '19:45',
                de: 'Nico',
                texto: 'Dejá, ya conseguí en otra.',
                tono: 'perdido',
              },
            ]}
          />
          <p>Vos estabas atendiendo.</p>
        </Reveal>
      </div>
      <div className="pc-half__on">
        <Reveal className="pc-cue pc-half__case">
          <h3>
            Con TurnoGol
            <ExampleTag className="pc-tag" />
          </h3>
          <Avisos
            avisos={[
              {
                hora: '23:40',
                de: 'Turno nuevo',
                texto: 'Nico reservó la Cancha 2 para mañana a las 9.',
                tono: 'reservado',
              },
            ]}
          />
          <p>Vos ya dormías. Nico no tuvo que esperarte.</p>
        </Reveal>
        <div className="pc-half__play" aria-hidden>
          <Image src={playMobile} alt="" sizes="100vw" className="lg:hidden" />
          <Image src={playDesktop} alt="" sizes="750px" className="hidden lg:block" />
        </div>
        <i className="pc-half__dark" aria-hidden />
      </div>
    </section>
  )
}

/** Sin nombre ni complejo, a propósito. La cita entre comillas es textual; lo de arriba, narrado. */
export function PensabaLoMismo() {
  return (
    <section aria-labelledby="miedo-title" className="pc-sec pc-sec--off pc-proof">
      <Reveal>
        <p className="pc-eyebrow">Un dueño que pensaba lo mismo que vos</p>
        <h2 id="miedo-title" className="pc-h2">
          Juraba que sus clientes no iban a reservar por un link.{' '}
          <em>Hoy siente que le entran más turnos que antes.</em>
        </h2>
      </Reveal>
      <Reveal>
        {/* Nueve palitos, uno por reserva. */}
        <Image src={tally} alt="" sizes="346px" className="pc-proof__tally" />
        <p className="pc-proof__stat">
          <b>9 reservas</b>
          le entraron solas el día que publicó su link.
        </p>
        <figure>
          <blockquote>
            “A veces extraño contestar mensajes, imaginate. Ahora siento que me sobra el tiempo.”
          </blockquote>
          <figcaption>Dueño de un complejo de fútbol</figcaption>
        </figure>
        <OwnerAudios />
      </Reveal>
    </section>
  )
}
