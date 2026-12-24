'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { TONE_BADGE } from '@/lib/status-tone'
import { cn } from '@/lib/utils'
import { RIVAL_REPORT_REASON_LABELS } from '@/modules/rival/rival-display'
import type { PersonReportReason } from '@/modules/rival/safety.types'
import { searchTitle } from '@/modules/rival/search-display'
import type {
  ReviewQueue,
  ReviewReport,
  ReviewSearch,
  ReviewTargetKind,
} from '@/modules/super-admin/rival-review.service'
import type { ActionResult } from '@/shared/types/action-result'
import { formatShortDateTime } from '../../_components/sa-format'
import { EmptyHint, PulsoSection } from '../../_components/pulso/pulso-section'
import type { SuspensionDays, SuspensionReason } from '@/modules/rival/suspension.types'
import { SuspendDialog } from './suspend-dialog'

type ReviewAction = 'remove_nickname' | 'remove_photo' | 'remove_name' | 'close'

type ReviewActions = {
  review: (input: {
    kind: ReviewTargetKind
    targetId: string
    action: ReviewAction
    reportIds: string[]
    name: string
    photoUrl: string | null
  }) => Promise<ActionResult>
  reviewSearch: (input: {
    searchId: string
    hide: boolean
    reportIds: string[]
  }) => Promise<ActionResult>
  suspend: (input: {
    playerId: string
    days: SuspensionDays
    reason: SuspensionReason
    report: { reportIds: string[]; name: string; photoUrl: string | null }
  }) => Promise<ActionResult>
}

type Pending = {
  title: string
  description: string
  label: string
  destructive: boolean
  run: () => Promise<ActionResult>
}

const REASON_LABELS: Record<PersonReportReason, string> = {
  aggression: 'Agresión o amenaza',
  no_show_search: 'Entró por un aviso y no vino',
  offensive_name: 'Apodo, foto o nombre que ofende',
  whatsapp_spam: 'Molesta por WhatsApp',
  underage_suspected: 'Parece menor de 18',
}

const KIND_LABELS: Record<ReviewTargetKind, string> = {
  player: 'Persona',
  guest: 'Invitado',
  fijo: 'Nombre de grupo',
  club: 'Nombre de club',
}

const peopleText = (n: number) =>
  n === 1 ? '1 persona denunció' : `${n} personas distintas denunciaron`

function Pill({ tone, children }: { tone: 'destructive' | 'neutral'; children: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium',
        TONE_BADGE[tone],
      )}
    >
      {children}
    </span>
  )
}

function ReportCard({
  report,
  actions,
  onAsk,
  onSuspend,
}: {
  report: ReviewReport
  actions: ReviewActions
  onAsk: (p: Pending) => void
  onSuspend: (r: ReviewReport) => void
}) {
  const { kind, targetId, name, photoUrl, reportIds } = report
  const seen = { reportIds, name, photoUrl }
  const ask = (action: ReviewAction, copy: Omit<Pending, 'run'>) =>
    onAsk({ ...copy, run: () => actions.review({ kind, targetId, action, ...seen }) })

  return (
    <li className="space-y-3 px-4 py-4 sm:px-6">
      <div className="flex items-start gap-3">
        {report.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- foto chica de R2, para revisarla
          <img
            src={report.photoUrl}
            alt={`Foto de ${name}`}
            className="h-12 w-12 shrink-0 rounded-full object-cover"
          />
        ) : null}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="break-words font-medium text-foreground">{name}</p>
            <Pill tone="neutral">{KIND_LABELS[kind]}</Pill>
            {report.urgent ? <Pill tone="destructive">Urgente</Pill> : null}
          </div>
          <p className="text-sm text-foreground">
            {report.reasons.map((r) => REASON_LABELS[r]).join(' · ')}
          </p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {peopleText(report.reporters)} · la última, {formatShortDateTime(report.latestAt)}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {report.canRemoveNickname ? (
          <Button
            variant="outline"
            className="min-h-11"
            onClick={() =>
              ask('remove_nickname', {
                title: `Sacar el apodo «${name}»`,
                description: 'Queda como "Jugador" y RIVAL le pide otro al entrar.',
                label: 'Sacar apodo',
                destructive: true,
              })
            }
          >
            Sacar apodo
          </Button>
        ) : null}
        {report.canRemovePhoto ? (
          <Button
            variant="outline"
            className="min-h-11"
            onClick={() =>
              ask('remove_photo', {
                title: `Sacar la foto de ${name}`,
                description: 'La cuenta queda sin foto y puede subir otra.',
                label: 'Sacar foto',
                destructive: true,
              })
            }
          >
            Sacar foto
          </Button>
        ) : null}
        {report.canRemoveName ? (
          <Button
            variant="outline"
            className="min-h-11"
            onClick={() =>
              ask('remove_name', {
                title: `Sacar el nombre «${name}»`,
                description: 'Queda el nombre que pone el sistema.',
                label: 'Sacar nombre',
                destructive: true,
              })
            }
          >
            Sacar nombre
          </Button>
        ) : null}
        {kind === 'player' ? (
          <Button variant="outline" className="min-h-11" onClick={() => onSuspend(report)}>
            Suspender
          </Button>
        ) : null}
        <Button
          variant="ghost"
          className="min-h-11"
          onClick={() =>
            ask(
              'close',
              report.acted
                ? {
                    title: `Cerrar lo de ${name}`,
                    description: 'Queda resuelto con lo que ya hiciste.',
                    label: 'Cerrar',
                    destructive: false,
                  }
                : {
                    title: `Desestimar lo de ${name}`,
                    description: 'No se cambia nada y la denuncia sale de la lista.',
                    label: 'Desestimar',
                    destructive: false,
                  },
            )
          }
        >
          {report.acted ? 'Cerrar' : 'Desestimar'}
        </Button>
      </div>
    </li>
  )
}

