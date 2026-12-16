import { EnvelopeIcon } from '@phosphor-icons/react/ssr'
import { InstagramIcon } from '@/components/icons/InstagramIcon'
import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import {
  CONTACT_EMAIL,
  CONTACT_INSTAGRAM_HANDLE,
  CONTACT_WHATSAPP_DISPLAY,
  contactInstagramUrl,
  contactMailtoUrl,
  contactWhatsappUrl,
} from '@/lib/contact'

/** El pie comercial usa solo íconos. El portal muestra también el nombre de cada canal. */
export function ContactChannels({
  linkClassName,
  showLabels = false,
}: {
  linkClassName: string
  showLabels?: boolean
}) {
  return (
    <span
      className={
        showLabels
          ? 'flex flex-wrap justify-between gap-x-3 sm:flex-col sm:items-start'
          : 'inline-flex items-center gap-1'
      }
      role="group"
      aria-label="Contacto"
    >
      <a
        href={contactWhatsappUrl()}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`WhatsApp ${CONTACT_WHATSAPP_DISPLAY}`}
        title={`WhatsApp ${CONTACT_WHATSAPP_DISPLAY}`}
        className={linkClassName}
      >
        <WhatsappIcon className={showLabels ? 'size-[18px]' : 'size-4'} />
        {showLabels && 'WhatsApp'}
      </a>
      <a
        href={contactInstagramUrl()}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Instagram @${CONTACT_INSTAGRAM_HANDLE}`}
        title={`Instagram @${CONTACT_INSTAGRAM_HANDLE}`}
        className={linkClassName}
      >
        <InstagramIcon className={showLabels ? 'size-[18px]' : 'size-4'} />
        {showLabels && 'Instagram'}
      </a>
      <a
        href={contactMailtoUrl()}
        aria-label={`Mail ${CONTACT_EMAIL}`}
        title={`Mail ${CONTACT_EMAIL}`}
        className={linkClassName}
      >
        <EnvelopeIcon aria-hidden className={showLabels ? 'size-5' : 'size-4'} />
        {showLabels && (
          <>
            <span className="sm:hidden">Mail</span>
            <span className="hidden sm:inline">{CONTACT_EMAIL}</span>
          </>
        )}
      </a>
    </span>
  )
}
