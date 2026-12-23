"""Vector primitives in paper points, with a top-left origin shared by PDF and SVG."""
import base64
import math
import re
from pathlib import Path
from io import BytesIO
from html import escape
from PIL import Image
import reportlab
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A3, A4, landscape
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas

for family, filename in [('Regular','Vera.ttf'),('Bold','VeraBd.ttf')]:
    pdfmetrics.registerFont(TTFont(family,str(Path(reportlab.__file__).parent/'fonts'/filename)))

ink='#163349'
muted='#506879'
line='#C8D8DF'
light='#F2F7F9'
teal='#087565'
orange='#A15617'
white='#FFFFFF'
palette=['#087565','#A76522','#714784','#2F6794','#945050','#357385']

class ExportError(Exception):
    pass

def clean(value):
    text=str(value if value is not None else 'Missing')
    return re.sub(r'[\x00-\x1f]', ' ',text.replace('→',' > ').replace('−','-').replace('–','-').replace('—','-').replace('‑','-'))

def width(text,size=9,font='Regular'):
    return pdfmetrics.stringWidth(text,font,size)

def wrap(value,span,size=9):
    words=clean(value).split()
    lines=[]
    buf=''
    for word in words:
        if buf and width(buf+' '+word,size)>span:
            lines.append(buf)
            buf=''
        while width(word,size)>span and len(word)>1:
            end=max(1,int(len(word)*span/width(word,size)))
            while end>1 and width(word[:end],size)>span:
                end-=1
            lines.append(word[:end])
            word=word[end:]
        buf=(buf+' '+word).strip()
    return lines+[buf]

