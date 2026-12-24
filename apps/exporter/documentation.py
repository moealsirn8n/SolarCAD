"""Publication tables shared by the workbook and the paginated calculation report."""
from collections import Counter
from draw import ink, muted, light, line, white, teal, orange

TOPICS = [('site','Site approval and permits'),('products','Equipment eligibility and certificates'),
          ('structure','Structural review'),('grid','Metering, protection and grid studies'),
          ('inspection','Inspection and test records'),('asBuilt','As-built drawings and sign-off')]

def boundary_rows(m):
    x=m['issue']
    review=m['review']
    previous=x.get('previous')
    rows=[['Package',review['stage']+' review only'],['Revision','v'+str(m['version'])+' · '+(m.get('label') or m['name'])],
          ['Document reference',review.get('reference') or 'Not assigned'],['Prepared by',review.get('prepared') or 'Not recorded'],
          ['Saved',m['saved']],['Generated',m['generated']],['Workflow review',m['status']],
          ['Comparison','v'+str(previous) if previous else 'First available version'],
          ['Changed sections',', '.join(x['changes']) or ('No drawing changes' if previous else 'No previous version')],
          ['Open comments',x['openComments']],['Limits exceeded',x['blockers']],['Not verified',x['missing']],
          ['Warnings',x['warnings']],['Connected outputs',f"{x['reached']} of {x['inverters']} traced to {x['boundary']}"],
          ['Layout SHA-256',m['layoutHash']],['Study SHA-256',m.get('studyHash','No study included')]]
    return rows

def register(m):
    refs={row['topic']:row['reference'] for row in m['review']['records']}
    return [[label,refs.get(key,'No reference recorded'),'Reference only' if key in refs else 'Review applicability']
            for key,label in TOPICS]

def tags(e):
    counts=Counter()
    result={}
    for leg in (e.get('network') or {}).get('legs',[]):
        side=leg['side']
        counts[side]+=1
        result[leg['id']]=f"{side}-{counts[side]:03}"
    return result

