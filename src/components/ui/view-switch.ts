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
 *    de venir", los movimientos de Caja): el chip de `choiceChipClass`, 44 px.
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

/** Un chip de filtro (`Link` o botón con `aria-pressed`). */
export function filterChipClass(active: boolean): string {
  return cn(choiceChipClass(active), 'inline-flex shrink-0 items-center gap-1 tabular-nums')
}

/**
 * El look estándar de "una opción elegida entre pocas" en el panel (DESIGN.md
 * › Chips, el de `RadioChip`): borde `border`; la elegida pasa a borde
 * `primary` + fondo `primary` al 5% (10% en oscuro). El tinte es tan sutil que
 * `text-foreground` sigue en AA en los dos estados. Nunca relleno `primary`
 * sólido: ese verde es del botón que cobra o confirma (The One Voice Rule), y
 * con los dos en verde la vista tenía dos o tres losas gritando a la vez.
 * El peso es la pista que no es color (semibold la elegida, medium el resto):
 * el estado nunca se dice solo con color (PRODUCT.md). Cada caller ajusta tamaño
 * con `cn(choiceChipClass(active), '…')`; el peso no se pisa.
 */
export function choiceChipClass(active: boolean): string {
  return cn(
    'h-11 md:h-10 cursor-pointer rounded-lg border px-3 text-xs transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60',
    active
      ? 'border-primary bg-primary/5 font-semibold text-foreground dark:bg-primary/10'
      : 'border-border bg-card font-medium text-foreground hover:bg-accent',
  )
}
