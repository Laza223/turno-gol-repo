/**
 * Helpers puros de la vista Caja (pages/caja.md). Contratos §8.3 (fecha humana,
 * ISO prohibido cara al usuario), §2.5 (signos), §4 (orden de arqueo) y la
 * heurística de cierre sin arqueo (§5).
 */
import { describe, expect, it } from 'vitest'
import { filterChipClass } from '@/components/ui/view-switch'
import {
  addDays,
  buildDelta,
  canteenStockBadge,
  categoryLabel,
  chipClass,
  countLowStock,
  formatTimeArt,
  mediumDateLabel,
  methodBreakdown,
  movementTitle,
  nightsOfStockLeft,
  operatingDayLabel,
  parseCajaDay,
  shortDateLabel,
  signedArs,
} from '@/app/(admin)/caja/caja-lib'

// Intl es-AR usa espacio no separable tras "$"; normalizar para comparar.
const flat = (s: string) => s.replace(/ /g, ' ')

describe('canteenStockBadge', () => {
  it('devuelve null cuando el producto no controla stock (null/undefined)', () => {
    expect(canteenStockBadge(undefined)).toBeNull()
    expect(canteenStockBadge(null)).toBeNull()
    expect(canteenStockBadge(null, 5)).toBeNull()
  })

  it('marca "Agotado" (out) en 0 o negativo, con o sin minStock cargado', () => {
    expect(canteenStockBadge(0)).toEqual({ label: 'Agotado', tone: 'out' })
    expect(canteenStockBadge(0, 5)).toEqual({ label: 'Agotado', tone: 'out' })
    expect(canteenStockBadge(-2)).toEqual({ label: 'Agotado', tone: 'out' })
  })

  it('sin minStock cargado (null) nunca hay alerta "low" — solo el corte en 0', () => {
    expect(canteenStockBadge(1, null)).toEqual({ label: 'Stock 1', tone: 'ok' })
    expect(canteenStockBadge(1)).toEqual({ label: 'Stock 1', tone: 'ok' })
  })

  it('con minStock explícito: stock <= minStock marca "Quedan N" (low)', () => {
    expect(canteenStockBadge(1, 5)).toEqual({ label: 'Quedan 1', tone: 'low' })
    expect(canteenStockBadge(5, 5)).toEqual({ label: 'Quedan 5', tone: 'low' })
  })

  it('stock por encima de minStock (o sin minStock) marca "Stock N" (ok)', () => {
    expect(canteenStockBadge(6, 5)).toEqual({ label: 'Stock 6', tone: 'ok' })
    expect(canteenStockBadge(20)).toEqual({ label: 'Stock 20', tone: 'ok' })
  })
})

/**
 * El contador del punto de aviso tiene que decir lo MISMO que los badges de las
 * filas: si uno cuenta 2 y las filas muestran 3 en ámbar, nadie vuelve a
 * creerle al aviso. Por eso cada caso de acá es un caso de `canteenStockBadge`.
 */
describe('countLowStock', () => {
  const p = (stock: number | null, minStock: number | null, isActive = true) => ({
    stock,
    minStock,
    isActive,
  })

  it('cuenta lo que el badge marca "Quedan N" y "Agotado"', () => {
    expect(countLowStock([p(1, 5), p(5, 5), p(0, 5)])).toBe(3)
  })

  it('un agotado SIN mínimo cargado también cuenta: es el caso más urgente', () => {
    expect(countLowStock([p(0, null), p(-1, null)])).toBe(2)
  })

  it('no cuenta lo que el badge marca "Stock N" ni lo que no controla stock', () => {
    expect(countLowStock([p(6, 5), p(1, null), p(null, null), p(null, 5)])).toBe(0)
  })

  it('un producto pausado no pide reposición', () => {
    expect(countLowStock([p(0, 5, false), p(1, 5, false)])).toBe(0)
  })
})

