import { isFeatureEnabled } from '@/shared/feature-flags'

/** Clave del flag en `feature_flags`; la fila global nace en `false` (migr. 131). */
const SELLERS_FLAG = 'sellers'

/**
 * ¿Están prendidos los vendedores? Solo la fila global: un vendedor no es de un
 * complejo, así que no hay override por complejo que leer. Apagado corta el panel
 * `/vendedor` y el alta de vendedores; los borradores siguen invisibles como estaban.
 */
export function isSellersEnabled(): Promise<boolean> {
  return isFeatureEnabled(SELLERS_FLAG)
}
