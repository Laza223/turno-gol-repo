# 03 — Calendario de contenido

**Fecha:** 2026-12-11. Qué se publica, cuándo y para responder qué búsqueda. Las tareas técnicas están en [`04`](04-hoja-de-ruta.md).

## Reglas de toda pieza

1. **Responde una búsqueda** de la columna "Pregunta" y la responde en el primer párrafo.
2. **Cada dato lleva fuente y fecha.** Los de un competidor se releen el día que se publica.
3. **Solo funciones que están en producción.** Antes de escribir se verifica en el código.
4. **Firma "Equipo TurnoGol"**, con fecha de publicación y de última revisión a la vista.
5. **Texto con la skill `turnogol-copy`** y OK de Lazar antes de producción.
6. **Los borradores del plan anterior sirven de base** ([`04-contenidos.md`](../visibilidad-ia/04-contenidos.md), briefs B-01 a B-12), corrigiendo precio, prueba y avisos según `00` §2.
7. Las preguntas con código (N01, R03…) son las de [`06-medicion.md`](../visibilidad-ia/06-medicion.md): así se puede medir si la pieza movió la respuesta.

## Fase 1 — Base (14/12/2026 → 10/01/2027)

Casi no hay contenido nuevo: primero se mide y se corrige lo que ya está.

| Semana | Pieza | Pregunta que responde | Condición |
|---|---|---|---|
| 14/12 | — (solo medición) | — | — |
| 21/12 | Corrección de promesas en `/precios`, `/para-complejos`, las 2 comparativas y la nota | — | Sacar "cierre diario", "menos de 10 minutos", "el 60% de las canchas", "queda atrapado", "suele ser el más caro" |
| 21/12 | `llms.txt` al día | M01, M03 | Con la frase larga, el precio por cantidad, la prueba de 30 días y sin nombrar competidores |
| 28/12 | Título y primer párrafo de `/para-complejos`; enlace a `/precios` desde la home | N01, N02, N03 | Propuesta de `02` §7 aprobada |
| 04/01 | `/nosotros` | M01 ("¿Qué es TurnoGol?") | Sin nombres de personas. Datos que faltan los da Lazar (ver `04`, "Para decidir") |

## Fase 2 — Expansión (11/01 → 07/03/2027)

| Semana | Pieza | Pregunta que responde | Condición |
|---|---|---|---|
| 11/01 | `/comparar/turnogol-vs-reservocancha` | C02, N02 | Es el más nombrado por las IAs el 12/12. Leer precio y oferta con fuente ese día |
| 18/01 | `/comparar/turnogol-vs-canchafija` y `/comparar/turnogol-vs-canchaya` | C02, N07 | — |
| 25/01 | `/comparar/turnogol-vs-atc-sports` y `/alternativas/atc-sports` | C01, C04, M04 | Con las redirecciones de las dos páginas viejas |
| 01/02 | `/guias/como-elegir-sistema-para-complejo-de-futbol` | N04, N05 | Con la redirección de la nota vieja. **Ese día: control de marca** (`00` §6) |
| 08/02 | `/funciones/reservas-online` y `/funciones/turnos-fijos` | R06, R03 | — |
| 15/02 | `/funciones/cobro-por-equipo` y `/funciones/caja-y-buffet` | R07, R05, N06 | — |
| 22/02 | `/funciones/faltazos`, `/funciones/sena-opcional` e `/integraciones/mercado-pago` | R04, R02 | La seña como opcional. Dejar claro que la devolución la hace el complejo, no TurnoGol |
| 01/03 | `/funciones/asistente-whatsapp` | R08 | $50.000 por mes fijo. No decir "atiende solo las 24 horas" |
| 01/03 | `/casos/{complejo}` | M02 ("TurnoGol opiniones") | **Solo con el permiso escrito.** Si no llegó, la pieza se corre y no se reemplaza por nada inventado |

Los rivales de las comparativas salen de la medición del 12/12 (`01` §2): se confirman con la del 04/01 antes de escribir la primera. Vibe y Clubin quedan para cuando una IA los vuelva a nombrar.

Orden pensado así: primero las comparativas porque es el formato con el que ganan los otros y donde más viejo está lo nuestro; después las funciones, que son lo que las comparativas enlazan como prueba.

## Fase 3 — Escala (08/03 → 30/05/2027)

Una pieza cada dos semanas.

| Quincena | Pieza | Pregunta que responde | Condición |
|---|---|---|---|
| 08/03 | `/herramientas/calculadora-de-faltazos` | R04 | Sale de `/precios` a una página propia |
| 22/03 | `/ayuda` con el video de primeros pasos | M01 | Guion en `docs/gtm/15-video-primeros-pasos.md`. Lo graba Lazar |
| 05/04 | Relectura de las 4 comparativas (pasaron 60 días) | C01 a C04 | Fecha nueva a la vista |
| 19/04 | Guía: cómo cobrar la cancha cuando un equipo paga y el otro no | R07 | — |
| 03/05 | `/cambios` con las mejoras desde enero | M01 | Solo lo que ya está en producción |
| 17/05 | Guía: cómo pasar los fijos del cuaderno a un sistema | R03, N06 | Con 2 videos más en `/ayuda` |

## Fase 4 — Autoridad (junio → diciembre de 2027)

Una pieza por mes. La lista se arma en mayo con lo que muestre Search Console; lo de abajo son candidatas, no compromisos.

| Candidata | Condición para hacerla |
|---|---|
| Informe con datos propios y anónimos (por ejemplo, qué días y horas se llenan primero) | 10 o más complejos activos y revisión legal de que nada identifica a nadie |
| Segundo y tercer caso | Permiso escrito de cada complejo |
| `/funciones/rival` | RIVAL nuevo prendido para todos |
| Páginas por tipo de complejo (de barrio, predio grande, con buffet) | Que cada una tenga contenido propio y no sea una copia de `/funciones` |
| Páginas por ciudad | 3 o más complejos activos en esa ciudad |
| Ficha en las tiendas de apps | Que salga la app oficial |

## Fuera del sitio (en paralelo, detalle en [`05`](../visibilidad-ia/05-autoridad-externa.md))

| Cuándo | Qué | Quién |
|---|---|---|
| Fase 1 | Completar la ficha de G2 (LinkedIn, año, sede, descripción con la frase larga). Corregir en esa ficha "fútbol 5, 7 y 11" → "de fútbol 4 a fútbol 11" y "sin permanencia" → "cancelás cuando querés", que es como se cargó el 30/10 (verificar cómo está hoy) | Lazar (cuenta) con texto de Claude |
| Fase 1 | Página de empresa en LinkedIn y canal de YouTube, con la frase corta | Lazar |
| Fase 2 | Confirmar que Capterra, GetApp y Software Advice publicaron la ficha | Claude |
| Fase 2 | El complejo del caso pone su link de TurnoGol en su perfil de Google y en Instagram | Lazar se lo pide |
| Fase 3 | Pedir reseñas en G2 (mismo mensaje a todos, sin filtrar por contentos, declarando el vínculo) | Lazar |
| Fase 3 | Pedir que nos sumen a listas de terceros que ya nombran a los otros | Claude arma el pedido, Lazar lo manda |

## Ritmo y tope

- Fase 2: hasta 3 páginas por semana. Si una semana no llega el OK de Lazar, las piezas se corren; no se publican sin revisar.
- Nunca se publican dos páginas que digan casi lo mismo para sumar cantidad.
- El primer lunes de cada mes: medición mensual antes de escribir nada.
