import * as THREE from 'three';
import type { CampusBuilding, SceneLandmark } from './types';
import { createBuilding, createBuildingKit } from './buildings';
import { createLandscape } from './landscape';
import { campusFinish } from './surfaces';
import { createGroundShade } from './ground-shade';
import { environmentPalette, type EnvironmentState } from './environment';
import type { WalkingRoute } from './pedestrians';

export function createCampus(buildings: CampusBuilding[]) {
  const group = new THREE.Group();
  group.name = 'Chaozhou-health-campus';
  const kit = createBuildingKit();
  const buildingObjects = new Map<string, THREE.Group>();
  const labelAnchors = new Map<string, THREE.Vector3>();
  const landscape = createLandscape(buildings);
  const finishes = campusFinish(createGroundShade(landscape.group, buildings));
  const materials = kit.materials;
  for (const surface of [materials.ivory, materials.roseStone, materials.paving]) finishes.apply(surface, 'stone', .53);
  finishes.apply(materials.roof, 'stone', 1);
  finishes.apply(materials.zincRoof, 'plain', .97);
  for (const surface of [materials.field, materials.fieldLight]) finishes.apply(surface, 'turf', .36);
  finishes.apply(materials.track, 'plain', .23);
  finishes.apply(materials.glass, 'window');
  const surfaces = landscape.surfaces;
  for (const surface of [surfaces.grass, surfaces.hill, surfaces.banks]) finishes.apply(surface, 'turf', .92);
  finishes.apply(surfaces.lawn, 'plain', .92);
  finishes.apply(surfaces.woodland, 'plain', .65);
  for (const surface of [...surfaces.crowns, surfaces.hedge, materials.plant, materials.hedge])
    finishes.apply(surface, 'foliage', .96);
  for (const surface of [surfaces.pathMaterial, surfaces.stairMaterial]) finishes.apply(surface, 'plain', .26);
  finishes.apply(surfaces.concrete, 'stone', .47);
  finishes.apply(surfaces.asphalt, 'road', .12);
  finishes.apply(surfaces.water, 'water');
  group.add(landscape.group);
  for (const building of buildings) {
    const model = createBuilding(building, kit);
    group.add(model);
    buildingObjects.set(building.id, model);
    model.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(model);
    labelAnchors.set(building.id, new THREE.Vector3(building.position[0], bounds.max.y + 6, building.position[2]));
  }
  // These two vertex-coloured surfaces own their materials outside the shared kit.
  for (const [name, retention] of [['perimeter-ground-apron', .78], ['court-surface-and-markings', .2]] as const) {
    const surface = group.getObjectByName(name);
    if (surface instanceof THREE.Mesh) finishes.apply(surface.material, 'plain', retention);
  }
  let disposed = false;
  return {
    group,
    buildingObjects,
    labelAnchors,
    walkingRoutes: landscape.group.userData.lightingPaths as WalkingRoute[],
    landmarks: (landscape.group.userData.landmarkLabels ?? []) as SceneLandmark[],
    setEnvironment(state: EnvironmentState) {
      if (disposed) return;
      finishes.setSnow(state.weather === 'snow');
      landscape.setEnvironment(state);
      kit.setEnvironment(state);
      const strength = environmentPalette(state).lampStrength;
      kit.materials.glass.emissive.set('#f0c47c');
      kit.materials.glass.emissiveIntensity = strength * 0.43;
      kit.materials.pool.emissive.set('#417385');
      kit.materials.pool.emissiveIntensity = strength * 0.22;
    },
    update: (elapsed: number) => { if (!disposed) landscape.update(elapsed); },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      finishes.dispose();
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>(Object.values(kit.materials));
      geometries.add(kit.box);
      geometries.add(kit.cylinder);
      group.traverse((object) => {
        if (object instanceof THREE.InstancedMesh) object.dispose();
        if (!(object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points)) return;
        geometries.add(object.geometry);
        if (Array.isArray(object.material)) object.material.forEach((material) => materials.add(material));
        else materials.add(object.material);
      });
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
    },
  };
}
