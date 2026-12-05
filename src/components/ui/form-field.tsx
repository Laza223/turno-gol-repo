import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { FieldError } from './field-error'

/**
 * Las piezas de un formulario del panel (decisión del dueño, 2026-12-04,
 * `docs/decisions/2026-12-04-formularios.md`):
 *
 * - `FormField`: rótulo arriba (Inter 500, 14 px), el campo, y debajo la ayuda (13 px gris) o, en su
 *   lugar, el error (`FieldError`). Lo opcional dice "(opcional)"; lo obligatorio no lleva marca.
 * - `FormQuestion`: lo mismo para una pregunta con opciones (`fieldset` + `legend`).
 * - `FormSection`: un tema de una página (Canchas, Fijos, Ajustes) es una tarjeta blanca propia.
 * - `ModalSection`: una parte de un modal, separada de la anterior con una línea fina de lado a lado.
 *
 * El control lo arma quien llama: le pasa `aria-describedby={fieldDescription(id, …)}` y
 * `aria-invalid` cuando hay error, así el lector de pantalla lee la ayuda o el error al entrar.
 */

/** Caja del campo para las piezas que no son `Input` (desplegable, fecha): blanca, 44/40 px. */
export const FIELD_BOX = 'h-11 rounded-lg bg-card md:h-10'

/** Ids de la ayuda y del error de un campo, para `aria-describedby`. */
export function fieldDescription(
  id: string,
  { hint, error }: { hint?: ReactNode; error?: ReactNode },
): string | undefined {
  if (error) return `${id}-error`
  if (hint) return `${id}-ayuda`
  return undefined
}

function Below({ id, hint, error }: { id?: string; hint?: ReactNode; error?: ReactNode }) {
  if (error) return <FieldError id={id ? `${id}-error` : undefined}>{error}</FieldError>
  if (!hint) return null
  return (
    <p
      id={id ? `${id}-ayuda` : undefined}
      className="text-[13px] leading-snug text-muted-foreground"
    >
      {hint}
    </p>
  )
}

function Optional() {
  return <span className="font-normal text-muted-foreground"> (opcional)</span>
}

export function FormField({
  label,
  htmlFor,
  optional,
  hint,
  error,
  className,
  children,
}: {
  label: ReactNode
  /** Id del control. Si falta (un dato que no se tipea), el rótulo queda como texto. */
  htmlFor?: string
  optional?: boolean
  hint?: ReactNode
  error?: ReactNode
  className?: string
  children: ReactNode
}) {
  const Label = htmlFor ? 'label' : 'p'
  return (
    <div className={cn('space-y-1.5', className)}>
      <Label htmlFor={htmlFor} className="block text-sm font-medium text-foreground">
        {label}
        {optional && <Optional />}
      </Label>
      {children}
      <Below id={htmlFor} hint={hint} error={error} />
    </div>
  )
}

export function FormQuestion({
  label,
  id,
  optional,
  hint,
  error,
  className,
  children,
}: {
  label: ReactNode
  /** Para los ids de la ayuda y del error. */
  id?: string
  optional?: boolean
  hint?: ReactNode
  error?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <fieldset
      className={cn('min-w-0 space-y-2', className)}
      aria-describedby={id ? fieldDescription(id, { hint, error }) : undefined}
    >
      <legend className="mb-2 block text-sm font-medium text-foreground">
        {label}
        {optional && <Optional />}
      </legend>
      {children}
      <Below id={id} hint={hint} error={error} />
    </fieldset>
  )
}

function SectionHead({
  title,
  titleId,
  description,
}: {
  title?: ReactNode
  titleId?: string
  description?: ReactNode
}) {
  if (!title && !description) return null
  return (
    <div className="space-y-0.5">
      {title && (
        <h2 id={titleId} className="text-base font-semibold text-foreground">
          {title}
        </h2>
      )}
      {description && <p className="text-sm text-muted-foreground">{description}</p>}
    </div>
  )
}

/** La tarjeta de un tema en una página. Adentro no hay líneas ni otras cajas. */
export function FormSection({
  title,
  titleId,
  description,
  className,
  children,
  ...props
}: Omit<ComponentProps<'section'>, 'title'> & {
  title?: ReactNode
  /** Id del título: la sección queda nombrada por él (`aria-labelledby`). */
  titleId?: string
  description?: ReactNode
}) {
  return (
    <section
      aria-labelledby={titleId}
      className={cn(
        'space-y-5 rounded-xl border border-border bg-card p-5 shadow-xs md:p-6',
        className,
      )}
      {...props}
    >
      <SectionHead title={title} titleId={titleId} description={description} />
      {children}
    </section>
  )
}

/**
 * Una parte de un modal. Va directo dentro de un `DialogBody` con `className="gap-0 py-0"`: la
 * parte pone su propio aire y la línea de arriba, de lado a lado (la primera, sin línea).
 */
export function ModalSection({
  title,
  description,
  className,
  children,
  ...props
}: Omit<ComponentProps<'section'>, 'title'> & {
  title?: ReactNode
  description?: ReactNode
}) {
  return (
    <section
      className={cn(
        '-mx-5 space-y-5 border-t border-border px-5 py-5 first:border-t-0 md:-mx-6 md:px-6',
        className,
      )}
      {...props}
    >
      <SectionHead title={title} description={description} />
      {children}
    </section>
  )
}
