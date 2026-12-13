# Punto de partida SEO/IA, 2026-12-12 (2026-W50, set v1)

Medición antes de cambiar nada del sitio. Datos crudos en `2026-12-12-respuestas.csv`. Sin capturas.

## Método

- Navegador: Chrome real del dueño, solo lectura. Una pestaña propia, cerrada al final. No se creó cuenta, no se inició sesión, no se aceptó nada.
- Chat nuevo por pregunta, texto copiado tal cual, búsqueda web como viene por defecto.
- **ChatGPT**: `con_sesion`, en "chat temporal". Ese chat por defecto puede leer la memoria y las instrucciones personalizadas de la cuenta; para no contaminar, se eligió la opción "Sin personalizar" (es un selector del chat temporal, no cambia la configuración de la cuenta). 12 respuestas: las 8 preguntas de set (R01 se corrió dos veces porque en la primera no se había leído la descripción) y M02, M03, M04.
- **Gemini**: `con_sesion`, chat temporal. 8 respuestas (7 genéricas + M01). No mostró enlaces a fuentes, así que no hay dominios de terceros de Gemini.
- **Perplexity**: `sin_sesion` (anónimo). Solo se pudieron hacer 3 preguntas (N01 a N03); a la tercera apareció el muro de "Iniciá sesión" y no se resolvió ni se saltó.
- **Copilot**: no medible, pide iniciar sesión en la primera pantalla.
- ChatGPT N01: los dominios de fuentes no se capturaron (la primera extracción no los trajo y el chat temporal no se puede reabrir). En N02, N03 y Perplexity N02/N03 la lista de fuentes está incompleta.
- La respuesta de ChatGPT varía entre corridas: R01 nombró a TurnoGol en la corrida 1 y no en la 2. Un set de una sola corrida es ruido; para tendencia hacen falta varias corridas.

## Presencia de TurnoGol por motor

| Motor | Preguntas genéricas (N01, N02, N03, N06, N07, R01, C01) | Preguntas de marca (M01 a M04) | Total |
|---|---|---|---|
| ChatGPT | 1 de 8 (solo R01 corrida 1) | 4 de 4 | 5 de 12 |
| Gemini | 0 de 7 | 1 de 1 (M01) | 1 de 8 |
| Perplexity (sin sesión) | 0 de 3 | no medible | 0 de 3 |
| Copilot | no medible (login) | no medible | n/d |

Lectura: en preguntas donde el dueño de un complejo busca una solución sin conocer la marca, TurnoGol casi no aparece (1 de 18 respuestas genéricas medidas). Cuando se pregunta por el nombre, los motores lo conocen. Ninguno confundió a TurnoGol con TurnosGol en las respuestas de descubrimiento; en ChatGPT M01 y M04 la respuesta sí menciona TurnosGol en algún punto (no se leyó el contexto).

Calidad de la descripción cuando lo nombran:
- ChatGPT M01 y Gemini M01: lo llaman "fútbol 5, 7 y 11" (frase vetada en el copy del producto) y mezclan el lado jugador (buscar jugadores).
- ChatGPT M03: **precio desactualizado**: dice $30.000 por cancha lineal y 10% de descuento anual; el modelo vigente es decreciente por cancha y 20% anual. También repite "sin permanencia", que está prohibido en el copy. Conviene revisar de dónde lo toma (la página de precios o un texto viejo).
- ChatGPT M02: reconoce que hay pocas opiniones independientes, G2 sin reseñas verificadas, y cita un testimonio de un complejo cliente publicado en el sitio de la agencia desarrolladora.
- ChatGPT M04: compara con ATC con varias celdas "No verificado" y le atribuye a TurnoGol cosas a verificar (búsqueda de rivales, soporte 24/7).

## Los 10 competidores más nombrados

Conteo por respuesta, sobre 18 respuestas genéricas (ChatGPT 8 incluida la repetición de R01, Gemini 7, Perplexity 3), contando también menciones que solo aparecen como enlace. Aproximado.

| # | Competidor | Respuestas |
|---|---|---|
| 1 | ReservoCancha | 7 |
| 2 | CanchaYa | 5 |
| 3 | Complejo | 5 |
| 4 | ForzApp | 5 |
| 5 | CanchaNube | 5 |
| 6 | JuegaTuCancha | 5 |
| 7 | Turnito / Turnito App | 5 |
| 8 | ATC Sports (Alquila Tu Cancha) | 4 |
| 9 | CanchaFija | 4 |
| 10 | Easycancha | 3 |

Siguen: Canchero (2), PlayCrew (2), Sacatucancha (2), PartiDale (2). Gemini nombra mucho a ATC y JuegaTuCancha; ChatGPT, a Complejo, CanchaYa y ForzApp. Perplexity anónimo respondió con actores de España (Eversports, FutbolCRM), sin ninguno argentino.

## Los 10 dominios de terceros más citados

Solo ChatGPT y Perplexity mostraron fuentes. Son los sitios donde hay que aparecer o ser mencionado.

| # | Dominio | Respuestas |
|---|---|---|
| 1 | forzapp.com.ar | 4 |
| 2 | canchaya.ar | 3 |
| 3 | complejo.ar | 3 |
| 4 | canchanube.com | 3 |
| 5 | reservocancha.com.ar / .com | 3 |
| 6 | playcrew.com.ar | 2 |
| 7 | todoturnos.com.ar | 2 |
| 8 | turneroapps.com.ar | 2 |
| 9 | sacatucancha.com | 2 |
| 10 | partidale.com / jogosports.app | 2 cada uno |

