import * as THREE from 'three';
import { mediaUrl } from './media';

type Location = [number, number, number];

/** These decals belong to the wall and remain readable when the floating POI labels are hidden. */
function mount(group: THREE.Group, position: Location, width: number, height: number, yaw: number,
  texture: THREE.Texture | null, name: string) {
  if (texture) {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
  }
  const material = new THREE.MeshBasicMaterial({
    map: texture, transparent: true, alphaTest: 0.08, toneMapped: false, depthWrite: false,
  });
  if (texture) {
    const release = () => {
      material.removeEventListener('dispose', release);
      texture.dispose();
    };
    material.addEventListener('dispose', release);
  }
  const decal = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  decal.name = name;
  decal.visible = !!texture;
  decal.position.fromArray(position);
  decal.rotation.y = yaw;
  decal.raycast = () => {};
  group.add(decal);
  return decal;
}

export function addFacadeSign(group: THREE.Group, text: string, position: Location, width: number,
  height: number, yaw: number, color: string, vertical = false) {
  let texture: THREE.CanvasTexture | null = null;
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    const chars = Array.from(text);
    const scale = Math.min(96 / Math.min(width, height), 2048 / Math.max(width, height));
    canvas.width = Math.ceil(width * scale);
    canvas.height = Math.ceil(height * scale);
    let ctx: CanvasRenderingContext2D | null = null;
    try { ctx = canvas.getContext('2d'); } catch { /* No 2D surface in headless geometry tests. */ }
    if (ctx) {
      const stepX = canvas.width / (vertical ? 1 : chars.length);
      const stepY = canvas.height / (vertical ? chars.length : 1);
      ctx.font = `bold ${Math.floor(Math.min(stepX, stepY) * 0.92)}px "STKaiti","KaiTi","Microsoft YaHei",sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = color;
      ctx.shadowColor = 'rgba(38, 28, 14, .64)';
      ctx.shadowBlur = 2;
      ctx.shadowOffsetY = 2;
      chars.forEach((char, i) => ctx!.fillText(char, (vertical ? .5 : i + .5) * stepX, (vertical ? i + .5 : .5) * stepY));
      texture = new THREE.CanvasTexture(canvas);
    }
  }
  const sign = mount(group, position, width, height, yaw, texture, 'facade-lettering');
  sign.userData.text = text;
  return sign;
}

export function addSchoolSeal(group: THREE.Group, position: Location, diameter: number, yaw: number) {
  const texture = typeof Image === 'undefined' ? null : new THREE.TextureLoader().load(mediaUrl('/media/school-logo.png'));
  return mount(group, position, diameter, diameter, yaw, texture, 'facade-school-seal');
}
