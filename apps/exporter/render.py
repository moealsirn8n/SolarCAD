"""Generate one immutable artifact from a saved drawing, independent of the live viewport."""
import base64
import hashlib
import re
import json
import math
import zipfile
from io import BytesIO
import pypdfium2 as pdfium
from draw import Paper, ExportError, plan, titles, wrap, ink, muted, line, light, teal, orange, white
from elevations import elevation_sheets
from documentation import circuits
from schedules import cad, spreadsheet, tables

def sld(c,data):
    g=data['scene']['diagram']
    s=g['sheet']
    c.start(s['title'] or 'Single-line diagram','SINGLE-LINE DIAGRAM')
    w,h=c.w,c.h
    side=w-220
    c.rect(26,88,side-36,h-150,white,line)
    k=min((side-52)/g['width'],(h-172)/max(1,g['footer']-70))
    def pos(p):
        return ((side+16-g['width']*k)/2+p['x']*k,(h+20-g['footer']*k)/2+(p['y']-33)*k)
    if not g['blocks']:
        c.text(50,126,'No electrical equipment on this version.',11,muted)
    for wire in g['wires']:
        points=[pos(p) for p in wire['points']]
        color=teal if wire['source'] else '#416A9A'
        c.shape(points,color,max(.4,2*k))
        a,b=points[:2]
        for px,py in (points[0],points[-1]):
            c.rect(px-3*k,py-3*k,6*k,6*k,color)
        x=(a[0]+b[0])/2
        y=(a[1]+b[1])/2
        c.text(x,y-9*k,wire['label'],13*k,color,True,'center',200*k)
        c.text(x,y+18*k,wire['cable'],12*k,ink,False,'center',205*k)
    for block in g['blocks']:
        x,y=pos(block)
        color=orange if block.get('warning') else teal if block['source'] else '#416A9A'
        c.rect(x,y,252*k,block.get('height',108)*k,light,color,max(.4,1.5*k))
        c.rect(x,y,5*k,block.get('height',108)*k,color)
        c.text(x+14*k,y+20*k,block['kind'].upper(),11*k,color,True,span=226*k)
        c.text(x+14*k,y+45*k,block['name'],17*k,ink,True,span=226*k)
        for i,t in enumerate(block['detail'].splitlines()[:3]):
            c.text(x+14*k,y+(65+i*16)*k,t,12*k,ink,span=226*k)
    y=103
    for label,value in [('Drawing',s['number']),('Company',s['company'] or c.m['organization']),('Prepared by',s['author'])]:
        if value:
            c.text(side,y,label.upper(),7,muted,True)
            c.text(side,y+16,value,10,ink,True,span=190)
            y+=36
    c.text(side,y,'ENGINEERING NOTES',8,teal,True)
    y+=18
    notes=[t for n in g['notes'] for t in wrap(n,188,8) if t]
    for i,t in enumerate(notes):
        if y>h-78:
            if c.svg:
                c.text(side,y,'See PDF for continued notes.',8,muted)
                break
            c.finish('Schematic only. Manual additions appear in blue. Verify all connections.')
            c.start('Engineering notes','SINGLE-LINE DIAGRAM')
            side,y=35,100
        c.text(side,y,t,8)
        y+=12
    c.finish('Schematic only. Manual additions appear in blue. Verify connections and protective devices.')

def fmt(v):
    if v is None:
        return 'Missing'
    return str(round(v,3)) if isinstance(v,float) else str(v)

