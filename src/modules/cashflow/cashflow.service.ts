import { sql } from 'drizzle-orm'
import { cashFlows } from '@/shared/db/schema'
import type { DbTx } from '@/shared/db/client'
import {
  CashFlowIdempotencyConflictError,
  InvalidCashFlowTypeError,
  InvalidCashFlowCategoryError,
} from './cashflow.errors'
import { operatingDayRangeUtc } from '@/shared/time/operating-day'
import { summarizeDayRows } from './day-summary'
import { formatArs } from '@/lib/format'
import type {
  CashFlowType,
  CashFlowCategory,
  CashFlowRow,
  CashFlowListRow,
  DaySummary,
  CreateCashFlowInput,
} from './cashflow.types'

const VALID_COMBOS: Record<CashFlowType, CashFlowCategory[]> = {
  // migr. 066: 'tournament' es un ingreso, y el CHECK de DB lo obliga a venir
  // con tournamentTeamId. La Server Action genérica de Caja NO lo ofrece: el
  // único camino es registerInscriptionPayment.
  income: ['booking', 'product_sale', 'other', 'tournament'],
  adjustment: ['other', 'no_show_correction'],
  // migr. 050: 'operating_expense' queda como legacy válido (el CHECK de DB
  // también lo conserva); la UI nueva solo ofrece las 5 específicas.
  expense: [
    'operating_expense',
    'merchandise',
    'salaries',
    'utilities',
    'maintenance',
    'other_expense',
  ],
}

export function validateCashFlowCombo(type: string, category: string): void {
  if (type !== 'income' && type !== 'adjustment' && type !== 'expense') {
    throw new InvalidCashFlowTypeError()
  }
  const allowed = VALID_COMBOS[type as CashFlowType]
  if (!allowed.includes(category as CashFlowCategory)) {
    throw new InvalidCashFlowCategoryError(type, category)
  }
}

/** Fila que devuelve el query builder de Drizzle: camelCase, fechas ya parseadas. */
function rowToCashFlowRow(r: typeof cashFlows.$inferSelect): CashFlowRow {
  return {
    id: r.id,
    tenantId: r.tenantId,
    type: r.type,
    category: r.category,
    amount: r.amount,
    method: r.method,
    description: r.description,
    bookingId: r.bookingId ?? null,
    settlementId: r.settlementId ?? null,
    tournamentTeamId: r.tournamentTeamId ?? null,
    bookingTeam: (r.bookingTeam as 1 | 2 | null) ?? null,
    bookingPlayerCount: r.bookingPlayerCount ?? null,
    reversesCashFlowId: r.reversesCashFlowId ?? null,
    registeredBy: r.registeredBy,
    occurredAt: r.occurredAt,
    createdAt: r.createdAt,
  }
}

/**
 * B8 — la MISMA tabla leída con SQL crudo NO devuelve esto. `tx.execute()`
 * entrega las claves tal cual las nombra Postgres (snake_case) y las fechas
 * como string, no como Date. `typeof cashFlows.$inferSelect` describe la salida
 * del query builder y NADA más: usarlo sobre un `SELECT *`/`RETURNING *` crudo
 * hace que `r.tenantId` compile y valga `undefined` en runtime.
 */
type CashFlowRawRow = {
  id: string
  tenant_id: string
  type: CashFlowType
  category: CashFlowCategory
  amount: number
  method: CashFlowRow['method']
  description: string
  booking_id: string | null
  settlement_id: string | null
  tournament_team_id: string | null
  booking_team: 1 | 2 | null
  booking_player_count: number | null
  reverses_cash_flow_id: string | null
  registered_by: string
  occurred_at: string
  created_at: string
}

