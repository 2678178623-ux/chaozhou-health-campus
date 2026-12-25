import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createCatModel, type CatLook } from './cat-model';
import { applyCatPose, createCatDepthMaterial, createCatPoseUniforms, type CatPoseUniforms } from './cat-pose';
import hanJun from './assets/cats/han-jun.glb?url';
import daiDai from './assets/cats/dai-dai.glb?url';
import xiaoJu from './assets/cats/xiao-ju.glb?url';
import huangWeiBai from './assets/cats/huang-wei-bai.glb?url';
import xiaoSongShu from './assets/cats/xiao-song-shu.glb?url';

const sources:Record<string,string>={
  'han-jun':hanJun,
  'dai-dai':daiDai,
  'xiao-ju':xiaoJu,
  'huang-wei-bai':huangWeiBai,
  'xiao-song-shu':xiaoSongShu,
};
export const providedCatAssetIds=Object.freeze(Object.keys(sources));

/** 喂食动效总时长（秒），与漫游界面进度条时长保持一致。 */
export const CAT_FEED_DURATION=2.4;
/** 抚摸动效总时长（秒）。 */
export const CAT_PET_DURATION=1.65;

const templates=new Map<string,Promise<T.Group|null>>();
function loadTemplate(id:string){
  if(!sources[id]||import.meta.env.MODE==='test')return undefined;
  let task=templates.get(id);
  if(!task){
    task=new GLTFLoader().loadAsync(sources[id]).then(gltf=>{
      const root=gltf.scene;
      root.updateMatrixWorld(true);
      return root;
    }).catch(error=>{
      console.warn(`校园猫咪模型载入失败：${id}`,error);
      return null;
    });
    templates.set(id,task);
  }
  return task;
}

const clamp=T.MathUtils.clamp;
const smooth=(a:number,b:number,v:number)=>{
  const t=clamp((v-a)/(b-a),0,1);
  return t*t*(3-2*t);
};

/** 低头进食的程度 0..1（给程序模型与肢体权重共用）：嗅闻 → 埋头 → 抬头。 */
export function catFeedBend(elapsed:number){
  const e=clamp(elapsed,0,CAT_FEED_DURATION);
  const sniff=smooth(0,.16,e)*.34*(1-smooth(.42,.62,e));
  const dive=smooth(.46,.72,e)*(1-smooth(1.70,1.96,e));
  return clamp(sniff+dive,0,1);
}

