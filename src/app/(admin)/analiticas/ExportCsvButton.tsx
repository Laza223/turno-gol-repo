'use client'

import { useState } from 'react'
import { DownloadSimpleIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { toast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'

type ExportCsvButtonProps = {
  from: string
  to: string
  className?: string
}

export function ExportCsvButton({ from, to, className }: ExportCsvButtonProps) {
  const [downloading, setDownloading] = useState(false)

  const handleDownload = async () => {
    if (downloading) return
    setDownloading(true)
    try {
      const res = await fetch(`/api/reports/revenue?from=${from}&to=${to}&format=csv`)
      if (!res.ok) {
        let message = 'No pudimos descargar el reporte. Probá de nuevo.'
        try {
          const data = (await res.json()) as { error?: { message?: string } }
          if (data.error?.message) {
            message = data.error.message
          }
        } catch {
          // Si no vino JSON, usar mensaje genérico
        }
        toast({
          title: 'No pudimos descargar el archivo',
          description: message,
          variant: 'destructive',
        })
        return
      }

      const blob = await res.blob()
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.style.display = 'none'
      a.href = url
      a.download = `reporte-${from}-${to}.csv`
      document.body.appendChild(a)
      a.click()
      window.URL.revokeObjectURL(url)
      document.body.removeChild(a)
    } catch {
      toast({
        title: 'No pudimos descargar el archivo',
        description: 'Revisá tu internet y probá de nuevo.',
        variant: 'destructive',
      })
    } finally {
      setDownloading(false)
    }
  }

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={handleDownload}
      isLoading={downloading}
      className={cn('gap-1.5', className)}
    >
      {!downloading && <DownloadSimpleIcon className="h-4 w-4" aria-hidden="true" />}
      Descargar CSV
    </Button>
  )
}