function rawRowToCashFlowRow(r: CashFlowRawRow): CashFlowRow {
  return {
    id: r.id,
    tenantId: r.tenant_id,
    type: r.type,
    category: r.category,
    amount: r.amount,
    method: r.method,
    description: r.description,
    bookingId: r.booking_id,
    settlementId: r.settlement_id ?? null,
    tournamentTeamId: r.tournament_team_id,
    bookingTeam: r.booking_team ?? null,
    bookingPlayerCount: r.booking_player_count ?? null,
    reversesCashFlowId: r.reverses_cash_flow_id ?? null,
    registeredBy: r.registered_by,
    occurredAt: new Date(r.occurred_at),
    createdAt: new Date(r.created_at),
  }
}

/** getCashFlows agrega el nombre de la contraparte (jugador/invitado) vía JOIN. */
type CashFlowListRawRow = CashFlowRawRow & {
  counterpartName: string | null
  voidedAt: string | null
}

function rawRowToCashFlowListRow(r: CashFlowListRawRow): CashFlowListRow {
  return {
    ...rawRowToCashFlowRow(r),
    counterpartName: r.counterpartName,
    voidedAt: r.voidedAt ? new Date(r.voidedAt) : null,
  }
}

export async function createCashFlow(
  tenantId: string,
  staffUserId: string,
  input: CreateCashFlowInput,
  tx: DbTx,
): Promise<CashFlowRow> {
  validateCashFlowCombo(input.type, input.category)

  const occurredAt = input.occurredAt ?? new Date()

  // Fix #55: si el cliente envía una idempotency key, usar ON CONFLICT DO NOTHING
  // para ignorar el segundo insert en caso de doble-submit o reintento de red.
  if (input.clientIdempotencyKey) {
    // La columna (migr. 125) se nombra solo con valor: durante el deploy el código
    // nuevo puede correr un rato contra la base vieja, y la seña del webhook de MP
    // no puede perder su fila por una columna que no usa.
    const hasPlayers = input.bookingPlayerCount !== undefined
    const playerCountColumn = hasPlayers ? sql` booking_player_count,` : sql``
    const playerCountValue = hasPlayers ? sql` ${input.bookingPlayerCount},` : sql``
    const result = await tx.execute<CashFlowRawRow>(sql`
      INSERT INTO cash_flows (
        tenant_id, type, category, amount, method, description,
        booking_id, settlement_id, tournament_team_id, booking_team,${playerCountColumn}
        registered_by, occurred_at, client_idempotency_key
      ) VALUES (
        ${tenantId}, ${input.type}::cashflow_type, ${input.category}::cashflow_category,
        ${input.amount}, ${input.method}::payment_method, ${input.description},
        ${input.bookingId ?? null}, ${input.settlementId ?? null}, ${input.tournamentTeamId ?? null}, ${input.bookingTeam ?? null},${playerCountValue}
        ${staffUserId}, ${occurredAt.toISOString()},
        ${input.clientIdempotencyKey}
      )
      ON CONFLICT (client_idempotency_key) WHERE client_idempotency_key IS NOT NULL DO NOTHING
      RETURNING *
    `)
    const inserted = [...result][0]
    if (inserted) return rawRowToCashFlowRow(inserted)

    // Row already existed — fetch it to return a consistent result. El índice
    // único de client_idempotency_key es GLOBAL (migr. 023), sin tenant_id:
    // filtro explícito SIEMPRE además de RLS (defensa en profundidad, CLAUDE.md
    // — en dev la app conecta como superusuario y RLS no aplica).
    const existingRows = await tx.execute<CashFlowRawRow>(sql`
      SELECT * FROM cash_flows
      WHERE tenant_id = ${tenantId} AND client_idempotency_key = ${input.clientIdempotencyKey}
      LIMIT 1
    `)
    const existing = rawRowToCashFlowRow([...existingRows][0]!)
    // Revisión del PR #326: la fila vieja sólo es "el mismo movimiento" si
    // coincide en lo que define la plata. Este es el último punto donde se
    // puede ver: un `resolveIdempotentCharges` hecho sin lock (o con filas
    // distintas bloqueadas) no ve lo que el primer request todavía no commiteó,
    // y ese reintento termina acá.
    if (
      existing.amount !== input.amount ||
      existing.method !== input.method ||
      existing.type !== input.type ||
      existing.category !== input.category ||
      existing.bookingId !== (input.bookingId ?? null) ||
      existing.settlementId !== (input.settlementId ?? null) ||
      existing.tournamentTeamId !== (input.tournamentTeamId ?? null) ||
      (existing.bookingTeam ?? null) !== (input.bookingTeam ?? null) ||
      (existing.bookingPlayerCount ?? null) !== (input.bookingPlayerCount ?? null)
    ) {
      throw new CashFlowIdempotencyConflictError(existing.amount)
    }
    // Mismo contenido pero ya anulado (migr. 125): devolverlo sería anunciar un cobro
    // que la caja ya no tiene. El reintento tiene que salir con otra clave.
    const reversal = await tx.execute(sql`
      SELECT 1 FROM cash_flows
      WHERE tenant_id = ${tenantId} AND reverses_cash_flow_id = ${existing.id}
      LIMIT 1
    `)
    if ([...reversal].length > 0) throw new CashFlowIdempotencyConflictError(existing.amount)
    return existing
  }

  const rows = await tx
    .insert(cashFlows)
    .values({
      tenantId,
      type: input.type,
      category: input.category,
      amount: input.amount,
      method: input.method,
      description: input.description,
      bookingId: input.bookingId ?? null,
      settlementId: input.settlementId ?? null,
      tournamentTeamId: input.tournamentTeamId ?? null,
      bookingTeam: input.bookingTeam ?? null,
      bookingPlayerCount: input.bookingPlayerCount ?? null,
      registeredBy: staffUserId,
      occurredAt,
    })
    .returning()

  return rowToCashFlowRow(rows[0]!)
}

