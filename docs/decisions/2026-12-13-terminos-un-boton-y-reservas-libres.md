# Decisión: aceptar términos con un solo botón, y ver o cancelar reservas sin aceptar

**Fecha:** 2026-12-13. **Decide:** Lazar (founder).

## Contexto

Entrar con Google desde `/ingresar` creaba una cuenta sin aceptación de términos ni declaración de mayoría de edad, y nada obligaba a pasar por `/aceptar-terminos`. Ahora un guard lo exige (`src/modules/players/terms-gate.ts`), y con eso esa pantalla la ve también gente que ya venía usando la app.

## Qué se decide

- **Un solo botón "Acepto", sin casilla (clickwrap).** Debajo: "Al tocar Acepto confirmás que sos mayor de 18 y aceptás los términos y condiciones", con link a `/terminos`. El servidor sigue exigiendo `terms`. Es el mismo criterio que ya rige en el ingreso desde la reserva ([2026-10-21](2026-10-21-confirmar-sin-casilla-y-modal.md)).
- **Reemplaza, en esta pantalla, la casilla y el texto "declaración jurada" del ADR-012** (`docs/spec/doc11_adrs.md`). La declaración de +18 sigue existiendo; cambia cómo se manifiesta.
- **El registro es `players.agreed_to_terms_at` + `terms_version` + una fila en `audit_logs`** (`player.terms_accepted`, sin complejo, con la versión). Se escribe en un solo lugar (`acceptPlayerTerms`), que usan la pantalla y el alta, y nunca pisa un consentimiento ya dado.
- **Ver y cancelar reservas es libre sin aceptar.** Aceptar se pide para reservar, reintentar la seña, usar RIVAL y escribir datos (perfil, foto, favoritos, reseñas). Quien ya tenía cuenta y entra a ver sus reservas no frena en la pantalla de términos; un alta nueva sí. Siguen libres cerrar sesión, términos, privacidad, la baja de la cuenta y la exportación de datos.

## Límites conocidos

- Las cuentas que aceptaron antes de este cambio no tienen fila en `audit_logs`: su prueba es `agreed_to_terms_at`. No se rellena hacia atrás.
- `audit_logs` se purga a los 24 meses (`data-retention-cleanup`). Pasado ese plazo queda `agreed_to_terms_at`, que vive mientras la cuenta viva y la baja lo borra.
