---
paths:
  - "mobile/**"
  - "src/app/api/mobile/**"
  - "src/shared/mobile-api/**"
  - "src/server/middleware/with-player-app.ts"
---

# App oficial (iPhone y Android)

Alcance y decisiones: `docs/producto/app-jugador.md`.

- **`mobile/` es un proyecto aparte** (Expo, lockfile propio). Se trabaja parado ahí. Paquetes con `pnpm exec expo install <paquete>`, nunca `pnpm add` a secas: Expo fija las versiones compatibles. `src/` no importa nada de `mobile/`.
- **El contrato vive en `src/shared/mobile-api/`**: esquemas Zod con imports relativos o de `zod`, sin alias `@/` ni código del servidor. La app los importa **solo con `import type`**: un import de valor metería Zod y la raíz en el paquete del celular.
- **API `/api/mobile/v1`**: solo jugador, con `Authorization: Bearer` y el guard `with-player-app.ts`. Nunca cookies ni `extractAuthUser` ahí. Un cambio que rompe a una app ya instalada va en una versión nueva, no en `v1`: la gente no actualiza.
- **La lógica no se copia**: el handler valida, llama al mismo servicio que usa la Server Action y traduce a JSON.
- **Límites de pedidos propios.** No reusar los de `/api/public/*`: son por IP y en datos móviles muchos celulares comparten la misma.
- **Fechas: las resuelve el servidor.** La app no calcula el día operativo ni "ya pasó"; muestra lo que recibe.
- **Plata: volver de MercadoPago no confirma nada.** La app consulta el estado y decide el webhook.
- **El repo es público**: `google-services.json`, claves `.p8` y tokens van en las variables de EAS, Vercel o Railway.
- `ios/` y `android/` se generan solos: nunca se editan ni se commitean.
