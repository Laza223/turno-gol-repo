'use client'

import type { ActionResult } from '@/shared/types/action-result'
import { useState, useTransition } from 'react'
import { CheckIcon, TagIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { toast } from '@/hooks/use-toast'
import {
  EXCLUSIVE_PAIRS,
  PLAYER_TAGS,
  PLAYER_TAG_HINTS,
  PLAYER_TAG_LABELS,
  type PlayerTag,
} from '@/modules/relationships/player-tags'

export type SetPlayerTagsFn = (playerId: string, tags: string[]) => Promise<ActionResult>

type Props = {
  playerId: string
  tags: PlayerTag[]
  setPlayerTagsAction: SetPlayerTagsFn
}

/**
 * Etiquetas de cliente (B12 / decisión v2 D3). El set es CERRADO por un motivo
 * legal, no de UI: no hay campo de texto libre sobre personas porque lo que un
 * cliente puede leer ejerciendo derecho de acceso (Ley 25.326) tiene que estar
 * controlado en origen. Si esto alguna vez se convierte en un `<textarea>`, se
 * está reabriendo D3 — no es un detalle de diseño.
 *
 * La Server Action llega por PROP, no por import (mismo motivo que
 * BanPlayerControls: '../actions' es 'use server' y arrastra node:async_hooks,
 * que rompe Storybook).
 */
export function PlayerTagsCard({ playerId, tags, setPlayerTagsAction }: Props) {
  const [selected, setSelected] = useState<PlayerTag[]>(tags)
  const [saved, setSaved] = useState<PlayerTag[]>(tags)
  const [pending, startTransition] = useTransition()

  const dirty = selected.length !== saved.length || selected.some((t) => !saved.includes(t))

  // H134 (auditoría de coherencia 2026-09): destilda el opuesto del par
  // exclusivo al tildar uno — el estado contradictorio ("Se le fía" + "No
  // fiar") no se puede armar en la UI, en vez de rechazarse recién al
  // guardar y hacer perder el resto de los tildes válidos (Nielsen #5).
  function toggle(tag: PlayerTag) {
    setSelected((prev) => {
      if (prev.includes(tag)) return prev.filter((t) => t !== tag)
      const opposites = EXCLUSIVE_PAIRS.flatMap(([a, b]) =>
        a === tag ? [b] : b === tag ? [a] : [],
      )
      return [...prev.filter((t) => !opposites.includes(t)), tag]
    })
  }

  function onSave() {
    startTransition(async () => {
      const res = await setPlayerTagsAction(playerId, selected)
      if (res.success) {
        setSaved(selected)
        toast({ title: 'Etiquetas guardadas', variant: 'success' })
      } else {
        // Revertir a lo último confirmado: dejar los checkboxes en un estado que
        // el servidor rechazó haría creer que la etiqueta quedó puesta.
        // Después del await, un set* suelto ya no es parte de la transición: se pintaba un
        // render antes de que `pending` bajara, con los controles todavía deshabilitados.
        startTransition(() => setSelected(saved))
        toast({
          title: 'No se pudieron guardar',
          description: res.error,
          variant: 'destructive',
        })
      }
    })
  }

  return (
    <section className="card-premium rounded-xl p-4 lg:p-6">
      <h2 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
        <TagIcon className="h-4 w-4 text-muted-foreground" aria-hidden /> Etiquetas
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Solo estas cinco. Son las que cambian cómo lo atendés en el mostrador.
      </p>

      <ul className="mt-4 space-y-2">
        {PLAYER_TAGS.map((tag) => {
          const checked = selected.includes(tag)
          return (
            <li key={tag}>
              {/* Tarjeta que se tiñe de verde al tildarla; el tilde es la pista que no es color. */}
              <label className="flex min-h-12 cursor-pointer items-start gap-3 rounded-2xl border-[1.5px] border-foreground/30 bg-card p-3 transition-colors hover:bg-accent has-[:checked]:border-primary has-[:checked]:bg-primary/10 dark:has-[:checked]:bg-primary/15">
                <span className="mt-0.5 flex shrink-0">
                  <Checkbox
                    name="tags"
                    value={tag}
                    checked={checked}
                    disabled={pending}
                    onChange={() => toggle(tag)}
                  />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-foreground">
                    {PLAYER_TAG_LABELS[tag]}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {PLAYER_TAG_HINTS[tag]}
                  </span>
                </span>
              </label>
            </li>
          )
        })}
      </ul>

      <div className="mt-4 flex items-center gap-3">
        <Button type="button" onClick={onSave} disabled={!dirty || pending}>
          <CheckIcon aria-hidden />
          {pending ? 'Guardando…' : 'Guardar etiquetas'}
        </Button>
        {dirty && !pending && (
          <span className="text-xs text-muted-foreground">Hay cambios sin guardar.</span>
        )}
      </div>
    </section>
  )
}
