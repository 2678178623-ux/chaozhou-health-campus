import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

type Point = [number,number,number];
type Ring = [y:number, halfWidth:number, rear:number, front:number];
const sides = [-1,1] as const;
const jade='#087766', mint='#50d4b9', cream='#fff2cd', gold='#ffb52f', ink='#11353b';
const chrome='#ccdada', steel='#647b85', rubber='#1a232c', leather='#533e38';
const radius=.36, steeringAxis=.75;
const pi=Math.PI;

// One indexed mesh per rigid part. Colour changes on the body, rims and
// hardware cost no extra draw calls, even when seen from the dashboard.
class Part {
  private xyz:number[]=[];
  private normal:number[]=[];
  private color:number[]=[];
  private index:number[]=[];
  add(geometry:T.BufferGeometry, paint:string) {
    const offset=this.xyz.length/3, tint=new T.Color(paint);
    const p=geometry.getAttribute('position'), n=geometry.getAttribute('normal');
    for(let i=0;i<p.count;i++){
      this.xyz.push(p.getX(i),p.getY(i),p.getZ(i));
      this.normal.push(n.getX(i),n.getY(i),n.getZ(i));
      this.color.push(tint.r,tint.g,tint.b);
    }
    for(let i=0;i<(geometry.index?.count??p.count);i++) this.index.push(offset+(geometry.index?.getX(i)??i));
    geometry.dispose();
  }
  box(color:string, pos:Point, size:Point, bevel=0, pitch=0) {
    const g=bevel?new RoundedBoxGeometry(...size,1,bevel):new T.BoxGeometry(...size);
    this.add(g.rotateX(pitch).translate(...pos),color);
  }
  oval(color:string, pos:Point, radii:Point, angle=0) {
    this.add(new T.SphereGeometry(1,16,10).scale(...radii).rotateY(angle).translate(...pos),color);
  }
  pipe(color:string, r:number, points:Point[]) {
    const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
    this.add(new T.TubeGeometry(path,points.length*2,r,8,false),color);
  }
  // Horizontal sections of pressed bodywork and upholstery. Each row can
  // vary its front and back extent independently along the vehicle's Z axis.
  shell(color:string, rings:Ring[], round=.62) {
    const n=24, xyz:number[]=[], idx:number[]=[];
    const pow=(v:number)=>Math.sign(v)*Math.abs(v)**round;
    rings.forEach(([y,w,a,b],j)=>{
      for(let i=0;i<n;i++){
        const u=2*pi*i/n, k=j*n+i, next=j*n+(i+1)%n;
        xyz.push(w*pow(Math.sin(u)),y,(a+b+(b-a)*pow(Math.cos(u)))/2);
        if(j)idx.push(k-n,next-n,k,next-n,next,k);
      }
    });
    const top=(rings.length-1)*n;
    for(let i=1;i<n-1;i++)idx.push(0,i+1,i,top,top+i,top+i+1);
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    g.setIndex(idx);g.computeVertexNormals();
    this.add(g,color);
  }
  mesh(parent:T.Object3D,name:string,material:T.Material) {
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.xyz,3));
    g.setAttribute('normal',new T.Float32BufferAttribute(this.normal,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.color,3));
    g.setIndex(this.index);
    const mesh=new T.Mesh(g,material);
    mesh.name=name;mesh.castShadow=mesh.receiveShadow=true;
    parent.add(mesh);return mesh;
  }
}

function wheelParts() {
  const wheel=new Part();
  function rim(tint:string,r:number,tube:number,x=0) {
    wheel.add(new T.TorusGeometry(r,tube,10,32).rotateY(pi/2).translate(x,0,0),tint);
  }
  function hub(tint:string,r:number,length:number) {
    wheel.add(new T.CylinderGeometry(r,r,length,24).rotateZ(pi/2),tint);
  }
  rim(rubber,.28,radius-.28);
  rim(steel,.205,.032);
  for(const side of sides){
    rim(chrome,.217,.012,side*.046);
    rim('#354151',.276,.006,side*.079);
  }
  for(let i=0;i<6;i++){
    const spoke=new T.BoxGeometry(.042,.135,.032).rotateX(-.24).translate(0,.147,0);
    wheel.add(spoke.rotateX(i*pi/3),chrome);
  }
  hub(ink,.105,.142);
  hub(steel,.082,.16);
  hub(gold,.046,.173);
  return wheel;
}

