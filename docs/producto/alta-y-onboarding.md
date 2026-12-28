---
tema: Alta del complejo y onboarding
verificado: 2026-12-27
codigo:
  - src/app/(auth)/register
  - src/app/(auth)/entrega
  - src/app/(business)/para-complejos
  - src/app/(business)/_components
  - src/app/(experiencia)
  - src/app/api/public/leads
  - src/app/(super-admin)/super-admin/interesados
  - src/modules/leads
  - src/app/onboarding
  - src/modules/onboarding
  - src/modules/auth
  - src/modules/tenants/tenant.service.ts
  - src/shared/jobs/workers/onboarding-abandonment.worker.ts
  - src/app/(admin)/dashboard/queries.ts
  - src/app/(admin)/settings
  - src/components/geo/AddressFinder.tsx
---
# Alta del complejo y onboarding

> Fuente de verdad sobre el alta del complejo y el onboarding. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR.

## Qué es

El dueño crea su complejo en TurnoGol respondiendo una pregunta por pantalla, casi sin tipear. Arma todo primero y recién al final crea la cuenta. Después entra al panel con una checklist que lo lleva a lo importante: que le entre la primera reserva online sin hacer nada.

## Cómo funciona hoy

### Cuentas y acceso
- El staff entra con mail y contraseña; el dueño también puede crear la cuenta con Google en el alta. El jugador entra sin contraseña (Magic Link o Google). El SuperAdmin entra por `pnpm seed:system-admin` más allowlist; el MFA TOTP todavía no se exige. Las cuentas de jugador quedan sin contraseña desde el primer ingreso, igual que cualquier cuenta sin ningún rol que entre por mail o Google. (src/modules/auth/auth.service.ts, src/modules/auth/unclaimed-account.ts)
- El alta ofrece "Entrar con Google" y deja siempre el mail como opción: Google bloquea su login dentro del navegador de Instagram (`disallowed_useragent`), por donde llega el tráfico de la bio y los anuncios. Eso es una restricción del proveedor, no se puede comprobar desde el repo. (src/app/(auth)/register/actions.ts)
- Si el complejo no se puede crear, se deshace la cuenta recién creada.

### Landing para complejos y pre-alta por WhatsApp (/para-complejos)
- Conserva la identidad visual de **"La cancha pintada"** (pasto, líneas y títulos de cal, hero con arco y penal) e integra en el mismo recorrido la **demo interactiva opcional de 10 segundos** (dos pestañas: "Cómo reserva tu cliente" en tres toques con el turno fijo bloqueado, y "Cómo lo ves vos" con grilla y cobro de un turno en rojo), los **audios reales de un dueño** (`public/audios/dueno/reserva.mp3` y `caja.mp3`) dentro de `PensabaLoMismo`, y barra fija inferior en celular al scrollear. (`src/app/(business)/para-complejos/page.tsx`, `StartTrialCtas.tsx`, `InteractiveDemo.tsx`, `OwnerAudios.tsx`)
- Todos los botones "Probar 30 días gratis" del sitio comercial (`/para-complejos`, `/precios`, cabecera y pie) abren el **modal / hoja inferior de pre-alta** (`LeadWhatsappModal`), que en una sola pantalla pide: cantidad de canchas (`1` a `7` u `8+`, mostrando en vivo el precio después de la prueba), cómo lleva los turnos hoy (`cuaderno`, `excel_whatsapp` u `otro_sistema`) y nombre del complejo/localidad (opcional), y abre WhatsApp con el mensaje en primera persona ya nutrido (canchas, sistema actual, origen Instagram, precio confirmado y código de referido si existe). Crear la cuenta solo (`/register`) queda como salida discreta al pie del modal. (`src/app/(business)/_components/LeadModalProvider.tsx`, `LeadWhatsappModal.tsx`, `src/modules/leads/lead-message.ts`)
- **Captura en base de datos y SuperAdmin (`/super-admin/interesados`)**: cada interacción relevante del modal (elegir canchas, sistema, nombre o tocar WhatsApp) hace upsert en `lead_inquiries` (migr. 152, tabla de sistema deny-all para `turnogol_app`, escrita vía `/api/public/leads` con rate-limit `publicLeadCapture` y token hasheado en SHA-256) para ver en SuperAdmin cuántos empezaron sin enviar el WhatsApp, cuántos hicieron clic en WhatsApp, cuántos vinieron de Instagram (`?o=ig`) y gestionar su estado (`new`, `contacted`, `converted`, `discarded`). El wipe semanal purga filas con más de 180 días sin actividad. (`src/modules/leads/lead-inquiry.service.ts`, `src/app/(super-admin)/super-admin/interesados/page.tsx`)
- **Compatibilidad de links viejos (`/para-complejos/armar`)**: la experiencia anterior de la mascota fue retirada; `/para-complejos/armar` redirige a `/para-complejos` conservando `?o=ig` y `?canchas=`. (`src/app/(experiencia)/para-complejos/armar/page.tsx`)
- **Llegó de Instagram** (`?o=ig`): suma una frase al mensaje ("Los vi en Instagram."), se persiste en `localStorage` (`tg_lead_draft_v3`) entre páginas comerciales y viaja en `lead_inquiries.origin` y en los eventos de Vercel Analytics (`complejos_landing_view`, `complejos_demo_interact`, `complejos_audio_play`, `complejos_modal_open`, `complejos_whatsapp_click`, `complejos_mandar_dueno`). (`src/modules/leads/lead.schema.ts`, `src/app/(business)/_components/lead-draft-store.ts`)

