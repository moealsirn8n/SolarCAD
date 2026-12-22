"""Dimensioned elevations of placed equipment in metres above site grade."""
from draw import ink, muted, line, light, teal, orange, white


def elevation_sheets(c,data):
    rows=data['scene'].get('elevations',[])
    # Keep dimensions legible even when cases are very small on long walls.
    for start in range(0,len(rows),3):
        c.start('Equipment elevations','PV INSTALLATION')
        slot=(c.h-146)/min(3,len(rows)-start)
        for i,row in enumerate(rows[start:start+3]):
            y=87+slot*i
            split=c.w*.63
            face=row.get('face')
            w,h,z=row['width'],row['height'],row['bottom']
            c.rect(26,y,c.w-52,slot-8,white,line)
            c.text(38,y+18,row['name'],11,ink,True,span=split*.46)
            label=(face['wall']+' / Edge '+str(face['edge'])) if face else 'Free standing'
            c.text(split-16,y+18,label,9,muted,False,'right',split*.42)
            bottom=y+slot-31
            left=38
            width=split-54
            along=row.get('along',0)
            if face:
                length=face['length']
                lo,hi=face['base'],face['endBase']
                a,b=face['left'],face['right']
                if face['reverse']:
                    along=length-along
                    a,b=b,a
                    lo,hi=hi,lo
            else:
                length=w*3
                along=length/2
                lo=hi=a=b=0
            scale=min(width/length,(slot-65)/max(a,b,z+h,.01))
            left+=(width-length*scale)/2
            right=left+length*scale
            if face:
                c.shape([(left,bottom-lo*scale),(left,bottom-a*scale),(right,bottom-b*scale),
                         (right,bottom-hi*scale)],muted,.8,light,True)
            c.shape([(left,bottom),(right,bottom)],muted,.65)
            x=left+(along-w/2)*scale
            top=bottom-(z+h)*scale
            c.rect(x,top,w*scale,h*scale,'#BDEBDF',teal,1)
            c.shape([(x+w*scale/2,top),(x+w*scale/2,y+25)],teal,.65,None,False,True)
            c.text(left,bottom+13,'Grade',8,muted)
            if face:
                c.text(right,bottom+13,f"Wall length {length:.3f} m",8,ink,True,'right')
                # End clearances are measured facing this elevation.
                for u,v,gap in [(left,x,along-w/2),(x+w*scale,right,length-along-w/2)]:
                    if v-u>45:
                        mid=top+h*scale/2
                        c.shape([(u,mid),(v,mid)],teal,.6)
                        for end in [u,v]:
                            c.shape([(end-2,mid+2),(end+2,mid-2)],teal,.75)
                        c.text((u+v)/2,mid-5,f"{gap:.3f} m",8,teal,True,'center')
            x=split+10
            c.text(x,y+18,row['kind'].upper()+'   /   '+('REFERENCE SIZE' if row['reference'] else 'CASE DIMENSIONS'),
                   8,orange if row['reference'] else teal,True)
            fields=[('W × H × D',f"{w*1000:.0f} × {h*1000:.0f} × {row['depth']*1000:.0f} mm"),
                    ('Bottom / top',f"{z:.3f} / {z+h:.3f} m")]
            if face:
                fields.extend([('Left / right gap',f"{along-w/2:.3f} / {length-along-w/2:.3f} m"),
                               ('From edge start',f"{row['along']:.3f} m to centre")])
            for n,(key,value) in enumerate(fields):
                ty=y+38+n*(slot-55)/4
                c.text(x,ty,key,8,muted)
                c.text(x+87,ty,value,9,ink,True,span=c.w-x-125)
        c.finish('Facing the wall from outside. Heights above grade. Gaps to case edges. Verify reference sizes on site. NTS.')
