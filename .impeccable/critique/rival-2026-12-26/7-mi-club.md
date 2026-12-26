## 1. Puntaje

1. Estado del sistema: 2. Buen contador; el plazo desaparece y Mi Club no muestra el partido que viene (F7, F10).
2. Lenguaje real: 3. "Fichar", "plantel", "¿Salió así?"; "oficial" y "club" no se explican (F4).
3. Control y libertad: 2. No se corrige el resultado propio y "atrás" borra lo cargado al fundar (F11, F15).
4. Consistencia: 2. Dos "Pasar link" distintos e ingreso distinto al resto de RIVAL (F1, F8).
5. Prevención de errores: 2. Confirmaciones de salir o sacar muy bien; las reglas que importan llegan tarde (F2, F3).
6. Reconocer sin recordar: 2. El link para fichar queda detrás de un ícono (F6).
7. Eficiencia: 3. Número ya elegido y fichaje en un toque.
8. Estética y minimalismo: 3. Un botón claro por pantalla, algo de repetición (F20).
9. Recuperación de errores: 2. Link vencido u otro club, excelente; hay bloqueos sin salida (F14).
10. Ayuda: 2. Buenas frases en el momento; falta para qué sirve un club (F4).

**Total: 23/40 (Aceptable).**

## 2. Veredicto

Se nota hecho para este producto: escudo, camiseta, dorsal, fichaje y "¿Salió así?". Lo mejor es el fichaje y las pantallas de "no podés, y por qué". Lo peor: el amigo sin cuenta puede quedar trabado al ingresar, y las reglas que deciden si algo cuenta llegan tarde o tapadas.

Las tres preguntas: club contra grupo **no se entiende** (F4). Qué falta para ser oficial se ve como contador, pero no para qué ni hasta cuándo (F5, F10). Las esperas **se entienden**, con fecha y días.

## 3. Lo que funciona

- Fichar: número libre preseleccionado, "Fichar con el N" y la espera de 7 días avisada antes (`FicharView.tsx:317-342`).
- Link vencido, otro club, plantel completo y pase dicen qué pasó y qué hacer.
- "¿Salió así?": marcador grande, dos opciones y "no se puede cambiar" antes de tocar. El oficial termina en compartir.

## 4. Hallazgos

Rutas desde `src/app/(player)/rival/`. CMV = `cancha/[code]/club/ClubMatchView.tsx`.

