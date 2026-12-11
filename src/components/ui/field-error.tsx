import type { HTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

/**
 * Error de un campo (decisión del dueño, 2026-12-04, `docs/decisions/2026-12-04-avisos.md`):
 * 13 px en rojo, debajo del campo, sin ícono. El campo lleva `aria-invalid` (y conviene
 * `aria-describedby` apuntando al `id` de este texto). El error al guardar no va acá: es un
 * `Notice` de error arriba de los botones.
 */
export function FieldError({
  className,
  children,
  ...props
}: HTMLAttributes<HTMLParagraphElement>) {
  if (!children) return null
  return (
    <p
      role="alert"
      className={cn('text-[13px] text-red-700 dark:text-red-300', className)}
      {...props}
    >
      {children}
    </p>
  )
}
