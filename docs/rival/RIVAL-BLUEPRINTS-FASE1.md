> **Estado (2026-12-11):** copia del blueprint de producto tal como se entregó. Se escribió sin conocer el repo: rutas, endpoints, nombres de tablas y enums son "de trabajo". Cómo se traduce al código, qué entra en el Sprint 1 y qué decisiones anteriores enmienda: [`docs/decisions/2026-12-11-rival-fase1-sprint1.md`](../decisions/2026-12-11-rival-fase1-sprint1.md). Ante contradicción, manda la decisión.

# RIVAL — Blueprints Maestros y Especificación Técnica (Fase 1 · Piloto El Vagón)

> **Propósito de este documento:** Especificación cerrada de producto, arquitectura mobile, flujos pantalla por pantalla, micro-textos en idioma fútbol argentino, diseño visual **Dark Stadium** y contratos técnicos backend/frontend lista para implementar en código con Claude Code.

---

## 0. Fundamentos, Enmienda Documental, Glosario y Sistema Visual

### 0.1. Enmienda Documental al Acuerdo del 29/10/2026 (Identidad y Dominio)

Se deja formalizada por escrito la actualización sobre la decisión del 29/10/2026:

- **Identidad propia conectada:** **RIVAL** es el lado jugador de **TurnoGol** y posee identidad visual y logotipo propios, presentados bajo la firma **"RIVAL powered by TurnoGol"** (lema: _"Cada partido cuenta"_).
- **Misma web, mismo dominio y misma cuenta:** RIVAL **no es una aplicación separada ni utiliza subdominio por ahora**. Opera dentro de **`turnogol.app`**, compartiendo la misma sesión y base de cuentas de TurnoGol (Google o email, exclusivo para **mayores de 18 años**).
- **Realidad operativa del Piloto (El Vagón):** Experiencia web mobile-first (`390px` viewport base), sin app nativa ni Web Push (eliminado el 1/12; las notificaciones de sistema salen por **email** acompañadas de **puentes manuales en 1 toque hacia WhatsApp**).
- **Regla de verificación comercial:** **Solo suma en `Tu Carta` y en tablas lo que tiene turno real verificado en la grilla de un complejo TurnoGol.** Los partidos fuera de TurnoGol permiten organizar la asistencia pero no suman estadísticas y disparan el flujo comercial **`Pedí tu cancha`**.

---

### 0.2. Glosario Oficial de UI y Divisiones (Obligatorio en Todo el Código y Copy)

Regla general: **botones, pestañas y acciones 100% directos y claros**; el folklore futbolero vive en los badges, las divisiones y la estética de estadio.

| Concepto                          | Término Oficial en UI / Contratos                                                                                                                                                                                                                                      | Términos Prohibidos (NO usar en UI ni código nuevo) |
| :-------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------- |
| **4 pestañas inferiores**         | **`Hoy`** \| **`Canchas`** \| **`Equipos`** \| **`Perfil`**                                                                                                                                                                                                            | ~~Carnet~~ (como pestaña)                           |
| **Tarjeta deportiva del jugador** | **`Tu Carta`**                                                                                                                                                                                                                                                         | ~~Figurita~~, ~~Carnet~~                            |
| **Balanceo táctico de lados**     | **`Armar equipos`**                                                                                                                                                                                                                                                    | ~~Pan y queso~~                                     |
| **Acciones y vista del partido**  | **`Armar partido`** / **`Ver partido`** / **`La cancha`** _(Nota: `CanchitaViva` solo se admite como nombre interno de componente React)_                                                                                                                              | ~~Armar la Canchita~~, ~~Abrir Canchita~~           |
| **Exportables verticales `9:16`** | **`Compartir en WhatsApp/IG`**                                                                                                                                                                                                                                         | ~~Que se sepa~~                                     |
| **Cierre y carga de resultado**   | **`Post-partido`**                                                                                                                                                                                                                                                     | ~~Tercer tiempo~~                                   |
| **Sub-secciones de Equipos**      | **`Plantel`**, **`Tabla del grupo`**, **`Historial`** / **`Historial oficial`**                                                                                                                                                                                        | ~~Vestuario~~ (como nombre de botón o tab)          |
| **Términos que se mantienen**     | **`Voy`**, **`Me bajo`**, **`Fijo`** / **`Mis Fijos`**, **`El banco`**, **`Con pechera`** / **`Sin pechera`**, **`Agente libre`**, **`Figura`**, **`Nos falta uno`** / **`Se busca arquero`** / **`Buscamos rival`**, **`Pedí tu cancha`**, **`La Corona`** _(Fase 2)_ | ~~XP~~, ~~Media~~, ~~Puntos de nivel~~, ~~Rating~~  |

#### Escala Oficial de Divisiones (Fútbol Argentino Adultos)

Nunca se muestra un número de nivel ni peso interno a ningún usuario. La progresión oficial es:

1. **`AMATEUR`** (peso interno oculto: `1`)
2. **`PRIMERA D`** (peso interno oculto: `2`)
3. **`PRIMERA C`** (peso interno oculto: `3` — _fallback si saltea onboarding y peso neutro fijo de todo invitado `+1`_)
4. **`B METRO`** (peso interno oculto: `4` — _techo máximo de la auto-declaración inicial_)
5. **`NACIONAL`** (peso interno oculto: `5` — _solo alcanzable mediante partidos oficiales verificados_)
6. **`PRIMERA`** (peso interno oculto: `6` — _solo alcanzable mediante partidos oficiales verificados_)

> Mientras el jugador no haya validado su división con suficientes partidos oficiales verificados, la división exhibe el sufijo **`?`** (ej. **`B METRO ?`**).

---

### 0.3. Principios Innegociables, Vetos y Marco Legal (Ley 25.326)

- **Lo positivo es público (dentro del ámbito permitido); lo negativo no existe:** Cero derrotas individuales visibles, cero contadores de faltas/ausencias, cero notas, estrellas o votaciones negativas entre amigos.
- **Vetado en diseño y base de datos pública:** Texto libre sobre personas (ni en denuncias ni en disputas de marcador), dinero entre jugadores, billeteras, apuestas, precios de alquiler en tarjetas compartidas o mensajes de WhatsApp, chat interno, feed social, geolocalización, menores de 18 años y torneos/copas en RIVAL.
- **Privacidad por defecto (Ley 25.326 — Argentina):** En Fase 1 no existen rankings individuales públicos ni perfiles abiertos a desconocidos. Las métricas detalladas y la `Tabla del grupo` son **100% privadas para los miembros activos del Fijo o Club**.
- **Independencia comercial:** Nada de lo que ocurra en RIVAL altera precios, señas, acceso ni reputación comercial del jugador ante el complejo en TurnoGol.

---

### 0.4. Sistema Visual: Dark Stadium Minimalista

Unifica el motor público de reservas de TurnoGol (`#22E568` como acción primaria) con el prestigio competitivo de RIVAL (`Barlow Condensed` + oro `#F5B82E` reservado a hitos oficiales).

```css
:root {
  /* Superficies Dark Stadium (PROHIBIDO #000000 puro o azules SaaS) */
  --bg-base: #0a0c0b;
  --bg-surface: #121614;
  --bg-elevated: #1a201d;

  /* Bordes (jerarquía por planos de superficie + borde 1px, cero sombras pesadas) */
  --border-subtle: #242a27;
  --border-strong: #333c38;

  /* Textos */
  --text-primary: #f3f5f4;
  --text-secondary: #9aa39e;
  --text-muted: #66706b;

  /* Acentos */
  --accent-pitch: #22e568; /* Acción primaria única: Voy, Reservar, Guardar, tab activo */
  --accent-pitch-hover: #1cc95a;
  --accent-on-pitch: #07130c; /* OBLIGATORIO sobre #22E568 y #F59E0B sólidos (NUNCA blanco) */
  --accent-gold: #f5b82e; /* SOLO prestigio: Oficial verificado, Figura, Fundador, Corona */

  /* Estados y Tablero Táctico */
  --state-waitlist: #f59e0b; /* El banco / falta 1 / pendientes */
  --state-danger: #ef4444; /* Me bajo / cancelar / errores */
  --pitch-turf: #0d2116; /* Césped táctico de La cancha */
  --pitch-lines: rgba(255, 255, 255, 0.12);
  --team-white: #f3f5f4; /* Anillo equipo Sin pechera */
  --team-bib: #38bdf8; /* Anillo equipo Con pechera */
}
```

- **Proporción cromática:** 85% neutros oscuros / 10% textos y bordes / 5% acentos.
- **Tipografías (`next/font/google`):**
  - `Barlow Condensed` (`600`, `700`, `800`): Marcadores y tarjetas `9:16` (`36px–48px` en app / `168px` en canvas `1080×1920`), títulos de pantalla/club (`22px–28px`), divisiones y badges en mayúsculas (`11px–12px`, `tracking-wider`).
  - `Inter` (`400`, `500`, `600`, `700`): Cuerpo y controles. **`font-variant-numeric: tabular-nums` obligatorio** en horarios, cupos (`8/10`), dorsales (`#10`), precios de reserva y tablas.
- **Geometría mobile:** Padding lateral `16px` (`px-4`), separación entre bloques `12px–16px`, cards `rounded-2xl` (`16px`), botones e inputs `rounded-xl` (`12px`), chips `rounded-full`, botones primarios altura mínima `48px` (`h-12`).
- **Regla de densidad:** Máximo **3 datos por tarjeta** en listados (qué/dónde, cuándo, estado/acción).

---

## BLUEPRINT 1 — Puente Post-Reserva TurnoGol → Armar Partido (`1A` y `1B`)

### Mapa de Flujo y Prevención de Bloqueo de Popups Mobile

```text
[Checkout Reserva TurnoGol OK] ──► (1A) Confirmación + Puente RIVAL
                                        │
                            CTA "Armar partido" (abre 1B sin recarga)
                                        ▼
[Hoy / Mis reservas: Turno verificado] ──► (1B) Configurar Partido en 1 Toque
[Hoy: "Armar partido" sin turno aún]   ──►  │
                                            │ POST /api/rival/matches
                                            ▼
                                 Redirige a turnogol.app/p/[code]?created=1
                                 (Vista 2A + Bottom-Sheet síncrono a WhatsApp)
```

