/** El mensaje como se va a ver en WhatsApp: lo que va entre asteriscos, en negrita. */
export function MessagePreview({ message }: { message: string }) {
  return (
    <p className="rs-message">
      {message
        .split(/\*([^*\n]+)\*/)
        .map((part, i) => (i % 2 === 1 ? <b key={i}>{part}</b> : part))}
    </p>
  )
}