def table(c,code,content,data):
    name,headers,rows=content
    w,h=c.w,c.h
    weights={'panels':[7,19,6,9,9,12,11,11,7],'stringsTable':[14,9,7,11,7,6,11,6,29],
             'equipment':[17,22,10,17,34],'bom':[32,11,8,19,30],
             'electrical':[20,10,10,14,14,10,10,12],'routes':[24,12,8,8,8,9,9,22],'findings':[14,86]}
    weights.update({'index':[33,57,10],'basis':[23,77],'actions':[12,39,19,30],'branches':[9,21,10,15,8,17,20],
                    'headroom':[17,8,8,8,12,12,12,11,11],'checks':[8,14,9,9,9,9,10,11,11,10],'pathBudget':[22,8,34,12,12,12],
                    'issue':[25,75],'register':[30,49,21],'evidence':[28,15,14,43],
                    'duty':[23,23,20,10,24],'parts':[14,7,19,7,10,10,10,23]})
    fractions=weights.get(code,[1]*len(headers))
    spans=[(w-52)*x/sum(fractions) for x in fractions]
    size=8 if w<900 else 9
    footer='Calculated values use the saved design. Missing values indicate unavailable inputs.'
    if code=='headroom':
        footer='Margins show available headroom. Negative values exceed the applicable bound. Missing means the input or rating was unavailable.'
    if code=='checks':
        footer='DC voltage drop and signed AC voltage change. Positive AC change indicates rise. Check complete path budgets separately.'
    if code=='parts':
        footer='Internal component detail only. Check overlap with scheduled equipment before procurement.'
    if code=='index':
        footer='Check requirements with the reviewing authority. This package has not been submitted or certified.'
    if code in ('register','issue','evidence'):
        footer='For review only. Evidence references and internal workflow status do not establish engineering or authority acceptance.'
    if code=='panels':
        footer='Coordinates in mm from drawing origin, positive Y down. Full panel IDs are in the workbook.'
    if code=='bom':
        footer='Quantity basis is shown per item. Review cable allowances and mounting hardware before procurement.'
    def start(continued):
        c.start(name+(' / continued' if continued else ''),'SCHEDULES')
        y=92
        if code=='index' and not continued:
            issue=c.m['issue']
            meta=c.m['review']
            title=(meta.get('reference') or 'Unnumbered')+'  /  '+(meta.get('prepared') or 'Preparer not recorded')
            c.text(26,y+10,title,10,ink,True,span=w-52)
            y+=23
            cards=[('OUTPUTS TO '+issue['boundary'].upper(),f"{issue['reached']} / {issue['inverters']}"),
                   ('LIMITS EXCEEDED',issue['blockers']),('NOT VERIFIED',issue['missing']),
                   ('WARNINGS',issue['warnings']),('OPEN COMMENTS',issue['openComments'])]
            width=(w-52)/len(cards)
            for j,(heading,value) in enumerate(cards):
                x=26+j*width
                c.rect(x,y,width-4,51,light)
                c.text(x+9,y+16,heading,8,muted,True,span=width-18)
                c.text(x+9,y+40,str(value),16,orange if j in (1,2,3) and value else teal,True,span=width-18)
            y+=71
            c.text(26,y,'Review the findings in 03 Calculations and resolve open items before issue.',10,ink,True,span=w-52)
            y+=20
            c.text(26,y,f"{len(meta['records'])} of 6 references recorded   /   {len(issue['files'])} source files attached   /   See Manifest.json for file checksums.",9,muted,span=w-52)
            y+=20
        if code in ('energy','shade'):
            run=data['run']
            r=run['result']
            title=f"{run['name']}   /   {r['method']}   /   {run['inputs']['year']}   /   {run['inputs']['source']}"
            c.text(26,y+8,title,9,teal,True,span=w-52)
            y+=24
            if code=='energy':
                c.text(26,y+9,f"Annual AC {r['ac']:,.1f} kWh     DC {r['dc']:,.1f} kWh     Specific yield {r['specific']:,.1f} kWh/kWp     Clipping {r['clipping']:,.1f} kWh",10,ink,True,span=w-52)
            else:
                c.text(26,y+9,f"DC loss from beam shading {r['shadeLoss']:,.1f} kWh    /    Obstacles {'included' if run['inputs']['obstacles'] else 'excluded'}    /    Representative days",10,ink,True,span=w-52)
            y+=23
        if code=='electrical':
            e=data['scene']['electrical']
            c.text(26,y+8,f"SC-E1     AC {e['ac']['acKw']} kW     AC current (A) {fmt(e['ac'].get('acA'))}     Design basis: {(e.get('assumptions') or {}).get('basis') or 'Missing'}",9,teal,True,span=w-52)
            t=e.get('climate') or {}
            caption=(f"Cell temperatures    Cold {t['coldC']} °C    Hot {t['hotC']} °C" if t else 'Set cold and hot cell temperatures in Exports > Voltage inputs.')
            c.text(26,y+24,caption+'     Voltage coefficients use %/°C relative to 25 °C.',8,muted,span=w-52)
            y+=40
        x=26
        c.rect(x,y,w-52,24,ink)
        for label,span in zip(headers,spans):
            c.text(x+5,y+16,label,size,white,True,span=span-10)
            x+=span
        return y+24
    y=start(False)
    if not rows:
        c.text(32,y+24,'No records on this revision.',10,muted)
    for i,row in enumerate(rows):
        cells=[wrap(fmt(item),span-10,size) for item,span in zip(row,spans)]
        lines=max(map(len,cells))
        offset=0
        while offset<lines:
            if y>h-84:
                c.finish(footer)
                y=start(True)
            count=min(lines-offset,max(1,int((h-62-y)/12)))
            height=count*12+10
            if i%2==0:
                c.rect(26,y,w-52,height,light)
            x=26
            for cell,span in zip(cells,spans):
                for j,text in enumerate(cell[offset:offset+count]):
                    c.text(x+5,y+14+12*j,text,size,orange if text.startswith(('Missing','Set cell','Add Voc','Add Vmp')) else ink,span=span-9)
                x+=span
            c.shape([(26,y+height),(w-26,y+height)],line,.4)
            y+=height
            offset+=count
    if code in ('energy','shade'):
        for j,t in enumerate(wrap(data['run']['result']['scope'],w-52,8)):
            c.text(26,y+17+j*12,t,8,muted)
        method=data['run']['result']['method']
        footer=method+(' / Electrically connected model.' if method=='SC-Y2' else ' / Preliminary whole-array potential.')+' Review weather and losses.'
    c.finish(footer)

