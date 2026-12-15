# Auditoría de tests

Sistema para saber si los tests de TurnoGol **detectarían un bug**, y para que esa calidad no pueda bajar sin que alguien lo vea. Armado el 2026-11-29.

## El problema que resuelve

Que la suite esté en verde dice que los tests pasan, no que sirvan. Un test puede pasar aunque el código esté roto: porque reemplazó la pieza real por un doble, porque solo comprueba que "se llamó a una función", o porque el caso que importa nadie lo escribió. Contar tests o medir cobertura no lo detecta: la cobertura dice qué líneas se ejecutaron, no si alguien miró el resultado.

## Las tres capas

| Capa | Qué hace | Con qué | Cuánto tarda |
|---|---|---|---|
| 1. Inventario | Cuenta tests por capa y marca señales de alarma visibles sin correrlos | `pnpm test:health` | segundos |
| 2. Medición | Rompe el código a propósito, de a un cambio, y mira si algún test se da cuenta | `pnpm test:mutation` (Stryker) | ~30–40 min la primera vez, después solo lo que cambió |
| 3. Juicio | Agentes leen cada cambio que nadie detectó y dicen si es un hueco real; otro modelo intenta refutarlos | `/test-audit` | lo que tarden 9 agentes |

Las capas 1 y 2 dan números y no usan ningún modelo. La 3 existe porque los números solos no alcanzan: de los cambios que nadie detecta, una parte es ruido (el texto de un mensaje de error) y otra está cubierta por los tests de integración, que la medición no corre.

### Capa 1 — inventario (`scripts/test-audit/health.mjs`)

| Señal | Qué significa | En `--check` |
|---|---|---|
| `sin-aserciones` | Hay casos pero ningún `expect`: pasa siempre | bloquea |
| `only` | Un `.only` olvidado apaga en silencio el resto del archivo | bloquea |
| `salteado` | `.skip`, `.todo` o `.fixme` | bloquea |
| `solo-llamadas` | Todas las aserciones son "se llamó a X"; ninguna mira un resultado | avisa |
| `muchos-mocks` | 8 o más módulos reemplazados por dobles | avisa |

`pnpm test:health --check` compara **archivo por archivo** contra `docs/testing/test-health-baseline.json`: la deuda que ya está se tolera, la que aparece después no. Un `.skip` legítimo se acepta regenerando la línea base (`--write-baseline`), y así queda a la vista en el diff del PR.

Las señales salen de leer texto, así que tienen falsos positivos conocidos (por ejemplo, los specs de accesibilidad figuran como `sin-aserciones` porque asertan dentro de un helper). Por eso entran a la línea base en vez de "arreglarse".

### Capa 2 — medición (`stryker.config.mjs`)

- **Alcance por defecto:** 24 archivos de lógica pura de plata y de tiempo (lista en `stryker.config.mjs`). Agregar un archivo ahí es agregarlo a lo que el control protege. El alcance crece con cada auditoría: el paso "Alcance" propone qué vecinos sumar.
- **Qué tests corre:** solo `tests/unit/**/*.test.ts` (`vitest.mutation.config.ts`). Sin Postgres y sin tests de pantallas.
- **Trabaja sobre una copia** del repo en `.stryker-tmp/`; nunca toca el árbol de trabajo.
- **Control:** `pnpm test:mutation:check` falla si el puntaje de **algún archivo** bajó respecto de `docs/testing/mutation-baseline.json`. No hay umbral global a propósito: un promedio deja que un archivo empeore escondido detrás de otro que mejora.

Cómo leer el resultado de un cambio:

| Estado | Significa |
|---|---|
| Detectado (`Killed`) | Algún test falló con el cambio. Es lo que se busca |
| Sobrevive (`Survived`) | Hay tests que pasan por esa línea y siguieron en verde |
| Sin test (`NoCoverage`) | Ningún test unitario ejecuta esa línea |

### Capa 3 — juicio (skill `/test-audit`)

> El archivo `.claude/workflows/test-audit.js` que citaba este doc no está en el repo: el skill `/test-audit` vive en el entorno del dueño, no en `.claude/` del repositorio. Lo de abajo describe cómo está diseñado.

