import * as THREE from 'three';
import type { BuildingKit } from './buildings';

/** Illuminate the existing six fixtures with a fixed budget of two broad beams. */
export function addCourtLighting(group: THREE.Group, kit: BuildingKit, width: number, depth: number) {
  const lensMaterial = new THREE.MeshStandardMaterial({
    color: '#fff7e9', roughness: 0.3, emissive: '#fff3dd', emissiveIntensity: 0,
  });
  const lenses = new THREE.InstancedMesh(kit.box, lensMaterial, 6);
  lenses.name = 'court-floodlight-heads';
  const lights: THREE.SpotLight[] = [];
  const matrix = new THREE.Matrix4(), rotation = new THREE.Quaternion();
  const front = new THREE.Vector3(0, 0, 1);
  let index = 0;
  for (const x of [-width * 0.47, 0, width * 0.47]) for (const side of [-1, 1]) {
    const origin = new THREE.Vector3(x, 19, side * (depth / 2 + 1));
    const targetPoint = new THREE.Vector3(x * 0.45, 0.3, 0);
    const direction = targetPoint.clone().sub(origin).normalize();
    rotation.setFromUnitVectors(front, direction);
    // The lens sits on the inward, slightly downward face of its existing housing.
    lenses.setMatrixAt(index++, matrix.compose(
      origin.clone().addScaledVector(direction, 0.44), rotation, new THREE.Vector3(2.04, 0.4, 0.1),
    ));
    if (x !== 0) continue;
    const target = new THREE.Object3D();
    target.name = 'court-floodlight-target';
    target.position.copy(targetPoint);
    // A gentle falloff keeps the distant basketball sidelines readable from the
    // same two fixtures without increasing the close tennis pools substantially.
    const light = new THREE.SpotLight('#fff5e6', 0, Math.max(width, depth) * 1.2, Math.PI * 0.39, 0.65, 1);
    light.name = 'court-playing-surface-floodlight';
    light.position.copy(origin);
    light.target = target;
    light.castShadow = false;
    group.add(light, target);
    lights.push(light);
  }
  lenses.computeBoundingSphere();
  group.add(lenses);
  kit.onEnvironmentChange(strength => {
    lensMaterial.emissiveIntensity = strength * 3.3;
    lights.forEach(light => {
      light.intensity = strength * 360;
      light.visible = strength > 0;
    });
  });
}