def cover(c,data,proposal):
    m,w,h=c.m,c.w,c.h
    g=data['scene']
    d=data['archive']['drawing']
    project=m['project']
    e=g['electrical']
    run=data.get('run')
    c.start('Solar PV proposal' if proposal else 'PV engineering report','SYSTEM OVERVIEW')
    c.rect(26,91,w-52,96,ink)
    c.rect(26,91,6,96,c.brand)
    c.text(48,115,project.get('client') or 'SYSTEM DESIGN',10,'#86E0CC',True,span=w-96)
    c.text(48,145,project.get('project') or m['name'],21,white,True,span=w-96)
    c.text(48,169,'   /   '.join(filter(None,[project.get('ref'),project.get('location'),project.get('address'),project.get('system')])) or 'Site details to be confirmed',9,white,span=w-96)
    cards=[('DC CAPACITY',f"{g['kw']:.2f} kWp"),('AC CAPACITY',f"{e['ac']['acKw']:.2f} kW"),
           ('PV MODULES',len(g['panels'])),('STRINGS',len(d['strings'])),('INVERTERS',len(g['inverters']))]
    for i,(title,value) in enumerate(cards):
        span=(w-52)/5
        x=26+i*span
        c.rect(x,202,span-3,61,light)
        c.text(x+11,221,title,8,muted,True)
        c.text(x+11,249,value,16,teal,True,span=span-20)
    x=w*.56
    y=290
    c.text(26,y,'Design basis',12,ink,True)
    specs=d.get('equipment',{})
    fallback='Manual - unverified' if d.get('ratings') else 'Reference example'
    rows=[('Module',specs.get('module',{}).get('label') or fallback),
          ('Inverter',specs.get('inverter',{}).get('label') or fallback),
          ('Structures',str(len(d.get('structures',[])))),('Review',m['status']+' / '+str(len(e['findings']))+' engineering findings'),
          ('Villa / plot',' / '.join(filter(None,[m['villa'],m['plot']])) or 'Not supplied')]
    for key,val in rows:
        y+=20
        c.text(26,y,key,9,muted)
        c.text(125,y,val,9,ink,span=x-143)
        c.shape([(26,y+6),(x-24,y+6)],line,.5)
    c.text(x,290,'Connected AC estimate' if run and run['result']['method']=='SC-Y2' else 'Preliminary AC potential',12,ink,True)
    if run:
        r=run['result']
        c.text(x,313,f"{r['ac']:,.0f} kWh/year",14,teal,True)
        span=(w-36-x)/12
        peak=max(1,max(q['ac'] for q in r['monthly']))
        for i,month in enumerate(r['monthly']):
            height=56*month['ac']/peak
            c.rect(x+i*span,381-height,span-5,height,teal)
            c.text(x+i*span,395,month['month'],7,muted)
        c.text(x,413,run['inputs']['source']+' / '+r['method'],8,muted,span=w-26-x)
    else:
        for i,t in enumerate(wrap('No saved production study was selected for this revision. Energy and shading figures are unavailable.',w-x-42,10)):
            c.text(x,315+i*16,t,10,muted)
    body=m['notes'] or ('Confirm the proposed equipment and site measurements with your installer before proceeding.' if proposal else e['scope'])
    c.text(26,439,'Project notes',11,ink,True)
    y=459
    for t in wrap(body,w-56,9):
        if y>h-56:
            c.finish('Preliminary design for review.')
            c.start('Project notes / continued','SYSTEM OVERVIEW')
            y=98
        c.text(26,y,t,9,muted)
        y+=12
    c.finish('Preliminary design for review. Workspace approval does not certify the installation.')

