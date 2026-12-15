---
paths:
  - "package.json"
  - "pnpm-lock.yaml"
  - "pnpm-workspace.yaml"
---

# Dependencias y advisories

- **`pnpm update <paquete>` no se limita a los paquetes que nombrás**: refresca todo lo que el rango de `package.json` permita, y en un repo con versiones pineadas exactas eso rompe pares que estaban alineados a mano. Para un parche de seguridad, el camino que NO arrastra nada es: editar sólo las restricciones que hay que mover (la versión y/o el pin de `overrides` en `pnpm-workspace.yaml`, mismo patrón `"paquete@<vulnerable": "^parcheada"` que ya usa el repo) y correr `pnpm install`, que respeta el lockfile para todo lo demás. Si ya corriste el update, `git checkout package.json pnpm-lock.yaml` y empezá de nuevo por ese lado. Un par desalineado así (por ejemplo `@axe-core/playwright` con otro `playwright-core`) deja dos juegos de tipos y el typecheck en rojo en archivos que nadie tocó: verificalo con `pnpm why playwright-core`, tiene que haber UNA sola versión.
- **Un bump de framework se verifica con `pnpm build`, no con la suite.** Los tests corren contra el código fuente y no ven el pipeline de build; un cambio de Next puede dejar la suite entera en verde y romper recién al compilar. El juez de cuatro comandos tampoco lo cubre.
- **`pnpm build` reescribe `next-env.d.ts`** apuntando a `./.next/types/...`, mientras que `pnpm dev` la deja apuntando a `./.next/dev/types/...` (el archivo versionado hoy importa `./.next/types/routes.d.ts`). Es churn que va y viene según qué corriste último: `git checkout next-env.d.ts` antes de commitear, no lo incluyas en el diff.
- **El job `pnpm-audit` no es un check obligatorio**, así que puede estar rojo por advisories publicados después del último verde de main sin que nadie se entere. Los obligatorios están en [`CONTRIBUTING.md`](../../CONTRIBUTING.md) §3 (los exige un ruleset de GitHub, no la protección de rama clásica). `gitleaks` y `pnpm-audit` (`security.yml`) corren pero no bloquean. Un rojo ahí que la rama no causó (`git diff --name-only main...HEAD -- package.json pnpm-lock.yaml` vacío) igual hay que mirarlo: puede ser ejecución remota de código sobre producción, que es seguridad y se arregla siempre.
