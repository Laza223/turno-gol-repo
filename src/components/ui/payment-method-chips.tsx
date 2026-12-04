'use client'

import { PAYMENT_METHOD_OPTIONS, type MethodKey } from '@/lib/payment-method'
import { choiceChipClass, SegmentedControl, type SegmentedControlOption } from './segmented-control'

/**
 * Chip único de "método de pago" (DESIGN.md §Chips): reemplaza los tres
 * `chipClass` a mano que había en ChargeSection/caja-lib para la misma
 * elección. El look es `choiceChipClass`, el de toda opción elegida del panel.
 */
export function PaymentMethodChips<T extends string = MethodKey>({
  value,
  onValueChange,
  options,
  disabled,
  className,
  dot: dotProp,
  'aria-label': ariaLabel,
}: {
  value: T
  onValueChange: (value: T) => void
  options?: readonly SegmentedControlOption<T>[]
  disabled?: boolean
  className?: string
  /**
   * Circulito sí o no. Por defecto lo decide la cantidad (de a tres o más en fila, sin circulito);
   * una grilla de dos por renglón lo pide a mano aunque sean cuatro opciones.
   */
  dot?: boolean
  'aria-label': string
}) {
  const opts =
    options ?? (PAYMENT_METHOD_OPTIONS as unknown as readonly SegmentedControlOption<T>[])
  // De a tres o más en fila van sin circulito y con tilde; de a dos, con circulito (2026-12-03).
  const dot = dotProp ?? opts.length < 3
  return (
    <SegmentedControl
      className={className}
      value={value}
      onValueChange={onValueChange}
      options={opts}
      itemClassName={(active) => choiceChipClass(active, { dot })}
      disabled={disabled}
      aria-label={ariaLabel}
    />
  )
}