def document(m,data,format,progress):
    e=data['scene']['electrical']
    if any(f['level']=='Limit' for f in e['findings']):
        m={**m,'status':'Draft - limits exceeded'}
    paper=Paper(m,data.get('logo'),format=='svg')
    paper.capacity=e.get('capacity')
    paper.network=e.get('network')
    available=tables(m,data)
    chosen=m['sheets'][:]
    if format in ('report','proposal','handover','calculation'):
        proposal=format=='proposal'
        cover(paper,data,proposal)
        chosen=['physical','energy','shade'] if proposal else ['physical','wiring','sld','electrical','stringsTable','equipment','bom','energy','shade','panels']
        if format=='calculation':
            chosen=['electrical','stringsTable','equipment','bom','energy','shade']
        elif not proposal:
            chosen.insert(chosen.index('sld')+1,'circuits')
        if not proposal:
            chosen.insert(chosen.index('electrical')+1,'checks')
    pages=[]
    for code in chosen:
        if code in ('energy','shade') and not data.get('run'):
            continue
        if code=='checks':
            detail=['basis','headroom','branches','checks','pathBudget','duty','parts','actions']
            pages.extend(k for k in detail if available[k][2] or k in ('basis','checks','actions'))
            continue
        pages.append(code)
        if code=='electrical':
            pages.extend(['routes'] if 'checks' in chosen else ['routes','findings'])
    for i,code in enumerate(pages):
        progress(12+int(58*i/len(pages)),f'Sheet {i+1} of {len(pages)}')
        if code in ('mainRoof','upperRoofs'):
            decks=data['scene']['decks']
            for deck in (decks[:1] if code=='mainRoof' else decks[1:]):
                plan(paper,data,'physical',deck)
        elif code=='elevations':
            elevation_sheets(paper,data)
        elif code in titles or code=='routing':
            plan(paper,data,code)
        elif code=='circuits':
            circuits(paper,data)
        elif code=='sld':
            sld(paper,data)
        else:
            table(paper,code,available[code],data)
    if not paper.page:
        raise ExportError('No matching roof or mounted equipment on this revision. Choose a different sheet.')
    return paper.bytes()

def serialize(value):
    return json.dumps(value,ensure_ascii=False,separators=(',',':')).encode()

