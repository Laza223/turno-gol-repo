'use client'

import { useState, useSyncExternalStore } from 'react'
import dynamic from 'next/dynamic'
import { Share2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type {
  StorySource,
  TrackStoryExport,
} from '@/app/(admin)/grilla/_components/StoryShareDialog'

// No suma peso a Hoy hasta el toque: el diálogo trae su propio render de la placa.
const StoryShareDialog = dynamic(
  () => import('@/app/(admin)/grilla/_components/StoryShareDialog').then((m) => m.StoryShareDialog),
  { ssr: false },
)

// Por complejo: quien maneja dos (o impersona) cierra uno sin esconder el del otro.
const closedKey = (slug: string) => `tg:share-schedule-fab-closed:${slug}`

function readClosedDay(slug: string): string | null {
  try {
    return window.localStorage.getItem(closedKey(slug))
  } catch {
    return null
  }
}

function writeClosedDay(slug: string, day: string): void {
  try {
    window.localStorage.setItem(closedKey(slug), day)
  } catch {
    // Sin storage (modo privado, bloqueado): se cierra por esta visita y listo.
  }
}

const noSubscription = () => () => {}

/**
 * Acceso flotante a la placa de horarios libres, para que el complejo la
 * comparta en redes sin tener que pasar por la Grilla. Se cierra con la X y
 * vuelve el día operativo siguiente (es una acción diaria: cerrarlo para
 * siempre lo perdería). La Grilla conserva su propio botón.
 *
 * El storage se lee con `useSyncExternalStore`: el servidor no lo conoce y su
 * snapshot es "oculto", así que la hidratación coincide y el botón aparece recién
 * en el cliente.
 */
export function ShareScheduleFab({
  slug,
  bookingAdvanceDays,
  trackAction,
  operatingDate,
  remember = true,
  storySource,
}: {
  slug: string
  bookingAdvanceDays: number
  trackAction?: TrackStoryExport
  /** Día operativo de Hoy ('YYYY-MM-DD'): el cierre vale hasta que cambie. */
  operatingDate: string
  /**
   * `false`: no lee ni escribe `localStorage` (la demo en memoria). La X lo cierra solo por
   * esta visita.
   */
  remember?: boolean
  /** Se reenvía al diálogo de la placa: sin red, con la disponibilidad ya resuelta. */
  storySource?: StorySource
}) {
  const [dismissed, setDismissed] = useState(false)
  const [open, setOpen] = useState(false)
  const closedBefore = useSyncExternalStore(
    noSubscription,
    () => remember && readClosedDay(slug) === operatingDate,
    () => remember,
  )

  if (closedBefore || dismissed) return null

  return (
    <>
      {/* Píldora blanca de contorno con el ícono en un círculo verde al final (7A, decisión
          2026-12-03). La X cierra hasta el día operativo siguiente. */}
      <div className="fixed right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 flex items-center rounded-full border-[1.5px] border-foreground/30 bg-card shadow-lg lg:right-6 lg:bottom-6">
        <Button
          type="button"
          variant="ghost"
          onClick={() => setOpen(true)}
          className="pr-1.5 hover:bg-accent md:pr-1 [&>svg]:size-9 [&>svg]:rounded-full [&>svg]:bg-primary [&>svg]:p-2 [&>svg]:text-primary-foreground md:[&>svg]:size-8 md:[&>svg]:p-[7px]"
        >
          Compartir horarios
          <Share2 aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Cerrar hasta mañana"
          onClick={() => {
            if (remember) writeClosedDay(slug, operatingDate)
            setDismissed(true)
          }}
          className="text-muted-foreground hover:text-foreground"
        >
          <X aria-hidden />
        </Button>
      </div>
      {open && (
        <StoryShareDialog
          slug={slug}
          bookingAdvanceDays={bookingAdvanceDays}
          trackAction={trackAction}
          onClose={() => setOpen(false)}
          source={storySource}
        />
      )}
    </>
  )
}
