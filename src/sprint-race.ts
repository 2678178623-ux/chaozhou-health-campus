import * as T from 'three';
import type { CameraPose } from './types';
import { createMascot, castMascotIds, mascotNames } from './mascot';

export const sprintLength = 100;
// 100 米冲刺固定 6 条赛道；新增的吉祥物（噜噜）只进入选角与校园人群，不改变已有赛道名单。
export const sprintLaneNames = mascotNames.slice(0, 6);
export const sprintRunnerIds = ['player', 'runner-a', 'runner-b', 'runner-c', 'runner-d', 'runner-e'] as const;
export type SprintRunnerId = typeof sprintRunnerIds[number];
export type SprintPhase = 'idle' | 'countdown' | 'running' | 'finished';
export type SprintView = 'follow' | 'side' | 'finish';
export type SprintRaceState = {
  phase: SprintPhase;
  countdown: number;
  elapsed: number;
  distances: number[];
  times: Array<number | null>;
  stamina: number;
  winner: SprintRunnerId | null;
  playerLane: number;
};

const racePaces = [9.15, 9.75, 9.42, 9.08, 9.28, 9.36];
const startingStamina = 100;

function freshState(playerLane = 0): SprintRaceState {
  return { phase: 'idle', countdown: 3, elapsed: 0, distances: sprintRunnerIds.map(() => 0),
    times: sprintRunnerIds.map(() => null), stamina: startingStamina, winner: null, playerLane };
}

/** Race timing and stamina are kept separate from Three.js for deterministic tests. */
export function createSprintRaceLogic() {
  let playerLane = 0;
  let current = freshState(playerLane);
  const snapshot = () => ({ ...current, distances: [...current.distances], times: [...current.times] });
  function start() {
    current = { ...freshState(playerLane), phase: 'countdown' };
    return snapshot();
  }
  function setPlayerLane(lane: number) {
    if (current.phase === 'running' || current.phase === 'finished') return snapshot();
    playerLane = Math.max(0, Math.min(sprintRunnerIds.length - 1, Math.round(lane)));
    current.playerLane = playerLane;
    return snapshot();
  }
  function update(delta: number, boosting: boolean) {
    if (!Number.isFinite(delta) || delta <= 0 || current.phase === 'idle' || current.phase === 'finished') return snapshot();
    let remaining = delta;
    if (current.phase === 'countdown') {
      const counted = Math.min(current.countdown, remaining);
      current.countdown = Math.max(0, current.countdown - counted);
      remaining -= counted;
      if (current.countdown === 0) current.phase = 'running';
    }
    if (current.phase === 'running' && remaining > 0) {
      const before = current.elapsed;
      const boosted = boosting ? Math.min(remaining, current.stamina / 25) : 0;
      current.stamina = T.MathUtils.clamp(current.stamina - boosted * 25 + (remaining - boosted) * 16, 0, startingStamina);
      for (let lane = 0; lane < sprintRunnerIds.length; lane++) {
        if (current.times[lane] !== null) continue;
        const pace = lane === playerLane ? racePaces[lane] + (boosted / remaining) * 2.45 : racePaces[lane];
        const distance = current.distances[lane];
        const travel = pace * remaining;
        if (distance + travel >= sprintLength) {
          current.distances[lane] = sprintLength;
          current.times[lane] = before + Math.max(0, sprintLength - distance) / pace;
        } else current.distances[lane] = distance + travel;
      }
      current.elapsed += remaining;
      if (current.times.every((time) => time !== null)) {
        const winner = current.times.reduce((best, time, i, all) => time! < all[best]! ? i : best, 0);
        current.phase = 'finished';
        current.winner = sprintRunnerIds[winner];
      }
    }
    return snapshot();
  }
  function cancel() { current = freshState(playerLane); return snapshot(); }
  return { start, update, cancel, setPlayerLane, get state() { return snapshot(); } };
}

const laneOffsets = [-50.6, -48.85, -47.1, -45.35, -43.6, -41.85];
const stadiumCenter: [number, number] = [-325, 50];
const startZ = -51;