Observación: son casi todos sitios propios de los competidores. Las únicas fuentes independientes vistas fueron G2 (M02), `competize.com` (blog de comparativas, Perplexity N01) y el blog de comparativas de un competidor. No apareció ningún medio ni directorio argentino que sirva de intermediario.

## Buscadores

**Google (google.com.ar)**
- `TurnoGol`: 1 turnogol.app (TurnoGol | Reservá cancha de fútbol online en tu zona) · 2 turnogo.com.ar (TurnoGo) · 3 g2.com (TurnoGol Reviews 2026) · 4 demo.turnosgol.com.ar (TurnosGol demo) · 5 instagram.com. Posición de turnogol.app: **1**. Solo se capturaron 5 resultados.
- `sistema de gestión para complejos de fútbol`: atcsports.io, clubify.com.ar, canchero.com.ar, gestionclub.com.ar, juegatucancha.com, clubinarg.com, canchaya.ar, sodi.com.ar, canchafija.com.ar. turnogol.app: **no aparece** en los primeros 9 capturados.
- `software para canchas de fútbol`: canchafija.com.ar, atcsports.io, ubitec.co, juegatucancha.com, canchaya.ar, clubify.com.ar, canchero.com.ar, reservocancha.com.ar, listado.mercadolibre.com.ar. turnogol.app: **no aparece**.
- Sin pedido de verificación.

**Bing**
- `TurnoGol`: 1 TurnoGol | Reservá cancha de fútbol online en tu zona (turnogol.app, inferido por el título; los enlaces son redirecciones) · 2 TurnosGol "Nueva versión muy pronto" · 3 "TurnoGol" (dominio sin identificar) · 4 Instagram @turnogol · 5 TIROGOL (noticias deportivas) · 6 Instagram. Posición de turnogol.app: **1**. Hay confusión visible con TurnosGol en resultado 2.
- `sistema de gestión para complejos de fútbol`: solo se capturaron 2 resultados orgánicos: laredondagestion.com.ar y **turnogol.app/blog** (posición 2, artículo "Los Mejores Sistemas de Gestión para Canchas de Fútbol…").
- `software para canchas de fútbol`: ubitec.co, canchafija.com.ar, canchy.com.ar, cisne.com.ar, canchaya.ar, canchero.com.ar, forzapp.com.ar, canchalista.com, canchai.app, playcrew.com.ar. turnogol.app: **no aparece**.

## Google Search Console (propiedad de dominio turnogol.app, últimos 3 meses: 11/9 a 10/12/2026)

- Clics **36** · impresiones **577** · CTR **6,2 %** · posición media **5,6**.
- Top consultas (clics / impresiones): "tu gol" 1/43 · consulta con el nombre de un complejo cliente 0/30 · "tu gol app" 0/8 · consulta con el nombre de otro complejo 0/7 · "turnol" 0/6 · otra consulta con el nombre de un complejo cliente 0/3 · "turno soccer" 0/2 · "centro futbol gol" 0/2 · "gol reservas" 0/2 · variante con tilde de la consulta del complejo cliente 0/2 · "alquilar una cancha" 0/1 · "centro gol" 0/1 · tres consultas con nombres de otros complejos, 0/1 cada una. Todo es búsqueda de marca o de nombres de complejos; no hay ninguna consulta genérica de categoría ("software para canchas", etc.).
- Top páginas (clics / impresiones): `/` 31/232 · página de un complejo cliente 2/270 · `/blog/mejores-sistemas-gestion-canchas-futbol-argentina-2026` 1/61 · `/para-complejos` 1/49 · `/precios` 1/49 · `/explorar` 0/65 · otra página de complejo cliente 0/2 · `/rival` 0/1.
- Indexación: **8 indexadas, 13 no indexadas**. Motivos: página con redirección 3 · no encontrada (404) 1 · descubierta, actualmente sin indexar 5 · rastreada, actualmente sin indexar 4. Validación "no iniciada" en todos.
- Sitemaps: `https://turnogol.app/sitemap.xml`, estado Correcto, enviado el 22/9/2026, última lectura 11/12/2026, 12 páginas descubiertas.

## Bing Webmaster Tools (turnogol.app)

- Rendimiento 3 meses (desde 1/11): **1 clic, 62 impresiones, CTR 1,61 %**. Única consulta con clic: "turnogol" (6 impresiones, posición 6,17). El resto son consultas sueltas de fútbol sin relación (algunas ruido).
- **AI Performance** (citas en Copilot y socios): **8 citas** en total, todas el 1/12/2026 (1 página citada); sin consultas ni páginas listadas ("no data"). Es el único indicio de presencia en Copilot, que por sí mismo no se pudo consultar.
- **Backlinks**: **1 dominio de referencia**, 1 página, 1 texto ancla: el sitio de la agencia desarrolladora (enlace propio, no cuenta como autoridad externa).
- Site Explorer: 22 URLs indexadas, 0 errores, 7 advertencias, 2 excluidas (25 URLs en total); últimos 6 meses 13 clics y 591 impresiones.

## Qué no se pudo medir

- Copilot: requiere login. Se anotó "no medible sin sesión".
- Perplexity: N06, N07, R01, C01, M01, M02, M03, M04 (muro de login tras 2 consultas).
- Gemini: no entrega enlaces a fuentes; no hay dominios de terceros ni confirmación de si cita turnogol.app en M01. M02 a M04 no estaban en el alcance de Gemini.
- ChatGPT N01: dominios de fuentes.
- Todas las mediciones son de una sola corrida (salvo R01 en ChatGPT); la variación entre corridas ya se vio.
