'use client'

import dynamic from 'next/dynamic'
import type { DemoConfig } from '@/modules/sales-demo/demo.types'

/**
 * La demo se arma solo en el navegador: la noche de ejemplo depende de la hora
 * exacta, y armarla dos veces (servidor y navegador) daría dos noches distintas.
 */
const DemoApp = dynamic(() => import('./DemoApp').then((m) => m.DemoApp), {
  ssr: false,
  loading: () => <div className="fixed inset-0 z-40 bg-background" aria-busy />,
})

export function DemoLoader(props: { config: DemoConfig; exitHref: string }) {
  return <DemoApp {...props} />
}
