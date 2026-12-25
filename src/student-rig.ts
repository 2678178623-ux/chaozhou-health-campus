import * as T from 'three';
import { createStudent, type StudentGesture } from './student';
import type { VehicleKind } from './vehicles';

/** walk-scene 每帧传给玩家角色的动画参数（投篮进度对学生暂不做专门姿态）。 */
export type StudentRigUpdate = (
  elapsed: number,
  movement: number,
  waving: boolean | number,
  jump?: number,
  kick?: number,
  gesture?: string,
  gestureProgress?: number,
  snowballThrow?: number,
  shoot?: number,
) => void;

/**
 * 把最初的校服学生模型适配成 walk-scene 期望的“玩家角色句柄”。
 * 学生模型自带走跑、挥手、手势、踢球、雪球与载具骑乘 IK，因此这里只做
 * 参数转发和少量吉祥物独有手势（举猫条 / 拆除武器）的补齐。
 */
export function createStudentRig(reduced: boolean, name: string) {
  const inner = createStudent('player', reduced);
  const group = new T.Group();
  group.name = name;
  group.add(inner.group);

  const rightArm = inner.group.getObjectByName('right-arm');
  const rightElbow = inner.group.getObjectByName('right-forearm');
  const leftArm = inner.group.getObjectByName('left-arm');

  // 学生原生 update 已覆盖的手势；其余（如举猫条 lure）在调用后叠加。
  const supportedGestures: ReadonlySet<string> = new Set<StudentGesture>([
    'none', 'reach', 'place', 'steal', 'carry', 'grab', 'surrender', 'first-person',
  ]);
  let lureMix = 0;

  const update: StudentRigUpdate = (
    elapsed, movement, waving, jump = 0, kick = 0,
    gesture = 'none', gestureProgress = 1, snowballThrow = 0,
  ) => {
    lureMix += ((gesture === 'lure' ? 1 : 0) - lureMix) * (reduced ? 1 : .18);
    const mapped: StudentGesture = supportedGestures.has(gesture)
      ? gesture as StudentGesture
      : 'none';
    inner.update(elapsed, movement, waving, jump, kick, mapped, gestureProgress, snowballThrow);

    // 举着猫条在身前轻晃（对应吉祥物版的 lure 姿态）。
    if (lureMix > .01 && rightArm && rightElbow) {
      const sway = Math.sin(elapsed * 8.5) * .05;
      rightArm.rotation.x = T.MathUtils.lerp(rightArm.rotation.x, -1.24 + sway, lureMix);
      rightArm.rotation.z = T.MathUtils.lerp(rightArm.rotation.z, -.22, lureMix);
      rightElbow.rotation.x = T.MathUtils.lerp(rightElbow.rotation.x, -.72, lureMix);
      rightElbow.rotation.z = T.MathUtils.lerp(rightElbow.rotation.z, .12, lureMix);
    }
  };

  return {
    group,
    update,
    /** 拆除模式下双手持工具前举（在常规 update 之后由场景每帧覆盖）。 */
    holdWeapon() {
      if (rightArm) rightArm.rotation.set(-1.12, 0, -.34);
      if (leftArm) leftArm.rotation.set(-1.12, 0, .34);
    },
    // 第一人称的头部/腿部可见性与躯干渲染层由 walk-scene 统一控制。学生的躯干
    // 网格同时是手臂关节的父节点，不能用 visible 整体隐藏（会连带隐藏双手与武器），
    // 因此这里不做整体显隐；躯干通过 setJacketLayers 的独立 layer 隐藏。
    setBodyHidden(_hidden: boolean) { /* handled by layers + head/leg visibility */ },
    ride(elapsed: number, steer: number, speed: number, braking: boolean,
      vehicle: VehicleKind = 'scooter') {
      inner.ride(elapsed, steer, speed, braking, vehicle);
    },
    // 学生离开载具后的首次 update 会自动解除骑乘 IK 并摘下头盔，这里无需额外处理。
    dismount() { /* no-op */ },
    winter(active: boolean) { inner.winter(active); },
    dispose() {
      inner.dispose();
      group.clear();
    },
  };
}

export type StudentRig = ReturnType<typeof createStudentRig>;
