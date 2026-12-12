# 00 — Estrategia SEO de TurnoGol (v2)

**Fecha:** 2026-12-11. **Plan vigente de buscadores y asistentes de IA.** Reemplaza a `docs/visibilidad-ia/00`, `02`, `03` y `04` (31/10/2026). Decisión: [`docs/decisions/2026-12-11-plan-seo-v2.md`](../decisions/2026-12-11-plan-seo-v2.md).

Presupuesto $0. Lo ejecuta Claude en sesiones cortas; a Lazar le quedan los clics de cuenta, el OK antes de producción y los pedidos a los complejos.

| Documento | Para qué |
|---|---|
| `00-estrategia.md` (este) | Dónde estamos, qué decimos, metas, riesgos |
| [`01-competencia.md`](01-competencia.md) | Qué hace cada competidor, con fuente y fecha |
| [`02-estructura-del-sitio.md`](02-estructura-del-sitio.md) | Qué páginas van a existir y cómo se conectan |
| [`03-calendario-de-contenido.md`](03-calendario-de-contenido.md) | Qué se publica cada semana |
| [`04-hoja-de-ruta.md`](04-hoja-de-ruta.md) | Las 4 fases, tarea por tarea |
| [`05-textos-de-perfiles.md`](05-textos-de-perfiles.md) | Textos para G2, LinkedIn y YouTube |
| [`medicion/`](medicion/) | Mediciones con fecha |

Siguen vigentes del plan anterior y no se duplican acá: [`05-autoridad-externa.md`](../visibilidad-ia/05-autoridad-externa.md) (perfiles, reseñas, plantillas), [`06-medicion.md`](../visibilidad-ia/06-medicion.md) (las 25 preguntas y el protocolo), [`07-riesgos-y-lineas-rojas.md`](../visibilidad-ia/07-riesgos-y-lineas-rojas.md) y [`10-guia-plugin-claude-seo.md`](../visibilidad-ia/10-guia-plugin-claude-seo.md).

## 1. Dónde estamos (11/12/2026)

1. **El plan del 31/10 se ejecutó menos de la mitad.** Verificado contra el código y el sitio en vivo: no existe la medición inicial, ni `/nosotros`, ni las páginas de funciones, ni comparativas nuevas. Sin medición inicial no hay forma de saber si algo de lo hecho sirvió.
2. **El sitio es chico y está quieto.** El sitemap tiene 12 direcciones. El blog tiene una sola nota, de julio. Las dos comparativas son contra ATC y también de julio. `/explorar` muestra un solo complejo.
3. **La página para dueños no usa las palabras de la búsqueda.** El título de `/para-complejos` es "TurnoGol para complejos | La grilla, el cobro y la caja de tu cancha". Nadie busca eso: buscan "sistema de gestión para complejos de fútbol" o "software para canchas de fútbol".
4. **La competencia publica todas las semanas.** Vibe tiene 13 guías, actualizadas el 2/12. Clubin revisó el 2/12 su comparativa de 14 plataformas. Detalle en `01`.
5. **Clubin ahora ofrece lo mismo que TurnoGol**: 30 días de prueba sin tarjeta, sin comisión por reserva, y sale $45.000 por 1 a 3 canchas. La oferta dejó de diferenciar; lo que diferencia es ser solo de fútbol.
6. **El riesgo de marca creció** (ver §6).
7. **Medido el 12/12** ([`medicion/2026-12-12-punto-de-partida.md`](medicion/2026-12-12-punto-de-partida.md)):
   - Buscando "TurnoGol", turnogol.app sale primero en Google y en Bing. Para "sistema de gestión para complejos de fútbol" y "software para canchas de fútbol" no aparece en Google.
   - Las IAs nombran a TurnoGol en 1 de 18 respuestas a preguntas de dueño sin marca. Con la marca lo conocen, pero ChatGPT repite **el precio viejo** ($30.000 por cancha, 10% anual), "sin permanencia" y "fútbol 5, 7 y 11". Son las frases que se cargaron en la ficha de G2 el 30/10: corregir esa ficha es la tarea externa más urgente.
   - Search Console: 36 clics en 3 meses, todos de búsquedas de marca o de nombres de complejos. 8 páginas indexadas y 13 sin indexar.
   - Bing: 8 citas en Copilot y socios (todas el 1/12) y un solo dominio que enlaza.
   - Velocidad en el celular (PageSpeed de Google): 100 de 100 en home, `/para-complejos` y `/precios`. El 44 a 51 de la primera medición local, con la home bloqueada 11 s, era de la computadora donde se midió ([detalle](medicion/2026-12-12-velocidad-celular.md)).

