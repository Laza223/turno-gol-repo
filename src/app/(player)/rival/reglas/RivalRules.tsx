import Link from 'next/link'
import type { ReactNode } from 'react'
import { RivalScreen } from '../RivalScreen'

/**
 * Las reglas de RIVAL, en el vidrio del portal. El texto sale de `docs/producto/rival.md`
 * (con la revisión legal del 2026-12-12 aplicada): si cambia allá se copia acá, y si cambia de
 * fondo después de que alguien lo aceptó, sube `RIVAL_CARD_TERMS_VERSION`.
 */

const PRIVACY_MAIL = (
  <a href="mailto:privacidad@turnogol.app" className="underline underline-offset-2">
    privacidad@turnogol.app
  </a>
)

const RULES: { id: string; text: ReactNode }[] = [
  {
    id: 'edad',
    text: 'RIVAL es para mayores de 18 años. Lo declaraste al crear tu cuenta de TurnoGol.',
  },
  {
    id: 'apodo',
    text: 'Tu apodo es lo único que se publica de lo que escribís sobre vos. Lo ven los del partido y, si tu grupo comparte la tarjeta con destacados, puede salir ahí. Nada ofensivo, nada que identifique a otra persona y nada de datos de contacto. La única excepción es el nombre de un invitado.',
  },
  {
    id: 'invitados',
    text: (
      <>
        Podés anotar hasta 3 invitados sin cuenta, solo con su nombre de pila. Antes de anotarlo,
        avisale. Tiene que ser mayor de 18. Si no quiere figurar, escribinos a {PRIVACY_MAIL} y lo
        sacamos. Lo podés sacar vos cuando quieras, o él puede reclamar su lugar con su cuenta. Si
        te bajás, tus invitados sin reclamar salen con vos.
      </>
    ),
  },
  {
    id: 'lista',
    text: 'Si armás el partido, podés pegar la lista de WhatsApp y sumar a todos los que entren en la cancha. Valen las mismas reglas que para un invitado: que sean mayores de 18 y que les hayas avisado. Guardamos solo el nombre de pila, con la inicial del apellido si hay dos iguales, y si ataja. El mensaje no se guarda ni sale de tu teléfono. Si te bajás, los de la lista siguen en el partido.',
  },
  {
    id: 'carta',
    text: 'Tu Carta suma tus partidos de los últimos 12 meses con turno reservado, los que ganaste, las veces que fuiste Figura, tus goles y tus semanas seguidas jugando. También guarda los marcos y los logros que ganaste, cuándo los ganaste y cuántos partidos jugaste en total. Eso no se pierde: queda hasta que borres tu cuenta. La ves solo vos. Si la compartís, la imagen la ve quien la reciba, con tu marco y los logros que pusiste. Si tenés foto, sale en la imagen, y la podés sacar antes de compartir. Si elegiste una cara dibujada, sale esa.',
  },
  {
    id: 'fijo-tabla',
    text: 'Cuando te anotás en una fecha de un Fijo, entrás a ese grupo. Los que están en el grupo ven tus puntos, partidos jugados, victorias, racha y goles en la tabla, y los resultados anteriores. La tabla y el plantel no los ve nadie más. Cada resultado lo ve también quien tenga el link de esa fecha y una cuenta. La tabla no cuenta derrotas ni ausencias. En los resultados se ven también los goles y la Figura.',
  },
  {
    id: 'fijo-salir',
    text: 'Podés salir del grupo cuando quieras. Dejás de aparecer en la tabla y, si volvés, aparecés de nuevo con lo que jugaste.',
  },
  {
    id: 'fijo-sacado',
    text: 'Si un admin te saca del grupo, salís también de las fechas que todavía no se jugaron, con tus invitados sin reclamar. Si eras titular, sube el primero del banco. Si habías armado una fecha, ya no la manejás. Si te vas vos, seguís anotado hasta que te bajes.',
  },
  {
    id: 'fijo-nombre',
    text: (
      <>
        El nombre del grupo no puede ser el de una persona ni un insulto. Si ves uno que no cumple,
        escribinos a {PRIVACY_MAIL} y lo sacamos.
      </>
    ),
  },
  {
    id: 'club-plantel',
    text: 'En un club, tu apodo, tu número y tu rol los ven tus compañeros de plantel. Si jugás un partido del club, tu apodo y tu número también los ve quien tenga el link del partido y una cuenta.',
  },
  {
    id: 'club-oficial',
    text: 'Un club nace en formación y es oficial cuando llega a 5 fichados. Si no llega en 14 días, se cierra y el nombre queda libre. Un club oficial que se queda sin nadie guarda el nombre 90 días.',
  },
  {
    id: 'club-uno',
    text: 'Se juega en un solo club a la vez. Si te vas o te sacan de un club oficial, esperás 7 días para fichar en otro. Si fundaste un club y te vas, esperás 30 días para fundar otro. Tus Fijos no cambian.',
  },
  {
    id: 'club-nombre',
    text: (
      <>
        El nombre del club lo ve quien tenga un link del club o de sus partidos y una cuenta. No
        puede ser el de una persona ni un insulto. Si ves uno que no cumple, escribinos a{' '}
        {PRIVACY_MAIL} y lo cambiamos.
      </>
    ),
  },
  {
    id: 'club-resultado',
    text: 'Un resultado entre clubes es oficial cuando lo confirman los dos clubes y el partido tiene el turno reservado en el complejo. Después no se cambia. Si no coinciden, no cuenta.',
  },
  {
    id: 'club-tarjeta',
    text: 'La tarjeta de un resultado oficial muestra los dos clubes y el marcador. Con destacados suma los goleadores y la Figura por su apodo, sin número.',
  },
  {
    id: 'club-complejo',
    text: 'Si un complejo deja TurnoGol, se borran los partidos que tu club jugó ahí. El club sigue.',
  },
  {
    id: 'pedido-cancha',
    text: 'Si pedís una cancha, guardamos el complejo, la localidad y tu cuenta durante 12 meses. Lo usamos para decidir a qué complejos escribirles. No les decimos quién lo pidió.',
  },
  {
    id: 'aviso-publicar',
    text: 'Si a un partido con turno reservado le falta gente, arquero o rival, quien lo maneja puede publicar un aviso. El aviso muestra el complejo, el día, la hora y lo que falta. Lo ve cualquiera, también sin cuenta. Sale en RIVAL y en la página del complejo, y le llega por mail a quien pidió avisos de ese complejo. No muestra nombres de personas. Se cierra solo cuando se completa o llega la hora.',
  },
  {
    id: 'aviso-postularse',
    text: 'Para postularte necesitás una cuenta. Quien maneja el partido decide si te acepta. Aceptar un jugador lo suma al partido, no al Fijo. Si te postulás a un aviso, quien maneja el partido ve también cuántos partidos jugaste en los últimos 12 meses.',
  },
  {
    id: 'aviso-denunciar',
    text: 'Si un aviso no es real o no cumple estas reglas, denuncialo desde el aviso. Con varias denuncias deja de mostrarse.',
  },
  {
    id: 'bloquear',
    text: 'Podés bloquear a otra persona. Dejan de ver los avisos del otro y no se pueden postular entre ustedes. No le avisamos. Si comparten un grupo o un club, siguen ahí. Si ya te habían aceptado en un partido suyo, seguís anotado pero dejás de ver su WhatsApp.',
  },
  {
    id: 'denunciar',
    text: 'Podés denunciar a alguien eligiendo un motivo. La revisa una persona de TurnoGol y no le decimos quién la hizo. Una denuncia sola no tiene ningún efecto automático. De un invitado, un grupo o un club se denuncia solo el nombre.',
  },
  {
    id: 'calificaciones',
    text: 'No hay notas, comentarios ni calificaciones sobre otras personas. Lo único que carga quien armó el partido es el marcador, los goles y la Figura, y cualquiera puede pedir que lo saquen de ahí.',
  },
  {
    id: 'plata',
    text: 'No hay plata entre jugadores. TurnoGol no cobra ni reparte el costo de la cancha.',
  },
  {
    id: 'bajarse',
    text: 'Si no vas a ir, bajate desde el partido así sube el que sigue. Pasada la hora del partido no se anota ni se baja nadie.',
  },
  {
    id: 'reserva',
    text: 'Armar un partido en RIVAL no reserva la cancha. Si el partido dice "Sin turno reservado", el turno se arregla con el complejo como siempre.',
  },
  {
    id: 'turno-ajeno',
    text: (
      <>
        Usá solo turnos tuyos o de tu grupo. Para encontrar el que anotó el complejo te pedimos
        nombre y apellido. Si alguien usó tu turno, escribinos a {PRIVACY_MAIL} y se lo sacamos. Tu
        reserva en el complejo no cambia.
      </>
    ),
  },
  {
    id: 'turno-cancelado',
    text: 'Si el complejo cancela el turno, nadie más se puede anotar. Te enterás al abrir el partido.',
  },
  {
    id: 'moderacion',
    text: (
      <>
        Si un apodo, una foto, un nombre o un partido no cumple estas reglas, lo podemos sacar. Si
        sacamos tu apodo, te pedimos otro la próxima vez que entrás. Para saber por qué, escribinos
        a {PRIVACY_MAIL}.
      </>
    ),
  },
  {
    id: 'suspension',
    text: (
      <>
        Si no cumplís estas reglas te podemos suspender en RIVAL. Te mostramos el motivo y hasta
        cuándo. Mientras dure no podés armar, sumarte ni publicar, tus avisos dejan de verse y lo
        que pediste y nadie contestó se cancela. Podés bajarte, cancelar y bloquear a otra persona.
        Tus reservas no cambian. Si creés que es un error, escribinos a {PRIVACY_MAIL}.
      </>
    ),
  },
]