> **Regla anti-bloqueo `wa.me` (iOS Safari / Android Chrome):** El CTA de `1B` ejecuta el `POST` y navega a `/p/[code]?created=1` abriendo el sheet _"¡Partido armado!"_. El toque sobre **`Pasar al grupo por WhatsApp`** ocurre como gesto directo sincrónico del usuario (evitando bloqueo de popups tras promesas `async`) y deja al organizador ya parado dentro de `La cancha` (`1/10`) al volver de WhatsApp.

---

### Pantalla `1A` — Confirmación de Reserva + Puente RIVAL

- **Ruta:** `/reservas/[bookingId]/confirmacion`
- **Objetivo UX:** Confirmar la cancha en 1 segundo visual (máx. 3 datos en recibo) y canalizar el impulso inmediato de avisar al grupo hacia **`Armar partido`**.

#### Wireframe Mobile (`1A` · `390px`)

```text
┌──────────────────────────────────────┐
│  [✓]  CANCHA RESERVADA               │  ← Icono #22E568 + Barlow Cond. 700 26px
│                                      │
│  ┌────────────────────────────────┐  │  ← Card TurnoGol (bg #121614 · border #242A27)
│  │ El Vagón · Cancha 2     [F5]   │  │    rounded-2xl · máx. 3 líneas visibles
│  │ Mar 15 Dic · 21:00 hs          │  │    Inter 600 tabular-nums #F3F5F4
│  │ ● Reserva activa     #TG-4821  │  │
│  │ ▸ Ver comprobante y reglas     │  │  ← Monto abonado vive SOLO acá adentro
│  └────────────────────────────────┘  │
│                                      │
│  ┌────────────────────────────────┐  │  ← Card Puente RIVAL (bg #0D2116 · border #333C38)
│  │ [Logo RIVAL] CADA PARTIDO CUENTA│ │    Trama sutil de líneas rgba(255,255,255,0.12)
│  │                                │  │
│  │   ┌──────┬──────────┬──────┐   │  │  ← Preview táctico: tu ficha ya adentro
│  │   │ [Vos]│  ( ) ( ) │ ( )  │   │  │    + lugares punteados · "1/10 EN CANCHA"
│  │   └──────┴──────────┴──────┘   │  │
│  │                                │  │
│  │ OLVIDATE DE LA LISTA EN EL CHAT│  │  ← Barlow Condensed 700 · 24px · #F3F5F4
│  │ Pasá el link al grupo: confirman│ │  ← Inter 400 · 14px · #9AA39E
│  │ con un toque, el banco se arma │  │
│  │ solo y el partido suma en      │  │
│  │ Tu Carta.                      │  │
│  │                                │  │
│  │ ┌────────────────────────────┐ │  │  ← CTA Primario h-12 · rounded-xl
│  │ │       Armar partido        │ │  │    BG #22E568 · Texto #07130C Inter 700
│  │ └────────────────────────────┘ │  │
│  └────────────────────────────────┘  │
│                                      │
│           Ir a Mis reservas          │  ← Ghost button h-11 · #9AA39E
└──────────────────────────────────────┘
```

#### Estados Borde (`1A`)

- **Idempotencia (el `bookingId` ya tiene partido RIVAL creado):** Si el usuario recarga o vuelve atrás, el preview muestra el cupo real actual (`4/10 EN CANCHA`), el CTA primario muta a **`Ver partido`** y aparece secundario **`Pasar link por WhatsApp`**. Nunca duplica dos partidos sobre la misma reserva.

---

### Pantalla `1B` — Configurar Partido en 1 Toque + Salida a WhatsApp

- **Rutas:** Drawer full-height desde `1A`, standalone `/partidos/nuevo?bookingId=[id]` (desde `Hoy` o `Mis reservas`), o `/partidos/nuevo` sin `bookingId` (armar lista antes de reservar o en otra cancha).

#### Wireframe Mobile (`1B` · `390px`)

```text
┌──────────────────────────────────────┐
│ [←]  ARMAR PARTIDO                   │  ← Barlow Condensed 700 · 24px
│                                      │
│ ┌──────────────────────────────────┐ │  ← Píldora de turno vinculado (#121614)
│ │ ● El Vagón · Cancha 2 (F5)       │ │    Punto #22E568 = Cancha verificada
│ │   Mar 15 Dic · 21:00 hs          │ │    (Si no hay bookingId, ver Variante B1)
│ └──────────────────────────────────┘ │
│                                      │
│ ¿QUÉ PARTIDO ES?                     │  ← Barlow Cond. 600 12px #9AA39E
│                                      │
│ ┌──────────────────────────────────┐ │  ← Opción 1
│ │ ( ) Partido suelto               │ │    Activo: border #22E568 + bg #1A201D
│ │     Una sola fecha · Armar equipos│ │   Inactivo: border #242A27 + bg #121614
│ └──────────────────────────────────┘ │
│                                      │
│ ┌──────────────────────────────────┐ │  ← Opción 2 (ej. seleccionada)
│ │ (●) Un Fijo                      │ │
│ │     Guarda racha y tabla privada │ │
│ │  ┌────────────────────────────┐  │ │  ← Chips con TODOS los Fijos donde es
│ │  │[✓ Mar 21hs·El Vagón][+Nuevo]│ │ │    miembro habitual (MEMBER o ADMIN)
│ │  └────────────────────────────┘  │ │    o input pre-llenado si no tiene ninguno
│ └──────────────────────────────────┘ │
│                                      │
│ ┌──────────────────────────────────┐ │  ← Opción 3
│ │ ( ) Partido de Mi Club  [OFICIAL]│ │    Badge [OFICIAL] en oro #F5B82E
│ │     Club vs. Club · Doble firma  │ │    Solo CAPTAIN o VICE_CAPTAIN
│ └──────────────────────────────────┘ │
│                                      │
│ AJUSTE RÁPIDO                        │
│ ┌──────────────────────────────────┐ │  ← Card compacta (#121614)
│ │ Cupo titular      [ - ] 10 [ + ] │ │    *En Mi Club cambia label a: "Cupo por club" (5)
│ │──────────────────────────────────│ │
│ │ Tu lugar   [Jugador] [Arq] [No]  │ │    Default: [Jugador] (o posición habitual)
│ └──────────────────────────────────┘ │
│                                      │
│ ┌──────────────────────────────────┐ │  ← Sticky bottom CTA h-12 · #22E568/#07130C
│ │   Crear partido y pasar el link  │ │    (En Mi Club: "Crear desafío oficial")
│ └──────────────────────────────────┘ │
└──────────────────────────────────────┘
```

#### Matriz de Estados y Permisos de las 3 Opciones (`1B`)

- **Preselección inteligente:** Si el usuario es miembro habitual de un `Fijo` cuyo día coincide con la reserva, abre con **`Un Fijo` + ese Fijo preseleccionado**. Si no, abre en **`Partido suelto`**, y al tocar **`Un Fijo`** el input de nuevo Fijo ya viene pre-completado con `"[Día] [HH]hs · [Complejo]"` (ej. `Martes 21hs · El Vagón`) para crearlo en 0 tipeos.

| Opción                    | Situación del Jugador / Turno                                                                                                                       | Regla de UI, Permisos y Micro-texto                                                                                                                                                                                                                                    |
| :------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Partido suelto**     | Siempre habilitado                                                                                                                                  | `Picado de una fecha · Equipos parejos con Armar equipos`.                                                                                                                                                                                                             |
| **2. Un Fijo**            | **Pertenece a `>= 1` Fijo (`MEMBER` o `ADMIN`)**                                                                                                    | Lista **todos los Fijos donde es miembro habitual** (cualquier miembro puede vincular su reserva y armar la próxima fecha para que el grupo no se trabe si falta el Admin) + chip `+ Nuevo fijo`.                                                                      |
| **2. Un Fijo**            | **No pertenece a ningún Fijo aún**                                                                                                                  | Input `Nombre del fijo` (`maxLength=32`) pre-llenado con `Martes 21hs · El Vagón` + nota `#66706B`: _«Quedás como Admin. Los que confirmen "Voy" se suman al grupo.»_                                                                                                  |
| **3. Partido de Mi Club** | **`CAPTAIN` o `VICE_CAPTAIN` de `Club Oficial`** (`OFFICIAL_ACTIVE` o `OFFICIAL_INACTIVE`, con `>= 5` miembros activos) + turno TurnoGol verificado | **Habilitado.** Muestra `[Escudo] [Nombre Club] (Local)`. El label del stepper inferior cambia explícitamente a **`Cupo por club`** (ej. `5` en F5, rango `5..7`). _(Si el club estaba `OFFICIAL_INACTIVE`, muestra en `#F5B82E`: «Este partido reactiva a tu club»)._ |
| **3. Partido de Mi Club** | **Es `MEMBER` (`Plantel`) de un `Club Oficial`** (no es Capitán ni Subcapitán)                                                                      | **Deshabilitado.** Micro-texto: _«Solo el Capitán o Subcapitán puede crear un desafío oficial. Hoy podés armarlo como Fijo o Suelto.»_                                                                                                                                 |
| **3. Partido de Mi Club** | **Club `En formación` (`< 5` cuentas) o Club Oficial con plantel actual `< 5`**                                                                     | **Deshabilitado.** Badge `PLANTEL 3/5`. Micro-texto: _«Se necesitan al menos 5 jugadores en el plantel para jugar partidos oficiales.»_                                                                                                                                |
| **3. Partido de Mi Club** | **`Agente libre` o sin turno TurnoGol verificado**                                                                                                  | **Deshabilitado.** Micro-texto según caso: _«Sos Agente libre. Fundá o sumate a un club en Equipos»_ / _«Los desafíos oficiales requieren turno reservado en grilla.»_                                                                                                 |

#### Controles Rápidos y Variante Sin Turno Vinculado (`B1`)

- **Mapeo de cupo base según formato:** `F4 → 8` (`4` por club) · `F5 → 10` (`5` por club) · `F6 → 12` (`6`) · `F7 → 14` (`7`) · `F8 → 16` (`8`) · `F9 → 18` (`9`) · `F11 → 22` (`11`). Permite `+1..+4` totales (`+1..+2` en `Cupo por club`) para suplentes en cancha; todo excedente va a `El banco`.
- **Variante sin `bookingId` (`Hoy > Armar partido`):** Pide `Día y hora` + `Formato (F4..F11)` + `Dónde juegan` (`El Vagón — aún sin reserva` u `Otra cancha`) y muestra aviso `#F59E0B`: _«Sin turno vinculado en grilla: sirve para juntar los "Voy", pero no suma en Tu Carta.»_

#### Sheet Post-Creación sobre `/p/[code]?created=1` y Templates WhatsApp (Cero Precios)

