import { pathAfterStep, stepPath } from '@/modules/onboarding/onboarding.steps'

/**
 * Rutas de la carga de un borrador desde el modo venta. Son los mismos 5 pasos del
 * alta por toques (`WIZARD_STEPS`), colgados del borrador en vez de `/onboarding`;
 * el resumen es la ficha del borrador.
 */
export const SALES_BASE_PATH = '/super-admin/venta'

export function draftPath(id: string): string {
  return `${SALES_BASE_PATH}/${id}`
}

/** Traduce una ruta del alta (`/onboarding/<paso>` o el resumen) a la del borrador. */
function fromOnboardingPath(id: string, path: string): string {
  const slug = path.match(/^\/onboarding\/([a-z-]+)$/)?.[1]
  if (!slug || slug === 'resumen') return draftPath(id)
  return `${draftPath(id)}/${slug}`
}

export function draftStepPath(id: string, n: number): string {
  return fromOnboardingPath(id, stepPath(n))
}

/** A dónde va la carga al terminar el paso `n` (misma regla que el alta). */
export function draftPathAfterStep(id: string, n: number, completedBefore: number): string {
  return fromOnboardingPath(id, pathAfterStep(n, completedBefore))
}

/** Pantalla donde el dueño reclama el complejo con el link de entrega. */
export function handoffPath(token: string): string {
  return `/entrega/${token}`
}
