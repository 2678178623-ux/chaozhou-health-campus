import * as THREE from 'three';

type XZ = [number, number];
export const highwayXAt = (z: number) => z < -220
  ? THREE.MathUtils.lerp(-519, -517, (z + 570) / 350)
  : z < 150 ? THREE.MathUtils.lerp(-517, -498, (z + 220) / 370)
    : THREE.MathUtils.lerp(-498, -475, (z - 150) / 280);

export const gateJunctionX = highwayXAt(390);

/** Ground under the exterior roads, with a level highway shoulder and graded ramp. */
function apronHeight(x: number, z: number) {
  const westEdge: XZ[] = [[-425,-467],[-477,-118],[-477,113],[-465,323],[-288,373]];
  let campusX = westEdge[z < -467 ? 0 : westEdge.length - 1][0];
  for (let i = 1; i < westEdge.length; i++) if (z >= westEdge[i - 1][1] && z <= westEdge[i][1]) {
    campusX = THREE.MathUtils.lerp(westEdge[i - 1][0],westEdge[i][0],(z-westEdge[i-1][1])/(westEdge[i][1]-westEdge[i-1][1]));
    break;
  }
  const shoulderX = highwayXAt(z) + 16;
  const west = THREE.MathUtils.lerp(-8.86, -.14, THREE.MathUtils.smoothstep(x, shoulderX, Math.max(shoulderX + 1, campusX - 5)));
  const frontage = THREE.MathUtils.lerp(-8.86, -.14, THREE.MathUtils.clamp((x - shoulderX) / (-400 - shoulderX), 0, 1));
  return THREE.MathUtils.lerp(west, frontage, THREE.MathUtils.smoothstep(z, 310, 355));
}

/** A connected terrain ring meets the existing campus and carries the exterior roads. */
export function createSiteGround(outline: XZ[]) {
  const outer: XZ[] = [[-555,-600],[-210,-600],[175,-600],[365,-550],[380,-340],[385,-150],
    [390,35],[375,300],[290,428],[76,428],[-112,428],[-288,428],[-522,445],[-545,125],[-560,-130]];
  const inner = outline.map(([x,z]) => [THREE.MathUtils.lerp(x,-40,.014),THREE.MathUtils.lerp(z,-40,.014)] as XZ);
  const positions: number[] = [], indices: number[] = [], colors: number[] = [];
  const triangle = (a: number,b: number,c: number) => {
    const normalY = (positions[b*3+2]-positions[a*3+2])*(positions[c*3]-positions[a*3])-(positions[b*3]-positions[a*3])*(positions[c*3+2]-positions[a*3+2]);
    indices.push(a, normalY >= 0 ? b : c, normalY >= 0 ? c : b);
  };
  for (let i = 0; i < inner.length; i++) {
    const next = (i+1)%inner.length, a = inner[i], b = inner[next], c = outer[i], d = outer[next];
    const rows = Math.ceil(Math.max(Math.hypot(b[0]-a[0],b[1]-a[1]),Math.hypot(d[0]-c[0],d[1]-c[1]))/6);
    const cols = Math.ceil(Math.max(Math.hypot(c[0]-a[0],c[1]-a[1]),Math.hypot(d[0]-b[0],d[1]-b[1]))/5);
    const start = positions.length/3;
    for (let row=0;row<=rows;row++) for (let col=0;col<=cols;col++) {
      const t=row/rows, u=col/cols;
      const x=THREE.MathUtils.lerp(THREE.MathUtils.lerp(a[0],b[0],t),THREE.MathUtils.lerp(c[0],d[0],t),u);
      const z=THREE.MathUtils.lerp(THREE.MathUtils.lerp(a[1],b[1],t),THREE.MathUtils.lerp(c[1],d[1],t),u);
      const y=apronHeight(x,z);
      positions.push(x,y,z);
      const color = new THREE.Color('#9faf88').lerp(new THREE.Color('#a6ad97'),THREE.MathUtils.clamp(-y/14,0,.8));
      colors.push(color.r,color.g,color.b);
      if (row<rows && col<cols) {
        const p=start+row*(cols+1)+col;
        // Indices reference vertices that will exist at the end of this patch.
        indices.push(p,p+cols+1,p+1,p+1,p+cols+1,p+cols+2);
      }
    }
  }
  // Correct winding after every patch's vertices have been emitted.
  const raw=indices.splice(0);
  for (let i=0;i<raw.length;i+=3) triangle(raw[i],raw[i+1],raw[i+2]);
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  const top=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1}));
  top.name='perimeter-ground-apron'; top.receiveShadow=true;
  const wallPositions:number[]=[], wallIndices:number[]=[];
  for(let i=0;i<outer.length;i++) {
    const a=outer[i],b=outer[(i+1)%outer.length];
    const steps=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/6);
    for(let step=0;step<steps;step++) {
      const p=a.map((v,axis)=>THREE.MathUtils.lerp(v,b[axis],step/steps)) as XZ;
      const q=a.map((v,axis)=>THREE.MathUtils.lerp(v,b[axis],(step+1)/steps)) as XZ;
      const n=wallPositions.length/3;
      wallPositions.push(p[0],apronHeight(...p),p[1],q[0],apronHeight(...q),q[1],p[0],-15,p[1],q[0],-15,q[1]);
      wallIndices.push(n,n+1,n+2,n+1,n+3,n+2);
    }
  }
  const walls=new THREE.BufferGeometry();
  walls.setAttribute('position',new THREE.Float32BufferAttribute(wallPositions,3));
  walls.setIndex(wallIndices); walls.computeVertexNormals();
  const edge=new THREE.Mesh(walls,new THREE.MeshStandardMaterial({color:'#a6ad97',roughness:1,side:THREE.DoubleSide}));
  edge.name='perimeter-ground-edge'; edge.receiveShadow=true;
  const group=new THREE.Group(); group.name='site-surroundings'; group.add(top,edge);
  return group;
}