function bodywork(body:Part) {
  // The floor is split around the swinging front tyre. Shoe soles meet the
  // raised rubber pads exactly at y=.35.
  body.box(jade,[0,.266,.107],[.721,.123,.995],.048);
  body.box(cream,[0,.310,.112],[.732,.037,.982],.018);
  body.box(ink,[0,.33,.132],[.691,.029,.937],.012);
  for(const s of sides){
    body.box(jade,[s*.249,.28,.661],[.223,.096,.342],.04);
    body.box(rubber,[s*.236,.329,.491],[.223,.036,.632],.015);
    for(let i=0;i<6;i++)body.box(steel,[s*.236,.348,.259+i*.087],[.174,.004,.014]);
  }
  body.shell(ink,[[.265,.239,-.39,.063],[.42,.28,-.437,.099],[.64,.29,-.42,.09]]);
  body.shell(cream,[[.34,.25,-.395,.084],[.42,.288,-.427,.118],[.60,.316,-.441,.133],
    [.737,.332,-.438,.125],[.913,.26,-.423,.101]]);
  body.shell(jade,[[.733,.23,-1.023,.095],[.764,.318,-1.102,.119],
    [.827,.356,-1.126,.12],[.937,.338,-1.06,.116],[.976,.273,-.97,.089]]);
  body.shell(mint,[[.765,.324,-1.105,.119],[.827,.361,-1.13,.126],
    [.919,.353,-1.085,.126],[.954,.322,-1.02,.119],[.974,.285,-.98,.114]]);
  // Rear swing arm and dampers, visible beneath the side panels.
  for(const s of sides){
    body.pipe(steel,.049,[[s*.131,.36,-.79],[s*.134,.36,-.61],[s*.139,.392,-.338]]);
    body.pipe(chrome,.026,[[s*.153,.36,-.79],[s*.18,.53,-.711],[s*.203,.77,-.56]]);
    body.pipe(ink,.044,[[s*.161,.465,-.747],[s*.18,.543,-.703],[s*.207,.746,-.567]]);
    body.oval(chrome,[s*.145,.36,-.79],[.044,.058,.058]);
    body.oval(mint,[s*.276,.733,-.526],[.071,.195,.362],s*.09);
    for(let i=0;i<3;i++)body.box(ink,[s*.347,.747,-.532+i*.071],[.014,.077,.025],0,-.47);
    body.pipe(gold,.012,[[s*.343,.834,-.77],[s*.362,.834,-.48],[s*.351,.834,-.158]]);
  }
  // Two-tone saddle, contrast piping and chrome passenger rail.
  body.shell(leather,[[.959,.24,-.932,.104],[.98,.274,-.95,.14],
    [1.039,.263,-.932,.14],[1.065,.235,-.874,.125]],.49);
  body.shell('#b98956',[[.988,.277,-.952,.142],[1.002,.274,-.951,.142]],.49);
  body.shell('#674941',[[1.058,.247,-.90,.131],[1.076,.227,-.863,.11],[1.08,.201,-.823,.092]],.49);
  body.pipe(chrome,.026,[[-.302,.93,-.61],[-.313,1.03,-.766],[-.28,1.097,-.973],
    [0,1.102,-1.038],[.28,1.097,-.973],[.313,1.03,-.766],[.302,.93,-.61]]);
  // Tail cluster, splash guard and licence plate backing.
  body.box(ink,[0,.854,-1.129],[.481,.173,.103],.049);
  body.box(chrome,[0,.855,-1.163],[.422,.136,.057],.026);
  body.box(rubber,[0,.479,-1.158],[.228,.542,.045],.016,.175);
  body.box(ink,[0,.586,-1.184],[.487,.215,.04],.019,.175);
  for(const s of sides){
    body.oval(gold,[s*.262,.849,-1.076],[.056,.045,.062]);
    body.oval(chrome,[s*.21,.651,-1.21],[.011,.011,.011]);
  }
  // Swept leg shield joins the footboard and the steering column.
  body.shell(jade,[[.316,.094,.53,.601],[.54,.097,.516,.619],[.736,.121,.559,.7],
    [.896,.162,.684,.844],[1.305,.114,.712,.876],[1.505,.072,.678,.824]]);
  body.shell(mint,[[.733,.192,.808,.971],[.83,.307,.779,1.073],
    [1.063,.346,.762,1.064],[1.31,.333,.734,.979],[1.432,.276,.714,.939],[1.481,.17,.714,.893]],.86);
  body.shell(cream,[[.836,.129,1.005,1.063],[.951,.205,.99,1.101],
    [1.26,.211,.888,1.031],[1.392,.144,.858,.98]],.85);
  body.oval(jade,[0,1.213,1.052],[.067,.067,.015]);
  for(const [w,h] of [[.078,.025],[.025,.078]])body.box(cream,[0,1.213,1.068],[w,h,.01]);
}

