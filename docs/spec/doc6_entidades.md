# DOC 6 — Glosario de Entidades + State Machines
## TurnoGol: El Diccionario del Sistema

> **Propósito**: Definir qué es cada objeto de negocio antes de pensar en tablas de base de datos.
> Si modelás la DB sin esto, terminás modelando malentendidos.
> De este documento sale el schema de DB casi directamente.

> [!NOTE]
> **Atributo propio vs. derivado**: un atributo propio se almacena en DB.
> Un atributo derivado se calcula en runtime y NUNCA se guarda en DB
> (porque si cambia la lógica de cálculo, tenés datos inconsistentes históricos imposibles de corregir).

> [!IMPORTANT]
> **Scope v1**: Este documento NO incluye entidades fuera de scope v1:
> - ~~OpenMatch / MatchParticipant~~ → v1.5 (partidos abiertos)
> - ~~Canchas transformables~~ (parent_court_id) → v1.5
> - ~~Cobro automático de abonados~~ (mp_subscription_id en Abonado) → v1.5
>
> **Ortografía canónica**: se usa `canceled` (americano, una L) en todos los ENUMs.

---

## ENTIDAD 1: Tenant (Complejo Deportivo)

### Definición
Un Tenant es una organización que usa TurnoGol para gestionar su complejo.
En este contexto: un complejo de fútbol. Un Tenant tiene su propia configuración, sus propias canchas, sus propios clientes y sus propios datos — completamente aislados de otros Tenants.

### Atributos propios
```
id                UUID          PK
slug              string        Único. URL amigable: "complejo-san-martin" → turnogol.app/complejo-san-martin
name              string        Nombre del complejo
description       text          Descripción pública
logo_url          string?       URL de la foto del logo (en storage)
cover_url         string?       URL de la foto de portada
address           string        Dirección física
city              string        Ciudad
province          string        Provincia
latitude          decimal?      Para el mapa
longitude         decimal?      Para el mapa
phone             string        Teléfono de contacto
whatsapp          string?       Número de WA del complejo (para mostrar en la página pública)
email             string        Email de contacto
timezone          string        DEFAULT 'America/Argentina/Buenos_Aires'
opening_hours     JSONB         { "mon": {"open": "08:00", "close": "23:00"}, ... }
closed_dates      date[]        Fechas cerradas (feriados, vacaciones) — gestión manual del admin
closes_next_day   boolean       DEFAULT false. Día operativo: ver nota en ENTIDAD 2
status            enum          ver state machine (8 estados, def. en Doc 4)
trial_ends_at     timestamp?    Solo si status = 'trialing'
trial_warning_days_sent integer? Umbral (días) del último aviso de fin de prueba enviado. NULL = ninguno (migr. 068)
settings          JSONB         Configuraciones generales (ver desglose abajo)
feature_overrides JSONB         Override de feature flags por tenant (ADR-010). DEFAULT '{}'
amenities         JSONB         Servicios del complejo para filtros públicos (duchas, wifi, etc.). DEFAULT '{}'
from_price_cents  integer?      "Desde $X" denormalizado (MIN de precios de canchas online). Mantenido por trigger
court_surfaces    string[]      Superficies distintas de las canchas online, denormalizado. Mantenido por trigger
court_formats     integer[]     Formatos de Fútbol distintos de las canchas online, denormalizado. Mantenido por trigger
mp_access_token   string        Credencial OAuth de MP del complejo (encriptado at-rest)
mp_refresh_token  string        Token de refresh OAuth MP (encriptado at-rest)
mp_user_id        string?       ID del usuario MP del complejo. UNIQUE parcial: una cuenta MP cobra para un solo complejo (migr. 069)
mp_nickname       string?       Nombre visible de la cuenta MP conectada (migr. 069)
mp_public_key     string?       Public key MP del complejo
mp_connected_at   timestamp?    Cuándo conectó su cuenta MP
scheduled_deletion_at timestamp? 90 días post-churn (data retention)
created_at        timestamp     UTC
updated_at        timestamp     UTC
```

**Desglose del campo `settings` (JSONB):**
```json
{
  "requires_deposit": true,
  "deposit_percentage": 30,
  "cancellation_policy": {
    "hours_before": 12,
    "penalty_type": "deposit",
    "penalty_amount": null
  },
  "accepts_cash": true,
  "accepts_transfer": true,
  "accepts_mercadopago": true,
  "allow_online_booking": true,
  "booking_advance_days": 6,
  "auto_complete_minutes": 30
}
```

### Atributos derivados (NO guardar en DB, calcular)
- `is_open_now` = evaluar `opening_hours` + `closed_dates` contra la hora actual
- `online_courts_count` = COUNT de canchas con status='online'
- `this_month_revenue` = SUM de pagos del mes actual

### State Machine del Tenant

> [!IMPORTANT]
> **8 estados canónicos.** Definición autoritativa en Doc 4 §2. Aquí solo el resumen.

```
TRIALING → ACTIVE → PAST_DUE → SUSPENDED → BLOCKED → CHURNED → DELETED
              ↑                                          ↑
          CANCELED ──── (fin período) ───────────────────┘

En cualquier momento antes de CHURNED: [Paga] → ACTIVE
```

| Estado | Acceso admin | Acceso jugador |
|---|---|---|
| `trialing` | Completo | Completo |
| `active` | Completo | Completo |
| `past_due` | Completo (7 días) | Completo |
| `suspended` | Solo lectura | Puede ver reservas (no crear) |
| `blocked` | Sin acceso | Sin acceso |
| `canceled` | Completo hasta fin período | Completo hasta fin período |
| `churned` | Sin acceso | Sin acceso |
| `deleted` | N/A | N/A |

---

## ENTIDAD 2: Court (Cancha)

### Definición
Una cancha es un espacio físico del complejo donde se juega. Tiene horarios de disponibilidad y precios por franja.

### Atributos propios
```
id                UUID          PK
tenant_id         UUID          FK → tenants
name              string        "Cancha 1", "Cancha Norte", etc.
description       string?       Info adicional (grass sintética, con techo, etc.)
surface_type      enum          'synthetic_grass' | 'natural_grass' | 'cement' | 'tile'
format            integer       Formato de Fútbol (4, 5, 6, 7, 8, 9, 10, 11)
is_covered        boolean       Cancha techada o descubierta
has_lighting      boolean       Cancha con iluminación
capacity          integer       Cantidad de jugadores (ej: format * 2)
photos            string[]      URLs de fotos (en storage)
status            enum          ver state machine (3 estados)
pricing           JSONB         Precios por franja horaria (ver desglose)
created_at        timestamp     UTC
updated_at        timestamp     UTC
```

**Desglose del campo `pricing` (JSONB) — Reglas de puntos de corte flexibles:**
```json
{
  "rules": [
    { "days": ["mon","tue","wed","thu"], "from": "08:00", "to": "18:00", "price": 800000 },
    { "days": ["mon","tue","wed","thu"], "from": "18:00", "to": "23:00", "price": 1200000 },
    { "days": ["fri","sat","sun"],       "from": "08:00", "to": "23:00", "price": 1500000 }
  ]
}
```

