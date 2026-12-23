// El `Cache-Control` de las rutas de la app, puesto por FUERA del guard: así también lo llevan las
// respuestas que el handler no ve (429 del límite, 401/403 de la sesión, 500 del envoltorio).
import type { NextRequest, NextResponse } from 'next/server'

const NO_STORE = 'private, no-store'

export function withMobileCache<A extends unknown[]>(
  route: (req: NextRequest, ...rest: A) => Promise<NextResponse>,
  okCacheControl: string = NO_STORE,
): (req: NextRequest, ...rest: A) => Promise<NextResponse> {
  return async (req, ...rest) => {
    const res = await route(req, ...rest)
    res.headers.set('Cache-Control', res.status === 200 ? okCacheControl : NO_STORE)
    return res
  }
}
