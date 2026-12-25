export type LunchTheftPhase = 'idle' | 'delivery' | 'waiting' | 'stealing' | 'chasing' | 'caught' | 'escaped';
/** 与「偷外卖者可以飞行」共用的飞行状态机。 */
export type ThiefFlightPhase = 'grounded' | 'takeoff' | 'flying' | 'landing';

export type LunchTheftState = {
  phase: LunchTheftPhase;
  elapsed: number;
  timeLeft: number;
  mealPlaced: boolean;
  foodTaken: boolean;
  thief: { x: number; z: number; heading: number };
  thiefAction: 'hidden' | 'steal' | 'run' | 'surrender';
  thiefActionProgress: number;
  courier: { x: number; z: number; heading: number; progress: number };
  message: string;
  /** 是否与「偷外卖者可以飞行」合并启动。 */
  flightEnabled: boolean;
  thiefFlight: ThiefFlightPhase;
  thiefAltitude: number;
  thiefHp: number;
  thiefMaxHp: number;
  thiefDowned: boolean;
  judgedThief: boolean;
};

export const lunchRackPosition = Object.freeze({ x: -50.5, z: -278 });
export const lunchOrder = Object.freeze({ dorm: '学生宿舍④', tail: '9527', meal: '香汁排骨饭' });
/** 合并玩法的规则说明，与 thief-flight.ts 的判定条件完全一致。 */
export const lunchFlightRule = '携带赃物外卖 且 判定为偷外卖者 → 获得飞行能力';
export const lunchFlightStateLabels: Record<ThiefFlightPhase, string> = {
  grounded: '地面', takeoff: '起飞中', flying: '飞行中', landing: '迫降中',
};

const deliveryDuration = 2.4;
const waitingDuration = .6;
const stealingDuration = 1;
const chaseLimit = 18;
const thiefSpeed = 1.7;
const initialThief = { x: lunchRackPosition.x + 1.8, z: lunchRackPosition.z + 1 };
const stealingStart = deliveryDuration + waitingDuration;
const chaseStart = stealingStart + stealingDuration;
const cruiseAltitude = 2.6;
const takeoffTime = .55;
const landingTime = .5;
const thiefMaxHp = 3;

