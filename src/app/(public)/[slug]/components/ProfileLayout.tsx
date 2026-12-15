'use client'
import { createContext, useRef, useState, type RefObject } from 'react'
import { CalendarBlankIcon, InfoIcon } from '@phosphor-icons/react'
import { useMediaQuery } from '@/hooks/use-client-value'
import './profile-mobile.css'

type BookingControls = { pick: (format: number) => void; time?: string }
export const ProfileContext = createContext<{
  info: boolean
  controls: RefObject<BookingControls | null>
  book: (format?: number) => void
  time?: string
  expired: boolean
} | null>(null)
import type { ReactNode } from 'react'
import './ficha-rest.css'

/**
 * Armado de la ficha del complejo, compartido por la página y la story de la página entera. En el DOM va hero → reserva → resto (orden de lectura y de tab): la reserva sube
 * antes que las fotos y los horarios. Desde lg (1024 px) se acomoda en dos columnas: cabecera y
 * resto a la izquierda y la reserva como columna derecha de 480 px, fija debajo de la barra
 * (`top-24`, `.reserve` del mockup). La portada del hero (`.fr-bg`) se ancla a este contenedor, que
 * además trae la luz de fondo del portal; con portada, `pt-20` la deja ver arriba de la tarjeta (sin
 * portada no hay nada que mostrar ahí y la tarjeta sube).
 *
 * Las filas son tres (`auto auto 1fr`) para que, si la reserva es más alta que cabecera + resto,
 * el sobrante caiga en la fila vacía y no abra un hueco entre los dos.
 */
export default function ProfileLayout({
  expired = false,
  hero,
  reserve,
  rest,
}: {
  expired?: boolean
  hero: ReactNode
  reserve: ReactNode
  rest?: ReactNode
}) {
  const mobile = useMediaQuery('(width < 1024px)', false)
  const controls = useRef<BookingControls | null>(null)
  const tabs = useRef<HTMLDivElement>(null)
  const [panel, setPanel] = useState<{ info: boolean; time?: string }>({ info: expired })
  const info = mobile && panel.info
  function switchPanel(next: boolean) {
    setPanel({ info: next, time: controls.current?.time })
    const row = tabs.current
    if (row && row.getBoundingClientRect().top <= 1) {
      const header = row.previousElementSibling
      if (header)
        window.scrollBy({ top: header.getBoundingClientRect().bottom - 23, behavior: 'instant' })
    }
  }
  function book(format?: number) {
    if (format != null) controls.current?.pick(format)
    switchPanel(false)
    if (format != null) tabs.current?.querySelector('button')?.focus({ preventScroll: true })
  }
  return (
    <ProfileContext value={{ info, controls, book, time: panel.time, expired }}>
      <div
        className="profile portal-ambient relative"
        data-panel={mobile ? (info ? 'info' : 'book') : undefined}
      >
        <div className="mx-auto grid w-full max-w-[1120px] gap-3.5 px-4 pt-4 pb-10 sm:px-6 has-[.fr-bg]:pt-20 md:pt-8 md:has-[.fr-bg]:pt-32 lg:grid-cols-[minmax(0,1fr)_480px] lg:grid-rows-[auto_auto_1fr] lg:items-start lg:gap-x-7 lg:gap-y-6">
          <div className="lg:col-start-1 lg:row-start-1">{hero}</div>
          {rest && (
            <div
              ref={tabs}
              className="profile-tabs"
              role="group"
              aria-label="Secciones del complejo"
            >
              <button type="button" aria-pressed={!info} onClick={() => book()}>
                <CalendarBlankIcon aria-hidden />
                Reservar
              </button>
              <button type="button" aria-pressed={info} onClick={() => switchPanel(true)}>
                <InfoIcon aria-hidden />
                Info
              </button>
            </div>
          )}
          <div
            hidden={info}
            className="profile-book lg:sticky lg:top-24 lg:col-start-2 lg:row-span-3 lg:row-start-1"
          >
            {reserve}
          </div>
          {rest && (
            <div className="profile-info mt-4 grid gap-6 lg:col-start-1 lg:row-start-2 lg:mt-0">
              {rest}
            </div>
          )}
        </div>
      </div>
    </ProfileContext>
  )
}
