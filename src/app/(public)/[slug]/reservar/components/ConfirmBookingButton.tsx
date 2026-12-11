'use client'

import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useFormStatus } from 'react-dom'
import { SlideToConfirm, type SlideConfirmResult } from '@/components/actions/slide-to-confirm'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { GLASS_INPUT } from '@/components/world/portal-auth-styles'
import { BOOKING_INTENT_PARAM, type PayMethod } from '@/lib/booking/reserve-url'
import {
  clearCelebrateArrival,
  markCelebrateArrival,
  rectOf,
  slotArrivalKey,
} from '@/lib/booking/celebrate-arrival'
import { cn } from '@/lib/utils'
import type { createBookingAndCheckout } from '../actions'
import AutoConfirm from './AutoConfirm'

/**
 * Botón fijo abajo en el celular, por encima de la barra inferior del jugador
 * (`--portal-tabbar-space`); desde `md` queda en el flujo. Lo usa RIVAL: la pantalla de confirmar
 * ya no lo fija (portal de vidrio F5). `data-fixed-cta` es el aviso a `PortalFrame`: mientras esté
 * montado el marco suma su alto real (1 + 12 + 52 + 12 + 1 px: el borde va en los cuatro lados) a su padding inferior.
 *
 * En el celu es vidrio real (portal de vidrio F7): flota sobre la lista que pasa por detrás, como la
 * barra de "Reservar" de la ficha. Armado con utilidades, así que lleva `glass-pop` para entrar en
 * los respaldos sin desenfoque, con "reducir transparencia" y con "más contraste".
 */
export function FixedCta({ children }: { children: ReactNode }) {
  return (
    <div
      data-fixed-cta
      className={cn(
        'glass-pop fixed inset-x-2 bottom-(--portal-tabbar-space) z-30 rounded-[28px] border border-(--glass-line) bg-linear-to-b from-(--glass-a) to-(--glass-b) p-3 shadow-[inset_0_1px_0_var(--glass-hi),var(--glass-shadow)] backdrop-blur-[26px] backdrop-saturate-[1.8]',
        'md:static md:z-auto md:rounded-none md:border-0 md:bg-none md:p-0 md:shadow-none md:backdrop-filter-none',
      )}
    >
      {children}
    </div>
  )
}

/**
 * Mientras se envía (el deslizable o `AutoConfirm`), anota cuadro a cuadro dónde están el círculo
 * y el resumen del turno (`.rv-sum`): sin seña, la reserva confirmada hace volar su gota desde el
 * círculo y su pase desde el resumen (`CelebrateOnce`). El último cuadro anotado es lo que el
 * jugador vio antes del cambio de pantalla. Con seña se va a Mercado Pago (una navegación completa)
 * y la marca se pierde sola. Si el envío termina y la pantalla sigue acá (el turno ya estaba tomado,
 * un error), la marca se borra: otra reserva confirmada no tiene que volar desde este círculo.
 */
function useMarkCelebrateOrigin(
  pending: boolean,
  box: RefObject<HTMLDivElement | null>,
  arrivalKey: string,
) {
  const marked = useRef(false)
  useEffect(() => {
    if (!pending) {
      if (marked.current) clearCelebrateArrival()
      marked.current = false
      return
    }
    marked.current = true
    let frame = 0
    const mark = () => {
      markCelebrateArrival(arrivalKey, {
        badge: rectOf(box.current?.querySelector('[data-slide-knob]')),
        turn: rectOf(document.querySelector('.rv-sum')),
      })
      frame = requestAnimationFrame(mark)
    }
    mark()
    return () => cancelAnimationFrame(frame)
  }, [pending, box, arrivalKey])
}

/**
 * El gesto de confirmar adentro del form (rediseño de botones 2026-12-02): reservar y pagar la seña
 * se deslizan en el celular y son un clic con mouse (`SlideToConfirm`). Al llegar al final envía el
 * form de siempre (`requestSubmit`, la misma action que manda a Mercado Pago o a la confirmación).
 * Si el envío termina y la pantalla sigue acá, el círculo vuelve al principio.
 */
function SlideSubmit({
  label,
  detail,
  arrivalKey,
}: {
  label: string
  detail?: string
  /** El turno que se confirma (`slotArrivalKey`): la reserva confirmada vuela solo si es el suyo. */
  arrivalKey: string
}) {
  const { pending } = useFormStatus()
  const box = useRef<HTMLDivElement>(null)
  useMarkCelebrateOrigin(pending, box, arrivalKey)
  const settle = useRef<((result: SlideConfirmResult) => void) | null>(null)
  const wasPending = useRef(false)
  /** El envío lo arrancó el deslizable (no `AutoConfirm`): él mismo muestra "Procesando…". */
  const [sliding, setSliding] = useState(false)

  useEffect(() => {
    if (pending) {
      wasPending.current = true
      return
    }
    if (!wasPending.current) return
    wasPending.current = false
    setSliding(false)
    settle.current?.(false)
    settle.current = null
  }, [pending])

  return (
    <div ref={box}>
      <SlideToConfirm
        className="w-full"
        label={label}
        detail={detail}
        // La confirmación sola (`AutoConfirm`) ya está enviando: no se puede mandar otra.
        disabled={pending && !sliding}
        onConfirm={() =>
          new Promise<SlideConfirmResult>((resolve) => {
            const form = box.current?.closest('form')
            // Un campo obligatorio vacío (el nombre) frena el envío sin evento: el círculo vuelve y
            // el navegador marca el campo.
            if (form && !form.reportValidity()) {
              resolve(false)
              return
            }
            settle.current = resolve
            setSliding(true)
            form?.requestSubmit()
          })
        }
      />
    </div>
  )
}

