## 1. Puntaje

1. Visibilidad del estado: 2. El cupo se ve bien, pero el primer "Voy" no confirma nada (F1) y bajarse puede no avisar (F14).
2. Lenguaje del mundo real: 3. Habla de fútbol; fallan "reclamar", "invitado" y "carta".
3. Control y libertad: 3. Las hojas se cierran y hay "Me bajo".
4. Consistencia: 2. El botón cambia según haya sesión, y la barra y el tema cambian según quién entra.
5. Prevención de errores: 2. "Me bajo" es directo y la salida de la lista queda oculta.
6. Reconocer antes que recordar: 3. Todo tiene texto; "Reclamar" queda bajo el pliegue.
7. Eficiencia: 3. Al volver del login se anota solo.
8. Minimalismo: 2. "Pasar link", barra, selector y gestión compiten con "Voy"; el cupo se repite tres veces.
9. Recuperación de errores: 3. Los textos son claros; turno cancelado no da salida.
10. Ayuda: 3. Hay ayudas en contexto, algunas fuera de vista.

**Total: 26/40 (Aceptable).** Carga mental: 3 fallas de 8 (foco único, momento del cuestionario, lista de nombres con más de 4 opciones).

## 2. Veredicto

Está hecho para este producto: cancha dibujada, cupo, banco y mensajes para el grupo.
Lo mejor: día, hora, cuántos faltan y "Voy" se entienden al toque.
Lo peor: el que llega no sabe si quedó anotado, y el que está en la lista pegada de WhatsApp da vueltas.

**Toques hasta quedar anotado** (contados en el código):
- Google, sin lista: Voy, Google, cuenta, "Listo, voy" = **4**. Después "Saltar" (5) o contestar el cuestionario (9).
- Google, estando en la lista: **6**.
- Email: **8**, más escribir el mail y cambiar de app.
- Decisiones: jugador o arquero, Google o email, cuenta, apodo, contestar o saltar.

## 3. Lo que funciona

- El botón fijo de 52 a 54 px, con "Voy" como única acción verde de la pantalla.
- El login vuelve al partido y completa la intención, también desde el link del mail.
- En la lista, el nombre parecido al tuyo va primero; y "Subió X del banco" ya trae el WhatsApp armado.

## 4. Hallazgos

Base (B): `src/app/(player)/rival/`. M = `B/cancha/[code]/matchday/`.

