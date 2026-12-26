---
tema: Adiviná el jugador del día
verificado: 2026-12-26
codigo:
  - src/modules/daily-player/
  - src/app/jugador-del-dia/
  - src/app/api/public/jugador-del-dia/
  - src/app/home/DailyGameLink.tsx
---
# Adiviná el jugador del día

> Fuente de verdad sobre el juego diario. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR.

## Qué es
Un juego de TurnoGol en `/jugador-del-dia`: adivinar un futbolista, por apellido o apodo, en 6 intentos. El mismo para todos, cambia a la medianoche de Argentina y se juega sin cuenta.

**Se entra desde el inicio**, por una fila pegada debajo del buscador (arriba de las canchas del día), o con el link. No está en RIVAL. Google lo puede indexar y figura en el sitemap.

## Cómo funciona hoy
- **En el inicio** (`DailyGameLink`): la fila dice el nombre del juego y "¿Lo sacás en 6 intentos?". No usa verde ni los colores del juego, para no competir con "Buscar canchas".
- **Colores**: verde, en su lugar; amarillo con una rayita, en otro lugar; gris, no está. Una letra repetida se marca tantas veces como está en la respuesta (`markGuess`).
- **Intentos**: vale cualquier palabra del largo justo. Los acentos no cuentan; la Ñ es una letra aparte. Anda con el teclado de la pantalla y con uno físico.
- **Pistas**: la selección después del segundo intento fallido y los Mundiales después del cuarto.
- **Al terminar**: quién era, acertados, seguidos, mejor serie, en cuántos intentos los sacaste y "Buscar canchas". La grilla queda a la vista.
- **El día**: `dailyPuzzleFor` toma la fila de `players.ts` que corresponde contando desde `FIRST_DAY` con el día calendario argentino. El jugador lo da `GET /api/public/jugador-del-dia`, sin caché: la página es estática y a la medianoche mostraría el de ayer. Quien deja la página abierta termina el que empezó; el nuevo se pide al volver a la pestaña, o con "Jugar el de hoy" si terminó pasada la medianoche.
- **Lo guardado**: el avance y los números viven solo en el navegador (`turnogol:jugador-del-dia`). El servidor no los recibe, como promete `/privacidad` (punto 10). Con el almacenamiento bloqueado se juega igual, sin guardar.
- **La respuesta no es secreta**: viaja en base64 y la lista está en un repo público. No hay premios ni tabla de posiciones.
- **Pie de la página**: aclara que se usan solo nombres y datos públicos de los Mundiales, que ningún futbolista auspicia el juego, y le ofrece "escribinos" (mail) al que prefiera no estar.

### La lista (`players.ts`)
- 338 futbolistas de 58 selecciones, uno por día: unos 11 meses. Todos en un plantel mundialista entre 1978 y 2026 y como personas vivas en Wikipedia al 2026-12-23. De 4 a 10 letras, sin apellidos de dos palabras ni palabras repetidas.
- `worldCups` tiene solo los Mundiales con esa selección desde 1978; puede haber anteriores. No cuenta los planteles de los que alguien se bajó antes de jugar (Keane 2002, Seaman 1990, según las notas de Wikipedia). Los textos no dicen "solo fue a".
- **El orden es el calendario**: sacar o insertar una fila corre a todos los que siguen. Para sacar a alguien se lo reemplaza en su lugar; los nuevos van al final.
- No se revisó la situación personal, judicial ni las marcas de cada uno. Si aparece un problema o alguien pide salir, se reemplaza.

## Por qué
- **En el inicio, pegado al buscador** (dueño, 2026-12-23): primero salió solo con el link para que lo probara, y el mismo día pidió mostrarlo.
- **Aparece en Google** (dueño, 2026-12-23).
- **Jugadores de todo el mundo y de culto** (dueño, 2026-12-23): que quien lo lea diga "qué app futbolera", nunca la lista típica.
- **Sin compartir** (dueño, 2026-12-23).
- **Referencia del dueño**: Futbol 11 (`futbol11.com`). De ahí salen entrar directo a la grilla y la distribución de intentos. A propósito distinto: no rechaza apellidos que no conoce y da pistas, porque los jugadores son más difíciles.
- **Solo nombres**, sin fotos, dibujos parecidos, escudos, camisetas ni voz. La imagen y la voz piden permiso (art. 53 del Código Civil y Comercial). Por el nombre se puede reclamar si se usa para designar cosas o personajes de fantasía y causa un perjuicio (art. 71). A favor: Chilavert perdió contra Clarín por el Gran DT, donde figuraba su nombre en una lista ([Diario Judicial](https://www.diariojudicial.com/news-8512-le-sacaron-la-roja)). El riesgo es bajo, no nulo. Los fallos se leyeron en la prensa, no en el expediente.
- **Sin Maradona ni Messi**: su nombre se explota como marca. En 2021 una cautelar ordenó al FIFA 21 dejar de usar el de Maradona ([Palabras del Derecho](https://palabrasdelderecho.com.ar/articulo/3211/Obligan-al-juego-FIFA-21-a-abstenerse-de-usar-la-marca-Maradona)).
- **Datos personales**: nombre, selección y Mundiales son datos de fuentes públicas (Ley 25.326, art. 5).
- **Amarillo para "en otro lugar"** (dueño, 2026-12-23): es el color que la gente ya conoce de estos juegos. Antes de publicarse era celeste. A tener en cuenta: en 2024 el New York Times hizo bajar juegos muy parecidos a Wordle ([CBS](https://www.cbsnews.com/news/nyt-copyright-takedown-wordle-clones-new-york-times)). Acá son distintos el nombre, el largo de las palabras, la rayita, las pistas y los colores exactos. Nunca usar la palabra "Wordle" en textos, código ni publicidad.
- **Sin eventos de medición propios**: solo la visita a la página, como el resto de la web pública. El texto de privacidad dice que los intentos no se reciben.

## Lo que ya no es así
- Se entraba solo con el link, sin nada que lo nombrara en la web (hasta el 2026-12-23).
- No se indexaba en Google (`noIndex`) ni figuraba en el sitemap (hasta el 2026-12-23).
- Se llamaba "Crack del Día" y se decía "adiviná el apellido" (hasta el 2026-12-23).
- La idea del 2026-10-30 solo aceptaba apellidos de la lista y se compartía con cuadraditos: las dos cosas quedaron afuera.

## No decidido
- **Entrega 3**: una tarjeta en Hoy, dentro de RIVAL.
- Jugadores que nunca fueron a un Mundial (Cantona, Weah, Giggs): piden cambiar el texto del pie, que dice "datos públicos de los Mundiales".
