// Store the adjustment with the modules so moves, copies and renumbering keep the intended face.
export type Inclination={reverse:boolean;tilt?:number};
export function moduleAngles(panel:{inclination?:Inclination},base?:{tilt:number;azimuth:number}){
  const azimuth=base?.azimuth??180;
  return {
    tilt:panel.inclination?.tilt??base?.tilt??0,
    azimuth:panel.inclination?.reverse?(azimuth+180)%360:azimuth
  };
}
