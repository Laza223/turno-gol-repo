'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { track } from '@vercel/analytics'
import type { LeadCourtBucket, LeadDraft, LeadEntrySource } from '@/modules/leads/lead.schema'
import { parseCourtBucket, parseLeadOrigin } from '@/modules/leads/lead-message'
import { patchLeadDraft, useLeadDraft } from './lead-draft-store'
import { LeadWhatsappModal } from './LeadWhatsappModal'

type OpenModalOptions = {
  courts?: LeadCourtBucket
  source?: LeadEntrySource
}

type LeadModalContextValue = {
  draft: LeadDraft
  openLeadModal: (opts?: OpenModalOptions) => void
  setDraftCourts: (courts: LeadCourtBucket) => void
  markDemoInteracted: () => void
}

const LeadModalContext = createContext<LeadModalContextValue | null>(null)
const noop = () => () => {}

export function useLeadModal(): LeadModalContextValue | null {
  return useContext(LeadModalContext)
}

export function LeadModalProvider({
  prices,
  children,
}: {
  prices: readonly number[]
  children: ReactNode
}) {
  const storedDraft = useLeadDraft()
  const [open, setOpen] = useState(false)
  const [dismissedAutoOpen, setDismissedAutoOpen] = useState(false)
  const [entrySource, setEntrySource] = useState<LeadEntrySource>('hero')
  const trackedAutoOpenRef = useRef(false)

  const search = useSyncExternalStore(
    noop,
    () => window.location.search,
    () => '',
  )

  const urlIntent = useMemo(() => {
    if (!search)
      return { origin: undefined, courts: undefined, start: false, source: 'footer' as const }
    const params = new URLSearchParams(search)
    return {
      origin: parseLeadOrigin(search),
      courts: parseCourtBucket(params.get('canchas')),
      start: params.get('empezar') === '1',
      source: (params.get('desde') === 'armar' ? 'armar' : 'footer') as LeadEntrySource,
    }
  }, [search])

  const draft = useMemo<LeadDraft>(
    () => ({
      ...storedDraft,
      ...(urlIntent.origin && { origin: urlIntent.origin }),
      ...(!storedDraft.courts && urlIntent.courts && { courts: urlIntent.courts }),
    }),
    [storedDraft, urlIntent.origin, urlIntent.courts],
  )

  const autoOpen = urlIntent.start && !dismissedAutoOpen
  const modalOpen = open || autoOpen
  const effectiveSource = open ? entrySource : urlIntent.source

  useEffect(() => {
    if (urlIntent.origin || urlIntent.courts) {
      patchLeadDraft({
        ...(urlIntent.origin && { origin: urlIntent.origin }),
        ...(urlIntent.courts && { courts: urlIntent.courts }),
      })
    }
  }, [urlIntent.origin, urlIntent.courts])

  useEffect(() => {
    if (!autoOpen || trackedAutoOpenRef.current) return
    trackedAutoOpenRef.current = true
    track('complejos_modal_open', {
      desde: urlIntent.source,
      ...(draft.origin && { origen: draft.origin }),
    })
  }, [autoOpen, urlIntent.source, draft.origin])

  const handleOpenChange = useCallback((next: boolean) => {
    setOpen(next)
    if (!next) {
      setDismissedAutoOpen(true)
      const params = new URLSearchParams(window.location.search)
      if (params.has('empezar') || params.has('desde')) {
        params.delete('empezar')
        params.delete('desde')
        const rest = params.toString()
        const cleanUrl = `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`
        window.history.replaceState(null, '', cleanUrl)
      }
    }
  }, [])

  const openLeadModal = useCallback(
    (opts?: OpenModalOptions) => {
      const source = opts?.source ?? 'hero'
      if (opts?.courts) patchLeadDraft({ courts: opts.courts })
      setEntrySource(source)
      setOpen(true)
      track('complejos_modal_open', {
        desde: source,
        ...(draft.origin && { origen: draft.origin }),
      })
    },
    [draft.origin],
  )

  const setDraftCourts = useCallback((courts: LeadCourtBucket) => {
    patchLeadDraft({ courts })
  }, [])

  const markDemoInteracted = useCallback(() => {
    patchLeadDraft({ demoInteracted: true })
  }, [])

  return (
    <LeadModalContext.Provider value={{ draft, openLeadModal, setDraftCourts, markDemoInteracted }}>
      {children}
      <LeadWhatsappModal
        open={modalOpen}
        onOpenChange={handleOpenChange}
        draft={draft}
        prices={prices}
        entrySource={effectiveSource}
      />
    </LeadModalContext.Provider>
  )
}
