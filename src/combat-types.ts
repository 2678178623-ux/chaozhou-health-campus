/** Shared combat vocabulary for crowd members, friends and the HUD feedback feed. */
export type CombatSource = 'fist' | 'rocket' | 'gatling';
export type CombatRole = 'classmate' | 'pedestrian' | 'staff' | 'friend';

export interface CombatEvent {
  id: string;
  name: string;
  role: CombatRole;
  /** Short label shown in the HUD, e.g. 同学 / 行人 / NPC · 值班教师 / 摄影社. */
  roleLabel: string;
  source: CombatSource;
  damage: number;
  hp: number;
  maxHp: number;
  /** True while the target is on the ground after this hit (or still recovering). */
  downed: boolean;
  /** True only for the hit that actually knocked the target over. */
  knockedDown: boolean;
  x: number;
  z: number;
  distance?: number;
}