def generate(m,data,progress):
    fmt=m['format']
    progress(10,'Reading frozen revision')
    if fmt=='json':
        return serialize(data['archive'])
    if fmt=='dxf':
        return cad(m,data)
    if fmt=='xlsx':
        return spreadsheet(m,data)
    if fmt=='review':
        return review_set(m,data,progress)
    raw=document(m,data,fmt,progress)
    if fmt=='png':
        progress(80,'Rasterizing layout')
        doc=pdfium.PdfDocument(raw)
        page=doc[0]
        image=page.render(scale=4800/page.get_width()).to_pil()
        stream=BytesIO()
        image.save(stream,'PNG')
        page.close()
        doc.close()
        return stream.getvalue()
    if fmt=='handover':
        progress(75,'Preparing schedules')
        manifest={**m,'files':{}}
        files={'Engineering report.pdf':raw,'Schedules.xlsx':spreadsheet(m,data),
               'Layout.dxf':cad({**m,'sheets':['physical']},data),'Design.json':serialize(data['archive'])}
        progress(90,'Packing handover')
        out=BytesIO()
        with zipfile.ZipFile(out,'w',compression=zipfile.ZIP_DEFLATED) as z:
            for name,value in files.items():
                manifest['files'][name]=hashlib.sha256(value).hexdigest()
                z.writestr(name,value)
            z.writestr('Manifest.json',serialize(manifest))
        return out.getvalue()
    return raw
def review_set(m,data,progress):
    """Build every document from one queue snapshot, without including the editable archive."""
    g=data['scene']
    e=g['electrical']
    store={}
    index=[]
    def include(name,value,description,pages=None):
        store[name]=value
        index.append([name,description,pages if pages is not None else '—'])
    def pdf(name,desc,sections,kind='pdf'):
        content=document({**m,'sheets':sections},data,kind,lambda *_:None)
        reader=pdfium.PdfDocument(content)
        try:
            include(name,content,desc,len(reader))
        finally:
            reader.close()
    progress(15,'Preparing installation sheets')
    sections=['mainRoof']
    if len(g['decks'])>1:
        sections.append('upperRoofs')
    if g['elevations']:
        sections.append('elevations')
    sections.extend(['routing','numbering'])
    pdf('01 Installation.pdf','Roof levels, available elevations, routing and numbering',sections)
    progress(32,'Following saved circuits')
    pdf('02 Single-line.pdf','Saved single-line diagram and generated circuit detail',['sld','circuits'])
    progress(47,'Documenting calculations')
    pdf('03 Calculations.pdf','Electrical basis, margins, circuit checks, findings and quantities',[],'calculation')
    progress(64,'Building schedules')
    include('04 Schedules.xlsx',spreadsheet(m,data),'Equipment, quantities, calculations and evidence')
    include('05 Layout.dxf',cad({**m,'sheets':['physical']},data),'Drawing geometry in millimetres')
    progress(80,'Verifying evidence')
    evidence=data.get('evidence',[])
    if len(evidence)!=len(m['issue']['files']):
        raise ExportError('Evidence list changed. Create a new package.')
    for j,(entry,expected) in enumerate(zip(evidence,m['issue']['files']),1):
        raw=base64.b64decode(entry['content'],validate=True)
        if entry['id']!=expected['id'] or hashlib.sha256(raw).hexdigest()!=expected['sha']:
            raise ExportError('Evidence changed. Create a new package.')
        name=re.sub(r'[^a-zA-Z0-9._-]','_',expected['name']).strip('.')
        include(f'Evidence/{j:02} '+name,raw,expected['scope']+' / '+expected['name'])
    progress(89,'Creating revision index')
    status='Draft - limits exceeded' if any(f['level']=='Limit' for f in e['findings']) else 'Review only'
    paper=Paper({**m,'status':status},data.get('logo'))
    paper.capacity=e.get('capacity')
    paper.network=e.get('network')
    table(paper,'index',(m['review']['stage']+' review package',['Document','Purpose','Pages'],index),data)
    available=tables(m,data)
    for key in ('issue','register','evidence'):
        if key=='evidence' and not evidence:
            continue
        table(paper,key,available[key],data)
    store['00 Read first.pdf']=paper.bytes()
    manifest={**m,'scope':'Review only. No submission or certification.','documents':index,
              'files':{k:hashlib.sha256(v).hexdigest() for k,v in store.items()}}
    out=BytesIO()
    with zipfile.ZipFile(out,'w',compression=zipfile.ZIP_DEFLATED) as z:
        for key in sorted(store):
            z.writestr(key,store[key])
        z.writestr('Manifest.json',serialize(manifest))
    return out.getvalue()
