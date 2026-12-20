import {useState} from 'react';
import {dimensions,type Drawing,type Structure} from '../model';
import {buildScene} from '../../../../api/src/drawings/solar';
import {measureFramePosts} from '../studies/columnHeights';
import {ColumnEditor} from '../studies/ColumnEditor';

type Layout=NonNullable<Structure['postLayout']>;
type Props={d:Drawing;frames:Structure[];disabled:boolean;change:(d:Drawing)=>boolean;spatial?:boolean};
const edges=['top','right','bottom','left'] as const;
const labels=['A ↑ Top','B → Right','C ↓ Bottom','D ← Left'];
const norm=(n:number)=>(n%360+360)%360;

export function PlaneEditor({d,frames,disabled,change,spatial}:Props){
  const north=d.roof.north??0;
  const facing=(s:Structure)=>norm(s.azimuth+(s.plane==='back'?180:0));
  const bearings=new Set(frames.map(facing));
  const local=new Set(frames.map(s=>norm(facing(s)+north-(s.rotationDeg??0)).toFixed(6)));
  const bearing=frames.length&&bearings.size===1?[...bearings][0]:undefined;
  const side=local.size===1?norm(Number([...local][0]))/90:-1;
  function face(index:number){
    const ids=new Set(frames.map(s=>s.id));
    change({...d,structures:d.structures?.map(s=>{
      if(!ids.has(s.id))return s;
      // Store the actual bearing for the azimuth field. Post rows stay fixed.
      return {...s,plane:'front',azimuth:norm(index*90+(s.rotationDeg??0)-north)};
    })});
  }
  const targets=spatial?null:measureFramePosts(buildScene(d),frames);
  return <>
    <b>Low edge · local frame</b>
    <div className="edge-grid">{edges.map((edge,i)=>
      <button type="button" key={edge} aria-label={'Tilt toward '+edge+' edge'} disabled={disabled}
        aria-pressed={side===i} onClick={()=>face(i)}>{labels[i]}</button>)}</div>
    <small>{bearing===undefined?'Mixed directions':`Facing ${+bearing.toFixed(2)}° true · ${frames.every(s=>!s.tilt)?'Flat':side>=0&&Number.isInteger(side)?'High edge '+labels[(side+2)%4]:'Custom angle'}`}</small>
    {frames.length===1&&<Posts key={frames[0].id} frame={frames[0]} side={side} d={d} disabled={disabled} change={change}/>}
    {targets&&<ColumnEditor key={JSON.stringify(targets.map(t=>t.posts))} targets={targets} drawing={d} disabled={disabled} change={change}/>}
  </>;
}

