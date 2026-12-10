import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/notice'

/** La frase de un envío sin respuesta; `what` es qué se mandó ("la venta de $ 3.000"). */
export function unconfirmedMessage(what: string): string {
  return `Se cortó la conexión y no sabemos si ${what} entró. Reintentá antes de cargar otra cosa: si ya había entrado, no se registra dos veces.`
}

/** Texto aprobado por el dueño (2026-12-09): el cartel y el aviso de la Grilla. */
export const SETTLEMENT_IN_DOUBT_TEXT =
  'Este turno es de un turno fijo con un saldado sin confirmar. Resolvelo en Turnos fijos (reintentá o descartá) antes de cobrarlo.'

/**
 * Lo que se ve en lugar del cobro de un turno cuyo turno fijo tiene un saldado sin
 * confirmar: el reintento de ese saldado puede cobrar este turno, y cobrarlo suelto
 * lo dejaría cobrado dos veces. La salida (reintentar o descartar) está en Turnos fijos.
 */
export function SettlementInDoubtNotice() {
  return <Notice tone="error">{SETTLEMENT_IN_DOUBT_TEXT}</Notice>
}

/**
 * La otra salida de un envío sin confirmar: va abajo del botón de reintentar y avisa
 * el riesgo. En `/caja` se dibuja solo si rechazaron el reintento sin poder fijarse
 * si el primero había entrado (ese motivo puede no irse nunca: sin permiso, plan
 * frenado). En el cobro de un turno está siempre (decisión del dueño, 2026-12-03):
 * un cobro de turno no se anula, así que un toque por error no puede quedar obligado
 * a reintentarse.
 */
export function DiscardRetry({
  disabled,
  onDiscard,
  where = 'Caja',
}: {
  disabled: boolean
  onDiscard: () => void
  /** La pantalla donde se ve si lo enviado ya figura. */
  where?: 'Caja' | 'Movimientos de stock' | 'Turnos fijos'
}) {
  return (
    <div className="flex flex-col items-center gap-1">
      <p className="text-center text-xs text-muted-foreground">
        Si descartás, fijate en {where} si ya figura antes de cargarlo de nuevo. Podría quedar dos
        veces.
      </p>
      <Button type="button" variant="link" onClick={onDiscard} disabled={disabled}>
        Descartar
      </Button>
    </div>
  )
}

/**
 * Lo que muestra un diálogo de `/caja` mientras un envío quedó sin respuesta
 * (`useUnconfirmedSubmit`): no se sabe si entró, y lo que se puede hacer es
 * reintentar ESE mismo envío. Reemplaza al formulario en vez de deshabilitarlo:
 * los campos pueden no coincidir con lo que se mandó (se reinician al reabrir el
 * diálogo), y el reintento manda lo guardado. Si rechazaron el reintento
 * (`rejection`), se muestra el motivo y se puede descartar.
 */
export function UnconfirmedRetry({
  what,
  retryLabel,
  isPending,
  onRetry,
  rejection,
  onDiscard,
  where,
}: {
  /** Ver `DiscardRetry`. */
  where?: 'Caja' | 'Movimientos de stock' | 'Turnos fijos'
  /** Qué se mandó: ver `unconfirmedMessage`. */
  what: string
  retryLabel: string
  isPending: boolean
  onRetry: () => void
  /** `retryRejection` del hook. */
  rejection: string | null
  onDiscard: () => void
}) {
  return (
    <div className="space-y-3">
      {/* Un solo aviso de error (avisos, 2026-12-04): si rechazaron el reintento, el motivo va de
          título y la frase de siempre abajo. */}
      <Notice tone="error" title={rejection ?? undefined}>
        {unconfirmedMessage(what)}
      </Notice>
      <Button type="button" onClick={onRetry} disabled={isPending} className="w-full">
        {isPending ? 'Reintentando…' : retryLabel}
      </Button>
      {rejection && <DiscardRetry disabled={isPending} onDiscard={onDiscard} where={where} />}
    </div>
  )
}