### Alta por toques (/register y /onboarding)
- Una pregunta por pantalla, con valores por defecto. El dueño arma el complejo primero (borrador guardado en el celular, `localStorage`) y al final crea la cuenta con mail o Google. No hay mail bloqueante ni paso obligatorio de primera reserva. (src/app/(auth)/register/SignupFlow.tsx, src/modules/onboarding/signup-draft.schema.ts)
- Datos que pide: nombre (de pila; el apellido se guarda vacío), mail, contraseña de al menos 8 caracteres (sin repetirla) y celular (WhatsApp del complejo, obligatorio, validado igual en el borrador). Del complejo: nombre, dirección, ciudad y provincia (ubicación opcional), cantidad de canchas por formato, horario, precio por formato (con "noche" opcional) y tres respuestas de perfil. No pide seña, MercadoPago ni torneos. (src/app/(auth)/register/actions.ts, src/modules/onboarding/onboarding.schema.ts)
- Estética: el alta es siempre oscura: tarjeta `.signup-glass`, un solo verde sólido por pantalla (el botón principal), lo elegido con `.signup-lit` y listas en renglones. (src/app/globals.css, src/app/onboarding/components/signup-style.ts)

### Qué pasa al registrarse
- La cuenta se crea de inmediato: se inserta `staff_users` y el usuario de Supabase Auth con `email_confirm = true`, así que hay sesión desde el alta. Si el mail ya existe responde "Ese mail ya tiene una cuenta". Rate limit `authRegister` por IP, sin captcha. (src/modules/auth/auth.service.ts, src/app/(auth)/register/actions.ts)
- Se manda un mail propio de verificación (`staff_users.email_verified_at`): token de un solo uso, válido 48 horas. (src/modules/auth/email-verification.service.ts)
- El mail no bloquea: el dueño entra directo al panel con el aviso "Confirmá tu mail" (reenviar y cambiar mail). Hasta confirmar quedan limitados activar el plan pago (subscribe, reactivate, cambiar canchas) e invitar al equipo (`requireVerifiedOwnerEmail`). La confirmación de Supabase no se toca para el jugador.
- Al crear el complejo (paso 1 o alta pública): `tenants.status = trialing`, `trial_ends_at` = ahora + 30 días (`TRIAL_DAYS`, src/shared/constants.ts), settings por defecto (`requires_deposit = false`, seña 30%, cancelación 12 h, 6 días de anticipación, `onboarding_completed = false`), membresía admin del dueño, `tenant_subscriptions` con el plan activo del catálogo y `billed_courts = 1` (sube con las canchas que carga), mail `trial_welcome` y código de referido. El `staff_user` es global; la membresía va bajo el contexto del tenant nuevo. MercadoPago se conecta después desde la checklist. (src/modules/tenants/tenant.service.ts)
- La prueba cuenta 30 días desde el alta, no desde el primer turno. El mail de bienvenida solo afirma plazo si el alta fija los días de forma explícita; el self-signup no, porque soporte puede extender la prueba.
- El complejo y la membresía/suscripción se arman en transacciones separadas (sigue así).
- Self-signup no escribe `tenant.created`, ni manda "Tu complejo está listo", ni escribe `tenant.mp_connected`. Solo el alta asistida deja el audit `support.tenant.created`.

