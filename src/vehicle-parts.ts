import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export type Point = [number, number, number];
export type Ring = [y: number, halfWidth: number, rear: number, front: number];
export const sides = [-1, 1] as const;
export const pi = Math.PI;

/** One indexed, vertex-coloured mesh per rigid part keeps draw calls low. */
export class Part {
  private xyz: number[] = [];
  private normal: number[] = [];
  private color: number[] = [];
  private index: number[] = [];

  add(geometry: T.BufferGeometry, paint: string) {
    const offset = this.xyz.length / 3, tint = new T.Color(paint);
    const p = geometry.getAttribute('position'), n = geometry.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      this.xyz.push(p.getX(i), p.getY(i), p.getZ(i));
      this.normal.push(n.getX(i), n.getY(i), n.getZ(i));
      this.color.push(tint.r, tint.g, tint.b);
    }
    for (let i = 0; i < (geometry.index?.count ?? p.count); i++)
      this.index.push(offset + (geometry.index?.getX(i) ?? i));
    geometry.dispose();
    return this;
  }

  box(color: string, pos: Point, size: Point, bevel = 0, pitch = 0, yaw = 0, roll = 0) {
    const g = bevel ? new RoundedBoxGeometry(...size, 1, bevel) : new T.BoxGeometry(...size);
    this.add(g.rotateX(pitch).rotateY(yaw).rotateZ(roll).translate(...pos), color);
    return this;
  }

  oval(color: string, pos: Point, radii: Point, angle = 0, pitch = 0) {
    this.add(new T.SphereGeometry(1, 16, 10).scale(...radii).rotateX(pitch).rotateY(angle).translate(...pos), color);
    return this;
  }

  pipe(color: string, r: number, points: Point[], closed = false) {
    const path = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)), closed);
    this.add(new T.TubeGeometry(path, Math.max(8, points.length * 3), r, 8, closed), color);
    return this;
  }

  /** Straight tube between two points, handy for frame tubes and roll bars. */
  rod(color: string, r: number, from: Point, to: Point, segments = 10) {
    const a = new T.Vector3(...from), b = new T.Vector3(...to);
    const dir = b.clone().sub(a), length = dir.length();
    const g = new T.CylinderGeometry(r, r, length, segments, 1, false);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir.normalize()));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    return this.add(g, color);
  }

  /** Horizontal superelliptical sections with independent front and rear extents. */
  shell(color: string, rings: Ring[], round = .62) {
    const n = 24, xyz: number[] = [], idx: number[] = [];
    const pow = (v: number) => Math.sign(v) * Math.abs(v) ** round;
    rings.forEach(([y, w, a, b], j) => {
      for (let i = 0; i < n; i++) {
        const u = 2 * pi * i / n, k = j * n + i, next = j * n + (i + 1) % n;
        xyz.push(w * pow(Math.sin(u)), y, (a + b + (b - a) * pow(Math.cos(u))) / 2);
        if (j) idx.push(k - n, next - n, k, next - n, next, k);
      }
    });
    const top = (rings.length - 1) * n;
    for (let i = 1; i < n - 1; i++) idx.push(0, i + 1, i, top, top + i, top + i + 1);
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    this.add(g, color);
    return this;
  }

  mesh(parent: T.Object3D, name: string, material: T.Material) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.xyz, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.color, 3));
    g.setIndex(this.index);
    const mesh = new T.Mesh(g, material);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
}

/** Dispose every geometry and material under a vehicle exactly once. */
export function disposeTree(root: T.Object3D, extra?: () => void) {
  root.removeFromParent();
  const geometries = new Set<T.BufferGeometry>(), materials = new Set<T.Material>();
  root.traverse(node => {
    if (!(node instanceof T.Mesh)) return;
    geometries.add(node.geometry);
    if (Array.isArray(node.material)) node.material.forEach(material => materials.add(material));
    else materials.add(node.material);
  });
  extra?.();
  geometries.forEach(g => g.dispose());
  materials.forEach(m => m.dispose());
  root.clear();
}
