'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import { UserPlusIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { TitleBarAction } from '@/components/layout/admin-title-bar'
import type { StaffActionResult } from './actions'

type InviteAction = (formData: FormData) => Promise<StaffActionResult>

// The Radix Dialog only loads once the admin actually opens the invite form.
// Mounted conditionally (not in the initial tree) so its chunk is not preloaded
// into the Staff route's First Load JS.
const InviteStaffDialog = dynamic(
  () => import('./InviteStaffDialog').then((m) => m.InviteStaffDialog),
  { ssr: false },
)

export function InviteStaffButton({
  inviteAction,
  label = 'Invitar al equipo',
  bar = false,
}: {
  inviteAction: InviteAction
  /** Override para el empty state ("Invitar al primer miembro"), evita 2 botones con el mismo nombre accesible. */
  label?: string
  /**
   * En la barra de arriba (encabezados, 2026-12-06): el círculo verde en el teléfono y el
   * botón con texto en la compu, como toda acción de pantalla.
   */
  bar?: boolean
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      {bar ? (
        <TitleBarAction label={label} icon={<UserPlusIcon />} onClick={() => setOpen(true)} />
      ) : (
        <Button type="button" onClick={() => setOpen(true)}>
          <UserPlusIcon aria-hidden="true" />
          {label}
        </Button>
      )}
      {open && <InviteStaffDialog inviteAction={inviteAction} onClose={() => setOpen(false)} />}
    </>
  )
}
