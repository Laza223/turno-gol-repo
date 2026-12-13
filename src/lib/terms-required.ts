/**
 * ¿La API rechazó porque la cuenta no aceptó los términos? (`withPlayer`, 403 `TERMS_REQUIRED`).
 * Si es así manda a `/aceptar-terminos` con vuelta a esta página y devuelve `true`.
 */
export async function redirectIfTermsRequired(res: Response): Promise<boolean> {
  if (res.status !== 403) return false
  const body = (await res
    .clone()
    .json()
    .catch(() => null)) as { error?: { code?: string } } | null
  if (body?.error?.code !== 'TERMS_REQUIRED') return false
  const back = encodeURIComponent(window.location.pathname + window.location.search)
  window.location.assign(`/aceptar-terminos?next=${back}`)
  return true
}
