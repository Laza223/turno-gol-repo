# Escudo (6 formas) y camiseta (8 tramas) como SVG puro: lo mismo que haría la app, sin subir archivos.
SH={'swiss':'M50 4 C66 12 82 14 94 12 L94 62 C94 92 72 108 50 117 C28 108 6 92 6 62 L6 12 C18 14 34 12 50 4Z','french':'M6 6H94V84Q94 100 78 100H62Q52 100 50 115Q48 100 38 100H22Q6 100 6 84Z','round':'M50 8A50 50 0 0 1 50 112A50 50 0 0 1 50 8Z','english':'M6 6H94V58C94 88 70 106 50 116C30 106 6 88 6 58Z','banner':'M8 6H92V112L50 92L8 112Z','modern':'M50 4L94 22V74L50 116L6 74V22Z'}
def pat(k,a,b,u):
    o={'solid':'','sash':f'<path d="M-10 22L22 -10L112 96L86 128Z" fill="{b}"/>','stripes':''.join(f'<rect x="{x}" y="0" width="14" height="130" fill="{b}"/>' for x in (14,43,72)),'halves':f'<rect x="50" width="60" height="130" fill="{b}"/>','hoop':f'<rect y="42" width="100" height="30" fill="{b}"/>','checker':''.join(f'<rect x="{x*25}" y="{y*25}" width="25" height="25" fill="{b}"/>' for x in range(4) for y in range(5) if (x+y)%2),'pin':''.join(f'<rect x="{x}" width="3" height="130" fill="{b}"/>' for x in range(8,100,14)),'chevron':f'<path d="M0 30L50 66L100 30V56L50 92L0 56Z" fill="{b}"/>'}[k]
    return f'<rect width="100" height="130" fill="{a}"/>{o}'
n=[0]
def esc(sh='swiss',p='sash',a='#0f3fa8',b='#ffd21f',t='DP',h=92,ink='#fff'):
    n[0]+=1;u=f'e{n[0]}'
    return f'<svg viewBox="0 0 100 120" style="height:{h}px;width:auto;fill:none;stroke:none"><clipPath id="{u}"><path d="{SH[sh]}"/></clipPath><g clip-path="url(#{u})">{pat(p,a,b,u)}</g><path d="{SH[sh]}" fill="none" stroke="#fff" stroke-width="5"/>'+(f'<text x="50" y="72" text-anchor="middle" font-family="Archivo RIVAL" font-size="36" fill="{ink}" stroke="#050a17" stroke-width="6" paint-order="stroke">{t}</text>' if t else '')+'</svg>'
KIT='M30 8L42 14H58L70 8L96 26L86 48L76 42V114H24V42L14 48L4 26Z'
def kit(p='sash',a='#0f3fa8',b='#ffd21f',num='',h=110):
    n[0]+=1;u=f'k{n[0]}'
    return f'<svg viewBox="0 0 100 120" style="height:{h}px;width:auto;fill:none;stroke:none"><clipPath id="{u}"><path d="{KIT}"/></clipPath><g clip-path="url(#{u})">{pat(p,a,b,u)}</g><path d="{KIT}" stroke="rgba(255,255,255,.55)" stroke-width="2.5" stroke-linejoin="round"/>'+(f'<text x="50" y="84" text-anchor="middle" font-family="Archivo RIVAL" font-size="42" fill="#fff" stroke="#050a17" stroke-width="6" paint-order="stroke">{num}</text>' if num else '')+'</svg>'
COL=['#f8fafc','#111827','#d4182b','#0f3fa8','#5bb8f5','#ffd21f','#0b7a3b','#f97316','#6b21a8','#7a1230','#0c1d4f','#9ca3af']
QUINTA=dict(sh='modern',p='halves',a='#d4182b',b='#f8fafc',t='LQ')
