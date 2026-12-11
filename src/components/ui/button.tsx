import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'
import { TgBallSpinner } from '@/components/ui/tg-ball-spinner'

// Propiedades nombradas en vez de `transition-all`: el anillo de foco tiene que
// aparecer al instante. En Tailwind v4 el `ring-*` se dibuja con `box-shadow`, así
// que la única forma de no animarlo es dejar `box-shadow` fuera de la lista.
// `scale` y `translate` van explícitos: en v4 son propiedades independientes de
// `transform`, y sin nombrarlas el `active:scale-[0.97]` no anima.

/**
 * Portal de vidrio (decisión 2026-11-13). Pieza "Apretar" de la dirección: al tocar responde en
 * `--dur-1` y al soltar vuelve con el resorte `toque`. Con "reducir movimiento" no escala, solo
 * cambia el color (`motion-reduce:active:scale-100` de la base).
 */
const pillPress = (scale: string) =>
  `transition-[scale,filter,background-color,border-color,color] duration-480 ease-(--ease-toque) ${scale} active:duration-(--dur-1) active:ease-(--portal-ease-out)`
/** Foco del portal: el anillo verde de 2 px como contorno, sin la banda del `ring-offset`. */
const PILL_FOCUS =
  'focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-portal-green'
const PILL = `rounded-full font-semibold ${PILL_FOCUS}`
const PILL_GREEN =
  'text-portal-on-green bg-linear-to-b from-(--portal-btn-a) to-(--portal-btn-b) shadow-[inset_0_1px_0_rgb(255_255_255/.45),0_14px_30px_-12px_var(--portal-btn-glow)]'
const PILL_INNER =
  'border border-portal-inner-line bg-portal-inner text-portal-ink hover:bg-portal-bar-on'
const PILL_CHECKED =
  'aria-pressed:border-transparent aria-pressed:bg-linear-to-b aria-pressed:from-(--portal-btn-a) aria-pressed:to-(--portal-btn-b) aria-pressed:text-portal-on-green aria-checked:border-transparent aria-checked:bg-linear-to-b aria-checked:from-(--portal-btn-a) aria-checked:to-(--portal-btn-b) aria-checked:text-portal-on-green'

/**
 * Panel del complejo (rediseño de botones 2026-12-02, elegido tipo por tipo por el dueño; el
 * detalle está en DESIGN.md › Botones). Todo botón del panel es una píldora con palabra, y con
 * ícono cuando lo tiene: el color nunca es la única pista.
 *   default      → abre algo o pasa de paso. Verde de marca; el ícono va en un círculo.
 *   outline      → secundario. Blanca con contorno fino.
 *   secondary    → gris suave: el "no" de una decisión y los botones de solo ícono.
 *   destructive  → peligroso. Blanca con contorno y texto rojos; la confirmación es `SlideToConfirm`.
 *   whatsapp     → manda algo por WhatsApp. Blanca con el ícono en un círculo verde.
 *   link         → botón de texto, subrayado.
 * Lo que mueve plata o no tiene vuelta atrás no se confirma con un botón: es `SlideToConfirm`.
 */
const PANEL = 'gap-2 font-semibold [&>svg]:mx-0 [&>svg]:size-4.5 [&>svg]:shrink-0'
/** El ícono de un botón relleno va en un círculo del color del texto (36 px; 32 px desde `md`). */
const ICON_DISC =
  '[&>svg]:size-9 [&>svg]:rounded-full [&>svg]:bg-primary-foreground [&>svg]:p-2 [&>svg]:text-primary md:[&>svg]:size-8 md:[&>svg]:p-[7px] data-icon-start:pl-1.5 data-icon-end:pr-1.5 md:data-icon-start:pl-1 md:data-icon-end:pr-1'
/** El mismo disco que `ICON_DISC`, en los colores invertidos del botón oscuro (`neutral`). */
const ICON_DISC_NEUTRAL =
  '[&>svg]:size-9 [&>svg]:rounded-full [&>svg]:bg-background [&>svg]:p-2 [&>svg]:text-foreground md:[&>svg]:size-8 md:[&>svg]:p-[7px] data-icon-start:pl-1.5 data-icon-end:pr-1.5 md:data-icon-start:pl-1 md:data-icon-end:pr-1'
/** Dentro de un botón redondo de solo ícono, el ícono va suelto: el círculo es el botón. */
const ICON_BARE =
  '[&>svg]:size-5 [&>svg]:rounded-none [&>svg]:bg-transparent [&>svg]:p-0 [&>svg]:text-current md:[&>svg]:size-5 md:[&>svg]:p-0'

