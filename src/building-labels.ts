import * as THREE from 'three';
import type { CampusBuilding } from './types';

const categoryInk = { landmark: '#316e5b', academic: '#5c7f9e', living: '#a67944', sports: '#6d8651' };
type LabelPlace = Pick<CampusBuilding, 'id' | 'name' | 'category' | 'planNumber' | 'position' | 'floors'>;

/** Canvas nameplates stay attached to their roof anchors in the 3D scene. */
export function createBuildingLabels(buildings: readonly LabelPlace[], anchors: Map<string, THREE.Vector3>, pickable = true) {
  const group = new THREE.Group();
  group.name = 'rooftop-building-names';
  const textures: THREE.CanvasTexture[] = [];
  const materials: THREE.SpriteMaterial[] = [];
  const plateHeight = 44, canvasHeight = 52;

  function nameplate(building: LabelPlace, selected: boolean) {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas text is unavailable');
    const font = '600 28px "Microsoft YaHei", "PingFang SC", sans-serif';
    context.font = font;
    const number = building.planNumber ? String(building.planNumber).padStart(2, '0') : '';
    const numberWidth = number ? 35 : 0;
    const width = Math.ceil(context.measureText(building.name).width + numberWidth + 24);
    canvas.width = width * 2; canvas.height = canvasHeight * 2;
    context.scale(2, 2);
    context.font = font;
    context.textBaseline = 'middle';
    context.beginPath(); context.roundRect(1, 1, width - 2, plateHeight - 2, 7);
    context.fillStyle = selected ? '#2e6954' : '#fbfdf6';
    context.fill();
    context.strokeStyle = selected ? '#d8eedc' : '#becfc1'; context.lineWidth = 1;
    context.stroke();
    context.beginPath(); context.moveTo(width / 2 - 4, plateHeight - 1);
    context.lineTo(width / 2, canvasHeight); context.lineTo(width / 2 + 4, plateHeight - 1); context.closePath();
    context.fillStyle = selected ? '#2e6954' : '#fbfdf6'; context.fill();
    if (number) {
      context.font = '500 18px Georgia, serif';
      context.fillStyle = selected ? '#c3ddbf' : categoryInk[building.category];
      context.fillText(number, 11, plateHeight / 2 + 1);
    }
    context.font = font;
    context.fillStyle = selected ? '#ffffff' : '#294938';
    context.fillText(building.name, 12 + numberWidth, plateHeight / 2 + 1);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    textures.push(texture);
    const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: true, depthWrite: false, toneMapped: false });
    materials.push(material);
    return { material, aspect: width / canvasHeight };
  }

  const labels = buildings.map(building => {
    const regular = nameplate(building, false);
    const selected = nameplate(building, true);
    const sprite = new THREE.Sprite(regular.material);
    sprite.name = building.name;
    sprite.userData.buildingId = building.id;
    sprite.position.copy(anchors.get(building.id) ?? new THREE.Vector3(...building.position).add(new THREE.Vector3(0, building.floors * 3.6 + 10, 0)));
    sprite.center.set(0.5, 0);
    sprite.scale.set(regular.aspect * 18, 18, 1);
    sprite.renderOrder = 4;
    // Three.js raycasts invisible objects too; hidden names must not steal roof clicks.
    sprite.raycast = function (raycaster, intersections) {
      if (disposed || !pickable) return;
      for (let ancestor: THREE.Object3D | null = this; ancestor; ancestor = ancestor.parent) {
        if (!ancestor.visible) return;
      }
      THREE.Sprite.prototype.raycast.call(this, raycaster, intersections);
    };
    group.add(sprite);
    return { building, sprite, regular: regular.material, selected: selected.material, aspect: regular.aspect };
  });

  let selectedId: string | null = null, category = 'all', disposed = false;
  const direction = new THREE.Vector3(), offset = new THREE.Vector3();
  function refresh() {
    for (const label of labels) {
      const selected = label.building.id === selectedId;
      label.sprite.material = selected ? label.selected : label.regular;
      label.sprite.renderOrder = selected ? 8 : 4;
      label.sprite.visible = selected || category === 'all' || label.building.category === category;
    }
  }

  return {
    group,
    setVisible(visible: boolean) { if (!disposed) group.visible = visible; },
    setSelected(id: string | null) { if (!disposed) { selectedId = id; refresh(); } },
    setCategory(next: string) { if (!disposed) { category = next; refresh(); } },
    update(camera: THREE.PerspectiveCamera, viewportHeight: number) {
      if (disposed || !group.visible) return;
      camera.getWorldDirection(direction);
      const worldUnitsPerPixel = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.max(1, viewportHeight);
      for (const label of labels) {
        if (!label.sprite.visible) continue;
        offset.copy(label.sprite.position).sub(camera.position);
        const depth = offset.dot(direction);
        // Names remain present in the overview; closer names have a modest upper size.
        const pixelHeight = label.building.id === selectedId ? 26 : THREE.MathUtils.clamp(25 - offset.length() / 160, 16, 24);
        const height = Math.max(1, depth) * worldUnitsPerPixel * pixelHeight;
        label.sprite.scale.set(height * label.aspect, height, 1);
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      textures.forEach(texture => texture.dispose());
      materials.forEach(material => material.dispose());
      // THREE.Sprite owns shared geometry; disposing it here would affect other sprites.
      group.clear();
    },
  };
}

export type BuildingLabels = ReturnType<typeof createBuildingLabels>;
