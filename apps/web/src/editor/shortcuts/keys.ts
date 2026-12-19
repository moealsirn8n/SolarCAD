// First applicable scope wins. A selection never changes the meaning of an active tool.
const panel={F:'Flip polarity',R:'Rotate 90°','Shift+R':'Rotate −90°','Shift+A':'Rotate',O:'Orientation',M:'Move',C:'Copy from base',D:'Duplicate',G:'Group','Shift+G':'Ungroup',S:'Create structure',T:'Tilt',L:'Lock selection',W:'Make string',Delete:'Delete selection'} as const;
const structure={F:'Reverse facing',T:'Full tilt',H:'Column heights',U:'One plane each','Shift+U':'Separate rows',M:'Move',R:'Rotate 90°','Shift+R':'Rotate −90°','Shift+A':'Rotate',L:'Lock position',A:'Align structures',X:'Align row',Y:'Align column',S:'Structure spacing',D:'Duplicate',J:'Merge structures',B:'Save block',C:'Copy from base',Delete:'Delete selection'} as const;
const feature={H:'Feature height',D:'Dimensions',R:'Rotate 90°','Shift+R':'Rotate −90°','Shift+A':'Rotate',F:'Flip outline',C:'Copy feature',M:'Move',O:'Offset',L:'Lock feature',E:'Edit corners',X:'Width',Y:'Depth',Delete:'Delete selection'} as const;
const string={R:'Reverse string',C:'Connect to MPPT',L:'Cable lengths',P:'Cable properties',Delete:'Delete selection'} as const;
const routing={X:'Horizontal route',Y:'Vertical route',Backspace:'Undo bend',Enter:'Finish cable',Escape:'Cancel cable'} as const;
export const defaults={
  'Panel array':{F:'Flip array',R:'Rotate array',ArrowUp:'Add row',ArrowDown:'Remove row',ArrowRight:'Add column',ArrowLeft:'Remove column',Tab:'Next gap',Enter:'Place panels',Escape:'Cancel placement'},
  'Move drag':{X:'Constrain X',Y:'Constrain Y',Tab:'Exact move',Escape:'Cancel move',Enter:'Finish move'},
  'Drawing cable':{...routing,F:'Free routing'},
  'Cable':{...string,F:'Free routing',B:'Insert bend','Shift+B':'Remove bend',Delete:'Remove bend',T:'Cable tray',E:'Earth points',H:'Wall crossing',A:'Align cables',S:'Cable spacing'},
  'String':string,
  'Panels':panel,'Structures':structure,
  'Inverter':{F:'Flip mounting side',M:'Move',L:'Lock selection',Delete:'Delete selection'},
  'Wall or obstacle':feature,
  'Roof':{D:'Roof dimensions',H:'Building height',E:'Roof corners',W:'Perimeter walls',X:'Roof width',Y:'Roof depth',O:'Offset'},
  '3D selection':{F:'Flip polarity',Z:'Focus selection','Shift+H':'Hide selection'},
  '3D':{I:'Isometric','Shift+T':'Top view','Shift+S':'Shadows','Shift+W':'Walkthrough','Alt+H':'Show hidden',F:'Fit site'},
  '2D Layout':{F:'Fit drawing',Z:'Locate selection',A:'Panel array',I:'Inverter',C:'Edit cable',W:'Fast string',S:'Fast string',P:'Brush select',H:'Pan',B:'Box select',V:'Select',M:'Move'},
  'Electrical Design':{F:'Fit drawing',Z:'Locate selection',I:'Inverter',C:'Edit cable',W:'Fast string',S:'Fast string',P:'Brush select',H:'Pan',B:'Box select',V:'Select'},
  Global:{'1':'2D Layout','2':'Electrical Design','3':'3D','4':'Single-line Diagram','5':'Validation','6':'Analysis'}
} as const;
export type Scope=keyof typeof defaults;
export type Action={ [S in Scope]:(typeof defaults)[S][keyof (typeof defaults)[S]] }[Scope];
export type MapKeys=Record<string,Action>;
export type Preferences=Partial<Record<Scope,MapKeys>>;
export const scopes=Object.keys(defaults) as Scope[];
export const choices=(s:Scope)=>Array.from(new Set<Action>(Object.values(defaults[s]) as Action[]));
export function resolve(chain:Scope[],prefs:Preferences){
  const keys=new Map<string,{action:Action;scope:Scope}>();
  for(const scope of chain)for(const [key,action] of Object.entries(prefs[scope]??defaults[scope]))
    if(!keys.has(key))keys.set(key,{scope,action});
  return keys;
}
export function keyOf(e:Pick<KeyboardEvent,'key'|'shiftKey'|'ctrlKey'|'altKey'|'metaKey'>){
  if(e.ctrlKey||e.metaKey)return '';
  if(e.altKey)return e.key.toLowerCase()==='h'&&!e.shiftKey?'Alt+H':'';
  return (e.shiftKey?'Shift+':'')+(e.key.length===1?e.key.toUpperCase():e.key);
}
export function readPrefs(storage:string){
  const result:Preferences={};
  try{
    const parsed=JSON.parse(localStorage.getItem(storage)??'{}');
    for(const s of scopes){
      const group=parsed[s];
      if(group&&typeof group==='object'&&!Array.isArray(group)&&Object.values(group).every(v=>choices(s).includes(v as Action)))result[s]=group;
    }
  }catch{/* Storage may be disabled. */}
  return result;
}