/**
 * fork  = 车架 / 前叉 / 挡泥板 / 车把 / 把套 / 刹车拉杆（第一人称骑车时仍可见）；
 * cowl  = 车头整流罩、仪表、大灯外壳、后视镜（离第一人称相机只有半个车身，会挡住画面，骑车视角下隐藏）。
 */
function frontAssembly(fork:Part,cowl:Part) {
  // Local Z is relative to the steering axis through the grip centres.
  const axle=.99-steeringAxis;
  for(const s of sides){
    fork.pipe(steel,.039,[[s*.127,.354,axle],[s*.127,.65,.166],[s*.118,.941,.086]]);
    fork.pipe(chrome,.026,[[s*.127,.354,axle],[s*.127,.476,.21],[s*.127,.593,.18]]);
    fork.oval(chrome,[s*.123,.36,axle],[.048,.059,.059]);
  }
  // Curved mudguard clears the spinning wheel and turns with the fork.
  const fender=new T.TorusGeometry(.368,.039,8,24,pi*.79);
  fender.rotateZ(pi*.105).rotateY(pi/2).scale(2.83,1,1).translate(0,.36,axle);
  fork.add(fender,mint);
  cowl.box(jade,[0,1.496,0],[.147,.197,.143],.045);
  cowl.shell(mint,[[1.466,.105,-.059,.075],[1.541,.21,-.107,.142],
    [1.64,.314,-.119,.186],[1.704,.286,-.102,.193],[1.781,.175,-.046,.147]],.83);
  for(const s of sides){
    fork.pipe(chrome,.034,[[s*.169,1.616,.034],[s*.311,1.65,.015],[s*.403,1.65,0]]);
    for(const [x,r,len,c] of [[.354,.057,.087,ink],[.46,.039,.15,rubber],[.544,.043,.024,chrome]] as const)
      fork.add(new T.CylinderGeometry(r,r,len,12).rotateZ(pi/2).translate(s*x,1.65,0),c);
    fork.pipe(chrome,.011,[[s*.321,1.665,.032],[s*.361,1.659,.103],[s*.538,1.638,.092]]);
    fork.oval(chrome,[s*.538,1.638,.092],[.018,.018,.018]);
    cowl.pipe(steel,.014,[[s*.321,1.668,.022],[s*.341,1.782,.026],[s*.475,1.921,.052]]);
    cowl.oval(ink,[s*.509,1.965,.057],[.119,.091,.044],s*.32);
    cowl.oval('#abd7de',[s*.498,1.967,.028],[.107,.077,.021],s*.32);
    cowl.oval(gold,[s*.251,1.637,.102],[.048,.043,.042]);
  }
  cowl.oval(chrome,[0,1.662,.173],[.185,.163,.106]);
  cowl.oval(ink,[0,1.662,.212],[.168,.146,.085]);
  cowl.box(ink,[0,1.707,-.095],[.293,.134,.069],.03,-.74);
  for(let i=0;i<5;i++)cowl.box('#8bffc0',[-.084+.036*i,1.739,-.134],[.021,.034,.009],0,-.74);
}

