/**
 * Contrato de retorno de las Server Actions que consume la UI.
 *
 * Es el shape que el repo ya usa en ~495 lugares (`{ success: false, error }`),
 * escrito UNA vez. Lo que arregla no es la duplicación sino la VERSIÓN LAXA que
 * se había copiado a mano en decenas de archivos:
 *
 *     { success: boolean; error?: string }   // ❌ no discrimina
 *
 * Con esa forma, `error` es opcional en las DOS ramas: TypeScript acepta
 * `{ success: false }` sin motivo, y después la UI muestra un modal vacío o un
 * "No se pudo completar la acción" genérico donde había un error real que
 * contar. La unión discriminada hace que el compilador exija el motivo justo
 * cuando la acción falla, y que `res.error` sea `string` (no `string |
 * undefined`) apenas se chequea `res.success === false`.
 *
 * El payload de la rama exitosa va INLINE, que es como ya lo escriben los
 * aliases del repo:
 *
 *     type UploadPhotoActionResult = ActionResult<{ url: string }>
 *     type SupportActionResult = ActionResult<{ message?: string }>
 *
 * Los aliases locales que ya son uniones discriminadas correctas no necesitan
 * migrarse: son estructuralmente compatibles. Re-expresarlos con este genérico
 * es oportunístico, al tocar el archivo por otro motivo.
 */
export type ActionResult<TExtra extends object = Record<never, never>> =
  | ({ success: true } & TExtra)
  | { success: false; error: string }

/**
 * Rechazo contestado SIN haber mirado la clientIdempotencyKey (rol, estado del
 * plan, límite de pedidos, función apagada). No dice nada sobre un envío anterior
 * con esa misma clave: quien estaba reintentando tiene que conservarla, o lo
 * próximo que mande se puede registrar dos veces. Es asignable a la rama de fallo
 * de cualquier `ActionResult`.
 *
 * Lo contestan así las Server Actions cuya pantalla rota la clave ante una
 * respuesta (las de `useUnconfirmedSubmit` y `useSlotCharges`); la lista la fija
 * `tests/unit/unchecked-key-rejection.test.ts`.
 */
type UncheckedKeyRejection = { success: false; error: string; keyUnchecked: true }

export function rejectUncheckedKey(error: string): UncheckedKeyRejection {
  return { success: false, error, keyUnchecked: true }
}

export function isUncheckedKeyRejection(res: unknown): res is UncheckedKeyRejection {
  return (
    typeof res === 'object' && res !== null && 'keyUnchecked' in res && res.keyUnchecked === true
  )
}

/**
 * Reintento de un cobro de turno que no se anotó porque lo que falta ya no es lo que
 * faltaba cuando salió el primer envío. La clave se miró y no estaba registrada: no
 * queda nada en duda, y quien reintentaba tiene que releer el saldo.
 */
type ChangedBalanceRejection = { success: false; error: string; balanceChanged: true }

export function rejectChangedBalance(error: string): ChangedBalanceRejection {
  return { success: false, error, balanceChanged: true }
}

export function isChangedBalanceRejection(res: unknown): res is ChangedBalanceRejection {
  return (
    typeof res === 'object' &&
    res !== null &&
    'balanceChanged' in res &&
    res.balanceChanged === true
  )
}
