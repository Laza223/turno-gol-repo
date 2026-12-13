'use client'

import type { ReactNode } from 'react'
import { useTransition } from 'react'
import Link from 'next/link'
import { SignOutIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { Logo } from '@/components/ui/logo'
import { AdminThemeMenu } from '@/components/admin/AdminThemeMenu'

/**
 * Marco del panel del vendedor. Una sola sección (sus complejos), pensado para el
 * celular en la calle: sin menú lateral, solo el header con su nombre y "Salir".
 */
export function SellerShell({
  children,
  sellerName,
  signOut,
}: {
  children: ReactNode
  sellerName: string
  signOut: () => Promise<never>
}) {
  const [pending, startTransition] = useTransition()

  return (
    <div className="min-h-dvh shell-bg">
      <header className="sticky top-0 z-20 flex h-[calc(4rem+env(safe-area-inset-top))] items-center gap-3 border-b border-border bg-card/80 px-4 pt-[env(safe-area-inset-top)] backdrop-blur-xl sm:px-6">
        <Link href="/vendedor" className="shrink-0 rounded-sm outline-hidden">
          <Logo variant="horizontal" textClassName="text-foreground" />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
            Vendedor
          </p>
          <p className="truncate text-sm font-medium text-foreground">{sellerName}</p>
        </div>
        <AdminThemeMenu />
        <Button
          variant="ghost"
          size="sm"
          className="h-11 md:h-9"
          disabled={pending}
          onClick={() => startTransition(async () => void (await signOut()))}
        >
          <SignOutIcon className="h-4 w-4" aria-hidden="true" />
          Salir
        </Button>
      </header>
      <main className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">{children}</main>
    </div>
  )
}
