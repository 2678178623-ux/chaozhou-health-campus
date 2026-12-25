import * as THREE from 'three';
import type { BuildingKit } from './buildings';

interface StadiumDimensions {
  width: number;
  depth: number;
  radius: number;
  straight: number;
  fieldW: number;
  fieldD: number;
}

/** A small fixed light budget; the soft ground batch also reads at overview scale. */
function addFloodlights(group: THREE.Group, kit: BuildingKit, dimensions: StadiumDimensions) {
  const { width, depth, radius, straight, fieldW, fieldD } = dimensions;
  const mastMaterial = kit.materials.steel;
  const headMaterial = new THREE.MeshStandardMaterial({
    color: '#eaf5fa', roughness: 0.3, emissive: '#e7f3ff', emissiveIntensity: 0,
  });
  const masts = new THREE.InstancedMesh(kit.box, mastMaterial, 8);
  masts.name = 'stadium-floodlight-masts';
  masts.castShadow = true;
  const housings = new THREE.InstancedMesh(kit.box, kit.materials.dark, 12);
  housings.name = 'stadium-floodlight-housings';
  const heads = new THREE.InstancedMesh(kit.box, headMaterial, 12);
  heads.name = 'stadium-floodlight-heads';
  const poolGeometry = new THREE.CircleGeometry(1, 32);
  poolGeometry.rotateX(-Math.PI / 2);
  const poolMaterial = new THREE.ShaderMaterial({
    uniforms: { strength: { value: 0 }, trackRadius: { value: radius }, straight: { value: straight } },
    vertexShader: `#include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 pointUv; varying vec2 stadiumPoint;
      void main() {
        pointUv = uv;
        vec4 point = instanceMatrix * vec4(position, 1.0);
        stadiumPoint = point.xz;
        gl_Position = projectionMatrix * modelViewMatrix * point;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `#include <logdepthbuf_pars_fragment>
      varying vec2 pointUv; varying vec2 stadiumPoint;
      uniform float strength; uniform float trackRadius; uniform float straight;
      void main() {
        #include <logdepthbuf_fragment>
        vec2 endCap = vec2(stadiumPoint.x, max(abs(stadiumPoint.y) - straight * .5, 0.0));
        if (length(endCap) > trackRadius) discard;
        float falloff = 1.0 - smoothstep(.06, .5, length(pointUv - .5));
        gl_FragColor = vec4(.72, .86, 1.0, falloff * strength * .085);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const pools = new THREE.InstancedMesh(poolGeometry, poolMaterial, 4);
  pools.name = 'stadium-field-light-pools';
  // These transparent accents must not intercept football-field selection.
  pools.raycast = () => {};
  const matrix = new THREE.Matrix4();
  const rotation = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const lights: THREE.SpotLight[] = [];
  for (const sideX of [-1, 1]) for (const sideZ of [-1, 1]) {
    const index = lights.length;
    // The west pair sits beyond the curved lanes and clear of the stand canopy.
    const origin = new THREE.Vector3(sideX * width * 0.47, 28, sideZ * depth * 0.37);
    const target = new THREE.Object3D();
    target.name = 'stadium-floodlight-target';
    target.position.set(sideX * fieldW * 0.22, 0.18, sideZ * fieldD * 0.24);
    const direction = target.position.clone().sub(origin).normalize();
    const sideways = new THREE.Vector3().crossVectors(up, direction).normalize();
    rotation.setFromRotationMatrix(new THREE.Matrix4().makeBasis(sideways, new THREE.Vector3().crossVectors(direction, sideways), direction));
    masts.setMatrixAt(index * 2, matrix.compose(new THREE.Vector3(origin.x, 14, origin.z), new THREE.Quaternion(), new THREE.Vector3(0.45, 28, 0.45)));
    masts.setMatrixAt(index * 2 + 1, matrix.compose(origin, rotation, new THREE.Vector3(6.8, 0.24, 0.35)));
    for (let head = 0; head < 3; head++) {
      const position = origin.clone().addScaledVector(sideways, (head - 1) * 2.15);
      housings.setMatrixAt(index * 3 + head, matrix.compose(position, rotation, new THREE.Vector3(1.8, 1.4, 1.1)));
      position.addScaledVector(direction, 0.61);
      heads.setMatrixAt(index * 3 + head, matrix.compose(position, rotation, new THREE.Vector3(1.52, 1.15, 0.13)));
    }
    const light = new THREE.SpotLight('#edf6ff', 0, 190, Math.PI * 0.23, 0.72, 2);
    light.name = 'stadium-field-floodlight';
    light.position.copy(origin);
    light.target = target;
    light.castShadow = false;
    group.add(light, target);
    lights.push(light);
    pools.setMatrixAt(index, matrix.compose(
      // Float above stripe/line surfaces, with no depth writes or coplanar flicker.
      new THREE.Vector3(target.position.x, 0.255, target.position.z),
      new THREE.Quaternion(), new THREE.Vector3(fieldW * 0.6, 1, fieldD * 0.43),
    ));
  }
  for (const batch of [masts, housings, heads, pools]) batch.computeBoundingSphere();
  group.add(masts, housings, heads, pools);
  kit.onEnvironmentChange(strength => {
    headMaterial.emissiveIntensity = strength * 3.4;
    poolMaterial.uniforms.strength.value = strength;
    pools.visible = strength > 0;
    lights.forEach(light => { light.intensity = strength * 11000; light.visible = strength > 0; });
  });
}

function addFlagPlatform(group: THREE.Group, kit: BuildingKit, width: number, depth: number) {
  const platform = new THREE.Group();
  platform.name = 'flag-raising-platform';
  platform.position.set(width * 0.5, 0, Math.min(depth * 0.04, 10));
  const block = (name: string, material: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number) => {
    const mesh = new THREE.Mesh(kit.box, material);
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    mesh.castShadow = true; mesh.receiveShadow = true;
    platform.add(mesh);
  };
  block('flag-platform-foundation', kit.materials.concrete, 0, 0.21, 0, 11.8, 0.42, 9.2);
  block('flag-platform-stone-dais', kit.materials.stone, 0, 0.67, 0, 11, 0.5, 8.6);
  block('flag-platform-deck', kit.materials.ivory, 0, 1.16, 0, 10.4, 0.48, 8);
  const steps = new THREE.InstancedMesh(kit.box, kit.materials.ivory, 4);
  steps.name = 'flag-platform-steps';
  steps.receiveShadow = true;
  const matrix = new THREE.Matrix4(), identity = new THREE.Quaternion();
  for (let step = 0; step < 4; step++) {
    const height = (step + 1) * 0.28;
    steps.setMatrixAt(step, matrix.compose(new THREE.Vector3(-8.1 + step * 0.93, height / 2, 0), identity, new THREE.Vector3(1.02, height, 5.8)));
  }
  steps.computeBoundingSphere(); platform.add(steps);
  for (const side of [-1, 0, 1]) {
    const height = side === 0 ? 16.2 : 14.4;
    const pole = new THREE.Mesh(kit.cylinder, kit.materials.steel);
    pole.name = 'flagpole';
    pole.position.set(1.7, 1.4 + height / 2, side * 2.8);
    pole.scale.set(0.14, height, 0.14);
    pole.castShadow = true;
    platform.add(pole);
    block('flagpole-base', kit.materials.white, 1.7, 1.6, side * 2.8, 0.75, 0.4, 0.75);
  }
  const flagWidth = 5.2, flagHeight = 3.2;
  const flagGroup = new THREE.Group();
  flagGroup.position.set(1.7, 17.3, 0);
  const wave = (x: number) => Math.sin(x / flagWidth * Math.PI * 2) * 0.22 + x / flagWidth * 0.2;
  const cloth = new THREE.PlaneGeometry(flagWidth, flagHeight, 12, 6);
  cloth.translate(flagWidth / 2, -flagHeight / 2, 0);
  const positions = cloth.getAttribute('position');
  for (let index = 0; index < positions.count; index++) {
    const x = positions.getX(index);
    positions.setXYZ(index, x, positions.getY(index) - x * 0.055, wave(x));
  }
  cloth.computeVertexNormals();
  const flagMaterial = new THREE.MeshStandardMaterial({ color: '#df2027', roughness: 0.72, side: THREE.DoubleSide });
  const flag = new THREE.Mesh(cloth, flagMaterial);
  flag.name = 'five-star-red-flag';
  flagGroup.add(flag);
  const starShapes: THREE.Shape[] = [];
  for (const [x, y, radius] of [[0.87, -0.86, 0.48], [1.75, -0.35, 0.17], [2.09, -0.78, 0.17], [2.09, -1.31, 0.17], [1.75, -1.75, 0.17]]) {
    const points: THREE.Vector2[] = [];
    for (let point = 0; point < 10; point++) {
      const angle = Math.PI / 2 + point * Math.PI / 5;
      const r = point % 2 ? radius * 0.39 : radius;
      points.push(new THREE.Vector2(x + Math.cos(angle) * r, y + Math.sin(angle) * r));
    }
    starShapes.push(new THREE.Shape(points));
  }
  const starGeometry = new THREE.ShapeGeometry(starShapes);
  const starPositions = starGeometry.getAttribute('position');
  for (let index = 0; index < starPositions.count; index++) {
    const x = starPositions.getX(index);
    starPositions.setXYZ(index, x, starPositions.getY(index) - x * 0.055, wave(x) + 0.035);
  }
  const starMaterial = new THREE.MeshStandardMaterial({ color: '#ffe082', roughness: 0.7, side: THREE.DoubleSide });
  const stars = new THREE.Mesh(starGeometry, starMaterial);
  stars.name = 'flag-gold-stars';
  const backStars = stars.clone();
  backStars.name = 'flag-gold-stars-back'; backStars.position.z = -0.07;
  flagGroup.add(stars, backStars);
  platform.add(flagGroup);
  group.add(platform);
}

export function addStadiumDetails(group: THREE.Group, kit: BuildingKit, dimensions: StadiumDimensions) {
  addFloodlights(group, kit, dimensions);
  addFlagPlatform(group, kit, dimensions.width, dimensions.depth);
}
