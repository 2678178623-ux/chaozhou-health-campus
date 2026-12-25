import * as THREE from 'three';
import { mediaUrl } from './media';
import { normalizeHour, type EnvironmentState } from './environment';

export function skyVisibility(state: EnvironmentState) {
  if (state.weather === 'rain') return { glow: 0, stars: 0 };
  const hour = normalizeHour(state.hour);
  const smooth = THREE.MathUtils.smoothstep;
  return {
    glow: smooth(hour, 16, 18) * (1 - smooth(hour, 18.5, 20)) * (state.weather === 'snow' ? .58 : 1),
    stars: state.weather === 'snow' ? 0 : (hour < 12 ? 1 - smooth(hour, 5, 7) : smooth(hour, 18.75, 20.5)),
  };
}

/** The ridgeline is a narrow crop of the supplied hillside photograph.
 * Its colour follows the lighting, and it fades out in the high table view. */
export function createSkyEffects(reducedMotion: boolean) {
  const group = new THREE.Group();
  group.name = 'campus-sky';
  const geometry = new THREE.PlaneGeometry(2, 2);
  const available = { value: 0 };
  const mountain = typeof Image === 'undefined' ? null : new THREE.TextureLoader().load(
    mediaUrl('/media/ridgeline.webp'), () => { available.value = 1; },
  );
  if (mountain) mountain.wrapS = THREE.MirroredRepeatWrapping;
  const material = new THREE.ShaderMaterial({
    uniforms: { elapsed: { value: 0 }, aspect: { value: 1 }, glow: { value: 0 }, stars: { value: 0 },
      sight: { value: new THREE.Matrix4() }, viewport: { value: new THREE.Vector4(0,0,1,1) },
      haze: { value: 0 }, frost: { value: 0 }, horizon: { value: 0 }, dusk: { value: 0 },
      mountain: { value: mountain }, available, altitude: { value: 0 } },
    vertexShader: `varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform float elapsed, aspect, glow, stars, horizon, haze, frost, dusk;
      uniform mat4 sight;
      uniform vec4 viewport;
      uniform float available, altitude;
      uniform sampler2D mountain;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 a = floor(p), t = fract(p);
        t *= t * (3. - 2. * t);
        return mix(mix(hash(a),hash(a+vec2(1,0)),t.x),mix(hash(a+vec2(0,1)),hash(a+1.),t.x),t.y);
      }
      float hills(vec2 p) {
        return noise(p)*.56 + noise(2.1*p)*.25 + noise(6.*p)*.13 + noise(18.*p)*.06;
      }
      void main() {
        vec2 grid = vUv * vec2(aspect, 1.0) * 42.0;
        vec2 cell = floor(grid);
        float seed = hash(cell);
        vec2 center = vec2(hash(cell + 17.0), hash(cell + 43.0)) * .7 + .15;
        float radius = mix(.025, .075, hash(cell + 9.0));
        float dotLight = 1.0 - smoothstep(radius * .25, radius, length(fract(grid) - center));
        float twinkle = .78 + .22 * sin(elapsed * .65 + seed * 51.0);
        float sparkle = dotLight * step(.91, seed) * twinkle * stars;
        vec2 delta = (vUv - vec2(.16, .83)) * vec2(aspect, 1.0);
        float halo = exp(-dot(delta, delta) * 3.6) * glow;
        float core = exp(-dot(delta, delta) * 95.0) * glow;
        vec3 color = mix(vec3(1.0, .52, .22), vec3(.8, .89, 1.0), step(.01, sparkle));
        float shine = clamp(halo * .38 + core * .36 + sparkle * .9, 0.0, .95);
        vec2 ndc = (vUv - viewport.xy) / viewport.zw * 2. - 1.;
        vec3 ray = normalize((sight * vec4(ndc, 1., 1.)).xyz);
        vec2 bearing = normalize(ray.xz + vec2(.00001));
        vec3 blue = mix(vec3(.84,.9,.92), vec3(.28,.59,.84), smoothstep(.01,.5,ray.y));
        float cloud = hills(bearing*vec2(3.,4.) + vec2(ray.y*5., ray.y*11.));
        blue = mix(blue, vec3(.96,.962,.94), smoothstep(.52,.8,cloud)*.66);
        vec3 evening = mix(vec3(1.,.77,.6),vec3(.33,.42,.62), smoothstep(.005,.47,ray.y));
        blue = mix(blue,evening,glow);
        blue = mix(blue,vec3(.65,.72,.78), haze*.88);
        blue = mix(blue,vec3(.053,.105,.196)+max(0.,.24-ray.y)*.4, dusk);
        vec3 winter = mix(vec3(.81,.89,.94), vec3(.14,.23,.36), dusk);
        blue = mix(blue, winter + (cloud - .5)*.11, frost * .55);
        float elevation = ray.y + altitude * .00082;
        float farLine = .01 + hills(bearing * 3.1) * .097;
        float u = atan(bearing.x,bearing.y)/3.14159265 + .92;
        float v = .246 + elevation * 1.79;
        // Extend the photographed treeline downwards with layered canopy
        // noise. Reusing the narrow image strip would stretch roads and pylons.
        vec2 slope = bearing * (5. + v * 2.7);
        float canopy = noise(slope * 6.) * .42 + noise(slope * 27.) * .31
                     + noise(slope * 91.) * .19 + noise(slope * 247.) * .08;
        vec3 forest = mix(vec3(.078,.14,.107),vec3(.31,.375,.214),smoothstep(.22,.83,canopy));
        vec3 distant = mix(forest, texture2D(mountain,vec2(u, v)).rgb, smoothstep(.025,.135,v));
        float skyMask = smoothstep(.37,.62,distant.b);
        vec3 terrain = mix(distant*vec3(1.04,1.21,1.09), blue, .1+.24*smoothstep(.01,.34,v)+.4*haze);
        terrain = mix(terrain, vec3(.055,.132,.19), dusk*.88);
        terrain = mix(terrain, terrain*vec3(.93,.72,.76), glow);
        terrain = mix(terrain, winter, frost * (.32 + .25 * canopy));
        vec3 ridge = mix(terrain, blue, max(skyMask,smoothstep(.51,.88,v)));
        ridge = mix(ridge,blue,1.-available);
        float opacity = mix(shine,1.,horizon);
        vec3 background = mix(color,ridge,horizon / max(.001,opacity));
        gl_FragColor = vec4(mix(background, color, shine * smoothstep(farLine,farLine+.04,elevation)), opacity);
      }`,
    transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
  });
  const sky = new THREE.Mesh(geometry, material);
  sky.name = 'campus-sky-field';
  sky.frustumCulled = false;
  sky.renderOrder = -10000;
  sky.raycast = () => {};
  group.add(sky);
  let disposed = false;
  return {
    group,
    setEnvironment(state: EnvironmentState) {
      if (disposed) return;
      const visible = skyVisibility(state);
      material.uniforms.glow.value = visible.glow;
      material.uniforms.stars.value = visible.stars;
      material.uniforms.haze.value = Number(state.weather === 'rain');
      material.uniforms.frost.value = Number(state.weather === 'snow');
      material.uniforms.dusk.value = skyVisibility({ hour: state.hour, weather: 'clear' }).stars;
    },
    update(elapsed: number, width: number, height: number, camera?: THREE.PerspectiveCamera,
      frame?: { left: number; bottom: number; width: number; height: number }) {
      if (disposed) return;
      if (camera && frame) {
        material.uniforms.horizon.value = 1 - THREE.MathUtils.smoothstep(camera.position.y, 76, 298);
        material.uniforms.altitude.value = Math.max(0, camera.position.y);
        material.uniforms.viewport.value.set(frame.left / width, 1 - frame.bottom / height, frame.width / width, frame.height / height);
        material.uniforms.sight.value.makeRotationFromQuaternion(camera.quaternion).multiply(camera.projectionMatrixInverse);
      }
      sky.visible = material.uniforms.horizon.value > 0 || material.uniforms.glow.value > 0 || material.uniforms.stars.value > 0;
      material.uniforms.aspect.value = width / Math.max(1, height);
      if (!reducedMotion) material.uniforms.elapsed.value = elapsed;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      mountain?.dispose();
      geometry.dispose(); material.dispose(); group.clear();
    },
  };
}
