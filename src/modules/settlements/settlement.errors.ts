export class SettlementValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SettlementValidationError'
  }
}

export class SettlementConflictError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SettlementConflictError'
  }
}

/**
 * "Cobrar juntos": lo que faltaba (o lo ya cobrado) de esos turnos no es lo que el
 * staff vio al armar el cobro. Es un conflicto: no se anotó nada. Trae el saldo de
 * ahora para que la pantalla se ponga al día. `message` es el texto que lee el staff.
 */
export class SettlementBalanceChangedError extends SettlementConflictError {
  readonly pendingCents: number
  readonly paidCents: number

  constructor(message: string, now: { pendingCents: number; paidCents: number }) {
    super(message)
    this.name = 'SettlementBalanceChangedError'
    this.pendingCents = now.pendingCents
    this.paidCents = now.paidCents
  }
}

export class SettlementNotFoundError extends Error {
  constructor(id: string) {
    super(`Acuerdo ${id} no encontrado.`)
    this.name = 'SettlementNotFoundError'
  }
}