/**
 * Nombre de verdad, una sola vez: lo ve quien no tiene apellido (entró con mail y el nombre salía
 * del correo). Nombre y apellido son obligatorios; el teléfono, opcional. El servidor valida lo
 * mismo (`playerNameSchema`): acá solo se frena lo obvio antes de enviar.
 */
function NameFields() {
  return (
    <fieldset className="rv-panel glass-painted mb-4 grid gap-3">
      {/* `legend` no se deja maquetar dentro del grid: el título va en un `p` y el `legend` queda
          para el lector de pantalla. */}
      <legend className="sr-only">Tus datos para la reserva</legend>
      <div>
        <p className="text-lg font-semibold text-portal-ink">¿A nombre de quién reservás?</p>
        <p className="rv-small mt-1">
          Así el complejo sabe quién viene. Te lo pedimos una sola vez.
        </p>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="booking-first-name">Nombre o apodo</Label>
        <Input
          id="booking-first-name"
          name="firstName"
          autoComplete="given-name"
          autoCapitalize="words"
          required
          minLength={2}
          maxLength={40}
          className={GLASS_INPUT}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="booking-last-name">Apellido</Label>
        <Input
          id="booking-last-name"
          name="lastName"
          autoComplete="family-name"
          autoCapitalize="words"
          required
          minLength={2}
          maxLength={40}
          className={GLASS_INPUT}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="booking-phone">Teléfono (opcional)</Label>
        <Input
          id="booking-phone"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          maxLength={30}
          placeholder="11 2345-6789"
          aria-describedby="booking-phone-help"
          className={GLASS_INPUT}
        />
        <p id="booking-phone-help" className="rv-small mt-0">
          Para que el complejo te pueda avisar si pasa algo con el turno.
        </p>
      </div>
    </fieldset>
  )
}

/**
 * El botón de acción, con sesión (sin sesión, en su lugar va el ingreso: ver `CheckoutFlow`). Va en
 * el flujo, debajo del resumen. Se desliza (en la compu, un clic): mueve plata o reserva un turno.
 * Dice "Reservar", o "Pagar seña" si hay seña (`label`), y abajo `detail` ("Te lleva a Mercado
 * Pago").
 */
export default function ConfirmBookingButton(props: {
  slug: string
  court: string
  date: string
  time: string
  dur: number
  formato: number | null
  /** Solo de un link viejo (`?pay=`): ya no hay dónde elegirlo, pero la URL se respeta. */
  pay: PayMethod | null
  /** "Reservar" o "Pagar seña" (con el monto si el complejo muestra sus precios). */
  label: string
  /** Segunda línea del deslizable: con seña, "Te lleva a Mercado Pago". */
  detail?: string
  /**
   * El vínculo firmado que la page ya verificó (vuelve del ingreso, sin seña): viaja en el form y
   * `AutoConfirm` lo envía una vez. Sin él, el botón es el de siempre.
   */
  autoConfirmToken?: string
  /** Vino un vínculo y no valió: una línea pide tocar el botón. Excluyente con `autoConfirmToken`. */
  intentDegraded?: boolean
  /** No tiene apellido: antes del botón se piden nombre, apellido y teléfono (opcional). */
  askName?: boolean
  action: typeof createBookingAndCheckout
}) {
  return (
    <form action={props.action}>
      <input type="hidden" name="slug" value={props.slug} />
      <input type="hidden" name="court" value={props.court} />
      <input type="hidden" name="date" value={props.date} />
      <input type="hidden" name="time" value={props.time} />
      <input type="hidden" name="dur" value={props.dur} />
      {props.formato && <input type="hidden" name="formato" value={props.formato} />}
      {props.pay && <input type="hidden" name="pay" value={props.pay} />}
      {props.autoConfirmToken && (
        <>
          <input type="hidden" name={BOOKING_INTENT_PARAM} value={props.autoConfirmToken} />
          <AutoConfirm slug={props.slug} court={props.court} date={props.date} time={props.time} />
        </>
      )}
      {props.intentDegraded && (
        <p className="rv-sub mb-3 mt-0">
          Tocá &ldquo;{props.label}&rdquo; para confirmar tu turno.
        </p>
      )}

      {props.askName && <NameFields />}

      {/* En el flujo, debajo del resumen (`reservar.html`): no va fijo abajo. */}
      <SlideSubmit
        label={props.label}
        detail={props.detail}
        arrivalKey={slotArrivalKey(props.slug, props.time)}
      />
    </form>
  )
}
