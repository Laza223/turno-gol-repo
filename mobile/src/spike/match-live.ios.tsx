import { HStack, Image, Spacer, Text, VStack } from '@expo/ui/swift-ui'
import { font, foregroundStyle, padding } from '@expo/ui/swift-ui/modifiers'
import { addPushToStartTokenListener, createLiveActivity } from 'expo-widgets'

import type { MatchLive, MatchLiveProps } from './match-live.types'

// Corre en un entorno aislado: no ve constantes ni funciones de este archivo.
const MatchActivity = (props: MatchLiveProps) => {
  'widget'
  const green = '#34D399'
  const range = { lower: new Date(), upper: new Date(props.startsAtMs) }
  return {
    banner: (
      <HStack modifiers={[padding({ all: 16 })]}>
        <VStack alignment="leading">
          <Text modifiers={[font({ weight: 'bold', size: 18 })]}>{props.venue}</Text>
          <Text modifiers={[font({ size: 14 })]}>{`${props.court} · ${props.time}`}</Text>
        </VStack>
        <Spacer />
        <Text
          timerInterval={range}
          countsDown
          modifiers={[font({ weight: 'bold', size: 24 }), foregroundStyle(green)]}
        />
      </HStack>
    ),
    compactLeading: <Image systemName="soccerball" color={green} />,
    compactTrailing: <Text>{props.time}</Text>,
    minimal: <Image systemName="soccerball" color={green} />,
    expandedLeading: <Image systemName="soccerball" color={green} />,
    expandedTrailing: <Text timerInterval={range} countsDown />,
    expandedBottom: <Text>{`${props.venue} · ${props.court} · ${props.time}`}</Text>,
  }
}

// El servidor lo inicia por este nombre: cambiarlo rompe las versiones ya instaladas.
const activity = createLiveActivity<MatchLiveProps>('MatchActivity', MatchActivity)

export const matchLive: MatchLive = {
  start: async (props) => activity.start(props, 'turnogol://', new Date(props.startsAtMs)).getId(),
  stop: async () => {
    await Promise.all(activity.getInstances().map((instance) => instance.end('immediate')))
  },
  onRemoteStartToken: (listener) => {
    const subscription = addPushToStartTokenListener((event) =>
      listener(event.activityPushToStartToken),
    )
    return () => subscription.remove()
  },
}
