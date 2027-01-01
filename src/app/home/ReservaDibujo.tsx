import type { CSSProperties } from 'react'
import { addDays } from '@/shared/dates/art'
import { Foto } from './Escena'

const DAY_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'] as const
const DAY_LONG = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'] as const

/** Día de la semana y número de una fecha de calendario (UTC de punta a punta: es una fecha). */
function dayParts(date: string): { weekday: number; day: number } {
  const [y, m, d] = date.split('-').map(Number)
  const utc = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1))
  return { weekday: utc.getUTCDay(), day: utc.getUTCDate() }
}

/** Estado de cada uno de los siete días de la fila: 2 lleno, 4 cerrado. */
const DAY_STATE: Record<number, 'Lleno' | 'Cerrado'> = { 2: 'Lleno', 4: 'Cerrado' }

// La hora elegida es la misma que el partido de Rival (hoy 21:00): es el mismo ejemplo de punta a
// punta de la home, y la cancha que se enciende en el dibujo de arriba es esa.
const HORAS = [
  { time: '18:00', label: 'Lleno' },
  { time: '19:00', label: '2 libres' },
  { time: '20:00', label: '1 libre' },
  { time: '21:00', label: '1 libre', picked: true },
  { time: '22:00', label: '2 libres' },
  { time: '23:00', label: '3 libres' },
  { time: '00:00', label: '1 libre' },
  { time: '01:00', label: 'Lleno' },
] as const

/**
 * Las cuatro esquinas de la cancha del ejemplo dentro de cada recorte, en las coordenadas del
 * archivo. Salen de comparar el render con las luces apagadas y encendidas, así que la marca cae
 * exactamente sobre esa cancha; si se cambia una imagen, hay que volver a medirlas.
 */
const CANCHA = {
  cel: { box: '0 0 624 592', pts: '140,144 368,103 487,446 253,490' },
  compu: { box: '0 0 1440 900', pts: '748,230 1036,177 1186,611 890,667' },
} as const

/** Apaga todo menos la cancha elegida y la encierra, para que se vea cuál es la del turno. */
function Marca({ en }: { en: 'cel' | 'compu' }) {
  const { box, pts } = CANCHA[en]
  const id = `home-cancha-${en}`
  return (
    <svg
      className={`home-marca home-marca--${en}`}
      viewBox={box}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden
    >
      <defs>
        <mask id={id}>
          <rect width="100%" height="100%" fill="#fff" />
          <polygon points={pts} fill="#000" />
        </mask>
      </defs>
      <rect width="100%" height="100%" mask={`url(#${id})`} />
      <polygon points={pts} />
    </svg>
  )
}

/**
 * "Reservás en una pantalla" (`home.html`, `#reservar`): arriba el complejo visto desde arriba con
 * la cancha del turno encendida, abajo la pantalla de la reserva dibujada. Los días salen de la
 * fecha de hoy, así "Hoy" siempre es hoy. Es un dibujo: el lector de pantalla oye su descripción.
 */
export function ReservaDibujo({ today }: { today: string }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i))
  const hoy = dayParts(today)

  return (
    <section className="home-sec" id="reservar" aria-labelledby="reservar-title">
      <div className="home-reserva">
        <div className="home-wrap home-reserva__txt home-reveal">
          <h2 id="reservar-title" className="home-h2">
            Reservás en una pantalla.
          </h2>
          <p className="home-lead2">Elegís el día, tocás una hora y confirmás.</p>
        </div>

        <div
          className="home-escena home-escena--reserva"
          role="img"
          aria-label="Dibujo de un complejo visto desde arriba, con la cancha del turno del ejemplo encendida"
        >
          <Foto base="reserva-noche-off" width={624} height={592} className="hidden dark:block" />
          <Foto
            base="reserva-noche-on"
            width={624}
            height={592}
            className="home-escena__on hidden dark:block"
          />
          <Foto base="reserva-dia" width={624} height={592} className="dark:hidden" />
          <span className="home-escena__velo" aria-hidden />
          <Marca en="cel" />
          <Marca en="compu" />
          <span className="home-chapa" aria-hidden>
            Cancha 2 · 21:00
          </span>
        </div>

        <div className="home-wrap home-reserva__app">
          <p className="home-example-row" aria-hidden>
            <span className="home-tag home-tag--neutral">Ejemplo</span>
          </p>
          <div
            className="home-app glass-painted"
            role="img"
            aria-label="Ejemplo de la página de un complejo: los días en una fila, los horarios de hoy y el botón Reservar con la cancha"
          >
            <div className="home-app__bar" aria-hidden>
              <span>← Explorar</span>
              <b>Complejo del Parque</b>
              <span>Abierto</span>
            </div>
            <div className="home-app__main" aria-hidden>
              <p className="home-app__q">Reservá tu turno</p>
              <div className="home-daystrip">
                {days.map((d, i) => {
                  const { weekday, day } = dayParts(d)
                  const state = DAY_STATE[i]
                  return (
                    <div
                      key={d}
                      className="home-dayp"
                      data-picked={i === 0 ? '' : undefined}
                      data-off={state ? '' : undefined}
                    >
                      <small>{i === 0 ? 'Hoy' : DAY_SHORT[weekday]}</small>
                      <b>{day}</b>
                      {state ? <em>{state}</em> : <i />}
                    </div>
                  )
                })}
              </div>
              <div className="home-hgrid">
                {HORAS.map((h, i) => (
                  <div
                    key={h.time}
                    className="home-hourb"
                    style={{ '--h': i } as CSSProperties}
                    data-picked={'picked' in h ? '' : undefined}
                    data-off={h.label === 'Lleno' ? '' : undefined}
                  >
                    <b>{h.time}</b>
                    <span>{h.label}</span>
                  </div>
                ))}
              </div>
              <div className="home-app__go">
                <div>
                  <span>
                    Hoy, {DAY_LONG[hoy.weekday]} {hoy.day} · 21:00 a 22:00
                  </span>
                  <b>Cancha 2 · Fútbol 5</b>
                </div>
                <span className="home-btn">Reservar</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
