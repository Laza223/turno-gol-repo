import type { SupabaseClient, User } from '@supabase/supabase-js'

const PER_PAGE = 1000
const MAX_PAGES = 10

/**
 * supabase-js no expone lookup por email: paginamos `listUsers` de forma acotada.
 * `null` si no se ubica; si Auth no responde, tira (quien lo usa como
 * best-effort lo ataja).
 */
export async function findAuthUserByEmail(
  adminClient: SupabaseClient,
  email: string,
): Promise<User | null> {
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { data, error } = await adminClient.auth.admin.listUsers({ page, perPage: PER_PAGE })
    if (error) throw new Error(`findAuthUserByEmail: listUsers falló (${error.code ?? '?'})`)
    const users = data?.users ?? []
    const found = users.find((u) => u.email?.toLowerCase() === email)
    if (found) return found
    if (users.length < PER_PAGE) return null
  }
  return null
}