/** Las reglas por tema: con treinta seguidas nadie encuentra la suya. El texto no cambia. */
const GROUPS: { id: string; title: string; rules: string[] }[] = [
  {
    id: 'reglas-partidos',
    title: 'Partidos',
    rules: [
      'edad',
      'apodo',
      'invitados',
      'lista',
      'bajarse',
      'reserva',
      'turno-ajeno',
      'turno-cancelado',
      'plata',
      'pedido-cancha',
    ],
  },
  {
    id: 'reglas-fijos',
    title: 'Tu Carta y tus Fijos',
    rules: ['carta', 'fijo-tabla', 'fijo-salir', 'fijo-sacado', 'fijo-nombre'],
  },
  {
    id: 'reglas-clubes',
    title: 'Clubes',
    rules: [
      'club-plantel',
      'club-oficial',
      'club-uno',
      'club-nombre',
      'club-resultado',
      'club-tarjeta',
      'club-complejo',
    ],
  },
  {
    id: 'reglas-avisos',
    title: 'Avisos',
    rules: ['aviso-publicar', 'aviso-postularse', 'aviso-denunciar'],
  },
  {
    id: 'reglas-cuidarte',
    title: 'Bloquear, denunciar y suspensiones',
    rules: ['bloquear', 'denunciar', 'calificaciones', 'moderacion', 'suspension'],
  },
]

