import { dayPhrase, needLabel, signupsLabel } from '@/modules/match-calls/match-call-display'
import type { RequesterMatchCall } from '@/modules/match-calls/match-call.types'
import type { ActionResult } from '@/shared/types/action-result'
import { MatchCallForm } from '../../MatchCallForm'
import { MatchCallShell } from '../../MatchCallShell'

/**
 * La página de quien pidió el aviso, desde el link privado que le manda el complejo: cerrarlo o
 * sacar su número, sin cuenta. No dice quiénes se anotaron, solo cuántos.
 */
export function RequesterView({
  call,
  now,
  closeAction,
  removeNumberAction,
}: {
  call: RequesterMatchCall
  now: Date
  closeAction: () => Promise<ActionResult>
  removeNumberAction: () => Promise<ActionResult>
}) {
  const need = needLabel(call)

  if (!call.isOpen) {
    return (
      <MatchCallShell
        kicker="Tu aviso"
        title={call.found ? 'Listo, cerramos tu aviso' : 'Tu aviso ya se cerró'}
      >
        <p className="rv-sub mb-6 text-center">
          Nadie más se puede anotar.{' '}
          {call.numberEnding === null
            ? 'Tu número ya no está en el aviso.'
            : 'Tu número ya no se le muestra a nadie.'}
        </p>
        {call.numberEnding !== null && (
          <MatchCallForm
            action={removeNumberAction}
            label="Borrar mi número ahora"
            pendingLabel="Borrando..."
            variant="pill-link"
          />
        )}
      </MatchCallShell>
    )
  }

  return (
    <MatchCallShell
      kicker="Tu aviso"
      title={`Buscás ${need} para ${dayPhrase(call.startsAt, now)}`}
      startsAt={call.startsAt}
    >
      <div className="sb-card">
        <div>
          <b>{signupsLabel(call.kind, call.signups)}</b>
          <p className="rv-small mt-1">
            {call.numberEnding
              ? `Te van a escribir por WhatsApp al número terminado en ${call.numberEnding}.`
              : 'Tu número no está en el aviso. Los que se anoten le escriben al complejo.'}
          </p>
        </div>
      </div>
      <div className="rv-stack">
        <MatchCallForm
          action={closeAction}
          label={`Ya conseguí ${call.kind === 'players' ? 'jugadores' : need}`}
          pendingLabel="Cerrando..."
        />
        <p className="sb-note">El aviso se cierra y nadie más se anota.</p>
        {call.numberEnding && (
          <>
            <MatchCallForm
              action={removeNumberAction}
              label="Sacar mi número"
              pendingLabel="Sacando..."
              variant="pill-link"
            />
            <p className="sb-note">
              Si lo sacás, los que se anoten le escriben al complejo. Quien ya se anotó pudo haberlo
              guardado.
            </p>
          </>
        )}
      </div>
    </MatchCallShell>
  )
}
