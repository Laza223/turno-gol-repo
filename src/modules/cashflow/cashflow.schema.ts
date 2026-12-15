import { z } from 'zod'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const uuid = z.string().regex(UUID_RE, 'UUID inválido')

// ── Output (response) contracts — docs/producto/caja-y-cantina.md ────────────────────────────────────
// Mirror the cashflow domain rows (cashflow.types.ts) as serialized over the wire
// (Date → ISO string). `z.strictObject` so a new/renamed field surfaces as drift.

// POST /api/cash-flows → `{ data: CashFlowRow }`.
const cashFlowRowResponseSchema = z.strictObject({
  id: uuid,
  tenantId: uuid,
  type: z.enum(['income', 'adjustment', 'expense']),
  category: z.enum([
    'booking',
    'product_sale',
    'other',
    'no_show_correction',
    'operating_expense',
    // migr. 050
    'merchandise',
    'salaries',
    'utilities',
    'maintenance',
    'other_expense',
    // migr. 066
    'tournament',
  ]),
  amount: z.number().int(),
  method: z.enum(['cash', 'transfer', 'mercadopago', 'other']),
  description: z.string(),
  bookingId: uuid.nullable(),
  settlementId: uuid.nullable(),
  tournamentTeamId: uuid.nullable(),
  bookingTeam: z.union([z.literal(1), z.literal(2)]).nullable(),
  bookingPlayerCount: z.number().int().nullable(),
  reversesCashFlowId: uuid.nullable(),
  registeredBy: z.string(),
  occurredAt: z.string(),
  createdAt: z.string(),
})

export const cashFlowResponseSchema = z.strictObject({ data: cashFlowRowResponseSchema })