- **Acciones del Sheet:** CTA Primario `#22E568`/`#07130C`: **`Pasar al grupo por WhatsApp`** (en Club Oficial: **`Mandar desafío al Capitán rival`**) · Secundario: **`Copiar link`** · Cierre: **`Ver partido`**.
- **Template 1 — Suelto o Fijo (cancha verificada):**
  > `⚽ *[Nombre del Fijo o "Fútbol en El Vagón"]*`
  > `📍 El Vagón · Cancha 2 (F5)`
  > `🗓️ Martes 15/12 · 21:00 hs`
  > `Ya estamos 1/10. Confirmá con "Voy" (o anotate al banco) acá:`
  > `https://turnogol.app/p/vgn-8k2`
- **Template 2 — Desafío Oficial (`CLUB_OFFICIAL`):**
  > `🛡️ *Desafío Oficial en El Vagón*`
  > `*[Nombre Mi Club]* te espera en la cancha.`
  > `📍 El Vagón · Cancha 2 (F5) · Turno reservado`
  > `🗓️ Martes 15/12 · 21:00 hs`
  > `Aceptá el desafío con tu Club para que cuente oficial:`
  > `https://turnogol.app/p/vgn-8k2`
- **Template 3 — Sin turno verificado (`B1`):**
  > `⚽ *Armando partido · Martes 21:00 hs (F5)*`
  > `📍 [El Vagón (a confirmar cancha) / Nombre otra cancha]`
  > `Confirmá con "Voy" así cerramos cuántos somos:`
  > `https://turnogol.app/p/vgn-8k2`

#### Contrato Técnico (`Blueprint 1`)

```ts
// POST /api/rival/matches
type CreateMatchInput = {
  bookingId?: string // Único por partido no cancelado: UNIQUE (booking_id) WHERE status != 'CANCELLED'
  kind: 'CASUAL' | 'FIJO' | 'CLUB_OFFICIAL'
  fijo?: { mode: 'EXISTING'; fijoId: string } | { mode: 'NEW'; name: string }
  homeClubId?: string // Requerido si kind === 'CLUB_OFFICIAL'
  pitchFormat: 'F4' | 'F5' | 'F6' | 'F7' | 'F8' | 'F9' | 'F11'
  maxStarters: number // Total del partido (en UI de CLUB_OFFICIAL se edita como maxStarters / 2 = "Cupo por club")
  creatorAttendance: 'FIELD' | 'GK' | 'NONE'
  unverifiedSchedule?: { startsAt: string; venueId?: string; customVenueName?: string }
}
```

- **Validaciones server-side obligatorias:**
  1. Si `kind === 'FIJO'` y `mode === 'EXISTING'`, validar que el usuario sea miembro activo (`left_at IS NULL`, rol `MEMBER` o `ADMIN`) de ese Fijo. Si `mode === 'NEW'`, crear el Fijo e insertar al creador como `ADMIN`.
  2. Si `kind === 'CLUB_OFFICIAL'`, exigir `bookingId` activo y verificado + que `homeClub.status IN ('OFFICIAL_ACTIVE', 'OFFICIAL_INACTIVE')` con `activeMemberCount >= 5` + que el usuario tenga rol **`CAPTAIN` o `VICE_CAPTAIN`** en `homeClub`.

---

## BLUEPRINT 2 — `La Cancha`, Onboarding Express y Búsquedas (`2A`, `2B` y `2C`)

### Separación de Rutas por Privacidad (Ley 25.326)

1. **Link privado de grupo (`turnogol.app/p/[code]`):** Vista completa de `La cancha` (`2A`) para confirmar `"Voy"` en 1 toque.
2. **Aviso público desde `"Se busca hoy"` (`turnogol.app/busquedas/[searchId]`):** Vista previa sin exponer los nombres de los integrantes del partido; el interesado toca **`Postularme`** y recién ingresa a `2A` (y desbloquea WhatsApp mutuo) si el organizador lo acepta en `2C`.

---

### Pantalla `2A` — `La Cancha` (`turnogol.app/p/[code]`)

#### Wireframe Mobile (`2A` · `390px`)

```text
┌──────────────────────────────────────┐
│ [RIVAL]              [Pasar link ↗]  │
│                                      │
│ [FIJO · MARTES 21HS]   ● Verificada  │  ← Badge Barlow Cond. 11px + punto #22E568
│ EL VAGÓN · CANCHA 2 (F5)             │  ← Barlow Condensed 700 · 24px · #F3F5F4
│ Martes 15 Dic · 21:00 hs             │  ← Inter 500 · 14px · tabular-nums · #9AA39E
│                                      │
│ ┌─ Barra Gestión (Creador / Admin) ─┐│  ← En FIJO: Creador O cualquier ADMIN del Fijo
│ │ [⚖️ Armar equipos] [🔎 Buscar ●1]  ││    Desde startsAt suma: [🏁 Post-partido]
│ └───────────────────────────────────┘│
│                                      │
│ 8/10 EN CANCHA · FALTAN 2 [La cancha|Lista] ← Toggle vista p/ escalar F8-F11
│ ┌──────────────────────────────────┐ │  ← LA CANCHA (bg #0D2116 · rounded-2xl)
│ │  ┌────────────┬────────────┐     │ │    Líneas rgba(255,255,255,0.12)
│ │  │         [🧤Lucho]       │     │ │    Al llegar a 10/10: halo CSS reflectores
│ │  └────────────┴────────────┘     │ │
│ │  [★Nico#10] [Tincho🔥4] [Rahul]  │ │  ← Fichas 44px (32-34px en F8-F11): anillo
│ │    (Vos)              Fam·Nico   │ │    #F5B82E Fundador, #dorsal Club, 🔥 racha
│ │───────────────( )────────────────│ │    Invitado muestra vínculo + quién lo lleva
│ │    [Fede]    [Mati]    [ (+) ]   │ │  ← Hueco punteado tocable (= "Voy · Jugador")
│ │  ┌────────────┬────────────┐     │ │
│ │  │   [Santi]         [(+)] │     │ │
│ │  └────────────┴────────────┘     │ │
│ └──────────────────────────────────┘ │
│                                      │
│ ┌──────────────────────────────────┐ │  ← Solo si hay suplentes (> maxStarters)
│ │ EL BANCO (ORDEN DE ENTRADA)      │ │    #F59E0B · promoción automática
│ │ #1 Juampi · Jugador              │ │
│ └──────────────────────────────────┘ │
│                                      │
│ ┌──────────────────────────────────┐ │  ← Solo si aún no confirmó y hay +1 cargados
│ │ ¿Te anotaron como invitado?      │ │    CTA: "Reclamar mi lugar →"
│ └──────────────────────────────────┘ │
│ ┌─────────────────────────┬────────┐ │  ← Sticky Dock (#0A0C0BE0 + blur)
│ │     Voy · Jugador       │ 🧤 Arq │ │    Split CTA 1 toque: 75% #22E568 / 25% #1A201D
│ └─────────────────────────┴────────┘ │
└──────────────────────────────────────┘
```

#### Reglas Operativas de `2A`

1. **Permisos de la Barra de Gestión:**
   - `CASUAL`: Creador del partido.
   - `FIJO`: Creador del partido **y cualquier `ADMIN` activo de ese Fijo**.
   - `CLUB_OFFICIAL`: `CAPTAIN` y `VICE_CAPTAIN` de los clubes participantes (muestra `Buscar` si falta rival y `Post-partido` desde `startsAt`; sin `Armar equipos`).
2. **Escalado F4–F7 vs. F8–F11 (`16` a `22` jugadores):**
   - Toggle superior **`[ La cancha | Lista ]`** siempre disponible. En `F8`, `F9` y `F11`, las fichas en `La cancha` reducen diámetro a `32px–34px` y la vista `Lista` ofrece lectura limpia en filas sin superposición en `390px`.
3. **Bolsa única de titulares con tope de `2` arqueros:**
   - Los `maxStarters` lugares son un único cupo flexible donde hasta `2` titulares pueden marcarse como `Arquero` (`🧤`). Si ya hay `2/2` arqueros, `[ 🧤 Arq ]` se deshabilita (`2/2`) mientras `[ Voy · Jugador ]` sigue completando el cupo. Si nadie marca `Arquero`, `10` jugadores de campo llenan `10/10` sin trabar lugares.
4. **Invitados `+1` estilo lista de WhatsApp (Cero puntuación de nivel):**
   - Disponible para titulares/suplentes confirmados en `CASUAL` y `FIJO` (**prohibido en `CLUB_OFFICIAL`**).
   - Campos del sheet `+ Invitado`:
     1. `Nombre o apodo` (`maxLength=18`, requerido, ej. `Rahul`).
     2. `Vínculo` (4 chips cerrados obligatorios, default `Amigo`): **`Amigo`** | **`Familiar`** | **`Compañero`** | **`Invitado`**.
     3. `Puesto`: **`Jugador`** | **`Arquero`**.
   - Se renderiza automáticamente como **`Rahul · Familiar de Nico`** y entra con peso neutro fijo (`3`) en `Armar equipos`.
5. **Reclamo seguro de lugar de invitado (`Reclamar mi lugar`):**
   - Muestra los `+1` activos → al tocar uno pide confirmación explícita en 1 toque: _«¿Sos Rahul, familiar de Nico?»_ → **`Sí, reclamar mi lugar`**.
   - Sustituye la ficha `in-place` conservando su estado (`STARTER` o orden de `BENCH`) y su equipo asignado (`WHITE`/`BIB` si ya estaban armados).
   - **Reversión anti-error:** Tanto el jugador que había anotado originalmente al `+1` como el Organizador/`ADMIN` del Fijo ven en el menú `⋯` de esa ficha la opción **`Revertir a invitado`** (mientras el partido no esté cerrado), por si alguien reclamó el nombre equivocado.
6. **Baja sin castigo (`Me bajo`), promoción desde `El banco` y puente WhatsApp:**
   - Si un titular toca **`Me bajo`** habiendo suplentes, el `#1` de `El banco` sube automáticamente a titular, recibe email transaccional y al jugador que se bajó le aparece el sheet inmediato: **`Subió [Nombre] del banco`** con CTA `#22E568` **`Avisar al grupo por WhatsApp`**.
