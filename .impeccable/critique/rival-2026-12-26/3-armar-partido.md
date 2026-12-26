## Juicio A: flujo 3, Armar partido

Rutas relativas a `src/app/(player)/rival/` (`…/` es `cancha/[code]/matchday/`). Solo lectura.

### Toques y primera pantalla
- **Recién reservó:** "Armar partido", "Crear y pasar el link", "Pasar al grupo por WhatsApp". Son 3 toques (4 la primera vez, por el apodo), ninguna decisión obligatoria, más elegir el chat y enviar. Sin deslizar ve turno, tipo, arco, cancha y botón. La lista queda tapada.
- **Anotado por teléfono:** unos 7 u 8 toques y varios deslizamientos. Sin deslizar ve tipo, formato, arco, cancha y medio renglón de días. **No ve hora, complejo, aviso ni lista.**
- **Carga mental:** baja con reserva; alta sin reserva (falla 5 de 8).
- **Se entiende:** la cancha a medias (F10), pegar la lista bien pero se encuentra poco (F9), el turno encontrado muy bien pero su búsqueda falla (F3).

### 1. Puntaje
1. Estado del sistema: 3, hay "Armando…", "Buscando…" y confirmaciones.
2. Mundo real: 3, "grilla" y "+" confunden.
3. Control: 2, F8 y F19.
4. Consistencia: 2, F5, F8 y F11.
5. Prevención de errores: 1, F1, F2, F3 y F7.
6. Reconocer antes que recordar: 3, el complejo se busca en una lista sin recientes.
7. Atajos: 3, reserva precargada, Fijo y lista pegada.
8. Minimalismo: 2, lo secundario ocupa la primera pantalla.
9. Recuperación de errores: 3, textos claros.
10. Ayuda: 3, hay pistas en el lugar.

**Total: 25/40 (Aceptable).**

### 2. Veredicto
Se nota hecho para esto: la lista de WhatsApp, "Rotamos el arco" y el turno del encargado no sirven para otro producto.
Lo mejor es el camino desde la reserva.
Lo peor es el camino sin reserva: crea partidos con datos que nadie eligió.

### 3. Lo que funciona
- Desde la reserva llega todo puesto.
- La lista desprolija se vuelve nombres tocables, "sin contarte a vos", y aparece en la cancha.
- "¡Partido armado!" muestra el mensaje exacto y un botón verde de WhatsApp. Sin turno, La cancha deja "Vincular turno" a la vista.

### 4. Hallazgos

