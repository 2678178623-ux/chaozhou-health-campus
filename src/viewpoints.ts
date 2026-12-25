import type { CameraPose, Point3 } from './types';

export interface Viewpoint extends CameraPose {
  id: string;
  title: string;
  hour: number;
}

// Local model units. Each look direction follows an identifiable approach in the footage.
export const viewpoints: Viewpoint[] = [
  { id: 'library', title: '图书馆中轴', hour: 9.5, position: [302, 54, -125], target: [123, 9, -125] },
  { id: 'exchange', title: '学术交流中心', hour: 15, position: [-40, 74, -94], target: [86, 9, -125] },
  { id: 'teaching', title: '教学楼连廊', hour: 11, position: [-66, 51, -19], target: [-104, 11, -135] },
  { id: 'canal', title: '水岸实训区', hour: 15.5, position: [163, 66, -158], target: [162, 6, 17] },
  { id: 'courts', title: '室外球场', hour: 10, position: [-164, 164, -277], target: [-265, 2, -88] },
  { id: 'stadium', title: '田径场与看台', hour: 16.5, position: [-133, 151, -99], target: [-320, 4, 48] },
  // Keep the aerial campus reference above and add the pitch-level
  // composition visible in daily/frame-23.jpg.
  { id: 'stadium-evening', title: '绿茵与看台·暮色', hour: 18.75, position: [-282, 4.3, 45], target: [-380, 5.8, -10] },
  { id: 'hill', title: '景观山步道', hour: 15.5, position: [-319, 120, -48], target: [-140, 16, 96] },
  { id: 'gate', title: '校名石与培训中心', hour: 10, position: [-274, 67, 487], target: [-274, 12, 258] },
  { id: 'gate-context', title: '校名石入口·全轴线', hour: 16.75, position: [-263, 72, 524], target: [-273, 18, 235] },
  { id: 'evening', title: '牌楼暮色', hour: 18.5, position: [402, 21, -123], target: [327, 7, -125] },
  { id: 'night', title: '桥头夜景', hour: 21, position: [275, 36, -125], target: [149, 7, -125] },
];

export function frameViewpoint(view: Viewpoint, aspect: number): CameraPose {
  // Give a portrait view additional distance without changing the direction of the shot.
  const scale = Math.min(2.1, Math.max(1, 1.33 / Math.max(.1, aspect)));
  return {
    position: view.position.map((v, i) => view.target[i] + (v - view.target[i]) * scale) as Point3,
    target: [...view.target],
  };
}
