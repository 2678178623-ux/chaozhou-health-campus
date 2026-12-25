import * as THREE from 'three';
import { disposeGroup } from './kart-weapons';

/* ============================================================================
   卡丁车起跑红绿灯（架在起终点线正上方的龙门架）
   ----------------------------------------------------------------------------
   - 两根钢立柱 + 横梁 + 黑白格子起跑横幅 + 悬挂式三色交通灯箱
   - 灯箱含红 / 黄 / 绿三枚灯罩与遮光檐，setLamp 只点亮对应一盏并打开补光
   - 与 3 / 2 / 1 倒计时和发车绿灯同步
   ========================================================================== */

export type KartLamp = 'red' | 'yellow' | 'green' | 'off';
export type KartTrafficLight = {
  group: THREE.Group;
  setLamp(lamp: KartLamp): void;
  dispose(): void;
};

export function createKartTrafficLight(): KartTrafficLight {
  const group = new THREE.Group();
  group.name = 'kart-start-traffic-light';

  const steel = new THREE.MeshStandardMaterial({ color: 0x33414f, metalness: .68, roughness: .38 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x181d24, metalness: .45, roughness: .55 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xe1b34f, metalness: .55, roughness: .32, emissive: 0x5a3d0c, emissiveIntensity: .25 });

  // 两根立柱与横梁（跨过整条跑道）
  const POST_X = 5.6, BEAM_Y = 5.6;
  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(.26, BEAM_Y, .26), steel);
    post.position.set(s * POST_X, BEAM_Y / 2, 0); post.castShadow = true; group.add(post);
    const base = new THREE.Mesh(new THREE.BoxGeometry(.55, .22, .55), dark);
    base.position.set(s * POST_X, .11, 0); group.add(base);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(.17, 10, 8), trim);
    cap.position.set(s * POST_X, BEAM_Y + .16, 0); group.add(cap);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(POST_X * 2 + .4, .34, .34), steel);
  beam.position.set(0, BEAM_Y, 0); beam.castShadow = true; group.add(beam);

  // 起跑黑白格纹横幅（朝向南面驶来的车）
  const c = document.createElement('canvas');
  c.width = 512; c.height = 32;
  const g = c.getContext('2d');
  if (g) {
    for (let i = 0; i < 32; i++) for (let j = 0; j < 2; j++) {
      g.fillStyle = (i + j) % 2 ? '#f8f7f1' : '#151a20';
      g.fillRect(i * 16, j * 16, 16, 16);
    }
  }
  const checkerTex = new THREE.CanvasTexture(c);
  checkerTex.colorSpace = THREE.SRGBColorSpace;
  checkerTex.magFilter = THREE.NearestFilter;
  const banner = new THREE.Mesh(
    new THREE.PlaneGeometry(POST_X * 2 - .2, .42),
    new THREE.MeshBasicMaterial({ map: checkerTex, side: THREE.DoubleSide }),
  );
  banner.position.set(0, BEAM_Y - .38, .19); group.add(banner);

  // 悬挂支架与三色灯箱（挂在横梁右侧，避开正中间的倒计时大字）
  const LIGHT_X = 3.35;
  const hanger = new THREE.Mesh(new THREE.BoxGeometry(.14, .85, .14), steel);
  hanger.position.set(LIGHT_X, BEAM_Y - .55, .15); group.add(hanger);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(.9, .14, .14), steel);
  arm.position.set(LIGHT_X, BEAM_Y - .2, .15); group.add(arm);

  const box = new THREE.Group();
  box.position.set(LIGHT_X, BEAM_Y - 1.72, .22);
  box.scale.setScalar(1.18);
  group.add(box);
  const housing = new THREE.Mesh(new THREE.BoxGeometry(.86, 2.42, .62), dark);
  housing.castShadow = true; box.add(housing);
  const rim = new THREE.Mesh(new THREE.BoxGeometry(.94, 2.5, .06), steel);
  rim.position.z = .31; box.add(rim);
  const face = new THREE.Mesh(new THREE.BoxGeometry(.78, 2.34, .04), dark);
  face.position.z = .34; box.add(face);

  const lampDefs: Array<{ key: 'red' | 'yellow' | 'green'; y: number; color: number; off: number }> = [
    { key: 'red', y: .74, color: 0xff3b30, off: 0x3a1412 },
    { key: 'yellow', y: 0, color: 0xffc93c, off: 0x3a2e10 },
    { key: 'green', y: -.74, color: 0x35e07a, off: 0x113a22 },
  ];
  const lensGeo = new THREE.CylinderGeometry(.25, .25, .09, 22);
  lensGeo.rotateX(Math.PI / 2);
  const visorGeo = new THREE.BoxGeometry(.62, .06, .34);
  const lensMats = new Map<KartLamp, THREE.MeshStandardMaterial>();
  for (const def of lampDefs) {
    const mat = new THREE.MeshStandardMaterial({
      color: def.off, emissive: def.color, emissiveIntensity: .05,
      metalness: .15, roughness: .28,
    });
    lensMats.set(def.key, mat);
    const lens = new THREE.Mesh(lensGeo, mat);
    lens.position.set(0, def.y, .4); box.add(lens);
    const visor = new THREE.Mesh(visorGeo, dark);
    visor.position.set(0, def.y + .29, .52);
    visor.rotation.x = .34;
    box.add(visor);
  }
  const glow = new THREE.PointLight(0xffffff, 0, 8, 1.8);
  glow.position.set(LIGHT_X, BEAM_Y - 1.72, 1.1);
  group.add(glow);

  let current: KartLamp = 'off';
  function setLamp(lamp: KartLamp) {
    if (lamp === current) return;
    current = lamp;
    for (const def of lampDefs) {
      const mat = lensMats.get(def.key)!;
      const on = lamp === def.key;
      mat.color.setHex(on ? def.color : def.off);
      mat.emissiveIntensity = on ? 2.4 : .05;
    }
    if (lamp === 'off') { glow.intensity = 0; }
    else {
      glow.color.setHex(lamp === 'red' ? 0xff3b30 : lamp === 'yellow' ? 0xffc93c : 0x35e07a);
      glow.intensity = 3.2;
    }
  }

  return {
    group,
    setLamp,
    dispose() { disposeGroup(group); checkerTex.dispose(); },
  };
}