## 2. Qué cambió respecto del plan anterior

| Tema | El plan del 31/10 decía | Hoy rige | Fuente |
|---|---|---|---|
| Modelo | Venta gratis con prueba corta del plan completo | Prueba de 30 días y después se paga. Sin versión gratuita | [`2026-11-27`](../decisions/2026-11-27-prueba-30-dias-y-precios.md) |
| Llamado a la acción | El de la venta gratis | "Probalo 30 días gratis, sin tarjeta" | Ídem |
| Precio del plan | Un precio único por cancha | Por cantidad exacta de canchas: 1 → $45.000 · 2 → $65.000 · 3 → $80.000 · 4 → $95.000 · 5 → $110.000 · 6 → $125.000 · 7 → $135.000 por mes. Anual 20% menos. 8 o más, cotización | `src/modules/billing/pricing.ts` |
| Asistente de WhatsApp | Un monto por cancha | $50.000 por mes fijo por complejo (provisorio) | Ídem |
| Avisos al complejo | Notificaciones en el celular | Mail y WhatsApp desde el número de TurnoGol | [`2026-12-01`](../decisions/2026-12-01-fin-de-push-y-avisos-por-whatsapp.md) |
| Fin de prueba | 14 días de solo lectura | Estado propio: ficha sin horarios y panel en solo lectura | `2026-11-27` |
| Clientes | No se publica nada | Se puede publicar **un caso con nombre, con permiso escrito** | Decisión del 11/12 |
| Recordatorios al jugador, torneos | Se nombraban como futuro | No se nombran | `CLAUDE.md`, vetos |

Todo lo demás de las decisiones D1 a D14 del plan anterior se conserva: home híbrida, comparativas con nombre y datos con fuente, el nombre de Lazar no aparece, la agencia no se menciona, repo público, presupuesto $0, la seña como opcional y nunca de titular.

## 3. La frase

Es lo que queremos que repita una IA cuando describe a TurnoGol. Va igual en títulos, primer párrafo, datos estructurados y perfiles externos.

**Larga** (primer párrafo de `/para-complejos`, `/nosotros`, `llms.txt`, G2 y Capterra):

> TurnoGol es el sistema de gestión hecho solo para complejos de fútbol: manejás la noche entera desde el celular (turnos fijos que se repiten solos, cobro por equipo, caja y buffet) mientras tus jugadores reservan online las 24 horas, sin bajarse una app. Sin comisión por reserva y sin cargo al jugador.

**Media** (descripción para buscadores, hasta 155 caracteres):

> Sistema de gestión para complejos de fútbol: turnos fijos, cobro por equipo, caja y buffet, y reservas online 24/7. Sin comisión por reserva.

**Corta** (categoría en perfiles y firma):

> Sistema de gestión para complejos de fútbol

**Bio de Instagram:**

> Sistema de gestión para complejos de fútbol ⚽ Fijos, cobro por equipo, caja, buffet y reservas online 24/7. Probalo 30 días gratis 👇

"Sin cargo al jugador" se verificó contra el código el 31/10. Hay que volver a verificarlo antes de cada publicación que lo use.

## 4. Cómo se defiende el precio

Precio por mes para 3 canchas, leído el 11/12 (fuentes en `01`):

| TurnoGol | Clubo | ATC | Clubin | CanchaFija | Vibe |
|---|---|---|---|---|---|
| $80.000 | $81.000 | $75.000 | $45.000 | $18.000 | $0 para el complejo; el jugador paga un cargo por cada reserva online |

TurnoGol está entre los más caros. El precio no se toca. Se defiende así, en este orden:

1. **Hecho solo para fútbol.** Cobro por equipo y de a partes, fijos que se repiten solos, el turno de la 1 de la mañana que cuenta en la noche que arrancó, caja y buffet. Se muestra con la tabla de funciones de cada comparativa, no con adjetivos.
2. **Sin cargo al jugador.** "Gratis para el complejo" muchas veces quiere decir "lo paga tu cliente". Se dice con nombre, fuente y fecha.
3. **Sin riesgo.** 30 días gratis, sin tarjeta, cancelás cuando querés.
4. **Prueba real.** Un caso con nombre, que ningún competidor chico tiene publicado.