/** 根据喂食/抚摸进度计算姿态参数，GLB 猫咪把这些数字交给顶点着色器做软体变形。 */
function computePose(
  u:CatPoseUniforms,
  time:number,
  state:{walking:number;crouching:number;feeding:number;feedingElapsed:number;petting:number;pettingElapsed:number;leanX:number;leanZ:number;
    treating:number;treatingElapsed:number;treatX:number;treatZ:number},
  reduced:boolean,
){
  const {walking,crouching,feeding,feedingElapsed,petting,pettingElapsed,leanX,leanZ,treating,treatingElapsed,treatX,treatZ}=state;
  const m=reduced?.4:1;

  let headPitch=0,headRoll=0,headYaw=0;
  let hx=0,hy=0,hz=0;
  let body=0,roll=0,squash=1,hop=0,tail=0,ear=0,purr=0;

  /* ---------- 基础：呼吸 / 待机小动作 ---------- */
  const busy=Math.max(feeding>0?1:0,petting>0?1:0,treating>0?1:0);
  const idle=(1-busy)*m;
  squash+=.010*Math.sin(time*1.85)*idle;
  headPitch+=.018*Math.sin(time*.62+.4)*idle;
  headYaw+=.032*Math.sin(time*.41)*idle;
  tail+=(.10*Math.sin(time*1.35)+.032*Math.sin(time*2.3))*idle;
  ear+=-.16*Math.pow(Math.max(0,Math.sin(time*.83+1.7)),28)*idle;

  /* ---------- 行走：小碎步的摇摆 ---------- */
  const walk=clamp(walking*(1-busy),0,1);
  if(walk>.001){
    const ph=time*5.6;
    hop+=.030*Math.abs(Math.sin(ph))*walk*m;
    roll+=.062*Math.sin(ph)*walk*m;
    body+=.055*Math.sin(ph*2+.5)*walk*m;
    headPitch+=.05*Math.sin(ph*2+1.1)*walk*m;
    headYaw+=.03*Math.sin(ph+2.2)*walk*m;
    tail+=.20*Math.sin(ph*.8)*walk*m;
  }

  /* ---------- 潜伏扑击前的压低 ---------- */
  if(crouching>.001){
    const c=crouching;
    squash*=1-.13*c;
    headPitch+=.10*c;
    hop-=.015*c;
    tail+=.12*Math.sin(time*7.5)*c;
  }

  /* ---------- 喂食：嗅闻 → 埋头大口吃 → 舔嘴抬头 → 开心蹦跳 ---------- */
  if(feeding>0){
    const e=clamp(feedingElapsed,0,CAT_FEED_DURATION);

    // 0 ~ 0.5s 嗅闻：头微低，鼻子快速轻点
    const sniff=smooth(0,.15,e)*(1-smooth(.42,.6,e));
    headPitch+=sniff*(.24+.05*Math.sin(e*30)*m);
    hx+=sniff*-.04; hy+=sniff*-.02;
    body+=sniff*.035;
    ear+=sniff*-.06;

    // 0.46 ~ 0.72 低头凑近碗；0.7 ~ 1.72 咀嚼；1.70 ~ 1.98 抬头
    // 除了低头，还配合整只猫轻微下蹲（挤压）与前探，让鼻尖真正贴到碗里的猫粮
    const dive=smooth(.46,.72,e)*(1-smooth(1.70,.98+1.0,e));
    const chew=smooth(.70,.82,e)*(1-smooth(1.60,1.76,e));
    const munch=Math.sin((e-.70)*Math.PI*2*4.4);
    const bend=dive*(.98+.10*munch*chew);
    headPitch+=bend;
    hx+=dive*-.20; hy+=dive*-.15; hz+=dive*-.05+.024*munch*chew*dive;
    headRoll+=dive*(.04*Math.sin((e-.70)*Math.PI*2*2.2)*chew);
    body+=dive*.105+.024*munch*chew*dive;
    squash*=1-dive*.085+.018*munch*chew*dive;
    roll+=dive*.018*Math.sin(e*8)*chew;
    tail+=.20*Math.sin(e*5.2)*dive;
    ear+=-.12*dive;

    // 1.72 ~ 2.02 抬头舔嘴（左右摇头晃脑）
    const lift=smooth(1.70,1.92,e)*(1-smooth(2.04,2.18,e));
    const lick=smooth(1.74,1.82,e)*(1-smooth(1.96,2.06,e));
    headRoll+=lick*.16*Math.sin((e-1.74)*Math.PI*2*5*m);
    headPitch+=lift*-.10;
    hz+=lick*.03*Math.sin((e-1.74)*Math.PI*2*5+1.2)*m;

    // 1.96 ~ 2.4 心满意足的小蹦跳 + 尾巴快甩
    const happy=smooth(1.94,2.08,e);
    const fade=1-smooth(2.24,2.4,e);
    const bounce=Math.abs(Math.sin((e-1.98)*Math.PI*2.2));
    hop+=happy*.05*bounce*fade*m;
    squash*=1+happy*(.03-.055*bounce)*fade;
    tail+=happy*.34*Math.sin(e*17)*m;
    roll+=happy*.05*Math.sin(e*11)*fade*m;
    headRoll+=happy*.07*Math.sin(e*10)*fade*m;
    ear+=happy*-.08;
    purr+=happy*.6*m;
  }

  /* ---------- 抚摸：整只猫歪向手掌、往手里蹭、呼噜、尾巴大幅摇摆 ---------- */
  if(petting>0){
    const p=clamp(pettingElapsed,0,CAT_PET_DURATION);
    const env=smooth(0,.22,p)*(1-smooth(1.36,CAT_PET_DURATION,p));
    const hold=smooth(.12,.3,p)*(1-smooth(1.42,1.64,p));
    roll+=env*(.19*leanX+.04*Math.sin(p*6.4)*m);
    body+=env*(.12*leanZ+.022*Math.sin(p*3.4)*m);
    squash*=1-env*(.065+.02*Math.sin(p*7.2)*m);
    hop+=env*.014*Math.abs(Math.sin(p*Math.PI*2*2.6))*m;
    headPitch+=env*(.17*leanZ+.075*Math.sin(p*3.4+.6)*m);
    headRoll+=env*(.30*leanX+.12*Math.sin(p*6.4+.4)*m);
    headYaw+=env*.16*leanX;
    hx+=hold*-.035*leanZ; hy+=hold*-.02; hz+=hold*.034*leanX;
    tail+=env*.50*Math.sin(p*Math.PI*2*2.4)*m;
    ear+=env*(-.08+.06*Math.sin(p*9)*m);
    purr+=env*m;
  }

  /* ---------- 猫条：仰头凑向递来的猫条，眯眼舔食，尾巴开心地甩动 ---------- */
  if(treating>0){
    const t=clamp(treatingElapsed,0,CAT_FEED_DURATION*4);
    const env=treating;
    const lick=Math.sin(t*Math.PI*2*3.1);
    const nibble=Math.sin(t*Math.PI*2*6.2);
    headPitch+=env*(.29+.045*nibble+.05*treatZ)*m;
    headRoll+=env*(.15*treatX+.075*lick)*m;
    headYaw+=env*.13*treatX*m;
    hx+=env*(-.024*treatX)*m; hy+=env*(.022+.007*lick)*m; hz+=env*(.04*treatZ)*m;
    body+=env*(.075*treatZ+.018*Math.sin(t*3.2))*m;
    roll+=env*(.06*treatX+.03*lick)*m;
    squash*=1+env*(.022+.012*lick)*m;
    hop+=env*.011*Math.abs(Math.sin(t*Math.PI*2*1.9))*m;
    tail+=env*.42*Math.sin(t*Math.PI*2*2.35)*m;
    ear+=env*(-.08+.05*Math.sin(t*7.4)*m);
    purr+=env*.95*m;
  }

  u.uCatTime.value=time;
  u.uCatHead.value.set(headPitch,headRoll,headYaw);
  u.uCatHeadShift.value.set(hx,hy,hz);
  u.uCatBody.value=body;
  u.uCatRoll.value=roll;
  u.uCatSquash.value=squash;
  u.uCatHop.value=hop;
  u.uCatTail.value=tail;
  u.uCatEar.value=ear;
  u.uCatPurr.value=purr;
}

