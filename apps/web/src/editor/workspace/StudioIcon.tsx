// SolarCAD tool symbols share the preview's 24-unit grid.
const paths={
  turnBuilding:'M4 11v9h11v-9L10 6zM14 4a7 7 0 0 1 7 7l-3-3m3 3 2-4',
  labelText:'M4 7V4h16v3M12 4v16m-4 0h8',
  wall:'M3 5h18v14H3zM3 12h18M8 5v7m8-7v7m-4 0v7',
  obstacle:'M4 7l8-4 8 4v10l-8 4-8-4zM4 7l8 4 8-4m-8 4v10',
  select:'M4 3l16 10-8 1-4 7z',
  brush:'M10 14L19 3l2 2-8 11M9 14c-5 0-3 5-7 6 9 3 13-4 7-6z',
  pan:'M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3',

  area:'M3 9V3h5m8 0h5v6M3 16v5h5m8 0h5v-5M7 7h10v10H7zM12 7v10M7 12h10',
  tilt:'M2 20h20M3 16L19 4l3 4L6 20M9 12l3 4m2-8 3 4m1 7v-5',
  array:'M3 3h7v8H3zM14 3h7v8h-7zM3 15h7v6H3zM17.5 14v8M14 18h7',
  flip:'M12 2v3m0 3v3m0 3v3m0 3v2M3 18V6l6 12zM21 18V6l-6 12z',
  rotate:'M20 11a8 8 0 1 1-5-7l4 3m0-5v5h-5M9 9h6v7H9z',

  string:'M2 3h5v5H2zM17 3h5v5h-5zM2 16h5v5H2zM17 16h5v5h-5zM7 5.5h10M19.5 8v8M7 18.5h10',

  connect:'M4 4h16v16H4zM8 8h3m-1.5-1.5v3M14 8h2M8 15c2-6 6 6 8 0',
  cable:'M2 17h4v4H2zM10 4h4v4h-4zM18 15h4v4h-4zM4 17V6h6M14 6h6v9',
  chev:'M10 6l6 6-6 6',
  down:'M6 9l6 6 6-6',

  grid:'M3 3h18v18H3zM3 9h18M3 15h18M9 3v18M15 3v18',
  snap:'M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M9 9h6v6H9z',

  undo:'M9 5L3 11l6 6M3 11h11q7 0 7 8',
  redo:'M15 5l6 6-6 6M21 11H10q-7 0-7 8',

  reset:'M3 11a9 9 0 1 1 2 7M3 4v7h7',
  fit:'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6M7 7h10v10H7z',
  focus:'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',

  bolt:'M14 2L4 14h7l-1 8 10-13h-7z',
  roof:'M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
  eye:'M2 12Q12-3 22 12Q12 27 2 12zM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',

  off:'M3 3l18 18M5 7l-3 5q7 9 14 6M9 6q7-3 13 6l-3 4',
  minus:'M5 12h14',
  plus:'M5 12h14M12 5v14',

  axes:'M4 3v17h17M1 6l3-3 3 3M18 17l3 3-3 3',
  download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  check:'M4 12l5 5L20 6',

  panel:'M5 2h14v20H5zM5 9h14M5 15h14M12 2v20',
  adjust:'M3 6h5m4 0h9M8 4h4v4H8zM3 17h10m4 0h4m-8-2h4v4h-4z',

  outline:'M3 3h18v18H3zM7 7h10v10H7z',
  dimension:'M3 4v16M21 4v16M3 12h18M7 8l-4 4 4 4m10-8 4 4-4 4'
} as const;
export type StudioSymbol=keyof typeof paths;
export function StudioIcon({name,size=18}:{name:StudioSymbol;size?:number}){
  return <svg className="studio-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth={size>20?1.45:1.65} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>;
}
export function StudioLogo(){
  return <><svg aria-hidden="true" width="32" height="32" viewBox="0 0 34 34" fill="none"><path stroke="#ffc65b" strokeWidth="2.4" strokeLinecap="round" d="M9 17a8 8 0 0 1 16 0M17 2v3M6 6l2 2M28 6l-2 2M2 17h3M29 17h3"/><path fill="#60baff" d="M6 19h22l4 12H2z"/><path stroke="#112639" strokeWidth="1.5" d="M13 19l-2 12M21 19l2 12M4 25h26"/></svg><span>Solar<span>CAD</span></span></>;
}