function SearchCard({
  search,
  actions,
  onAsk,
}: {
  search: ReviewSearch
  actions: ReviewActions
  onAsk: (p: Pending) => void
}) {
  const { searchId, hidden, reportIds } = search
  const ask = (hide: boolean, copy: Omit<Pending, 'run'>) =>
    onAsk({ ...copy, run: () => actions.reviewSearch({ searchId, hide, reportIds }) })

  return (
    <li className="space-y-3 px-4 py-4 sm:px-6">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-medium text-foreground">
            Aviso · {searchTitle(search, search.clubName)}
          </p>
          {hidden ? <Pill tone="destructive">Oculto</Pill> : null}
        </div>
        <p className="text-sm text-foreground">
          {search.reasons.map((r) => RIVAL_REPORT_REASON_LABELS[r]).join(' · ')} ·{' '}
          {search.reports === 1 ? '1 denuncia' : `${search.reports} denuncias`}
        </p>
        <p className="text-xs text-muted-foreground tabular-nums">
          {search.tenantName} · partido {formatShortDateTime(search.startsAt)}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {hidden ? (
          <>
            <Button
              variant="outline"
              className="min-h-11"
              onClick={() =>
                ask(false, {
                  title: 'Volver a mostrar el aviso',
                  description: 'Se ve de nuevo y las denuncias que lo ocultaron dejan de contar.',
                  label: 'Volver a mostrar',
                  destructive: false,
                })
              }
            >
              Volver a mostrar
            </Button>
            <Button
              variant="ghost"
              className="min-h-11"
              onClick={() =>
                ask(true, {
                  title: 'Dejar oculto el aviso',
                  description: 'Sigue sin verse y sale de esta lista.',
                  label: 'Dejar oculto',
                  destructive: false,
                })
              }
            >
              Dejar oculto
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="outline"
              className="min-h-11"
              onClick={() =>
                ask(true, {
                  title: 'Ocultar el aviso',
                  description: 'Deja de verse, salvo para quien maneja el partido.',
                  label: 'Ocultar',
                  destructive: true,
                })
              }
            >
              Ocultar
            </Button>
            <Button
              variant="ghost"
              className="min-h-11"
              onClick={() =>
                ask(false, {
                  title: 'Desestimar las denuncias del aviso',
                  description: 'El aviso sigue publicado y sale de esta lista.',
                  label: 'Desestimar',
                  destructive: false,
                })
              }
            >
              Desestimar
            </Button>
          </>
        )}
      </div>
    </li>
  )
}

export function RivalReviewView({
  queue,
  actions,
}: {
  queue: ReviewQueue
  actions: ReviewActions
}) {
  const router = useRouter()
  const [pending, setPending] = useState<Pending | null>(null)
  const [suspending, setSuspending] = useState<ReviewReport | null>(null)
  const total = queue.reports.length + queue.searches.length

  return (
    <PulsoSection title="Para revisar">
      {total === 0 ? (
        <EmptyHint text="No hay nada sin revisar." />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{total} sin resolver.</p>
          <ul className="-mx-4 divide-y divide-border sm:-mx-6">
            {queue.reports.map((r) => (
              <ReportCard
                key={`${r.kind}-${r.targetId}`}
                report={r}
                actions={actions}
                onAsk={setPending}
                onSuspend={setSuspending}
              />
            ))}
            {queue.searches.map((s) => (
              <SearchCard key={s.searchId} search={s} actions={actions} onAsk={setPending} />
            ))}
          </ul>
        </>
      )}
      {suspending ? (
        <SuspendDialog
          name={suspending.name}
          onClose={() => setSuspending(null)}
          onSuspend={async (days, reason) => {
            const { targetId, reportIds, name, photoUrl } = suspending
            const res = await actions.suspend({
              playerId: targetId,
              days,
              reason,
              report: { reportIds, name, photoUrl },
            })
            router.refresh()
            return res
          }}
        />
      ) : null}
      {pending ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open) setPending(null)
          }}
          title={pending.title}
          description={pending.description}
          confirmLabel={pending.label}
          variant={pending.destructive ? 'destructive' : 'default'}
          onConfirm={async () => {
            const res = await pending.run()
            if (res.success) setPending(null)
            // También si falló: pueden haber entrado denuncias nuevas.
            router.refresh()
            return res
          }}
        />
      ) : null}
    </PulsoSection>
  )
}
