'use client'

import { useState } from 'react'
import { CheckIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Notice } from '@/components/ui/notice'
import { FormField } from '@/components/ui/form-field'
import type { UpdateEmailActionResult } from './actions'

type UpdateUserEmailAction = (newEmail: string) => Promise<UpdateEmailActionResult>

export function AccountEmailForm({
  currentEmail,
  updateEmailAction,
}: {
  currentEmail: string
  updateEmailAction: UpdateUserEmailAction
}) {
  const [newEmail, setNewEmail] = useState('')
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle')
  const [message, setMessage] = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!newEmail || newEmail === currentEmail) return

    setStatus('loading')
    setMessage(null)

    try {
      const res = await updateEmailAction(newEmail)
      if (res.success) {
        setStatus('success')
        setMessage(res.message)
        setNewEmail('')
      } else {
        setStatus('error')
        setMessage(res.error)
      }
    } catch {
      setStatus('error')
      setMessage('Revisá tu internet y probá de nuevo.')
    }
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-md space-y-5">
      {/* Un dato que no se tipea: el rótulo queda como texto (formularios, 2026-12-04). */}
      <FormField label="Email actual">
        <p className="text-sm text-foreground">{currentEmail}</p>
      </FormField>

      <FormField label="Nuevo email" htmlFor="newEmail">
        <Input
          id="newEmail"
          type="email"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          value={newEmail}
          onChange={(e) => setNewEmail(e.target.value)}
          placeholder="nuevo@email.com"
          required
        />
      </FormField>

      {status === 'success' && message && <Notice tone="success">{message}</Notice>}

      {status === 'error' && message && <Notice tone="error">{message}</Notice>}

      <Button
        type="submit"
        isLoading={status === 'loading'}
        disabled={!newEmail || newEmail === currentEmail}
      >
        {status !== 'loading' && <CheckIcon aria-hidden="true" />}
        Actualizar email
      </Button>
    </form>
  )
}