describe('nightsOfStockLeft', () => {
  it('reparte la venta de la semana en siete noches y redondea para abajo', () => {
    // La Imperial del piloto: 55 en stock, 48 vendidas en 7 días (~6,9 por noche).
    expect(nightsOfStockLeft(55, 48)).toBe(8)
    expect(nightsOfStockLeft(7, 7)).toBe(7)
  })

  it('0 cuando no alcanza para una noche entera (y un agotado)', () => {
    expect(nightsOfStockLeft(3, 42)).toBe(0)
    expect(nightsOfStockLeft(0, 10)).toBe(0)
    expect(nightsOfStockLeft(-2, 10)).toBe(0)
  })

  it('sin ritmo que medir no inventa un número', () => {
    expect(nightsOfStockLeft(5, 0)).toBeNull()
    expect(nightsOfStockLeft(null, 12)).toBeNull()
  })
})

describe('mediumDateLabel', () => {
  it('formatea "YYYY-MM-DD" al formato medio §8.3 sin ISO ni coma', () => {
    // 2026-07-02 cae jueves (verificado — no copiar el ejemplo ilustrativo del spec).
    expect(mediumDateLabel('2026-07-02')).toBe('jue 2 de julio')
    expect(mediumDateLabel('2026-01-01')).toBe('jue 1 de enero')
  })

  it('addDays cruza meses y años sin depender de la TZ del host', () => {
    expect(addDays('2026-07-01', -1)).toBe('2026-06-30')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('formatTimeArt: 24h SIEMPRE §8.3, aun en ICUs que resuelven es-AR como 12h', () => {
    expect(formatTimeArt(new Date('2026-06-11T02:40:00Z'))).toBe('23:40') // 23:40 ART del día 10
    expect(formatTimeArt(new Date('2026-06-11T03:05:00Z'))).toBe('00:05') // medianoche → 00, no 24
  })
})

describe('shortDateLabel', () => {
  it('fecha corta de las flechas de Cuentas: día, número y mes en tres letras', () => {
    expect(shortDateLabel('2026-09-24')).toBe('jue 24 sep')
    expect(shortDateLabel('2026-07-02')).toBe('jue 2 jul')
  })
})

describe('parseCajaDay', () => {
  const TODAY = '2026-09-25'

  it('un día pasado válido se respeta; hoy es hoy', () => {
    expect(parseCajaDay('2026-09-20', TODAY)).toBe('2026-09-20')
    expect(parseCajaDay('2024-02-29', TODAY)).toBe('2024-02-29')
    expect(parseCajaDay(TODAY, TODAY)).toBe(TODAY)
  })

  it('sin parámetro, mal escrito o del futuro vuelve a hoy', () => {
    for (const raw of [undefined, '', 'ayer', '2026-9-1', '2026-09-20T00:00', '2026-10-01']) {
      expect(parseCajaDay(raw, TODAY)).toBe(TODAY)
    }
  })

  it('una fecha imposible vuelve a hoy sin tirar (mes 13 o 00, día 00, 30 de febrero)', () => {
    for (const raw of ['2026-13-01', '2026-00-10', '2026-01-00', '2026-02-30', '2025-02-29']) {
      expect(parseCajaDay(raw, TODAY)).toBe(TODAY)
    }
  })
})

describe('operatingDayLabel', () => {
  it('sin corte nocturno el día ES el calendario: la coletilla no aparece', () => {
    // cutoffMins 0 es la inmensa mayoría de los complejos (closesNextDay=false).
    // Decir "desde las 00:00" ahí no informa nada y suma ruido.
    expect(operatingDayLabel('2026-07-02', 0)).toBe('jue 2 de julio')
  })

  it('con corte nocturno dice desde qué hora arranca el día de trabajo', () => {
    expect(operatingDayLabel('2026-07-02', 360)).toBe('jue 2 de julio · desde las 06:00')
    expect(operatingDayLabel('2026-07-02', 90)).toBe('jue 2 de julio · desde las 01:30')
  })

  it('un cutoff negativo no puede escribir una hora inventada', () => {
    // Defensivo: nightCutoffMins nunca devuelve negativo, pero un label es lo
    // último que debería inventar un horario si alguna vez lo hiciera.
    expect(operatingDayLabel('2026-07-02', -30)).toBe('jue 2 de julio')
  })
})

describe('methodBreakdown', () => {
  it('ordena en orden de arqueo (efectivo primero) y omite métodos sin movimientos', () => {
    const rows = methodBreakdown({ mercadopago: 500, cash: 1000 })
    expect(rows.map((r) => r.key)).toEqual(['cash', 'mercadopago'])
    expect(rows[0]).toEqual({ key: 'cash', label: 'Efectivo', total: 1000 })
  })

  it('sin movimientos devuelve vacío (la sección no se renderiza)', () => {
    expect(methodBreakdown({})).toEqual([])
  })
})

describe('categoryLabel', () => {
  it('traduce todos los ENUMs', () => {
    expect(categoryLabel('income', 'booking')).toBe('Reserva')
    expect(categoryLabel('income', 'product_sale')).toBe('Cantina')
    expect(categoryLabel('expense', 'operating_expense')).toBe('Gasto operativo')
    expect(categoryLabel('adjustment', 'no_show_correction')).toBe('Corrección por ausencia')
  })

  it('desambigua "other" según el tipo', () => {
    expect(categoryLabel('income', 'other')).toBe('Otro ingreso')
    expect(categoryLabel('adjustment', 'other')).toBe('Ajuste')
  })

  // migr. 050 — las 5 categorías de gasto nuevas que la UI SÍ ofrece
  // (operating_expense queda arriba como legacy display-only).
  it('traduce las 5 categorías de gasto nuevas (migr. 050)', () => {
    expect(categoryLabel('expense', 'merchandise')).toBe('Mercadería')
    expect(categoryLabel('expense', 'salaries')).toBe('Sueldos')
    expect(categoryLabel('expense', 'utilities')).toBe('Servicios')
    expect(categoryLabel('expense', 'maintenance')).toBe('Mantenimiento')
    expect(categoryLabel('expense', 'other_expense')).toBe('Otro gasto')
  })
})

describe('movementTitle', () => {
  it('reemplaza el UUID crudo de la seña por un título legible', () => {
    expect(movementTitle('Seña — turno 8f5b1c1e-1111-4a2b-9c3d-000000000000')).toBe(
      'Seña del turno',
    )
  })

  it('deja cualquier otra descripción tal cual', () => {
    expect(movementTitle('Sueldo cadete')).toBe('Sueldo cadete')
  })
})

describe('signedArs / buildDelta', () => {
  it('signo + / − (U+2212) y sin decimales (comparativa, no asiento)', () => {
    expect(flat(signedArs(150000))).toBe('+$ 1.500')
    expect(flat(signedArs(-80000))).toBe('−$ 800')
    expect(flat(signedArs(0))).toBe('$ 0')
  })

  it('delta positivo: glifo up + tone positive; con invert (egresos) el mismo glifo es negativo', () => {
    const ingresos = buildDelta(200000, 150000, 'vs ayer')
    expect(ingresos).toMatchObject({ direction: 'up', tone: 'positive' })
    expect(flat(ingresos!.label)).toBe('+$ 500 vs ayer')

    const egresos = buildDelta(200000, 150000, 'vs ayer', { invert: true })
    expect(egresos).toMatchObject({ direction: 'up', tone: 'negative' })
  })

  it('sin nada que comparar (día y referencia en 0) se omite; empate ≠ 0 es neutral', () => {
    expect(buildDelta(0, 0, 'vs ayer')).toBeNull()
    expect(buildDelta(5000, 5000, 'vs ayer')).toMatchObject({
      direction: 'neutral',
      tone: 'neutral',
    })
  })
})

describe('chipClass', () => {
  // Desde la auditoría mobile 2026-12 es el chip de todo el panel (`filterChipClass`).
  it('es el chip del panel: activo con borde primary, inactivo con tokens neutros', () => {
    expect(chipClass(true)).toBe(filterChipClass(true))
    expect(chipClass(true)).toContain('border-primary')
    expect(chipClass(false)).toContain('border-foreground/30')
  })
})

describe('categoría tournament (migr. 066)', () => {
  it('tiene su propio label y no cae al fallback', () => {
    expect(categoryLabel('income', 'tournament')).toBe('Inscripción a torneo')
  })
})
