import * as T from 'three';

/**
 * 骨骼无关的「软体姿态」顶点变形：给静态单网格猫咪模型（无骨骼/无 morph）
 * 注入柔和的弯曲能力——低头吃饭、歪头蹭手、甩尾、抖耳、挤压拉伸都按顶点权重
 * 在顶点着色器里完成，网格与贴图保持原样。
 *
 * 坐标说明：以下权重与枢轴都写在「源模型空间」里（GLB 原始朝向：面向 -X，
 * 身高 2.2，脚底 y=0，尾巴在 z<0 一侧）。所有参数由 JS 侧按时间曲线算好传入。
 */

export type CatPoseUniforms = {
  uCatTime: T.IUniform<number>;
  /** 头部：x=俯仰(低头为正)，y=侧倾(朝 +Z)，z=转头(朝 +Z) */
  uCatHead: T.IUniform<T.Vector3>;
  /** 头部整体位移（源模型空间，向前为 -X） */
  uCatHeadShift: T.IUniform<T.Vector3>;
  /** 全身前倾（绕后爪俯仰，正=向 -X 低头） */
  uCatBody: T.IUniform<number>;
  /** 全身侧倾（绕 X 轴，正=倒向 +Z） */
  uCatRoll: T.IUniform<number>;
  /** 整体挤压系数（y 方向缩放，xz 近似体积守恒） */
  uCatSquash: T.IUniform<number>;
  /** 整体上下位移（小跳） */
  uCatHop: T.IUniform<number>;
  /** 尾巴摆动角（弧度，按离尾根的远近加权） */
  uCatTail: T.IUniform<number>;
  /** 耳朵前后摆角（负=向后压，放松时为正） */
  uCatEar: T.IUniform<number>;
  /** 呼噜 / 开心时的轻微抖动强度 0..1 */
  uCatPurr: T.IUniform<number>;
};

export function createCatPoseUniforms(): CatPoseUniforms {
  return {
    uCatTime: { value: 0 },
    uCatHead: { value: new T.Vector3() },
    uCatHeadShift: { value: new T.Vector3() },
    uCatBody: { value: 0 },
    uCatRoll: { value: 0 },
    uCatSquash: { value: 1 },
    uCatHop: { value: 0 },
    uCatTail: { value: 0 },
    uCatEar: { value: 0 },
    uCatPurr: { value: 0 },
  };
}