7. **Bloqueo post-cierre:** Una vez que `match.status IN ('CLOSED', 'CANCELLED')`, el servidor rechaza cualquier mutación de asistencia (`CONFIRM_SELF`, `DROP_SELF`, `ADD_GUEST`, `REMOVE_GUEST`, `CLAIM_GUEST`).
8. **Identidad sutil en las fichas y Reflectores CSS al completar cupo (`maxStarters/maxStarters`):**
   - **Señales de pertenencia en ficha (jugadores con cuenta):** Anillo fino `1.5px #F5B82E` si posee marco `Fundador` _(cuando ya hay equipos publicados `WHITE`/`BIB`, prima el anillo táctico `2.5px` conservando una micro-estrella `#F5B82E`)_, mini-dorsal `#N` (`tabular-nums`) si integra un `Club Oficial`, y badge compacto `🔥N` en partidos de `Fijo` cuando acumula racha activa (`>= 2` fechas seguidas en ese Fijo). Los invitados `+1` mantienen ficha neutra.
   - **Reflectores de cancha llena (100% CSS, sin `navigator.vibrate` por incompatibilidad en iOS Safari):** Al confirmarse el titular que alcanza `confirmedCount === maxStarters` (ej. `10/10`), `La cancha` ejecuta una transición pura CSS (`600ms`, respetando `prefers-reduced-motion`) proyectando un halo radial blanco frío desde las 4 esquinas, actualiza el cabezal a **`● CANCHA COMPLETA · 10/10`** y destaca `Armar equipos` con un pulso sutil `#22E568`.

---

### Pantalla `2B` — Login TurnoGol (18+) y Ficha Express de `Tu Carta`

#### `2B-1` · Ingreso Reutilizando Auth de TurnoGol

- Si el visitante toca `Voy · Jugador`, `🧤 Arq` o `Reclamar mi lugar` sin sesión, guarda la intención en estado local y despliega el login nativo ya existente de TurnoGol (`Continuar con Google` / `Email`).
- **Único paso adicional en cuentas nuevas (1ª vez):** Confirmar `Apodo en la cancha` + checkbox obligatorio **`Confirmo que tengo 18 años o más y acepto Términos y Privacidad`** (menores de 18 bloqueados). Al autenticarse, ejecuta automáticamente el `"Voy"` pendiente.

#### `2B-2` · Bottom-Sheet Express Post-`"Voy"` (3 Preguntas Cerradas)

- Se abre una única vez tras confirmar `"Voy"` cuando `onboardingCompleted === false`.
- **Botón `Saltar ×`:** Si cierra o saltea, asigna `position = (eligió ARQ ? 'ARQ' : 'MED')`, `division = 'PRIMERA_C'`, `isDivisionProvisional = true` (**`PRIMERA C ?`**, peso oculto `3`) y mantiene `onboardingCompleted = false`.
- **Encabezado exacto:**
  - **Título:** `Armamos tu carta para armar equipos parejos`
  - **Subtítulo:** `Solo sirve para equilibrar los partidos. Nadie ve tus respuestas.`

| Paso       | Pregunta                                           | Opciones exactas en UI (`Título` — _Bajada_)                                                                                                                                                                                                                   | Puntos internos (OCULTOS)     |
| :--------- | :------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------- |
| **Paso 0** | **¿De qué jugás habitualmente?** _(chips 1 toque)_ | `Arquero` · `Defensor` · `Mediocampista` · `Delantero`                                                                                                                                                                                                         | `ARQ` · `DEF` · `MED` · `DEL` |
| **P1**     | **¿Cada cuánto pisás una cancha hoy?**             | • **De vez en cuando** — _«Cuando pinta, menos de 2 veces al mes»_<br>• **Todas las semanas** — _«Tengo mi fijo, juego 1 o 2 veces por semana»_<br>• **No paro de jugar** — _«3 o más veces por semana, vengo con aire»_                                       | `1 pt`<br>`2 pts`<br>`3 pts`  |
| **P2**     | **¿Cuál es tu historia jugando al fútbol?**        | • **Puro picado con amigos** — _«Siempre informal, para moverse y pasarla bien»_<br>• **Torneos de sintético** — _«Juego o jugué ligas amateur o campeonatos locales»_<br>• **Club o inferiores** — _«Hice inferiores, escuelita competitiva o liga federada»_ | `1 pt`<br>`2 pts`<br>`3 pts`  |
| **P3**     | **¿En qué ritmo de partido te sentís más cómodo?** | • **Tranqui** — _«Cero roce, priorizo divertirme y el post-partido»_<br>• **Parejo y peleado** — _«Me gusta correrla y ganar, pero buena onda»_<br>• **Picante y al palo** — _«Ritmo alto, marca pegada y jugar a ganarlo en serio»_                           | `1 pt`<br>`2 pts`<br>`3 pts`  |

- **Mapeo oculto en backend (`suma = P1 + P2 + P3`, jamás expuesto en API):**
  - `3 pts` → **`AMATEUR ?`** (peso `1`)
  - `4–5 pts` → **`PRIMERA D ?`** (peso `2`)
  - `6–7 pts` → **`PRIMERA C ?`** (peso `3` — _fallback de skip y peso neutro de invitados `+1`_)
  - `8–9 pts` → **`B METRO ?`** (peso `4` — _techo inicial_)

---

### Pantalla `2C` — Drawer de Búsquedas (Toggles v1 dentro del Partido)

- **Requisito:** Solo disponible en partidos con `hasVerifiedBooking === true` (turno real en grilla de El Vagón) y WhatsApp verificado del organizador.
- **Toggles según partido:** `Nos falta uno / Nos falta gente` (stepper limitado a cupos vacíos reales), `Se busca arquero` (mientras haya `< 2` arqueros) y `Buscamos rival` (en `CLUB_OFFICIAL` mientras `awayClubId === null`, o Fijo buscando equipo enfrente).
- **Vista del interesado en `/busquedas/[searchId]` (Transparencia Ley 25.326):**
  - Ve solo complejo, cancha, horario, cupo actual y puesto buscado.
  - Micro-texto obligatorio arriba del CTA **`Postularme`** (cero campo de texto libre):
    - Si el usuario tiene `shareStatsOnSearchApply === true` (ver `7B`): _«El organizador va a ver tu nombre, puesto, división y PJ para aceptarte.»_
    - Si el usuario apagó `shareStatsOnSearchApply === false`: _«El organizador solo va a ver tu nombre y puesto para aceptarte.»_
  - **Validación en `Buscamos rival` (`CLUB_OFFICIAL`):** El servidor valida que solo pueda postularse un **`CAPTAIN` o `VICE_CAPTAIN`** de otro `Club Oficial` (`OFFICIAL_ACTIVE` o `OFFICIAL_INACTIVE` con `>= 5` miembros activos).
- **Bandeja del Organizador en `2C`:**
  - Muestra `Nombre + Puesto + División + PJ` (o solo `Nombre + Puesto` si el postulante desactivó `shareStatsOnSearchApply` en `7B`).
  - **`Aceptar`:** Suma al jugador a `La cancha` (o vincula al `awayClub`), descuenta cupo (cerrando el aviso automático al llegar a `0`), y libera el botón mutuo de WhatsApp.
  - **`Descartar`:** Silencioso (al postulante le figura como _"Cupo cerrado"_, cero cartel negativo). Filtra bidireccionalmente usuarios bloqueados.

#### Contrato Técnico (`Blueprint 2`)

```ts
type AttendanceActionInput =
  | { action: 'CONFIRM_SELF'; role: 'FIELD' | 'GK'; claimGuestEntryId?: string }
  | { action: 'REVERT_CLAIMED_GUEST'; entryId: string } // Permitido al anfitrión original del +1 o Creador/Admin Fijo
  | {
      action: 'ADD_GUEST'
      guestName: string
      relation: 'AMIGO' | 'FAMILIAR' | 'COMPANERO' | 'INVITADO'
      role: 'FIELD' | 'GK'
    }
  | { action: 'DROP_SELF' }
  | { action: 'REMOVE_GUEST'; guestEntryId: string }

type CompleteCardOnboardingInput = {
  position: 'ARQ' | 'DEF' | 'MED' | 'DEL'
  q1Frequency: 1 | 2 | 3
  q2Background: 1 | 2 | 3
  q3Pace: 1 | 2 | 3
}
```

---

## BLUEPRINT 3 — `Armar Equipos` Táctico (`3A`)

- **Dónde vive:** Modo táctico dentro de `turnogol.app/p/[code]` para `CASUAL` y `FIJO`.
- **Permisos:** Creador del partido y cualquier `ADMIN` activo del Fijo, con `>= 4` titulares confirmados y `status !== 'CLOSED'`.
- **Blindaje de privacidad:** Jamás se muestran barras de fuerza, medias ni diferencias de puntos al mover jugadores; únicamente el badge **`EQUIPOS PAREJOS`** (salida del motor) o **`EDITADO A MANO`** (tras un swap manual).

### Wireframe Mobile (`3A-Editor` · `390px`)

```text
┌──────────────────────────────────────┐
│ [✕ Cancelar]   ARMAR EQUIPOS         │  ← Barlow Condensed 700 · 22px
│                                      │
│ [● EQUIPOS PAREJOS] [La cancha|Lista]│  ← Funciona igual en cancha o 2 columnas
│ ┌──────────────────────────────────┐ │
│ │ Tocá dos jugadores para cruzarlos│ │  ← Guía contextual de Tap-to-Swap
│ └──────────────────────────────────┘ │
│                                      │
│ ┌──────────────────────────────────┐ │  ← bg #0D2116 · rounded-2xl
│ │ ⚪ SIN PECHERA (5)                │ │
│ │         [🧤 Lucho]               │ │  ← Anillo 2.5px #F3F5F4 (--team-white)
│ │     [Nico]      [Tincho]         │ │
│ │     [Fede]      [Santi]          │ │
│ │───────────────( )────────────────│ │
│ │     [Gonza]     [⚡Rahul]         │ │  ← Seleccionado: anillo #22E568 + scale-105
│ │     [Fran]      [Pato]           │ │
│ │         [🧤 Mati]                │ │  ← Anillo 2.5px #38BDF8 (--team-bib)
│ │ 🎽 CON PECHERA (5)                │ │
│ └──────────────────────────────────┘ │
│                                      │
│ ┌──────────────────┬───────────────┐ │  ← bg #1A201D · border #333C38 · h-10
│ │ 🔄 Mezclar de nuevo│ ⇅ Pecheras  │ │
│ └──────────────────┴───────────────┘ │
│ ┌──────────────────────────────────┐ │  ← CTA Primario h-12 · #22E568 / #07130C
│ │         Guardar equipos          │ │    Abre sheet síncrono a WhatsApp
│ └──────────────────────────────────┘ │
└──────────────────────────────────────┘
```