### El wizard (5 pasos, cada uno con su URL /onboarding/[paso])
1. `complejo` (Tu complejo), 2. `canchas`, 3. `horarios`, 4. `precios`, 5. `tu-complejo` ("Tu día a día": cómo toma los turnos hoy, equipos fijos, buffet o kiosco). Después `/onboarding/resumen` ("¿Está todo bien?") y `/onboarding/listo`. (src/modules/onboarding/onboarding.steps.ts)
- Canchas va antes que Horarios y Precios después: las reglas de precio se calculan sobre los horarios ya confirmados.
- Canchas: cantidad por formato (fútbol 4 al 11, hasta 20 por formato), nombres autogenerados; el resto se ajusta en /canchas.
- Horarios: mismo horario los 7 días; apertura y cierre en hora entera; cierre de 0 a 4 es madrugada del día siguiente.
- Precios: un precio por formato (turno fijo de 60 min), con eco en vivo, y "¿a la noche cobrás distinto?" que arma dos franjas con corte por defecto a las 18 (`DEFAULT_CUT_HOUR`). No hay precio por duración.
- No hay paso de primera reserva ni de seña/MercadoPago. No se piden fotos: se cargan después desde Ajustes.
- Acciones (Server Actions en src/app/onboarding/actions.ts): `createTenantAction`, `updateWizardTenantAction`, `saveWizardCourtsAction`, `saveWizardScheduleAction`, `saveWizardPricesAction`, `saveWizardProfileAction`, `finishOnboardingAction`. Los pasos 2 a 5 usan `requireAdminStaffAction` (solo admin); cada una hace `revalidatePath('/onboarding')`.
- El alta pública (mail o Google) crea de una vez el complejo, el horario, las canchas, los precios y el perfil, y termina en `/onboarding/listo`; a las pantallas del wizard cae quien quedó a medias o entra por el alta asistida (que arranca en Canchas). (src/modules/onboarding/signup.service.ts)
- El progreso se guarda en la base (`settings.onboarding_step`); el servidor decide hasta qué paso se puede llegar (atrás siempre, adelante no). Con el onboarding cerrado, el wizard no escribe más.
- El slug se genera sin repetirse (sufijo numérico) y no se recalcula al editar el nombre.
- Al finalizar se marca `settings.onboarding_completed = true`; recién ahí el complejo se hace visible en la búsqueda pública. (src/modules/tenants/search.service.ts)

### Ubicación
- Se marca con AddressFinder: "Estoy en el complejo" con GPS (si la precisión pasa de 100 m pide arrastrar el punto), mapa a la vista, dirección escrita a mano siempre válida (queda como punto aproximado de la localidad) y "Probá cómo llega un jugador". El paso nunca queda bloqueado por buscar. (src/components/geo/AddressFinder.tsx)

