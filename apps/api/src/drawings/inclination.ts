// Store the adjustment with the modules so moves, copies and renumbering keep the intended face.
export type Inclination={reverse:boolean;tilt?:number};
export function moduleAngles(panel:{inclination?:Inclination},base?:{tilt:number;azimuth:number;plane?:'front'|'back'}){
  const azimuth=base?.azimuth??180;
  // A rigid table has a single normal, including on panels added after assembly.
  const reverse=base?.plane?base.plane==='back':panel.inclination?.reverse;
  return {
    tilt:base?.plane?base.tilt:panel.inclination?.tilt??base?.tilt??0,
    azimuth:reverse?(azimuth+180)%360:azimuth
  };
}
