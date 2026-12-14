export const STORY_DESIGNS = [
  { value: 'noche', label: 'Noche de cancha' },
  { value: 'fulbito', label: '¿Sale fulbito?' },
  { value: 'entrada', label: 'La entrada' },
] as const

export type StoryDesign = (typeof STORY_DESIGNS)[number]['value']

export const DEFAULT_STORY_DESIGN: StoryDesign = 'entrada'

export function storyBackgroundPath(design: StoryDesign): string {
  return `/story-art/${design}.jpg`
}
