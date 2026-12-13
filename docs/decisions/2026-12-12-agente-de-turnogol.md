# El agente de TurnoGol

Fecha: 2026-12-12. Decisor: Lazar, en el chat (por select y aprobando el plan). **Estado del código:** nada implementado.

Reemplaza el punto 3 ("Asistente de TurnoGol") de `2026-12-09-seguimiento-de-la-prueba-y-asistente.md`. Ese documento está en la rama `feat/seguimiento-prueba` y todavía no llegó a `main`. Los pasos y los mails del punto 1 de esa decisión no cambian: el agente se suma encima de ellos.

## Qué es

Un vendedor con IA (Claude, de Anthropic) en la línea de WhatsApp de TurnoGol. Atiende a los interesados que llegan de anuncios, de la experiencia de venta o de donde sea, y a los complejos registrados. Les hace seguimiento y puede hacer algunas acciones.

| A quién | Para qué |
|---|---|
| Interesado nuevo | Que arranque la prueba de 30 días. Si manda la foto de su cuaderno, le arma el complejo |
| Complejo en prueba | Dudas, primera reserva online y pago antes del día 30 |
| Complejo que paga | Soporte de uso y carga de fijos desde una foto. Lo de facturación va a una persona |
| Complejo vencido o dado de baja | Contesta si escribe. No le escribe por su cuenta |
| Jugador que escribe por error | Le pasa el link del complejo que busca |

## Decisiones

1. **Modelo:** Claude Opus 5.5 (`claude-opus-5-5`). La regla de "un solo proveedor de IA" de [`2026-10-20-bot-whatsapp.md`](2026-10-20-bot-whatsapp.md) se levanta solo para este agente. El bot de cada complejo sigue con OpenAI.
2. **Se paga con los créditos de API del plan Max del dueño** (USD 100 por mes). Vencen cada ciclo, no se acumulan y, si se terminan, la API corta sin cobrar nada. Llegando al tope, el agente se calla y cada mensaje nuevo se avisa por mail para no perder a nadie.
3. **Convivencia con el dueño en la misma línea.** La línea está en coexistencia con el celular del dueño, que también vende por ahí.
   - Un chat donde el dueño escribió en los últimos 14 días es del dueño, y el agente no contesta.
   - Los chats que ya existían al prenderlo también son del dueño.
   - El agente atiende los contactos nuevos y los que el dueño le devuelve desde el super admin.
4. **Pasa a una persona** con un motivo de lista cerrada cuando:
   - piden descuento o un precio especial;
   - el complejo tiene 8 canchas o más;
   - piden extender la prueba;
   - el contacto está enojado o pide hablar con una persona;
   - el agente no sabe la respuesta;
   - el modelo se niega a contestar.

   El aviso al dueño va por mail.
5. **Acciones permitidas.** Las dos exigen un sí del contacto en un mensaje posterior, quedan en `audit_logs` y se pueden deshacer desde el super admin.
   - Armar el complejo de un interesado como borrador y mandarle el link de entrega para que lo reclame con su contraseña. Es el mismo circuito que el de los vendedores ([`2026-11-30-vendedores.md`](2026-11-30-vendedores.md)), sin comisión.
   - Cargar los fijos de un complejo registrado desde una foto, con la vista previa de siempre. Solo si quien escribe es del staff de ese complejo.
6. **Acciones que nunca hace:**
   - precios fuera de lista, descuentos, extender la prueba, cambiar el plan;
   - Mercado Pago, cobros y reembolsos;
   - tocar reservas, caja o canchas de un complejo registrado;
   - borrar cosas o prometer funciones que no existen.

   Esos límites están en el código, no en las instrucciones del modelo.
7. **Seguimiento por su cuenta:**
   - Dentro de las 24 h desde el último mensaje del contacto, texto libre.
   - Fuera de esa ventana, solo plantillas aprobadas por Meta, de una lista cerrada.
   - A un interesado se le escribe solo si aceptó en el chat que se le escriba. El agente cierra cada charla acordando el próximo contacto, y ese sí queda guardado con fecha.
   - Si un interesado deja de contestar, recibe 2 recordatorios, a los días 2 y 7. Después, nada hasta que escriba.
   - Un mensaje por su cuenta por contacto y por día, contando los del seguimiento de la prueba.
   - Solo entre las 9 y las 21 (hora argentina). Las respuestas salen a cualquier hora.
8. **Identidad:** habla con voz de empresa y no usa el nombre del dueño. No dice que es una persona. Si le preguntan en serio si es un bot, no lo niega y ofrece pasar con alguien del equipo.
9. **Datos (Ley 25.326):**
   - La memoria de cada contacto es una ficha de campos cerrados, sin texto libre sobre la persona.
   - Los mensajes se guardan 90 días.
   - Las fotos no se guardan: solo lo que se sacó de ellas.
   - `/privacidad` suma que TurnoGol escribe por WhatsApp, que contesta un asistente con IA y que Anthropic es subprocesador.
10. **Canales:** primero WhatsApp. Kapso no trae Instagram ni Facebook: mientras tanto, la bio y los anuncios mandan a WhatsApp. Una integración directa con Instagram se decide con evidencia de cuántos mensajes llegan por ahí.
11. **Puesta en marcha:** primero en modo sombra. El agente escribe lo que contestaría pero no lo manda, para compararlo con las respuestas reales. Se prende en vivo con el OK del dueño. Flags `turnogol_agent` y `turnogol_agent_live`, globales en `false`.

## Costos estimados (se miden en modo sombra)

- **Claude:** entre 5 y 9 centavos de dólar por respuesta. Con USD 100 rinde unas 100 a 150 charlas completas por mes.
- **WhatsApp:** plantillas de marketing ≈ USD 0,06 y de utility ≈ USD 0,03, según terceros. Desde el 2026-10-01 Meta cobra también las respuestas, ≈ USD 0,026; puede haber un cupo gratis por mes, a confirmar con la primera factura.
- **Kapso Free:** 2.000 mensajes por mes en la línea, contando los chats del dueño. Al llegar, el agente queda mudo hasta el ciclo siguiente.

## Fuera de esta decisión

Cobros, descuentos, extender la prueba, cargar canchas u horarios en un complejo registrado, Instagram directo, llamadas, mails escritos por el agente y cambios al bot de los complejos.