class Paper:
    def __init__(self,m,logo=None,svg=False):
        self.m=m
        self.w,self.h=landscape(A3 if m['paper']=='A3' else A4)
        self.buf=BytesIO()
        self.pdf=Canvas(self.buf,pagesize=(self.w,self.h),pageCompression=1)
        self.pdf.setTitle(m['name']+' / v'+str(m['version']))
        self.pdf.setAuthor(m['organization'])
        self.svg=svg
        self.elements=[]
        self.page=0
        self.brand=m.get('color') or teal
        if not re.fullmatch(r'#[0-9a-fA-F]{6}',self.brand):
            self.brand=teal
        self.logo=None
        if logo:
            try:
                raw=base64.b64decode(logo.split(',')[1],validate=True)
                picture=Image.open(BytesIO(raw),formats=['PNG','JPEG'])
                if picture.width*picture.height>4000000:
                    raise ValueError()
                picture.thumbnail((540,160))
                out=BytesIO()
                picture.convert('RGBA').save(out,format='PNG')
                self.logo=out.getvalue()
                self.aspect=picture.width/picture.height
            except Exception as exc:
                raise ExportError('Choose a valid PNG or JPEG logo under four megapixels.') from exc

    def shape(self,points,stroke=ink,weight=1,fill=None,close=False,dash=False):
        if not points:
            return
        c=self.pdf
        c.setLineWidth(weight)
        c.setLineJoin(1)
        c.setDash([3,3] if dash else [])
        if stroke:
            c.setStrokeColor(HexColor(stroke))
        if fill:
            c.setFillColor(HexColor(fill))
        path=c.beginPath()
        path.moveTo(points[0][0],self.h-points[0][1])
        for x,y in points[1:]:
            path.lineTo(x,self.h-y)
        if close:
            path.close()
        c.drawPath(path,stroke=int(bool(stroke)),fill=int(bool(fill)))
        if self.svg:
            coords=' '.join(f'{x:.3f},{y:.3f}' for x,y in points)
            tag='polygon' if close else 'polyline'
            pattern=' stroke-dasharray="3 3"' if dash else ''
            self.elements.append(f'<{tag} points="{coords}" stroke="{stroke or "none"}" stroke-width="{weight:.3f}" fill="{fill or "none"}"{pattern}/>')
    def rect(self,x,y,w,h,fill=None,stroke=None,weight=.6):
        self.shape([(x,y),(x+w,y),(x+w,y+h),(x,y+h)],stroke,weight,fill,True)
    def text(self,x,y,value,size=9,color=ink,bold=False,align='left',span=None):
        s=clean(value)
        font='Bold' if bold else 'Regular'
        if span and width(s,size,font)>span:
            size=max(size*.76,size*span/width(s,size,font))
            if width(s,size,font)>span:
                s=s[:max(1,int(span/size*2))]
                while s and width(s+'...',size,font)>span:
                    s=s[:-1]
                s+='...'
        x-=width(s,size,font)*{'left':0,'right':1,'center':.5}[align]
        self.pdf.setFont(font,size)
        self.pdf.setFillColor(HexColor(color))
        self.pdf.drawString(x,self.h-y,s)
        if self.svg:
            self.elements.append(f'<text x="{x:.3f}" y="{y:.3f}" fill="{color}" font-size="{size:.2f}" font-weight="{700 if bold else 400}">{escape(s)}</text>')
    def start(self,title,series='DESIGN DOCUMENTS'):
        self.page+=1
        m,w,h=self.m,self.w,self.h
        self.rect(0,0,w,h,white)
        self.rect(26,22,4,40,self.brand)
        x=40
        if self.logo:
            lw=min(72,34*self.aspect)
            lh=lw/self.aspect
            self.pdf.drawImage(ImageReader(BytesIO(self.logo)),x,h-42-lh/2,lw,lh,mask='auto')
            if self.svg:
                self.elements.append(f'<image x="{x}" y="{42-lh/2}" width="{lw}" height="{lh}" href="data:image/png;base64,{base64.b64encode(self.logo).decode()}"/>')
            x+=lw+12
        self.text(x,34,m['organization']+'   /   '+series,9,teal,True,span=w*.53-x)
        self.text(x,57,title,18,ink,True,span=w*.58-x)
        self.text(w-26,33,m['name'],12,ink,True,'right',w*.38)
        self.text(w-26,53,f"Preliminary  /  {m['status']}   /   v{m['version']}   /   {m['paper']} landscape   /   {m['generated'][:10]}",9,muted,False,'right',w*.38)
        self.shape([(26,74),(w-26,74)],line,.8)
    def finish(self,caption):
        m,w,h=self.m,self.w,self.h
        self.shape([(26,h-43),(w-26,h-43)],line,.8)
        self.text(26,h-26,caption,8,muted,span=w-241)
        self.text(w-26,h-26,'SolarCAD   /   '+m['layoutHash'][:10]+'   /   '+str(self.page).zfill(2),8,ink,True,'right')
        c=getattr(self,'capacity',None)
        if c:
            ratio=lambda key: f"{c[key]:.3f}" if key in c else '-'
            trace=getattr(self,'network',None)
            destination=f"    /    DC traced to {trace['boundary']} {trace['atDestination']:g} kWp" if trace else ''
            self.text(26,h-11,f"DC kWp   Installed {c['installedDc']:g}   Connected {c['connectedDc']:g} ({c['completion']:.1f}%)   "
                      f"Disconnected strings {c['disconnectedDc']:g}   Unassigned {c['unassignedDc']:g}     /     "
                      f"Installed / connected   AC kW {c['installedAc']:g} / {c['connectedAc']:g}   DC/AC {ratio('installedRatio')} / {ratio('connectedRatio')}{destination}",
                      7,muted,span=w-52)
        self.pdf.showPage()
    def bytes(self):
        if self.svg:
            return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{self.w/mm:.1f}mm" height="{self.h/mm:.1f}mm" viewBox="0 0 {self.w} {self.h}" font-family="DejaVu Sans,Arial,sans-serif">' + ''.join(self.elements)+'</svg>').encode()
        self.pdf.save()
        return self.buf.getvalue()

titles={'physical':'Physical layout','strings':'String sequence','wiring':'Wiring / polarity','mppt':'MPPT color','clean':'Clean installation layout','numbering':'Panel numbering'}

def bounds(points):
    xs=[p['x'] for p in points]
    ys=[p['y'] for p in points]
    return min(xs),min(ys),max(xs),max(ys)

