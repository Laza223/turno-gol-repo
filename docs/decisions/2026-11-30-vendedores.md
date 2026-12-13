# Decisión: vendedores de TurnoGol y alta en campo

**Fecha:** 2026-11-30 · **Decide:** Lazar (founder), por select en el chat y aprobando el plan.
**Diseño técnico:** [`docs/planning/2026-11-30-vendedores-diseno.md`](../planning/2026-11-30-vendedores-diseno.md)
**Estado del código:** borrador invisible, entrega por link y modo venta del super admin en producción. Vendedor con usuario y panel propios (decisiones 1 y 5) construido detrás del flag `sellers`, apagado. Falta: acceso de 7 días, comisiones y cartera.

## Por qué

El dueño de un complejo no tiene tiempo de cargar canchas, precios y horarios. La venta que funciona es en persona y dejándole el complejo armado. Hoy eso solo lo puede hacer un super admin desde el alta asistida ([`2026-10-22-alta-asistida.md`](2026-10-22-alta-asistida.md)), que tiene cuatro límites:

- quien la usa ve y puede entrar a todos los complejos;
- pide el mail del dueño de entrada y la prueba empieza a correr en el acto, haya dicho que sí o no;
- el complejo nace sin canchas, sin precios y sin horarios;
- no queda registrado quién lo vendió, ni hay un registro local de qué pagó cada complejo cada mes.

## Decisiones

1. **Existe el vendedor de TurnoGol, y no es un super admin.** Tiene usuario y panel propios (`/vendedor`) y ve solo los complejos que dio de alta. Lo crea y lo desactiva el super admin.
2. **El vendedor arma el complejo antes de la visita, como borrador.** El borrador es invisible: sin ficha pública, sin buscador, sin RIVAL, sin mails, sin asistente de WhatsApp, sin prueba corriendo y sin contar en las métricas.
3. **El borrador lleva solo datos del negocio:** nombre, dirección, canchas, horarios y precios. La grilla del borrador es solo para mirar: no se cargan reservas de ejemplo. Los turnos fijos y cualquier dato de clientes del complejo se cargan después de que el dueño aceptó.
4. **La entrega la hace el dueño desde su celular.** Abre un link de un solo uso, crea su contraseña y acepta los términos él mismo. Recién ahí el complejo pasa a prueba y arrancan los 30 días. El vendedor nunca conoce ni elige la contraseña del dueño.
5. **El complejo queda atribuido al vendedor que lo entregó.** La atribución no cambia sola; solo el super admin puede reasignarla, y queda auditado.
6. **Después de la entrega, el vendedor conserva acceso a ese complejo durante 7 días y se corta solo.** El dueño ve ese acceso en Equipo y puede cortarlo antes o volver a abrirlo; cada reapertura dura otros 7 días.
7. **Con ese acceso el vendedor entra solo a Hoy, Grilla, Canchas y turnos fijos.** Nunca a Equipo, facturación, Mercado Pago, exportación de datos, Caja, Jugadores ni al resto de Ajustes.
8. **El vendedor cobra una comisión: un porcentaje de cada pago del plan que haga el complejo, durante una cantidad acotada de meses de plan pagados.** Un pago anual cuenta por los 12 meses que cubre. Sin pago del complejo no hay comisión. El extra del asistente de WhatsApp no comisiona. Los complejos de 8 canchas o más comisionan el mismo porcentaje sobre lo cotizado, y cada uno de esos cobros lo revisa el super admin antes de liquidar.
   La comisión de un cobro se liquida recién cuando ese cobro tiene 30 días, para no pagar comisiones de cobros que después se devuelven.
9. **La comisión nunca supera lo que el complejo pagó.** Por eso es un porcentaje y no un monto fijo.
10. **El porcentaje y el tope se guardan por vendedor en la base** y se copian al complejo en el momento de la entrega, para que un cambio posterior no altere lo ya vendido. Los números no van en el repositorio.
11. **Un vendedor que deja de vender sigue cobrando los complejos que ya cerró,** salvo falta grave.
12. **El vendedor no cobra plata del complejo ni ofrece descuentos.** El complejo paga su plan desde su panel, como cualquier otro.
13. **La liquidación es manual:** el sistema calcula, el super admin transfiere y marca como pagado, y el vendedor ve su extracto.
14. **Se arranca con pocos vendedores y zonas asignadas a mano.** El reparto de zonas, el bloqueo de prospectos y los recorridos dentro del panel quedan para después.
15. **Los primeros recorridos los hace el fundador,** con los vendedores acompañando, para medir el guion de visita antes de delegarlo.

## Qué no cambia

- El precio del plan, la prueba de 30 días y el estado `trial_expired` ([`2026-11-27-prueba-30-dias-y-precios.md`](2026-11-27-prueba-30-dias-y-precios.md), [`2026-11-23-precio-por-cantidad.md`](2026-11-23-precio-por-cantidad.md)).
- El programa de referidos entre complejos ([`2026-10-31-referidos-permanentes.md`](2026-10-31-referidos-permanentes.md)).
- El alta asistida del super admin y la impersonación siguen como están.
- Nunca texto libre sobre personas: las tablas nuevas no llevan notas.

## Pendientes del dueño

Se definen antes de construir la parte que depende de cada uno. Los valores van en la documentación comercial privada.

1. El texto de la pantalla de entrega: los términos que acepta el dueño y el permiso de acceso del asesor. Hoy no existe un registro de aceptación de términos del staff; se agrega con esta entrega.
2. La forma legal de la relación con el vendedor.
3. El plazo máximo para completar los meses que comisionan y el día de liquidación.
4. Si la comisión y el premio de referidos se acumulan cuando un complejo llega por las dos vías.
5. El tope de borradores abiertos por vendedor y a los cuántos días se borra un borrador sin entregar. **Días: 30** (decidido el 2026-12-12; el barrido todavía no está construido). El tope sigue pendiente.

## Riesgos aceptados

- **Quien intercepte el link de entrega puede quedarse con el complejo.** Lo acotan el vencimiento a las 48 horas, el uso único y que una cuenta con el mail sin confirmar no puede activar el plan ni invitar al equipo.
- **Durante los 7 días el vendedor ve los nombres de los clientes del complejo en Hoy y en la Grilla.** La pantalla de entrega lo dice y el dueño puede cortar el acceso.
- **La cuenta del vendedor no tiene segundo factor** en esta etapa.
- **Un pago devuelto después de liquidar** (pasados los 30 días) se descuenta de la liquidación siguiente con una línea negativa.
