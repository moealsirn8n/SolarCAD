"""Schedules use the frozen source and SolarCAD's shared electrical screening."""
from io import BytesIO, StringIO
import re
from openpyxl import Workbook
from openpyxl.styles import PatternFill, Font, Alignment
from openpyxl.utils import get_column_letter
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
import ezdxf
from documentation import publication

def panel_label(p):
    # Older frozen export jobs may predate custom panel numbering.
    return p.get('panelLabel') or 'P'+str(p['n'])

def tables(m, data):
    d = data['archive']['drawing']
    scene = data['scene']
    e = scene['electrical']
    default = 'Manual - unverified' if d.get('ratings') else 'Reference example'
    def pin(model, default=default):
        return f"{model['label']} R{model['version']}" if model else default
    equipment = d.get('equipment', {})
    panels, strings, devices, materials, routes = [], [], [], [], []
    index = {p['id']:panel_label(p) for p in scene['panels']}
    frames = {p['id']:p['name'] for p in d.get('structures', [])}
    boxes = {b['id']:b['name'] for b in e['combiners']}
    for p in scene['panels']:
        s = p.get('string')
        panels.append([panel_label(p), pin(p.get('variant',equipment.get('module'))),
                       p.get('variant',e['ratings'])['watts'],round(p['x']*10,3),round(p['y']*10,3),
                       'Landscape' if p['landscape'] else 'Portrait',frames.get(p.get('structureId'),'Free'),
                       d['strings'][s-1]['name'] if s else 'Unassigned',p.get('seq'),p['id']])
    for row in e['strings']:
        s = row['s']
        inv = row['inv']
        box = s.get('combiner',{})
        strings.append([s['name'],row['n'],round(row['power'],4),e['trackers'][inv]['name'] if inv>=0 and inv<len(e.get('trackers',[])) else 'Unconnected',
                        s['mppt'] if inv>=0 else None,s.get('port',1) if inv>=0 else None,
                        boxes.get(box.get('id'),'Direct' if inv>=0 else 'Unassigned'),box.get('input','-'),' > '.join(index[n] for n in s['panels'])])
    # Reconcile installed panels by supporting roof and pinned model, including
    # unassigned modules. This count does not depend on circuit completion.
    counts={}
    levels={deck['id']:deck['name'] for deck in scene.get('decks',[])}
    for p in scene['panels']:
        model=p.get('variant',equipment.get('module'))
        watts=p.get('variant',e['ratings'])['watts']
        group=(p.get('level','deck'),pin(model),watts)
        counts[group]=counts.get(group,0)+1
    for (level,model,watts),count in counts.items():
        devices.append([levels.get(level,'Main roof'),'PV module · '+model,count,
                        f'{watts:g} W',f'{count*watts/1000:g} kWp installed'])
    for t in e['trackers']:
        devices.append([t['name'],pin(equipment.get('inverter')),1,
                        str(e['ratings']['acKw'])+' kW AC',str(len(t['inputs']))+' MPPT'])
    for b in e['combiners']:
        devices.append([b['name'],b['mode']+' combiner',1,str(b['inputs'])+' inputs',b['source'] or 'Missing'])
    for b in e.get('boards', []):
        rating = f"{b.get('volts', '—')} V / {b.get('amps', '—')} A"
        devices.append([b['name'], 'AC distribution board', 1, rating,
                        f"{b.get('used',len(b['inlets']))}/{b['ways']} ways · {b['source'] or 'Source required'}"])
    for run in scene.get('cabinetRuns', []):
        devices.append([run['label'], 'AC feeder' if run['ac'] else 'DC pair', 1,
                        f"{run['metres']:.2f} m", 'Plan centre line · excludes vertical runs and allowance'])
    for a in d.get('engineering',{}).get('equipment',[]):
        rating = ' / '.join(str(a[k])+unit for k,unit in [('volts',' V'),('amps',' A')] if k in a)
        devices.append([a['name'],pin(a.get('catalog'),a['kind']),a['quantity'],rating or 'Missing',a['source'] or 'Missing'])
    for b in e['bom']:
        key = b['item'].split(' · ')[0]
        how = 'Counted' if key in ('Module','Inverter','Combiner','AC distribution board') else 'Manual'
        if key=='DC cable':
            how = 'Calculated, 2 x route'
        materials.append([b['item'],b['quantity'],b['unit'],how,b['source'] or 'Missing'])
    for frame in d.get('structures',[]):
        materials.append([frame['name'],1,'frame','Counted',frame['kind']])
    if d.get('structures'):
        materials.append(['Mounting hardware',None,'ea','Missing','No verified mounting rule'])
    if not e['routes']:
        materials.append(['DC cable',None,'m','Missing','No documented DC circuit'])
    for r in e['routes']:
        route = r.get('route',{})
        applied = r.get('applied',{})
        if not applied or not route.get('length'):
            materials.append([r['label'],None,'m','Missing','Route length or conductor missing'])
        routes.append([r['label'],route.get('length'),applied.get('area'),r['imp'],r['isc'],applied.get('drop'),
                       applied.get('percent'),route.get('source') or 'Missing'])
    if 'materials' in scene:
        materials=[[b['item'],b['quantity'],b['unit'],b['basis'],b['source']] for b in scene['materials']]
    result = {
        'panels':('Panel schedule',['Panel','Model','W','X mm','Y mm','Orientation','Frame','String','Order','Panel ID'],panels),
        'stringsTable':('String schedule',['String','Modules','kWp','Inverter','MPPT','Port','Combiner','Input','Panel order'],strings),
        'equipment':('Equipment schedule',['Tag','Equipment','Quantity','Rating','Source or input count'],devices),
        'bom':('Bill of materials',['Item','Quantity','Unit','Basis','Source'],materials),
        'electrical':('Electrical calculations',['String','Voc V','Vmp V','Cold Voc V','Hot Vmp V','Imp A','Isc A','DC kWp'],
            [[r['s']['name'],r['voc'],r['vmp'],r.get('cold',r.get('coldReason','Check Voc %/°C and cell °C')),
              r.get('hot',r.get('hotReason','Check Vmp %/°C and cell °C')),r['imp'],r['isc'],r['power']] for r in e['strings']]),
        'routes':('DC routes',['Circuit','One way m','mm²','Imp A','Isc A','Drop V','Drop %','Source'],routes),
        'findings':('Engineering findings',['Level','Finding'],[[r['level'],r['text']] for r in e['findings']])}
    if data.get('run'):
        months = data['run']['result']['monthly']
        result['energy']=('Energy production',['Month','Days','POA kWh/m²','DC kWh','AC kWh','Clipping kWh'],
                          [[r[k] for k in ('month','days','poa','dc','ac','clipping')] for r in months])
        result['shade']=('Shading analysis',['Month','Representative day','Lost DC kWh','DC shade loss %'],
                         [[r['month'],r['date'],r['shadeLoss'],100*r['shadeLoss']/(r['dc']+r['shadeLoss']) if r['dc']+r['shadeLoss'] else None] for r in months])
    result.update(publication(m,data))
    return result

