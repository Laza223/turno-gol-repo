'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import {
  anonymizePlayer,
  PlayerAlreadyAnonymizedError,
  PlayerNotFoundError,
} from '@/modules/players/player.anonymization'
import { deletePlayerAuthAccount } from '@/modules/players/player-auth-account'
import { createClient } from '@/lib/supabase/server'

export type DeleteAccountResult = { success: true } | { success: false; error: string }

export async function requestDeleteAccountAction(): Promise<DeleteAccountResult> {
  const user = await extractAuthUser()
  if (!user || user.type !== 'player') {
    redirect('/ingresar')
  }

  try {
    await anonymizePlayer(user.playerId)
  } catch (err) {
    if (err instanceof PlayerNotFoundError) {
      return {
        success: false,
        error: 'No encontramos tu cuenta. Cerrá sesión y volvé a intentar.',
      }
    }
    // Ya anonimizada (doble pestaña, o un reintento porque falló el paso de abajo):
    // se sigue, para terminar lo que falte.
    if (!(err instanceof PlayerAlreadyAnonymizedError)) throw err
  }

  // Borrar la cuenta de acceso y cerrar la sesión se saltean en E2E: todos los
  // specs de jugador comparten un playerStorageState generado una sola vez en
  // globalSetup, y cualquiera de las dos lo invalida para el resto. El
  // router.push('/ingresar?deleted=1') de DeleteAccountForm igual navega.
  if (process.env.NEXT_PUBLIC_E2E !== '1') {
    // Sin cerrar la sesión si falla: con ella puede volver a tocar el botón.
    if (!(await deletePlayerAuthAccount(user.id))) {
      return {
        success: false,
        error: 'Borramos tus datos, pero no pudimos cerrar tu acceso. Tocá el botón otra vez.',
      }
    }
    const supabase = await createClient()
    await supabase.auth.signOut()
  }
  // Acotado a propósito a las rutas del jugador. `revalidatePath('/', 'layout')`
  // invalidaba el layout raíz y con él TODA la app: el ISR de la home, el de
  // cada perfil público de complejo, `/precios`, el blog. Lo único público que
  // cambia con una baja es el texto de sus reseñas, y el perfil del complejo ya
  // se revalida solo cada 5 minutos.
  for (const path of ['/mis-reservas', '/perfil', '/configuracion']) {
    revalidatePath(path)
  }
  return { success: true }
}
