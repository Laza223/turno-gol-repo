---
paths:
  - "src/modules/rival/**"
  - "src/app/**/rival/**"
  - "docs/producto/rival.md"
---

# RIVAL

RIVAL es el lado jugador de TurnoGol (misma cuenta, misma web), no solo "buscar rival". Visión, vetos levantados y condiciones: `docs/producto/rival.md`. Lo construido es v1 más la Fase 1 parcial (migr. 130 a 151: que Hoy no esconda partidos propios, rotar el arco, la lista de WhatsApp al armar, marcos y logros, suspender y soltar un turno, bloquear y denunciar, Tu Carta, partidos, avisos "Se busca", Fijos con su tabla privada, equipos, resultados, Hoy, Mi Club y el partido de club con resultado oficial), detrás del flag global `rival` (`rival.flags.ts`, sin override por complejo). La Fase 1 exige además la lista `RIVAL_V2_ALLOWLIST` (emails, o `*` para todos; vacía = apagada). Todavía NO existen tablas públicas, media, perfil público, push ni texto de IA: hoy todo en RIVAL es privado.

- **Qué cuenta:** solo el partido oficial: turno en la grilla de un complejo TurnoGol y resultado confirmado por los dos clubes (capitán o subcapitán de cada uno; migr. 140). Si no coinciden, no cuenta: nadie define, tampoco el encargado. Nunca tablas públicas ni media sobre datos auto-reportados (la tabla privada de un Fijo usa el marcador que carga quien armó, con turno vinculado).
- **Privado por defecto:** aparecer en una tabla, hacer pública la media o la figurita y entrar a Versus es opt-in, con consentimiento por finalidad (Ley 25.326).
- **Lo positivo es público, lo negativo es privado o no existe.** Las tablas individuales PÚBLICAS muestran solo la parte de arriba (la tabla de un Fijo es privada, la ven sus miembros y los muestra a todos, sin derrotas ni ausencias); "¿volverían a jugar?" nunca muestra lo negativo.
- **Marcos y logros** (migr. 147): no se pierden. Quien borre `rival_matchdays` llama antes a `rival_card_bank` en la misma transacción. Los umbrales están en `rival_card_award` y en `card-awards.ts`: se cambian juntos. Los dibujos (`public/brand-assets/rival/carta/`) los usan la pantalla (`carta.css`) y la imagen (`player-card-plate.tsx`).
- **Tu Carta** (migr. 144): la lee solo su dueño, y ninguna función que la app pueda ejecutar recibe de quién. La división no se muestra nunca (decisión 2026-12-22). Es una excepción acotada a "media solo con partido oficial": suma partidos con turno vinculado aunque el marcador lo cargue quien armó, porque la ve solo él y la comparte él. Su imagen es la única con foto, la propia; las tarjetas de resultados siguen sin fotos.
- **Bloquear y denunciar** (migr. 145): se señala a una persona por el lugar donde se la ve (nunca por `player_id`), los motivos son cerrados y ninguna denuncia tiene efecto automático. Toda pantalla o función nueva que muestre un aviso o permita postularse respeta `rival_blocked_pair`.
- **Suspender** (migr. 146): toda Server Action nueva de RIVAL pasa por un guard que llama a `suspensionStop`, y se clasifica en `tests/unit/rival-suspension-actions.test.ts`. Lo que muestre avisos o partidos publicados deja afuera a un suspendido (`rival_is_suspended`).
- **Sin texto libre sobre personas.** Los únicos textos libres sobre una persona o club son el nombre del club (moderado), el nombre propio de un Fijo (privado, filtrado en `name-filter.ts`, nunca sin sesión), el apodo propio (`rival_player_cards.nickname`) y el nombre de invitado de la Fase 1 (`rival_matchday_entries.guest_name`), todos con CHECK; apodo e invitado además con retención (invitados 30 días). El texto de la IA (tapa, historia, Diario, informe del DT) no nombra jugadores: habla de clubes y resultados. Votos: la propuesta es guardar el resultado, no quién votó a quién.
- **Sigue vetado:** notas de una persona a otra, escrache y ausencias visibles, karma canjeable, plata entre jugadores, apuestas, precio en la tarjeta, feed de publicaciones, chat, geolocalización, menores de 18. Push solo con la app nativa. Las tablas viejas de partidos abiertos no se resucitan.
- **Números reales o nada** en copy y tarjetas. Nunca prometer "te traemos jugadores".
- **Torneos no es parte de RIVAL:** no se prende `tournaments` ni hay copas de RIVAL; un organizador de torneos sería otro producto, más adelante.
- **Levantar un veto no es construir ya:** cada ola entra con su puerta de densidad, su spec y el OK del dueño.