| ID | P | H | Dónde y foto | Qué pasa y a quién | Arreglo | Comando |
|---|---|---|---|---|---|---|
| F1 | P0 | 4,9 | `fichar/[token]/page.tsx:43`; `src/modules/auth/auth.service.ts:101`; `(auth)/ingresar/IngresarForm.tsx:44`; sin-cuenta | El amigo sin cuenta va a `/ingresar`, donde el mail solo sirve para cuentas existentes: no le llega nada. La salida ofrecida ("armá tu primer partido") pierde el link. Con Google pasa. | Usar `RivalEntryGate`, como el partido de club: crea la cuenta y vuelve al link | harden |
| F2 | P1 | 5 | CMV:632, 763; migr. 140:555 | "Cada club necesita N anotados" sale cuando el partido terminó y ya nadie puede anotarse. Jugaron y no cuenta. | Antes de la hora: "Para que cuente, mínimo 3 por club" | clarify |
| F3 | P1 | 5 | CMV:394-427, 748 (sin foto) | "Sí, confirmar" abre otra hoja que dice "Si querés, sumá los goles", con otro "Sí, confirmar". El rival cree que ya está, cierra y no confirmó. | "Sí, salió así", y en la hoja "Falta un toque" + "Confirmar resultado" | clarify |
| F4 | P1 | 2,10 | `club/ClubView.tsx:78, 169`; sin-club | Nada dice para qué es un club ni en qué se diferencia del grupo de siempre. La hoja del apodo además habla de "tu grupo". | "Un club es para jugarle a otros clubes. Tu grupo de siempre sigue en Mis Fijos." | onboard |
| F5 | P1 | 5 | `club/ClubMoment.tsx:81, 164`; `stadium/stadium.css:51`; fundado | El único aviso de los 14 días queda tapado por los botones. Antes de fundar no se dice. "El nombre queda libre" no dice que el club se cierra. | "Juntá 5 en 14 días o el club se cierra", arriba del contador y antes de fundar | layout |
| F6 | P1 | 6 | `ClubView.tsx:253, 316`; oficial-capitan__entera | Ya oficial, desaparece "Pasar link". El texto dice "pasale el link", pero hay que adivinar: ícono sin nombre, Ajustes, Link. | Botón secundario "Pasar link para fichar" | layout |
| F7 | P1 | 1,6 | `club/page.tsx:54-66`; `hoy/page.tsx:65`; oficial-jugador | Mi Club no muestra el próximo partido ni el resultado pendiente. Quien está fuera de la lista de RIVAL tampoco tiene Hoy. | Tarjeta arriba: "Jueves 22:00 vs X" o "Confirmá el resultado" (`getClubHome` ya existe) | layout |
| F8 | P2 | 4,5 | CMV:1035, 1059 | Conviven "Pasar link" y "Pasar link al otro capitán". Si manda el de arriba, el rival no puede aceptar. | Arriba: "Llamar a los míos" | clarify |
| F9 | P2 | 5 | CMV:1034, 844; salio-asi, oficial | Con el partido jugado sigue "Pasar link": "se anotan con un toque". | Ocultarlo después de la hora | harden |
| F10 | P2 | 1 | `src/modules/rival/club-display.ts:45-47`; en-formacion | Con 4 de 5 desaparecen los días. Antes, "Quedan 11 días" no dice para qué. | "Falta 1 · quedan 3 días"; "11 días para llegar a 5" | clarify |
| F11 | P2 | 3,5 | CMV:282, 356, 594; migr. 140:892; cargar-resultado | Se guarda 0-0 sin tocar nada, y quien cargó no puede corregir. No lo avisa. | Pedir "¿Fue 0 a 0?"; en la espera: "¿Te equivocaste? Pediles que toquen Corregir" | harden |
| F12 | P2 | 5 | CMV:739-757; salio-asi | Quien confirma no ve hasta cuándo, y en la segunda vuelta "Corregir" anula sin avisar. | "Confirmá antes del 20"; "Si tampoco coinciden, no cuenta" | clarify |
| F13 | P2 | 2 | `cancha/[code]/club/ClubMatchPage.tsx:81-92` | El rival sin sesión viene a confirmar y lee "anotarte". | Si ya se jugó: "Ingresá para confirmar el resultado" | clarify |
| F14 | P2 | 9 | CMV:485-491, 537 | "Tenés que estar en un club oficial", "necesita 5", "Pasáselo": sin ningún botón. | "Ir a Mi Club" o "Pasárselo a mi capitán" | harden |
| F15 | P2 | 3 | `club/fundar/FoundWizard.tsx:57, 158` | Los pasos no están en el historial: el "atrás" del celular borra todo. | Un paso en el historial por pantalla | harden |
| F16 | P2 | 2 | CMV:360, 890 | "Guardar y avisarle" no avisa: abre otra hoja para mandar WhatsApp. | "Guardar resultado" y después "Avisale" | clarify |
| F17 | P3 | 1 | `ClubView.tsx:253` | Link pausado: el botón desaparece y el texto sigue "pasale el link". | "Link pausado" + "Activar" | harden |
| F18 | P3 | 8 | `stadium.css:146-152`; con-rival, CrestEditor/en-formacion | Se ve texto a través de "Me bajo" y de "Guardar" apagado. | Fondo opaco en el pie | polish |
| F19 | P3 | 4 | CMV:1141; `matchday/MatchdaySections.tsx:198` | "Cancelar partido" va en verde; en el otro partido, en rojo. | `rs-ghost--danger` | polish |
| F20 | P3 | 8 | `ClubView.tsx:128-150`; fundar-en-espera | Titula "Fundá tu club" cuando no puede, y repite la fecha. | "Podés fundar otro el 13 de enero", sin botón apagado | distill |
| F21 | P3 | 2 | `club/escudo/CrestEditor.tsx`; migr. 139:883 | Cambiar solo el complejo local también gasta el cambio de 30 días; no lo dice. | Nombrarlo en la frase | clarify |
| F22 | P3 | 1 | CMV:587, 603 | Vencidos los 7 días queda "Falta confirmar" o "Turno reservado" para siempre. | "Venció el plazo: no cuenta" | harden |

## 5. Personas

- **Casey (capitán, una mano, lo interrumpen):** en el paso 2 desliza atrás y pierde todo (F15). Funda y no llega a leer el plazo (F5). Ya oficial, quiere sumar al sexto y el botón no está (F6).
- **Jordan (primera vez):** ve "Fundá tu club" y no sabe en qué cambia contra su Fijo (F4). Para desafiar toca el "Pasar link" de arriba (F8). Toca "Sí, confirmar", lee "si querés", cierra y no confirmó (F3).
- **El que llega por WhatsApp sin cuenta:** link, "Ingresar", pone su mail, no llega nada, toca "armá tu primer partido" y pierde el club (F1).

## 6. Lo que no pude comprobar

- Sin foto, leído en el código: pasos 1 a 3 de fundar (la única foto es el festejo), elegir número (`elegir-numero.png` muestra el festejo), hoja de confirmar, Ajustes, menú de jugador, salir, y la espera de quien cargó.
- Sin navegador ni celular: F5 al scrollear (por las medidas, 96 px de relleno contra unos 138 de pie, el segundo renglón seguiría tapado), teclado de iOS con el pie fijo, vuelta al link tras crear cuenta con Google y contraste.
- La shell rechazó dos lecturas por las rutas con corchetes (no podía descartar la regla de `secrets/`); leí esos archivos de código con Read.
