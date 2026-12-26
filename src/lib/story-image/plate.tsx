/* eslint-disable @next/next/no-img-element -- satori dibuja <img>; acá no hay next/image */
import type { CSSProperties, ReactNode } from 'react'
import { storyBackgroundPath, type StoryDesign } from './designs'
import type { StoryModel } from './model'

export const WIDTH = 1080
export const HEIGHT = 1920

const INK = { noche: '#fffceb', fulbito: '#1035ab', entrada: '#12251f' }
const CREAM = '#fff0c9'
const LIME = '#e4ff4c'
const dateFormat = new Intl.DateTimeFormat('es-AR', {
  weekday: 'long',
  day: '2-digit',
  month: '2-digit',
  timeZone: 'UTC',
})
const monthFormat = new Intl.DateTimeFormat('es-AR', { month: 'short', timeZone: 'UTC' })

export function fit(text: string, width: number, max: number, min = 25) {
  const em = [...text].reduce((sum, char) => {
    if ('Iil1:./ '.includes(char)) return sum + 0.34
    if ('MWmw'.includes(char)) return sum + 0.95
    return sum + (char === char.toUpperCase() ? 0.78 : 0.64)
  }, 0)
  return Math.max(min, Math.min(max, Math.floor(width / Math.max(1, em))))
}

function Field({
  x,
  y,
  w,
  h,
  children,
  style,
}: {
  x: number
  y: number
  w: number
  h: number
  children: ReactNode
  style?: CSSProperties
}) {
  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: w,
        height: h,
        display: 'flex',
        alignItems: 'center',
        lineHeight: 1,
        ...style,
      }}
    >
      {children}
    </div>
  )
}

const display = { fontFamily: 'Archivo, sans-serif', fontWeight: 900, fontStyle: 'italic' } as const

function Venue({ name, logo, design }: { name: string; logo: string | null; design: StoryDesign }) {
  const centered = design === 'fulbito'
  const width = design === 'entrada' ? 590 : centered ? 580 : 510
  const nameWidth = width - (logo ? 98 : 0)
  return (
    <Field
      x={design === 'entrada' ? 55 : centered ? 250 : 76}
      y={design === 'entrada' ? 43 : 250}
      w={width}
      h={108}
      style={{ gap: 18, justifyContent: centered ? 'center' : 'flex-start' }}
    >
      {logo && <img alt="" src={logo} width={80} height={80} style={{ flexShrink: 0 }} />}
      <div
        style={{
          ...display,
          maxWidth: nameWidth,
          fontSize: fit(name, nameWidth * 1.65, centered ? 60 : 53, 24),
          lineHeight: 1.04,
          overflow: 'hidden',
          wordBreak: 'break-word',
          maxHeight: 105,
        }}
      >
        {name}
      </div>
    </Field>
  )
}

function BookingFooter({
  model,
  logo,
  design,
}: {
  model: StoryModel
  logo: string
  design: StoryDesign
}) {
  const center = design === 'fulbito'
  const ticket = design === 'entrada'
  const x = ticket ? 55 : center ? 75 : 76
  const width = ticket ? 625 : center ? 930 : 734
  const shortUrl = fit(model.portalHost, width, ticket ? 54 : 59)
  const urlStyle = { fontSize: shortUrl, justifyContent: center ? 'center' : 'flex-start' } as const
  return (
    <>
      <Field
        x={ticket ? 55 : center ? 75 : 99}
        y={ticket ? 1167 : 1455 + (center ? 80 : 0)}
        w={ticket ? 625 : center ? 930 : 480}
        h={80}
        style={{
          ...display,
          fontSize: ticket ? 44 : center ? 45 : fit(model.cta, 470, 40),
          whiteSpace: 'nowrap',
          color: ticket ? INK.entrada : center ? '#be3011' : '#071109',
          justifyContent: center ? 'center' : 'flex-start',
          ...(design === 'noche' && { transform: 'rotate(-1.5deg)' }),
        }}
      >
        {model.cta}
      </Field>
      <Field
        x={x}
        y={ticket ? 1240 : center ? 1602 : 1571}
        w={width}
        h={ticket ? 74 : 92}
        style={urlStyle}
      >
        <div style={{ wordBreak: 'break-word', lineHeight: 1.06 }}>{model.portalHost}</div>
      </Field>
      {ticket && (
        <Field x={55} y={1320} w={210} h={56} style={{ ...display, fontSize: 33 }}>
          TURNOGOL
        </Field>
      )}
      {!ticket && !center && (
        <Field x={812} y={1581} w={212} h={68}>
          <img src={logo} alt="" width={212} height={48} />
        </Field>
      )}
    </>
  )
}

