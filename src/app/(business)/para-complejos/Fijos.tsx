import { CheckIcon } from '@phosphor-icons/react/ssr'
import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import Reveal from '@/components/site/Reveal'
import { buttonVariants } from '@/components/ui/button'
import { contactWhatsappUrl } from '@/lib/contact'
import { cn } from '@/lib/utils'
import { ExampleTag } from './ExampleTag'

const FOTO_URL = contactWhatsappUrl(
  'Hola, les mando la foto de mi cuaderno con los fijos para cargarlos en TurnoGol',
)

const MARTES = [
  { fecha: 'Martes 5' },
  { fecha: 'Martes 12' },
  { fecha: 'Martes 19', libre: true },
  { fecha: 'Martes 26' },
]

/** Los martes son de enero de 2027: solo tienen que ser correlativos. */
export function Fijos() {
  return (
    <section aria-labelledby="fijos-title" className="bz-sec bz-sec--glow bz-sec--glow-l">
      <div className="bz-wrap pc-split">
        <Reveal>
          <h2 id="fijos-title" className="bz-h2">
            Sí, los fijos se cargan. <span>Una vez y listo.</span>
          </h2>
          <p className="bz-lead2">
            Es lo primero que nos preguntan todos. Cargás el del martes a las 21 y aparece solo en
            tu grilla todas las semanas.
          </p>
          <ul className="bz-ticks pc-ticks">
            <li>
              <CheckIcon aria-hidden />
              Ese horario no se lo lleva nadie desde tu link.
            </li>
            <li>
              <CheckIcon aria-hidden />
              ¿Un martes no vienen? Cancelás ese día y el resto sigue igual.
            </li>
            <li>
              <CheckIcon aria-hidden />
              Ves quién pagó y quién no, semana por semana.
            </li>
          </ul>
        </Reveal>
        <Reveal>
          <figure
            role="img"
            aria-label="Ejemplo de un turno fijo de los martes a las 21. Aparece cargado en cuatro martes y el que no vienen queda libre."
            className="pc-fijo glass-painted"
          >
            <div aria-hidden>
              <div className="pc-night__bar">
                <b>Los Pibes, martes 21:00</b>
                <ExampleTag />
              </div>
              <ol>
                {MARTES.map((m) => (
                  <li key={m.fecha} data-libre={m.libre ? '' : undefined}>
                    <span>{m.fecha}</span>
                    {m.libre ? (
                      <b>No vienen, queda libre</b>
                    ) : (
                      <b>
                        <CheckIcon />
                        Fijo
                      </b>
                    )}
                  </li>
                ))}
              </ol>
            </div>
          </figure>
        </Reveal>
        <Reveal className="pc-foto">
          <p>
            <b>¿Tenés muchos?</b> Mandanos una foto de tu cuaderno y te los dejamos cargados.
          </p>
          <a
            href={FOTO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(buttonVariants({ variant: 'pill-glass', size: 'pill' }))}
          >
            <WhatsappIcon className="size-5 shrink-0 text-portal-green" aria-hidden />
            Mandar la foto
          </a>
        </Reveal>
      </div>
    </section>
  )
}

const CAMINOS = [
  {
    titulo: 'Te escribe como siempre',
    texto: 'Lo anotás en la grilla con el nombre y listo. Queda agendado en el momento.',
  },
  {
    titulo: 'O le pasás tu link',
    texto: 'Lo abre, elige la hora y reserva. No tiene que bajar nada.',
  },
  {
    titulo: 'O le contesta el asistente',
    extra: true,
    texto:
      'Atiende tu WhatsApp con inteligencia artificial y toma reservas a cualquier hora. Sale menos que seis horas de un empleado y trabaja todo el mes.',
  },
]

/** El asistente es un extra pago: se nombra como extra y nunca como parte del plan. */
export function WhatsappIgual() {
  return (
    <section aria-labelledby="igual-title" className="bz-sec">
      <div className="bz-wrap">
        <Reveal className="bz-head">
          <h2 id="igual-title" className="bz-h2">
            Tu WhatsApp sigue igual.
          </h2>
          <p className="bz-lead2">
            El que quiere reserva solo. El que no, te escribe como siempre. No perdés ningún turno
            en el camino.
          </p>
        </Reveal>
        <ol className="pc-ways">
          {CAMINOS.map((c) => (
            <li key={c.titulo}>
              <h3>
                {c.titulo}
                {c.extra && <span>Extra</span>}
              </h3>
              <p>{c.texto}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
