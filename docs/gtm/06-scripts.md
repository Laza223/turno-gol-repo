# 06 — Scripts listos: WhatsApp, Instagram, llamada, demo, follow-up

> Reglas de todos los scripts: cortos, sin link en el primer mensaje (WA marca spam y el link frío no se abre), una sola pregunta por mensaje, siempre con nombre del complejo y algo específico de ELLOS. Nada de "Estimado" ni "¿cómo estás? espero que bien".
>
> `[corchetes]` = completar antes de enviar. Personalización mínima obligatoria: nombre + un detalle real de su IG/Maps.
>
> Voz: los mensajes escritos hablan como empresa ("te escribimos", "escribinos", "te lo dejamos andando") y no nombran a nadie. En persona, quien va se presenta "de TurnoGol".

## 1. WhatsApp frío

### 1a. Modo discovery (primeras ~20 conversaciones — calibra el pitch y NO quema la lista)

```
Hola [nombre]! Te escribimos de TurnoGol, un sistema para complejos de
fútbol de [zona]. Estamos hablando con dueños de la zona para entender
bien cómo manejan los turnos. No te vendemos nada: te pedimos 10 minutos
un día que estés tranquilo. ¿Te queda bien esta semana?
```

Por qué funciona: pedir consejo abre puertas que pedir plata cierra. La mitad de estas charlas terminan en "¿y eso cuándo sale? me interesa" — ahí pasás al pitch. ⚠️ HIPÓTESIS: validar tasa de respuesta vs modo directo y quedarse con el mejor.

### 1b. Modo directo (después de calibrar)

```
Hola [nombre]! Te escribimos de TurnoGol. Vimos el Insta de [complejo] —
[detalle real: "se les llena el finde" / "vimos que avisan los turnos libres
por historias"]. Con TurnoGol llevás la noche del complejo desde el celu:
fijos, cobro por equipo, caja y buffet. Y tus clientes reservan solos desde
un link, a cualquier hora. Si querés, también piden seña por MercadoPago.
Es gratis, no te pedimos ningún dato de pago y te lo dejamos configurado.
¿Te mostramos cómo queda con tus canchas? Son 15 minutos, pasamos por el
complejo.
```

### 1c. Con referido (usar SIEMPRE que exista)

Abrí con lo que dijo el referidor, con sus palabras. No abras con la seña ni con las reservas online: en el piloto hubo 0 reservas online, y el valor medido está en el mostrador y la caja ([`docs/decisions/2026-09-26-referidos.md`](../decisions/2026-09-26-referidos.md) R6).

```
Hola [nombre]! Te escribimos de TurnoGol. [Referente], de [complejo del
referente], nos pasó tu contacto. Lo usa hace [N] semanas para [lo que dijo
él, con sus palabras]. ¿Te mostramos en 10 minutos cómo queda con tus
canchas? Te lo cargamos antes, así lo ves con tus precios.
```

Si el que escribe primero es él ("vengo de parte de X"):

```
¡Buenísimo, [nombre]! Gracias a [Referente] por pasarte el dato. ¿Cuántas
canchas tenés? Así te lo cargamos con las tuyas y te lo mostramos andando,
en el complejo o por videollamada, como te quede mejor.
```

## 2. Instagram DM (cuando no hay teléfono)

```
Hola! Vimos [detalle real de una publicación reciente]. Una pregunta corta:
¿los turnos los siguen manejando por WhatsApp? TurnoGol es un sistema para
complejos de fútbol de [zona]: llevás fijos, cobro por equipo, caja y buffet
desde el celu, y tus clientes reservan solos a cualquier hora. La seña por
MercadoPago es opcional, si querés.
¿Nos pasás un número y te contamos en 2 minutos por WhatsApp?
```

Objetivo del DM: **sacar la conversación a WhatsApp.** IG entierra los DMs de cuentas que no te siguen.

## 3. Visita en frío (sin cita — la más efectiva por hora invertida)

Ir 14:00-17:00 con el QR de demo impreso. Al que esté en el mostrador:

> "Buenas, ¿está el dueño? [si no] ¿A qué hora lo encuentro? Soy [nombre], de TurnoGol, un sistema para los turnos hecho acá en [zona]."
>
> [Con el dueño] "Te robo 5 minutos. ¿Cuántas veces te colgaron un turno este mes? [escuchar] Mirá, esto es TurnoGol — [mostrar en el celu la grilla de la noche: fijos, quién pagó y la caja]. Lo llevás todo desde el celu, y el que te escribe de noche reserva solo, a cualquier hora. Si querés, también le pedís seña por MercadoPago: va directo a tu cuenta. ¿Tenés 15 minutos ahora o pasamos otro día y te lo dejamos andando con tus canchas?"

## 4. Charla de dolor (5 preguntas, en orden — escuchar > hablar)

1. "¿Cómo manejás los turnos hoy? ¿WhatsApp, cuaderno, algo más?"
2. "¿Cuántas veces te colgaron un turno en el último mes? ¿Y qué hacés cuando pasa?"
3. "¿Cobrás seña? [si no] ¿Por qué no?" ← respuesta clave: acá está la objeción real
4. "¿Los fijos cómo los llevás? ¿Quién te debe ahora mismo?"
5. "La caja del día, ¿cómo la cerrás? ¿Sabés cuánto hiciste el mes pasado, cancha por cancha?"

Cierre de la charla → demo:

> "Por lo que me contás, lo que más te duele es [dolor]. Dejame mostrarte cómo queda [complejo] cargado en el sistema — te lo armamos antes de ir, vos solo mirás. ¿[día] a las [hora] estás en el complejo?"

## 5. Demo (15 minutos, presencial, con SUS canchas ya cargadas)

**Preparación (antes, 20 min):** cuenta de prueba con nombre, canchas, precios y horarios reales del complejo (de su IG o de la charla). Grilla con 3-4 reservas de ejemplo. Celu con la vista de jugador abierta y el panel admin en otra pestaña.

**Guión:**

1. **(2 min) Recap del dolor:** "Me dijiste que [X]. Mirá cómo queda."
2. **(3 min) La reserva del jugador** — el momento estrella, dárselo a él: "Tomá, hacé de cuenta que sos un cliente: entrá acá [su link], elegí cancha y hora." Que ÉL haga la reserva y la vea aparecer en la grilla. "Esto lo hace el que te escribe a las 11 de la noche, sin que vos atiendas.""
3. **(2 min) El aviso y la grilla:** mostrar la reserva apareciendo en la grilla. (El push se eliminó el 2026-12-01: no prometer que "suena en el celu" hasta que salga el aviso por WhatsApp.)
4. **(3 min) El turno colgado:** marcar una ausencia en la grilla. "Si el tipo te cuelga el turno de nuevo, el sistema solo le corta las reservas online por dos semanas." Si el complejo usa seña: "y la seña queda para vos."
5. **(2 min) Lo que le duela según la charla:** fijos (se repiten solos, quién pagó cada sesión) O caja (cierre del día, cantina, gastos) O métricas. **Solo UNO. No hacer el tour completo.**
6. **(3 min) Cierre con la oferta piloto** — texto exacto en [04-oferta-piloto.md](./04-oferta-piloto.md). Terminar con: "¿Lo dejamos andando esta semana? Decinos qué día nos pasás la foto del cuaderno y los precios."

**Si duda:** "¿Qué te frena?" → [07-objeciones.md](./07-objeciones.md). **Si dice que sí:** cargar canchas, precios y fijos AHÍ MISMO si se puede — cada día entre el sí y el setup enfría el piloto. La seña por MercadoPago se conecta solo si él la quiere, y va al final.

## 6. Follow-ups (agenda automática: +2, +5, +12 días)

**+2 días (valor, no presión):**

```
[nombre], te dejamos un video de 1 minuto de cómo queda la noche del complejo en el
celu y cómo reserva un cliente, para que lo veas cuando puedas: [link video]. Cualquier duda,
escribinos por acá.
```

**+5 días (dato concreto):**