### Reglas de Interacción, Concurrencia y Algoritmo (`3A`)

1. **Tap-to-Swap en 2 toques (en `La cancha` y en `Lista`):** Tocar ficha A → tocar ficha B del equipo opuesto (o slot vacío en partidos impares `5 vs 4`) → cruzan de equipo y el badge pasa a `EDITADO A MANO` (con opción `↺ Volver a equilibrar`). **`⇅ Pecheras`** invierte qué mitad lleva pechera en 1 toque.
2. **Guardado + Salida síncrona a WhatsApp:** Al tocar **`Guardar equipos`**, persiste los lados y despliega el sheet post-guardado con CTA `#22E568` **`Pasar equipos por WhatsApp`** (listando `⚪ SIN PECHERA` y `🎽 CON PECHERA` con `🧤` en arqueros, `⏳ El banco` si hay, y link `https://turnogol.app/p/[code]`, cero precios). Para cada titular logueado se enciende en `2A` su píldora personal `JUGÁS CON PECHERA` o `JUGÁS SIN PECHERA`.
3. **Manejo de `409 Conflict` en edición concurrente:** Si alguien toca `"Voy"` o `"Me bajo"` mientras el organizador tiene abierto `3A-Editor`, `PUT /teams` devuelve `409 Conflict` con la lista actualizada de titulares; la UI muestra el aviso _«Cambió la lista mientras editabas. Actualizamos los titulares»_ y refresca sin fallo silencioso.
4. **Herencia automática de equipo ante bajas tardías:** Si con equipos ya publicados un titular toca `"Me bajo"` y sube el `#1` de `El banco`, el suplente promovido **hereda el mismo equipo (`WHITE` o `BIB`)** que dejó libre el saliente. Si no había banco, el hueco queda en ese equipo para el próximo `"Voy"`.
5. **Motor server-side `generateBalancedTeams`:**
   - Pesos internos (`1..6`): `AMATEUR=1`, `PRIMERA_D=2`, `PRIMERA_C=3` _(fallback y `+1` invitado neutro)_, `B_METRO=4`, `NACIONAL=5`, `PRIMERA=6`.
   - Si `N` es impar, agrega en memoria 1 ficha `GHOST` (`weight = 3`) para equilibrar `ceil(N/2)` vs `floor(N/2)` pensando en cuando entre el jugador faltante.
   - Restricción dura: tamaños con diferencia `<= 1` y, si hay `2` `matchRole === 'GK'`, obligatorio `1` en `WHITE` y `1` en `BIB`.
   - Minimiza: `100 * |W_white - W_bib| + 15 * |DEF_white - DEF_bib| + 15 * |DEL_white - DEL_bib| + 10 * |ARQ_perfil_white - ARQ_perfil_bib|`.
   - En `Mezclar de nuevo`, elige otra partición dentro de `Costo <= minCosto + 25` distinta a la actual y a su espejo `WHITE ↔ BIB`.

#### Contrato Técnico (`Blueprint 3`)

```ts
// POST /api/rival/matches/[code]/teams/generate  (Borrador en memoria, 0 pesos expuestos)
type GenerateTeamsInput = { previousWhiteIds?: string[] }
type GenerateTeamsOutput = {
  whiteEntryIds: string[]
  bibEntryIds: string[]
  balanceMode: 'AUTO_BALANCED'
}

// PUT /api/rival/matches/[code]/teams
type SaveTeamsInput = {
  whiteEntryIds: string[]
  bibEntryIds: string[]
  isManualEdit: boolean
}
// Validaciones:
// 1. whiteEntryIds ∪ bibEntryIds === startersActuales (si difiere => 409 Conflict con starters frescos).
// 2. whiteEntryIds ∩ bibEntryIds === ∅ && starters.length >= 4.
// 3. Math.abs(whiteEntryIds.length - bibEntryIds.length) <= 1.
```

---

## BLUEPRINT 4 — `Post-partido` y Tarjeta `9:16` (`4A` y `4B`)

### Pantalla `4A` — `Post-partido` (Cierre Rápido y Credibilidad en 2 Niveles)

- **Habilitación:** Desde `now >= startsAt` (y hasta `startsAt + 7 días` en `CASUAL`/`FIJO`).
- **Permisos:** Creador del partido (en `CASUAL`), Creador o cualquier `ADMIN` del Fijo (en `FIJO`), `CAPTAIN` o `VICE_CAPTAIN` (en `CLUB_OFFICIAL`).

#### Wireframe Mobile (`4A` · `390px`)

```text
┌──────────────────────────────────────┐
│ [←]  POST-PARTIDO                    │  ← Barlow Condensed 700 · 24px
│      El Vagón · Cancha 2 · Mar 21:00 │
│                                      │
│ ┌─ MARCADOR FINAL ──────────────────┐│  ← bg #121614 · border #242A27
│ │  ⚪ SIN PECHERA    🎽 CON PECHERA ││
│ │   [-]   7   [+]     [-]   5   [+] ││  ← Barlow Cond. 800 44px tabular-nums
│ └───────────────────────────────────┘│
│                                      │
│ ┌─ ¿JUGARON ASÍ? ───────────────────┐│  ← Tap-to-swap si cambiaron pechera en cancha
│ │ ⚪ Lucho, Nico,     🎽 Mati, Gonza,││    Si NO usaron Armar equipos antes: modo
│ │   Tincho, Fede,      Rahul, Fran, ││    5 toques "Tocá los que usaron 🎽"
│ │   Santi              Pato         ││    + link "Ajustar quiénes vinieron"
│ └───────────────────────────────────┘│
│                                      │
│ ┌───────────────────────────────────┐│  ← Acordeón CERRADO por defecto en CASUAL/FIJO
│ │ + Sumar goleadores o Figura (opc.)││    (Permite cerrar en 5 seg solo con marcador)
│ └───────────────────────────────────┘│
│   ↳ Si despliega el acordeón:        │
│   ┌─ GOLES (OPCIONAL · TOPE EXACTO) ┐│  ← sumaGoles(lado) <= marcador(lado)
│   │ ⚪ 3 de 7 cargados 🎽 5 de 5 (ok)││    Incluye fila "Gol en contra" por lado
│   │ [Nico     ⚽ 2 -] [Gonza  ⚽ 3 -]││    Sin asistencias en Fase 1
│   │ [Fede     ⚽ 1 -] [Rahul  ⚽ 2 -]││
│   ├─ ⭐ FIGURA (OPCIONAL · 1 TOQUE) ─┤│  ← 1 sola Figura opcional por partido
│   │ [Lucho] [★ Nico] [Gonza] [Rahul]││    Activo: borde #F5B82E + bg #F5B82E/12
│   └─────────────────────────────────┘│
│                                      │
│ ● Origen: Cargado por el equipo      │  ← Sello gris #9AA39E (en Club: doble firma)
│ ┌───────────────────────────────────┐│  ← CTA Primario h-12 · #22E568 / #07130C
│ │         Guardar resultado         ││
│ └───────────────────────────────────┘│
└──────────────────────────────────────┘
```

#### Reglas de Negocio del Cierre (`4A`)

1. **Modo 5 toques si no armaron equipos antes:** Si `teamsPublishedAt === null`, muestra a los titulares en `⚪` con consigna _«Tocá los que jugaron CON PECHERA 🎽»_ (en 5 toques separa 5v5; incluye escape _«Guardar solo marcador sin separar equipos»_ que acredita `PJ` y `RACHA` sin `VIC`). _Ajustar quiénes vinieron_ permite quitar a quien no jugó sin guardar jamás registro de "ausencia".
2. **Cierre express en 5 segundos (Acordeón opcional) + Tope matemático de goles y Figura única:** En `CASUAL` y `FIJO`, los bloques de `Goles` y `Figura` vienen **colapsados por defecto** bajo el acordeón **`+ Sumar goleadores o Figura (opcional)`**, para que guardar solo el marcador tome 5 segundos sin fricción visual. Si se despliega, `sum(goles lado) <= marcador(lado)` se valida en UI y backend (`422` si excede) y permite elegir **1 sola `Figura` opcional por partido** (`mvpEntryId`) en 1 toque sin votación colgada de 24h.
3. **Sellos transparentes de origen:**
   - **`Cargado por el equipo`** (gris `#9AA39E`): Para todo `CASUAL` y `FIJO` con cancha verificada (editable durante `24h` post-carga para corregir errores de tipeo).
   - **`Sin cancha verificada`** (gris `#66706B`): Para partidos sin `bookingId` en TurnoGol (`0` impacto en `Tu Carta` y tablas).
   - **`★ Oficial verificado`** (oro `#F5B82E`): Exclusivo para `CLUB_OFFICIAL` con turno en grilla + doble confirmación (inmutable una vez confirmado).
4. **Doble Confirmación en `CLUB_OFFICIAL` (Sin auto-aprobación a 48h y sin callejón sin salida):**
   - Exige `>= 3` titulares con cuenta real por club en F5 (`>= 60%` del cupo por club en formatos mayores).
   - El Capitán/Subcapitán A envía `SubmitPostMatchInput` (incluyendo marcador, goles que conozca y la única `mvpEntryId` opcional del partido) → estado `PENDING_CONFIRMATION` + sheet de WhatsApp al Capitán rival.
   - El Capitán/Subcapitán B al abrir el link:
     - Si está de acuerdo: puede completar únicamente `ownClubGoals` (goleadores de su propio plantel respetando el tope del marcador) y tocar **`✓ Confirmar resultado oficial`** → pasa a `CLOSED` con sello **`★ Oficial verificado`**.
     - Si difiere el marcador: toca **`Corregir marcador`** (`DISPUTE_SCORE`, solo 2 enteros `Local - Visitante`, **prohibido texto libre**). El servidor actualiza el marcador propuesto, invierte `proposedByClubId` al Club B e incrementa `disputeRound` (tope `disputeRound <= 2`; al superar 2 rondas pasa a `REQUIRES_VENUE_STAFF` para validación en caja del complejo), generando link de WhatsApp para que el Capitán A confirme en 1 toque.
   - **Sin auto-aprobación:** Si el Capitán rival (o el encargado del complejo en TurnoGol) no confirma, jamás se auto-aprueba por paso del tiempo y no suma como oficial.