/** Use the supplied 3D model when available and keep the procedural equivalent as a failure fallback. */
export function createCatAppearance(id:string,look:CatLook){
  const fallback=createCatModel(look);
  const group=fallback.group;
  const task=loadTemplate(id);
  let loaded=false,disposed=false;
  let walking=0,crouching=0,feeding=0,feedingElapsed=0,petting=0,pettingElapsed=0,leanX=0,leanZ=1;
  let treating=0,treatingElapsed=0,treatX=0,treatZ=1;
  let assetRoot:T.Group|undefined;
  let poseUniforms:CatPoseUniforms|undefined;
  let poseOwned:T.Material[]=[];
  task?.then(template=>{
    if(!template||disposed)return;
    const source=template.clone(true);
    source.updateMatrixWorld(true);
    const bounds=new T.Box3().setFromObject(source);
    const height=bounds.max.y-bounds.min.y;
    const largestWidth=Math.max(bounds.max.x-bounds.min.x,bounds.max.z-bounds.min.z);
    if(!Number.isFinite(height)||height<.05||height>20||largestWidth<.05){
      source.clear();
      console.warn(`校园猫咪模型尺寸无效，保留程序模型：${id}`);
      return;
    }
    // The cat asset's vertical axis is Y. Normalize its ground contact and
    // height so user-provided models fit the same campus scale as the roster.
    const unit=1.08/height;
    const centerX=(bounds.min.x+bounds.max.x)/2;
    const centerZ=(bounds.min.z+bounds.max.z)/2;
    // The supplied AI models face along local -X. Turn that direction toward
    // the campus scene's established +Z-forward cat orientation.
    source.rotation.y=Math.PI/2;
    source.scale.setScalar(unit);
    const baseY=-bounds.min.y*unit;
    const poseRoot=new T.Group();
    poseRoot.name='user-model-pose-'+id;
    // 姿态变形全部在顶点着色器里完成（见 cat-pose.ts），这里只负责把模型
    // 摆正、缩放到与名录一致的体型；poseRoot 保持静止作为变形支点。
    const pivotY=.48;
    const pivotZ=.04;
    poseRoot.position.set(0,pivotY,pivotZ);
    source.position.set(-centerZ*unit,baseY-pivotY,centerX*unit-pivotZ);

    // 每个实例独享一套 uniforms 与克隆材质，四只猫可以同时做不同的动作。
    const uniforms=createCatPoseUniforms();
    poseUniforms=uniforms;
    const cloned=new Map<T.Material,T.Material>();
    const depthCache=new Map<T.Material,T.Material>();
    const makePose=(material:T.Material)=>{
      let posed=cloned.get(material);
      if(posed)return posed;
      posed=material.clone();
      applyCatPose(posed,uniforms);
      poseOwned.push(posed);
      cloned.set(material,posed);
      return posed;
    };
    const makeDepth=(material:T.Material)=>{
      let depth=depthCache.get(material);
      if(depth)return depth;
      depth=createCatDepthMaterial(material,uniforms);
      poseOwned.push(depth);
      depthCache.set(material,depth);
      return depth;
    };
    source.traverse(node=>{
      node.frustumCulled=false;
      if(node instanceof T.Mesh){
        node.castShadow=true;
        node.receiveShadow=true;
        if(Array.isArray(node.material)){
          const originals=node.material;
          node.material=originals.map(makePose);
          node.customDepthMaterial=makeDepth(originals[0]!);
        }else if(node.material){
          node.customDepthMaterial=makeDepth(node.material);
          node.material=makePose(node.material);
        }
      }
    });
    for(const child of [...group.children]){
      group.remove(child);
      child.traverse(node=>{
        if(!(node instanceof T.Mesh))return;
        node.geometry.dispose();
        if(Array.isArray(node.material))node.material.forEach(material=>material.dispose());
        else node.material.dispose();
      });
    }
    // Release the procedural fallback while the instance group is still empty
    // so its cleanup cannot touch the shared GLB geometry we are about to add.
    fallback.dispose();
    poseRoot.add(source);
    group.add(poseRoot);
    source.name='user-model-'+id;
    poseRoot.userData.restY=pivotY;
    poseRoot.userData.restZ=pivotZ;
    assetRoot=poseRoot;
    loaded=true;
  });
  return {
    group,
    update(time:number,reduced:boolean){
      if(!loaded||!poseUniforms){fallback.update(time,reduced);return;}
      if(!assetRoot)return;
      computePose(poseUniforms,time,{walking,crouching,feeding,feedingElapsed,petting,pettingElapsed,leanX,leanZ,
        treating,treatingElapsed,treatX,treatZ},reduced);
    },
    setWalking(amount:number){walking=clamp(amount,0,1);fallback.setWalking(amount);},
    setCrouching(amount:number){crouching=clamp(amount,0,1);fallback.setCrouching(crouching);},
    setFeeding(amount:number,elapsed=0){
      feeding=clamp(amount,0,1);
      feedingElapsed=feeding>0?elapsed:0;
      fallback.setFeeding(feeding,feedingElapsed);
    },
    setPetting(amount:number,elapsed=0,dirX=0,dirZ=1){
      petting=clamp(amount,0,1);
      pettingElapsed=petting>0?elapsed:0;
      const len=Math.hypot(dirX,dirZ)||1;
      leanX=dirX/len; leanZ=dirZ/len;
      fallback.setPetting(petting,pettingElapsed,leanX,leanZ);
    },
    setTreating(amount:number,elapsed=0,dirX=0,dirZ=1){
      treating=clamp(amount,0,1);
      treatingElapsed=treating>0?elapsed:0;
      const len=Math.hypot(dirX,dirZ)||1;
      treatX=dirX/len; treatZ=dirZ/len;
      fallback.setTreating(treating,treatingElapsed,treatX,treatZ);
    },
    dispose(){
      disposed=true;
      if(assetRoot){
        group.remove(assetRoot);
      }
      for(const material of poseOwned)material.dispose();
      poseOwned=[];
      poseUniforms=undefined;
      fallback.dispose();
      group.clear();
    },
    get loaded(){return loaded;},
  };
}