```
[nombre], ¿pudiste verlo? Una cuenta rápida: un turno colgado por semana
a $[precio de SU turno] son $[×4] al mes que hoy se van. ¿Pasamos a
mostrarte cómo queda con tus canchas? La seña por MercadoPago es
opcional, si querés.
```

(Usar SU precio de turno, dicho por él o visto en su IG. No inventar. Nunca "ya se pagó solo".)

**+12 días (break-up — el que más respuestas saca):**

```
[nombre], último mensaje, así no te llenamos el WhatsApp. Si los turnos
por WhatsApp te funcionan bien, cerramos acá y listo. Si en algún momento
un finde de ausentes te hace ruido, escribinos y te lo dejamos andando.
Suerte con el complejo, en serio.
```

**Re-contacto a los 30-45 días (para `no-respondió` / `no-ahora`):**

```
[nombre], ¿cómo va? Te escribimos porque desde que hablamos sumamos
[complejo conocido de la zona] y [novedad real]. Si querés le preguntás
a [dueño referente] cómo le está yendo. ¿Retomamos?
```

(Solo con datos REALES. Sin clientes en la zona todavía, no usar este mensaje.)

## 7. Confirmación de demo (recorta las ausencias en las demos)

**Al agendar:** "Listo, [día] [hora] en el complejo. Te agendamos. Cualquier cambio, avisanos por acá."
**Mismo día, 3 horas antes:**

```
[nombre], te confirmamos que a las [hora] pasamos por el complejo. Llevamos
todo cargado con tus canchas así lo ves andando. Nos vemos ahí.
```

## 8. Pedido de referido (SIEMPRE tras el pago; también en un piloto que funciona)

Reglas del premio: [`docs/decisions/2026-09-26-referidos.md`](../decisions/2026-09-26-referidos.md). Por cada complejo que se registra de su parte hasta el **31/10** y paga su primer mes, 1 mes bonificado, hasta 6 meses. Se vende como "Obtené hasta 6 meses gratis de TurnoGol". Al referido no se le promete nada extra: tiene los 30 días de siempre.

**En persona, un día tranquilo, 5 minutos.** El orden importa: primero das, después pedís, y el premio va al final para que no suene a compra.

1. **Dar:** "Te traje tus números de estas semanas: [N] turnos y [N] ventas de cantina anotadas, y [N] turnos jugados que te marcó sin cobro registrado. ¿Qué es lo que más te sirvió?" → anotá sus palabras textuales, que son el corazón del mensaje de §8b.
2. **Permiso:** "¿Nos dejás contar que lo usás vos? Con números, sin números o con los que vos elijas."
3. **Pedido chico, con salida fácil:** "No te pedimos que lo vendas. Te armamos un mensaje cortito con lo que nos acabás de decir: lo leés, lo cambiás y, si te cierra, lo mandás al grupo de dueños. Si no, cero drama."
4. **Premio:** "Y por cada complejo que arranque de tu parte hasta el 31/10 y pague su primer mes, te bonificamos un mes tuyo."
5. **Plan B si le da cosa el grupo:** "Pasanos dos dueños que conozcas y les escribimos nosotros, diciendo que vamos de tu parte" → §1c.
6. **Registrar:** `grupo_wa`, `reenvio` y `referido_por` en el CRM, y una línea en [`10-aprendizajes.md`](ejecucion/10-aprendizajes.md).

## 8b. Mensaje para el grupo de dueños (en la voz del referidor)

Lo que va entre `[ ]` entra solo si es verdad para él. Él lo edita, y lo manda él.

```
Muchachos, les paso algo que uso en [complejo] hace [N] semanas: TurnoGol.
[Lo que más le sirvió, con sus palabras.] En el mostrador se anota cada
turno y cada venta de la cantina, y ves qué se cobró y qué no [sin estar
ahí]. Es un sistema de Luján, solo para complejos de fútbol: te lo dejan
andando con tus canchas y tus precios, y es gratis, sin
ningún dato de pago. Escribiles: [link wa.me con "Hola, vengo de parte de [complejo]"]
```