function addRaceLines(group: T.Group) {
  const lineMaterial = new T.MeshStandardMaterial({ color: '#f8f7f0', roughness: .75, emissive: '#d8e4f4', emissiveIntensity: .12 });
  for (const z of [startZ, startZ + sprintLength]) {
    const line = new T.Mesh(new T.BoxGeometry(10.5, .055, .35), lineMaterial);
    line.name = z === startZ ? 'sprint-start-line' : 'sprint-finish-line';
    line.position.set(stadiumCenter[0] - 46.2, .19, stadiumCenter[1] + z);
    line.receiveShadow = true; group.add(line);
  }
  const postMaterial = new T.MeshStandardMaterial({ color: '#f5e8c6', roughness: .78 });
  const bannerMaterial = new T.MeshStandardMaterial({ color: '#bd3741', roughness: .7, side: T.DoubleSide, emissive: '#55121b', emissiveIntensity: .16 });
  for (const side of [-1, 1]) {
    const post = new T.Mesh(new T.BoxGeometry(.23, 4.6, .23), postMaterial);
    post.name = 'sprint-finish-post'; post.position.set(stadiumCenter[0] - 46.2 + side * 5.6, 2.45, stadiumCenter[1] + startZ + sprintLength);
    post.castShadow = true; group.add(post);
  }
  const banner = new T.Mesh(new T.BoxGeometry(11.4, 1.05, .24), bannerMaterial);
  banner.name = 'sprint-finish-banner'; banner.position.set(stadiumCenter[0] - 46.2, 4.25, stadiumCenter[1] + startZ + sprintLength);
  banner.castShadow = true; group.add(banner);
}

/** Six recognizable, animated mascot runners on the 100m straight at the stadium. */
export function createSprintRace(reducedMotion: boolean) {
  const group = new T.Group(); group.name = 'stadium-100m-sprint'; group.visible = false;
  const logic = createSprintRaceLogic();
  // 六条赛道保持不变；模型从开放形象池中循环选取，避免已下线角色出现在跑道上。
  const runners = sprintRunnerIds.map((runnerId, lane) => {
    const id = castMascotIds[lane % castMascotIds.length];
    return createMascot(id, `sprint-runner-${runnerId}`);
  });
  runners.forEach((runner, lane) => {
    runner.group.position.set(stadiumCenter[0] + laneOffsets[lane], .18, stadiumCenter[1] + startZ);
    group.add(runner.group);
  });
  addRaceLines(group);
  let boosting = false;
  let view: SprintView = 'follow';
  const selectionRings = runners.map((runner, lane) => {
    const ring = new T.Mesh(new T.RingGeometry(.39, .53, 32), new T.MeshStandardMaterial({
      color: '#ffc75a', emissive: '#d58a1b', emissiveIntensity: 1.15, roughness: .4,
      transparent: true, opacity: .92, side: T.DoubleSide, depthWrite: false,
    }));
    ring.name = `sprint-selected-lane-${lane + 1}`;
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, .012, 0);
    ring.visible = lane === logic.state.playerLane;
    runner.group.add(ring);
    return ring;
  });
  function place(state: SprintRaceState) {
    runners.forEach((runner, lane) => {
      runner.group.position.x = stadiumCenter[0] + laneOffsets[lane];
      runner.group.position.y = .18;
      runner.group.position.z = stadiumCenter[1] + startZ + state.distances[lane];
      runner.animate(reducedMotion ? 0 : state.elapsed, state.phase === 'running' && !reducedMotion);
    });
  }
  return {
    group,
    get state() { return logic.state; },
    preview() { boosting = false; view = 'follow'; group.visible = true; place(logic.state); },
    start() { boosting = false; view = 'follow'; group.visible = true; place(logic.start()); },
    cancel() { boosting = false; group.visible = false; return logic.cancel(); },
    setBoost(active: boolean) { boosting = active; },
    selectRunner(lane: number) {
      const state = logic.setPlayerLane(lane);
      selectionRings.forEach((ring, index) => { ring.visible = index === state.playerLane; });
      return state;
    },
    setView(next: SprintView) { view = next; },
    cycleView() {
      view = view === 'follow' ? 'side' : view === 'side' ? 'finish' : 'follow';
      return view;
    },
    get view() { return view; },
    update(dt: number) {
      if (!group.visible) return logic.state;
      const state = logic.update(dt, boosting);
      place(state);
      return state;
    },
    cameraPose(): CameraPose | null {
      if (!group.visible) return null;
      const state = logic.state;
      const z = stadiumCenter[1] + startZ + state.distances[state.playerLane];
      const trackX = stadiumCenter[0] - 46.2;
      if (state.phase === 'idle') return {
        position: [trackX - 11.5, 5.6, stadiumCenter[1] + startZ + 15],
        target: [trackX, 1, stadiumCenter[1] + startZ - 1],
      };
      if (view === 'finish') return {
        position: [trackX - 17.5, 6.8, stadiumCenter[1] + startZ + sprintLength - 14],
        target: [trackX, 1.3, stadiumCenter[1] + startZ + sprintLength],
      };
      if (view === 'side') return {
        position: [trackX - 20.5, 4.25, z - 6.5],
        target: [trackX, 1.05, z + 9],
      };
      return {
        position: [trackX - 12.5, 6.4, z - 11.5],
        target: [trackX, 1.15, z + 4.5],
      };
    },
    dispose() {
      group.traverse((object) => {
        if (!(object instanceof T.Mesh)) return;
        object.geometry.dispose();
        if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose());
        else object.material.dispose();
      });
      group.clear();
    },
  };
}