> [!NOTE]
> **Reglas de precio**: El admin define franjas ilimitadas con puntos de corte horarios.
> Cada regla especifica días de la semana (`mon`..`sun`), rango horario (`from`/`to` en HH:MM), y precio base en centavos de ARS.
> Los días usan claves `mon|tue|wed|thu|fri|sat|sun` (consistentes con `opening_hours` del Tenant y con `week-days.ts`).
> Validación: Zod schema en `court.schema.ts` (mínimo 1 regla, formato HH:MM, precio positivo).

> [!NOTE]
> **Horarios que cruzan medianoche (día operativo)**: si un complejo abre de 08:00 a 02:00 del
> día siguiente, se usa la convención de "día operativo", habilitada por el flag explícito
> `tenants.closes_next_day = true`. El `opening_hours` del Tenant define el cierre como
> `"close": "02:00"`; con el flag prendido, un día cuyo `close <= open` se interpreta como la
> madrugada del día calendario siguiente (sin el flag, ese cierre es inválido → cero slots).
> Un global flag basta para horarios mixtos: un día con `close > open` (ej. `23:00`) queda
> same-day aunque el flag esté prendido.
>
> Consecuencias de almacenamiento:
> - **`bookings.date` = día OPERATIVO, no calendario**. Un turno a la 01:00 del martes calendario
>   que pertenece al lunes operativo se guarda con `date = lunes`. Así `daily_cash_closes.date`,
>   caja y reportes agrupan toda la noche junta.
> - El slot 23:00→00:00 se almacena como `time_start='23:00'`, `time_end='24:00'`. Postgres acepta
>   `'24:00'` como TIME válido y `'24:00' > '23:00'`, así que pasa `chk_time_valid`. Los slots
>   post-medianoche (00:00→01:00, 01:00→02:00) usan horas de pared normales.
> - La grilla del admin renderiza las madrugadas DESPUÉS de las 23:00 (al final), no al principio.

### Atributos derivados (NO guardar en DB)
- `price_for(datetime)` = evalúa `pricing` contra el horario para retornar el precio correcto
- `is_available_for(date, time_start, time_end)` = consulta si tiene conflictos en ese rango

### State Machine de la Cancha

```
ONLINE ⇄ OFFLINE
(El admin puede pasar una cancha a OFFLINE por mantenimiento,
feriado o cierre permanente. OFFLINE no acepta reservas nuevas.)
```

| Estado | Descripción | Puede recibir reservas |
|---|---|---|
| `online` | Funcionando normalmente, visible en app | ✅ Sí |
| `offline` | Desactivada (mantenimiento, cierre temporal o permanente) | ❌ No (las existentes se mantienen) |

### Invariantes de la Cancha

1. **Una cancha `OFFLINE` no puede recibir reservas nuevas** (pero las reservas existentes se mantienen hasta que el admin las gestione).
2. **Al poner offline una cancha con reservas futuras**: Warning al admin: "Hay {N} reservas futuras que se cancelarán."
3. **Las `pricing.rules` deben cubrir todos los horarios del complejo** (validación al guardar).

---

## ENTIDAD 3: Booking (Reserva)

### Definición
Una reserva es la asignación exclusiva de una cancha a un grupo en un horario específico.
Es la entidad central del sistema — todo gira alrededor de ella.

### Atributos propios
```
id                UUID          PK
tenant_id         UUID          FK → tenants (RLS)
court_id          UUID          FK → courts
player_id         UUID?         FK → players. Null si es un bloqueo o reserva sin jugador registrado
abonado_id        UUID?         FK → abonados. Populated si esta reserva viene de un turno fijo
tournament_id     UUID?         FK → tournaments. Populated si son horas de un torneo (migr. 062)
created_by_staff  UUID?         FK → staff_users. Quién la creó si fue manual
date              date          Fecha de la reserva (en timezone del complejo)
time_start        time          Hora de inicio
time_end          time          Hora de fin
starts_at         timestamp     Instante físico absoluto UTC (migr. 040/041). Fuente única para lógica fuerte
ends_at           timestamp     Instante físico absoluto UTC (migr. 040/041)
type              enum          'spontaneous' | 'fixed' | 'block' | 'tournament'
status            enum          ver state machine
price_snapshot    integer       Precio en centavos ARS al momento de crear la reserva (inmutable)
deposit_amount    integer       Monto de seña cobrada en centavos (0 si no se exigió seña)
deposit_status    enum          'not_required' | 'pending' | 'paid' | 'refunded' | 'captured'
payment_method    enum?         'mercadopago' | 'cash' | 'transfer' | 'other'
payment_id        UUID?         FK → payments (el cobro de la seña, si es MP)
notes_internal    text?         Notas visibles solo para el staff
notes_player      text?         Notas visibles para el jugador
guest_name        text?         Nombre del jugador si player_id IS NULL (reserva manual sin registrar)
guest_phone       text?         Teléfono del jugador si player_id IS NULL
canceled_reason   text?         Motivo de cancelación (si aplica). Cancelación admin (cambio #3): prefijado con el tipo, p.ej. "Cancelado por el complejo: {motivo}" / "Cancelado a pedido del jugador: {motivo}"
canceled_by       enum?         'player' | 'admin' | 'system' (quién ejecutó la acción; el TIPO complejo/jugador va en canceled_reason + audit metadata)
canceled_at       timestamp?    Cuándo se canceló
completed_by_staff UUID?        FK → staff_users. Quién marcó completed manualmente, si fue el staff (migr. 047)
created_at        timestamp     UTC
updated_at        timestamp     UTC
```

