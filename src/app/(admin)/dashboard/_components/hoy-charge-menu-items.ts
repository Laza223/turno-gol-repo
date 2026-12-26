// Fuera del componente del menú: un archivo de componente que exporta otra cosa le
// impide a Fast Refresh conservar el estado.

/** Una acción del menú: `onSelect` abre su diálogo de siempre; sin `onSelect` no se muestra. */
export type Item = { onSelect?: () => void }

export type HoyChargeMenuItems = {
  /** Publicar que falta rival o jugadores, o ver el aviso ya publicado. */
  matchCall?: Item
  writeOff?: Item
  markSettled?: Item
  undoSettled?: Item
  manageAbonado?: Item
  edit?: Item
  reschedule?: Item
  markNoShow?: Item
  revertNoShow?: Item
  cancel?: Item
  releaseBlock?: Item
}

/** Hay al menos una acción para mostrar. */
export function hasMenuItems(items: HoyChargeMenuItems): boolean {
  return Object.values(items).some((i) => i?.onSelect)
}
