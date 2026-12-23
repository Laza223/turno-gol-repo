import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/**
 * Cliente con la clave pública y sin sesión: no lee ni escribe cookies. Lo usa la API de la app
 * (`/api/mobile/v1`), que manda su token en cada pedido.
 *
 * `implicit` a propósito: con PKCE, GoTrue ata el código del mail a un verificador que este cliente
 * no guarda en ningún lado.
 */
export function createStatelessClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !anon) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY required')
  }
  return createClient(url, anon, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
      flowType: 'implicit',
    },
  })
}
