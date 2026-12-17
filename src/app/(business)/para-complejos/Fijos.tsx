import Image, { type StaticImageData } from 'next/image'
import { CheckIcon } from '@phosphor-icons/react/ssr'
import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import Reveal from '@/components/site/Reveal'
import { buttonVariants } from '@/components/ui/button'
import { contactWhatsappUrl } from '@/lib/contact'
import { cn } from '@/lib/utils'
import { ExampleTag } from './ExampleTag'
import playDirect from './cal/jugada-1.webp'
import playLink from './cal/jugada-2.webp'
import playAssistant from './cal/jugada-3.webp'

const FOTO_URL = contactWhatsappUrl(
  'Hola, les mando la foto de mi cuaderno con los fijos para cargarlos en TurnoGol',
)

const MARTES = [
  { fecha: 'Martes 5' },
  { fecha: 'Martes 12' },
  { fecha: 'Martes 19', libre: true },
  { fecha: 'Martes 26' },
]

const VENTAJAS = [
  'Ese horario no se lo lleva nadie desde tu link.',
  '¿Un martes no vienen? Cancelás ese día y el resto sigue igual.',
  'Ves quién pagó y quién no, semana por semana.',
]

/**
 * Cada martes es una franja del corte del pasto; el que no vienen queda a oscuras. Los martes son
 * de enero de 2027: solo tienen que ser correlativos.
 */
export function Fijos() {
  return (
    <section aria-labelledby="fijos-title" className="pc-sec pc-fixed">
      <Reveal className="pc-head">
        <h2 id="fijos-title" className="pc-h2 pc-chalk">
          Sí, los fijos se cargan. <span>Una vez y listo.</span>
        </h2>
        <p className="pc-lead">
          Es lo primero que nos preguntan todos. Cargás el del martes a las 21 y aparece solo en tu
          grilla todas las semanas.
        </p>
      </Reveal>
      <Reveal className="pc-fixed__weeks">
        <figure
          role="img"
          aria-label="Ejemplo de un turno fijo de los martes a las 21. Aparece cargado en cuatro martes y el que no vienen queda libre."
        >
          <div aria-hidden>
            <p className="pc-caption">
              <b>Los Pibes, martes 21:00</b>
              <ExampleTag className="pc-tag" />
            </p>
            <ol>
              {MARTES.map((m) => (
                <li key={m.fecha} data-free={m.libre ? '' : undefined}>
                  <b className="pc-chalk">{m.fecha}</b>
                  {m.libre ? (
                    <span>No vienen, queda libre</span>
                  ) : (
                    <span>
                      <CheckIcon weight="bold" />
                      Fijo
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </div>
        </figure>
      </Reveal>
      <ul className="pc-ticks pc-ticks--3">
        {VENTAJAS.map((v) => (
          <li key={v}>
            <CheckIcon weight="bold" aria-hidden />
            {v}
          </li>
        ))}
      </ul>
      <Reveal className="pc-photo">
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
    </section>
  )
}

const CAMINOS: { titulo: string; texto: string; jugada: StaticImageData; extra?: true }[] = [
  {
    titulo: 'Te escribe como siempre',
    texto: 'Lo anotás en la grilla con el nombre y listo. Queda agendado en el momento.',
    jugada: playDirect,
  },
  {
    titulo: 'O le pasás tu link',
    texto: 'Lo abre, elige la hora y reserva. No tiene que bajar nada.',
    jugada: playLink,
  },
  {
    titulo: 'O le contesta el asistente',
    extra: true,
    texto:
      'Atiende tu WhatsApp con inteligencia artificial y toma reservas a cualquier hora. Sale menos que seis horas de un empleado y trabaja todo el mes.',
    jugada: playAssistant,
  },
]

/**
 * Tres jugadas de pizarrón que terminan en el mismo arco. El asistente es un extra pago: se nombra
 * como extra y nunca como parte del plan.
 */
export function WhatsappIgual() {
  return (
    <section aria-labelledby="igual-title" className="pc-sec">
      <Reveal>
        <h2 id="igual-title" className="pc-h2 pc-h2--xl pc-chalk">
          Tu WhatsApp sigue igual.
        </h2>
        <p className="pc-lead">
          El que quiere reserva solo. El que no, te escribe como siempre. No perdés ningún turno en
          el camino.
        </p>
      </Reveal>
      <ol className="pc-ways">
        {CAMINOS.map((c) => (
          <li key={c.titulo}>
            <Image src={c.jugada} alt="" sizes="(width < 1024px) 338px, 360px" />
            <h3>
              {c.titulo}
              {c.extra && <span>Extra</span>}
            </h3>
            <p>{c.texto}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}
