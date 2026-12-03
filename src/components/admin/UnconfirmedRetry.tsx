/** La frase de un envío sin respuesta; `what` es qué se mandó ("la venta de $ 3.000"). */
export function unconfirmedMessage(what: string): string {
  return `Se cortó la conexión y no sabemos si ${what} entró. Reintentá antes de cargar otra cosa: si ya había entrado, no se registra dos veces.`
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
  where?: 'Caja' | 'Movimientos de stock'
}) {
  return (
    <div className="flex flex-col items-center gap-1">
      <p className="text-center text-xs text-muted-foreground">
        Si descartás, fijate en {where} si ya figura antes de cargarlo de nuevo. Podría quedar dos
        veces.
      </p>
      <button
        type="button"
        onClick={onDiscard}
        disabled={disabled}
        className="min-h-11 rounded-md px-3 text-sm font-semibold text-foreground underline underline-offset-2 transition-colors hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 md:min-h-9"
      >
        Descartar
      </button>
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
  where?: 'Caja' | 'Movimientos de stock'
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
      {rejection && (
        <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">
          {rejection}
        </p>
      )}
      <p role="alert" className="text-sm text-red-700 dark:text-red-400">
        {unconfirmedMessage(what)}
      </p>
      <button
        type="button"
        onClick={onRetry}
        disabled={isPending}
        className="h-12 w-full rounded-md bg-primary text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60"
      >
        {isPending ? 'Reintentando…' : retryLabel}
      </button>
      {rejection && <DiscardRetry disabled={isPending} onDiscard={onDiscard} where={where} />}
    </div>
  )
}