> **Cancelación por admin — tipo decide el reembolso (cambio #3)**: el admin indica
> primero *quién* cancela. "El complejo" reembolsa siempre; "el jugador" aplica la
> política horaria. El AuditLog `booking.canceled_by_admin` guarda
> `metadata = { reason, cancellationType: 'complejo'|'jugador', inPolicy, shouldRefund, depositStatus }`.
> No hay columna nueva: el tipo se persiste en `canceled_reason` (prefijo) y en el audit. Ver Doc 7, Flujo 4C.

### Atributos derivados (NO guardar en DB)
- `duration_minutes` = EXTRACT minutos entre `time_end` y `time_start`
- `is_past` = `date + time_end < NOW()`
- `is_cancellable_without_penalty` = evalúa política del complejo vs tiempo restante
- `effective_price` = `price_snapshot` (siempre el del momento de creación)

#### Cobros de turno (cambio #8 — atributos derivados, NO en DB)
La seña no es el único cobro: el resto se cobra en el mostrador. Estos valores se
calculan a demanda (no se materializan), sumando seña + CashFlows del booking:
- `deposit_counted` = `deposit_amount` si `deposit_status ∈ {paid, captured}`, si no `0`
  (la seña reembolsada o no exigida no cuenta como dinero cobrado)
- `charges_total` = Σ `cash_flows.amount` donde `type='income'` y `booking_id` = esta reserva
- `amount_paid` = `deposit_counted` + `charges_total`
- `amount_pending` = `max(0, price_snapshot − amount_paid)`

> Los cobros de mostrador son CashFlows `income`/`booking` con `booking_id` (no entidades
> nuevas). La seña se trackea aparte en `deposit_amount`/`payments`, por eso `charges_total`
> NO incluye la seña: sumarlos no duplica. Ver Doc 7, Flujos 2/3.

### Relaciones
- Pertenece a: 1 Tenant
- Pertenece a: 1 Court
- Puede tener: 1 Player (el responsable)
- Puede pertenecer a: 1 Abonado (si es turno fijo)
- Puede tener: 1 Payment (la seña)
- Genera: N AuditLog entries

### State Machine de la Reserva (EL MÁS CRÍTICO DEL SISTEMA)

```
                            PENDING_PAYMENT
                            /      |      \
              pago OK    /         |       \ timeout (6min)
                        /   sin seña required \ 
                       ▼          ▼             ▼
                  CONFIRMED    CONFIRMED      EXPIRED
                    /    \
   cancela a tiempo/      \cancela tarde
                  /        \
                 ▼          ▼
    CANCELED_REFUNDED   CANCELED_NO_REFUND
                  \          /
                   ▼        ▼
               (slot liberado)
                    |
            (llega la hora)  
               /          \
     player    /            \  no show
     presente /              \
             ▼                ▼
         COMPLETED          NO_SHOW
```

**Transiciones válidas detalladas:**

| Desde | Hacia | Trigger | Efecto secundario |
|---|---|---|---|
| `pending_payment` | `confirmed` | Pago de seña procesado por MP | Email confirmación al jugador |
| `pending_payment` | `confirmed` | Sin seña: `requires_deposit=false` o reserva manual sin seña (NO existe "depósito 0%": el porcentaje válido es 10-100; "sin seña" es el toggle OFF) | Email confirmación |
| `pending_payment` | `expired` | Timeout 6 min sin pago | Slot liberado |
| `pending_payment` | `expired` | Admin fuerza expiración manualmente | Slot liberado, email al jugador |
| `confirmed` | `canceled_refunded` | Jugador cancela dentro del plazo de la política | Refund de seña vía MP, email confirmación. Si seña efectivo: "Contactá al complejo" |
| `confirmed` | `canceled_no_refund` | Jugador cancela fuera del plazo | Sin reembolso, deposit_status → 'captured', email con info |
| `confirmed` | `canceled_no_refund` | Admin cancela con cargo | Sin reembolso |
| `confirmed` | `canceled_refunded` | Admin cancela sin cargo | Reembolso si había seña, email disculpa |
| `confirmed` | `completed` | Auto-complete: 30 min después de `time_end` si nadie marcó (job cada 30 min) | Ninguno (caja no se mueve automáticamente) |
| `confirmed` | `no_show` | Admin marca "No vino" (ya pasó `time_end`) | Softban por reincidencia (cambio #5, revisado 2026-07-11): captura la seña (`deposit_status='captured'`, único costo real) y registra la ausencia en `player_tenant_relationships.noshow_count` + `last_no_show_at`. La 2da ausencia dentro de `NO_SHOW_STRIKE_WINDOW_DAYS` (90 días) dispara un bloqueo de `NO_SHOW_SOFTBAN_DAYS` (14 días) para reservar online, vía una fila en `tenant_player_bans`. Lógica en `handleNoShow` (`booking.cancellation.ts`) → `applyNoShowStrike` (`ptr.service.ts`). |
| `completed` | — | — | Estado final inmutable |
| `expired` | — | — | Estado final |
| `no_show` | `completed` | Admin corrige "No vino" marcado por error, dentro de la ventana de corrección de 24h | Limpia el strike: decrementa `noshow_count`, recalcula `last_no_show_at` desde las ausencias que sigan vigentes y **levanta la fila de softban** en `tenant_player_bans` si fue auto-creada por ese strike (un ban manual del complejo nunca se toca). La seña ya capturada NO se auto-reembolsa (se resuelve entre jugador y complejo). Lógica en `handleNoShowRevert` (`booking.cancellation.ts`) → `revertNoShow` (`booking.service.ts`) + `revertNoShowStrike` (`ptr.service.ts`); trigger de la migración 060. (Decisión de auditoría 2026-07-21, implementada 2026-07-24) |
| `no_show` | — | — | Estado final pasadas las 24h (salvo la corrección de la fila anterior) |

> [!NOTE]
> **Estados terminales**: `completed`, `no_show` y `expired` son finales con una excepción:
> la **corrección de asistencia** entre `completed` y `no_show` está **permitida dentro de las 24 horas**
> posteriores al auto-complete, en ambos sentidos (`completed → no_show` y `no_show → completed`,
> habilitada por trigger `enforce_booking_invariants_fn` — migración 030 en un sentido, 060 en el
> otro). La reversa `no_show → completed` (no-show marcado por error) limpia el strike y levanta el
> softban auto-creado por ese strike; la seña ya capturada NO se auto-reembolsa (Decisión de
> auditoría 2026-07-21, implementada 2026-07-24).
> Pasadas las 24h, `completed` y `no_show` son inmutables. `expired` es siempre inmutable.
> Cualquier ajuste contable posterior al cierre de caja se registra como un `CashFlow` `adjustment` NUEVO.

### Invariantes de la Reserva

1. **No pueden existir dos reservas en estado `confirmed` o `pending_payment` en la misma cancha con overlap de horario** (DB constraint de exclusión con `btree_gist`).
2. **`price_snapshot` nunca se modifica después de la creación**.
3. **Una reserva en estado `no_show` es inmutable pasadas las 24h** de la marca; dentro de esa ventana de corrección el admin puede revertirla a `completed` (no-show marcado por error), lo que limpia el strike y levanta el softban auto-creado (Decisión de auditoría 2026-07-21, implementada 2026-07-24; ver la nota de estados terminales).
4. **`time_end` debe ser mayor a `time_start`** (`chk_time_valid`, validación obligatoria). El slot que termina en la medianoche calendario se guarda con `time_end='24:00'` — un TIME válido y `> '23:00'`, por lo que satisface el constraint (no se usa `'00:00'`, que lo violaría). Día operativo: ver la nota de "Horarios que cruzan medianoche".
5. **`date` debe ser mayor o igual a hoy** al crear (se admiten reservas retroactivas del mismo día operativo).

### Tipos de booking

| Type | Descripción | player_id | abonado_id |
|---|---|---|---|
| `spontaneous` | Reserva normal (online o manual) | Requerido si online, opcional si manual | NULL |
| `fixed` | Instancia de turno fijo | Opcional (puede ser el contacto del abonado) | Requerido |
| `block` | Bloqueo de horario (evento privado, feriado, mantenimiento) | NULL | NULL |
| `tournament` | Horas que posee un torneo (módulo Torneos, migr. 062). `price_snapshot=0`, tiene `tournament_id` | NULL | NULL |

### CHECK constraints recomendados
```sql
CHECK (type = 'block' OR player_id IS NOT NULL OR created_by_staff IS NOT NULL)
CHECK (type != 'fixed' OR abonado_id IS NOT NULL)
```

---

## ENTIDAD 4: Abonado (Turno Fijo Recurrente)

### Definición
Un Abonado es un acuerdo entre el complejo y un grupo de jugadores para ocupar la misma cancha, el mismo día de la semana y el mismo horario, de forma recurrente. El Abonado genera automáticamente instancias de Booking semana a semana.

> [!IMPORTANT]
> **En v1, el pago del abonado es 100% manual.** El complejo cobra al jugador cuando va a jugar
> (efectivo, transferencia, o como arreglen). TurnoGol no interviene en el cobro del turno fijo
> ni lleva saldo a favor del abonado (sistema de crédito modelo ATC evaluado y descartado para
> fútbol, 2026-07-10 — ver `docs/planning/cambios-reglas-negocio.md` cambio #4).

### Atributos propios
```
id                UUID          PK
tenant_id         UUID          FK → tenants
court_id          UUID          FK → courts
player_id         UUID?         FK → players (el responsable del grupo, si está registrado)
contact_name      string        Nombre del contacto (puede no ser jugador registrado)
contact_phone     string        Teléfono del responsable del abono
day_of_week       integer       0=Domingo, 1=Lunes, ..., 6=Sábado
time_start        time          Hora de inicio semanal
time_end          time          Hora de fin semanal
price_per_session integer       Precio por sesión en centavos (puede diferir del precio de lista)
starts_on         date          Primera fecha del turno fijo
ends_on           date?         Última fecha (null = indefinido)
status            enum          'active' | 'paused' | 'canceled'
payment_method    enum          'cash' | 'transfer' (default: 'cash')
notes             text?         Notas internas del staff
created_at        timestamp     UTC
updated_at        timestamp     UTC
```

### Relación con Booking

```
Abonado (la regla)
    │
    │ genera semana a semana
    ▼
Booking (cada instancia)
  booking.abonado_id = abonado.id
  booking.type = 'fixed'
  booking.status comienza en 'confirmed' (sin seña, el abono implica compromiso)
```

**¿Cuándo se generan las instancias?**
- Al crear el Abonado: se generan slots para las próximas 8 semanas
- Job semanal: verifica si quedan menos de 4 semanas generadas → genera 4 más
- Esto evita tener que generarlas para toda la vida del abono desde el día 1

### State Machine del Abonado

```
ACTIVE ──── admin pausa ──── PAUSED
  │              ▲               │
  │              └── admin reactiva
  │                              │
  └──── admin cancela ──── CANCELED
                                 │
PAUSED ──── admin cancela ────── ┘
```

| Estado | Descripción | Genera instancias |
|---|---|---|
| `active` | Turno fijo activo, genera bookings semanales | ✅ Sí |
| `paused` | Temporalmente pausado, instancias futuras eliminadas | ❌ No |
| `canceled` | Cancelado definitivamente | ❌ No |

### Invariantes del Abonado

1. **No puede existir un Abonado activo en la misma cancha + día + horario con overlap**.
2. **Si se pausa el abono, las instancias de booking futuras se eliminan** (el slot queda libre).
3. **Si se cancela, las instancias futuras se eliminan** (las pasadas permanecen en historial).
4. **El `price_per_session` puede diferir del precio de lista** — es un precio acordado privadamente.

> **Sin saldo a favor**: el abonado NO lleva `credit_balance` ni precio mensual — el sistema de
> crédito estilo ATC (carga de saldo + "Mantener saldo") fue evaluado y **eliminado** (2026-07-10,
> ver `docs/planning/cambios-reglas-negocio.md` cambio #4). La deuda de dinero por no-show
> (`player_tenant_relationships.balance`, cambio #5 original) **también fue revertida** (2026-07-11,
> migr. 044): hoy el no-show es un softban por reincidencia, sin deuda (ver ENTIDAD 6).

---

## ENTIDAD 5: Player (Jugador)

### Definición
Un jugador es un usuario del B2C de TurnoGol. Es **cross-tenant**: puede reservar en múltiples complejos con una sola cuenta. No pertenece a ningún Tenant específico.

### Atributos propios
```
id                UUID          PK
email             string        Único. Usado para autenticación (magic link)
phone             string?       Teléfono (opcional en el registro)
phone_hint8       string?       Últimos 8 dígitos de phone, GENERATED ALWAYS ... STORED (migr. 075). Solo lectura, para que el JOIN de sugerencia de /jugadores use índice bajo RLS
first_name        string
last_name         string
avatar_url        string?
preferred_area    string?       Ciudad/zona preferida
notify_email      boolean       DEFAULT true. Preferencia para emails opcionales (recordatorios); los transaccionales se envían siempre (migr. 024)
notify_push       boolean       DEFAULT true. Preferencia para Web Push al jugador (pipeline aún pendiente, migr. 024)
status            enum          'active' | 'banned' | 'anonymized'
agreed_to_terms_at timestamp?   Timestamp de aceptación de TyC y declaración jurada +18 (ADR-012)
terms_version     string?       Versión de TyC aceptada (ej: '2026-04')
ban_reason        string?       Motivo del ban global (si status='banned') o 'LEY_25326_DATA_DELETION' (si status='anonymized')
ban_until         timestamp?    Fecha de expiración del ban global (NULL = permanente)
created_at        timestamp     UTC
last_login_at     timestamp?    UTC
```

> [!NOTE]
> **`agreed_to_terms_at` y `terms_version`**: NO son NULL para Players que se registran solos
> (aceptan TyC en el registro). Pueden ser NULL para Players creados por admin (reserva manual).
> **`status`**: `banned` = ban global del sistema (solo el sistema lo setea, no un admin de complejo).
> `anonymized` = eliminación ARCO Ley 25.326. Bans per-tenant usan `tenant_player_bans`.

### Atributos derivados
- `full_name` = `first_name + ' ' + last_name`
- `total_bookings` = COUNT de reservas completadas en todos los complejos
- `no_show_rate` = no_shows / total_bookings_pasadas

### Relaciones
- Puede tener: N Bookings en N Tenants distintos
- Tiene: N PlayerTenantRelationship (relaciones con complejos)

---

## ENTIDAD 6: PlayerTenantRelationship (Relación Jugador ↔ Complejo)

### Definición
Tabla intermedia que registra la relación entre un jugador cross-tenant y un complejo.
Se crea automáticamente la primera vez que un jugador hace una reserva en un complejo.

### Atributos propios
```
id                UUID          PK
player_id         UUID          FK → players
tenant_id         UUID          FK → tenants
status            enum          'active' | 'blocked'
first_seen_at     timestamp     Primera reserva en este complejo
bookings_count    integer       Total de reservas (actualizado por triggers)
noshow_count      integer       No-shows dentro de la ventana de reincidencia (escrito por applyNoShowStrike; se reinicia tras 90 días sin faltar)
last_no_show_at   timestamp?    Fecha del último no-show (para la ventana de reincidencia)
last_booking_at   timestamp?    Última reserva en este complejo
tags              player_tag[]  Etiquetas del complejo sobre esta persona (B12 / decisión v2 D3, migr. 074). ENUM cerrado de 5 valores, sin texto libre (Ley 25.326). `[]` nunca NULL
data_consent_at   timestamp     Consent de datos Ley 25.326 (set en primera reserva)
created_at        timestamp     UTC
```

> [!NOTE]
> `bookings_count` se actualiza por triggers en INSERT/UPDATE de bookings. `noshow_count` y
> `last_no_show_at` los escribe la app (`applyNoShowStrike`, `ptr.service.ts`) al marcar un no-show,
> NO un trigger: `noshow_count` cuenta las ausencias dentro de la ventana de reincidencia
> (`NO_SHOW_STRIKE_WINDOW_DAYS` = 90 días); la 1ra ausencia (o la 1ra tras 90 días sin faltar) solo
> se registra, y la 2da dentro de la ventana dispara un softban de `NO_SHOW_SOFTBAN_DAYS` = 14 días
> para reservar online, insertando una fila en `tenant_player_bans` (mismo gate que `checkPlayerBanned`
> ya lee — no hay deuda de dinero). La columna `balance` fue eliminada (migr. 044).
> `data_consent_at` es evidencia de consent por-complejo para Ley 25.326.

---

## ENTIDAD 7: StaffUser (Usuario del Sistema)

### Definición
Un StaffUser es la persona que administra un Tenant. Hay **2 roles** (Modelo ATC): `admin` (dueño, acceso total; único que conecta MP, edita precios, configuración general, factura y gestiona staff) y `manager` (encargado permisivo: Hoy, grilla/reservas/caja; sin reportes ni métricas, que son del dueño). El gating de acciones sensibles es por **rol** en la capa de aplicación (`requireAdminStaff` / `requireOperatorStaff`), **sin sistema de PIN**.

### Atributos propios
```
id                UUID          PK
email             string        Único. Autenticación staff: email + contraseña (ADR-013; ADR-002 magic link deprecado para staff)
first_name        string
last_name         string
phone             string?
status            enum          'active' | 'inactive'
created_at        timestamp
last_login_at     timestamp?
```

### Tabla de relación StaffUser ↔ Tenant

```
tenant_staff_members
├── id            UUID
├── tenant_id     UUID      FK → tenants
├── staff_user_id UUID      FK → staff_users
├── role          enum      'admin' | 'manager' (Modelo ATC, 2 roles; migr. 029 quitó 'read_only')
├── added_by      UUID      FK → staff_users (quién lo agregó)
├── created_at    timestamp
└── is_active     boolean
```

**Por qué mantener la tabla**: permite que un mismo email opere múltiples complejos (con rol potencialmente distinto en cada uno) y desacopla la identidad del usuario de su rol por complejo.

---

## ENTIDAD 8: Payment (Cobro)

### Definición
Representa una transacción financiera asociada a una reserva. Puede ser la seña, el pago completo, o un reembolso.

### Atributos propios
```
id                UUID          PK
tenant_id         UUID          FK → tenants (RLS)
booking_id        UUID?         FK → bookings (null si es pago de suscripción SaaS)
player_id         UUID?         FK → players
amount            integer       En centavos de ARS (evitar decimales)
currency          string        DEFAULT 'ARS'
type              enum          'deposit' | 'full_payment' | 'refund' | 'penalty'
method            enum          'cash' | 'transfer' | 'mercadopago' | 'other'
status            enum          'pending' | 'approved' | 'rejected' | 'refunded' | 'canceled'
mp_payment_id     string?       ID del pago en MercadoPago (para idempotencia)
mp_preference_id  string?       ID de la preferencia de pago generada
description       string?       Descripción del cobro
processed_at      timestamp?    Cuándo se procesó efectivamente
created_at        timestamp     UTC
```

### Invariantes del Payment

1. **Los pagos aprobados son inmutables**: no se editan, se crea un nuevo `Payment` de tipo `refund` si hay que devolver.
2. **`amount` siempre en centavos** para evitar errores de punto flotante (ej: $8.000 ARS = 800000 centavos).
3. **`mp_payment_id` es único** (constraint en DB). Garantiza idempotencia de webhooks.

---

## ENTIDAD 9: CashFlow (Movimiento de Caja)

### Definición
Representa un movimiento de caja del complejo: ingresos, ajustes y gastos.

### Atributos propios
```
id                UUID          PK
tenant_id         UUID          FK → tenants
type              enum          'income' | 'adjustment' | 'expense'   (migración 025)
category          enum          'booking' | 'product_sale' | 'other' | 'no_show_correction' | 'operating_expense' | 'merchandise' | 'salaries' | 'utilities' | 'maintenance' | 'other_expense' (025, 050) | 'tournament' (066)
amount            integer       En centavos de ARS
method            enum          'cash' | 'transfer' | 'mercadopago' | 'other'
description       string        Descripción del movimiento
booking_id        UUID?         FK → bookings (cobro de turno vinculado, cambio #8)
tournament_team_id UUID?        FK → tournament_teams (cobro de inscripción a torneo, migr. 066). Siempre junto con category='tournament'
registered_by     UUID          FK → staff_users
occurred_at       timestamp     Cuándo ocurrió el movimiento
client_idempotency_key text?    UUID v4 del cliente. Evita duplicados por doble-submit o reintento de red (Fix #55, migr. 023)
created_at        timestamp     UTC
```

> [!NOTE]
> **Combinaciones type/category válidas** (CHECK `chk_cashflow_type_category`):
> `income` → `booking` | `product_sale` | `other` | `tournament`;
> `adjustment` → `other` | `no_show_correction`;
> `expense` → `operating_expense` (legacy) | `merchandise` | `salaries` | `utilities` | `maintenance` | `other_expense` (025, 050, 066).
> `chk_cashflow_tournament_team` ata `category='tournament'` ⟺ `tournament_team_id IS NOT NULL` (bidireccional).

### Atributos derivados
- `daily_balance(date)` = SUM(income) + SUM(adjustment) para ese día
- `monthly_summary(month)` = agrupado por categoría

---

## ENTIDAD 10: DailyCashClose (Cierre de Caja Diario)

### Definición
Registro de cierre de caja al final de cada día operativo. Es inmutable una vez cerrado.

### Atributos propios
```
id                UUID          PK
tenant_id         UUID          FK → tenants
date              date          Fecha del cierre (día operativo)
total_income      integer       Suma de ingresos del día en centavos
total_adjustments integer       Suma de ajustes compensatorios del día en centavos
total_expense     integer       Suma de gastos del día en centavos (migr. 025)
balance           integer       total_income + total_adjustments
declared_cash     integer?      Efectivo contado en mano (si el admin lo declara)
opening_cash      integer?      Fondo inicial declarado al abrir el día (migr. 049). NULL = cierre legacy anterior a la apertura de caja
expected_cash     integer?      opening_cash + neto de cash_flows en efectivo del día (migr. 049)
diff_amount       integer?      declared_cash − expected_cash (semántica nueva, migr. 049) o balance − declared_cash (semántica legacy, expected_cash NULL). NUNCA se reinterpreta un valor viejo con la fórmula nueva
note              text?         Observaciones del cierre
closed_by         UUID          FK → staff_users
closed_at         timestamp     Momento del cierre
created_at        timestamp     UTC
```

### Invariantes
1. **Un cierre de caja es inmutable**. Correcciones posteriores generan CashFlows de `adjustment`.
2. **Solo puede haber un cierre por tenant por fecha.**

---

## ENTIDAD 11: Product — reemplazada por tablas reales de Cantina

La tabla `products` original fue **eliminada** (migr. 046, 2026-07-17) y la cantina pasó a vivir en `tenants.settings.canteen_products` (JSONB). Ese JSONB fue **a su vez superado** por el rediseño "Caja y Cantina" (migrs. 048–051, 2026-07-22, `docs/decisions/2026-07-22-caja-cantina-redesign.md`): hoy la cantina son **tablas reales** — `canteen_products` (catálogo: nombre, precio, costo opcional, stock opcional/mínimo, soft-delete vía `is_active`), `canteen_tabs` (fiados: la venta queda a cobrar con nombre libre, el `CashFlow` se crea al saldar con `settleTab`) y `stock_movements` (ledger append-only: toda venta/merma/cortesía/consumo interno escribe una línea, aunque el producto no controle stock). La key JSONB `tenants.settings.canteen_products` se backfilleó a `canteen_products` en la 048 y se **eliminó** en la 051. Una venta simple genera 1 `CashFlow` categoría `product_sale` + N líneas en el ledger. Módulo: `src/modules/canteen/`. Ver doc13 §3.6.

---

## ENTIDAD 12: TenantSubscription (Suscripción SaaS)

### Definición
La suscripción mensual/anual del complejo al servicio de TurnoGol. Completamente separada de los pagos de los jugadores.

### Atributos propios
```
id                UUID          PK
tenant_id         UUID          FK → tenants (UNIQUE — un tenant tiene una sola suscripción activa)
plan_id           UUID          FK → plans (fila única 'turnogol': aporta los PARÁMETROS del precio, no el precio)
billed_courts     integer       Canchas sobre las que está calculado el cobro VIGENTE, o sea lo que está
                                cargado en el preapproval de MP. NOT NULL, default 1. NO es "cuántas canchas
                                tiene hoy" (eso es `courts WHERE status='online'`) — ver la nota de abajo.
billing_cycle     enum          'monthly' | 'annual'
status            enum          'trialing' | 'active' | 'past_due' | 'suspended' | 'blocked' | 'canceled' | 'churned'
current_period_start  timestamp
current_period_end    timestamp
price_locked_until    timestamp? Diseñado para clientes anuales con precio bloqueado. COLUMNA INERTE:
                                ningún código la escribe ni la lee (grep, 2026-09-17)
mp_subscription_id    string?   ID de la suscripción en MercadoPago
mp_payer_email        string?   Con qué cuenta de MP paga el complejo, desacoplado del email de login. NULL = el del dueño (migr. 078)
pending_billed_courts integer?  A cuántas canchas pasa el cobro en `pending_change_at`. NULL = sin cambio pendiente (migr. 090)
pending_change_at     timestamp? Cuándo aplicar el cambio pendiente (= `current_period_end`)
pending_plan_change   UUID?     FK → plans. DEPRECADA (migr. 090/091), sin escritores; se dropea después
canceled_at           timestamp? Si canceló
cancellation_reason   text?
scheduled_deletion_at timestamp? `CANCELED_BLOCKED_DELETION_DAYS` = 97 días (90+7) tras bloqueo/cancelación; el path por `churned` usa `CHURNED_DELETION_DAYS` = 90 días (ver ENTIDAD 1)
dunning_started_at    timestamp? Cuándo arrancó el dunning (cobro fallido)
last_payment_failed_at timestamp? Último intento de cobro fallido
last_payment_at        timestamp? Último cobro exitoso
created_at        timestamp
updated_at        timestamp
```

> [!IMPORTANT]
> **`billed_courts` vs. canchas reales — son dos cosas distintas y es a propósito** (migr. 090,
> decisión [`2026-09-17-precio-por-cancha.md`](../decisions/2026-09-17-precio-por-cancha.md) P4).
> `billed_courts` es lo que MercadoPago está cobrando hoy; las canchas reales salen de
> `courts WHERE status = 'online'`. Pueden diferir legítimamente entre que el dueño pide el cambio
> y el cierre del período, porque **sumar o sacar una cancha nunca se cobra prorrateado**: en
> `trialing` el cambio se aplica en el acto, y con la suscripción `active` se agenda en
> `pending_billed_courts` / `pending_change_at` y lo aplica el sweep diario de
> `dunning-retry.worker.ts`.
>
> Lo único que el sistema **impide** es facturar por MENOS canchas de las que están prendidas
> (`DowngradeBlockedError`): sin ese piso, apagar canchas, bajar la cuota y volver a prenderlas
> deja al complejo operando de más y pagando de menos.

> [!NOTE]
> `subscription_status` tiene 7 estados (sin `deleted`) porque la suscripción no sobrevive
> a la eliminación del tenant. Cuando el tenant pasa a `deleted`, los datos (incluyendo la
> suscripción) se eliminan. `tenant_status` sí tiene `deleted` como 8vo estado terminal.

---

## ENTIDAD 13: Plan (parámetros del precio del SaaS)

### Definición
Definición global del producto SaaS (no por tenant). **Desde la migr. 091 hay UNA sola fila
activa** (`slug = 'turnogol'`) y ya no aporta un precio: aporta los **parámetros** con los que se
calcula uno. El monto no está en ninguna columna — es una función de
`tenant_subscriptions.billed_courts`, en
[`src/modules/billing/pricing.ts`](../../src/modules/billing/pricing.ts).

### Atributos propios
```
id                    UUID          PK
name                  string        'TurnoGol' (nombre para mostrar; NO el slug)
slug                  string        Único. 'turnogol'; legacy inactivos: 'predio' | 'complejo' | 'estadio'
max_courts            integer?      NULL en la fila activa = SIN TECHO. Agregar una cancha no se bloquea, cuesta más
price_first_court_cents integer?    Centavos ARS/mes de la primera cancha (3000000 = $30.000, migr. 095)
price_extra_court_cents integer?    Centavos ARS/mes por cada cancha extra (3000000 = $30.000)
annual_discount_bps     integer?    Descuento del ciclo anual en basis points (1000 = 10%)
price_monthly         integer       LEGACY del modelo de bandas. Valor de referencia, ningún cobro sale de acá
price_annual          integer       LEGACY del modelo de bandas. Valor de referencia, ningún cobro sale de acá
features              JSONB         Heredado de las bandas. Hoy no gatea nada (ver doc4 §8)
is_active             boolean       DEFAULT true. Solo 'turnogol' en true desde la migr. 091
sort_order            integer       DEFAULT 0. Orden de presentación en la UI de precios
created_at            timestamp     UTC
```

**Fórmula**: `price_first_court_cents + (billed_courts − 1) × price_extra_court_cents`; si el
ciclo es anual, el cobro único del año es
`round(mensual × (1 − annual_discount_bps/10000)) × 12`.

> [!NOTE]
> Los tres campos del precio lineal son **nullable a propósito**: solo la fila `turnogol` los usa.
> Las tres filas de bandas los tienen en NULL y quedaron con `is_active = false`; no se borran
> porque `price_versions` tiene FK a su `id`.

**Desglose de `features` (JSONB):**
```json
{
  "history_months": 6,
  "advanced_reports": false,
  "export_formats": ["csv"],
  "api_access": false,
  "priority_support": false
}
```

> [!NOTE]
> **Enforcement de `history_months` (GAP-07, Decisión de auditoría 2026-07-21)**: era un **soft-limit a nivel
> QUERY** — acotaba los reportes/historial visibles a la ventana del plan (Predio 6 / Complejo 12 / Estadio
> ilimitado, es decir sin filtro). NUNCA fue un borrado físico ni una purga de datos: el borrado físico
> complicaría las obligaciones de la Ley 25.326 y la trazabilidad de auditoría.
>
> **Quedó sin objeto con la fila única (migr. 091)**: no hay planes entre los cuales variar la ventana, y
> la implementación de código nunca existió. Si alguna vez se quiere diferenciar por feature, es una
> decisión de producto a tomar explícitamente (doc4 §8).

---

## ENTIDAD 14: Notification (Notificación)

### Definición
Registro de cada notificación enviada o intentada. Permite auditar qué comunicaciones se hicieron y cuáles fallaron.

### Atributos propios
```
id                UUID          PK
tenant_id         UUID?         FK → tenants (null para notificaciones del sistema)
recipient_type    enum          'player' | 'staff' | 'tenant_owner'
recipient_id      UUID          FK → players o staff_users
channel           enum          'email'
trigger_event     string        'booking.confirmed' | 'booking.canceled' | 'abonado.created' | etc. (NO hay recordatorio 24h/2h en v1, cambio #18)
status            enum          'queued' | 'sending' | 'sent' | 'delivered' | 'failed'
content           JSONB         El contenido del mensaje enviado
template_name     string?       Nombre del template de email usado
attempt_count     integer       DEFAULT 1
last_error        text?         Si falló, el error
queued_at         timestamp     Cuándo se encoló
sent_at           timestamp?    Cuándo se envió efectivamente
delivered_at      timestamp?    Cuándo se confirmó la entrega
created_at        timestamp
```

> [!NOTE]
> **Canal v1: solo `email`.** El ENUM se mantiene extensible para agregar `whatsapp` en v1.5.

---

## ENTIDAD 15: AuditLog (Log de Auditoría)

### Definición
Registro inmutable de acciones realizadas en el sistema. Permite trazabilidad completa.

### Atributos propios
```
id                UUID          PK
tenant_id         UUID?         FK → tenants
actor_type        enum          'staff' | 'player' | 'system'
actor_id          UUID?         FK → staff_users o players
entity_type       string        'booking' | 'abonado' | 'court' | 'tenant' | etc.
entity_id         UUID          ID de la entidad afectada
event             string        'booking.created' | 'booking.canceled' | 'abonado.paused' | etc.
metadata          JSONB         Datos adicionales del evento (campos cambiados, valores anteriores)
ip_address        string?       IP del request
occurred_at       timestamp     UTC
created_at        timestamp     UTC
```

---

## ENTIDAD 16: ProcessedWebhook (Webhook Procesado)

### Definición
Tabla de idempotencia para webhooks de MercadoPago. Evita procesar el mismo webhook dos veces.

### Atributos propios
```
id                UUID          PK
mp_event_id       string        UNIQUE — el ID del evento de MercadoPago (no solo pagos, también suscripciones)
event_type        string        'payment' | 'subscription' | 'refund'
raw_payload       JSONB         Payload completo del webhook (para debugging)
processed_at      timestamp     Cuándo se procesó
created_at        timestamp     UTC
```

> [!NOTE]
> **TTL**: se recomienda purgar webhooks procesados de más de 90 días (job de limpieza).

---

## ENTIDAD 17: TenantPlayerBan (Ban de Jugador por Complejo)

### Definición
Ban de un jugador en un complejo específico (no global). Los bans globales se manejan con `players.status = 'banned'`. Un jugador solo puede tener un ban activo por complejo.

### Atributos propios
```
id                UUID          PK
tenant_id         UUID          FK → tenants (RLS)
player_id         UUID          FK → players
reason            string        Motivo del ban
banned_at         timestamp     Cuándo fue baneado
banned_until      timestamp?    NULL = permanente
banned_by         UUID?         FK → staff_users (quién lo baneó)
```

### Invariantes
1. **Un solo ban _activo_ por jugador por complejo** — enforceado con un índice único parcial en DB (`WHERE banned_until IS NULL OR banned_until > NOW()`), NO con un UNIQUE plano. Esto preserva el historial de bans expirados y permite re-banear al mismo jugador sin borrar registros anteriores.
2. Si `banned_until` es NULL, el ban es permanente hasta que un admin lo levante.

---

## ENTIDAD 18: PriceVersion (Versión de Precio de Plan)

### Definición
Historial de precios de los planes SaaS. Cada cambio de precio crea una nueva versión. No se editan las existentes. Soporta el problema del ARS volátil (Doc 4 §5).

### Atributos propios
```
id                UUID          PK
plan_id           UUID          FK → plans
price_monthly     integer       Centavos ARS
price_annual      integer       Centavos ARS (mensualizado)
price_first_court_cents integer? Centavos ARS/mes de la primera cancha (migr. 090)
price_extra_court_cents integer? Centavos ARS/mes por cada cancha extra (migr. 090)
annual_discount_bps     integer? Descuento anual en basis points (migr. 090)
valid_from        date          Fecha desde la que aplica
valid_until       date?         NULL = vigente
reason            string?       "Ajuste por inflación Q2 2026"
created_at        timestamp     UTC
```

> [!NOTE]
> Desde la migr. 090 una versión puede describir **una regla** (los tres parámetros del precio
> lineal) en vez de un par de precios fijos. Las filas anteriores al 2026-09-17 tienen esos tres
> campos en NULL; la 091 les puso `valid_until = '2026-09-17'` a las de las tres bandas.

### Invariantes
1. **INSERT only**, nunca UPDATE. Los precios históricos son inmutables.
2. Solo un registro por plan puede tener `valid_until = NULL` (el precio vigente).
3. ~~Los clientes anuales con `price_locked_until` usan el precio de la versión vigente al momento de su suscripción.~~ **Diseño, no implementado**: `price_locked_until` es una columna inerte (ningún escritor ni lector, grep 2026-09-17) y no hay resolución de precio por fecha de suscripción — todos calculan con los parámetros de la fila activa. Ver doc4 §5.

---

## ENTIDAD 19: Review (Reseña del Jugador)

### Definición
Reseña post-partido que deja un jugador sobre un complejo (interfaz pública estilo ATC). Tabla **híbrida**: lectura pública (perfil del complejo) + INSERT solo del jugador dueño de un booking `completed`. Una review por booking.

### Atributos propios
```
id                UUID          PK
tenant_id         UUID          FK → tenants (denormalizado desde el booking para listados públicos rápidos)
player_id         UUID          FK → players
booking_id        UUID          FK → bookings (UNIQUE — 1 review por reserva)
rating            integer       CHECK 1..5
comment           text?         Máx 500 caracteres
created_at        timestamp     UTC
```

> [!NOTE]
> **Corrección `completed → no_show` oculta la review (LOG-10, Decisión de auditoría 2026-07-21)**: si un
> booking con review publicada se corrige a `no_show` (dentro de la ventana de 24h; ver ENTIDAD 6), la
> review asociada se **oculta / soft-borra** — un jugador que no se presentó no debería conservar una
> reseña pública. Requiere un flag de visibilidad (p. ej. `hidden_at` / `is_hidden`) en `reviews`.
> (implementación de código pendiente)
>
> **Moderación de reviews diferida a v1.5 (GAP-12, Decisión de auditoría 2026-07-21)**: reportar, ocultar
> manualmente o responder reseñas queda **fuera de scope v1**; se evalúa en v1.5. En v1 solo existe el
> INSERT del jugador dueño del booking `completed` y la lectura pública.

---

## ENTIDAD 20: PushSubscription (Suscripción Web Push del Staff)

> **Sin uso desde el 2026-12-01** (fin del push web). La tabla se baja en una migración aparte.

### Definición
Suscripción Web Push API del navegador del staff. Habilita el **aviso push al admin cuando entra una reserva online** (`notifyAdminPush`). Tabla **aislada** (tenant_id + RLS). El push se entrega directo al navegador; NO se materializa en `notifications`.

### Atributos propios
```
id                UUID          PK
tenant_id         UUID          FK → tenants (ON DELETE CASCADE)
staff_user_id     UUID          FK → staff_users (ON DELETE CASCADE)
endpoint          text          UNIQUE — endpoint del push service del browser
p256dh_key        text          Clave pública del cliente (VAPID)
auth_key          text          Secreto de autenticación del cliente
user_agent        text?
created_at        timestamp     UTC
last_used_at      timestamp?
```

> [!NOTE]
> **Horario silencioso (cambio #7)**: en madrugada (00:00–08:00 en la timezone del complejo) el push
> se agenda (`startAfter`) para las 08:00 locales en vez de sonar al instante. Sonido fijo (no configurable).

---

## ENTIDAD 21: PlayerFavorite (Complejo Favorito del Jugador)

### Definición
Complejo marcado como favorito (❤️) por un jugador. Cross-tenant (un jugador marca N complejos). Tabla **híbrida**: el jugador solo ve/escribe los suyos (`app.current_player_id`). Sin lectura pública.

### Atributos propios
```
id                UUID          PK
player_id         UUID          FK → players
tenant_id         UUID          FK → tenants
created_at        timestamp     UTC
UNIQUE (player_id, tenant_id)
```

---

## ENTIDAD 22: FeatureFlag (Toggle Operacional)

### Definición
Toggle operacional del sistema (Fase 6). **No** son los feature flags por plan (esos viven en `plans.features`, ADR-010). Fila con `tenant_id` NULL = default global; con `tenant_id` seteado = override por complejo (p. ej. kill switch de `suspended`).

> [!NOTE]
> **Dos sistemas de flags coexisten a propósito (TEC-11, Decisión de auditoría 2026-07-21)**, con propósitos
> distintos y NO se unifican: `plans.features` (JSONB en ENTIDAD 13) = **entitlement / gating por plan**,
> declarativo (qué capacidades incluye cada plan de suscripción); la tabla `feature_flags` = **kill-switch
> operacional**, con override por tenant (encender/apagar funcionalidad en runtime, p. ej. ante incidentes
> o para el estado `suspended`).

### Atributos propios
```
id                UUID          PK
key               string        Nombre del flag
value             boolean        DEFAULT false
tenant_id         UUID?         FK → tenants (NULL = default global; seteado = override)
created_at        timestamp     UTC
```

---

## Mapa de Relaciones Entre Entidades

```
Tenant (1)
  ├── Courts (N)
  │     └── Bookings (N) ←─────────┐
  │                                │
  ├── Abonados (N) ────────────────┘ (genera Bookings)
  │                                
  ├── StaffUsers (N) ──── vía tenant_staff_members
  │
  ├── CashFlows (N)
  │
  ├── DailyCashClose (N)
  │
  ├── Products (N)
  │
  └── TenantSubscription (1) ──→ Plan (global)

Player (cross-tenant)
  ├── Bookings en N Tenants
  └── PlayerTenantRelationship (N)

Payment
  ├── Pertenece a: 1 Booking (seña)
  └── CashFlow referencia al Payment para trazabilidad
```

---

## Guía Directa al Schema de DB

Este glosario se traduce directamente en las siguientes tablas:

| Entidad | Tabla SQL |
|---|---|
| Tenant | `tenants` |
| Court | `courts` |
| Booking | `bookings` |
| Abonado | `abonados` |
| Player | `players` |
| PlayerTenantRelationship | `player_tenant_relationships` |
| StaffUser | `staff_users` |
| StaffUser ↔ Tenant | `tenant_staff_members` |
| Payment | `payments` |
| CashFlow | `cash_flows` |
| DailyCashClose | `daily_cash_closes` |
| TenantSubscription | `tenant_subscriptions` |
| Plan | `plans` |
| Notification | `notifications` |
| AuditLog | `audit_logs` |
| ProcessedWebhook | `processed_webhooks` |
| TenantPlayerBan | `tenant_player_bans` |
| PriceVersion | `price_versions` |
| Review | `reviews` |
| PushSubscription | `push_subscriptions` |
| PlayerFavorite | `player_favorites` |
| FeatureFlag | `feature_flags` |
| SystemAdmin | `system_admins` |

**Total: 34 tablas de negocio + 1 tabla de sistema (system_admins) para v1.0** — actualizado 2026-08-27, verificado contra `src/shared/db/schema/*.ts` (35 `pgTable` exports; ver doc13 §"Resumen" para el desglose por categoría de aislamiento)
(12 aisladas con RLS + 6 globales + 3 híbridas + 1 operacional + 1 sistema)

> Aisladas (12): courts, bookings, abonados, payments, cash_flows, daily_cash_closes,
> tenant_staff_members, tenant_subscriptions, notifications, audit_logs, tenant_player_bans, push_subscriptions.
> Globales (6): tenants, players, staff_users, plans, price_versions, processed_webhooks.
> Híbridas (3, RLS por jugador): player_tenant_relationships, reviews, player_favorites.
> Operacional (1): feature_flags. Sistema (1): system_admins.

> [!NOTE]
> **Tabla `system_admins` agregada** para el panel de super admin de TurnoGol.