export type SplitCharge = {
  amount: number
  method: CreateCashFlowInput['method']
  /** Migr. 092. Equipo (1/2) al que se atribuye esta línea de cobro. */
  bookingTeam?: 1 | 2
  /** Migr. 125. Cuántos jugadores pagó esta línea. */
  bookingPlayerCount?: number
}

/**
 * Inserta N `cash_flows`, uno por línea de `charges` — el patrón de "cobro
 * con método mixto" (D2, criterio de salida #3 de Fase 1: docs/planning/
 * 2026-08-01-decisiones-de-fase-v2.md §3). Cada línea es idempotente por
 * separado (`${clientIdempotencyKey}-${i}`), mismo criterio que ya usaba
 * chargeDebtAction (caja/deudas/actions.ts) a mano antes de esta extracción.
 *
 * A propósito NO valida el total contra "lo pendiente": esa regla difiere
 * por entidad (un booking admite pago parcial, un fiado de cantina exige el
 * monto exacto del ticket) y depende del lock que cada caller ya tomó sobre
 * su propia fila ANTES de invocar esto — validarlo acá sería una fuente de
 * verdad paralela a la del caller, que es quien determina qué "correcto"
 * significa para su tabla. Ver la guardia en el caller (ej. settleTab,
 * registerInscriptionPayment).
 */
export async function chargeSplitPayment(
  tenantId: string,
  staffUserId: string,
  charges: SplitCharge[],
  build: (
    charge: SplitCharge,
    index: number,
  ) => Omit<CreateCashFlowInput, 'amount' | 'method' | 'clientIdempotencyKey'>,
  clientIdempotencyKey: string | undefined,
  tx: DbTx,
): Promise<CashFlowRow[]> {
  const rows: CashFlowRow[] = []
  for (let i = 0; i < charges.length; i++) {
    const charge = charges[i]!
    const lineKey = clientIdempotencyKey ? `${clientIdempotencyKey}-${i}` : undefined
    rows.push(
      await createCashFlow(
        tenantId,
        staffUserId,
        {
          ...build(charge, i),
          amount: charge.amount,
          method: charge.method,
          bookingTeam: charge.bookingTeam,
          bookingPlayerCount: charge.bookingPlayerCount,
          clientIdempotencyKey: lineKey,
        },
        tx,
      ),
    )
  }
  return rows
}