const RULE_TEXT = new Map(RULES.map((r) => [r.id, r.text]))

const ANYONE_WITH_LINK = 'Lo ve cualquiera que tenga el link del partido y una cuenta de TurnoGol.'

const DATA: { what: string; who: string; keep?: string }[] = [
  {
    what: 'Tu apodo y la fecha en que aceptaste las reglas',
    who: ANYONE_WITH_LINK,
    keep: 'Mientras tengas la cuenta.',
  },
  {
    what: 'Tu foto de perfil, si subiste una',
    who: ANYONE_WITH_LINK,
    keep: 'Hasta que la saques o borres tu cuenta.',
  },
  {
    what: 'Que vas a un partido (jugador o arquero, titular o banco)',
    who: ANYONE_WITH_LINK,
    keep: '12 meses después del partido.',
  },
  {
    what: 'El nombre de un invitado que anotaste o sumaste con la lista',
    who: ANYONE_WITH_LINK,
    keep: 'Se borra 30 días después del partido. En la tarjeta, un invitado sin cuenta sale como "Invitado". Si salió en una imagen que tu grupo ya compartió, no la podemos borrar de afuera.',
  },
  {
    what: 'Tus Fijos',
    who: 'El día y la hora, cualquiera que tenga el link. El nombre que le puso el grupo, quien además tenga una cuenta. La tabla y el plantel, solo los miembros. Cada resultado, también quien tenga el link de esa fecha y una cuenta.',
    keep: 'Hasta 12 meses después del último partido del Fijo.',
  },
  {
    what: 'Tu club',
    who: 'Tu apodo, tu número y tu rol, los del plantel. En un partido del club, tu apodo y tu número también quien tenga el link del partido y una cuenta. El nombre, el escudo y la camiseta del club, quien tenga un link del club o de sus partidos y una cuenta.',
    keep: 'Mientras estés en el club. Que estuviste, 60 días después de que te vas.',
  },
  {
    what: 'Un resultado entre clubes',
    who: 'El marcador, los goles y la Figura, quien tenga el link del partido y una cuenta, recién cuando el resultado es oficial. Antes, solo los capitanes y subcapitanes de los dos clubes. El historial oficial, los del club.',
    keep: '12 meses después del partido.',
  },
  {
    what: 'Tu Carta (partidos, ganados, goles, Figura, semanas seguidas y tu puesto)',
    who: 'Solo vos. Si la compartís, la imagen la ve quien la reciba.',
    keep: 'Los números se calculan con tus partidos de los últimos 12 meses. El puesto, mientras tengas la cuenta. Una imagen que ya compartiste no la podemos borrar de afuera.',
  },
  {
    what: 'Los marcos y logros de tu Carta, cuándo los ganaste, tus partidos en total y la cara que elegiste',
    who: 'Solo vos. Si compartís tu Carta, quien reciba la imagen ve tu marco, los logros que pusiste y tu cara.',
    keep: 'Hasta que borres tu cuenta.',
  },
  {
    what: 'Un pedido de cancha',
    who: 'TurnoGol. A los complejos no les decimos quién lo pidió.',
    keep: '12 meses.',
  },
  {
    what: 'Marcador, goles y Figura',
    who: ANYONE_WITH_LINK,
    keep: '12 meses después del partido.',
  },
  {
    what: 'El WhatsApp que ponés al publicar un aviso',
    who: 'Solo las personas aceptadas en ese partido, hasta que empiece.',
    keep: 'Deja de verse cuando empieza el partido y lo borramos dentro de los 7 días.',
  },
  {
    what: 'Tu postulación a un aviso',
    who: 'Quienes manejan el partido ven tu apodo, tu foto si tenés una, el puesto y cuántos partidos jugaste en los últimos 12 meses. Si te postulás con tu club, ven tu apodo y el club.',
    keep: '30 días después del partido.',
  },
  {
    what: 'A quién bloqueaste',
    who: 'Solo vos.',
    keep: 'Hasta que lo desbloquees o borres tu cuenta.',
  },
  {
    what: 'Una denuncia que hacés',
    who: 'TurnoGol. No le decimos a nadie quién la hizo.',
    keep: 'Hasta 12 meses. Si no correspondía, 30 días.',
  },
  {
    what: 'Una suspensión en RIVAL y su motivo',
    who: 'Vos y TurnoGol.',
    keep: 'Hasta 12 meses después de que termina.',
  },
  {
    what: 'Que te sacamos un turno que no era tuyo',
    who: 'TurnoGol. Sirve para que esa cuenta no lo vuelva a tomar.',
    keep: '90 días.',
  },
  {
    what: 'El nombre con que buscamos tu turno',
    who: 'Lo usamos solo para encontrarlo y no lo mostramos.',
  },
]

