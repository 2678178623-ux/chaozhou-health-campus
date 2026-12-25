import * as THREE from 'three';

/** Three poles and the shallow stone steps at the outer end of the library bridge. */
export function createLibraryFlagPlatform() {
  const group=new THREE.Group();
  group.name='library-flag-platform';
  group.userData.buildingId='library';
  group.position.set(214,.55,-125);
  const stone=new THREE.MeshStandardMaterial({color:'#dfdfd1',roughness:.85});
  const metal=new THREE.MeshStandardMaterial({color:'#aebbb8',metalness:.65,roughness:.3});
  const red=new THREE.MeshStandardMaterial({color:'#d6272f',side:THREE.DoubleSide,roughness:.9});
  const white=new THREE.MeshStandardMaterial({color:'#f4f1e1',side:THREE.DoubleSide,roughness:.9});
  // Indirect light from the plaza reaches the backs of the waving flags.
  red.emissive.set('#cf1f19');
  white.emissive.set('#ffd597');
  red.emissiveIntensity=white.emissiveIntensity=0;
  const gold=new THREE.MeshBasicMaterial({color:'#f8d55c',side:THREE.DoubleSide});
  const box=new THREE.BoxGeometry(1,1,1);
  for(let step=0;step<3;step++) {
    const mesh=new THREE.Mesh(box,stone);
    mesh.name='library-flag-platform-step';
    mesh.position.set(.7-step*.6,(step+1)*.16,0);
    mesh.scale.set(6-step*.7,(step+1)*.32,12-step*.8);
    mesh.receiveShadow=mesh.castShadow=true; group.add(mesh);
  }
  const poleGeometry=new THREE.CylinderGeometry(.12,.15,1,8);
  const flagGeometry=new THREE.PlaneGeometry(3.27,2.18,24,2);
  const wave=(x:number)=>Math.sin(x*2.45)*.17;
  const fabric=flagGeometry.getAttribute('position');
  for(let i=0;i<fabric.count;i++){
    const x=fabric.getX(i)+1.635;
    fabric.setXYZ(i,x,fabric.getY(i)-x*.07,wave(x));
  }
  flagGeometry.computeVertexNormals();
  for(const side of [-1,0,1]) {
    const height=side===0?18:16.5;
    const pole=new THREE.Mesh(poleGeometry,metal);
    pole.name='library-flagpole'; pole.scale.y=height;
    pole.position.set(-1.3,1+height/2,side*3.5);
    pole.castShadow=true; group.add(pole);
    const flag=new THREE.Mesh(flagGeometry,side===0?red:white);
    flag.name=side===0?'library-national-flag':'library-school-flag';
    flag.rotation.y=Math.PI/2; flag.position.set(-1.3,height-.2,side*3.5);
    group.add(flag);
    if(side===0) {
      const stars=[[5,5,3],[10,2,1],[12,4,1],[12,7,1],[10,9,1]].map(([x,y,r])=>{
        const tip=r===3 ? Math.PI/2 : Math.atan2(y-5,5-x);
        return new THREE.Shape(Array.from({length:10},(_,i)=>{
          const angle=i*Math.PI/5+tip, radius=i%2?r*.382:r;
          return new THREE.Vector2((x+Math.cos(angle)*radius)*.109,(10-y+Math.sin(angle)*radius)*.109);
        }));
      });
      const geometry=new THREE.ShapeGeometry(stars);
      const points=geometry.getAttribute('position');
      for(let i=0;i<points.count;i++){
        const x=points.getX(i);
        points.setXYZ(i,x,points.getY(i)-x*.07,wave(x)+.035);
      }
      const star=new THREE.Mesh(geometry,gold);
      star.name='library-flag-stars';
      flag.add(star);
    }
  }
  return {
    group,
    setLighting(strength:number) {
      red.emissiveIntensity=.22*strength;
      white.emissiveIntensity=.105*strength;
    },
  };
}