def spreadsheet(m,data):
    book=Workbook()
    book.remove(book.active)
    scene=data['scene']
    rows=[['Organization',m['organization']],['Project',m['project'].get('project')],['Design',m['name']],
          ['Design ID',m['id']],['Revision',m['version']],['Review',m['status']],['Source SHA-256',m['layoutHash']],
          ['Modules',len(scene['panels'])],['DC kWp',scene['kw']],['Strings',len(data['archive']['drawing']['strings'])],
          ['Inverters',len(scene['inverters'])],['Coordinates','mm from drawing origin, positive Y down'],
          ['Scope','Preliminary. Missing quantities are not zero. Check source data.']]
    e=scene['electrical']
    c=e.get('capacity')
    if c:
        rows.extend([[name,c.get(key)] for name,key in [
            ('Installed DC kWp','installedDc'),('Connected DC kWp','connectedDc'),
            ('Disconnected strings kWp','disconnectedDc'),('Unassigned kWp','unassignedDc'),
            ('Installed AC kW','installedAc'),('Connected AC kW','connectedAc'),
            ('Installed DC/AC','installedRatio'),('Connected DC/AC','connectedRatio'),('Connection %','completion')]])
        rows.extend([['Unassigned panels',len(c['free'])],['Disconnected panels',len(c['loose'])],
                     ['Issue status','Draft - limits exceeded' if any(f['level']=='Limit' for f in e['findings']) else 'Preliminary - review required']])
    climate=data['scene']['electrical'].get('climate') or {}
    rows.extend([['Cold cell °C',climate.get('coldC')],['Hot cell °C',climate.get('hotC')]])
    for entry in (data['scene']['electrical'].get('assumptions') or {}).get('thermal',[]):
        rows.append(['Voltage coefficient source',entry['source']])
    if data.get('run'):
        rows.append(['Energy basis','Electrically connected model' if data['run']['result']['method']=='SC-Y2' else 'Preliminary whole-array potential'])
        rows.extend([['Study',data['run']['name']],['Weather',data['run']['inputs']['source']],['AC kWh',data['run']['result']['ac']]])
    sheets={'summary':('Summary',['Design record','Value'],rows),**tables(m,data)}
    if c:
        sheets['inputs']=('PV inputs',['Inverter','MPPT','Input','Tracker Imp A','Tracker Isc A','Input Imp A','Input Isc A','DC max V','MPPT min V','MPPT max V'],
            [[inv['name'],t['mppt'],p['name'],l.get('maxImp'),l.get('maxIsc'),p.get('imp'),p.get('isc'),l.get('maxV'),l.get('minMppt'),l.get('maxMppt')]
             for inv in e['trackers'] for t in inv['inputs'] for l in [t['limit']] for p in l['sockets']])
    graph=e.get('network')
    if graph:
        rows.extend([['AC trace destination',graph['boundary']],['DC kWp traced to destination',graph['atDestination']],
                     ['Panels traced to destination',graph['panels']]])
        by_id={v['id']:v['name'] for v in (e.get('assumptions') or {}).get('equipment',[])}
        legs={v['id']:v for v in graph['legs']}
        # Keep module count and nameplate capacity additive, even on multi-board paths.
        paths=[]
        for path in graph['paths']:
            route=[legs[key] for key in path['legs']]
            names=' / '.join(leg['label'] for leg in route) or path['stop']
            devices=' / '.join(f"{leg['label']} · {by_id[i]}" for leg in route for i in leg['devices'])
            paths.append([path['name'],path['modules'],path.get('input'),graph['boundary'],
                          'Yes' if path['reached'] else 'No',path['kw'],names,devices])
        sheets['paths']=('Circuit paths',['String','Modules','PV input','Destination','Linked','DC kWp','Circuit','Assigned devices'],paths)
    for code,(name,headers,records) in sheets.items():
        ws=book.create_sheet(name)
        ws.freeze_panes='B2'
        ws.sheet_view.showGridLines=False
        ws.sheet_properties.pageSetUpPr.fitToPage=True
        ws.page_setup.orientation='landscape'
        ws.page_setup.fitToWidth=1
        ws.page_setup.fitToHeight=0
        ws.print_title_rows='1:1'
        ws.oddFooter.center.text='Preliminary for review / v'+str(m['version'])
        widths=[len(t)+4 for t in headers]
        for i,row in enumerate([headers]+records,1):
            for col,item in enumerate(row,1):
                value=item if item is not None else 'Missing'
                if isinstance(value,str):
                    value=ILLEGAL_CHARACTERS_RE.sub('',value)
                cell=ws.cell(row=i,column=col,value=value)
                if isinstance(value,str):
                    cell.data_type='s'
                cell.font=Font(name='Calibri',size=11,bold=i==1,color='FFFFFF' if i==1 else '16364A')
                cell.fill=PatternFill('solid',fgColor='15364A' if i==1 else 'EFF6F6' if i%2==0 else 'FFFFFF')
                cell.alignment=Alignment(vertical='center',wrap_text=True)
                if isinstance(value,float):
                    cell.number_format='#,##0.000'
                widths[col-1]=min(66,max(widths[col-1],len(str(value))+3))
            ws.row_dimensions[i].height=max(24,min(400,16*(1+max(len(str(v)) for v in row)//55)))
        ws.auto_filter.ref=ws.dimensions
        for col,width in enumerate(widths,1):
            ws.column_dimensions[get_column_letter(col)].width=width
        if code in ('panels','stringsTable') and records:
            row=len(records)+2
            ws.cell(row,1,'Total')
            if code=='stringsTable':
                ws.cell(row,2,sum(r[1] for r in records))
            ws.cell(row,3,sum(r[2] for r in records))
            for cell in ws[row]:
                cell.font=Font(bold=True,color='096757')
    buf=BytesIO()
    book.save(buf)
    return buf.getvalue()

def cad(m,data):
    doc=ezdxf.new('R2010',units=4)
    doc.header['$MEASUREMENT']=1
    space=doc.modelspace()
    d=data['archive']['drawing']
    scene=data['scene']
    for layer,color in [('AC_BOARD',6),('COMBINER',4),('AC_FEED',6),('DC_BUS',3)]:
        doc.layers.add(layer,color=color)
    for i,layer in enumerate(('ROOF','REGIONS','EXCLUSION','FRAME','PV','INVERTER','LABEL','DC_POS','DC_NEG','SERIES','DIMENSIONS')):
        doc.layers.add(layer,color=[7,8,1,3,5,4,7,1,5,2,6][i])
    def line(points,layer,closed=False):
        space.add_lwpolyline([(p['x']*10,-p['y']*10) for p in points],close=closed,dxfattribs={'layer':layer})
    def rect(p,w,h,layer):
        x,y=p['x'],p['y']
        line([dict(x=x,y=y),dict(x=x+w,y=y),dict(x=x+w,y=y+h),dict(x=x,y=y+h)],layer,True)
    def text(x,y,title,layer='LABEL'):
        clean=re.sub(r'[\r\n\t]',' ',title)
        space.add_text(clean,height=95,dxfattribs={'layer':layer}).set_placement((x*10,-y*10))
    line(scene['outline'],'ROOF',True)
    for region in d['roof'].get('regions',[]):
        line(region['points'],'REGIONS',True)
    for zone in d['roof'].get('exclusions',[]):
        line(zone,'EXCLUSION',True)
    for f in d.get('structures',[]):
        rect(f,f['w'],f['h'],'FRAME')
    for p in scene['panels']:
        rect(p,p['w'],p['h'],'PV')
        if m['sheets'][0]!='clean':
            label=panel_label(p)
            if m['sheets'][0] in ('strings','wiring') and p.get('string'):
                label=f"S{p['string']}.{p['seq']}"
            if m['sheets'][0]=='mppt':
                label='MPPT '+str(p.get('mppt') or '-')
            text(p['x']+8,p['y']+22,label)
    for i,p in enumerate(scene['inverters'],1):
        rect(p,100,96,'INVERTER')
        text(p['x']+4,p['y']+20,'INV-'+str(i))
    for b in scene.get('cabinets', []):
        rect(b,b['w'],b['h'],'AC_BOARD' if b['ac'] else 'COMBINER')
        text(b['x']+4,b['y']+20,b['name'])
    if m['sheets'][0]=='wiring':
        for run in scene.get('cabinetRuns', []):
            line(run['points'],'AC_FEED' if run['ac'] else 'DC_BUS')
        for c in scene['cables']:
            line(c['points'],{'negative':'DC_NEG','positive':'DC_POS','series':'SERIES'}[c['kind']])
    for dim in scene['dimensions']:
        line(dim['pts'],'DIMENSIONS',dim['kind']=='Area')
        p=dim['pts'][0]
        text(p['x'],p['y'],dim['label'],'DIMENSIONS')
    a=scene['outline']
    for p,q in zip(a,a[1:]+a[:1]):
        text((p['x']+q['x'])/2,(p['y']+q['y'])/2,str(round(10*((p['x']-q['x'])**2+(p['y']-q['y'])**2)**.5,1))+' mm','DIMENSIONS')
    text(min(p['x'] for p in a),min(p['y'] for p in a)-55,m['name']+' / v'+str(m['version'])+' / mm / Preliminary for review')
    doc.set_modelspace_vport(max(1000,(max(p['y'] for p in a)-min(p['y'] for p in a))*15),
                             center=(sum(p['x'] for p in a)*10/len(a),-sum(p['y'] for p in a)*10/len(a)))
    buf=StringIO()
    doc.write(buf)
    return buf.getvalue().encode('utf-8')
