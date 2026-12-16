export type Numbering={prefix:string;start:number;digits:number;order:'Drawing'|'Rows'|'Columns'};
type Panel={id:string;x:number;y:number};
export const defaultNumbering:Numbering={prefix:'P',start:1,digits:2,order:'Drawing'};

// Rendering and export share labels. No panel ID, connection or array order changes.
export function panelLabels(panels:Panel[],format=defaultNumbering){
  const ordered=format.order==='Drawing'?panels:[...panels].sort((a,b)=>format.order==='Rows'?
    a.y-b.y||a.x-b.x:a.x-b.x||a.y-b.y);
  return new Map(ordered.map((p,i)=>[p.id,format.prefix+String(format.start+i).padStart(format.digits,'0')]));
}