5. **Idempotencia entre el Job de `48h` y Carga Tardía (`hasta 7 días`):**
   - En `CASUAL`/`FIJO` con reserva TurnoGol activa (no cancelada): si pasan `48h` desde `startsAt` sin carga de `4A`, un job marca `CLOSED_NO_SCORE` (_Turno jugado sin marcador_) acreditando `+1 PJ` y `RACHA` semanal a los titulares con cuenta.
   - El formulario `4A` permanece habilitado hasta `startsAt + 7 días`: si el organizador/Admin carga el marcador después del job de 48h, el backend hace **upsert idempotente en el ledger `(match_id, user_id)`**, sumando `VIC`, `FIG`, goles y puntos de `Tabla del grupo` **sin duplicar jamás `PJ` ni `RACHA`**.

---

### Pantalla `4B` — Tarjeta Vertical `9:16` (`Compartir en WhatsApp/IG`)

- **Canvas exacto:** `1080 × 1920 px` (`aspect-[9/16]`), respetando **Story Safe Zones** (`180px` libres arriba y `220px` libres abajo).
- **Composición Dark Stadium:**
  - Fondo `#0A0C0B` con halo radial `#0D2116` y líneas de área `rgba(255,255,255,0.08)`.
  - **Pill superior de cancha:**
    - Si `hasVerifiedBooking === true`: Punto verde **`#22E568`** + **`EL VAGÓN · CANCHA 2 · F5`**.
    - Si `hasVerifiedBooking === false`: Punto gris **`#66706B`** + nombre de cancha + sello **`SIN CANCHA VERIFICADA`** _(el punto `#22E568` es exclusivo de complejos TurnoGol)_.
  - **Sello de origen:** `CARGADO POR EL EQUIPO` (`#9AA39E`) o `★ OFICIAL VERIFICADO` (`#F5B82E`).
  - **Marcador central:** `Barlow Condensed 800 168px tabular-nums` (`SIN PECHERA` `#F3F5F4` vs. `CON PECHERA` `#38BDF8`, o Escudos SVG de ambos Clubes).
  - **Pie de marca (sobre safe-zone inferior):** `RIVAL · TurnoGol` · `turnogol.app`. **Cero precios.**
- **Controles debajo del preview:**
  1. Switch de privacidad en 1 toque: **`[ Marcador + destacados ]`** _(apodos de goleadores y `★ FIGURA`)_ | **`[ Solo marcador ]`**.
  2. **CTA Primario (`h-12`, `#22E568` / `#07130C`):** **`Compartir en WhatsApp/IG`** (`navigator.share({ files: [pngFile] })` + fallback **`Descargar imagen`**).

#### Contrato Técnico (`Blueprint 4`)

```ts
// POST /api/rival/matches/[code]/post-match
type SubmitPostMatchInput = {
  homeOrWhiteScore: number
  awayOrBibScore: number
  finalWhiteEntryIds?: string[]
  finalBibEntryIds?: string[]
  removedAbsentEntryIds?: string[] // Quita del acta sin registrar falta/ausencia
  goals?: Array<{
    entryId: string | 'OWN_GOAL_WHITE' | 'OWN_GOAL_BIB'
    team: 'HOME_WHITE' | 'AWAY_BIB'
    count: number
  }>
  mvpEntryId?: string | null // 1 sola Figura opcional por partido
}

// POST /api/rival/matches/[code]/post-match/confirm  (Rival CAPTAIN/VICE_CAPTAIN o VENUE_STAFF)
type ConfirmOfficialMatchInput =
  | { decision: 'CONFIRM'; ownClubGoals?: Array<{ entryId: string; count: number }> }
  | { decision: 'DISPUTE_SCORE'; suggestedHomeScore: number; suggestedAwayScore: number }
```

---

## BLUEPRINT 5 — Shell Mobile, Tab `Hoy` y Tab `Canchas` (`5A` y `5B`)

### Shell Global Mobile (`4 Pestañas`) y Visitante sin Sesión

- **Top Header (`h-14`, sticky, `bg-[#0A0C0B]/90 backdrop-blur-md`, `border-b border-[#242A27]`):** Izquierda `RIVAL powered by TurnoGol`; derecha selector de complejo **`● El Vagón ▾`** (en piloto abre info rápida + `Pedí tu cancha`; preparado como selector `activeVenueId` apenas haya `> 1` complejo activo).
- **Bottom Nav (`64px + env(safe-area-inset-bottom)`, `bg-[#0A0C0BE0] backdrop-blur-md`):** **`Hoy`** | **`Canchas`** | **`Equipos`** | **`Perfil`** (activo `#22E568`, inactivo `#66706B`; punto `#F59E0B` en `Perfil` cuando `onboardingCompleted === false`). Se oculta en vistas inmersivas (`/p/[code]`, checkout, `Armar equipos`, `Post-partido`).
- **Visitante sin sesión (no bloquea reservas):** Si no está autenticado, aterriza directo en **`Canchas`** (motor público de reservas TurnoGol intacto) o, si toca `Hoy`, ve estado limpio con `Reservar cancha` + `Iniciar sesión`.

---

### Pantalla `5A` — Tab `Hoy` (Tablero Adaptativo) y `"Pedí tu cancha"`

1. **Bloque 1 — Hero Card (5 prioridades excluyentes):**
   - **P1 (`PENDING_POST_MATCH`):** Cierre o firma oficial pendiente → CTA **`Cargar post-partido`** / **`Confirmar resultado`**. _(Si además tiene otro partido hoy, este aviso sube como banda compacta sobre el Hero)._
   - **P2 (`UPCOMING_MATCH` sin confirmar):** Badge `FIJO · [NOMBRE]` o `OFICIAL · MI CLUB` (`#F5B82E`), cancha, horario, cupo (`8/10`) y **Split CTA en 1 toque: `Voy · Jugador` | `🧤 Arq`** (o `Anotarme al banco` si está lleno) + link `Ver partido`.
   - **P3 (`UPCOMING_MATCH` ya confirmado):** Muestra `✓ Adentro` (+ `🎽 Con pechera` / `⚪ Sin pechera` si ya hay equipos) → CTA único **`Ver partido`**.
   - **P4 (`UNLINKED_BOOKING`):** Turno verificado en El Vagón sin partido RIVAL creado → CTA único **`Armar partido`** (abre `1B` con `bookingId`).
   - **P5 (`EMPTY`):** `¿CUÁNDO SALE EL PRÓXIMO?` → 2 botones: **`Reservar cancha`** (`#22E568` → `Canchas`) y **`Armar partido`** (`#1A201D` → `1B` sin turno).
2. **Bloque 2 — `Mis equipos`:** Tarjetas de máx. 3 datos de `Mi Club` (acción **`Plantel →`**) y su `Fijo` principal (acción **`Tabla del grupo →`**). Si no tiene ninguno: invitación discreta _«¿Jugás siempre con los mismos? Armá tu fijo o tu club en 30 segundos»_.
3. **Bloque 3 — `Se busca hoy` (Condicional estricto anti-pueblo fantasma):**
   - **Regla innegociable:** Si hay `0` avisos abiertos aplicables al usuario, **el bloque completo retorna `null`**.
   - **Filtro de avisos oficiales:** Los avisos `isOfficialRival === true` (`Buscamos rival` de Club Oficial) **solo se envían en el payload si el usuario actual es `CAPTAIN` o `VICE_CAPTAIN` de un `Club Oficial` con `>= 5` miembros** (evita callejones sin salida para Agentes libres).
4. **Bottom-Sheet `"Pedí tu cancha"`:** Captura en 10 segundos `venueName` (req), `locality` (req), `contactHandle` (opcional) y frecuencia (`WEEKLY` | `OCCASIONAL`) hacia `POST /api/rival/venue-requests`.

---

### Pantalla `5B` — Tab `Canchas`, Seguridad de Vinculación y Sincronía de Grilla

- **Switch superior:** **`[ Reservar cancha | Mis reservas ]`** (con sub-filtro `Próximas` / `Pasadas`).
- **Seguridad estricta al vincular turnos fijos de caja/bot a una cuenta (`Anti-Hijacking`):**
  - **PROHIBIDO** vincular turnos de grilla contra un número de teléfono tipeado manualmente sin verificar.
  - Un turno de TurnoGol solo se asocia automáticamente al jugador si coincide por:
    1. **Email autenticado** de la cuenta TurnoGol,
    2. **Link firmado con token único** enviado al titular desde el bot oficial de WhatsApp de TurnoGol, o
    3. **Teléfono verificado mediante código OTP por WhatsApp** (`phoneVerifiedAt IS NOT NULL`).

#### Sincronización Grilla Administrativa TurnoGol → Partido RIVAL

| Evento en la Grilla del Complejo                      | Acción Automática en RIVAL                                                                                                                                                                                                                                                                                           |
| :---------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Cambio de cancha (misma hora y formato)**           | Actualiza `pitchName` manteniendo `"Voy"`, banco y equipos. Banner informativo en `La cancha`.                                                                                                                                                                                                                       |
| **Reprogramación de día/hora (o achique de formato)** | Actualiza `startsAt` conservando confirmados (si achicó formato y sobran titulares, los últimos por orden de ingreso pasan a `#1..#N` de `El banco` y resetea equipos a borrador). Enciende alerta `#F59E0B`, envía email a confirmados y ofrece al organizador botón WhatsApp: **`Avisar nuevo horario al grupo`**. |
| **Cancelación del turno en grilla**                   | Pasa **únicamente esa instancia puntual de partido** (si estaba `OPEN`/`TEAMS_SET`) a `status = 'CANCELLED'` (**jamás altera ni archiva al grupo `Fijo` ni su historial**). Cierra búsquedas `2C`, excluye del job de 48h, envía email y ofrece botón WhatsApp: **`Avisar suspensión al grupo`**.                    |

#### Contrato Técnico (`Blueprint 5`)

