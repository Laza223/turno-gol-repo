import Link from 'next/link'
import { RivalScreen } from '../RivalScreen'

/**
 * Las reglas de RIVAL, en el vidrio del portal. El texto sale de
 * `docs/rival/borrador-reglas-fase1.md` (aprobado por el dueño, falta la revisión legal): si
 * cambia allá se copia acá, y si cambia de fondo después de que alguien lo aceptó, sube
 * `RIVAL_CARD_TERMS_VERSION`.
 */

const RULES = [
  'RIVAL es para mayores de 18 años. Lo declaraste al crear tu cuenta de TurnoGol.',
  'Tu apodo es lo único que escribís sobre vos y lo ven los del partido. Nada ofensivo, nada que identifique a otra persona y nada de datos de contacto. La única excepción es el nombre de un invitado.',
  'Podés anotar hasta 3 invitados sin cuenta, solo con su nombre. Si anotás a un invitado, confirmás que es mayor de 18 y que sabe que lo anotás. Lo podés sacar cuando quieras, o él puede reclamar su lugar con su propia cuenta. Si te bajás, tus invitados sin reclamar salen con vos.',
  'No hay notas, comentarios ni calificaciones sobre otras personas.',
  'No hay plata entre jugadores. TurnoGol no cobra ni reparte el costo de la cancha.',
  'Si no vas a ir, bajate desde el partido así sube el que sigue. Pasada la hora del partido no se anota ni se baja nadie.',
  'Armar un partido en RIVAL no reserva la cancha. Si el partido dice "Sin turno reservado", el turno se arregla con el complejo como siempre.',
  'Si el complejo cancela el turno, nadie más se puede anotar. Te enterás al abrir el partido.',
  'Podemos sacar un apodo, un invitado o un partido que no cumpla estas reglas.',
]

const DATA = [
  {
    what: 'Tu apodo y la fecha en que aceptaste las reglas',
    who: 'los del partido que entraron con su cuenta',
    keep: 'Mientras tengas la cuenta',
  },
  {
    what: 'Que vas a un partido (jugador o arquero, titular o banco)',
    who: 'los del partido que entraron con su cuenta',
    keep: '12 meses después del partido',
  },
  {
    what: 'El nombre de un invitado que anotaste',
    who: 'los del partido que entraron con su cuenta',
    keep: 'Se borra 30 días después del partido',
  },
  {
    what: 'Tus Fijos (grupo, día y hora)',
    who: 'los miembros del Fijo',
    keep: 'Mientras haya miembros o partidos',
  },
]

export function RivalRules({ version }: { version: string }) {
  return (
    <RivalScreen>
      <header>
        <p className="pa-eyebrow">RIVAL</p>
        <h1 className="rv-h1">Reglas de RIVAL</h1>
        <p className="rv-sub">
          RIVAL te ayuda a juntar a tu grupo para un partido en un complejo que usa TurnoGol. Quien
          arma el partido pasa un link y cada uno confirma con &quot;Voy&quot;, como jugador o como
          arquero. Si la cancha se llena, los que llegan después quedan en el banco y suben solos,
          en orden, si alguien se baja.
        </p>
      </header>

      <section aria-labelledby="reglas-uso" className="rv-panel glass-painted">
        <h2 id="reglas-uso" className="rv-h2">
          Cómo se juega
        </h2>
        <ol className="list-decimal space-y-2 pl-5 text-[15px] leading-relaxed">
          {RULES.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="reglas-datos" className="rv-panel glass-painted">
        <h2 id="reglas-datos" className="rv-h2">
          Qué datos guardamos y quién los ve
        </h2>
        <dl className="space-y-3 text-[15px] leading-relaxed">
          {DATA.map((d) => (
            <div key={d.what}>
              <dt className="font-semibold">{d.what}</dt>
              <dd>Lo ven {d.who}.</dd>
              <dd className="rv-small">{d.keep}.</dd>
            </div>
          ))}
        </dl>
        <ul className="list-disc space-y-2 pl-5 text-[15px] leading-relaxed">
          <li>
            Si tu invitado reclama su lugar con su cuenta, desde ahí se ve su apodo en vez del
            nombre que escribiste.
          </li>
          <li>
            Quien abre el link sin cuenta ve el complejo, el día, la hora y cuántos van. Nunca
            nombres ni fotos.
          </li>
          <li>El complejo no ve el plantel de RIVAL.</li>
          <li>Te mandamos un solo mail de RIVAL, cuando subís del banco a titular.</li>
        </ul>
      </section>

      <section aria-labelledby="reglas-derechos" className="rv-panel glass-painted">
        <h2 id="reglas-derechos" className="rv-h2">
          Tus derechos
        </h2>
        <ul className="list-disc space-y-2 pl-5 text-[15px] leading-relaxed">
          <li>
            Podés descargar tus datos de RIVAL desde{' '}
            <Link href="/configuracion#mis-datos" className="underline underline-offset-2">
              tu cuenta
            </Link>
            .
          </li>
          <li>
            Si borrás tu cuenta, salís de todos los partidos y Fijos y se borra tu apodo. Si eras
            titular, sube el primero del banco.
          </li>
          <li>Si un complejo deja TurnoGol, se borran los partidos y Fijos de ese complejo.</li>
        </ul>
        <p className="rv-small">
          Es lo que te garantiza la Ley 25.326 de protección de datos personales. Para el resto,
          rigen los{' '}
          <Link href="/terminos" className="underline underline-offset-2">
            términos de TurnoGol
          </Link>
          .
        </p>
      </section>

      <p className="rv-small px-1">Versión {version}</p>
    </RivalScreen>
  )
}
