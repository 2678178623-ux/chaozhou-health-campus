import { campusCats, type CatProfile, type CatZone } from './cat-data';
import type { CameraPose } from './types';

// Outdoor positions are authored for the game. Heading points toward the approach.
type Perch = [x: number, z: number, heading: number];
const perches: Record<CatZone, Perch[]> = {
  library: [[151,-119,-.45],[159,-131,-.55],[141,-124,-.55],[158,-115,-.75]],
  canteen: [[6,-165,0],[14,-162,-.2],[-1,-156,.25],[20,-156,-.1],[2,-148,.35]],
  dorm: [[-52,-311,1.05],[-47,-318,-.22],[-39,-315,.25],[-34,-308,-.3],[-26,-317,.25]],
  sports: [[-254,-61,.25],[-248,-54,.3],[-240,-61,-.35],[-233,-56,-.5],[-225,-61,.4],[-216,-54,-.15]],
  teaching: [[-111,-93,.1],[-99,-93,-.15],[-111,-82,.27],[-99,-82,-.2],[-111,-72,.15],[-99,-72,-.22],[-105,-62,.12]],
};

export type CatSpot = { cat: CatProfile; x: number; z: number; heading: number };
const zoneCount: Partial<Record<CatZone, number>> = {};
export const catSpots = campusCats.map((cat): CatSpot => {
  const index = zoneCount[cat.zone] ?? 0;
  zoneCount[cat.zone] = index + 1;
  const [x,z,heading] = perches[cat.zone][index];
  return {cat,x,z,heading};
});
const byDestination = new Map(catSpots.map(spot => ['cat-'+spot.cat.id,spot]));
export const catSpotFor = (destination:string) => byDestination.get(destination);
const byId = new Map(catSpots.map(spot => [spot.cat.id,spot]));
export const findCatSpot = (id:string) => byId.get(id);

export function catArrival(spot:CatSpot, ground:(x:number,z:number)=>number):CameraPose {
  const {x,z,heading,cat} = spot, a = heading+.36;
  const floor=ground(x,z);
  const distance=2.9*Math.max(.88,cat.look.size);
  const height=cat.look.pose==='lie' || cat.look.pose==='loaf'?.42:.62;
  return {position:[x+Math.sin(a)*distance,floor+1.20,z+Math.cos(a)*distance],
    target:[x,floor+height*cat.look.size,z]};
}