const POSE_GLSL = /* glsl */`
uniform float uCatTime;
uniform vec3 uCatHead;
uniform vec3 uCatHeadShift;
uniform float uCatBody;
uniform float uCatRoll;
uniform float uCatSquash;
uniform float uCatHop;
uniform float uCatTail;
uniform float uCatEar;
uniform float uCatPurr;

mat3 catRotX(float a){ float c=cos(a),s=sin(a); return mat3(1.,0.,0., 0.,c,s, 0.,-s,c); }
mat3 catRotY(float a){ float c=cos(a),s=sin(a); return mat3(c,0.,-s, 0.,1.,0., s,0.,c); }
mat3 catRotZ(float a){ float c=cos(a),s=sin(a); return mat3(c,s,0., -s,c,0., 0.,0.,1.); }

// 返回法线应乘的旋转矩阵，pos 输出变形后的顶点位置
mat3 catPose(vec3 p, out vec3 pos){
  vec3 q = p;
  mat3 R = mat3(1.0);

  // 1) 头颈：柔软的脖子—头部弯曲（y 1.00→1.28 为过渡带）
  float wh = smoothstep(1.00, 1.28, p.y);
  if (wh > 0.0005) {
    vec3 P = vec3(0.08, 1.00, -0.03);
    mat3 Rh = catRotY(uCatHead.z * wh) * catRotZ(uCatHead.x * wh) * catRotX(uCatHead.y * wh);
    q = P + Rh * (q - P) + uCatHeadShift * wh;
    R = Rh * R;
  }

  // 2) 尾巴：绕尾根竖轴左右甩，越靠尾尖幅度越大
  float wt = (1.0 - smoothstep(-0.52, -0.42, p.z)) * (1.0 - smoothstep(0.86, 0.98, p.y));
  if (wt > 0.0005 && abs(uCatTail) > 0.0005) {
    float along = clamp((0.46 - p.x) / 0.56, 0.0, 1.0);
    vec3 B = vec3(0.46, 0.0, -0.50);
    mat3 Rt = catRotY(uCatTail * wt * (0.30 + 0.70 * along));
    q = B + Rt * (q - B);
    R = Rt * R;
  }

  // 3) 耳朵：头顶两耳的轻抖（前后摆）
  float we = smoothstep(1.96, 2.14, p.y);
  if (we > 0.0005 && abs(uCatEar) > 0.0005) {
    float side = p.z < -0.02 ? -1.0 : 1.0;
    vec3 Pe = vec3(-0.04, 1.98, side * 0.28);
    mat3 Re = catRotZ(uCatEar * we);
    q = Pe + Re * (q - Pe);
    R = Re * R;
  }

  // 4) 全身前倾（绕后爪）
  if (abs(uCatBody) > 0.0005) {
    vec3 Pb = vec3(0.50, 0.0, -0.02);
    mat3 Rb = catRotZ(uCatBody);
    q = Pb + Rb * (q - Pb);
    R = Rb * R;
  }

  // 5) 全身侧倾（绕地面中心的前后轴）
  if (abs(uCatRoll) > 0.0005) {
    vec3 Pc = vec3(0.14, 0.0, -0.02);
    mat3 Rc = catRotX(uCatRoll);
    q = Pc + Rc * (q - Pc);
    R = Rc * R;
  }

  // 6) 挤压拉伸（体积近似守恒，脚底贴住地面）
  float sy = max(uCatSquash, 0.2);
  float sxz = inversesqrt(sy);
  vec3 Ps = vec3(0.16, 0.0, -0.02);
  q = Ps + vec3((q.x - Ps.x) * sxz, (q.y - Ps.y) * sy, (q.z - Ps.z) * sxz);
  R = mat3(sxz,0.,0., 0.,sy,0., 0.,0.,sxz) * R;

  // 7) 整体小跳 + 呼噜微颤
  q.y += uCatHop;
  float up = smoothstep(0.05, 0.85, p.y);
  q.y += uCatPurr * sin(uCatTime * 58.0) * 0.004 * up;
  q.z += uCatPurr * sin(uCatTime * 43.0) * 0.003 * up;

  pos = q;
  return R;
}
`;

const NORMAL_HOOK = `#include <beginnormal_vertex>
  vec3 catNPos;
  mat3 catNRot = catPose(position, catNPos);
  objectNormal = normalize(catNRot * objectNormal);`;

const POSITION_HOOK = `#include <begin_vertex>
  vec3 catDPos;
  catPose(position, catDPos);
  transformed = catDPos;`;

/** 把姿态变形注入到材质（含阴影深度材质）。同一组 uniforms 可被多个材质共享。 */
export function applyCatPose(material: T.Material, uniforms: CatPoseUniforms, key = 'campus-cat-pose-v1') {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + POSE_GLSL)
      .replace('#include <beginnormal_vertex>', NORMAL_HOOK)
      .replace('#include <begin_vertex>', POSITION_HOOK);
  };
  material.customProgramCacheKey = () => key;
  return material;
}

export function createCatDepthMaterial(source: T.Material, uniforms: CatPoseUniforms) {
  const depth = new T.MeshDepthMaterial({
    depthPacking: T.RGBADepthPacking,
    side: source.side,
    alphaTest: (source as T.MeshStandardMaterial).alphaTest ?? 0,
  });
  applyCatPose(depth, uniforms, 'campus-cat-pose-depth-v1');
  return depth;
}
