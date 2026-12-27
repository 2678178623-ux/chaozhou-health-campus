import { buildings } from './data';
import type { CameraPose, Point3 } from './types';
import type { SnowballState } from './snowball-match';
import type { LunchTheftState } from './lunch-theft';
import type { SprintRaceState } from './sprint-race';
import type { DemolitionState } from './campus-demolition';
import type { DormGatlingState } from './dorm-gatling';
import type { FlightEvent, ThiefCharacter } from './thief-flight';
import type { DORM_WORLD } from './thief-flight';
import type { FriendView } from './campus-friends';
import type { CrowdView } from './campus-crowd';
import type { CombatEvent } from './combat-types';
import type { CatTreatState } from './campus-cats';
import type { BasketballState } from './basketball';
import type { VehicleKind } from './vehicles';
import type { ShuttleStatus } from './shuttle';
import { teachingArrival } from './teaching-info';

type Stop = {id:string; name:string; start:Point3; target:Point3; symbol:string; activity?:string};
export type Activity = 'welcome' | 'vending' | 'penalty' | 'basketball' | 'cat' | 'security' | 'lunch-rack' | 'thief' | 'friend' | 'shuttle' | 'christmas' | 'life-tea' | 'life-fruit' | 'life-noodle' | 'life-stage' | 'gym-enter' | 'gym-exit' | null;
export type ThiefFlightCharacterView = Pick<ThiefCharacter,
  'id' | 'name' | 'kind' | 'kindLabel' | 'color' | 'carriesTakeout' | 'takeoutIsStolen'
  | 'judgedThief' | 'flight' | 'altitude' | 'x' | 'z' | 'forcedLanding' | 'stashed' | 'moving'> & { stateLabel: string };

export type ThiefFlightView = {
  active: boolean;
  selectedId: string;
  world: typeof DORM_WORLD;
  selected: ThiefFlightCharacterView | null;
  characters: ThiefFlightCharacterView[];
  selfChecks: { passed: number; total: number };
  events: FlightEvent[];
};

export type WalkStatus = {
  x:number; z:number; heading:number; firstPerson:boolean;
  riding:boolean; speedKmh:number; braking:boolean;
  /** Currently mounted vehicle, or the one selected for the next F press on foot. */
  vehicle:VehicleKind;
  /** 校门口摆渡车的乘车 / 到站状态。 */
  shuttle:ShuttleStatus;
  activity:Activity;
  catId?:string;
  /** 猫条状态：是否生效、剩余时间与已被吸引/围到脚边的猫咪数量。 */
  catTreat:CatTreatState;
  /** 身边最近的可交谈好友（activity === 'friend' 时有值）。 */
  friend?:FriendView|null;
  /** 当前校园作息下的人流状态与身边最近可互动对象。 */
  crowd:CrowdView;
  /** 本帧新产生的拳头 / 武器命中事件（好友与人群统一格式）。 */
  combatEvents?:CombatEvent[];
  penalty:{shots:number; goals:number; power:number; message:string};
  /** 投篮王：力度区间、连击与完美空心统计。 */
  basketball:BasketballState;
  snowball:SnowballState;
  lunchTheft:LunchTheftState;
  sprint:SprintRaceState;
  demolition:DemolitionState;
  dormGatling:DormGatlingState;
  thiefFlight:ThiefFlightView;
};

// Arrival coordinates are outdoor standing positions, separate from the model centres.
// A horizontal look target preserves head height on the hillside.
const featured: [string,string,number,number,number,number,string,string?][] = [
  ['main-gate','牌楼校门',354.3,-135.5,348,-135.5,'flag','学长学姐迎新'],
  ['canteen-1','第一饭堂',8.7,-178.9,9.75,-183.9,'cup','自动售卖机'],
  ['stadium','足球场',-325,1,-325,-15.3,'football','射门挑战'],
  ['gate','校名石校门',-264,336.3,-264,330,'flag','学长学姐迎新'],
  // 图书馆：落在玻璃雨棚外的前广场桥头（避开雨棚与建筑包络），正对入口通道（可步行入馆到中庭、自习区与书吧）。
  ['library','图书馆',145,-125,112,-125,'book'],
  ['hill','景观山',-125,96,-130,78,'tree'],
  ['gym','体育馆',-350,193,-350,239,'building'],
  ['teaching','教学楼',-105,-87,-105,-135,'building'],
  ['canteen-2','第二饭堂',200,-360,240,-360,'cup'],
  ['dorm-4','学生宿舍④',-54,-280,-30,-280,'home'],
  ['training-5','实训楼⑤',238,-105.9,240,-68,'building'],
  ['courts','室外球场',-304.5,-98,-304.5,-81.55,'basketball'],
  // The outdoor sports complex has dedicated badminton courts in its inner
  // racquet-court block (local x 38.5, z 31 in sports-courts.ts).
  ['badminton-court','羽毛球场',-201.5,-84,-201.5,-93,'flag'],
];
export const walkPlaces: Stop[] = featured.map(([id,name,x,z,tx,tz,symbol,activity]) =>
  ({ id,name,start:[x,2.2,z],target:[tx,2.2,tz],symbol,activity }));
for (const b of buildings) {
  if (walkPlaces.some(p=>p.id===b.id)) continue;
  const [x,,centreZ]=b.position;
  // Step aside from the trees immediately in front of these three dormitories.
  const z=centreZ+(['dorm-2','dorm-5','dorm-6'].includes(b.id)?6:0);
  const residential=b.kind==='slab' && b.category==='living';
  const west=b.id==='training-center' || ['training-1','training-2','training-3'].includes(b.id);
  const start:Point3 = residential ? [x-24,2.2,z] : west ? [x-b.width/2-11,2.2,z] : [x,2.2,z-b.depth/2-9];
  walkPlaces.push({id:b.id,name:b.name,start,target:[x,2.2,z],symbol:residential?'home':'building'});
}
export function arrival(id:string, clear:(point:Point3)=>boolean):CameraPose {
  // 教学楼 P1 / P3 / P4 教室与大厅：落在室内第一人称到达机位。
  const room = teachingArrival(id);
  if (room) return room;
  const place=walkPlaces.find(p=>p.id===id) ?? walkPlaces[0];
  if(clear(place.start)) return {position:place.start,target:place.target};
  for (const radius of [3,7,12,20,32,48]) for(let i=0;i<12;i++){
    const a=i*Math.PI/6;
    const point:Point3=[place.start[0]+radius*Math.cos(a),2.2,place.start[2]+radius*Math.sin(a)];
    if(clear(point))return {position:point,target:place.target};
  }
  return {position:walkPlaces[0].start,target:walkPlaces[0].target};
}
export function nearestWalkPlace(x:number,z:number){
  let nearest=walkPlaces[0], distance=Infinity;
  for(const p of walkPlaces){
    const d=Math.hypot(x-p.start[0],z-p.start[2]);
    if(d<distance){distance=d; nearest=p;}
  }
  return {place:nearest,distance};
}