Cuando exista su link `/r/<código>`, se suma al final. Nunca pongas números suyos que él no aprobó.

## 9. Respuestas rápidas (guardarlas en WhatsApp Business)

- **"¿Cuánto sale?"** → "Son $30.000 por mes por cancha, incluida la primera. Con 4 canchas son $120.000, con 5 $150.000 y con 6 $180.000; pagando el año, 10% menos. Sin comisión por reserva: es un fijo, te cuelguen el turno o no. Y empezás gratis, sin ningún dato de pago. ¿Cuántas canchas tenés?" _(fuente: `src/modules/billing/pricing.ts`, [`2026-10-20-precio-uniforme-por-cancha.md`](../decisions/2026-10-20-precio-uniforme-por-cancha.md). El asistente de WhatsApp (TurnoGol Plus) es aparte. Es precio final, sin IVA aparte ([decisión del 2026-10-31](../decisions/2026-10-31-iva-precio-final.md)).)_
- **"¿Es una app que tienen que bajar?"** → "No, es un link. Lo abrís del navegador como una página. Tus clientes no bajan nada."
- **"Mandame info"** → "Te mandamos un video de 1 minuto que lo muestra andando [link]. Pero la verdad: en 15 minutos en el complejo lo ves con TUS canchas y decidís mejor. ¿Cuándo estás?"

## 10. Palancas de venta, en su versión verdadera

Regla: **se potencia el encuadre, nunca el número** ([`2026-09-26-referidos.md`](../decisions/2026-09-26-referidos.md) R6). Los ejemplos son para 5 canchas; con cada prospecto se recalculan con sus canchas y su precio de turno.

| Palanca               | Lo que decimos (es verdad)                                                                                                                                                                                           | Lo que no                                                                                                                                                                                                                                                            |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Aversión a la pérdida | "¿Cuántos turnos se jugaron anoche que nadie anotó como cobrados? Acá los ves en rojo." Con el OK de un cliente: "a [complejo] le marcó [N] en dos semanas".                                                         | "Perdías un millón": no sabemos si esa plata se perdió. Tampoco insinuar que el encargado se la queda.                                                                                                                                                               |
| Anclaje               | "Unos $1.000 por cancha por día" ($150.000 / 5 canchas / 30 días). "Por cancha, menos de lo que cobrás un turno en el mes." "Lo que cuestan unas 16 o 17 horas de un encargado" (a $8.600-9.200 la hora con cargas). | Compararnos con ATC (R6). "Sale gratis" o "se paga solo".                                                                                                                                                                                                            |
| Prueba social         | Un cliente con nombre y con su permiso, y "preguntale a él cómo le va".                                                                                                                                              | Cantidad de clientes o testimonios inventados.                                                                                                                                                                                                                       |
| Reciprocidad          | "Te lo cargamos con tus canchas, precios y fijos antes de que pagues un peso."                                                                                                                                       | —                                                                                                                                                                                                                                                                    |
| Riesgo cero           | "Empezás gratis, sin ningún dato de pago. Si no te sirve el Completo, seguís en el Gratis y no tenés que dar de baja nada." "Antes de irte, te bajás tus reservas, tus fijos y tus clientes en Excel."                                            | "Exportás todo": se bajan reservas, turnos fijos y clientes (Ajustes → Tus datos) y la caja mes a mes desde Métricas; cantina y torneos no. "Cuando quieras": un complejo bloqueado (trial vencido sin pagar o mora) no exporta, así que se baja antes de que venza. |
| Autoridad             | "Hecho en Luján, solo para complejos de fútbol."                                                                                                                                                                     | Premios, prensa, "expertos".                                                                                                                                                                                                                                         |
| Urgencia              | Una fecha real: el premio del referidor vale para las altas hasta el 31/10. "[Complejo] ya lo usa."                                                                                                                  | Cupos inventados: no hay un límite real.                                                                                                                                                                                                                             |
| Compromiso            | Un sí chiquito primero: "¿Te muestro en 10 minutos cómo queda con tus canchas?"                                                                                                                                      | —                                                                                                                                                                                                                                                                    |
