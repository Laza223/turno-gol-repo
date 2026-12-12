# Velocidad en el celular (tarea 1.16) — 12/12/2026

**Resultado:** las tres páginas dan 100 en la medición de Google (la meta era 75). No se cambió
código ni diseño. Los 11 segundos de bloqueo de la primera medición eran de la computadora donde
se midió, no del sitio.

## Medición de Google (PageSpeed Insights, móvil)

La que vale. Medido sobre producción, ya con la Fase 1 técnica publicada; no se hizo ningún cambio
para la velocidad.

| Página | Puntaje | Primer contenido | Elemento principal | Bloqueo | Informe |
| --- | --- | --- | --- | --- | --- |
| `/` | 100 (2 corridas) | 1,2 s | 1,7 s | 60 ms | [ver](https://pagespeed.web.dev/analysis/https-turnogol-app/q3xvwfbau7xo7lr4z5njx7?form_factor=mobile) |
| `/para-complejos` | 100 | 1,2 s | 2,5 s | 0 ms | [ver](https://pagespeed.web.dev/analysis/https-turnogol-app-para-complejos/zbxd3r035ha3ezv83lkkhv?form_factor=mobile) |
| `/precios` | 100 | 0,9 s | 0,9 s | 90 ms | [ver](https://pagespeed.web.dev/analysis/https-turnogol-app-precios/jua6vcl7cyxjggv6qfq0of?form_factor=mobile) |

## Lighthouse local en la misma PC

| Condición | `/` puntaje | `/` bloqueo | `/para-complejos` | `/precios` |
| --- | --- | --- | --- | --- |
| Primera medición (12/12) | 44 | 11.270 ms | 45 · 4.130 ms | 51 · 3.210 ms |
| Repetida, 3 corridas | 38 a 44 | 4.000 a 11.600 ms | — | — |
| Con ventana visible, 2 corridas | 44 | 11.700 a 12.000 ms | — | — |
| Con la placa de video apagada, 3 corridas | 57 a 59 | 1.600 a 2.500 ms | 57 a 63 | 64 a 65 |

## Por qué daba tan distinto

- En la traza, el hilo principal queda quieto (sin usar procesador) esperando a la placa de video,
  en tandas de cerca de 1 segundo. El simulador de Lighthouse multiplica esa espera como si fuera
  trabajo del celular.
- Al apagar la placa (`--chrome-flags="--headless=new --disable-gpu"`) el bloqueo de la home baja
  a menos de 2,5 s, parecido al de las otras dos.
- El resto de la diferencia con Google es el frenado del procesador: Lighthouse local aplica 4x y
  esta PC es lenta para eso. PageSpeed calibra según su máquina (1,2x).
- Se probó apagar desenfoques, grano, máscaras y foto: ninguno cambió el puntaje de forma
  medible. Solo apagar las animaciones bajó algo la espera. Por eso no se tocó el portal de vidrio.

## Visitantes reales

Sentry, medidas que manda `WebVitalsReporter` (muestra del 25 %, últimos 30 días, incluye visitas
propias, muestra chica):

- Home en celulares: el 97 % de las cargas medidas tuvo el elemento principal en "bueno".
- Respuesta al toque en celulares: 83 % "bueno", el resto "mejorable", ninguna "mala".

## Cómo medir de ahora en más

Usar [pagespeed.web.dev](https://pagespeed.web.dev) (la web no tiene el cupo diario de la API).
Lighthouse local en esta PC sirve solo para comparar antes y después, con la placa apagada, y
nunca como número absoluto.

## Anotado, sin urgencia

El archivo de Sentry que se baja después de cargar la página pesa unos 140 KB y Lighthouse marca
unos 80 KB sin usar. No afecta el puntaje de Google.
