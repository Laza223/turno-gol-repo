import Constants from 'expo-constants'
import * as Notifications from 'expo-notifications'
import { useTheme } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { useEffect, useState, type ReactNode } from 'react'
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'

import { matchLive } from '@/spike/match-live'

const RETURN_URL = 'turnogol://pago'

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function getPushToken(): Promise<string> {
  if (Platform.OS === 'android') {
    // Android 13 no muestra el pedido de permiso si todavía no existe un canal.
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Tus turnos',
      importance: Notifications.AndroidImportance.HIGH,
    })
  }
  const { granted } = await Notifications.requestPermissionsAsync()
  if (!granted) throw new Error('Permiso de notificaciones rechazado')
  const projectId: unknown = Constants.expoConfig?.extra?.eas?.projectId
  if (typeof projectId !== 'string') throw new Error('Falta conectar el proyecto con Expo')
  return (await Notifications.getExpoPushTokenAsync({ projectId })).data
}

/** Pantalla descartable de la fase 0: prueba en celulares reales lo que la app da por hecho. */
export default function SpikeScreen() {
  const { colors } = useTheme()
  const [checkoutUrl, setCheckoutUrl] = useState('')
  const [payment, setPayment] = useState('Sin probar')
  const [push, setPush] = useState('Sin probar')
  const [live, setLive] = useState('Sin probar')
  const [remoteToken, setRemoteToken] = useState('')

  useEffect(() => matchLive.onRemoteStartToken(setRemoteToken), [])

  async function run(report: (text: string) => void, task: () => Promise<string>) {
    report('Probando…')
    try {
      report(await task())
    } catch (error) {
      report(`Falló: ${errorText(error)}`)
    }
  }

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.content}
    >
      <Section title="1. Ida y vuelta a MercadoPago" result={payment}>
        <TextInput
          value={checkoutUrl}
          onChangeText={setCheckoutUrl}
          accessibilityLabel="Link de pago de prueba"
          placeholder="Pegá el link de pago de prueba"
          placeholderTextColor={colors.border}
          autoCapitalize="none"
          autoCorrect={false}
          style={[styles.input, { borderColor: colors.border, color: colors.text }]}
        />
        <Action
          label="Abrir el pago"
          onPress={() =>
            run(setPayment, async () => {
              const result = await WebBrowser.openAuthSessionAsync(checkoutUrl.trim(), RETURN_URL)
              return result.type === 'success' ? `Volvió: ${result.url}` : `Cerró: ${result.type}`
            })
          }
        />
      </Section>

      <Section title="2. Notificaciones" result={push}>
        <Action label="Pedir permiso y token" onPress={() => run(setPush, getPushToken)} />
        <Action
          label="Aviso local en 5 segundos"
          onPress={() =>
            run(setPush, async () => {
              await Notifications.scheduleNotificationAsync({
                content: { title: 'Hoy jugás a las 21:00', body: 'Complejo de prueba, Cancha 2' },
                trigger: {
                  type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
                  seconds: 5,
                },
              })
              return 'Programado: bloqueá el celular'
            })
          }
        />
      </Section>

      <Section title="3. Turno en la pantalla bloqueada" result={live}>
        <Action
          label="Mostrar"
          onPress={() =>
            run(setLive, async () => {
              const id = await matchLive.start({
                venue: 'Complejo de prueba',
                court: 'Cancha 2',
                time: '21:00',
                startsAtMs: Date.now() + 90 * 60_000,
              })
              return `Activo: ${id}`
            })
          }
        />
        <Action
          label="Sacar"
          onPress={() =>
            run(setLive, async () => {
              await matchLive.stop()
              return 'Terminado'
            })
          }
        />
        {remoteToken ? (
          <Text selectable style={[styles.result, { color: colors.text }]}>
            Token para iniciarlo desde el servidor: {remoteToken}
          </Text>
        ) : null}
      </Section>
    </ScrollView>
  )
}

function Section(props: { title: string; result: string; children: ReactNode }) {
  const { colors } = useTheme()
  return (
    <View style={[styles.section, { backgroundColor: colors.card }]}>
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
        {props.title}
      </Text>
      {props.children}
      <Text
        selectable
        accessibilityLiveRegion="polite"
        style={[styles.result, { color: colors.text }]}
      >
        {props.result}
      </Text>
    </View>
  )
}

function Action(props: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={props.onPress}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <Text style={styles.buttonText}>{props.label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 16 },
  section: { borderRadius: 16, padding: 16, gap: 12 },
  title: { fontSize: 18, fontWeight: '700' },
  input: { borderWidth: 1, borderRadius: 12, minHeight: 48, paddingHorizontal: 12, fontSize: 16 },
  button: {
    minHeight: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#046B52',
  },
  pressed: { opacity: 0.8 },
  buttonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
  result: { fontSize: 14 },
})
