from common import *
from club import *
BK=f'<div class="back">{BACK}</div>'
def dock(t): return f'<div class="dock"><div class="cta">{t}</div></div>'
# Foto inventada: silueta dibujada, no es una persona real.
FOTO='<svg viewBox="0 0 132 142" style="width:132px;height:142px"><defs><linearGradient id="fg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2c7f6c"/><stop offset="1" stop-color="#123049"/></linearGradient></defs><rect width="132" height="142" fill="url(#fg)"/><path d="M14 142c2-34 24-48 52-48s50 14 52 48z" fill="#f8fafc"/><path d="M54 92h24v14c-6 8-18 8-24 0z" fill="#b97f5c"/><ellipse cx="66" cy="66" rx="24" ry="29" fill="#cf9470"/><path d="M41 62c-3-26 10-36 26-36 18 0 28 12 24 36-4-10-8-16-14-18-10 4-26 4-32 4-2 4-3 8-4 14z" fill="#2a1c17"/></svg>'
NOPIC='<span class="d">N</span>'
CLUB='@CLUB'
def club(): return f'{esc(h=32)}<span>Deportivo Potrero · 10</span>'
def st(*v): return '<div class="st">'+''.join(f'<div class="{"g" if l=="Figura" else ""}"><b class="d">{n}</b><small>{l}</small></div>' for n,l in v)+'</div>'
FULL=st((14,'Partidos'),(9,'Ganados'),(3,'Figura'),(6,'Semanas'))
def carta(pic=FOTO,club=CLUB,foot=FULL,pos='DEL',posl='Delantero',nm='Nico'):
    return f'<div class="carta">{WM}<div class="in"><div class="hd"><div class="d pos">{pos}</div><div class="pic">{pic}</div></div><div class="d nm">{nm}</div><div class="cl">{globals()["club"]() if club==CLUB else club}</div></div>{foot}</div>'
TOPC='<div class="top"><img src="rival-logo.svg"><div class="ghost">Cuenta</div></div>'
CAP='<div class="cap">Últimos 12 meses · <u>Qué cuenta</u></div>'
RW=lambda *l:'<div class="rows">'+''.join(f'<div>{x}{CHEV}</div>' for x in l)+'</div>'
ROWS=RW('Editar apodo y puesto','Personas bloqueadas')
ROW1=RW('Editar apodo y puesto')
SH='<div class="cta" style="margin:0">Compartir en WhatsApp/IG</div>'
add('1a','Perfil, con Tu Carta','La pestaña Perfil abre acá. Cuenta queda arriba, igual que hoy. Solo la ves vos, salvo que la compartas.',phone(TOPC+carta()+CAP+SH+ROWS,nav('per')))
add('1b','Sin club, sin foto, recién empezando','Lo que está en cero no se muestra. Las semanas seguidas aparecen desde 2.',phone(TOPC+carta(NOPIC,'<span>Agente libre</span>',st((2,'Partidos'),(1,'Ganados')))+CAP+SH+ROW1,nav('per')))
add('1c','Todavía sin partidos','Dice qué falta. No hay nada para compartir, así que el botón lleva a armar.',phone(TOPC+carta(NOPIC,'<span>Agente libre</span>','<div class="msg">Se llena con los partidos que juegues con turno reservado.</div>')+CAP+'<div class="cta" style="margin:0">Armar partido</div>'+ROW1,nav('per')))
add('1d','Qué cuenta','Suma los partidos de tus grupos, los sueltos y los de club.',phone(TOPC+carta()+CAP+SH+ROWS,sheet('<h4>Qué cuenta</h4><p>Los partidos de los últimos 12 meses que jugaste de titular, con turno reservado en un complejo que usa TurnoGol.</p><div class="card" style="margin:0 0 14px;background:var(--bg-base)"><div class="li" style="padding:7px 0"><b>Ganados</b><span>Con equipos y marcador cargados</span></div><div class="li" style="padding:7px 0"><b>Figura</b><span>Cuando te eligen en el resultado</span></div><div class="li" style="padding:7px 0"><b>Semanas</b><span>Seguidas, con al menos un partido</span></div></div><p>Entre clubes, cuenta solo el resultado oficial.</p><div class="btn sec">Listo</div>')))
add('1e','Editar apodo y puesto','El apodo pasa por un filtro de insultos y datos de contacto. Hoy no pasa por ninguno.',phone(TOPC+carta()+CAP+SH+ROWS,sheet('<h4>Editar tu Carta</h4><div class="fl">Apodo</div><div class="input">Nico<span>4/18</span></div><div class="fl" style="margin-top:16px">Puesto</div><div class="chips"><span>Arquero</span><span>Defensor</span></div><div class="chips" style="margin-top:8px"><span>Mediocampista</span><span class="on">Delantero</span></div><p style="margin:18px 0 0">Tu foto se cambia desde Cuenta.</p><div class="btn" style="margin-top:16px">Guardar</div>')))
add('1f','Compartir','Arranca con tu foto, si tenés una, y se puede apagar. Es una imagen: no hay link a tu perfil.',phone(TOPC+carta()+CAP+SH+ROWS,sheet('<h4>Compartir tu Carta</h4><div style="height:330px;position:relative;border-radius:18px;overflow:hidden;background:radial-gradient(ellipse 240px 200px at 50% 45%,#0b3a30,#050a17 76%);margin-bottom:6px"><div style="transform:scale(.7);transform-origin:top center;padding-top:24px">'+carta()+'</div></div><div class="tog"><div>Con mi foto<small>La imagen la ve quien la reciba</small></div><i class="swi on"></i></div><div class="btn" style="margin-top:8px">Compartir en WhatsApp/IG</div>')))
add('1g','Postulado con partidos jugados','Se suma cuántos partidos jugó. Si no tiene ninguno, no dice nada.',phone(BK+'<h2 style="font-size:31px">Postulados</h2><div class="when" style="margin-bottom:18px">Buscan 1 jugador y 1 arquero</div>'+''.join(f'<div class="post"><div class="mem"><div class="chip">{n[0]}</div><span>{n}<br><small>{r}</small></span>{DOTS}</div><div class="two"><div class="cta">Aceptar</div><div class="cta2" style="flex:1.6">Descartar</div></div></div>' for n,r in [('Bruno','Se ofrece de arquero · Jugó 11 partidos'),('Maxi','Se ofrece de jugador')])))
for i,p in (('s1',NOPIC),('s2',FOTO)):
    S.append(f'<div class="col" data-id="{i}"><div class="story"><div class="tp">Últimos 12 meses</div>{carta(p)}<div class="ft"><img src="rival-logo.svg"><div>turnogol.app</div></div></div></div>')
write('1-tu-carta.html','Tanda 1 · Tu Carta','Personas, clubes y complejos inventados.')
