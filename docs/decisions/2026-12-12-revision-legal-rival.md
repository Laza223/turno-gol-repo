# Revisión legal de RIVAL y de las páginas legales

**Fecha:** 2026-12-12. **Decide:** Lazar (founder).

## Contexto

El dueño pidió una revisión legal hecha por IA con fuentes oficiales (InfoLEG, SAIJ y la AAIP) sobre las reglas de RIVAL, `/privacidad` y `/terminos`. **No va a consultar a un abogado: esta revisión es la que vale.** Normas: Ley 25.326 (datos personales), Código Civil y Comercial y Ley 24.240 (defensa del consumidor).

## Resumen y qué se cambió

| Tema                        | Veredicto                                        | Cambio                                                                                                                     |
| --------------------------- | ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| Plazos de la Ley 25.326     | Mal puestos en `/privacidad`                     | Acceso: 10 días corridos (art. 14). Supresión y rectificación: 5 días hábiles (art. 16)                                    |
| Disposición 11/2006 (DNPDP) | Derogada por la Res. AAIP 47/2018                | Fuera de `/privacidad` y `/terminos`. Se dice "las medidas de seguridad que exige la normativa vigente de la AAIP"         |
| Inscripción de la base      | "En trámite" sin confirmar                       | Se sacó la frase. No se afirma inscripción ni trámite                                                                      |
| RIVAL en `/privacidad`      | Faltaba                                          | Punto 9: qué se guarda, quién lo ve, la tarjeta, la comparación del nombre de la reserva y los plazos (remite a las reglas) |
| RIVAL en `/terminos`        | Faltaba                                          | Punto 10 para el jugador y un párrafo en la parte del complejo sobre la comparación del nombre                             |
| Reglas de RIVAL             | Ajustes en apodo, invitados, calificaciones, moderación, derechos y tabla de datos | [`docs/rival/reglas-fase1.md`](../rival/reglas-fase1.md) y `/rival/reglas`, versión `rival-fase1-2026-12-12` |
| Aceptación y línea de invitado | Faltaba avisar dónde puede salir el apodo y cómo pedir que se saque a un invitado | Hoja de apodo y hoja "Anotar a un invitado"                                                                |

Las reglas prometen que un Fijo se guarda hasta 12 meses después de su último partido. El borrado por retención lo conservaba sin fecha mientras tuviera miembros, así que se ajustó (`data-retention-cleanup.worker.ts`).

## Reglas para el Sprint 2 (tarjeta 9:16 y post-partido)

Valen aunque la decisión del Sprint 2 (`2026-12-12-rival-fase1-sprint2.md`) diga otra cosa.

1. **Invitados sin cuenta salen como "Invitado" en la tarjeta.** Decisión del dueño; reemplaza "invitados incluidos" de la decisión del Sprint 2.
2. **Nunca el nombre de quien hizo un gol en contra.**
3. **Sin fotos en la tarjeta.**
4. **La baja de cuenta quita goles y Figura** (el marcador queda).
5. **El export de quien anotó invitados no revela datos de terceros** más allá del nombre que esa persona escribió.
6. **El campo de nombre para buscar el turno** queda solo para quien está en la lista o es admin de un Fijo.

Además, por el texto ya publicado:

- Marcador, goles y Figura se guardan 12 meses después del partido: las tablas nuevas tienen que caer con la purga de partidos.
- **A resolver antes de programar el post-partido:** las reglas dicen que el marcador lo ve quien tenga el link **y una cuenta**; la decisión del Sprint 2 lo dejaba visible sin cuenta. Mientras no se cambie el texto, manda el texto.

## Pendientes del dueño

- Averiguar si la base de datos está inscripta ante la AAIP. Si no lo está, inscribirla declarando RIVAL (gratis y online, en argentina.gob.ar/aaip).
- Revisar las cláusulas de transferencia internacional de `/privacidad`.

## Lo que no se pudo verificar

- El texto de la Res. AAIP 47/2018.
- El art. 25 de la Ley 25.326.
- Si todas las cuentas de producción tienen `agreed_to_terms_at` (no se consultó la base).

## Lo que se miró en el código al aplicar (2026-12-12)

- **El panel del complejo no ve el plantel de RIVAL.** Las tablas de Fase 1 no tienen permisos para `turnogol_app` ni policies (migración 130), se leen solo por funciones que exigen sesión de jugador, y ninguna pantalla del panel las llama. El super admin tampoco tiene pantalla para Fase 1.
- **Puede haber cuentas de jugador sin `agreed_to_terms_at`.** La columna admite nulo. El ingreso con Google desde `/ingresar` crea la cuenta sin aceptación y manda a `/aceptar-terminos`, pero nada obliga a pasar por ahí: quien abandona esa pantalla queda con sesión y puede usar la app, RIVAL incluido. Para esas cuentas, "lo declaraste al crear tu cuenta" (regla 1) no es cierto.
- **La foto de perfil se ve en el plantel** (`MatchdayRoster`) para quien tiene cuenta y link. La revisión no la mencionaba; con el OK del dueño se sumó a la tabla de datos de las reglas y al punto de RIVAL de `/privacidad`.
- **No hay herramienta para sacar un apodo, un invitado o un partido de Fase 1** (la moderación del super admin es de v1). Hoy se hace a mano en la base.
- `/privacidad` describe RIVAL Fase 1, no lo que guarda RIVAL v1 (puesto, zona, foto, WhatsApp del partido y reportes).
- `/privacidad` y `/terminos` prometen avisar por mail 30 días antes los cambios sustanciales. Esta tanda no manda ningún aviso, y `CURRENT_TERMS_VERSION` sigue en `v1`.