function campusPlate() {
  const canvas=typeof document==='undefined'?null:document.createElement('canvas');
  let map:T.CanvasTexture|null=null;
  if(canvas){
    canvas.width=384;canvas.height=152;
    const c=canvas.getContext('2d');
    if(c){
      c.fillStyle='#e9fff6';c.fillRect(0,0,384,152);
      c.strokeStyle=c.fillStyle=jade;c.lineWidth=7;c.strokeRect(7,7,370,138);
      c.textAlign='center';c.textBaseline='middle';
      c.font='bold 86px "Microsoft YaHei", sans-serif';
      c.fillText('潮卫·01',192,81,336);
      map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
    }
  }
  const plate=new T.Mesh(new T.PlaneGeometry(.451,.179),new T.MeshBasicMaterial({
    map,color:map?'white':cream,toneMapped:false,
  }));
  plate.position.set(0,.59,-1.207);plate.rotation.set(.175,pi,0);
  plate.name='scooter-plate';
  return plate;
}

/** The rider and chassis share an origin on the ground, facing local +Z. */
export function createScooter(reducedMotion:boolean) {
  const group=new T.Group(), steering=new T.Group();
  group.name='electric-scooter';steering.name='scooter-steering';
  steering.position.z=steeringAxis;
  group.add(steering);
  const enamel=new T.MeshStandardMaterial({vertexColors:true,roughness:.43,metalness:.12});
  const tyre=new T.MeshStandardMaterial({vertexColors:true,roughness:.73});
  const body=new Part(), fork=new Part(), cowl=new Part();
  bodywork(body);frontAssembly(fork,cowl);
  body.mesh(group,'scooter-body',enamel);
  fork.mesh(steering,'scooter-fork',enamel);
  const cowlMesh=cowl.mesh(steering,'scooter-cowl',enamel);
  const rear=wheelParts().mesh(group,'scooter-rear-wheel',tyre);
  rear.position.set(0,radius,-.79);
  const front=rear.clone();
  front.name='scooter-front-wheel';front.position.z=.99-steeringAxis;
  steering.add(front);
  const head=new T.Mesh(new T.SphereGeometry(1,18,10),new T.MeshBasicMaterial({toneMapped:false}));
  head.name='scooter-headlamp';
  head.scale.set(.148,.128,.055);head.position.set(0,1.662,.258);
  steering.add(head);
  const tail=new T.Mesh(new RoundedBoxGeometry(.389,.105,.04,2,.02),new T.MeshBasicMaterial({toneMapped:false}));
  tail.name='scooter-brake-light';tail.position.set(0,.855,-1.192);
  group.add(tail);
  const plate=campusPlate();
  group.add(plate);
  let disposed=false;
  function update(distanceDelta:number,steer:number,braking:boolean,night:number){
    if(disposed)return;
    steering.rotation.y=-.23*T.MathUtils.clamp(steer,-1,1);
    if(!reducedMotion)front.rotation.x=rear.rotation.x=(rear.rotation.x+distanceDelta/radius)%(2*pi);
    const dark=T.MathUtils.clamp(night,0,1);
    head.material.color.setRGB(.72+dark*.28,.79+dark*.18,.75+dark*.13);
    tail.material.color.setRGB(braking?1:.51+dark*.21,braking?.12:.008,braking?.031:.014);
  }
  update(0,0,false,0);
  return {group,update,setView(firstPerson:boolean){
    if(disposed)return;
    // 第一人称骑车：整流罩 / 仪表 / 后视镜 / 大灯外壳离相机太近，会占掉小半屏甚至被近裁剪面切开，隐藏它们；
    // 车把、把套与手部保留（与步行第一人称「看到自己双手」一致）。
    cowlMesh.visible=!firstPerson;
    head.visible=!firstPerson;
  },dispose(){
    if(disposed)return;
    disposed=true;
    group.removeFromParent();
    const geometries=new Set<T.BufferGeometry>(), materials=new Set<T.Material>();
    group.traverse(node=>{
      if(node instanceof T.Mesh){geometries.add(node.geometry);materials.add(node.material);}
    });
    plate.material.map?.dispose();
    geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());
    group.clear();
  }};
}
