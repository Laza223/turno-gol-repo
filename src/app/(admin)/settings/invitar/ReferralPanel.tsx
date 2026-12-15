'use client'

import { useState, useTransition } from 'react'
import { GiftIcon, LinkSimpleIcon } from '@phosphor-icons/react/ssr'
import { CopyField } from '@/components/actions/copy-field'
import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import { Button, buttonVariants } from '@/components/ui/button'
import { ListCard, ListRow } from '@/components/ui/list-row'
import { Notice } from '@/components/ui/notice'
import { buildReferralWhatsappHref } from '@/lib/dashboard/referral-share'
import { describeReferralStatus } from '@/modules/referrals/referral-status'
import { REFERRAL_REWARD_CAP } from '@/shared/constants'
import type { ActionResult } from '@/shared/types/action-result'

/** Firma de `generateReferralLinkAction`: entra por prop, no por import de valor. */
export type GenerateReferralLinkAction = () => Promise<ActionResult>

type ReferralPanelItem = {
  id: string
  name: string
  createdAt: Date
  rewardStatus: string | null
}

type Props = {
  /** Link completo (`https://…/r/CODE`) o `null` si todavía no se generó. */
  url: string | null
  tenantName: string
  referrals: ReferralPanelItem[]
  /** Meses que suma, con el criterio del tope (incluye referidos dados de baja). */
  months: number
  generateAction: GenerateReferralLinkAction
}

const dateFormatter = new Intl.DateTimeFormat('es-AR', {
  day: 'numeric',
  month: 'short',
  timeZone: 'America/Argentina/Buenos_Aires',
})

/**
 * Panel del dueño para invitar a otro complejo (R1-R6,
 * docs/producto/vendedores-y-referidos.md): link para compartir y la lista de
 * a quién trajo, con el estado de cada premio.
 */
export function ReferralPanel({ url, tenantName, referrals, months, generateAction }: Props) {
  return (
    <div className="space-y-3 lg:space-y-6">
      <section className="card-premium space-y-3 lg:space-y-4 rounded-lg p-4 sm:p-6">
        <ShareBlock url={url} tenantName={tenantName} generateAction={generateAction} />
      </section>

      <ListCard
        title="Tus invitados"
        meta={`${months} de ${REFERRAL_REWARD_CAP} meses`}
        bare={referrals.length === 0}
      >
        {referrals.length === 0 ? (
          <p className="px-4 py-4 text-sm text-muted-foreground lg:px-5">
            Todavía no invitaste a nadie. Cuando alguien se registre con tu link, aparece acá.
          </p>
        ) : (
          referrals.map((r) => {
            const status = describeReferralStatus(r.rewardStatus)
            return (
              <ListRow
                key={r.id}
                title={r.name}
                subtitle={
                  <span className="block whitespace-normal">
                    Se registró el {dateFormatter.format(r.createdAt)} · {status.detail}
                  </span>
                }
                status={{ text: status.label, tone: status.tone }}
              />
            )
          })
        )}
      </ListCard>
    </div>
  )
}

function ShareBlock({
  url,
  tenantName,
  generateAction,
}: {
  url: string | null
  tenantName: string
  generateAction: GenerateReferralLinkAction
}) {
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function handleGenerate() {
    setError(null)
    startTransition(async () => {
      const res = await generateAction()
      if (!res.success) setError(res.error)
    })
  }

  return (
    <div className="space-y-3 lg:space-y-4">
      <div className="flex items-start gap-3">
        <GiftIcon
          aria-hidden
          className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400"
        />
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-foreground">
            Obtené hasta {REFERRAL_REWARD_CAP} meses gratis de TurnoGol
          </h2>
          <p className="text-sm text-muted-foreground">
            Compartí tu link con otros complejos y ganá un mes por cada uno que empiece a usarlo.{' '}
            <a
              href="/terminos#referidos"
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2 hover:text-foreground"
            >
              Ver condiciones
            </a>
          </p>
        </div>
      </div>

      {url ? (
        <div className="space-y-3">
          {/* El link y "Copiar" en una sola pieza (7A), en lugar del recuadro y el botón aparte. */}
          <CopyField value={url} display={url.replace(/^https?:\/\//, '')} />
          <a
            href={buildReferralWhatsappHref(tenantName, url)}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({ variant: 'whatsapp' })}
          >
            <WhatsappIcon />
            Compartir por WhatsApp
          </a>
        </div>
      ) : (
        <div className="space-y-2">
          {error && <Notice tone="error">{error}</Notice>}
          <Button type="button" onClick={handleGenerate} isLoading={pending} disabled={pending}>
            {!pending && <LinkSimpleIcon aria-hidden />}
            Generar mi link
          </Button>
        </div>
      )}
    </div>
  )
}