def publication(m,data):
    scene=data['scene']
    e=scene['electrical']
    d=data['archive']['drawing']
    a=d.get('engineering',{})
    i=a.get('installation',{})
    results=e.get('installation',{})
    ids=tags(e)
    # Current and voltage figures below are the saved engineering results.
    graph=e.get('network',{})
    devices={p['id']:p for p in a.get('equipment',[])}
    conductors={p['id']:p for p in a.get('conductors',[])}
    cables={r['id']:r for r in e.get('routes',[])+results.get('branches',[])}
    schedule=[]
    checks=[]
    for leg in graph.get('legs',[]):
        key=leg['id']
        assigned=[devices[k] for k in leg['devices'] if k in devices]
        line=ids[key]
        r=cables.get(key,{})
        route=r.get('route') or {}
        applied=r.get('applied') or {}
        spec=conductors.get(applied.get('conductor'),{})
        schedule.append([line,leg['label'],route.get('length'),spec.get('name'),applied.get('area'),
                         ' / '.join(p['name'] for p in assigned) or 'Not verified',route.get('source') or None])
        dc=leg['side']=='DC'
        factor=r.get('factor',route.get('factor'))
        if dc and 'corrections' in route:
            f=route['corrections']
            factor=f['ambient']*f['grouping']*f['other'] if all(f.get(t) for t in ('ambient','grouping','other')) and 'factor' not in route else None
        checks.append([line,route.get('method') or None,route.get('temperature'),factor,
                       route.get('designA') if dc else r.get('current'),route.get('protection'),applied.get('ampacity'),
                       applied.get('drop' if dc else 'rise'),applied.get('percent'),route.get('maxDrop')])
    paths=[[p['label'],p['side'],' > '.join(ids.get(k,'?') for k in p['ids']) or 'Open',
            p.get('volts'),p.get('percent'),p.get('max')] for p in results.get('paths',[])]
    margins=[[r['name'],r['mppt'],r['strings'],r['kw'],r.get('cold'),r.get('hot'),r.get('upper'),r.get('imp'),r.get('isc')]
             for r in e.get('margins',[])]
    findings=[]
    for f in e['findings']:
        severity=f.get('severity') or {'Limit':'Critical','Missing':'Not verified','Review':'Warning'}[f['level']]
        findings.append([severity,f['text'],f.get('source') or 'Drawing / inputs',f.get('fix') or 'Review in Validation'])
    installs=[]
    info={v['id']:v for v in i.get('devices',[])}
    for item in results.get('devices',[]):
        a1=devices[item['id']]
        p=info.get(item['id'],{})
        if p.get('feed')!=item['feed']:
            p={}
        ref=ids[item['feed']]+' / '+a1['name']
        def add(label,value,unit):
            installs.append([ref,label,value,unit,p.get('source') or a1.get('source') or None])
        add('Rated voltage',a1.get('volts'),'V')
        if item['spd']:
            for k,label,unit in [('uc','Uc','V'),('minUc','Required Uc','V'),('up','Up','kV'),('withstand','Impulse withstand','kV')]:
                add(label,p.get(k),unit)
        else:
            add('Rated current',a1.get('amps'),'A')
            add('Circuit demand',item.get('load'),'A')
            add('Poles',p.get('poles'),'poles')
        if item['breaker']:
            add('Prospective fault',p.get('faultKA'),'kA')
            add('Breaking capacity',p.get('breakingKA'),'kA')
            if ref.startswith('DC-'):
                add('Reverse contribution',item.get('reverseA'),'A')
                add('Reverse limit',p.get('reverseLimit'),'A')
        add('Coordination record',p.get('coordination'),'ref')
    pe={v['feed']:v for v in results.get('earth',[])}
    for p in i.get('earth',[]):
        if p['feed'] not in ids:
            continue
        for label,value,unit in [('PE minimum',p.get('minimum'),'mm²'),('PE thermal',pe.get(p['feed'],{}).get('thermal'),'mm²'),
                                ('PE selected',p.get('area'),'mm²'),('Bond',p.get('bond'),'mm²'),
                                ('Continuity',p.get('continuity'),'Ω'),('Earth resistance',p.get('resistance'),'Ω')]:
            installs.append([ids[p['feed']],label,value,unit,p.get('source')])
    boards={v['id']:v for v in results.get('boards',[])}
    assemblies={v['id']:v for v in i.get('assemblies',[])}
    parts=[]
    for b in e.get('boards',[]):
        size=boards.get(b['id'],{}).get('size') or {}
        assembly=assemblies.get(b['id'],{})
        for label,value,unit in [('AC demand',b.get('current'),'A'),('Busbar',b.get('amps'),'A'),
                                 ('Minimum internal W × H × D',' × '.join(str(size[k]) for k in ('width','height','depth')) if size else None,'mm')]:
            installs.append([b['name'],label,value,unit,assembly.get('source') or b.get('source') or None])
        for part in assembly.get('parts',[]):
            parts.append([b['name'],part.get('rail'),part.get('name'),part.get('quantity'),part.get('width'),part.get('height'),part.get('depth'),assembly.get('source')])
    if 'dewa' in i:
        result=results.get('dewa') or {}
        for key,label,unit in [('eligible','Eligible TCL','kW'),('allowance','Plot allowance','kW'),('cap','Stricter cap','kW'),
                               ('total','Maximum AC total','kW'),('protection','Interface screen','Review')]:
            installs.append(['LV screen',label,result.get(key),unit,i['dewa'].get('source')])
    basis=[['Design basis',a.get('basis') or 'Not verified'],
           ['Supply',f"{a.get('acV','?')} V / {a.get('phases','?')} phase / PF {a.get('pf','?')}"],
           ['Inverter maximum',f"{i.get('maxOutputA','?')} A / {i.get('maxOutputKw','?')} kW per unit / {i.get('source') or 'Not verified'}"],
           ['Thermal voltage','V(T) = V at STC × [1 + coefficient (%/°C) × (T - 25) / 100]. Use a separate Vmp coefficient.'],
           ['Tracker margins','Upper limits minus demand. Minimum Vmp margin uses hot Vmp minus the lower bound. Negative headroom requires review.'],
           ['Cable duty','Corrected A = declared ampacity × one combined factor or the product of the individual factors. Check load, protection and ampacity.'],
           ['DC drop','2 × one-way km × R at operating temperature × STC Imp. Check optimizer output separately.'],
           ['AC rise (+) or drop (-)','m × one-way km × I × (R × PF ± X × sin φ). m = 2 single phase or √3 balanced three phase.'],
           ['Paths','Sum signed volts once per segment. Divide by supply V for AC or string STC Vmp for DC. Blank segments prevent a total.'],
           ['Protective conductor','Thermal PE area = fault A × √(clearing seconds) / k, through 5 s. Verify installation minimum and fault study.'],
           ['Limitations','Preliminary design review. Confirm manufacturer data, cable runs, assembly, applicable rules and field tests independently.']]
    result={
        'basis':('Calculation basis',['Method','Input or calculation'],basis),
        'branches':('Circuit register',['Ref','From and to','Length m','Cable','mm²','Assigned devices','Route source'],schedule),
        'checks':('Cable checks',['Ref','Method','Temp °C','Factor','Load A','Device A','Cable A','Change V','Change %','Limit %'],checks),
        'pathBudget':('Path budgets',['From','Side','Segments','Change V','Change %','Limit %'],paths),
        'headroom':('MPPT margins', ['Inverter','MPPT','Strings','kWp','Cold Voc Δ V','Hot Vmp Δ V','Cold Vmp Δ V','Imp Δ A','Isc Δ A'],margins),
        'duty':('Protection and boards',['Circuit or DB','Check','Value','Unit','Source'],installs),
        'parts':('Board components',['Board','Rail','Part','Qty','Width mm','Height mm','Depth mm','Reference'],parts),
        'actions':('Review actions',['Severity','Finding','Source','Correction'],findings)}
    if m.get('issue'):
        result['issue']=('Revision record',['Item','Record'],boundary_rows(m))
        result['register']=('Evidence register',['Review topic','Reference','Status'],register(m))
        result['evidence']=('Selected files',['File','Scope','Uploaded','SHA-256'],
                            [[f['name'],f['scope'],f['created'][:10],f['sha']] for f in m['issue']['files']])
    return result