const buttonCva = cva(
  'inline-flex items-center justify-center whitespace-nowrap rounded-full text-sm transition-[color,background-color,border-color,opacity,translate,scale] duration-200 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 active:scale-[0.97] motion-reduce:active:scale-100',
  {
    variants: {
      variant: {
        default: `${PANEL} ${ICON_DISC} bg-primary text-primary-foreground hover:bg-primary/90`,
        /**
         * Oscuro y sin plata: lo que deja la cancha sin uso ("Bloquear cancha"). Se invierte con el
         * tema (tinta sobre claro, claro sobre oscuro) y nunca se confunde con el verde que agenda
         * o cobra (pedido del dueño, 2026-12-06).
         */
        neutral: `${PANEL} ${ICON_DISC_NEUTRAL} bg-foreground text-background hover:bg-foreground/90`,
        // TurnoGol Plus (lo pago con IA): violeta, ver DESIGN.md.
        plus: `${PANEL} bg-plus text-plus-foreground hover:bg-plus/90`,
        outline: `${PANEL} border-[1.5px] border-foreground/30 bg-card text-foreground shadow-xs hover:bg-accent hover:text-accent-foreground`,
        secondary: `${PANEL} bg-secondary text-secondary-foreground hover:bg-secondary/80`,
        // red-700 / red-300 y no `text-destructive`: el token es red-600 en los dos temas y sobre
        // la superficie oscura no llega a AA (mismo criterio que `ConfirmDialog`).
        destructive: `${PANEL} border-[1.5px] border-destructive bg-card text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-500/10`,
        /** El "sí" de una decisión peligrosa (`DecisionButtons`). Para todo lo demás, `destructive`. */
        'destructive-solid': `${PANEL} bg-destructive text-destructive-foreground hover:bg-destructive/90`,
        ghost: `${PANEL} text-foreground hover:bg-accent hover:text-accent-foreground`,
        link: `${PANEL} text-foreground underline decoration-[1.5px] underline-offset-4 hover:text-emerald-800 dark:hover:text-emerald-300`,
        whatsapp: `${PANEL} justify-start border border-border bg-card pl-1.5 text-foreground shadow-sm hover:bg-accent [&>svg]:size-9 [&>svg]:rounded-full [&>svg]:bg-whatsapp [&>svg]:p-2 [&>svg]:text-white md:pl-1 md:[&>svg]:size-8 md:[&>svg]:p-[7px]`,
        // ── Portal de vidrio (solo el portal del jugador; el panel no las usa).
        /** Principal: el degradé verde. El verde es acción (dirección §3.6). */
        pill: `${PILL} ${PILL_GREEN} ${pillPress('active:scale-[.985]')} hover:brightness-106`,
        /** De vidrio real: va sobre una foto o sobre contenido que pasa por detrás. */
        'pill-glass': `${PILL} glass text-portal-ink ${pillPress('active:scale-[.985]')} hover:brightness-106`,
        /** De riesgo: cancelar, eliminar. */
        'pill-danger': `${PILL} bg-linear-to-b from-(--portal-bad-a) to-(--portal-bad-b) text-white shadow-[inset_0_1px_0_rgb(255_255_255/.35),0_14px_30px_-14px_rgb(225_29_72/.6)] ${pillPress('active:scale-[.985]')} hover:brightness-106`,
        /** Enlace en píldora (`.link` del mockup): acción secundaria, con el ícono en verde. */
        'pill-link': `${PILL} ${PILL_INNER} gap-2 [&_svg]:size-4.5 [&_svg]:text-portal-green ${pillPress('active:scale-[.98]')}`,
        /** Chip que se elige (`.chipb`): con `aria-pressed` o `aria-checked` pasa al verde. */
        'pill-chip': `${PILL} ${PILL_INNER} ${PILL_CHECKED} ${pillPress('active:scale-[.96]')}`,
      },
      size: {
        // Panel: 48 px en el teléfono y 40 px desde 768 px. Ningún botón mide menos.
        default: 'h-12 px-5 md:h-10 md:px-4',
        sm: 'h-12 px-4 md:h-10 md:px-3.5 md:text-[13px]',
        lg: 'h-14 px-8 text-base md:h-12',
        icon: 'h-12 w-12 p-0 md:h-10 md:w-10',
        // Portal de vidrio: 52 px el principal y 44 px el resto (objetivo táctil).
        pill: 'h-13 gap-2 px-6.5 text-base',
        'pill-sm': 'h-11 px-4.5 text-[15px]',
        'pill-icon': 'h-11 w-11 p-0',
      },
    },
    compoundVariants: [
      { variant: ['default', 'neutral', 'whatsapp'], size: 'icon', className: ICON_BARE },
      {
        variant: 'whatsapp',
        size: 'icon',
        className:
          'justify-center border-0 bg-whatsapp p-0 text-white shadow-none hover:bg-whatsapp/90 md:p-0',
      },
      // Un botón de texto no reserva ancho: el alto mínimo es solo el blanco táctil.
      { variant: 'link', className: 'h-auto min-h-12 px-1 md:h-auto md:min-h-10 md:px-1' },
    ],
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

type ButtonVariantProps = VariantProps<typeof buttonCva>

/**
 * El botón de antes del rediseño, para las pantallas que el dueño eligió dejar como estaban
 * (Productos y Reposición de Caja, "Quitar" un día cerrado; Lazar, 2026-12-03). Pasa por
 * `className` encima de `Button`, o directo en un `<button>`: cada clase pisa a su par nueva
 * (también las de `md:`), así que el resultado es el de antes.
 */
const CLASSIC_VARIANT = {
  default:
    'bg-primary text-primary-foreground shadow-md shadow-primary/20 hover:bg-primary/90 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-primary/30 disabled:translate-y-0 disabled:shadow-none',
  outline:
    // `border-border` y no `border-input`: el borde de los campos subió a 3:1 y el botón de antes
    // tiene que verse como antes (los dos tokens valían lo mismo hasta entonces).
    'border border-border bg-card text-foreground shadow-xs hover:bg-accent hover:text-accent-foreground',
  ghost: 'text-foreground hover:bg-accent hover:text-accent-foreground',
} as const
const CLASSIC_SIZE = {
  default: 'h-11 px-4 py-2 md:h-10 md:px-4',
  sm: 'h-10 rounded-md px-3 md:h-9 md:px-3 md:text-sm',
  icon: 'h-11 w-11 p-0 md:h-10 md:w-10 md:p-0',
} as const

export function classicButtonClass(
  variant: keyof typeof CLASSIC_VARIANT,
  size: keyof typeof CLASSIC_SIZE = 'default',
  className?: string,
): string {
  return cn(
    'inline-flex items-center justify-center gap-0 whitespace-nowrap rounded-lg text-sm font-medium transition-[color,background-color,border-color,opacity,translate,scale] duration-200 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 active:scale-[0.97] motion-reduce:active:scale-100',
    CLASSIC_VARIANT[variant],
    CLASSIC_SIZE[size],
    className,
  )
}

/**
 * Las clases del botón para lo que no es un `<button>` (un `Link`, un `<a>`). Devuelve la lista ya
 * resuelta con `twMerge`: el tamaño le gana a la variante y la variante a la base, que es lo que
 * `cva` solo no garantiza (deja las dos clases y decide el orden del CSS).
 */
function buttonVariants(props?: ButtonVariantProps & { className?: string }): string {
  return cn(buttonCva({ variant: props?.variant, size: props?.size }), props?.className)
}

/** @public Superficie vendorizada de shadcn/ui: la reintroduce cualquier `npx shadcn add`. */
export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, ButtonVariantProps {
  isLoading?: boolean
}

/** Un hijo que es un componente (un ícono de Lucide) y no texto ni una etiqueta HTML. */
function isIconNode(node: React.ReactNode): boolean {
  return React.isValidElement(node) && typeof node.type !== 'string'
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, isLoading, children, disabled, ...props }, ref) => {
    // De qué lado quedó el ícono: el círculo va pegado a ese borde. El CSS no lo puede saber
    // (el texto suelto no cuenta como hijo), así que se mira acá.
    const parts = React.Children.toArray(children)
    const hasLabel = parts.length > 1
    return (
      <button
        className={buttonVariants({ variant, size, className })}
        ref={ref}
        disabled={isLoading || disabled}
        aria-disabled={isLoading || disabled}
        data-icon-start={hasLabel && isIconNode(parts[0]) ? '' : undefined}
        data-icon-end={hasLabel && isIconNode(parts[parts.length - 1]) ? '' : undefined}
        {...props}
      >
        {isLoading && (
          <TgBallSpinner
            size="xs"
            // Las variantes del panel ya separan con `gap-2`; las del portal no todas.
            className={variant?.startsWith('pill') ? 'mr-2' : undefined}
            aria-hidden="true"
          />
        )}
        {children}
      </button>
    )
  },
)
Button.displayName = 'Button'

export { Button, buttonVariants }
