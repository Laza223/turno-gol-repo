import { pathAfterStep, stepPath } from '@/modules/onboarding/onboarding.steps'

/**
 * Rutas de la carga de un borrador. Son los mismos 5 pasos del alta por toques
 * (`WIZARD_STEPS`), colgados del borrador en vez de `/onboarding`; el resumen es la
 * ficha del borrador. Hay dos árboles con la misma forma: el del super admin
 * (`/super-admin/venta`) y el del vendedor (`/vendedor`).
 */
export type SalesPaths = {
  /** La lista de borradores. */
  base: string
  newDraft: string
  draft: (id: string) => string
  demo: (id: string) => string
  step: (id: string, n: number) => string
  /** A dónde va la carga al terminar el paso `n` (misma regla que el alta). */
  afterStep: (id: string, n: number, completedBefore: number) => string
}

function salesPaths(base: string): SalesPaths {
  const draft = (id: string) => `${base}/${id}`
  /** Traduce una ruta del alta (`/onboarding/<paso>` o el resumen) a la del borrador. */
  const fromOnboardingPath = (id: string, path: string): string => {
    const slug = path.match(/^\/onboarding\/([a-z-]+)$/)?.[1]
    if (!slug || slug === 'resumen') return draft(id)
    return `${draft(id)}/${slug}`
  }
  return {
    base,
    newDraft: `${base}/nuevo`,
    draft,
    demo: (id) => `${draft(id)}/demo`,
    step: (id, n) => fromOnboardingPath(id, stepPath(n)),
    afterStep: (id, n, completedBefore) =>
      fromOnboardingPath(id, pathAfterStep(n, completedBefore)),
  }
}

export const SUPER_ADMIN_SALES_PATHS = salesPaths('/super-admin/venta')
export const SELLER_SALES_PATHS = salesPaths('/vendedor')

/** Pantalla donde el dueño reclama el complejo con el link de entrega. */
export function handoffPath(token: string): string {
  return `/entrega/${token}`
}
