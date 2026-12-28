type KeyBy = 'email' | 'ip' | 'tenant' | 'player' | 'ip_tenant' | 'service'

export type Policy = {
  limit: number
  window: `${number} ${'s' | 'm' | 'h' | 'd'}`
  keyBy: KeyBy
  failMode: 'open' | 'closed'
}

export const POLICIES = {
  authMagicLink: { limit: 5, window: '60 s', keyBy: 'email', failMode: 'closed' },
  authVerify: { limit: 10, window: '60 s', keyBy: 'ip', failMode: 'closed' },
  // Login de staff por contraseña. Defensa de fuerza bruta sobre UNA cuenta:
  // keyBy email, ventana estricta tipo pinAttempts (~8 intentos / 5 min) y fail
  // closed (si Upstash cae, denegar nuevos intentos antes que permitir adivinar
  // contraseñas sin medir). Mensaje genérico en la action: no revela el email.
  authPassword: { limit: 8, window: '5 m', keyBy: 'email', failMode: 'closed' },
  // Alta de staff (signUp). Antes SIN rate-limit. keyBy IP (un mismo origen no
  // debería crear cuentas en masa) + email-confirm + bajo volumen de altas.
  // Fail closed: ante outage de Upstash, frenar el alta automatizada.
  authRegister: { limit: 5, window: '10 m', keyBy: 'ip', failMode: 'closed' },
  // Mail de verificación del dueño: la clave es el staff_user_id. Frena el reenvío en loop
  // (cada envío sale por Resend). Fail closed: sin Upstash no se manda.
  authEmailVerify: { limit: 3, window: '10 m', keyBy: 'email', failMode: 'closed' },
  publicAvailability: { limit: 30, window: '60 s', keyBy: 'ip', failMode: 'open' },
  // Captura del modal de pre-alta a WhatsApp (`/api/public/leads`): cada interesado dispara
  // un par de upserts mientras elige canchas, sistema, nombre y toca WhatsApp. 30/60s por IP
  // cubre varios visitantes detrás de un NAT y frena spam. Fail open: nunca frena el clic a WA.
  publicLeadCapture: { limit: 30, window: '60 s', keyBy: 'ip', failMode: 'open' },
  // Placa 9:16 de turnos libres (`/api/public/story`): cada request renderiza un
  // PNG (~1 s de CPU en la función), no lee un JSON. El diálogo de la Grilla pide
  // una por cada día que el dueño mira (hasta 7 chips seguidos), y varios dueños
  // pueden salir por la misma IP de datos móviles: de ahí 20/60s por IP. El
  // middleware corre antes del CDN, así que cuenta también los hits cacheados
  // (s-maxage=30). Balde propio porque el de `publicAvailability` (30/60s) lee un
  // JSON barato, no rasteriza. Fail open: es lectura pública sin efectos.
  publicStory: { limit: 20, window: '60 s', keyBy: 'ip', failMode: 'open' },
  // Buscadores de ubicación (`/api/public/geo/*`): el de localidades dispara una request por
  // palabra tipeada y lee un dataset en memoria (barato), así que 90/60s por IP sobra para una
  // persona y evita que el 30/60s genérico de `publicAvailability` se agote tipeando. Fail open:
  // es lectura pública sin efectos.
  publicGeo: { limit: 90, window: '60 s', keyBy: 'ip', failMode: 'open' },
  // Las rutas geo que llaman a terceros (Georef, OpenStreetMap): cada request gasta cuota ajena
  // y OSM bloquea a quien abuse. 20/60s por IP, aparte del general. Fail open.
  publicGeoExternal: { limit: 20, window: '60 s', keyBy: 'ip', failMode: 'open' },
  // `profile.viewed` (embudo público): el cliente dispara la Server Action UNA vez por pestaña
  // al cargar las horas de la ficha. 10/60s por IP sobra para una persona (aun detrás de un
  // NAT) y frena a quien infle el denominador del embudo llamándola en bucle. Fail open:
  // perder una medición durante un outage de Upstash no justifica bloquear nada.
  profileViewed: { limit: 10, window: '60 s', keyBy: 'ip', failMode: 'open' },
  // Clic de contacto en la ficha de un complejo en `trial_expired` (WhatsApp o teléfono): el
  // cliente dispara la Server Action al tocar el enlace. 10/60s por IP sobra para una persona y
  // frena a quien infle el conteo que usa soporte para recuperar al complejo. Fail open: perder
  // una medición no justifica bloquear nada.
  expiredContactClick: { limit: 10, window: '60 s', keyBy: 'ip', failMode: 'open' },
  adminCrud: { limit: 100, window: '60 s', keyBy: 'tenant', failMode: 'open' },
  playerBooking: { limit: 20, window: '60 s', keyBy: 'player', failMode: 'open' },
  // Alta y baja del push del jugador (migr. 114): la resincronización corre al
  // abrir el portal y al volver a la pestaña; 20/60s alcanza con holgura.
  // Polling endpoint for deposit payment confirmation (every ~3s = 20 req/min).
  // playerBooking (20/60s) has zero headroom; a dedicated bucket gives 3x slack.
  bookingStatus: { limit: 60, window: '60 s', keyBy: 'player', failMode: 'open' },
  // INV-ABUSE-001 (Denial of Inventory): un mismo origen no debería crear
  // muchos holds (bookings pending_payment) por minuto EN UN MISMO TENANT,
  // sin importar cuántas cuentas de jugador use — playerBooking (20/60s por
  // player) no cubre el caso de múltiples cuentas desde la misma IP. Key
  // compuesta (ip, tenant): una key solo-IP permitía sostener ~60 holds
  // indefinidos contra UN tenant chico (10 req/60s × 360s de TTL de hold) sin
  // romper el límite — hallazgo de security review. Bajado a 5/60s tras ese
  // hallazgo. La key real (`${ip}:${slug}`) la arma el caller en actions.ts.
  // Fail open: ante outage de Upstash, no se bloquea el negocio (mismo
  // criterio que playerBooking/publicAvailability).
  publicBookingCreate: { limit: 5, window: '60 s', keyBy: 'ip_tenant', failMode: 'open' },
  // PIN brute-force defense (B6): 4-digit PIN = 10k combinations. 5 attempts
  // per 5 minutes per tenant — exhaustive search would need ~7 days. Fail
  // closed: if Upstash is down, deny new attempts (prefer false locks over
  // unmetered guessing).
  pinAttempts: { limit: 5, window: '5 m', keyBy: 'tenant', failMode: 'closed' },
  // Server Actions del panel SuperAdmin: un solo operador humano (el dueño del
  // SaaS), 60 ops/min sobra. Fail open: si Upstash cae, no bloquear soporte.
  superAdminAction: { limit: 60, window: '60 s', keyBy: 'email', failMode: 'open' },
  // Server Actions del panel del vendedor (/vendedor): pocas personas cargando
  // borradores a mano. Mismo techo que el super admin.
  sellerAction: { limit: 60, window: '60 s', keyBy: 'email', failMode: 'open' },
  // Chequeo optimista de disponibilidad al abrir BookingFormModal (Fase 4 UX):
  // lectura automática disparada por cada apertura del modal, NO un click de
  // "Guardar". Balde propio para que un admin recorriendo la grilla no consuma
  // el `adminCrud` (100/60s por tenant) que comparten TODAS las mutaciones
  // reales de dinero del staff. Fail open: es solo un aviso temprano.
  adminAvailabilityCheck: { limit: 120, window: '60 s', keyBy: 'tenant', failMode: 'open' },
  // CSP violation reports (security scan F9): public, unauthenticated POST.
  // A real browser sends at most a few of these per page load; 20/60s per IP
  // gives headroom while still bounding how many distinct Sentry events one
  // origin can trigger by varying blockedUri per request. Fail open: losing
  // CSP telemetry during an Upstash outage isn't worth blocking the endpoint.
  cspReport: { limit: 20, window: '60 s', keyBy: 'ip', failMode: 'open' },
  // RIVAL v1: armar un partido. 10 cada 10 min por jugador sobra para uno real (tope de 3
  // activos) y frena a quien llene la base de partidos. Fail open: es una escritura de
  // bajo valor, no justifica bloquear si cae Upstash.
  rivalCreate: { limit: 10, window: '10 m', keyBy: 'player', failMode: 'open' },
  // RIVAL v1: el resto de las escrituras del jugador (bienvenida, cancelar, bajarse...).
  rivalWrite: { limit: 30, window: '60 s', keyBy: 'player', failMode: 'open' },
  // RIVAL v1: denunciar. Más estricta: una persona real denuncia pocas veces y es el camino
  // para ensuciar el partido de otro.
  rivalReport: { limit: 10, window: '10 m', keyBy: 'player', failMode: 'open' },
  // RIVAL v1: subir o quitar la foto de perfil. Cada subida es un PUT a R2 (costo real) y
  // una persona legítima la cambia una o dos veces. Fail open: no justifica bloquear si cae
  // Upstash.
  rivalPhoto: { limit: 10, window: '10 m', keyBy: 'player', failMode: 'open' },
  // RIVAL Fase 1: buscar o vincular el turno de la grilla por nombre. Es el primer filtro: el
  // tope de verdad (5 búsquedas fallidas por día) lo cuenta la base (`rival_link_attempts`).
  // Fail closed: adivinar nombres es justo lo que este tope frena.
  rivalLinkGuess: { limit: 10, window: '10 m', keyBy: 'player', failMode: 'closed' },
  // RIVAL Fase 1: la tarjeta 9:16 del resultado. Cada pedido dibuja un PNG con `next/og` (~1 s de
  // CPU), como `publicStory`. Exige sesión (las reglas: el marcador lo ve quien tiene el link y una
  // cuenta), así que el tope va por jugador: la hoja de compartir pide los dos modos al abrir y
  // vuelve a pedir al tocar "Compartir"; 20/60s sobra. Fail open: es lectura sin efectos.
  rivalCard: { limit: 20, window: '60 s', keyBy: 'player', failMode: 'open' },
  // API de la app: pedir el código de ingreso. 20 cada 10 min por IP, no menos, porque en datos
  // móviles muchos celulares comparten la misma; el tope fino por mail es `authMagicLink`. Fail
  // closed: cada pedido manda un mail y puede crear una cuenta.
  mobileAuthCode: { limit: 20, window: '10 m', keyBy: 'ip', failMode: 'closed' },
  // API de la app: `POST /session`, que da de alta al jugador. La clave es el id de la cuenta de
  // acceso (todavía no hay `player_id`). Fail open: ya exige un token válido, y frenar acá deja
  // afuera a quien ya verificó su código.
  mobileSession: { limit: 30, window: '60 s', keyBy: 'player', failMode: 'open' },
  // API de la app: buscar, ficha y horarios, sin cuenta. Por IP no hay otra clave honesta, y en datos
  // móviles cientos de celulares salen por la misma: por eso 300 y no los 30 de `publicAvailability`.
  // El CDN absorbe lo repetido, así que esto solo cuenta lo que llega al servidor. Fail open.
  mobileCatalog: { limit: 300, window: '60 s', keyBy: 'ip', failMode: 'open' },
  // API de la app: mis reservas y favoritos. Fail open: es lectura propia y un favorito es inocuo.
  mobilePlayer: { limit: 120, window: '60 s', keyBy: 'player', failMode: 'open' },
  // Puerta del setter: crear un borrador y su link de entrega. Un solo cliente con secreto propio,
  // así que el balde es uno para todos. 60 por día cubre las correcciones de un día movido y acota
  // el daño si el secreto se filtra. Fail closed: sin Upstash no se crea nada.
  setterDraft: { limit: 60, window: '1 d', keyBy: 'service', failMode: 'closed' },
  // Pedido público de complejo desde /para-jugadores ("¿Tu complejo favorito no está?"): sin
  // cuenta, acotado por IP para frenar spam sin trabar a un jugador real detrás de NAT móvil.
  publicVenueRequest: { limit: 5, window: '10 m', keyBy: 'ip', failMode: 'open' },
} as const satisfies Record<string, Policy>

export type PolicyName = keyof typeof POLICIES