def box_points(p):
    # Panel coordinates are local to a frame until the frame rotation is applied.
    w,h=p['w']/2,p['h']/2
    center=p.get('center',dict(x=p['x']+w,y=p['y']+h))
    angle=math.radians(p.get('angle',p.get('rotationDeg',0)))
    cs,sn=math.cos(angle),math.sin(angle)
    return [dict(x=center['x']+dx*cs-dy*sn,y=center['y']+dx*sn+dy*cs)
            for dx,dy in [(-w,-h),(w,-h),(w,h),(-w,h)]]

def plan(c,data,mode,deck=None):
    m=c.m
    g=data['scene']
    d=data['archive']['drawing']
    roof=d['roof']
    routing=mode=='routing'
    if routing:
        mode='wiring'
    label='Cable routing' if routing else titles[mode]
    frames=d.get('structures',[])
    trays=d.get('cableTrays',[]) if routing else []
    if deck:
        label=deck['name']+' · Panel layout'
        panels=[p for p in g['panels'] if p.get('level','deck')==deck['id']]
        frame_ids={p.get('structureId') for p in panels}
        frames=[f for f in frames if f['id'] in frame_ids]
        g={**g,'panels':panels,'inverters':[],'cabinets':[],'dimensions':[]}
    w,h=c.w,c.h
    aside=209 if w>900 else 181
    right=w-aside-38
    c.start(label,'PV INSTALLATION')
    c.rect(26,87,right-26,h-146,white,line)
    geometry=list(g['outline'])
    for p in g['panels']+frames:
        geometry.extend(box_points(p))
    for tray in trays:
        geometry.extend([tray['a'],*tray.get('bends',[]),tray['b']])
    for p in g['inverters']+g.get('cabinets',[]):
        height=p.get('h',max(96,32+32*len(p.get('inputs',[]))) if mode=='wiring' else 96)
        geometry.extend([p,dict(x=p['x']+p.get('w',100),y=p['y']+height)])
    for r in roof.get('regions',[]):
        geometry.extend(r['points'])
    for z in roof.get('exclusions',[]):
        geometry.extend(z)
    for dim in g['dimensions']:
        geometry.extend(dim['pts'])
    if mode=='wiring':
        for cable in g['cables']+g.get('cabinetRuns',[]):
            geometry.extend(cable['points'])
    x,y,x1,y1=bounds(geometry)
    minimum=max((x1-x)*10*mm/(right-130),(y1-y)*10*mm/(h-232))
    auto=next((n for n in (5,10,15,20,25,30,40,50,75,100,150,200,250,500,750,1000,2000,5000,10000,25000,50000) if n>=minimum),math.ceil(minimum))
    scale=m['scale'] or auto
    if scale<minimum:
        raise ExportError(f"Scale too large for {m['paper']}. Choose Fit or 1:{auto}.")
    k=10*mm/scale
    def pt(p):
        return ((right+26)/2+(p['x']-(x+x1)/2)*k,(h+29)/2+(p['y']-(y+y1)/2)*k)
    if m['grid']:
        step=max(100*k,19)
        for i in range(1,int((right-26)/step)+1):
            c.shape([(26+i*step,87),(26+i*step,h-59)],'#E9F0F4',.4)
        for i in range(1,int((h-146)/step)+1):
            c.shape([(26,87+i*step),(right,87+i*step)],'#E9F0F4',.4)
    c.shape([pt(p) for p in g['outline']],ink,1.1,'#F8FAFC',True)
    for r in roof.get('regions',[]):
        highlight=deck and r['id']==deck['id']
        c.shape([pt(p) for p in r['points']],teal if highlight else muted,1.5 if highlight else .8,
                '#CEF1E7' if highlight else '#F5EADD' if r['kind']=='Obstacle' else '#E2ECF0',True)
    for z in roof.get('exclusions',[]):
        c.shape([pt(p) for p in z],orange,.9,'#FDEDDC',True,True)
    if mode!='clean':
        for f in frames:
            c.shape([pt(q) for q in box_points(f)],'#A66A29',.8,None,True,True)
    for tray in trays:
        c.shape([pt(q) for q in [tray['a'],*tray.get('bends',[]),tray['b']]],'#8EAFAD',max(4,k*tray['widthMm']/10))
    for p in g['panels']:
        a,b=pt(p)
        u,v=p['w']*k,p['h']*k
        index=p.get('mppt') if mode=='mppt' else p.get('string')
        fill=palette[(index-1)%len(palette)] if index and mode in ('mppt','strings','wiring') else '#245477'
        if mode=='clean':
            fill='#E3EDF3'
        c.shape([pt(q) for q in box_points(p)],ink,.45,fill,True)
        if p.get('angle'):
            cx,cy=pt(p['center'])
            a,b=cx-u/2,cy-v/2
        if not p.get('angle') and mode in ('physical','wiring') and min(u,v)>12:
            for n in range(1,4):
                c.shape([(a+u*n/4,b),(a+u*n/4,b+v)],'#88ADC3',.3)
                c.shape([(a,b+n*v/4),(a+u,b+n*v/4)],'#88ADC3',.3)
        label=p.get('panelLabel') or 'P'+str(p['n'])
        if mode in ('strings','wiring'):
            label=f"{p['string']}.{p['seq']:02d}" if p.get('string') else '-'
        if mode=='mppt':
            label='M'+str(index) if index else '-'
        if mode!='clean' and min(u,v)>8:
            size=min(11,u/3.6,v/3.5)
            if p.get('angle'):
                size=min(size,min(u,v)/4)
                c.text(a+u/2,b+v/2+size*.32,label,size,white,True,'center',min(u,v)-2)
                continue
            c.text(a+u*.5,b+(size+2 if mode=='wiring' else (v+size*.7)/2),label,size,white,True,'center',u-2)
    for n,inv in enumerate(g['inverters'],1):
        a,b=pt(inv)
        height=max(96,32+32*len(inv['inputs'])) if mode=='wiring' else 96
        c.rect(a,b,100*k,height*k,'#E4F6F0',teal,.9)
        c.text(a+50*k,b+(19 if mode=='wiring' else 53)*k,'INV-'+str(n),min(10,k*16),ink,True,'center',95*k)
        if mode=='wiring':
            for i,t in enumerate(inv['inputs']):
                label='M'+str(t['mppt'])+('.'+str(t['slot']) if t['count']>1 else '')
                c.text(a+50*k,b+(47+i*32)*k,label,min(8,11*k),ink,True,'center',48*k)
    if mode=='wiring':
        for run in g.get('cabinetRuns',[]):
            path=[pt(p) for p in run['points']]
            c.shape(path,white,3.1)
            c.shape(path,'#7449B5' if run['ac'] else '#0E8182',1.6)
        for cable in g['cables']:
            path=[pt(p) for p in cable['points']]
            c.shape(path,white,2.4)
            c.shape(path,{'series':'#CD8B18','negative':'#18456B','positive':'#C33927'}[cable['kind']],1.3)
        for p in g['panels']+g['inverters']:
            for key,xpos,sign,color in [('positive',83,'+','#BF422F'),('negative',17,'-','#153854')]:
                nodes=[pt(p[key])] if key in p else [pt(dict(x=p['x']+xpos,y=p['y']+43+i*32)) for i in range(len(p['inputs']))]
                for a,b in nodes:
                    r=min(5.4,k*12)
                    c.rect(a-r,b-r,2*r,2*r,color,white,.5)
                    c.text(a,b+r*.58,sign,r*1.6,white,True,'center')
    for box in g.get('cabinets', []):
        a,b=pt(box)
        tone='#7449B5' if box['ac'] else '#0E8182'
        u,v=box['w']*k,box['h']*k
        c.rect(a,b,u,v,'#F5F8FC',tone,1)
        c.text(a+u/2,b+v*.4,box['name'],min(11,u/7),tone,True,'center',u-2)
        c.text(a+u/2,b+v*.75,'AC DB' if box['ac'] else 'DC BOX',min(9,u/6),ink,True,'center',u-2)
    for dim in g['dimensions']:
        path=[pt(p) for p in dim['pts']]
        c.shape(path,orange,1.1,None,dim['kind']=='Area')
        a,b=path[0]
        c.text(a,b-5,dim['label'],8,orange,True,span=right-a-2)
    # Overall dimension lines are the extents of the actual site outline.
    lx,ty,rx,by=bounds(g['outline'])
    a,b=pt(dict(x=lx,y=ty))
    u,v=pt(dict(x=rx,y=by))
    top=pt(dict(x=x,y=y))[1]-18
    left=pt(dict(x=x,y=y))[0]-16
    c.shape([(a,top),(u,top)],muted,.65)
    c.shape([(left,b),(left,v)],muted,.65)
    for px,py in [(a,top),(u,top),(left,b),(left,v)]:
        c.shape([(px-3,py+3),(px+3,py-3)],muted,.9)
    c.text((a+u)/2,top-5,f'{(rx-lx)*10:,.0f} mm',8,ink,True,'center')
    c.text(left-3,(v+b)/2,f'{(by-ty)*10:,.0f}',7,ink,True,'right',33)
    ax,ay=right-24,111
    angle=math.radians(roof.get('north',0))
    c.text(ax,ay-7,'N',8,teal,True,'center')
    tip=(ax+10*math.sin(angle),ay+8-10*math.cos(angle))
    c.shape([(ax-10*math.sin(angle),ay+8+10*math.cos(angle)),tip],teal,1.6)
    for delta in [-.55,.55]:
        c.shape([tip,(tip[0]-5*math.sin(angle+delta),tip[1]+5*math.cos(angle+delta))],teal,1.4)
    info=m['project']
    sx=right+14
    sw=w-26-sx
    c.rect(sx,87,sw,62,ink)
    c.text(sx+12,105,'ROOF CAPACITY' if deck else 'SYSTEM CAPACITY',8,'#8BE4CF',True)
    power=sum(p.get('variant',g['electrical']['ratings'])['watts'] for p in g['panels'])/1000 if deck else g['kw']
    c.text(sx+12,134,f"{power:.2f} kWp",18,white,True,span=sw-24)
    details=[('Project',info.get('project') or m['name']),('Client',info.get('client')),('Location',info.get('location')),
             ('Area',info.get('area')),('Address',info.get('address')),('System',info.get('system')),
             ('Villa / plot',' / '.join(filter(None,[m['villa'],m['plot']]))),
             ('Modules',str(len(g['panels']))),('Strings',str(len(d['strings']))),('Inverters',str(len(g['inverters'])))]
    if deck:
        details=details[:-2]+[('Frames on level',str(len(frames)))]
    y=165
    for title,value in details:
        if value:
            c.text(sx,y,title.upper(),7,muted,True)
            c.text(sx,y+12,value,9,ink,span=sw)
            y+=27
    if m['legend']:
        c.shape([(sx,y-5),(sx+sw,y-5)],line,.5)
        legends=[('#245477','PV module'),(teal,'Inverter'),(orange,'Excluded area')]
        if deck:
            legends=[('#245477','Panel on this level'),('#CEF1E7' if deck['id']!='deck' else '#E2ECF0','Roof face'),(orange,'Excluded area')]
        if mode in ('mppt','strings'):
            legends=[(palette[(i-1)%len(palette)],('MPPT ' if mode=='mppt' else 'String ')+str(i)) for i in sorted(set(p.get('mppt' if mode=='mppt' else 'string') or 0 for p in g['panels'])-{0})]
        if mode=='wiring':
            legends=[('#C33927','Positive lead'),('#18456B','Negative lead'),('#CD8B18','Series connection')]
            if routing:
                legends.extend([('#7449B5','AC feeder'),('#0E8182','DC pair'),('#8EAFAD','Cable tray')])
        room=max(0,int((h-91-y)/14))
        for i,(color,label) in enumerate(legends[:room]):
            c.rect(sx,y+2,9,8,color)
            c.text(sx+15,y+9,label if i<room-1 or len(legends)<=room else 'See string schedule',8)
            y+=14
    c.text(sx,h-69,'1:'+str(scale)+'   /   mm   /   Print at 100%',8,teal,True,span=sw)
    caption='Wiring is schematic. See the single-line diagram for combiner connections.' if mode=='wiring' else 'Dimensions in mm. Verify site measurements and equipment before installation.'
    if routing:
        caption='Plan centre lines and schematic links. Check vertical drops and allowances against the 3D routes.'
    if deck:
        caption='Only modules on this level are shown. Overall dimensions refer to the main building. Check site measurements.'
    c.finish(caption)
