'use client'

import Link from 'next/link'
import { unstable_rethrow } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { GlassSheetContent } from '@/components/ui/glass-sheet'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Sheet } from '@/components/ui/sheet'
import { GLASS_INPUT, PORTAL_LINK } from '@/components/world/portal-auth-styles'
import { RIVAL_OFFLINE_MESSAGE } from '@/modules/rival/rival-copy'
import { RIVAL_RULES_PATH } from '@/modules/rival/rival-terms'
import { cn } from '@/lib/utils'

const MAX = 18

/**
 * Primer ingreso a RIVAL desde `/hoy` en vidrio: solo pide el apodo, sin cuestionario de 4 pasos
 * ni Dark Stadium. Tocar el botón acepta las reglas de RIVAL (clickwrap).
 */
export function GlassNicknameSheet({
  open,
  onOpenChange,
  defaultNickname,
  submitLabel,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  defaultNickname: string
  submitLabel: string
  onSubmit: (nickname: string) => Promise<{ error: string } | null>
}) {
  const [nickname, setNickname] = useState(() => defaultNickname.slice(0, MAX))
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    startTransition(async () => {
      try {
        const res = await onSubmit(nickname)
        if (res) startTransition(() => setError(res.error))
      } catch (err) {
        unstable_rethrow(err)
        startTransition(() => setError(RIVAL_OFFLINE_MESSAGE))
      }
    })
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <GlassSheetContent title="¿Cómo te dicen en la cancha?">
        <form onSubmit={submit} className="grid gap-4 text-portal-ink" noValidate>
          <p className="text-[15px] text-portal-soft">Así te ven los del partido.</p>
          <div className="grid gap-1.5">
            <Label htmlFor="hoy-nickname" className="text-sm font-semibold text-portal-ink">
              Apodo
            </Label>
            <Input
              id="hoy-nickname"
              name="nickname"
              type="text"
              maxLength={MAX}
              autoComplete="nickname"
              placeholder="Ej: Nico"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              aria-invalid={error ? 'true' : undefined}
              aria-describedby={error ? 'hoy-nickname-error' : undefined}
              className={GLASS_INPUT}
            />
            {error ? (
              <p id="hoy-nickname-error" role="alert" className="rv-err">
                {error}
              </p>
            ) : null}
          </div>
          <Button
            type="submit"
            variant="pill"
            size="pill"
            disabled={pending}
            aria-busy={pending || undefined}
            className="w-full"
          >
            {pending ? 'Guardando…' : submitLabel}
          </Button>
          <p className="rv-small">
            Al seguir aceptás las{' '}
            <Link
              href={RIVAL_RULES_PATH}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(PORTAL_LINK, 'rv-link inline-flex min-h-11 items-center')}
            >
              reglas de RIVAL
              <span className="sr-only"> (se abre en otra pestaña)</span>
            </Link>
            . Los del partido ven tu apodo.
          </p>
        </form>
      </GlassSheetContent>
    </Sheet>
  )
}