### Cierre y checklist
- El alta termina en "Compartir mi link" (`/onboarding/listo`) con un mensaje armado de WhatsApp. Si el complejo dice que no tiene buffet o kiosco (`settings.canteen_enabled = false`) se ocultan Vender y Productos; se activa desde Ajustes. (src/app/onboarding/listo/ShareActions.tsx)
- Checklist del panel (`getChecklistState`), siete señales: cuenta creada, canchas, horarios operables, turnos cargados a mano (cuaderno o fijos), MercadoPago conectado, link público compartido y primera reserva online (`type = spontaneous` con `created_by_staff` NULL; la cargada por staff no cuenta). (src/app/(admin)/dashboard/queries.ts) La barra de porcentaje no se verificó.
- El Aha moment es esa primera reserva online que le entra al dueño sin hacer nada; el onboarding se diseña para llegar rápido (objetivo: menos de 24 horas desde el wizard).
- Worker `onboarding-abandonment`: cada hora (minuto 0) manda UN solo mail por complejo a quien, 24 horas después de crearlo, no cerró el wizard (marca `onboarding_abandoned_notified_at`); ignora borradores. Los avisos de prueba van el día 7 y el día 1. (src/shared/jobs/workers/onboarding-abandonment.worker.ts)

### Otros caminos de alta
- Alta asistida desde el super-admin, y complejos en borrador (`draft`) armados por TurnoGol antes de la visita, que el dueño reclama por link de entrega (`/entrega/[token]`). El self-signup no es el único camino. (src/app/(auth)/entrega/[token]/page.tsx)

### Después del alta (Ajustes)
- Ajustes es un índice agrupado (no son pestañas): "Lo que ve el jugador" (reservas por internet, horarios, página pública y, solo si lo tiene, el asistente de WhatsApp), "Cobrarle al jugador" (seña y Mercado Pago), "Lo que pagás a TurnoGol", "Vos y tu equipo" (equipo, email para entrar, resumen semanal, invitar otro complejo) y "Tus datos". Canchas está aparte, en `/canchas`. Solo hay dos roles: Dueño y Encargado. (src/app/(admin)/settings/page.tsx)
- `/settings/perfil` ("Página pública", solo admin): fotos, contacto y ubicación. El mail de la cuenta y el resumen semanal están en `/settings/equipo`; `/settings/avisos` redirige ahí.
- La sesión del jugador (`/api/player/session`) devuelve `staffPanelPath`: solo una ruta propia de la app (sin correo, nombre ni ids) para mostrar "Ir a mi panel" a quien tiene sesión de complejo. Es botón y no redirección para que un dueño logueado pueda ver /precios o /para-complejos. (src/app/api/player/session/route.ts)

### Riesgos aceptados
- Ocupar un mail ajeno: el dueño real recupera con "Olvidé mi contraseña" (el reset cierra las otras sesiones, `signOut` scope `others`).
- Altas automatizadas sin captcha: las frena el rate limit por IP. (src/app/(auth)/reset-password/actions.ts)
- No se verifica la identidad del dueño: se confía en el mail.

## Por qué