export function RivalRules({ version }: { version: string }) {
  return (
    <RivalScreen>
      <header>
        <p className="pa-eyebrow max-md:hidden">RIVAL</p>
        <h1 className="rv-h1">Reglas de RIVAL</h1>
        <p className="rv-sub">
          RIVAL te ayuda a juntar a tu grupo para un partido en un complejo que usa TurnoGol. Quien
          arma el partido pasa un link y cada uno confirma con &quot;Voy&quot;, como jugador o como
          arquero. Si la cancha se llena, los que llegan después quedan en el banco y suben solos,
          en orden, si alguien se baja.
        </p>
      </header>

      <nav aria-label="Temas" className="flex flex-wrap gap-2">
        {[
          ...GROUPS,
          { id: 'reglas-datos', title: 'Tus datos' },
          { id: 'reglas-derechos', title: 'Tus derechos' },
        ].map((g) => (
          <a
            key={g.id}
            href={`#${g.id}`}
            className="inline-flex min-h-11 items-center underline underline-offset-4 md:min-h-0"
          >
            {g.title}
          </a>
        ))}
      </nav>

      <section aria-labelledby="reglas-uso" className="rv-panel glass-painted">
        <h2 id="reglas-uso" className="rv-h2">
          Cómo se juega
        </h2>
        {GROUPS.map((g) => (
          <div key={g.id} className="space-y-2">
            <h3 id={g.id} className="scroll-mt-24 font-semibold">
              {g.title}
            </h3>
            <ul className="list-disc space-y-2 pl-5 text-[15px] leading-relaxed">
              {g.rules.map((id) => (
                <li key={id}>{RULE_TEXT.get(id)}</li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      <section aria-labelledby="reglas-datos" className="rv-panel glass-painted">
        <h2 id="reglas-datos" className="rv-h2 scroll-mt-24">
          Qué datos guardamos y quién los ve
        </h2>
        <dl className="space-y-3 text-[15px] leading-relaxed">
          {DATA.map((d) => (
            <div key={d.what}>
              <dt className="font-semibold">{d.what}</dt>
              <dd>{d.who}</dd>
              {d.keep ? <dd className="rv-small">{d.keep}</dd> : null}
            </div>
          ))}
        </dl>
        <ul className="list-disc space-y-2 pl-5 text-[15px] leading-relaxed">
          <li>
            Si tu invitado reclama su lugar con su cuenta, desde ahí se ve su apodo en vez del
            nombre que escribiste.
          </li>
          <li>La tarjeta nunca muestra quién hizo un gol en contra.</li>
          <li>
            Quien abre el link sin cuenta ve el complejo, el día, la hora y cuántos van. Nunca
            nombres ni fotos.
          </li>
          <li>El complejo no ve el plantel de RIVAL.</li>
          <li>
            Te mandamos mail cuando subís del banco a titular, cuando te aceptan en un partido,
            cuando alguien pide sumarse al tuyo o se postula el primero a tu aviso, y cuando se
            cancela un partido publicado al que te sumaste. Las alertas de partidos nuevos llegan
            solo si las activás y se apagan desde el mismo mail.
          </li>
        </ul>
      </section>

      <section aria-labelledby="reglas-derechos" className="rv-panel glass-painted">
        <h2 id="reglas-derechos" className="rv-h2 scroll-mt-24">
          Tus derechos
        </h2>
        <p className="text-[15px] leading-relaxed">
          Los datos de RIVAL los cuida TurnoGol. Para ver, corregir o borrar tus datos, o si te
          anotaron como invitado y no querés figurar, escribinos a {PRIVACY_MAIL}. Si no te
          respondemos bien, podés reclamar ante la Agencia de Acceso a la Información Pública (
          <a
            href="https://www.argentina.gob.ar/aaip"
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2"
          >
            argentina.gob.ar/aaip
          </a>
          ).
        </p>
        <ul className="list-disc space-y-2 pl-5 text-[15px] leading-relaxed">
          <li>
            Podés descargar tus datos de RIVAL desde{' '}
            <Link href="/configuracion#mis-datos" className="underline underline-offset-2">
              tu cuenta
            </Link>
            .
          </li>
          <li>
            Si borrás tu cuenta, salís de todos los partidos, Fijos y clubes y se borra tu apodo. Si
            eras titular, sube el primero del banco. Tus avisos se cierran y tus postulaciones se
            borran. Un partido de club que armaste y todavía no se jugó pasa al capitán de tu club.
            También se borran tus bloqueos, tus suspensiones y las denuncias que recibiste; las que
            hiciste quedan sin tu nombre.
          </li>
          <li>
            Si alguien te denunció y tomamos una medida, en la descarga de tus datos ves la medida,
            no quién la hizo ni el motivo.
          </li>
          <li>Si un complejo deja TurnoGol, se borran los partidos y Fijos de ese complejo.</li>
        </ul>
        <p className="rv-small">
          Es lo que te garantiza la Ley 25.326 de protección de datos personales. Para el resto,
          rigen los{' '}
          <Link href="/terminos" className="underline underline-offset-2">
            términos de TurnoGol
          </Link>
          .
        </p>
      </section>

      <p className="rv-small px-1">Versión {version}</p>
    </RivalScreen>
  )
}
