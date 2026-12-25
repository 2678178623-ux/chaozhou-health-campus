export type CourierCheckpoint = {
  id: string;
  name: string;
  x: number;
  z: number;
  radius: number;
};

export type CourierSample = {
  x: number;
  z: number;
  riding: boolean;
  speedKmh: number;
};

export type CourierPhase = 'idle' | 'riding' | 'success' | 'failed';

export type CourierState = {
  phase: CourierPhase;
  checkpoint: number;
  total: number;
  elapsed: number;
  timeLeft: number;
  route: readonly CourierCheckpoint[];
  record: number | null;
  message: string;
};

export const courierRoute: readonly CourierCheckpoint[] = [
  { id: 'canteen-1', name: '第一饭堂', x: 8.7, z: -178.9, radius: 18 },
  { id: 'library-bridge', name: '图书馆桥头', x: 163, z: -126, radius: 16 },
  { id: 'axis-road', name: '中轴道路', x: 292, z: -125, radius: 14 },
  { id: 'main-gate', name: '牌楼校门', x: 354.3, z: -135.5, radius: 24 },
];

const DEFAULT_TIME_LIMIT = 75;

export function createCourierChallenge(timeLimitSeconds = DEFAULT_TIME_LIMIT) {
  const limit = Number.isFinite(timeLimitSeconds) && timeLimitSeconds > 0
    ? timeLimitSeconds
    : DEFAULT_TIME_LIMIT;
  let phase: CourierPhase = 'idle';
  let elapsed = 0;
  let checkpoint = 0;
  let lastUpdate = 0;
  let message = '从第一饭堂取货，骑到牌楼校门送达';
  let record: number | null = null;

  function state(): CourierState {
    return {
      phase,
      checkpoint,
      total: courierRoute.length,
      elapsed,
      timeLeft: Math.max(0, limit - elapsed),
      route: courierRoute,
      record,
      message,
    };
  }

  function start(nowSeconds = 0) {
    phase = 'riding';
    elapsed = 0;
    checkpoint = 0;
    lastUpdate = Number.isFinite(nowSeconds) ? nowSeconds : 0;
    message = `出发！第一站：${courierRoute[checkpoint].name}`;
    return state();
  }

  function cancel() {
    phase = 'idle';
    elapsed = 0;
    checkpoint = 0;
    message = '挑战已结束，准备好可以再出发';
    return state();
  }

  function update(nowSeconds: number, rider: CourierSample) {
    if (phase !== 'riding' || !Number.isFinite(nowSeconds) || nowSeconds < lastUpdate) return state();
    const dt = nowSeconds - lastUpdate;
    lastUpdate = nowSeconds;
    if (!Number.isFinite(rider.x) || !Number.isFinite(rider.z)) return state();
    if (!rider.riding) {
      message = '骑上电动车继续挑战';
      return state();
    }
    elapsed += dt;
    if (elapsed >= limit) {
      elapsed = limit;
      phase = 'failed';
      message = '时间到，送货挑战失败';
      return state();
    }
    const target = courierRoute[checkpoint];
    message = `前往${target.name}`;
    if (Math.hypot(rider.x - target.x, rider.z - target.z) <= target.radius) {
      checkpoint++;
      if (checkpoint >= courierRoute.length) {
        phase = 'success';
        record = record === null ? elapsed : Math.min(record, elapsed);
        message = '送达成功！校园补给准时到站';
      } else {
        message = `已到达${target.name}，下一站：${courierRoute[checkpoint].name}`;
      }
    }
    return state();
  }

  return {
    start,
    cancel,
    update,
    get state() { return state(); },
  };
}
