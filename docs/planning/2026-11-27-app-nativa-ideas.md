# App oficial de TurnoGol (iOS y Android): ideas

Anotado el 2026-11-27. Lazar adelantó que próximamente se va a hacer la app oficial. Todavía no hay spec, fecha ni alcance: esto es solo el lugar donde anotar ideas.

## Ideas

- **Recordatorio de turno al jugador:** un aviso 24 horas antes y otro 2 horas antes. Lazar quiere que la app lo tenga. Antecedente: existió en la web como push (worker `player-reminders`, tabla `player_reminder_sends`, migración 114), con horario silencioso y sin mandar el de 24 horas pegado al de 2; se retiró el 2026-12-01 con todo el push web y el código quedó en el historial de git.
- **Push al staff:** reserva nueva, cancelación y agenda del día en el celular del dueño y el encargado. El push web se eliminó el 2026-12-01 porque nunca anduvo de forma confiable ([decisión](../decisions/2026-12-01-fin-de-push-y-avisos-por-whatsapp.md)); vuelve solo con la app nativa. Origen: [`2026-11-16-push-urgente-permiso-y-recordatorio-jugador.md`](../decisions/2026-11-16-push-urgente-permiso-y-recordatorio-jugador.md); estado actual: [`2026-11-27-prueba-30-dias-y-precios.md`](../decisions/2026-11-27-prueba-30-dias-y-precios.md).