/**
 * Fila "viva" de `cash_flows` (migr. 125): ni una anulación ni un cobro anulado.
 *
 * Una anulación es un asiento en contra con el monto en NEGATIVO, así que toda
 * SUMA de `amount` ya da bien sin este filtro (el par suma cero). Este filtro es
 * para lo que LISTA o CUENTA filas: un listado mostraría el par, un COUNT lo
 * contaría dos veces. Nunca filtrar `amount > 0` en su lugar.
 */
export function activeCashFlowSql(alias: string) {
  const a = sql.raw(alias)
  return sql`(${a}.reverses_cash_flow_id IS NULL AND NOT EXISTS (
    SELECT 1 FROM cash_flows rv
    WHERE rv.reverses_cash_flow_id = ${a}.id AND rv.tenant_id = ${a}.tenant_id
  ))`
}

/**
 * Anula un cobro de turno con un asiento en contra (migr. 125): fila nueva, espejo
 * exacto de la original con el monto en negativo y el mismo `occurred_at` (el par cae
 * en la misma noche, hora y día). La original nunca se toca. Va aparte de
 * `createCashFlow` porque ese no admite montos negativos ni debe admitirlos.
 *
 * Idempotente por clave natural: el índice único de `reverses_cash_flow_id` hace que
 * un segundo pedido (o uno en paralelo) no inserte nada. Devuelve el id de la
 * anulación, o `null` si ya existía. El llamador valida antes (lock del turno y del
 * cobro, ventana, estado): el trigger de la base solo garantiza que sea el espejo.
 */
export async function insertCashFlowReversal(
  original: CashFlowRow,
  staffUserId: string,
  tx: DbTx,
): Promise<string | null> {
  const rows = await tx.execute<{ id: string }>(sql`
    INSERT INTO cash_flows (
      tenant_id, type, category, amount, method, description,
      booking_id, settlement_id, tournament_team_id, booking_team, booking_player_count,
      reverses_cash_flow_id, registered_by, occurred_at
    ) VALUES (
      ${original.tenantId}, ${original.type}::cashflow_type, ${original.category}::cashflow_category,
      ${-original.amount}, ${original.method}::payment_method, ${REVERSAL_DESCRIPTION},
      ${original.bookingId}, NULL, NULL, ${original.bookingTeam}, ${original.bookingPlayerCount},
      ${original.id}, ${staffUserId}, ${original.occurredAt.toISOString()}
    )
    ON CONFLICT (reverses_cash_flow_id) WHERE reverses_cash_flow_id IS NOT NULL DO NOTHING
    RETURNING id
  `)
  return [...rows][0]?.id ?? null
}

/** Descripción guardada de una anulación. El libro de Caja no la muestra (marca la original). */
export const REVERSAL_DESCRIPTION = 'Anulación de cobro de turno'

/** Lee un cobro por id, con filtro explícito de complejo, bloqueándolo. */
export async function lockCashFlow(
  tenantId: string,
  cashFlowId: string,
  tx: DbTx,
): Promise<CashFlowRow | null> {
  const rows = await tx.execute<CashFlowRawRow>(sql`
    SELECT * FROM cash_flows
    WHERE id = ${cashFlowId} AND tenant_id = ${tenantId}
    FOR UPDATE
  `)
  const row = [...rows][0]
  return row ? rawRowToCashFlowRow(row) : null
}

/** Si el cobro ya tiene su anulación. Sentencia aparte, después de los locks. */
export async function isCashFlowReversed(
  tenantId: string,
  cashFlowId: string,
  tx: DbTx,
): Promise<boolean> {
  const rows = await tx.execute<{ n: number }>(sql`
    SELECT COUNT(*)::int AS n FROM cash_flows
    WHERE tenant_id = ${tenantId} AND reverses_cash_flow_id = ${cashFlowId}
  `)
  return ([...rows][0]?.n ?? 0) > 0
}

