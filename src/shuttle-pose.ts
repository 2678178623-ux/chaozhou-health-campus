import type * as THREE from 'three';

/**
 * 上下摆渡车动作：抬膝踏台阶、手扶车门、身体前倾与落地缓冲。
 * 同一套骨骼角度适用于校服学生与导入的 GLB 吉祥物（它们都遵循
 * jacket / left-arm / right-arm / left-thigh / right-thigh 节点契约）。
 */
export function applyShuttleStepPose(
  body: THREE.Object3D | undefined,
  arms: readonly THREE.Object3D[],
  legs: readonly THREE.Object3D[],
  stage: 'climb' | 'alight',
  k: number,
  bob = 0,
) {
  const t = Math.min(1, Math.max(0, k));
  const arc = Math.sin(Math.PI * t);
  if (body) {
    body.rotation.x = stage === 'climb' ? .1 + .12 * arc : -.05 + .12 * arc;
    body.position.y = bob + (stage === 'climb' ? -.05 * arc + .03 * t : -.06 * arc);
  }
  const [leftArm, rightArm] = arms;
  const [leftLeg, rightLeg] = legs;
  if (stage === 'climb') {
    if (leftArm) leftArm.rotation.x = -1.05 * Math.sin(Math.PI * Math.min(1, t * 1.25));
    if (rightArm) rightArm.rotation.x = -.38 * arc;
    if (leftLeg) leftLeg.rotation.x = -.82 * Math.sin(Math.PI * Math.min(1, t * 1.15));
    if (rightLeg) rightLeg.rotation.x = .34 * arc;
  } else {
    if (leftArm) leftArm.rotation.x = .28 * arc;
    if (rightArm) rightArm.rotation.x = -.28 * arc;
    if (leftLeg) leftLeg.rotation.x = .58 * arc;
    if (rightLeg) rightLeg.rotation.x = -.38 * arc;
  }
}
