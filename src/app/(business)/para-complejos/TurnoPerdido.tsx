import Reveal from '@/components/site/Reveal'
import { ExampleTag } from './ExampleTag'

type Aviso = { hora: string; de: string; texto: string }

function Pantalla({
  tono,
  titulo,
  avisos,
  cierre,
}: {
  tono: 'hoy' | 'turnogol'
  titulo: string
  avisos: Aviso[]
  cierre: string
}) {
  return (
    <div className="pc-phone glass-painted" data-tone={tono}>
      <h3>{titulo}</h3>
      <ul>
        {avisos.map((a) => (
          <li key={a.hora} className="pc-msg">
            <span className="pc-msg__top">
              <b>{a.de}</b>
              <time>{a.hora}</time>
            </span>
            {a.texto}
          </li>
        ))}
      </ul>
      <p className="pc-phone__end">{cierre}</p>
    </div>
  )
}

/** El mismo mensaje de las 23:40, sin TurnoGol y con TurnoGol. Los nombres son de ejemplo. */
export function TurnoPerdido() {
  return (
    <section aria-labelledby="perdido-title" className="bz-sec bz-sec--glow">
      <div className="bz-wrap">
        <Reveal className="bz-head">
          <h2 id="perdido-title" className="bz-h2">
            Ese turno era tuyo.
          </h2>
          <p className="bz-lead2">
            Cada mensaje que contestás tarde es un turno que se juega en otra cancha.
          </p>
        </Reveal>
        <Reveal className="pc-phones">
          <Pantalla
            tono="hoy"
            titulo="Hoy"
            avisos={[
              { hora: '23:40', de: 'Nico', texto: '¿Tenés cancha mañana a las 9?' },
              { hora: '23:52', de: 'Nico', texto: 'Dejá, ya conseguí en otra.' },
            ]}
            cierre="Vos ya dormías."
          />
          <Pantalla
            tono="turnogol"
            titulo="Con TurnoGol"
            avisos={[
              {
                hora: '23:40',
                de: 'Turno nuevo',
                texto: 'Nico reservó la Cancha 2 para mañana a las 9.',
              },
            ]}
            cierre="Vos ya dormías. El turno quedó agendado igual."
          />
        </Reveal>
        <ExampleTag className="mt-4" />
      </div>
    </section>
  )
}

/** Sin nombre ni complejo, a propósito. La cita entre comillas es textual; lo de arriba, narrado. */
export function PensabaLoMismo() {
  return (
    <section aria-labelledby="miedo-title" className="bz-sec">
      <div className="bz-wrap pc-proof">
        <Reveal>
          <p className="bz-eyebrow">Un dueño que pensaba lo mismo que vos</p>
          <h2 id="miedo-title" className="bz-h2">
            Juraba que sus clientes no iban a reservar por un link.{' '}
            <em>Hoy siente que le entran más turnos que antes.</em>
          </h2>
        </Reveal>
        <Reveal className="pc-proof__side">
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
        </Reveal>
      </div>
    </section>
  )
}