export type ResolvedIdempotentCharges =
  | { ok: true; newChargingCents: number }
  /**
   * `registeredCents` es el monto REAL que ya quedó guardado bajo esa clave.
   * Viaja aparte del mensaje porque no todos los callers devuelven un
   * `ActionResult` con texto listo: los de torneos tiran un error de dominio y
   * la copy la arma `src/app/(admin)/torneos/actions.ts`.
   */
  | { ok: false; registeredCents: number; error: string }

/**
 * Separa, dentro de una tanda de cargos, lo que YA está commiteado bajo esta
 * `clientIdempotencyKey` de lo que es NUEVO — y rechaza el caso en que la misma
 * key vuelve con OTRO contenido.
 *
 * Por qué existe (🔴 1 de la revisión de la tanda #319-#324,
 * `docs/audit/2026-09-16-revision-tanda-319-324.md`): el chequeo anterior
 * miraba sólo si la key de la línea ya existía, nunca el monto. Un reintento
 * tras un error de red con un monto distinto daba `newCharging = 0`, se
 * salteaba entero el `FOR UPDATE` y la validación contra el pendiente, y el
 * `ON CONFLICT DO NOTHING` de `createCashFlow` devolvía la fila VIEJA: la caja
 * se quedaba con el monto viejo mientras la UI cantaba el nuevo.
 *
 * La key NO se rota del lado del cliente ante un error de red, y eso es
 * correcto: no se sabe si el cobro entró, y mandar una key nueva convertiría
 * esa duda en un cobro duplicado seguro. La key se mantiene y la decisión se
 * toma acá, contra lo que hay en la DB:
 *
 *  - key ausente       → línea nueva: suma a `newChargingCents` y el caller la
 *                        valida contra el pendiente recalculado bajo lock.
 *  - key + mismo cobro → reintento legítimo (Fix #55): no se re-valida (el
 *                        pendiente ya bajó por ese mismo cobro) y el
 *                        `ON CONFLICT` deja la fila como está.
 *  - key + otro cobro  → conflicto: se rechaza nombrando el monto REAL ya
 *                        registrado, así el mostrador puede reconciliar en vez
 *                        de creerle a un cartel que miente.
 *
 * El índice único de `client_idempotency_key` es GLOBAL (migr. 023), sin
 * tenant_id: filtro explícito por tenant además de RLS, mismo patrón que
 * `createCashFlow`.
 */
export async function resolveIdempotentCharges(
  tenantId: string,
  charges: readonly SplitCharge[],
  clientIdempotencyKey: string | undefined,
  tx: DbTx,
  /** Con valor, una key registrada contra otro turno no cuenta como este mismo cobro. */
  bookingId?: string,
): Promise<ResolvedIdempotentCharges> {
  if (!clientIdempotencyKey || charges.length === 0) {
    return { ok: true, newChargingCents: charges.reduce((sum, c) => sum + c.amount, 0) }
  }

  const lineKeys = charges.map((_, i) => `${clientIdempotencyKey}-${i}`)
  const committedRows = (await tx.execute(sql`
    SELECT client_idempotency_key AS key, amount, method, booking_team AS "bookingTeam",
           booking_player_count AS "bookingPlayerCount", booking_id AS "bookingId",
           EXISTS (
             SELECT 1 FROM cash_flows r
             WHERE r.tenant_id = ${tenantId} AND r.reverses_cash_flow_id = cf.id
           ) AS reversed
    FROM cash_flows cf
    WHERE cf.tenant_id = ${tenantId}
      AND cf.client_idempotency_key = ANY(ARRAY[${sql.join(
        lineKeys.map((k) => sql`${k}`),
        sql`, `,
      )}])
  `)) as unknown as Array<{
    key: string
    amount: number
    method: string
    bookingTeam: 1 | 2 | null
    bookingPlayerCount: number | null
    bookingId: string | null
    reversed: boolean
  }>
  const committed = new Map(committedRows.map((r) => [r.key, r]))

  let newChargingCents = 0
  for (let i = 0; i < charges.length; i++) {
    const charge = charges[i]!
    const already = committed.get(lineKeys[i]!)
    if (!already) {
      newChargingCents += charge.amount
      continue
    }
    if (
      already.reversed ||
      already.amount !== charge.amount ||
      already.method !== charge.method ||
      (already.bookingTeam ?? null) !== (charge.bookingTeam ?? null) ||
      (already.bookingPlayerCount ?? null) !== (charge.bookingPlayerCount ?? null) ||
      (bookingId !== undefined && already.bookingId !== bookingId)
    ) {
      return {
        ok: false,
        registeredCents: already.amount,
        error: chargeConflictMessage(already.amount),
      }
    }
  }

  return { ok: true, newChargingCents }
}