Nunca se dice "más barato", "el mejor" ni "número 1".

## 5. Metas

Son hipótesis. La columna "Hoy" se completa con la medición de la semana 1.

| Métrica | Hoy | 3 meses (10/03) | 6 meses (10/06) | 12 meses (10/12/2027) |
|---|---|---|---|---|
| Páginas indexadas en Google (Search Console) | 8 | 25 | 35 | 45 |
| Buscando "TurnoGol" en Google desde Argentina, turnogol.app sale primero | sí | sí | sí | sí |
| Respuestas de IA a la marca que dicen el precio y la oferta vigentes | 0 de 1 (ChatGPT, precio viejo) | la mayoría | todas | todas |
| Preguntas núcleo (las 8 de `06`) donde una IA nombra a TurnoGol | 1 de 18 respuestas (una corrida) | medido 3 meses seguidos | 10% en 1 motor | 25% en 2 motores |
| Sitios de terceros que nombran a TurnoGol | 2 (G2 y la agencia) | 5 | 8 | 15 |
| Pruebas de 30 días que llegan por buscador o por una IA | sin medir (no se registra el origen) | la primera | 1 por mes | 1 por semana |
| Velocidad en el celular (PageSpeed de Google) en home, `/para-complejos` y `/precios` | 100 de 100 | en verde | en verde | en verde |
| Dominios que enlazan a turnogol.app (Bing Webmaster) | 1 | 5 | 10 | 20 |

No se usa "autoridad de dominio": es un número de herramientas pagas. Lo reemplaza la última fila.

**Advertencia.** Este plan no trae clientes en semanas. Lo publicado tarda días o semanas en aparecer en respuestas con búsqueda, y mucho más en la memoria de los modelos. El canal de corto plazo sigue siendo la venta directa (`docs/gtm/`).

## 6. Riesgos

| Riesgo | Qué pasa hoy | Qué se hace |
|---|---|---|
| **Marcas casi iguales (TurnosGol, y TurnoGo, que sale segundo en Google buscando "TurnoGol")** | Su sitio ahora publica precios en pesos parecidos a los nuestros, ofrece prueba sin tarjeta y anuncia "nueva versión muy pronto" (leído el 11/12). Antes cobraba en dólares y era fácil distinguirlos | No se los nombra en la web. Un solo nombre, una sola frase, un solo dominio. **Punto de control el 01/02/2027** con las 4 preguntas de marca de `06`: si la mitad o más de las respuestas nos mezcla, se abre la decisión del nombre. Decide Lazar |
| **Prometer algo que no existe** | Quedan promesas sin respaldo en el sitio: "cierre diario", "menos de 10 minutos", "el 60% de las canchas", "queda atrapado" | Se corrigen en la Fase 1. Regla: cada dato lleva fuente y fecha; cada función nombrada tiene que estar en producción |
| **La oferta ya no diferencia** | Clubin copió prueba, plazo y "sin comisión" | Cada página abre con un rasgo de fútbol, no con la oferta |
| **Comparativas viejas** | Las nuestras son de julio; las de ellos, del 2/12 | Toda comparativa muestra "datos leídos el…" y se relee cada 60 días |
| **Un solo complejo visible** | `/explorar` dice "1 complejo" | No se inflan números. El texto de esa pantalla es una decisión de producto de Lazar (ver `04`, "Para decidir") |
| **Repo público** | Lo que se escribe acá se indexa | Sin nombres de clientes ni precios especiales en documentos, commits o PRs |
| **No sostener la medición** | Ya pasó: el plan anterior nunca midió | La medición es la primera tarea de cada mes y condición para abrir la fase siguiente |

## 7. Qué NO se hace

- Páginas por ciudad con menos de 3 complejos activos en esa ciudad, versiones por país o por idioma.
- Pagar herramientas, anuncios en asistentes o prensa.
- Inflar números, inventar cupos o decir "el mejor".
- Nombrar o compararse con la marca casi igual.
- Publicar algo de un cliente sin su permiso escrito.
- Nombrar funciones que no están en producción (recordatorios al jugador, cobro automático de los fijos, torneos, lo que falte de RIVAL).
- Decir "sin permanencia" (va "cancelás cuando querés") o "fútbol 5, 7 y 11" (va "de fútbol 4 a fútbol 11").
- Esperar que `llms.txt` o las preguntas frecuentes marcadas muevan algo solos: son prolijidad.