function Schedule({ model, design }: { model: StoryModel; design: StoryDesign }) {
  const total = model.hours.length
  const ticket = design === 'entrada'
  const night = design === 'noche'
  const columns = ticket ? 1 : !night && total === 4 ? 2 : total
  const rows = Math.ceil(total / columns)
  const rowHeight = ticket ? Math.min(198, 460 / rows) : rows === 2 ? 171 : 188
  const width = ticket ? 750 : 936
  const x = ticket ? 50 : 72
  const y = ticket ? 634 + (460 - rowHeight * rows) / 2 : night ? 1151 : rows === 2 ? 1169 : 1205
  const colWidth = width / columns
  const size = ticket
    ? total === 1
      ? 135
      : total === 2
        ? 104
        : 92
    : columns === 4
      ? 74
      : columns === 3
        ? 94
        : columns === 2
          ? 115
          : 158
  const centered = !ticket && !(night && total === 1)
  return (
    <>
      {!night && !ticket && total === 4 && (
        <>
          <Field x={539} y={1181} w={2} h={319} style={{ backgroundColor: INK.fulbito }}>
            {null}
          </Field>
          <Field x={110} y={1338} w={860} h={2} style={{ backgroundColor: INK.fulbito }}>
            {null}
          </Field>
        </>
      )}
      {model.hours.map(({ time, freeCourts }, index) => {
        const label = freeCourts === 1 ? '1 cancha' : `${freeCourts} canchas`
        const col = index % columns
        const row = Math.floor(index / columns)
        const singleNight = night && total === 1
        return (
          <Field
            key={time}
            x={x + col * colWidth}
            y={y + row * rowHeight}
            w={colWidth}
            h={rowHeight}
            style={{
              flexDirection: ticket || singleNight ? 'row' : 'column',
              justifyContent: centered ? 'center' : 'space-between',
              ...(col && night && { borderLeft: '2px solid #f6ffe257' }),
              ...(singleNight && { paddingRight: 20 }),
              ...(centered && { gap: 4 }),
            }}
          >
            <div style={{ ...display, fontSize: size, letterSpacing: -3 }}>{time}</div>
            {ticket && (
              <div
                style={{
                  flexGrow: 1,
                  margin: '0 29px',
                  borderBottom: '3px dashed #42524b',
                  transform: 'translateY(10px)',
                }}
              />
            )}
            <div
              style={{
                fontSize: ticket
                  ? 43
                  : columns === 4
                    ? 36
                    : columns === 3
                      ? 40
                      : total === 1
                        ? 53
                        : 42,
                ...(night && { color: '#dbe5d4' }),
                whiteSpace: 'nowrap',
              }}
            >
              {label}
            </div>
          </Field>
        )
      })}
      {model.hiddenHours > 0 && (
        <Field
          x={x}
          y={ticket ? 1080 : night ? 1380 : 1496}
          w={width}
          h={ticket ? 37 : 52}
          style={{ justifyContent: 'center', fontSize: ticket ? 31 : 33 }}
        >
          {model.hiddenHours === 1 ? 'y 1 horario más' : `y ${model.hiddenHours} horarios más`}
        </Field>
      )}
    </>
  )
}

function DateAndHeading({ model, design }: { model: StoryModel; design: StoryDesign }) {
  const date = new Date(`${model.date}T12:00:00Z`)
  const parts = dateFormat.formatToParts(date)
  const weekday = parts.find(({ type }) => type === 'weekday')?.value ?? ''
  const day = parts.find(({ type }) => type === 'day')?.value ?? ''
  const month = parts.find(({ type }) => type === 'month')?.value ?? ''
  if (design === 'entrada') {
    const shortMonth = monthFormat.format(date).replace('.', '').slice(0, 3).toUpperCase()
    return (
      <>
        <Field
          x={612}
          y={249}
          w={190}
          h={82}
          style={{ ...display, color: CREAM, fontSize: 48, justifyContent: 'center' }}
        >
          {weekday.slice(0, 3).toUpperCase()}
        </Field>
        <Field
          x={612}
          y={339}
          w={190}
          h={139}
          style={{ ...display, fontSize: 119, justifyContent: 'center' }}
        >
          {day}
        </Field>
        <Field
          x={612}
          y={477}
          w={190}
          h={66}
          style={{ ...display, fontSize: 50, justifyContent: 'center' }}
        >
          {shortMonth}
        </Field>
      </>
    )
  }
  const night = design === 'noche'
  return (
    <>
      <Field
        x={night ? 76 : 133}
        y={night ? 1019 : 1051}
        w={night ? 422 : 400}
        h={76}
        style={{
          ...display,
          fontSize: night ? 43 : 42,
          whiteSpace: 'nowrap',
          color: night ? LIME : CREAM,
          ...(!night && { transform: 'rotate(-4deg)' }),
        }}
      >
        {model.hours.length === 1 ? 'TURNO LIBRE' : 'TURNOS LIBRES'}
      </Field>
      <Field
        x={night ? 555 : 554}
        y={night ? 1019 : 1058}
        w={night ? 449 : 394}
        h={75}
        style={{
          ...display,
          fontSize: night ? 42 : 42,
          whiteSpace: 'nowrap',
          color: night ? INK.noche : CREAM,
          justifyContent: night ? 'flex-end' : 'center',
          ...(!night && { transform: 'rotate(4deg)' }),
        }}
      >
        {`${weekday.toUpperCase()} ${day}/${month}`}
      </Field>
    </>
  )
}

// La misma composición se dibuja en la demo sin red y en el render PNG.
export function StoryPlate({
  model,
  logoUri,
  tenantLogoUri,
  design,
  background = storyBackgroundPath(design),
}: {
  model: StoryModel
  logoUri: string
  tenantLogoUri: string | null
  design: StoryDesign
  background?: string
}) {
  return (
    <div
      style={{
        display: 'flex',
        position: 'relative',
        width: WIDTH,
        height: HEIGHT,
        overflow: 'hidden',
        fontFamily: 'Inter, sans-serif',
        fontWeight: 600,
        color: INK[design],
      }}
    >
      <img
        src={background}
        width={WIDTH}
        height={HEIGHT}
        alt=""
        style={{ position: 'absolute', left: 0, top: 0 }}
      />
      <div
        style={{
          display: 'flex',
          position: 'absolute',
          ...(design === 'entrada'
            ? { left: 113, top: 244, width: 854, height: 1432, transform: 'rotate(-5.5deg)' }
            : { left: 0, top: 0, width: WIDTH, height: HEIGHT }),
        }}
      >
        <Venue name={model.tenantName} logo={tenantLogoUri} design={design} />
        <DateAndHeading model={model} design={design} />
        <Schedule model={model} design={design} />
        <BookingFooter model={model} logo={logoUri} design={design} />
      </div>
    </div>
  )
}