/** Copy única del conflicto de clave en los cobros de turno. */
export function chargeConflictMessage(registeredCents: number): string {
  return `Este cobro ya se había registrado por ${formatArs(registeredCents)}. Refrescá la pantalla: el saldo del turno ya lo tiene en cuenta.`
}

/**
 * Para el `.catch()` de las Server Actions de cobro de turno: traduce el
 * `CashFlowIdempotencyConflictError` que tira `createCashFlow` a un rechazo con
 * la misma copy que `resolveIdempotentCharges`, y relanza cualquier otro error.
 * Va AFUERA de `withTenantContext`: el throw ya hizo rollback de todo lo que la
 * tx había escrito antes del conflicto.
 */
export function rejectChargeConflict(err: unknown): { success: false; error: string } {
  if (err instanceof CashFlowIdempotencyConflictError) {
    return { success: false, error: chargeConflictMessage(err.registeredCents) }
  }
  throw err
}

/**
 * Los movimientos de UN día operativo, del más nuevo al más viejo.
 *
 * `opts.limit` / `opts.offset` existen porque esta lectura no tenía techo: un
 * sábado de torneo son decenas de filas y las traía todas, para dos superficies
 * que muestran 3 y 25. Vender pide `limit + 1` y usa la fila sobrante para
 * saber si ofrece "Ver todos"; Cuentas pagina con el total de `countCashFlows`.
 */
export async function getCashFlows(
  tenantId: string,
  date: string,
  cutoffMins: number,
  tx: DbTx,
  opts: { limit?: number; offset?: number } = {},
): Promise<CashFlowListRow[]> {
  // Rango UTC sargable en vez de expresión AT TIME ZONE: ver operatingDayRangeUtc
  // (bajo RLS la expresión no entra al índice — hallazgo D3).
  const day = operatingDayRangeUtc(date, cutoffMins)
  // Sin `limit` la consulta queda como estaba: el día entero. Con él, el clamp
  // evita que un `?pagina=` con basura pida el día de un complejo grande.
  const limit = opts.limit == null ? null : Math.min(Math.max(opts.limit, 1), 500)
  const offset = Math.max(opts.offset ?? 0, 0)
  // `cf.*` explícito: con el JOIN, un `SELECT *` pelado pisaría `id` con el de
  // bookings/players. Mismo patrón que getDebts (booking.debts.ts).
  const rows = await tx.execute<CashFlowListRawRow>(
    sql`SELECT cf.*,
          COALESCE(
            NULLIF(TRIM(p.first_name || ' ' || p.last_name), ''),
            b.guest_name,
            sa.contact_name
          ) AS "counterpartName",
          rv.created_at AS "voidedAt"
        FROM cash_flows cf
        LEFT JOIN cash_flows rv ON rv.reverses_cash_flow_id = cf.id AND rv.tenant_id = cf.tenant_id
        LEFT JOIN bookings b ON b.id = cf.booking_id AND b.tenant_id = cf.tenant_id
        LEFT JOIN players p ON p.id = b.player_id
        LEFT JOIN booking_settlements bs ON bs.id = cf.settlement_id AND bs.tenant_id = cf.tenant_id
        LEFT JOIN abonados sa ON sa.id = bs.abonado_id AND sa.tenant_id = bs.tenant_id
        WHERE cf.tenant_id = ${tenantId}
          -- La anulación no es un renglón: la original se muestra anulada (migr. 125).
          AND cf.reverses_cash_flow_id IS NULL
          AND cf.occurred_at >= ${day.fromUtc.toISOString()}
          AND cf.occurred_at < ${day.toUtc.toISOString()}
        ORDER BY cf.occurred_at DESC, cf.id DESC
        ${limit == null ? sql`` : sql`LIMIT ${limit} OFFSET ${offset}`}`,
  )
  return [...rows].map(rawRowToCashFlowListRow)
}