| ID | P | H | Dónde | Qué pasa | Arreglo | Comando |
|---|---|---|---|---|---|---|
| F1 | P1 | 1 | M/MatchdayView.tsx:222,397; M/ProfileSheet.tsx:49,140 | Tras "Listo, voy" salta "Armamos tu carta..." sin decir que quedó anotado. Puede creer que falta contestar. | Título "Ya estás anotado" y debajo "Si querés, contestá 4 preguntas para armar equipos parejos". Cambiar cuándo se abre necesita OK del dueño. | clarify |
| F2 | P1 | 4 | M/MatchdayPage.tsx:65,87 | Sin sesión y cancha llena dice "Voy al banco", aunque la llenó la lista pegada y su lugar está guardado. Con sesión dice "Voy". El mensaje del grupo pide elegir el nombre. | Sin sesión y llena: "Ya estoy en la lista" y "Voy al banco". | clarify |
| F3 | P1 | 5 | M/GuestSheets.tsx:282-309 | "¿Ya estás en la lista?" pone "No estoy en la lista, voy" debajo de todos los nombres. Con 6 o 7 o más queda fuera de la hoja (calculado con 85dvh, sin foto). El que no está se traba. | Botón fijo al pie de la hoja, o arriba de los nombres. | layout |
| F4 | P1 | 5 | M/MatchdayView.tsx:702; foto anotado-organizador | "Me bajo" sin invitados baja de un toque, justo donde estaba "Arquero". Con banco, otro sube y le llega mail; al volver quedás último. | Confirmar: "¿Te bajás? Tu lugar puede pasar a otro". | harden |
| F5 | P2 | 8 | components/site/PlayerBottomNav.tsx:98-105 (en `src/`) | Quien no está en la lista de RIVAL (todo recién llegado, salvo lista `*`, y aun así sin sesión) ve la barra Canchas/Rival/Reservas/Cuenta bajo el botón. Resta unos 78 px y ofrece 4 salidas. Sin foto. | Ocultarla en La cancha para todos. | distill |
| F6 | P2 | 1 | M/MatchdayRoster.tsx:99,160; foto sin-sesion | Sin sesión: círculos y barras grises que parecen carga. "Los nombres se ven al entrar" solo está en Lista. | Poner esa frase también sobre la cancha. | clarify |
| F7 | P2 | 6 | M/MatchdayView.tsx:644; foto sin-sesion__entera | "Reclamar mi lugar" es un link chico debajo de la cancha y del banco; no se ve al abrir. | Subirlo junto al cupo: "Ya estoy en la lista". | layout |
| F8 | P2 | 6 | M/MatchdayView.tsx:304,712 | Elige "Santi", confirma "¿Sos Santi?" y después le piden apodo con el nombre de la cuenta: doble confirmación. | Una sola hoja "¿Sos Santi?" con el apodo cargado con ese nombre. | distill |
| F9 | P2 | 2 | M/MatchdayDock.tsx:152; M/MatchdayPage.tsx:91 | "Arquero" al lado de "Voy · Jugador" no parece un botón para anotarse. | "Voy al arco". | clarify |
| F10 | P2 | 8 | M/MatchdaySections.tsx:50; foto sin-sesion | "Pasar link" es lo primero arriba a la derecha para alguien que todavía no entró. | Mostrarlo solo con sesión y anotado. | distill |
| F11 | P2 | 9 | M/MatchdayDock.tsx:42,53; M/MatchdaySections.tsx:103; foto turno-cancelado__entera | Turno cancelado: sigue "faltan 2" y "Libre", sin ninguna salida. Al anotado le sigue diciendo "Vas" en verde. | Sacar cupo y libres, decir "Hablá con quien armó el partido" y apagar el "Vas". | harden |
| F12 | P2 | 8 | M/MatchdaySections.tsx:171-202; foto anotado-organizador | Armar equipos, + Invitado y "Cancelar partido" en rojo empujan el plantel. | Cancelar al final de la página. | layout |
| F13 | P2 | 2 | M/GuestSheets.tsx:82,182; foto rotan-el-arco-invitado | Con el campo vacío dice 'Se ve como "Rahul · Amigo de Nico"'. ¿Quién es Rahul? | No mostrar la línea hasta que escriba. | polish |
| F14 | P2 | 1 | M/MatchdayView.tsx:330 | Si nadie sube del banco, bajarse no muestra ningún aviso. | "Listo, te bajaste". | harden |
| F15 | P3 | 7 | M/ProfileSheet.tsx:125; foto cuestionario-completo | Hoja "¡Listo!" con un toque más. | Cerrar sola y avisar. | distill |
| F16 | P3 | 1 | M/MatchdayView.tsx:715 | Si cierra la hoja del apodo vuelve de Google sin quedar anotado y sin aviso. | "Todavía no estás anotado". | harden |
| F17 | P3 | 4 | `src/app/(public)/[slug]/reservar/components/LoginGate.tsx:424` | El login sigue el tema del teléfono: hoja clara sobre la pantalla marina (sin foto). | Usar la piel de RIVAL. | polish |
| F18 | P3 | 7 | mismo archivo:343,353 | El ojo va al verde "Continuar con mi email", el camino de 8 toques. Afecta también la reserva. | Destacar Google en RIVAL. | layout |
| F19 | P3 | 2 | M/MatchdaySections.tsx:261; M/GuestSheets.tsx:275 | "Reclamar" suena a queja y hay dos títulos para lo mismo. | "¿Ya estás en la lista?" y "Soy uno de esos". | clarify |
| F20 | P3 | 2 | `B/stadium/stadium.css:436`; fotos primer-ingreso, f-8-en-lista | "Familiar d...", "Amigo de ...": no se lee. | "De Nico". | typeset |
| F21 | P3 | 8 | foto completo-con-banco | "Cancha completa · 10/10" se parte en dos renglones. | "Completa · 10/10". | adapt |
| F22 | P3 | 1 | M/MatchdayView.tsx:403; foto tope-de-invitados | Con 3 invitados, "+ Invitado" desaparece sin explicación. | "Ya anotaste 3, el máximo". | clarify |
| F23 | P3 | 2 | M/MatchdayRoster.tsx:267 | "Volver a invitado" no se entiende. | "No era él". | clarify |

## 5. Personas

**Casey (apurado, una mano).** Toca "Voy", Google, cuenta, apodo. Aparece un cuestionario, vuelve a WhatsApp sin cerrar y no sabe si quedó (F1). Más tarde toca donde estaba "Arquero" y se baja (F4).

**Jordan (primera vez).** Ve grises y espera que cargue (F6). Duda qué es "Arquero" (F9) y toca "Pasar link" creyendo que así se suma (F10).

**Santi, del grupo, ya en la lista pegada.** Ve "Cancha completa" y "Voy al banco" (F2). No ve "Reclamar" (F7). Si sigue, elige su nombre, confirma y vuelve a confirmar con otro nombre cargado (F8). Su amigo que no está en la lista no encuentra cómo seguir (F3).

## 6. Lo que no pude comprobar

- No hay fotos del login, la hoja del apodo ni "¿Ya estás en la lista?": los juzgué por código. Las fotos `voy-*` muestran el estado final, no la hoja.
- Celular real, navegador interno de Instagram, pantallas extra de Google y la vista previa del link en WhatsApp. En código, esa imagen usa degradé esmeralda y no el estilo de RIVAL (`B/p/[code]/opengraph-image.tsx:19`).
- El link viejo de partido (`RivalVoyGate`, `MatchView`): sin fotos, no lo puntué. En código, el primer "Voy" ahí puede pedir además posición y zona (`src/modules/rival/rival-join-rule.ts`). Cuánto se usa depende de `RIVAL_V2_ALLOWLIST`, que no se ve desde el repo.