```ts
type RivalHomeResponse = {
  venue: { id: string; name: string; slug: string }
  availableVenuesCount: number // >1 habilita dropdown en el pill del Top Header
  onboardingCompleted: boolean // false muestra punto #F59E0B en tab Perfil
  hero:
    | {
        kind: 'PENDING_POST_MATCH'
        matchCode: string
        label: string
        startsAt: string
        isOfficialConfirm: boolean
      }
    | {
        kind: 'UPCOMING_MATCH'
        matchCode: string
        badge: string
        isOfficial: boolean
        startsAt: string
        pitchLabel: string
        confirmedCount: number
        maxStarters: number
        gkCount: number
        myStatus: 'NONE' | 'STARTER' | 'BENCH'
        myTeamSide?: 'WHITE' | 'BIB' | null
      }
    | {
        kind: 'UNLINKED_BOOKING'
        bookingId: string
        startsAt: string
        pitchLabel: string
        isFixedSlot: boolean
      }
    | { kind: 'EMPTY' }
  pendingPostMatchBanner?: { matchCode: string; title: string } | null
  myTeams: {
    club: {
      id: string
      name: string
      visual: ClubVisualIdentity
      status: 'FORMING' | 'OFFICIAL_ACTIVE' | 'OFFICIAL_INACTIVE'
      memberCount: number
      summaryLine: string
    } | null
    topFijo: { id: string; name: string; matchesPlayed: number; lastScoreLine?: string } | null
  }
  openSearches: Array<{
    searchId: string
    badgeText: string
    isOfficialRival: boolean
    pitchAndTime: string
  }>
}

// POST /api/rival/venue-requests  ("Pedí tu cancha")
type CreateVenueRequestInput = {
  venueName: string
  locality: string
  contactHandle?: string
  frequency: 'WEEKLY' | 'OCCASIONAL'
  sourceMatchCode?: string
}
```

---

## BLUEPRINT 6 — Pestaña `Equipos` (`Mis Fijos` y `Mi Club` con 6 Reglas)

- **Switch superior fijo en `/equipos`:** **`[ Mi Club | Mis Fijos ]`**.
- **Foco inicial inteligente:** Si es `Agente libre` con `>= 1` Fijo activo, abre en **`Mis Fijos`**; si tiene Club o no tiene ninguno, abre en **`Mi Club`**.

---

### Pantalla `6A` — `Mis Fijos` (`Tabla del grupo`, `Historial` y `Plantel`)

- **Privacidad estricta (Ley 25.326):** `/equipos/fijos/[fijoId]` devuelve `403 Forbidden` a cualquier usuario que no sea miembro activo (`left_at IS NULL`).
- **Sub-tabs internas:** **`[ Tabla del grupo | Historial | Plantel ]`** (cero palabra "Vestuario").
- **`Tabla del grupo` (100% positiva y privada):**
  - **Vista por defecto (`General`):** Columnas exactas en `390px` (`tabular-nums`): `#` · `Jugador` · **`PTS`** (`3` victoria, `1` empate) · **`PJ`** · **`VIC`** · **`🔥`** (fechas consecutivas del Fijo). **Cero columna de derrotas (`PP`) ni faltas.**
  - Solo computa partidos con cancha TurnoGol verificada.
  - **Orden determinista (`General`):** `ORDER BY pts DESC, vic DESC, pj DESC, streak DESC, display_name ASC`.
  - **Vista condicional `Goles` (cero pestañas vacías):** La vista **`Goles`** (`#` · `Jugador` · **`⚽ GOLES`** · **`PJ`**, listando solo miembros con `goles >= 1`, `ORDER BY goals DESC, pj ASC, display_name ASC`) se habilita mediante un switch compacto **`[ General | Goles ]`** **únicamente si ese Fijo tiene al menos 1 gol individual cargado en su historial verificado (`hasRecordedGoals === true`)**. Si el Fijo nunca cargó goleadores en `4A`, el switch retorna `null` y solo existe la tabla general.
- **Membresía y Permisos estilo WhatsApp:**
  - Restricción `UNIQUE (fijo_id, user_id)`: quien confirma `"Voy"` en un partido del Fijo entra automático. Si un ex-miembro (`left_at IS NOT NULL`) vuelve a confirmar `"Voy"` o entra por link, **se reactiva su misma fila (`left_at = NULL`)** conservando su historial previo.
  - **Cualquier miembro (`MEMBER` o `ADMIN`):** Puede tocar **`Armar próximo partido`**, ver tabla/historial/plantel y salir cuando quiera.
  - **Solo `ADMIN`:** Renombrar el Fijo, regenerar link de invitación, hacer/quitar `ADMIN` a otros miembros y sacar ocasionales del grupo (sin borrarles el `PJ` ya ganado en `Tu Carta`). Si el único `ADMIN` sale, hereda `ADMIN` el miembro activo más antiguo.

---

### Pantallas `6B` y `6C` — `Mi Club` (`Agente libre` → `En formación` → `Club Oficial`)

#### Constructor de Identidad Visual SVG (0 archivos subidos en Fase 1)

- **Nombre único normalizado:** `lowercase`, sin tildes, espacios simples (`3–24` chars) + filtro de moderación. Verifica unicidad contra clubes `OFFICIAL_ACTIVE`, `OFFICIAL_INACTIVE`, `FORMING` vigentes y `ARCHIVED` dentro de sus `90 días` de protección.
- **Escudo y Camiseta deterministas:** `6` formas de escudo + `8` tramas de camiseta + paleta whitelist de `12` colores futboleros + monograma `2–3` letras, dorsal propio (`1..99`), cancha de local (`El Vagón`) y año.

#### Las 6 Reglas Cerradas de Gobierno de Clubes (UI + Invariantes DB)

| #     | Regla                                                             | Implementación Exacta en UI y Servidor                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| :---- | :---------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **1** | **Máx. 1 Club + `30d` enfriamiento de fundación**                 | `UNIQUE (user_id) WHERE left_at IS NULL` en `club_members`. Si el fundador sale de su club, el club oficial pasa a `ARCHIVED` o su borrador cae en `EXPIRED_FORMING`, se aplica **`founderCooldownUntil = now() + 30d`** (impide fundar otro club propio por 30 días y frena secuestro de nombres en bucle).                                                                                                                                                                                                                                                                                                                                                                                                        |
| **2** | **`En formación` (`14d` / `5` cuentas) y Tope de Plantel (`25`)** | • Nace en `FORMING` por **14 días**. Al fichar la **5ª cuenta real 18+** pasa atómicamente a `OFFICIAL_ACTIVE`.<br>• Si pasan 14 días sin llegar a 5 **o si en estado `FORMING` queda en `0` miembros**, pasa inmediato a **`EXPIRED_FORMING` y libera el nombre en el acto** (sin reserva de 90d y **sin aplicar** los 7 días de pase a nadie; sí aplica los 30d de fundación al creador).<br>• **Tope máximo:** **25 jugadores activos** por Club.<br>• Si un `Club Oficial` baja temporalmente a `1..4` miembros, mantiene su estado e historial pero pausa desafíos oficiales hasta volver a `>= 5`.                                                                                                            |
| **3** | **Edición de Nombre (`48h` / `6m`) e Identidad (`30d`)**          | Solo `CAPTAIN`:<br>• **Nombre:** Libre durante las primeras **`48 horas` desde la activación** (`activatedAt + 48h`). Pasadas las 48h, máximo **1 cambio cada 6 meses (`180d`)**.<br>• **Escudo, camiseta y cancha de local:** Máximo **1 edición cada `30 días`**.                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| **4** | **Roles, Dorsales, Link, Herencia y `Archivado` (`90d`)**         | • **Dorsales únicos:** `UNIQUE (club_id, jersey_number) WHERE left_at IS NULL` (`1..99`). Al unirse vía `POST /api/rival/clubs/join` elige dorsal libre; editable luego en `Plantel`.<br>• **Link de invitación:** El `CAPTAIN` puede pausarlo o **regenerar el token** en cualquier momento.<br>• **Subcapitán (`VICE_CAPTAIN`):** Solo asignable cuando `activeMemberCount > 5` (`>= 6`); si cae a `<= 5`, revierte automático a `MEMBER`.<br>• **Salida del Capitán:** Si quedan miembros, debe elegir sucesor (fallback transaccional: `VICE_CAPTAIN ?? oldestMember`).<br>• **0 miembros en Club Oficial:** Pasa a **`ARCHIVED`**, preserva todo su `Historial oficial` y protege el nombre por **`90 días`**. |
| **5** | **Pase con `7d` de enfriamiento (anti-salto)**                    | Al salir de un `Club Oficial` —**tanto por salida voluntaria como por baja dada por el Capitán**— el jugador vuelve a `Agente libre` conservando sus métricas personales y recibe **`transferCooldownUntil = now() + 7d`** antes de poder fichar o fundar otro club. Durante esos 7 días juega normal en `Mis Fijos` y partidos sueltos.                                                                                                                                                                                                                                                                                                                                                                            |
| **6** | **Inactividad (`90d`)**                                           | Cron diario pasa `OFFICIAL_ACTIVE → OFFICIAL_INACTIVE` tras `90 días` sin cerrar un partido `★ Oficial verificado`. Se reactiva automáticamente al cerrar uno nuevo. _(Dejar columnas `coronaHolderSince` / `lastCoronaDefenseAt` nullables listas para Fase 2)._                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

#### Contrato Técnico (`Blueprint 6`)

```ts
type ClubVisualIdentity = {
  shieldShape: 'SWISS' | 'FRENCH' | 'ROUND' | 'ENGLISH' | 'BANNER' | 'MODERN'
  kitPattern: 'SOLID' | 'SASH' | 'STRIPES' | 'HALVES' | 'HOOP' | 'CHECKER' | 'PINSTRIPE' | 'CHEVRON'
  primaryColorHex: string
  secondaryColorHex: string
  monogram: string
}

// POST /api/rival/clubs
type CreateClubInput = {
  name: string
  foundedYear: number
  homeVenueId: string
  founderJerseyNumber: number // 1..99
  visual: ClubVisualIdentity
}

// POST /api/rival/clubs/join
type JoinClubInput = {
  inviteToken: string
  jerseyNumber: number // 1..99 libre en el club; falla si activeMemberCount >= 25 o transferCooldownUntil > now()
}

// PATCH /api/rival/clubs/[clubId]/my-jersey
type ChangeMyJerseyInput = {
  jerseyNumber: number // 1..99 libre
}

// POST /api/rival/clubs/[clubId]/leave
type LeaveClubInput = {
  newCaptainUserId?: string // Requerido si actor === CAPTAIN y activeMemberCount > 1 (fallback: VICE_CAPTAIN ?? oldestMember)
}
```

---

## BLUEPRINT 7 — Pestaña `Perfil` (`Tu Carta`, Privacidad Ley 25.326 y Moderación)

### Pantalla `7A` — `Tu Carta` Interactiva y Exportable `9:16`

- **Ruta:** `/perfil`

#### Wireframe Mobile (`7A` · `390px`)