/**
 * Cuántos movimientos tiene el día operativo: el total del paginador de
 * Cuentas ("Mostrando 26–50 de 63"). Mismo rango que `getCashFlows`.
 */
export async function countCashFlows(
  tenantId: string,
  date: string,
  cutoffMins: number,
  tx: DbTx,
): Promise<number> {
  const day = operatingDayRangeUtc(date, cutoffMins)
  const rows = await tx.execute<{ n: number }>(
    sql`SELECT COUNT(*)::int AS n
        FROM cash_flows
        WHERE tenant_id = ${tenantId}
          AND reverses_cash_flow_id IS NULL
          AND occurred_at >= ${day.fromUtc.toISOString()}
          AND occurred_at < ${day.toUtc.toISOString()}`,
  )
  return [...rows][0]?.n ?? 0
}

/**
 * Lo dado por perdido en el día operativo: el mismo corte que `getDaySummary`
 * y `getCashFlows`, contado por el momento en que se tocó el botón
 * (`booking_write_offs.created_at`), igual que la plata cobrada cuenta por
 * cuándo entró. Solo turnos que siguen `completed` (uno pasado a ausente
 * borra su perdido, pero el filtro protege el total ante cualquier resto).
 */
export async function getWrittenOffForDay(
  tenantId: string,
  date: string,
  cutoffMins: number,
  tx: DbTx,
): Promise<{ totalCents: number; count: number }> {
  const day = operatingDayRangeUtc(date, cutoffMins)
  const rows = await tx.execute<{ totalCents: number; count: number }>(
    sql`SELECT COALESCE(SUM(w.amount), 0)::int AS "totalCents", COUNT(*)::int AS count
        FROM booking_write_offs w
        JOIN bookings b ON b.id = w.booking_id AND b.tenant_id = w.tenant_id
        WHERE w.tenant_id = ${tenantId}
          AND b.status = 'completed'
          AND w.created_at >= ${day.fromUtc.toISOString()}
          AND w.created_at < ${day.toUtc.toISOString()}`,
  )
  const row = [...rows][0]
  return { totalCents: row?.totalCents ?? 0, count: row?.count ?? 0 }
}

export async function getDaySummary(
  tenantId: string,
  date: string,
  cutoffMins: number,
  tx: DbTx,
): Promise<DaySummary> {
  // Rango UTC sargable (ver operatingDayRangeUtc / hallazgo D3).
  const day = operatingDayRangeUtc(date, cutoffMins)
  const aggRows = await tx.execute(
    sql`SELECT type, category, method, SUM(amount)::int AS total
        FROM cash_flows
        WHERE tenant_id = ${tenantId}
          AND occurred_at >= ${day.fromUtc.toISOString()}
          AND occurred_at < ${day.toUtc.toISOString()}
        GROUP BY type, category, method`,
  )

  return summarizeDayRows(
    date,
    aggRows as unknown as Array<{ type: string; category: string; method: string; total: number }>,
  )
}
