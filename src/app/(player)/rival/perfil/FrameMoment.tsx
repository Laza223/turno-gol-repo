'use client'

import { useEffect, useRef, type CSSProperties } from 'react'
import { FRAME_INFO, matchesText, type CardFrame } from '@/modules/rival/card-awards'
import { CardFront, type CardFaceData } from './CardFace'

const TITLE_ID = 'rk-moment-title'

/** Los papelitos: fijos, para que el server y el navegador dibujen lo mismo. */
const CONFETTI: [number, number, string, number][] = [
  [8, 6, '#ffc53d', -20],
  [22, 3, '#19ff9c', 24],
  [36, 8, '#4cc3ff', -8],
  [63, 4, '#fff0b8', 32],
  [78, 9, '#ffc53d', -34],
  [91, 5, '#19ff9c', 12],
  [5, 24, '#4cc3ff', 28],
  [94, 27, '#fff0b8', -16],
  [4, 52, '#ffc53d', 10],
  [95, 55, '#4cc3ff', 38],
  [7, 72, '#19ff9c', -30],
  [92, 74, '#ffc53d', 18],
]

/**
 * "¡Sos Ídolo!" (maqueta 2E): a pantalla completa, una sola vez por marco. `<dialog>` nativo, igual
 * que los festejos de Mi Club: atrapa el foco y Esc cierra.
 */
export function FrameMoment({
  card,
  frame,
  onShare,
  onClose,
}: {
  card: CardFaceData
  frame: CardFrame
  /** `null` = no hay nada para compartir. */
  onShare: (() => void) | null
  onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement | null>(null)
  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
    return () => {
      dialog?.close()
      // Se abrió solo: no hay botón al que volver, así que el foco va a la Carta.
      document.querySelector<HTMLElement>('.rk-hit')?.focus({ preventScroll: true })
    }
  }, [])
  const info = FRAME_INFO[frame]
  return (
    <dialog
      ref={ref}
      aria-labelledby={TITLE_ID}
      className="rk-moment"
      data-frame={frame}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
    >
      <div className="rk-confetti" aria-hidden="true">
        {CONFETTI.map(([x, y, color, turn]) => (
          <i
            key={`${x}-${y}`}
            style={
              {
                left: `${x}%`,
                top: `${y}%`,
                background: color,
                '--turn': `${turn}deg`,
              } as CSSProperties
            }
          />
        ))}
      </div>
      <h2 id={TITLE_ID}>¡Sos {info.name}!</h2>
      <p>
        {info.at === 1 ? 'Jugaste tu primer partido.' : `Llegaste a ${matchesText(info.at)}.`}{' '}
        Ganaste el marco {info.metal}.
      </p>
      <div className="rk-card rk-card--still">
        <CardFront card={card} />
      </div>
      <div className="rk-moment-actions">
        {onShare ? (
          <button type="button" className="rs-cta w-full" onClick={onShare}>
            Compartir mi Carta
          </button>
        ) : null}
        <button type="button" className={onShare ? 'rk-later' : 'rs-cta w-full'} onClick={onClose}>
          {onShare ? 'Ahora no' : 'Ver mi Carta'}
        </button>
      </div>
    </dialog>
  )
}