```text
┌──────────────────────────────────────┐
│ PERFIL                      [⚙️ Cuenta]│  ← Acceso a 7B
│                                      │
│ ┌─ Si onboardingCompleted === false ─┐│
│ │ ● Ajustá tu división en 15 seg  →  ││  ← Abre sheet 2B-2
│ └────────────────────────────────────┘│
│                                      │
│    ┌──────────────────────────────┐  │  ← TU CARTA: aspect-[3/4] · max-w-[310px]
│    │ ★ FUNDADOR #042 · EL VAGÓN   │  │    Debut: borde 1.5px #22E568 + bg #121614
│    │──────────────────────────────│  │    Fundador: borde 1.5px #F5B82E + halo oro
│    │ B METRO ?     ┌──────────┐   │  │  ← División: Barlow Cond. 800 24px
│    │ MED           │ [Google /│   │  │  ← Puesto: ARQ | DEF | MED | DEL
│    │               │Iniciales]│   │  │    Avatar Fase 1: Foto v1/Google o Iniciales
│    │ [🛡️] #10      └──────────┘   │  │  ← Escudo SVG + Dorsal (o [AGENTE LIBRE])
│    │                              │  │
│    │            NICO              │  │  ← Apodo: Barlow Condensed 800 28px
│    │      Atlético El Vagón       │  │
│    │──────────────────────────────│  │
│    │   PJ   │  VIC  │ ★FIG │ RACHA│  │  ← Barlow Cond. 600 11px #9AA39E
│    │   14   │   9   │   3  │  🔥6 │  │  ← Barlow Cond. 800 24px tabular-nums
│    └──────────────────────────────┘  │
│                                      │
│    Marco: [★ Fundador]  [Debut]      │  ← (Si aún tiene 0 PJ y quedan cupos <100:
│                                      │     "Quedan XX cartas Fundador en El Vagón")
│ ┌──────────────────────────────────┐ │  ← CTA Primario h-12 · #22E568 / #07130C
│ │     Compartir en WhatsApp/IG     │ │    Exporta PNG 9:16 (1080x1920)
│ └──────────────────────────────────┘ │
│       ✏️ Editar apodo o puesto       │
└──────────────────────────────────────┘
```

#### Reglas Visuales y Transaccionales de `Tu Carta` (`7A`)

1. **Avatar sin complejidad extra en Fase 1:** Reutiliza la foto de perfil si ya existe en TurnoGol v1; si no está construida, **acotar Fase 1 exclusivamente a `Foto de Google` o `Iniciales` tipográficas Dark Stadium** (no construir uploader ni cropper de archivos en Fase 1).
2. **Pertenencia y 4 métricas reales (`tabular-nums`):**
   - Muestra Escudo SVG + `#Dorsal` solo si integra un `Club Oficial` (`OFFICIAL_ACTIVE` o `OFFICIAL_INACTIVE`); caso contrario muestra **`AGENTE LIBRE`**.
   - `PJ` (partidos en canchas TurnoGol verificadas: Club + Fijos + Sueltos), `VIC` (victorias verificadas), `FIG` (veces Figura verificada) y `RACHA` (semanas ISO consecutivas con `>= 1 PJ` verificado).
3. **Asignación exacta sin huecos del Marco `Fundador` (`#001` a `#100` en El Vagón):**
   - **Prohibido usar `SEQUENCE` de Postgres** (deja saltos ante rollbacks).
   - Dentro de la transacción que acredita el `1° PJ` verificado de un jugador en el complejo piloto, bloquear la fila contadora del complejo (`SELECT issued_founder_count FROM venue_pilot_counters WHERE venue_id = $1 FOR UPDATE`): si `issued_founder_count < 100` y el usuario aún no posee registro, incrementar `issued_founder_count + 1` e insertar `founderNumber` (`1..100` consecutivo exacto).
4. **Canvas `9:16` (`1080 × 1920 px`) de `Tu Carta`:**
   - Respeta Story Safe Zones (`180px` sup / `220px` inf), muestra `Tu Carta` a gran escala en el centro, pill `● EL VAGÓN` si tiene `>= 1 PJ` en el complejo y firma `RIVAL · TurnoGol` · `turnogol.app`. Cero datos sensibles. Dispara `navigator.share({ files: [pngFile] })` + fallback descarga.

---

### Pantalla `7B` — Cuenta, Privacidad (Ley 25.326) y Moderación v1

- **Ruta:** `/perfil/cuenta`
- **1. Cuenta y WhatsApp OTP:** Email de cuenta TurnoGol, verificación de celular por código OTP vía bot de WhatsApp de TurnoGol (`phoneVerifiedAt`), y switch de recordatorios de post-partido por email.
- **2. Privacidad y Derechos ARCO (Ley 25.326):**
  - **Perfil privado por defecto** en Fase 1 (sin URLs públicas de perfil ni rankings abiertos).
  - **Toggle `Mostrar mi división y PJ al postularme en búsquedas` (`shareStatsOnSearchApply`, default `true`):** Si el jugador lo apaga, **igual puede postularse normalmente en `"Se busca hoy"` (`2C`)**, pero su tarjeta en la bandeja del organizador muestra **únicamente `Nombre + Puesto`** (ocultando su división y `PJ`).
  - **`Descargar mis datos (JSON)`:** Exportación directa de datos personales y registros deportivos (Art. 14 Ley 25.326).
  - **`Eliminar mi perfil de RIVAL` (Supresión segura + Anti-abuso):**
    1. **Independencia comercial:** Conserva intactas las reservas comerciales activas/futuras del usuario en TurnoGol.
    2. **Confirmación explícita obligatoria:** Modal claro advirtiendo que perderá de forma irreversible sus métricas (`PJ/VIC/FIG/RACHA`) y su carta numerada **`Fundador`** (el número no se reasigna).
    3. **Anonimización sin romper historiales ajenos:** Da de baja membresías activas (`left_at = now()`, ejecutando herencia de `CAPTAIN` o `ADMIN`), borra apodo/respuestas deportivas y anonimiza su referencia en actas cerradas históricas como `'Jugador dado de baja'`.
    4. **Persistencia anti-abuso en cuenta base TurnoGol:** Los timestamps de enfriamiento vigentes (**`transferCooldownUntil` 7d** y **`founderCooldownUntil` 30d**) y los **bloqueos/reportes de moderación activos** se conservan asociados al `accountId` base de TurnoGol para impedir que alguien borre y recree su perfil deportivo para eludir sanciones o bloqueos de pases.
  - **Pie reglamentario Ley 25.326 / AAIP:** Texto legal estándar sobre ejercicio gratuito del derecho de acceso y órgano de control (Agencia de Acceso a la Información Pública).
- **3. Moderación y Convivencia (v1):**
  - Lista privada de **`Usuarios bloqueados`** con opción `Desbloquear` (el bloqueo mutuo oculta avisos y postulaciones en `2C`).
  - Modal **`Reportar comportamiento`** con **5 motivos cerrados** (`AGGRESSION`, `NO_SHOW_SEARCH`, `OFFENSIVE_NAME`, `WHATSAPP_SPAM`, `UNDERAGE_SUSPECTED`) + check `[✓] Bloquear usuario` y **cero campo de texto libre**.

#### Contrato Técnico (`Blueprint 7`)

```ts
type MyProfileResponse = {
  userId: string
  displayName: string
  avatarMode: 'TURNO_V1_OR_GOOGLE' | 'INITIALS'
  avatarUrl?: string | null
  position: 'ARQ' | 'DEF' | 'MED' | 'DEL'
  division: 'AMATEUR' | 'PRIMERA_D' | 'PRIMERA_C' | 'B_METRO' | 'NACIONAL' | 'PRIMERA'
  isDivisionProvisional: boolean
  onboardingCompleted: boolean
  clubBadge: {
    clubId: string
    name: string
    jerseyNumber: number
    visual: ClubVisualIdentity
  } | null
  stats: { pj: number; vic: number; fig: number; streakWeeks: number }
  frame: {
    active: 'DEBUT' | 'FOUNDER'
    founderNumber?: number | null // 1..100 consecutivo asignado con SELECT ... FOR UPDATE
    remainingFounderSpotsInPilot?: number
  }
  account: {
    email: string
    maskedWhatsapp?: string | null
    isWhatsappVerified: boolean
    postMatchEmailReminders: boolean
    shareStatsOnSearchApply: boolean // false => en 2C muestra solo Nombre + Puesto
  }
}

// POST /api/rival/moderation/report  (5 motivos cerrados, prohibido texto libre)
type CreateReportInput = {
  targetUserId: string
  contextMatchCode?: string
  reason:
    'AGGRESSION' | 'NO_SHOW_SEARCH' | 'OFFENSIVE_NAME' | 'WHATSAPP_SPAM' | 'UNDERAGE_SUSPECTED'
  alsoBlockUser: boolean
}
```

---

## 8. Backlog Futuro (Fuera de Fase 1 — Documentado, NO Implementar Ahora)

Las siguientes funcionalidades quedan explícitamente **excluidas del alcance de código de Fase 1** para concentrar el lanzamiento piloto en **El Vagón**:

1. **Puente Comercial "Solicitar turno fijo" (Tarjeta del Complejo):**
   - Permitir que un jugador/organizador solicite un abono o turno fijo semanal desde la ficha del complejo en TurnoGol enviando sus datos de contacto junto con su respaldo de actividad verificada (partidos cumplidos en TurnoGol/RIVAL) para generar confianza inmediata en el dueño del complejo.
2. **Fase 2 (Activable al contar con 2–3 Clubes Oficiales activos en El Vagón):**
   - **`La Corona` del complejo:** Dueño actual en el complejo, contador de defensas exitosas, desafío directo por WhatsApp y regla de vacancia automática a los **30 días** sin defenderla.
   - **Página Estadio del complejo**, **Leyenda de la cancha**, **sticker QR físico en puerta** y **`La Tapa`** (crónica breve generada por IA sobre partidos oficiales verificados sin nombrar personas individuales).
3. **Fase 3 — Rankings, Zonas, Torneos y Perfiles Públicos (8+ clubes / 3+ complejos — Condicionada a Revisión Legal Ley 25.326):**
   - Rankings individuales públicos, tabla y Diario de la Zona, ascensos/temporadas zonales, Torneos, perfiles públicos de jugadores y clubes, Rival ideal, competencia _"Complejo de la zona"_, Prode, Gala, Versus público y fotos públicas de plantel.
   - **Condición obligatoria:** Revisión y aprobación legal previa bajo **Ley 25.326** (con consentimiento opt-in expreso) antes de habilitar cualquier exposición pública de perfiles, rankings, divisiones, Figura pública, fotos de plantel o concursos.
