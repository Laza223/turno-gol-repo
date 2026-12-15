'use client'

import { useContext } from 'react'
import { ShareNetworkIcon } from '@phosphor-icons/react/ssr'
import { useToast } from '@/hooks/use-toast'
import { ProfileContext } from './ProfileLayout'

export default function ProfileShare({ name }: { name: string }) {
  const profile = useContext(ProfileContext)
  const { toast } = useToast()
  if (!profile) return null

  async function share() {
    const url = window.location.href
    try {
      if (navigator.share) {
        await navigator.share({ title: name, text: `Reservá tu cancha en ${name}`, url })
        return
      }
      await navigator.clipboard.writeText(url)
      toast({ title: 'Link copiado', variant: 'success' })
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      toast({ title: 'No se pudo compartir el enlace', variant: 'destructive' })
    }
  }

  return (
    <button
      type="button"
      className="grid size-11 place-items-center rounded-full"
      aria-label="Compartir"
      onClick={share}
    >
      <ShareNetworkIcon aria-hidden />
    </button>
  )
}