def circuits(c,data):
    """One row per physical segment. Never infer a link from a symbol's position."""
    scene=data['scene']
    e=scene['electrical']
    graph=e.get('network',{})
    wires={w['id']:w for w in scene['diagram']['wires'] if w['source']}
    blocks={b['id']:b for b in scene['diagram']['blocks']}
    ids=tags(e)
    devices={a['id']:a for a in (e.get('assumptions') or {}).get('equipment',[])}
    cables={r['id']:r for r in e.get('routes',[])+e.get('installation',{}).get('branches',[])}
    rows=[]
    for leg in graph.get('legs',[]):
        w=wires.get(leg['id'])
        if not w:
            raise ValueError('Saved electrical segment missing from single-line diagram')
        src,dst=blocks[w['from']],blocks[w['to']]
        cable=cables.get(leg['id'],{})
        spec=cable.get('applied') or {}
        length=(cable.get('route') or {}).get('length')
        note=f"{spec['area']:g} mm² · {length:g} m" if spec.get('area') and length else 'Cable unverified'
        if w.get('cable') and not spec:
            note=w['cable']+' · Check sizing'
        names=[devices[k]['name'] for k in leg['devices'] if k in devices]
        label=w['label'].split(' · '+names[0])[0] if names else w['label']
        rows.append((ids[leg['id']],src,dst,label,note,' / '.join(names) or 'No device assigned'))
    for p in graph.get('paths',[]):
        if not p.get('input') and p['id'] in blocks:
            rows.append(('DC open',blocks[p['id']],None,'Open PV input','',''))
    for p in graph.get('outputs',[]):
        if not p['reached'] and p['id'] in blocks:
            rows.append(('AC',blocks[p['id']],None,'Stops at '+p['stop'],'Missing path to '+graph['boundary'],''))
    per=max(1,int((c.h-183)/82))
    count=max(1,(len(rows)+per-1)//per)
    for page in range(count):
        c.start(f"Circuit sheets   /   {page+1} of {count}",'AUTOMATIC SINGLE-LINE DETAIL')
        c.text(26,96,'FROM',8,muted,True)
        c.text(c.w/2,96,'CIRCUIT  /  PV INPUT OR AC WAY  /  SIZING',8,teal,True,'center')
        c.text(c.w-26,96,'TO',8,muted,True,'right')
        if not rows:
            c.text(26,145,'No electrical links. Connect the equipment in Electrical Design.',11,muted)
        for n,(tag,src,dst,label,note,names) in enumerate(rows[page*per:(page+1)*per]):
            y=112+n*82
            w=(c.w-52)*.27
            left,right=26+w,c.w-26-w
            color=(teal if tag.startswith('DC') else '#345D96') if dst else orange
            for x,b in [(26,src),(right,dst)]:
                c.rect(x,y,w,67,light,color)
                c.rect(x,y,4,67,color)
                c.text(x+12,y+16,b['kind'].upper() if b else 'OPEN',8,color,True,span=w-18)
                c.text(x+12,y+33,b['name'] if b else 'Path incomplete',11,ink,True,span=w-18)
                detail=b.get('detail','').splitlines() if b else ['Check Trace circuits']
                for j,t in enumerate(detail[:2]):
                    c.text(x+12,y+47+j*11,t,8,muted,span=w-18)
            end=right if dst else (left+right)/2
            c.shape([(left,y+30),(end,y+30)],color,1.5)
            c.rect(left-2,y+28,4,4,color)
            c.rect(end-2,y+28,4,4,color)
            span=right-left-18
            c.text(c.w/2,y+19,tag+'   /   '+label,10,color,True,'center',span)
            c.text(c.w/2,y+46,note,9,ink,True,'center',span)
            c.text(c.w/2,y+60,names,8,muted,False,'center',span)
        c.finish('Follow matching equipment tags across rows. Device names show assignment only. See the saved SLD for manual additions.')