- **Reestructuración del embudo a WhatsApp sin fricción** (2026-12-27): la experiencia anterior de 9 escenas con una mascota hablando (`/para-complejos/armar`) metía demasiados pasos obligatorios antes del botón de WhatsApp. Se conserva "La cancha pintada" en `/para-complejos` y se suman la demo tocable opcional de 10 segundos, los audios reales y un desplegable inferior de 3 toques que guarda cada intento en `lead_inquiries` (visible en `/super-admin/interesados`) y abre WhatsApp ya nutrido para el alta asistida.
- **Los botones de prueba llevan al modal de alta asistida y no al formulario** (2026-11-30, actualizado 2026-12-27): el dueño suele preferir que se lo dejen armado por WhatsApp y entrar luego por link de entrega (`/entrega/[token]`).
- **Una sola marca de Instagram** (2026-12-24): reemplazó a la lista de una palabra por video, que obligaba a tocar código con cada video.
- **Alta por toques (2026-11-08):** antes pedía 13 campos obligatorios en 6 pantallas; ahora una pregunta por pantalla y cuenta al final.
- **Onboarding invertido (2026-08-07):** solo lo mínimo para ver la grilla y anotar un turno en menos de 10 minutos; MercadoPago, foto y portal son misiones posteriores en la checklist. Se vuelve a pedir MP en el wizard si, de los primeros 5 onboardings, la mayoría no lo conecta en 7 días. Ya está implementado: el alta no pide MP y `requires_deposit` arranca en false.
- **Reglas del funnel (2026-11-12):** si un campo no ayuda a la primera reserva online, no va en el wizard; el progreso se guarda por paso; el mail de bienvenida lleva un solo CTA.
- **Ubicación con GPS y dirección a mano (2026-12-10):** reemplazó la búsqueda con texto libre.
- **Alta siempre oscura (2026-12-09).**
- **Fuera de alcance de v1 (2026-12-11):** importar datos de otro sistema, varios complejos en un wizard, verificar identidad del dueño, app nativa, onboarding guiado con video.

## Lo que ya no es así
- Experiencia interactiva de 9 escenas en `/para-complejos/armar` ("Cancha de noche", personaje pelota `Mascot`, audios de guía en `public/audios/guia/` y estado `lead-machine.ts`): retirada el 2026-12-27 por alta fricción; la URL redirige a `/para-complejos` conservando `?o=ig` y `?canchas=`.
- `?o=` con una palabra por video ("Vi el video del asado."): desde 2026-12-24 solo existe `ig`.
- El mensaje perdido llegaba a las 23:40: desde 2026-12-18 la experiencia arranca a las 21:30.
- Experiencia con entrada "Armá tu complejo", pregunta de las 23:40, nombre del complejo antes de la noche, momento de "Cobrar" un turno dividido y preguntas frecuentes en el cierre: superada por el recorrido del 2026-12-18.
- Wizards viejos de 4 u 8 pasos, con primera reserva, Pagos/MercadoPago y "Terminar sin seña": superados por el alta por toques (2026-11-08) y el refactor del 2026-08-16.
- Registro con apellido/teléfono, confirmación obligatoria antes de la sesión, token de 15 minutos y "repetir contraseña": ya no; hoy el token dura 48 horas y no bloquea.
- `staff_users` creado recién en el primer login: ya no; se crea en el registro.
- Auth por Magic Link para el staff: no; el Magic Link es solo del jugador.
- Tarifa uniforme por cancha sin franjas, y horarios precargados Lun-Dom 08:00-00:00: ya no.
- Google Places con texto libre / búsqueda Georef: lo reemplazó AddressFinder.
- Plan "predio" en el alta: hoy es el plan activo del catálogo.
- `createWizardCourtsAction` y `createOnboardingFirstBookingAction`: ya no existen.
- Checklist con "Datos del complejo" siempre en verde y email a los 7 días: ya no; el email es el de abandono a las 24 h.
- Ajustes con cinco pestañas (Perfil, Reservas, Horarios, Equipo, Facturación): superado por el índice agrupado.
- Ingreso a RIVAL con "Apodo en la cancha" y checkbox +18/Términos reutilizando el login: no está en el código con ese texto.

## No decidido
- Métricas de éxito (registro en menos de 1 minuto, wizard en menos de 20, más del 70% completa, primera reserva online en menos de 24 horas, más del 50% en 7 días) y la secuencia ideal de los primeros 7 días: son objetivos sin medición ni automatización en el código.
- El borrador del alta en el celular no tiene vencimiento.
- Dos envíos simultáneos del alta de la misma cuenta pueden crear dos complejos (no hay lock; afecta solo a ese dueño). (src/modules/onboarding/signup.service.ts)
