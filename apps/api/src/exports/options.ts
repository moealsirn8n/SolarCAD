export const layouts={
  physical:'Physical layout',mppt:'MPPT color',strings:'String sequence',wiring:'Wiring / polarity',
  clean:'Clean installation layout',numbering:'Panel numbering'
};
export const installation={mainRoof:'Main roof',upperRoofs:'Upper roofs · one per level',elevations:'Equipment elevations',routing:'Cable routing'};
export const sections={...layouts,...installation,sld:'Single-line diagram',panels:'Panel schedule',stringsTable:'String schedule',
  equipment:'Equipment schedule',bom:'Bill of materials',electrical:'Electrical calculations',energy:'Energy production',shade:'Shading analysis'};
export const formats={pdf:'Drawing set',report:'Engineering report',proposal:'Client proposal',svg:'Vector layout',png:'High-resolution layout',
  dxf:'CAD drawing',xlsx:'Excel schedules',json:'Design archive',handover:'Approved handover'};
export type Format=keyof typeof formats;
export type Section=keyof typeof sections;
export type Options={format:Format;version:number;paper:'A3'|'A4';sheets:Section[];villa:string;plot:string;grid:boolean;legend:boolean;
  scale:number;study?:string;retention:number;logo?:string;notes:string};
export const extensions:Record<Format,string>={pdf:'pdf',report:'pdf',proposal:'pdf',svg:'svg',png:'png',xlsx:'xlsx',json:'json',dxf:'dxf',handover:'zip'};
