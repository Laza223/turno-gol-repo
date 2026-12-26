import type { Metadata } from 'next'
import Link from 'next/link'
import '@/components/site/article.css'

export const metadata: Metadata = {
  title: 'Política de Privacidad',
  description: 'Cómo TurnoGol recolecta, usa y protege tus datos personales (Ley 25.326).',
}

export default function PrivacidadPage() {
  return (
    <div className="portal-ambient">
      <article className="ar-page ar-page--solid">
        <div className="ar-col">
          <header>
            <h1 className="ar-h1">Política de Privacidad</h1>
            <p className="ar-sub">Última actualización: 26 de diciembre de 2026.</p>
          </header>
          <div className="ar-prose glass-painted">
            <section className="grid gap-4">
              <h2>1. Quiénes somos</h2>
              <p>
                TurnoGol es una plataforma SaaS que permite a complejos deportivos de fútbol en
                Argentina gestionar reservas, pagos y clientes. A los fines de la Ley 25.326 de
                Protección de Datos Personales, TurnoGol actúa como{' '}
                <strong>responsable del tratamiento</strong> de los datos de las cuentas de los
                complejos (dueños y staff) y de los jugadores registrados en la plataforma. Cuando
                un jugador reserva en un complejo específico, TurnoGol también opera como{' '}
                <strong>encargado del tratamiento</strong> por cuenta del complejo (tenant) para
                esos datos de reserva.
              </p>
              <p>
                Para consultas sobre privacidad, ejercicio de derechos o reclamos, escribinos a{' '}
                <a href="mailto:privacidad@turnogol.app">privacidad@turnogol.app</a>. Respondemos
                dentro de los plazos de la Ley 25.326 (mirá el punto 6).
              </p>
            </section>

            <section className="grid gap-4">
              <h2>2. Qué datos recolectamos</h2>
              <p>
                De los <strong>jugadores</strong> recolectamos:
              </p>
              <ul>
                <li>Nombre y apellido (obligatorio para identificarte en las reservas).</li>
                <li>
                  Email (obligatorio para autenticación vía magic link). Si entrás con Google, nos
                  pasa tu nombre y tu email.
                </li>
                <li>
                  Teléfono celular (opcional, lo usa el complejo para contactarte por la reserva).
                </li>
                <li>
                  Historial de reservas y pagos (montos en centavos de pesos argentinos, fechas,
                  estados).
                </li>
                <li>
                  Dirección IP y datos del dispositivo (para seguridad, rate limiting y prevención
                  de fraude). En la página de inicio, la IP también se usa para sugerirte una zona
                  cercana con complejos. No guardamos esa ubicación.
                </li>
                <li>
                  Ubicación aproximada (opcional): si tocás &quot;Usar mi ubicación actual&quot;, tu
                  navegador te pide permiso y nos manda tu posición una sola vez para ver en qué
                  zona estás. La consultamos en los servicios de mapas del punto 4 con las
                  coordenadas redondeadas a unos 100 metros. Las coordenadas no se guardan en
                  nuestra base de datos: en tu dispositivo queda solo la zona. Si preferís, la
                  escribís a mano.
                </li>
                <li>
                  Declaración jurada de mayoría de edad (+18 años) y aceptación de los Términos y
                  Condiciones, requerida para crear cuenta (ADR-012).
                </li>
              </ul>
              <p>
                De los <strong>dueños y staff de complejos</strong> recolectamos nombre, email,
                teléfono, datos del complejo (nombre, dirección, ubicación en el mapa,
                configuración) y datos de facturación SaaS. Para cargar la dirección, lo que
                escribís (o tu posición, si tocás &quot;Usar mi ubicación actual&quot;) se consulta
                en los servicios de mapas del punto 4.
              </p>
              <p>
                Si le escribís al <strong>asistente de WhatsApp</strong> de un complejo que lo
                tiene, guardamos tu número, el nombre de tu perfil de WhatsApp y los mensajes de esa
                conversación (los audios, como texto transcripto) para contestarte y gestionar tu
                reserva.
              </p>
              <p>
                Los jugadores entran sin contraseña. Los dueños y el staff pueden entrar con una: la
                guarda cifrada Supabase, nuestro proveedor de autenticación.{' '}
                <strong>Nunca recolectamos</strong> números de tarjeta de crédito ni CVV. El
                procesamiento de pagos lo realiza íntegramente Mercado Pago bajo estándares PCI DSS.
                Tampoco procesamos datos sensibles (salud, religión, orientación, biometría) según
                el artículo 2 de la Ley 25.326.
              </p>
            </section>

            <section className="grid gap-4">
              <h2>3. Para qué usamos tus datos</h2>
              <ul>
                <li>
                  Operar la plataforma: crear cuenta, autenticar, mostrar y gestionar reservas.
                </li>
                <li>
                  Enviar notificaciones operativas: confirmación de reserva, cancelaciones, magic
                  links de acceso. Estas no son marketing y no se pueden deshabilitar mientras
                  tengas reservas activas.
                </li>
                <li>
                  Facturar la suscripción de los complejos clientes, cuyo importe se calcula según
                  la cantidad de canchas facturadas y se cobra por ciclo mensual o anual.
                </li>
                <li>
                  Cumplir con obligaciones legales y contables (retención de comprobantes, respuesta
                  a requerimientos judiciales o administrativos).
                </li>
                <li>Prevenir fraude, abusos y proteger la integridad del servicio.</li>
              </ul>
              <p>
                En v1 <strong>no enviamos comunicaciones de marketing</strong>. Si en el futuro lo
                hiciéramos, requeriremos un consentimiento explícito separado y siempre incluiremos
                un link de baja en cada email.
              </p>
            </section>

            <section className="grid gap-4">
              <h2>4. Con quién compartimos tus datos</h2>
              <p>
                TurnoGol no vende, alquila ni comercializa tus datos personales. Trabajamos con los
                siguientes sub-encargados del tratamiento, cada uno con su propia política de
                privacidad y cláusulas contractuales estándar:
              </p>
              <ul>
                <li>
                  <strong>Supabase</strong> (Brasil): hosting de base de datos y autenticación.
                  Cifrado en reposo AES-256. Cumple SOC 2 Type II.
                </li>
                <li>
                  <strong>Resend</strong> (Estados Unidos): envío de emails transaccionales y magic
                  links.
                </li>
                <li>
                  <strong>Mercado Pago</strong> (Argentina): procesamiento de pagos de señas y
                  suscripciones SaaS. TurnoGol nunca ve ni almacena números de tarjeta.
                </li>
                <li>
                  <strong>Sentry</strong> (Estados Unidos): captura de errores y monitoreo. Tenemos
                  scrubbing de datos personales activo (no enviamos email, nombre ni teléfono al
                  stack trace).
                </li>
                <li>
                  <strong>Vercel</strong> (Estados Unidos): hosting de la aplicación web. Procesa
                  logs de request (IP, user agent) por hasta 30 días. También provee la medición de
                  visitas descrita en el punto 7.
                </li>
                <li>
                  <strong>Railway</strong> (Estados Unidos): servidor de las tareas automáticas,
                  como enviar emails, confirmar pagos y contestar con el asistente de WhatsApp.
                </li>
                <li>
                  <strong>Cloudflare</strong> (Estados Unidos): guarda las fotos que suben los
                  complejos y la foto de perfil de RIVAL.
                </li>
                <li>
                  <strong>Google</strong> (Estados Unidos): el ingreso con tu cuenta de Google, si
                  elegís usarlo.
                </li>
                <li>
                  <strong>Upstash</strong> (Estados Unidos): rate limiting para prevenir abuso de
                  endpoints.
                </li>
                <li>
                  <strong>OpenAI</strong> (Estados Unidos): el modelo de IA que redacta las
                  respuestas del asistente de WhatsApp. Recibe los mensajes de la conversación, los
                  datos públicos del complejo y los turnos vigentes asociados al número dentro de
                  ese complejo.
                </li>
                <li>
                  <strong>Kapso</strong> (Estados Unidos): conexión con la API de WhatsApp de Meta
                  para recibir y enviar los mensajes del asistente.
                </li>
                <li>
                  <strong>Groq</strong> (Estados Unidos): pasa a texto los audios que le mandás al
                  asistente de WhatsApp. Recibe solo el audio, sin tu número ni tu nombre.
                </li>
                <li>
                  <strong>Georef</strong> (Gobierno nacional, Argentina): servicio oficial de datos
                  geográficos. Lo usamos para encontrar localidades y calles, y para saber en qué
                  localidad está una posición.
                </li>
                <li>
                  <strong>OpenStreetMap, a través de Photon</strong> (Komoot, Alemania): completa a
                  Georef con pueblos y calles que no figuran. Recibe el texto que buscás o las
                  coordenadas de la posición, siempre desde nuestro servidor: no recibe tu nombre,
                  tu email, tu cuenta ni tu IP.
                </li>
                <li>
                  <strong>OpenFreeMap</strong> (Hyperknot Software, Hungría): dibuja el mapa de
                  canchas. Tu navegador le pide las imágenes del mapa, así que recibe tu IP y la
                  zona que estás mirando; nada de tu cuenta. Si no responde, esas imágenes se le
                  piden a OpenStreetMap, con los mismos datos.
                </li>
              </ul>
              <p>
                Cuando reservás en un complejo específico, ese complejo (tenant) accede a tu nombre,
                email, teléfono e historial de reservas <em>en ese complejo</em>. No tiene acceso a
                tu actividad en otros complejos.
              </p>
              <p>
                La transferencia internacional de datos a Brasil, Estados Unidos y la Unión Europea
                está contemplada en el artículo 12 de la Ley 25.326. Operamos bajo cláusulas
                contractuales estándar con cada proveedor.
              </p>
            </section>

            <section className="grid gap-4">
              <h2>5. Cuánto tiempo retenemos tus datos</h2>
              <ul>
                <li>
                  <strong>Cuenta del jugador</strong>: mientras esté activa. Si la eliminás,
                  anonimizamos tus datos personales (manteniendo estadísticas de reserva sin
                  asociarlas a vos).
                </li>
                <li>
                  <strong>Historial de reservas</strong>: mientras tu cuenta esté activa. Si la
                  eliminás, queda sin tus datos personales.
                </li>
                <li>
                  <strong>Datos financieros</strong> (pagos y movimientos de caja): mientras el
                  complejo tenga su cuenta en TurnoGol. Si eliminás tu cuenta de jugador, quedan sin
                  tus datos personales. Si se eliminan los datos del complejo, se borran con ellos.
                </li>
                <li>
                  <strong>Audit logs</strong>: 24 meses, luego se purgan automáticamente.
                </li>
                <li>
                  <strong>Conversaciones con el asistente de WhatsApp</strong>: 30 días; se borran
                  en la limpieza semanal siguiente.
                </li>
                <li>
                  <strong>Datos de tenants churned</strong>: 90 días tras la baja del complejo,
                  luego se anonimizan o eliminan.
                </li>
                <li>
                  <strong>Registro de consentimientos</strong> (aceptación de términos y mayoría de
                  edad): en tu cuenta, mientras esté activa. El registro de cada aceptación se borra
                  a los 24 meses, junto con los audit logs.
                </li>
              </ul>
            </section>

            <section className="grid gap-4">
              <h2>6. Tus derechos (ARCO, Ley 25.326)</h2>
              <p>
                La Ley 25.326 te garantiza los derechos de <strong>Acceso</strong>,{' '}
                <strong>Rectificación</strong>, <strong>Cancelación</strong> y{' '}
                <strong>Oposición</strong> sobre tus datos personales:
              </p>
              <ul>
                <li>
                  <strong>Acceso</strong>: podés solicitar copia de todos los datos que tenemos
                  sobre vos. Plazo de respuesta: 10 días corridos. Gratuito una vez cada 6 meses.
                  Desde Mi cuenta, con &quot;Descargar mis datos&quot;, bajás los principales. Si
                  querés la copia completa, pedila a privacidad@turnogol.app.
                </li>
                <li>
                  <strong>Rectificación</strong>: podés corregir tu nombre y tu teléfono desde Mi
                  cuenta. Para cambiar el email o corregir datos históricos, escribinos a
                  privacidad@turnogol.app. Plazo: 5 días hábiles.
                </li>
                <li>
                  <strong>Cancelación</strong> (eliminación): podés eliminar tu cuenta vos mismo en{' '}
                  <Link href="/eliminar-cuenta">turnogol.app/eliminar-cuenta</Link> o pedirlo por
                  mail a privacidad@turnogol.app. Anonimizamos tus datos personales. Los registros
                  de pagos del complejo quedan, sin tus datos. Plazo: 5 días hábiles si lo pedís por
                  mail.
                </li>
                <li>
                  <strong>Oposición</strong>: podés oponerte al tratamiento con fines de marketing
                  en cualquier momento. En v1 no enviamos marketing, así que este derecho aplicará
                  desde el momento en que lo activemos.
                </li>
              </ul>
              <p>
                Para ejercer cualquiera de estos derechos verificamos tu identidad enviando un magic
                link al email registrado en la cuenta.
              </p>
            </section>

            <section className="grid gap-4">
              <h2>7. Cookies y seguridad</h2>
              <p>
                {/* Antes este párrafo describía "la cookie de PIN gate para zonas sensibles
              del panel del complejo": esa cookie NUNCA existió — el sistema de PIN se
              eliminó junto con el modelo de 2 roles de staff, y el acceso a las zonas
              sensibles lo resuelven `requireOperatorStaff`/`requireAdminStaff` leyendo
              el rol de `tenant_staff_members`, sin cookie. Un texto legal (Ley 25.326)
              que describe un mecanismo inexistente es un problema en sí mismo
              (🟡 QA 2026-08-14). */}
                TurnoGol usa <strong>únicamente cookies esenciales</strong> para el funcionamiento
                del servicio: la sesión de autenticación gestionada por Supabase Auth, cookies de
                corta duración para retomar lo que estabas haciendo cuando entrás a tu cuenta, otras
                que recuerdan detalles de la pantalla (por ejemplo, si ya viste una animación) y, en
                las sesiones del equipo de soporte, una cookie firmada de acceso temporal al panel
                de un complejo. No utilizamos cookies de tracking publicitario (Google Ads, Facebook
                Pixel, etc.).
              </p>
              <p>
                En las páginas públicas (portada, precios, páginas de los complejos y guías) medimos
                las visitas con <strong>Vercel Web Analytics</strong>, para saber qué páginas se
                usan y mejorarlas. No usa cookies de terceros: identifica al visitante con un código
                generado a partir de la solicitud, que se descarta a las 24 horas, y solo guarda
                datos agregados (página, origen de la visita, país o ciudad, tipo de dispositivo y
                navegador). No lo cruza con tu cuenta ni con otros sitios. No medimos el panel del
                complejo ni las pantallas de ingreso, y a la dirección de cada página le sacamos
                todo lo que viene después del signo de pregunta.
              </p>
              <p>
                No mostramos un banner de cookies porque las cookies que usamos son funcionales y
                estrictamente necesarias, exceptuadas del requisito de consentimiento.
              </p>
              <p>
                En cuanto a seguridad, aplicamos las medidas de seguridad que exige la normativa
                vigente de la AAIP. Entre otras, HTTPS obligatorio, cifrado en reposo de los tokens
                de Mercado Pago de cada complejo, Row Level Security para aislamiento multi-tenant,
                audit logs INSERT-only y backups diarios con retención.
              </p>
            </section>

            <section className="grid gap-4">
              <h2>8. Autoridad de aplicación (AAIP)</h2>
              <p>
                La autoridad de control en materia de protección de datos personales en Argentina es
                la <strong>Agencia de Acceso a la Información Pública (AAIP)</strong>. Si considerás
                que tus derechos no fueron respetados, podés presentar un reclamo en{' '}
                <a
                  href="https://www.argentina.gob.ar/aaip"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  argentina.gob.ar/aaip
                </a>
                .
              </p>
            </section>

            <section id="rival" className="grid scroll-mt-24 gap-4">
              <h2>9. RIVAL</h2>
              <p>
                RIVAL es la parte de TurnoGol para juntar a tu grupo para un partido. Si lo usás,
                guardamos:
              </p>
              <ul>
                <li>Tu apodo.</li>
                <li>Tu foto de perfil, si subiste una.</li>
                <li>A qué partidos vas.</li>
                <li>
                  El nombre de los invitados que alguien anota o suma con la lista del grupo. El
                  mensaje que pega no se guarda.
                </li>
                <li>El marcador, los goles y la Figura que carga quien armó el partido.</li>
                <li>Tus Fijos (los grupos que juegan todas las semanas) y la tabla de cada uno.</li>
                <li>Tu club, si fundás uno o fichás: tu número y tu rol.</li>
                <li>
                  Los partidos de tu club contra otros: quién se anotó, el marcador, los goles y la
                  Figura que cargan los capitanes.
                </li>
                <li>El puesto en el que jugás, si lo elegís.</li>
                <li>
                  Los avisos para cuando falta gente o rival: qué falta, el WhatsApp de quien lo
                  publica, las postulaciones y las denuncias.
                </li>
                <li>A quién bloqueaste.</li>
                <li>Las denuncias a personas y a nombres: el motivo y qué se hizo.</li>
                <li>Si te suspendimos en RIVAL: el motivo y hasta cuándo.</li>
                <li>Si te sacamos un turno que no era tuyo.</li>
              </ul>
              <p>
                Lo del partido lo ve cualquiera que tenga el link y una cuenta de TurnoGol. A quién
                bloqueaste, las denuncias, una suspensión o un turno que te sacamos no se muestran a
                otros jugadores. Tu grupo puede compartir una tarjeta, que es una imagen del
                partido. Si salió en una imagen que tu grupo ya compartió, no la podemos borrar de
                afuera.
              </p>
              <p>
                Los que están en un Fijo ven su tabla, los resultados anteriores y el plantel. La
                tabla y el plantel no los ve nadie más. Cada resultado lo ve también quien tenga el
                link de esa fecha y una cuenta. El nombre que le pone el grupo lo ve quien tenga el
                link y una cuenta. Podés salir del grupo cuando quieras.
              </p>
              <p>
                En un club, tu apodo, tu número y tu rol los ven tus compañeros de plantel. El
                nombre, el escudo y la camiseta del club los ve también quien tenga un link del club
                o de sus partidos y una cuenta. Si jugás un partido del club, tu apodo y tu número
                los ve quien tenga el link del partido y una cuenta. Un resultado entre clubes es
                oficial cuando lo confirman los dos clubes; lo guardamos 12 meses. El marcador, los
                goles y la Figura los ve quien tenga el link y una cuenta recién cuando el resultado
                es oficial; antes, solo los capitanes y subcapitanes de los dos clubes. Podés salir
                del club cuando quieras.
              </p>
              <p>
                Tu Carta suma tus partidos de los últimos 12 meses con turno reservado, los que
                ganaste, las veces que fuiste Figura, tus goles y tus semanas seguidas jugando.
                También guardamos los marcos y los logros que ganaste, cuándo los ganaste, cuántos
                partidos jugaste en total y la cara dibujada, si elegiste una, hasta que borres tu
                cuenta. La ves solo vos. Si la compartís, la imagen la ve quien la reciba, con tu
                marco y los logros que pusiste. Si tenés foto, sale en la imagen, y la podés sacar
                antes de compartir.
              </p>
              <p>
                Un aviso muestra el complejo, el día, la hora y lo que falta, sin nombres de
                personas. Lo ve cualquiera, también sin cuenta. Sale en RIVAL y en la página del
                complejo, y le llega por mail a quien pidió avisos de ese complejo. Si te postulás,
                quienes manejan el partido ven tu apodo, tu foto si tenés una y el puesto, o tu
                apodo y tu club. Si te postulás a un aviso, quien maneja el partido ve también
                cuántos partidos jugaste en los últimos 12 meses. El WhatsApp de quien publica lo
                ven solo las personas aceptadas, hasta que empiece el partido, y lo borramos dentro
                de los 7 días. Las postulaciones las borramos dentro de la semana en que se cumplen
                30 días del partido.
              </p>
              <p>
                El complejo también puede publicar un aviso cuando a un turno le falta rival,
                arquero o jugadores. Si se lo pediste vos, puede cargar tu WhatsApp para que te
                escriban. Tu número no sale en la imagen ni en la página del aviso. Lo ven el
                complejo y quienes se anotan con su cuenta, hasta 10 personas por aviso y hasta que
                empiece el partido. Lo borramos dentro de los 7 días.
              </p>
              <p>
                El complejo te puede mandar un link para cerrar el aviso o sacar tu número, sin
                crear una cuenta. Quien ya se anotó pudo haberlo guardado. Si no diste permiso,
                sacalo desde ese link o escribinos.
              </p>
              <p>
                Si te anotás en un aviso del complejo, guardamos tu cuenta y en qué te anotaste. El
                complejo y quien lo pidió ven cuántos se anotaron, no quiénes. Lo borramos dentro de
                la semana en que se cumplen 30 días del partido.
              </p>
              <p>
                Podés bloquear a otra persona: dejan de ver los avisos del otro y no se pueden
                postular entre ustedes. No le avisamos. Si comparten un grupo o un club, siguen ahí.
                Podés denunciar a alguien eligiendo un motivo: la revisa una persona de TurnoGol, no
                le decimos quién la hizo y una denuncia sola no tiene ningún efecto automático.
                Guardamos una denuncia hasta 12 meses; si no correspondía, 30 días. Si borrás tu
                cuenta, se borran tus bloqueos y las denuncias que recibiste, y las que hiciste
                quedan sin tu nombre. Si tomamos una medida sobre vos, en la descarga de tus datos
                ves la medida, no quién la denunció ni el motivo.
              </p>
              <p>
                Si no cumplís las reglas de RIVAL te podemos suspender ahí. El motivo y hasta cuándo
                los ven solo vos y TurnoGol, y los guardamos hasta 12 meses después de que termina.
                Tus reservas no cambian. Si te sacamos un turno que no era tuyo, guardamos 90 días
                qué turno fue para que esa cuenta no lo vuelva a tomar.
              </p>
              <p>
                Para encontrar el turno que anotó el complejo, comparamos el nombre de la reserva
                con el de tu cuenta. No se lo mostramos a nadie.
              </p>
              <p>
                Si pedís una cancha, guardamos el complejo, la localidad, el Instagram del complejo
                si lo ponés, cada cuánto juegan ahí y tu cuenta durante 12 meses. Lo usamos para
                decidir a qué complejos escribirles. No les decimos quién lo pidió.
              </p>
              <p>
                Cuánto tiempo guardamos cada dato figura en las{' '}
                <Link href="/rival/reglas">reglas de RIVAL</Link>.
              </p>
            </section>

            <section className="grid gap-4">
              <h2>10. Adiviná el jugador del día</h2>
              <p>
                Se juega sin cuenta. Tus intentos y tus números se guardan solo en tu celular o
                computadora y no los recibimos. Si borrás los datos del navegador, se pierden.
              </p>
            </section>

            <section className="grid gap-4">
              <h2>11. Cambios en esta política</h2>
              <p>
                Publicaremos la fecha de actualización al inicio de este documento y, si el cambio
                es sustancial, te lo informaremos por email. La versión vigente está siempre
                disponible en <Link href="/privacidad">turnogol.app/privacidad</Link>.
              </p>
            </section>
          </div>
        </div>
      </article>
    </div>
  )
}
