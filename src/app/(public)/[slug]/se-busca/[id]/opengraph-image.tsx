import { notFound } from 'next/navigation'
import { renderMatchCallPng } from '@/lib/story-image/render'
import { matchCallPlateModel } from '@/modules/match-calls/match-call-plate-model'
import { isMatchCallsEnabled } from '@/modules/match-calls/match-call.flags'
import { getPublicMatchCall } from '@/modules/match-calls/match-call.service'

export const runtime = 'nodejs'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'
export const alt = 'Se busca para un partido'

/** Vista previa del link en WhatsApp. Con la fecha y nunca "Hoy": WhatsApp la guarda. */
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const call = (await isMatchCallsEnabled()) ? await getPublicMatchCall((await params).id) : null
  if (!call) notFound()
  const png = await renderMatchCallPng(matchCallPlateModel(call, { today: false }), 'preview')
  return new Response(png, { headers: { 'Content-Type': contentType } })
}