export function createLunchTheftChallenge() {
  let phase: LunchTheftPhase = 'idle';
  let startedAt = 0;
  let lastUpdate = 0;
  let elapsed = 0;
  let message = '午饭外卖已送到宿舍架，留意附近动静';
  let flightEnabled = false;
  let flightPhase: ThiefFlightPhase = 'grounded';
  let altitude = 0;
  let hp = thiefMaxHp;
  let downed = false;

  function position() {
    const chaseElapsed = Math.max(0, elapsed - chaseStart);
    const distance = Math.min(chaseLimit * thiefSpeed, chaseElapsed * thiefSpeed);
    const x = initialThief.x + Math.sin(chaseElapsed * .62) * .8;
    const z = initialThief.z + distance;
    const dx = Math.cos(chaseElapsed * .62) * .496;
    const dz = thiefSpeed;
    return { x, z, heading: Math.atan2(dx, dz) };
  }

  function courierPosition(){
    const progress=Math.min(1,Math.max(0,elapsed/deliveryDuration));
    const start={x:lunchRackPosition.x+8.2,z:lunchRackPosition.z+2.8};
    const end={x:lunchRackPosition.x+2.3,z:lunchRackPosition.z+1.3};
    const x=start.x+(end.x-start.x)*progress,z=start.z+(end.z-start.z)*progress;
    return {x,z,heading:Math.atan2(end.x-start.x,end.z-start.z),progress};
  }

  function state(): LunchTheftState {
    const mealPlaced=elapsed>=deliveryDuration;
    const thiefAction=phase==='stealing'?'steal':phase==='caught'||(downed&&flightPhase==='grounded')?'surrender':phase==='chasing'||phase==='escaped'?'run':'hidden';
    return {
      phase,
      elapsed,
      timeLeft: phase === 'delivery'||phase==='waiting'||phase==='stealing' ? chaseLimit : phase === 'chasing'
        ? Math.max(0, chaseLimit - (elapsed - chaseStart)) : 0,
      mealPlaced,
      foodTaken: phase === 'chasing' || phase === 'escaped',
      thief: position(),
      thiefAction,
      thiefActionProgress:Math.max(0,Math.min(1,(elapsed-stealingStart)/stealingDuration)),
      courier:courierPosition(),
      message,
      flightEnabled,
      thiefFlight: flightPhase,
      thiefAltitude: altitude,
      thiefHp: hp,
      thiefMaxHp,
      thiefDowned: downed,
      judgedThief: flightEnabled && phase !== 'idle',
    };
  }

  /** thiefCanFly=true 时与「偷外卖者可以飞行」合并：偷餐者起飞，需要武器击落后才能抓住。 */
  function start(nowSeconds = 0, thiefCanFly = false) {
    phase = 'delivery';
    startedAt = Number.isFinite(nowSeconds) ? nowSeconds : 0;
    lastUpdate = startedAt;
    elapsed = 0;
    flightEnabled = !!thiefCanFly;
    flightPhase = 'grounded';
    altitude = 0;
    hp = thiefMaxHp;
    downed = false;
    message = thiefCanFly
      ? '午饭刚送到外卖架 · 偷外卖者被判定后会获得飞行能力'
      : '午饭刚送到外卖架，注意别让人顺手拿走';
    return state();
  }

  function cancel() {
    phase = 'idle';
    elapsed = 0;
    lastUpdate = startedAt;
    flightEnabled = false;
    flightPhase = 'grounded';
    altitude = 0;
    hp = thiefMaxHp;
    downed = false;
    message = '午饭追捕已结束';
    return state();
  }

  /** 由自由持械的火箭 / 加特林命中回调调用：削减飞行稳定度，归零即迫降。 */
  function hitByWeapon(damage = 1) {
    if (!flightEnabled || phase !== 'chasing' || downed) return state();
    if (flightPhase !== 'flying' && flightPhase !== 'takeoff') return state();
    hp = Math.max(0, hp - Math.max(0, damage));
    if (hp === 0) {
      downed = true;
      flightPhase = 'landing';
      message = '命中！飞行稳定度归零，偷外卖的人正在迫降，靠近按 E 抓住他';
    } else {
      message = `命中！飞行稳定度 ${hp}/${thiefMaxHp}，继续用火箭或加特林压制`;
    }
    return state();
  }

  function advanceFlight(delta: number) {
    if (!flightEnabled || phase !== 'chasing') return;
    const dt = Math.min(Math.max(delta, 0), .2);
    if (flightPhase === 'grounded' && !downed) {
      flightPhase = 'takeoff';
      message = `偷外卖者可以飞行：${lunchFlightRule} · 用火箭 / 加特林把他打下来`;
    }
    if (flightPhase === 'takeoff') {
      altitude = Math.min(cruiseAltitude, altitude + cruiseAltitude / takeoffTime * dt);
      if (altitude >= cruiseAltitude) flightPhase = 'flying';
    } else if (flightPhase === 'landing') {
      altitude = Math.max(0, altitude - cruiseAltitude / landingTime * dt);
      if (altitude <= 0) {
        flightPhase = 'grounded';
        message = '已迫降落地！靠近按 E 抓住偷外卖的人';
      }
    }
  }

  function update(nowSeconds: number, paused = false) {
    if ((phase !== 'delivery' && phase !== 'waiting' && phase !== 'stealing' && phase !== 'chasing') || !Number.isFinite(nowSeconds) || nowSeconds < startedAt) {
      return state();
    }
    const delta=nowSeconds-lastUpdate;
    lastUpdate=nowSeconds;
    if(paused){startedAt+=delta;return state();}
    elapsed = nowSeconds - startedAt;
    if (elapsed >= chaseStart + chaseLimit) {
      elapsed = chaseStart + chaseLimit;
      phase = 'escaped';
      message = '小偷逃走了，外卖没能追回来';
    } else if (elapsed >= chaseStart) {
      phase = 'chasing';
      message = flightEnabled
        ? downed
          ? flightPhase === 'landing' ? '迫降中！落地后靠近按 E 抓住偷外卖的人' : '已迫降落地！靠近按 E 抓住偷外卖的人'
          : `偷外卖的人正在飞行 · 稳定度 ${hp}/${thiefMaxHp} · 用火箭 / 加特林把他打下来`
        : '小偷拿走了外卖，追上后按 E 抓住他';
    } else if(elapsed>=stealingStart){
      phase='stealing';
      message='有人在架子上拿走了你的午饭！';
    }else if(elapsed>=deliveryDuration){
      phase='waiting';
      message='午饭刚放到架子上，留意附近动静';
    } else {
      phase='delivery';
      message = '午饭外卖已送到宿舍架，留意附近动静';
    }
    advanceFlight(delta);
    return state();
  }

  function capture(x: number, z: number) {
    if (phase !== 'chasing' || !Number.isFinite(x + z)) return state();
    if (flightEnabled && altitude > .6) {
      message = '他在空中抓不到！用火箭发射器或加特林把他打下来再按 E';
      return state();
    }
    const thief = position();
    const reach = flightEnabled && downed ? 4.6 : 3.4;
    if (Math.hypot(x - thief.x, z - thief.z) > reach) {
      message = '再靠近一点，按 E 抓住偷外卖的人';
      return state();
    }
    phase = 'caught';
    message = '抓住了！外卖找回来了';
    return state();
  }

  return {
    start,
    cancel,
    update,
    capture,
    hitByWeapon,
    get state() { return state(); },
  };
}