1. **Auditar** — un agente por lote lee el fuente, sus tests y cada cambio no detectado, y lo clasifica: hueco real, cubierto en otra capa, equivalente (no cambia nada observable) o ruido. Además revisa los tests en sí.
2. **Refutar** — un agente de **otro modelo** recibe cada hallazgo (la afirmación y la cita, no el razonamiento) con la consigna de tirarlo abajo. Si no lo puede verificar leyendo el código, el hallazgo cae. También revisa lo que el auditor descartó.
3. **Alcance** — un agente mira los archivos vecinos que quedaron fuera de la medición y propone cuáles sumar.

El workflow no edita nada: devuelve hallazgos. Arreglar es un paso aparte y necesita el OK del dueño.

## Cuándo se corre cada cosa

| Momento | Qué correr |
|---|---|
| Tocaste o escribiste tests | `pnpm test:health --check` |
| Tocaste un archivo del alcance medido (o sus tests) | `pnpm test:mutation` y `pnpm test:mutation:check` |
| Una vez por mes, antes de un release, o al cerrar una feature que mueve plata | `/test-audit` completo |
| Después de arreglar hallazgos | `--write-baseline` en los dos, para que la mejora no se pueda perder |

Ninguno de estos comandos corre hoy en CI (`ci.yml` no los llama): sumarlos a un check requerido cambia qué bloquea un merge y es decisión del dueño. `scripts/audit-verify.sh` (juez inmutable de las auditorías) corre solo typecheck, lint y `pnpm test`: no es una verificación completa.

## Modelos

| Paso | Modelo | Por qué |
|---|---|---|
| Inventario y medición | ninguno | Son herramientas; el resultado es un hecho, no una opinión |
| Auditar | Opus 5.5 | Trabajo de juicio sobre muchos archivos; es el modelo por defecto que recomienda Anthropic y cuesta la mitad que Fable (USD 4 / 20 contra 8 / 40 por millón de tokens) |
| Refutar | Fable 5.2 | Es el filtro: pocas llamadas y es donde un error cuesta más. Anthropic lo describe como su modelo más capaz de uso general |

Precios de la documentación de Anthropic al 2026-11-03. Lo que **no** está medido: no existe un benchmark público de "auditar tests", así que el reparto es criterio y no un dato. Lo que sí está sostenido por el diseño y no por el modelo es que auditor y verificador sean **distintos**: un segundo pase del mismo modelo tiende a darle la razón al primero.

## Qué NO cubre

- **Services que hablan con la base.** Se prueban en `tests/integration` contra Postgres real y la medición no corre eso. Sumarlos al alcance daría huecos falsos. Medirlos bien es otra corrida, más lenta, con Supabase local.
- **Pantallas.** Los `.test.tsx` quedan fuera de la medición a propósito: un test que renderiza una página entera "cubre" cualquier archivo de plata sin mirar su resultado e infla el puntaje.
- **Flakes y e2e.** Para eso está `pnpm test:e2e:flake-detect`. El CI de cada PR corre solo los e2e `@critical` en chromium.
- **Bugs del código.** Esto audita a los tests. Encuentra bugs de rebote, cuando un test nuevo falla contra el código actual.

## Corridas

| Fecha | Reporte | Resultado |
|---|---|---|
| 2026-11-29 | [`2026-11-29-test-audit.md`](../audit/reports/2026-11-29-test-audit.md) | Primera corrida. 19 archivos, 805 cambios probados. 20 hallazgos confirmados (0 altos, 7 medios, 13 bajos), 1 refutado |
| 2026-11-30 | (cierre, sin reporte nuevo) | Los 7 medios cerrados con tests. `paid-period.guard.ts` pasó de 0% a 66,7%; ningún test nuevo encontró un bug |

## Reglas

Las de la skill `protocolo-testing` mandan: no se borra un test, no se le pone `.skip` ni se le debilita una aserción para subir un número. Un test duplicado o que prueba al mock se propone borrar o reescribir; lo decide el dueño.

## Archivos del sistema

| Archivo | Qué es |
|---|---|
| `stryker.config.mjs` | Alcance y opciones de la medición |
| `vitest.mutation.config.ts` | Qué tests corre la medición |
| `scripts/test-audit/health.mjs` | Inventario y su control |
| `scripts/test-audit/mutation-summary.mjs` | Resumen de la medición y su control |
| `scripts/test-audit/packet.mjs` | Arma el paquete para los agentes |
| `scripts/test-audit/report.mjs` | Convierte el resultado de los agentes en el reporte |
| skill `/test-audit` (fuera del repo) | Los agentes y el paso a paso |
| `docs/testing/mutation-baseline.json` | Línea base de la medición |
| `docs/testing/test-health-baseline.json` | Línea base del inventario |