function Posts({frame,side,d,disabled,change}:Omit<Props,'frames'>&{frame:Structure;side:number}){
  const layout=frame.postLayout;
  const [selected,pick]=useState(0),[error,fail]=useState('');
  const [drag,move]=useState<{index:number;x:number;y:number}|null>(null);
  const panels=d.panels.filter(p=>p.structureId===frame.id);
  const w=Math.max(...panels.map(p=>p.x+dimensions(p).w))-Math.min(...panels.map(p=>p.x));
  const h=Math.max(...panels.map(p=>p.y+dimensions(p).h))-Math.min(...panels.map(p=>p.y));
  const front=layout?.front??edges[side]??'bottom';
  const index=Math.min(selected,(layout?.posts.length??1)-1),post=layout?.posts[index];
  function apply(next?:Layout){
    if(disabled)return;
    if(next?.posts.some((p,i,all)=>all.slice(0,i).some(q=>
      Math.abs(q.x-p.x)*w*20<p.widthMm+q.widthMm&&Math.abs(q.y-p.y)*h*20<p.depthMm+q.depthMm)))
      return fail('Columns overlap. Increase spacing or reduce the count.');
    if(next?.posts.some(p=>2*(p.wallMm??0)>=Math.min(p.widthMm,p.depthMm)))
      return fail('Wall thickness must be less than half the smaller side.');
    fail('');
    change({...d,structures:d.structures?.map(s=>s.id===frame.id?{...s,postLayout:next}:s)});
  }
  function update(i:number,fields:Partial<Layout['posts'][number]>){
    if(layout)apply({...layout,posts:layout.posts.map((p,j)=>j===i?{...p,...fields}:p)});
  }
  function profile(data:FormData){
    return {widthMm:Number(data.get('width')),depthMm:Number(data.get('depth')),wallMm:Number(data.get('wall'))||undefined};
  }
  function sizes(p?:typeof post){
    return <>
      <label>Width (mm)<input name="width" type="number" min="10" max="500" step="any" required defaultValue={p?.widthMm??80}/></label>
      <label>Depth (mm)<input name="depth" type="number" min="10" max="500" step="any" required defaultValue={p?.depthMm??80}/></label>
      <label>Wall (mm)<input name="wall" type="number" min=".01" max="100" step="any" placeholder="Optional" defaultValue={p?.wallMm}/></label>
    </>;
  }
  return <details className="post-plan">
    <summary>Support columns · {layout?layout.posts.length:'Auto'}</summary>
    <fieldset disabled={disabled}>
      <form key={JSON.stringify(layout)??front} onSubmit={e=>{
        e.preventDefault();
        const data=new FormData(e.currentTarget),a=Number(data.get('a')),b=Number(data.get('b'));
        const edge=data.get('front') as Layout['front'];
        const vertical=edge==='left'||edge==='right';
        const row=(n:number,f:number)=>Array.from({length:n},(_,i)=>{
          const t=n===1 ? .5 : .1+.8*i/(n-1);
          return {...profile(data),x:vertical?f:t,y:vertical?t:f};
        });
        const f=(edge==='top'||edge==='left') ? .1 : .9;
        const same=layout&&layout.front===edge&&layout.frontCount===a&&layout.posts.length===a+b;
        const posts=same?layout.posts.map(p=>({...p,...profile(data)})):[...row(a,f),...row(b,1-f)];
        apply({front:edge,frontCount:a,posts});
      }}>
        <label>Front row on plan<select name="front" defaultValue={front}>{edges.map((edge,i)=>
          <option key={edge} value={edge}>{labels[i]}</option>)}</select></label>
        <label>Front posts<input type="number" name="a" required min="1" max="20" defaultValue={layout?.frontCount??4}/></label>
        <label>Back posts<input type="number" name="b" required min="1" max="20" defaultValue={layout?layout.posts.length-layout.frontCount:4}/></label>
        {sizes(layout?.posts[0])}
        <small>Applies one profile to all posts. Changing row or count resets spacing.</small>
        <button>Apply post layout</button>
      </form>
      {layout&&post&&<>
        <small>Drag a post or edit its centre from the top left. Teal marks the front row and orange marks the low edge. Diagram is schematic.</small>
        <svg viewBox="0 0 240 135" aria-label="Post positions in plan" onPointerMove={e=>{
          if(!drag)return;
          const r=e.currentTarget.getBoundingClientRect();
          const clamp=(n:number)=>Math.max(0,Math.min(1,n));
          move({...drag,x:clamp((e.clientX-r.left)/r.width),y:clamp((e.clientY-r.top)/r.height)});
        }} onPointerCancel={()=>move(null)} onPointerUp={()=>{
          if(drag)update(drag.index,{x:drag.x,y:drag.y});
          move(null);
        }}>
          {Number.isInteger(side)&&side>=0&&<path d={['M0 0H240','M240 0V135','M0 135H240','M0 0V135'][side]} stroke="#ffbe57" strokeWidth="7"/>}
          {layout.posts.map((p,i)=>{
            const pos=drag?.index===i?drag:p;
            return <circle key={i} cx={pos.x*240} cy={pos.y*135} r="6" fill={i<layout.frontCount?'#4bd8be':'#9ac3ff'}
              stroke={i===index?'white':'#123'} strokeWidth="2" onPointerDown={e=>{
                if(disabled)return;
                e.currentTarget.setPointerCapture(e.pointerId);
                pick(i);move({index:i,x:p.x,y:p.y});
              }}/>;
          })}
        </svg>
        <label>Selected post<select value={index} onChange={e=>pick(+e.target.value)}>{layout.posts.map((_,i)=>
          <option key={i} value={i}>{i<layout.frontCount?'Front '+(i+1):'Back '+(i-layout.frontCount+1)}</option>)}</select></label>
        <form key={index+JSON.stringify(post)} onSubmit={e=>{
          e.preventDefault();
          const data=new FormData(e.currentTarget);
          update(index,{...profile(data),x:Number(data.get('x'))/w,y:Number(data.get('y'))/h});
        }}>
          <label>Left (cm)<input name="x" type="number" required min="0" max={w} step="any" defaultValue={Math.min(w,+(w*post.x).toFixed(3))}/></label>
          <label>Top (cm)<input name="y" type="number" required min="0" max={h} step="any" defaultValue={Math.min(h,+(h*post.y).toFixed(3))}/></label>
          {sizes(post)}
          <button>Update post</button>
        </form>
        <button type="button" onClick={()=>apply()}>Restore automatic posts</button>
      </>}
      {error&&<small role="alert">{error}</small>}
    </fieldset>
  </details>;
}