| ID | P | H | Dónde | Qué pasa y a quién le duele | Arreglo | Comando |
|---|---|---|---|---|---|---|
| F1 | P1 | 5 | `armar/ArmarForm.tsx:312-411`; `sin-turno.png` | El botón está activo con hora y complejo fuera de pantalla. Puede mandar al grupo un partido equivocado, y después solo puede cancelarlo | Sin reserva: complejo, día y hora arriba. Botón apagado "Elegí la hora" hasta elegirla | layout |
| F2 | P1 | 5 | `armar/ArmarForm.tsx:119`; `src/modules/rival/rival.service.ts:805` | El complejo por defecto es el primero alfabético de toda la plataforma | El último donde reservó o jugó; si no hay, "Elegí tu complejo" | harden |
| F3 | P1 | 5 | `armar/ArmarForm.tsx:171-173, 354-369` | Solo busca si toca la hora: si la puesta ya era la suya, lee "sin turno". Y como el complejo va debajo, busca en el equivocado y gasta 1 de 5 intentos diarios | Buscar cuando la persona eligió complejo, día y hora, en ese orden | harden |
| F4 | P1 | 3 | `armar/ListSheet.tsx:197-210`; `lista-mas-larga.png` | Con 11 nombres, "Sumar a los N" queda fuera de la hoja: parece que no hay cómo seguir | Botón fijo al pie y cuadro de texto más bajo una vez leído | adapt |
| F5 | P2 | 4 | `ListSheet.tsx:47,103-109`; `armar.css:353-359` | "No entra" se ve tachado igual que "lo saqué". Tocarlo no cambia nada a la vista | Estado propio "No entra" en ámbar, o subir el cupo solo | harden |
| F6 | P2 | 7 | `ArmarForm.tsx:159-163`; `lista-en-la-cancha__entera.png` | Arranca en la primera hora libre (12:30). Para llegar a las 21:00 hay que deslizar mucho | Sin hora puesta, con la tira abierta en las 19:00 | layout |
| F7 | P2 | 5 | `ArmarForm.tsx:150-157`; `src/modules/rival/rival-hours.ts:24-28` | Complejo cerrado ese día: ofrece todas las horas, desde 00:00, sin avisar (ignora `reason`) | "Ese día el complejo no abre. Elegí otro." | harden |
| F8 | P2 | 3 | `ArmarGridLink.tsx:167,246`; `no-es-mi-turno.png` | "No es mi turno" no ofrece buscar por nombre ni deshacer. En La cancha, "No es este" sí pide el nombre | Mostrar el campo de nombre | harden |
| F9 | P2 | 6 | `ArmarForm.tsx:396`; `con-turno.png` | "¿Ya tenés la lista?" va al final, tapada o fuera de pantalla | Subirla arriba de la cancha: "Pegá la lista del grupo" | layout |
| F10 | P2 | 2 | `ArmarPitch.tsx:109,124`; `ArmarSections.tsx:198` | "+" parece "sumar jugador" pero me mueve a mí. El puesto no se guarda y rotando no significa nada. La instrucción va debajo | Círculos sin "+" y arriba "Vos jugás. Si atajás, tocá un arco" | clarify |
| F11 | P2 | 4 | `ArmarSections.tsx:341,358`; `lista-que-acompania__entera.png` | "12 de 12 en la lista" y abajo "11 de la lista" | "12 en cancha, con vos" y "11 que pegaste" | clarify |
| F12 | P2 | 5 | `ListSheet.tsx:224`; `pegar-la-lista.png` | La frase de mayores de 18 queda debajo del botón y fuera de pantalla: confirma sin leerla | Ponerla arriba del botón | layout |
| F13 | P2 | 5 | `armar.css:207-208` | "Lo armo pero no juego" mide 32 px | 44 px | adapt |
| F14 | P3 | 8 | `ArmarSections.tsx:369-372` | Tres oraciones: "Pasá el link" cuando todavía no hay link, y "Carta" sin explicar | Borrarlas | distill |
| F15 | P3 | 9 | `ArmarForm.tsx:411`; sin foto | Hoy sin horarios: botón apagado y el motivo fuera de pantalla | Arrancar en el primer día con horas | harden |
| F16 | P3 | 2 | `ArmarGridLink.tsx:192`; `…/LinkSheets.tsx:291,352` | "Grilla" es palabra del panel; "Vincular" es fría | "Buscamos tu turno en X"; "Sumar mi turno" | clarify |
| F17 | P3 | 8 | `…/LinkSheets.tsx:60,342`; `vincular-por-nombre.png`, `hoja-vincular-campo-de-nombre.png` | Cancha y formato repetidos; la nota de "si cambia la hora" sale aun sin turno | Título "¿Es este?"; nota solo con turno | distill |
| F18 | P3 | 8 | `src/modules/rival/matchday-share.ts:44-50` | El mensaje con turno repite complejo, día y hora | Título y fecha una sola vez | clarify |
| F19 | P3 | 3 | `ArmarForm.tsx:290` | La flecha va siempre a `/rival`, no de donde vino, y se pierde lo cargado | Volver atrás | harden |
| F20 | P3 | 5 | `armar.css:171-173`; `cancha-de-once.png` | En cancha grande cada lugar mide 36 px de ancho | Más ancho o menos filas | adapt |

### 5. Personas
- **Casey (una mano, apurada), turno por teléfono:** ve la cancha y el botón verde y toca "Crear y pasar el link". Sale con la hora de muestra y el primer complejo (F1, F2). Si es cuidadosa, desliza, elige hora antes que complejo y recibe "No encontramos un turno" del lugar equivocado (F3).
- **Jordan (primera vez):** toca los "+" para anotar a sus amigos y solo ve moverse "Vos" (F10). No llega a la lista porque no la ve (F9).
- **El organizador que viene de WhatsApp con 14 anotados:** encuentra la fila abajo, toca "Pegar", tiene que mantener apretado el cuadro y pegar, deja F5 puesto, ve nombres tachados que no responden (F5) y no ve el botón (F4).

### 6. Lo que no pude comprobar
- En celular real: si el teclado tapa la hoja, el pegado y la lista nativa de complejos.
- Si al ir a copiar la lista en WhatsApp se pierde lo cargado, sobre todo en su navegador interno.
- Si "Encontramos tu turno" aparece tapado justo después de tocar la hora (el botón no cambia de texto).
- Cuántos complejos hay hoy en la lista de producción, cuánto se tarda de verdad y el lector de pantalla.
- F7 y F15 salen solo del código; no hay foto de esos estados.
