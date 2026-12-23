# Piezas compartidas por las maquetas del Sprint 4.
I={'hoy':'<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>','can':'<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M12 5v14"/><circle cx="12" cy="12" r="2.5"/>','eq':'<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/>','per':'<circle cx="12" cy="8" r="4"/><path d="M5 20c1-4 4-6 7-6s6 2 7 6"/>'}
def nav(on):
    return '<div class="nav">'+''.join(f'<div class="{"on" if k==on else ""}"><svg viewBox="0 0 24 24">{I[k]}</svg>{n}</div>' for k,n in [('hoy','Hoy'),('can','Canchas'),('eq','Equipos'),('per','Perfil')])+'</div>'
def phone(body,over='',cls=''): return f'<div class="phone {cls}"><div class="scroll">{body}</div>{over}</div>'
def sheet(c): return f'<div class="dim"></div><div class="sheet"><div class="grab"></div>{c}</div>'
TOP='<div class="top"><img src="rival-logo.svg"><div class="av">N</div></div>'
TOPL='<div class="top"><img src="rival-logo.svg"><div class="ghost">Pasar link</div></div>'
FLAME='<svg viewBox="0 0 24 24"><path d="M12 2c1 4-4 6-4 11a4 4 0 0 0 1.5 3C9 13 12 12 12 9c3 2 6 5 6 8a6 6 0 0 1-12 0C6 10 12 8 12 2z"/></svg>'
BACK='<svg viewBox="0 0 24 24"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>'
CHEV='<i class="chev"></i>'
DOTS='<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>'
WM='<img class="wm" src="rival-icon.svg">'
def hero(body): return f'<div class="hero">{WM}{body}</div>'
def cupo(n,t,extra): return f'<div class="cp"><div><b class="d">{n}</b> de {t} van</div>{extra}</div><div class="meter">'+'<i class="on"></i>'*n+'<i></i>'*(t-n)+'</div>'
S=[]
def add(id,t,d,p): S.append(f'<div class="col" data-id="{id}"><div class="label">{id.upper()} · {t}<small>{d}</small></div>{p}</div>')
def write(f,title,sub):
    open(f,'w',encoding='utf-8').write(f'<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Maqueta · {title} (RIVAL Fase 1 · Sprint 4)</title><link rel="stylesheet" href="base.css"><link rel="stylesheet" href="rival.css"><link rel="stylesheet" href="carta.css"></head><body><h1 class="page">RIVAL Fase 1 · Sprint 4 · {title}</h1><p class="page">{sub}</p><div class="row">'+''.join(S)+'</div><script src="solo.js"></script></body></html>')
