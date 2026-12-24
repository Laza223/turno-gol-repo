/**
 * `/v1/payments/search` devuelve una página. Sin recorrerlas todas, el historial
 * de cobros de un complejo y las conciliaciones ven solo las primeras.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type * as MercadoPago from 'mercadopago'

const { search } = vi.hoisted(() => ({ search: vi.fn() }))

vi.mock('mercadopago', async (importOriginal) => {
  const actual = await importOriginal<typeof MercadoPago>()
  return {
    ...actual,
    Payment: class {
      search = search
    },
  }
})

import { MercadoPagoGateway } from '@/modules/payments/mp-gateway.implementation'

const gateway = new MercadoPagoGateway('token-en-claro', { plaintextToken: true })

const pago = (id: number) => ({ id, status: 'approved', transaction_amount: 100 })
const pagos = (desde: number, cuantos: number) =>
  Array.from({ length: cuantos }, (_, i) => pago(desde + i))

type Pedido = { options: { limit: number; offset: number } }

/** MP de mentira con `total` pagos, que respeta `limit` y `offset`. */
function conPagos(total: number, { informaTotal = true } = {}) {
  search.mockImplementation(async ({ options }: Pedido) => ({
    results: pagos(1, total).slice(options.offset, options.offset + options.limit),
    ...(informaTotal ? { paging: { total, ...options } } : {}),
  }))
}

const offsets = () => search.mock.calls.map((c) => (c[0] as Pedido).options.offset)

beforeEach(() => {
  search.mockReset()
})

describe('searchPaymentsByReference: todas las páginas', () => {
  it('pide de a 50 hasta completar el total y devuelve todos en orden', async () => {
    conPagos(120)

    const res = await gateway.searchPaymentsByReference('ref-1')

    expect(res).toHaveLength(120)
    expect(res.map((r) => r.mpPaymentId).slice(0, 2)).toEqual(['1', '2'])
    expect(res.at(-1)?.mpPaymentId).toBe('120')
    expect(offsets()).toEqual([0, 50, 100])
    expect(search.mock.calls[0]![0]).toEqual({
      options: {
        criteria: 'desc',
        sort: 'date_created',
        external_reference: 'ref-1',
        limit: 50,
        offset: 0,
      },
    })
  })

  it('una sola página: un solo pedido', async () => {
    conPagos(3)

    expect(await gateway.searchPaymentsByReference('ref-1')).toHaveLength(3)
    expect(search).toHaveBeenCalledTimes(1)
  })

  it('sin `paging` en la respuesta, corta en la primera página incompleta', async () => {
    conPagos(70, { informaTotal: false })

    expect(await gateway.searchPaymentsByReference('ref-1')).toHaveLength(70)
    expect(offsets()).toEqual([0, 50])
  })

  it('un pago que corre las páginas no sale repetido', async () => {
    search
      .mockResolvedValueOnce({ results: pagos(1, 50), paging: { total: 51 } })
      .mockResolvedValueOnce({ results: [pago(50), pago(51)], paging: { total: 52 } })

    const res = await gateway.searchPaymentsByReference('ref-1')

    expect(res).toHaveLength(51)
    expect(new Set(res.map((r) => r.mpPaymentId)).size).toBe(51)
  })

  it('tiene tope: no pagina para siempre', async () => {
    search.mockImplementation(async ({ options }: Pedido) => ({
      results: pagos(options.offset + 1, 50),
      paging: { total: 1_000_000 },
    }))

    const res = await gateway.searchPaymentsByReference('ref-1')

    expect(res).toHaveLength(1000)
    expect(search).toHaveBeenCalledTimes(20)
  })

  it('si falla una página, falla la búsqueda entera (no devuelve medio historial)', async () => {
    search
      .mockResolvedValueOnce({ results: pagos(1, 50), paging: { total: 80 } })
      .mockRejectedValueOnce(new Error('MP caído'))

    await expect(gateway.searchPaymentsByReference('ref-1')).rejects.toThrow(/search MP payments/)
  })
})
