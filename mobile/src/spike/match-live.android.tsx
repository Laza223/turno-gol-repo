import { Column, Text } from '@expo/ui/jetpack-compose'
import { createCustomNotification } from 'expo-widgets'

import type { MatchLive, MatchLiveProps } from './match-live.types'

// Android no tiene Live Activities: lo más cercano es una notificación fija.
const MatchNotification = createCustomNotification<MatchLiveProps>(
  'MatchNotification',
  (props, environment) => {
    'widget'
    const ink = environment.colorScheme === 'dark' ? '#F8FAFC' : '#0B1220'
    return {
      collapsed: (
        <Column>
          <Text color={ink} style={{ fontWeight: 'bold', fontSize: 16 }}>
            {props.venue}
          </Text>
          <Text color={ink} style={{ fontSize: 14 }}>
            {`${props.court} · ${props.time}`}
          </Text>
        </Column>
      ),
    }
  },
)

export const matchLive: MatchLive = {
  start: async (props) => {
    const notification = await MatchNotification.post(props, {
      id: 'match-live',
      title: props.venue,
      text: `${props.court} · ${props.time}`,
      ongoing: true,
      timeoutAfter: Math.max(props.startsAtMs - Date.now(), 1_000),
      url: 'turnogol://',
    })
    return notification.id
  },
  stop: () => MatchNotification.cancelAll(),
  // No hay inicio remoto propio: lo dispara un push común. Se prueba aparte.
  onRemoteStartToken: () => () => undefined,
}
