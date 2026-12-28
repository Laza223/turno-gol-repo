'use server'

import { headers } from 'next/headers'
import { enforce, parseClientIp } from '@/shared/rate-limit'
import { echoFields } from '@/shared/forms/echo'
import { publicVenueRequestSchema } from '@/modules/venue-requests/venue-request.schema'
import { createPublicVenueRequest } from '@/modules/venue-requests/venue-request.service'
import { logger } from '@/shared/lib/logger'

type VenueRequestFormValues = {
  venueName?: string
  city?: string
  instagram?: string
}

export type VenueRequestActionState =
  | { status: 'idle' }
  | { status: 'sent'; venueName: string }
  | { status: 'error'; message: string; values: VenueRequestFormValues }

export async function submitVenueRequestAction(
  _prev: VenueRequestActionState,
  formData: FormData,
): Promise<VenueRequestActionState> {
  const values = echoFields(formData, ['venueName', 'city', 'instagram'] as const)
  const parsed = publicVenueRequestSchema.safeParse({
    venueName: formData.get('venueName'),
    city: formData.get('city'),
    instagram: formData.get('instagram') ?? undefined,
  })
  if (!parsed.success) {
    return {
      status: 'error',
      message: parsed.error.issues[0]?.message ?? 'Revisá los datos e intentá de nuevo.',
      values,
    }
  }

  const ip = parseClientIp(await headers())
  const rl = await enforce('publicVenueRequest', ip)
  if (!rl.ok) {
    return {
      status: 'error',
      message: 'Ya recibimos varios pedidos recién. Probá de nuevo en unos minutos.',
      values,
    }
  }

  try {
    await createPublicVenueRequest(parsed.data)
    return { status: 'sent', venueName: parsed.data.venueName }
  } catch (err) {
    logger.error('para-jugadores: no se pudo guardar el pedido de complejo', {
      module: 'venue-requests',
      error: err instanceof Error ? err.message : String(err),
    })
    return {
      status: 'error',
      message: 'No pudimos guardar tu pedido. Probá de nuevo en un momento.',
      values,
    }
  }
}
