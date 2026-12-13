# 01 — Competencia

**Fecha de lectura: 2026-12-11.** Cada dato sale de la página que se cita. Antes de publicar cualquiera en la web, se vuelve a leer la fuente y se anota la fecha nueva.

**Límite de esta lectura.** Se leyó el texto visible de cada página. No se pudieron leer la descripción para buscadores ni los datos estructurados; los títulos son los que muestra la página convertida a texto. Las búsquedas se hicieron desde EE.UU., así que el orden de resultados no representa lo que ve un dueño en Argentina.

## 1. Tabla de precios y oferta

| | Precio por mes | 3 canchas | Prueba | Cargo al jugador | Fuente |
|---|---|---|---|---|---|
| **TurnoGol** | 1 → $45.000 … 7 → $135.000. Anual 20% menos | $80.000 | 30 días, sin tarjeta | No | `src/modules/billing/pricing.ts` |
| **Clubin** | 1 a 3 → $45.000 · 4 a 6 → $60.000 · 7 o más → $84.000. "Precio fijo 6 meses" | $45.000 | 30 días, sin tarjeta | No figura. Dice "sin comisión por reserva" | [clubinarg.com/complejos-deportivos](https://clubinarg.com/complejos-deportivos) |
| **CanchaFija** | 1 → $10.000 · 3 → $18.000 · 6 → $25.000 · 10 → $50.000 · 15 → $60.000 | $18.000 | Primer mes gratis | No figura | [canchafija.com.ar/precios](https://canchafija.com.ar/precios) |
| **ATC Sports** | 1 a 3 → $75.000; con WhatsApp → $121.000. Anual 20% menos | $75.000 | Un mes, sin tarjeta | No figura. Dice "precios fijos y sin comisiones" | [clubes.atcsports.io/precios](https://clubes.atcsports.io/precios) |
| **Clubo** | Por cancha: fútbol $27.000, otros deportes $21.000. Anual 20% menos | $81.000 | Un mes | No figura | [clubo.com.ar](https://www.clubo.com.ar) |
| **Vibe** | Gratis para el complejo | $0 | No aplica | **Sí**: "quien reserva online paga un cargo de servicio". El monto no figura hoy (el 30/10 su guía decía $1.000) | [vibe.com.ar](https://vibe.com.ar) |

Notas:
- La página de ATC muestra "$" sin aclarar la moneda. Por el contexto son pesos, pero no lo dice.
- Con asistente de WhatsApp, 3 canchas: TurnoGol $130.000 ($80.000 + $50.000), ATC $121.000.
- No se pudo leer `canchafija.com.ar/software-para-canchas-de-futbol` (bloquea la lectura automática). Queda **sin verificar**.

## 2. A quién nombran las IAs (medido el 12/12)

Sobre 18 respuestas de ChatGPT, Gemini y Perplexity a preguntas de dueño sin marca (detalle en [`medicion/2026-12-12-punto-de-partida.md`](medicion/2026-12-12-punto-de-partida.md)):

| Competidor | Respuestas que lo nombran |
|---|---|
| ReservoCancha | 7 |
| CanchaYa, Complejo, ForzApp, CanchaNube, JuegaTuCancha, Turnito | 5 cada uno |
| ATC Sports, CanchaFija | 4 cada uno |
| Easycancha | 3 |

**Vibe, Clubin y Clubo no aparecieron**, aunque en octubre ChatGPT nombraba a Vibe. Es una sola corrida: el orden cambia de una corrida a otra. Lo que sí es estable es que casi todas las fuentes citadas son los sitios de los propios competidores. Casi no hay directorios ni medios argentinos en el medio, así que **el sitio propio es la fuente principal** que leen las IAs.

Consecuencia para el plan: las comparativas se eligen por quién nombran las IAs, no por quién publica más (ver `03`). Antes de escribir cada una se leen el precio y la oferta del competidor con fuente y fecha, como en §1.

## 3. Qué publica cada uno

| | Contenido | Lo más nuevo | Qué hace bien |
|---|---|---|---|
| **Vibe** | 13 guías: 4 comparativas "Vibe o …", 3 de costos, 3 por deporte, 3 de gestión. Tutoriales. Páginas por deporte | "Actualizado el 2 de diciembre de 2026" | Título con la búsqueda exacta ("Software gratis para canchas y complejos deportivos"). Publica y refresca seguido |
| **Clubin** | Comparativa de 14 plataformas, una sección "Clubin frente a cada plataforma", una página por ciudad, páginas por tipo de institución | "Revisada el 2 de diciembre de 2026" | Precio con fecha a la vista. Se compara con nombre y apellido |
| **CanchaFija** | Directorio de complejos, páginas por deporte, software por deporte, calculadora, "demanda en tu ciudad", blog | No figura | Volumen: cientos de fichas de complejos que enlazan a su software |
| **ATC Sports** | Página de precios con preguntas frecuentes | No figura | Tamaño y marca; prensa (Forbes, iProfesional, Infonegocios) |
| **Clubo** | Solo la página principal | No figura | Precio por cancha a la vista |
| **TurnoGol** | 1 nota, 2 comparativas contra ATC | Julio de 2026 | — |

## 4. Qué se aprende

1. **Gana el que tiene la búsqueda en el título.** Vibe y Clubin ponen "software" o "gestión" y "complejos deportivos" en el título de su página principal. TurnoGol no lo tiene en ninguna.
2. **Gana el que muestra fecha reciente.** Los dos que más aparecen revisaron su contenido el 2/12. Lo nuestro dice julio.
3. **La comparativa con nombre es el formato de la categoría.** Vibe tiene 4 y Clubin una sección entera. Nosotros solo contra ATC, y con el nombre viejo ("Alquila Tu Cancha").
4. **Nadie es "solo fútbol".** Todos son multideporte o de clubes. Clubo es el único que le pone un precio aparte a la cancha de fútbol, y es más caro que el resto de sus canchas. Ese es el hueco.
5. **Nadie muestra un caso real con nombre.** Es la ventaja que habilita la decisión del 11/12.
6. **El precio bajo y el "gratis" ya están tomados.** No se compite por ahí.

## 5. Huecos de búsqueda

Relevados el 30/10 (plan anterior) y sin cambios visibles hoy. Hay que confirmarlos con Search Console cuando haya datos:

- "mejor app para gestionar un complejo de fútbol": salen apps de equipos y de ligas.
- "alternativas a ATC Sports".
- "cobrar la cancha por equipo" y "dividir el pago del turno": nadie lo responde.
- "sistema de turnos fijos para canchas de fútbol".
- "caja y buffet de un complejo de fútbol".

## 6. Riesgo de marca

Hay un producto del mismo nicho cuyo nombre difiere en una letra (TurnosGol, turnosgol.com.ar). Leído el 11/12: su página dice "Estamos renovando…" y "Nueva versión muy pronto"; publica planes en pesos ($35.000 una cancha, $50.000 de 2 a 5 canchas, $80.000 varias sedes) y "14 días gratis, sin tarjeta". El 30/10 cobraba en dólares.

Qué significa: hasta octubre una IA podía distinguirnos por la moneda. Ya no. No se los nombra en la web ni se hace una comparativa con ellos. El control está en `00` §6.

El 12/12 apareció otra marca parecida: buscando "TurnoGol" en Google, el segundo resultado es TurnoGo (turnogo.com.ar). Va al mismo control.

## 7. Cada cuánto se relee

Cada 60 días, o antes de publicar o actualizar una comparativa. Próxima lectura: semana del 08/02/2027.
