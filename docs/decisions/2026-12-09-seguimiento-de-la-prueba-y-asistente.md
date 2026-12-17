# Seguimiento de la prueba de 30 días y asistente de TurnoGol

Fecha: 2026-12-09. Decisor: Lazar, en el chat. **Estado del código:** el punto 1 (reglas, mails y permiso) está en construcción; los puntos 2 y 3 faltan.

Desarrolla el punto 4 de [`2026-12-01-fin-de-push-y-avisos-por-whatsapp.md`](2026-12-01-fin-de-push-y-avisos-por-whatsapp.md) ("Mensajes durante la prueba de 30 días").

## 1. Mensajes según lo que el complejo hizo

Durante la prueba, TurnoGol le escribe al complejo según lo que hizo o no hizo, no por calendario fijo. Tope de 7 mensajes de WhatsApp por complejo en los 30 días, uno por día como máximo, nunca entre las 00 y las 08. Se corta si el complejo paga, apaga los avisos o deja de estar en prueba.

| Paso | Cuándo | Sale solo si | Mail |
|---|---|---|---|
| `welcome` | Al arrancar la prueba | aceptó WhatsApp | ya existía (`trial_welcome`) |
| `setup` | Día 1 | faltan canchas u horarios | ya existía (`onboarding_abandoned`) |
| `share_link` | Días 3 a 6 | no compartió el link ni tuvo reservas online | nuevo |
| `first_booking` | A la mañana siguiente | entró la primera reserva online | nuevo |
| `week_one` | Días 7 a 13 | siempre, con dos versiones (lo usó o no) | nuevo |
| `ending` | Faltan 7 y 1 día | sigue en prueba | ya existía (`trial_ending`) |
| `expired` | Día 30 | venció | ya existía (`trial_expired`) |

- El día se cuenta desde que arranca la prueba (`tenants.trial_started_at`): al crear el complejo en el alta común, y cuando el dueño lo reclama si lo armó un vendedor.
- Solo entran los complejos cuya prueba arranca después de publicar esto. Los que ya estaban en prueba no reciben una ráfaga.
- `first_booking` sale a las 10:00 del día siguiente y no en el momento: en el momento ya llega el mail de reserva nueva.
- Sale por mail y por WhatsApp. El mail sale primero porque no depende de nada externo.

## 2. Permiso de WhatsApp

Se pide en el alta, con la casilla ya tildada, y se puede apagar en Ajustes. Queda guardado el número, la fecha y una fila en `audit_logs`. Sin ese permiso el complejo recibe solo los mails.

## 3. Asistente de TurnoGol

Cuando el dueño contesta uno de esos mensajes, le responde un asistente con IA en el número de TurnoGol.

- Usa Claude (Anthropic). El bot de cada complejo sigue con OpenAI: la regla de "un solo proveedor de IA" de [`2026-10-20-bot-whatsapp.md`](2026-10-20-bot-whatsapp.md) se levanta solo para este asistente.
- Solo le contesta a un celular que un complejo dejó con permiso. Cualquier otro número se ignora y no se guarda: esa línea es también la de ventas.
- Si alguien de TurnoGol contesta desde el celular, el asistente se calla 6 horas en ese chat.
- Solo lee. No carga ni cambia nada en el complejo, no promete descuentos ni días extra y no inventa precios. Eso lo pasa a una persona.
- Tiene un tope de gasto mensual. Al llegar se calla y avisa por mail.

## Lo que viene: el agente de TurnoGol (2026-12-12)

Lazar quiere un agente de TurnoGol con Claude que haga el seguimiento de cada complejo registrado y también de los interesados que escriben desde redes o de donde sea, con tono de vendedor, y que pueda hacer acciones además de contestar. Se planifica en una sesión aparte.

- El punto 3 de esta decisión (el asistente) queda a la espera de ese plan: no se construye por su cuenta.
- Los pasos del punto 1 y sus mails siguen igual. Son la base que el agente va a usar: le dicen cuándo escribir y qué le pasa a cada complejo. El agente se suma encima, no los reemplaza.
- Lo que este agente decida sobre interesados, acciones y modelo supera lo que dice el punto 3 y el "Fuera de esta decisión" de abajo.

## Fuera de esta decisión

El aviso "primera reserva del día", la alerta de derivación del bot por WhatsApp y un asistente para interesados que todavía no son clientes (ahora entra en el agente de TurnoGol, ver arriba).
