import { cn } from '@/lib/utils'

/**
 * Las DOS recetas de "elegir" del panel (auditoría mobile 2026-12, P6). Antes
 * había seis formas para el mismo gesto: segmentos grises de tres alturas,
 * pestañas con subrayado, chips redondos de 32 px, chips cuadrados, píldoras
 * rellenas de verde y tarjetas de opción.
 *
 * 1. **Cambiar de vista** (Grilla | Agenda, Día | Semana, Próximos | Pasados,
 *    Cuentas | Productos, Personas | Turnos fijos): el segmento gris con la
 *    elegida en blanco. 44 px en el teléfono.
 * 2. **Filtrar una lista o elegir una opción** (estados de la Agenda, "Dejaron
 *    de venir", los movimientos de Caja): el chip de `choiceChipClass`, 48 px (40 con mouse).
 *    Varios chips bajan de renglón (`flex-wrap`), nunca se esconden en una tira
 *    con scroll.
 */

/** El riel gris del segmento. */
export const VIEW_SWITCH_TRACK = 'flex w-fit shrink-0 gap-0.5 rounded-[10px] bg-muted p-[3px]'

/** Una opción del segmento (un `Link` o un botón). 38 px + el riel = 44 px en el teléfono. */
export function viewSwitchItemClass(active: boolean): string {
  return cn(
    'flex h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[7px] px-3.5 text-sm transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring lg:h-8 lg:px-3 lg:text-[13px]',
    active
      ? 'bg-card font-semibold text-foreground shadow-xs'
      : 'font-medium text-muted-foreground hover:text-foreground',
  )
}

/** Un chip de filtro (`Link` o botón con `aria-pressed`): sin circulito, la elegida lleva tilde. */
export function filterChipClass(active: boolean): string {
  return cn(choiceChipClass(active, { dot: false }), 'shrink-0 tabular-nums')
}

/**
 * El look estándar de "una opción elegida entre pocas" en el panel (DESIGN.md › Chips; rediseño
 * de botones 2026-12-02, variante "contorno que se rellena"): píldora blanca con contorno y un
 * circulito adelante; la elegida se tiñe de verde y el circulito se llena. Nunca relleno `primary`
 * sólido: ese verde es del botón que abre o confirma (The One Voice Rule).
 * El circulito y el peso son las pistas que no son color (semibold la elegida, medium el resto):
 * el estado nunca se dice solo con color (PRODUCT.md). El circulito es un `::before`, así que
 * sirve igual para un `RadioGroup.Item` que para un `<button aria-pressed>` suelto. Cada caller
 * ajusta el tamaño con `cn(choiceChipClass(active), '…')`. El peso no se pisa.
 *
 * Regla del circulito (Lazar, 2026-12-03): de a dos por renglón llevan circulito; de a tres o más
 * en fila (medios de pago, Todo / Turnos / Cantina, 30 % / 50 %…) van sin circulito
 * (`{ dot: false }`) y la elegida suma un tilde adelante. Los filtros también van sin circulito.
 */
export function choiceChipClass(active: boolean, { dot = true }: { dot?: boolean } = {}): string {
  return cn(
    'inline-flex h-12 cursor-pointer items-center justify-center gap-1.5 rounded-full border-[1.5px] px-3.5 text-[13px] transition-colors md:h-10 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60',
    dot && "before:size-4 before:shrink-0 before:rounded-full before:content-['']",
    active
      ? 'border-primary bg-primary/10 font-semibold text-emerald-800 dark:bg-primary/15 dark:text-emerald-300'
      : 'border-foreground/30 bg-card font-medium text-foreground hover:bg-accent',
    dot &&
      (active
        ? 'before:border-[5px] before:border-primary before:bg-card'
        : 'before:border-2 before:border-foreground/30'),
    // Sin circulito, el tilde es la pista que no es color. El `/ ''` es su texto alternativo vacío:
    // sin él, el lector de pantalla lee "✓ Turnos" y el nombre accesible del chip cambia al elegirlo.
    !dot && active && "before:content-['✓'_/_''] before:font-bold",
  )
}
