'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { captureClientException } from '@/lib/sentry-client'
import { MagnifyingGlassIcon, MinusIcon, PlusIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Notice } from '@/components/ui/notice'
import { toast } from '@/hooks/use-toast'
import { formatArs } from '@/lib/format'
import { normalizeForSearch } from '@/lib/search'
import { cn } from '@/lib/utils'
import type { CanteenProductRow } from '@/modules/canteen/canteen.types'
import { canteenStockBadge, stockBadgeToneClass } from '../../caja/caja-lib'
import type { CreateTabAction } from '../../caja/cantina/TicketPanel'

type ListCanteenCatalog = () => Promise<
  { success: true; products: CanteenProductRow[] } | { success: false; error: string }
>

/**
 * Anotar un consumo a un turno. Sin `debtorName` a propósito: lo arma el servidor
 * con la cancha y la hora, así que el cliente no manda ningún nombre.
 */
type CreateTabForBooking = (input: {
  lines: { productId: string; qty: number }[]
  clientIdempotencyKey: string
  bookingId: string
}) => ReturnType<CreateTabAction>

export type CanteenPickerActions = {
  listCatalogAction: ListCanteenCatalog
  createTabAction: CreateTabForBooking
}

/**
 * "+ Cantina" de la Caja Rápida (docs/producto/caja-y-cantina.md): sumar lo
 * que pidieron al turno sin salir del cobro. Es una vista del mismo modal, no otro
 * modal: en el celular un desplegable con buscador chocaba con el teclado.
 *
 * Solo ANOTA al turno (`createTab`, sin caja): se cobra junto con el cierre de la
 * cuenta. Para cobrar algo suelto en el momento está Vender (decisión del dueño).
 * Sin botón verde: el verde del modal es el de cobrar.
 *
 * El catálogo se pide al abrir (el stock cambia toda la noche). La clave de la tanda
 * se conserva hasta que sale bien: un reintento tras un corte no anota dos veces.
 */
export function CanteenPicker({
  bookingId,
  actions,
  onDone,
  onBusyChange,
}: {
  bookingId: string
  actions: CanteenPickerActions
  /** Se anotó (o se volvió sin anotar): el modal vuelve al cobro. */
  onDone: (noted: boolean) => void
  /** Mientras viaja la tanda no se puede volver ni cerrar. */
  onBusyChange: (busy: boolean) => void
}) {
  const [products, setProducts] = useState<CanteenProductRow[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [qty, setQty] = useState<Record<string, number>>({})
  const [error, setError] = useState<string | null>(null)
  // La clave de la tanda no se dibuja: un ref, rotado solo cuando la tanda entró.
  const keyRef = useRef<string | null>(null)
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    let alive = true
    actions
      .listCatalogAction()
      .then((res) => {
        if (!alive) return
        if (res.success) setProducts(res.products.filter((p) => p.isActive))
        else setLoadError(res.error)
      })
      .catch((err: unknown) => {
        captureClientException(err)
        if (alive)
          setLoadError('No pudimos cargar los productos. Revisá tu internet y probá de nuevo.')
      })
    return () => {
      alive = false
    }
  }, [actions])

  const needle = normalizeForSearch(query.trim())
  const visible = (products ?? []).filter(
    (p) => !needle || normalizeForSearch(p.name).includes(needle),
  )
  const lines = Object.entries(qty)
    .filter(([, n]) => n > 0)
    .map(([productId, n]) => ({ productId, qty: n }))
  const total = lines.reduce(
    (sum, l) => sum + (products?.find((p) => p.id === l.productId)?.price ?? 0) * l.qty,
    0,
  )

  function bump(product: CanteenProductRow, delta: number) {
    setError(null)
    setQty((prev) => {
      const current = prev[product.id] ?? 0
      const cap = product.stock ?? Number.POSITIVE_INFINITY
      const next = Math.max(0, Math.min(cap, current + delta))
      return { ...prev, [product.id]: next }
    })
  }

  function submit() {
    if (lines.length === 0 || pending) return
    setError(null)
    onBusyChange(true)
    keyRef.current ??= crypto.randomUUID()
    const key = keyRef.current
    startTransition(async () => {
      try {
        const res = await actions.createTabAction({ lines, clientIdempotencyKey: key, bookingId })
        startTransition(() => {
          onBusyChange(false)
          if (!res.success) {
            setError(res.error)
            return
          }
          keyRef.current = null
          toast({ title: `Sumaste ${formatArs(total)} a la cuenta del turno`, variant: 'success' })
          onDone(true)
        })
      } catch (err) {
        captureClientException(err)
        startTransition(() => {
          onBusyChange(false)
          setError(
            'Se cortó la conexión. Probá de nuevo: si ya se había sumado, no se suma dos veces.',
          )
        })
      }
    })
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {loadError && <Notice tone="error">{loadError}</Notice>}
      {!loadError && !products && (
        <p className="text-sm text-muted-foreground">Cargando productos...</p>
      )}
      {products && (
        <>
          <div className="relative">
            <MagnifyingGlassIcon
              aria-hidden
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar producto"
              aria-label="Buscar producto"
              className="pl-9"
            />
          </div>
          {visible.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {products.length === 0
                ? 'Todavía no cargaste productos.'
                : 'No hay productos con ese nombre.'}
            </p>
          ) : (
            <ul className="-mx-1 flex max-h-72 flex-col overflow-y-auto px-1">
              {visible.map((p) => {
                const n = qty[p.id] ?? 0
                const badge = canteenStockBadge(p.stock, p.minStock)
                const soldOut = p.stock !== null && p.stock <= 0
                return (
                  <li
                    key={p.id}
                    className="flex min-h-12 items-center justify-between gap-2 border-b border-border last:border-b-0"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-foreground">
                        {p.name}
                      </span>
                      <span className="block text-xs tabular-nums text-muted-foreground">
                        {formatArs(p.price)}
                        {badge && badge.tone !== 'ok' && (
                          <span className={cn('ml-1.5', stockBadgeToneClass(badge.tone))}>
                            · {badge.label}
                          </span>
                        )}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1">
                      <Button
                        type="button"
                        variant="secondary"
                        size="icon"
                        aria-label={`Uno menos de ${p.name}`}
                        disabled={n === 0 || pending}
                        onClick={() => bump(p, -1)}
                      >
                        <MinusIcon aria-hidden />
                      </Button>
                      <output
                        aria-live="polite"
                        aria-label={`${n} de ${p.name}`}
                        className="w-6 text-center text-sm font-semibold tabular-nums"
                      >
                        {n}
                      </output>
                      <Button
                        type="button"
                        variant="secondary"
                        size="icon"
                        aria-label={`Uno más de ${p.name}`}
                        disabled={soldOut || pending || (p.stock !== null && n >= p.stock)}
                        onClick={() => bump(p, 1)}
                      >
                        <PlusIcon aria-hidden />
                      </Button>
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
      {error && <Notice tone="error">{error}</Notice>}
      <Button
        type="button"
        variant="outline"
        onClick={submit}
        disabled={lines.length === 0 || pending}
        aria-busy={pending || undefined}
        className="w-full"
      >
        {pending
          ? 'Sumando…'
          : lines.length === 0
            ? 'Elegí qué pidieron'
            : `Sumar ${formatArs(total)} a la cuenta`}
      </Button>
    </div>
  )
}
