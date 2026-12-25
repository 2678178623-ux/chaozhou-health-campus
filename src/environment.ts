import * as THREE from 'three';

export interface EnvironmentState {
  hour: number;
  weather: 'clear' | 'rain' | 'snow';
}

export type ScenePeriod = 'day' | 'sunset' | 'night';

export function normalizeHour(hour: number) {
  return Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 12;
}

export function timeOfDay(hour: number): ScenePeriod {
  const current = normalizeHour(hour);
  if (current >= 17 && current < 20) return 'sunset';
  return current >= 6 && current < 20 ? 'day' : 'night';
}

export function formatCampusTime(hour: number) {
  if (hour === 24) return '24:00';
  const minutes = Math.round(normalizeHour(hour) * 60) % 1440;
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

interface SolarFrame {
  hour: number;
  sky: string;
  ground: string;
  fog: string;
  sun: string;
  skyTop: string;
  skyBottom: string;
  ambient: number;
  sunlight: number;
  exposure: number;
  lampStrength: number;
  sunPosition: [number, number, number];
}

const night = {
  sky: '#829fd0', ground: '#183047', fog: '#13263f', sun: '#9bbdff',
  skyTop: '#162d4b', skyBottom: '#09172a', ambient: 0.8, sunlight: 0.85,
  exposure: 1.07, lampStrength: 1, sunPosition: [200, 750, 450] as [number, number, number],
};
const day = {
  sky: '#deeaff', ground: '#b7b5a7', fog: '#dfe8e8', sun: '#fff2da',
  skyTop: '#d7e7f0', skyBottom: '#f1f0e5', ambient: 1.91, sunlight: 3.15,
  exposure: 1.02, lampStrength: 0, sunPosition: [-450, 750, 450] as [number, number, number],
};
const solarFrames: SolarFrame[] = [
  { hour: 0, ...night },
  { hour: 5, ...night },
  { hour: 6, sky: '#e8b4a1', ground: '#73657a', fog: '#c99e98', sun: '#ffb06c',
    skyTop: '#8e8aa8', skyBottom: '#f0c3a8', ambient: 1.05, sunlight: 1.8,
    exposure: 1.05, lampStrength: 0.65, sunPosition: [820, 180, 240] },
  { hour: 8, ...day, sunPosition: [650, 600, 420] },
  { hour: 12, ...day },
  { hour: 16, ...day, sun: '#ffe0a6', sunlight: 2.85, sunPosition: [-650, 480, 340] },
  { hour: 18, sky: '#f2bc9d', ground: '#8f6a6f', fog: '#c79382', sun: '#ff9c45',
    skyTop: '#af8c9e', skyBottom: '#f3c59f', ambient: 1.25, sunlight: 2.6,
    exposure: 1.03, lampStrength: 0.25, sunPosition: [-850, 190, 240] },
  { hour: 19, sky: '#baa0be', ground: '#534965', fog: '#7e718c', sun: '#ffa57c',
    skyTop: '#575d85', skyBottom: '#bc9097', ambient: 0.88, sunlight: 1.25,
    exposure: 1.07, lampStrength: 0.7, sunPosition: [-830, 100, 210] },
  { hour: 20, ...night },
  { hour: 24, ...night },
];

/** Visual time of day rather than an astronomical/location simulation. */
export function environmentPalette(state: EnvironmentState, mobile = false) {
  const hour = normalizeHour(state.hour);
  const rightIndex = solarFrames.findIndex(frame => frame.hour > hour);
  const left = solarFrames[Math.max(0, rightIndex - 1)], right = solarFrames[rightIndex];
  const blend = THREE.MathUtils.smoothstep(hour, left.hour, right.hour);
  const mix = (a: number, b: number) => THREE.MathUtils.lerp(a, b, blend);
  const color = (a: string, b: string) => new THREE.Color(a).lerp(new THREE.Color(b), blend);
  const lampStrength = mix(left.lampStrength, right.lampStrength);
  const rain = state.weather === 'rain';
  const snow = state.weather === 'snow';
  const overcast = rain ? 0.6 * (1 - lampStrength * 0.72) : 0;
  const sky = color(left.sky, right.sky).lerp(new THREE.Color('#a3b7c7'), overcast);
  const ground = color(left.ground, right.ground).lerp(new THREE.Color('#6e8491'), overcast * 0.65);
  const fog = color(left.fog, right.fog).lerp(new THREE.Color('#99adbc'), overcast);
  const sun = color(left.sun, right.sun).lerp(new THREE.Color('#ceddeb'), rain ? 0.46 : 0);
  const skyTop = color(left.skyTop, right.skyTop).lerp(new THREE.Color('#94a7bb'), overcast * 0.6);
  const skyBottom = color(left.skyBottom, right.skyBottom).lerp(new THREE.Color('#a5b6c2'), overcast);
  if (snow) {
    // The snow reflects the sky into the shadows. Preserve amber sunset light
    // and use a separate night tint so the pale fog never lights up the night.
    const winter = (noon: string, midnight: string) => new THREE.Color(noon).lerp(new THREE.Color(midnight), lampStrength);
    sky.lerp(winter('#d5e8ff', '#94bceb'), .58);
    ground.lerp(winter('#bcd1df', '#42648a'), .56);
    fog.lerp(winter('#d4e5ef', '#28476b'), .69);
    sun.lerp(winter('#e6f5ff', '#aacfff'), .32);
    skyTop.lerp(winter('#92b4cb', '#19395c'), .65);
    skyBottom.lerp(winter('#eff7fb', '#405c7a'), .58);
  }
  return {
    sky: `#${sky.getHexString()}`, ground: `#${ground.getHexString()}`,
    fog: `#${fog.getHexString()}`, sun: `#${sun.getHexString()}`,
    skyTop: `#${skyTop.getHexString()}`, skyBottom: `#${skyBottom.getHexString()}`,
    ambient: mix(left.ambient, right.ambient) * (rain ? 0.8 : snow ? 1.05 : 1),
    sunlight: mix(left.sunlight, right.sunlight) * (rain ? THREE.MathUtils.lerp(0.42, 0.75, lampStrength) : snow ? .61 : 1),
    // The portrait overview is farther away than the desktop camera.
    fogNear: rain || snow ? (mobile ? 1400 : 650) : 1800,
    fogFar: rain || snow ? (mobile ? 4300 : 2500) : 3300,
    exposure: mix(left.exposure, right.exposure), lampStrength,
    sunPosition: left.sunPosition.map((value, index) => mix(value, right.sunPosition[index])) as [number, number, number],
  };
}

/** Two world-space volumes in one draw. Wrapping them around the viewer keeps
 * flakes close both on foot and above the campus. The outer shell fades to
 * zero before wrapping, so turning and flying don't regenerate the flakes. */
function createSnow(mobile: boolean, reducedMotion: boolean, random: () => number) {
  const count = reducedMotion ? 3800 : mobile ? 10500 : 18400;
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(3 * count);
  const seeds = new Float32Array(3 * count);
  for (let i = 0; i < positions.length; i++) {
    positions[i] = random() - .5;
    seeds[i] = random();
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 3));
  const material = new THREE.ShaderMaterial({
    uniforms: { elapsed: { value: 0 }, pixelScale: { value: 1 }, night: { value: 0 } },
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute vec3 seed;
      uniform float elapsed, pixelScale;
      varying float opacity, softness;
      void main() {
        float nearLayer = step(.77, seed.x);
        float span = mix(252., 76., nearLayer);
        float swing = elapsed * (.67 + seed.z * .81) + seed.x * 62.83;
        vec3 offset = vec3(.004 * elapsed + .006 * sin(swing),
          -elapsed * (.013 + seed.y * .011), .004 * cos(.75 * swing + seed.y * 8.));
        vec3 relative = (fract(position + offset - cameraPosition/span + .5) - .5) * span;
        float range = length(relative) / span;
        vec3 point = cameraPosition + relative;
        vec4 eye = viewMatrix * vec4(point, 1.);
        gl_Position = projectionMatrix * eye;
        #include <logdepthbuf_vertex>
        float size = (.57 + .89 * seed.z) * mix(.80, 1.57, nearLayer) / max(.06, range);
        gl_PointSize = clamp(size, 1.6, 15.) * pixelScale;
        float shimmer = .88 + .12 * sin(swing * 2.1);
        opacity = (.56 + .43 * seed.y) * shimmer * smoothstep(.0, .63, point.y)
                * smoothstep(1., 3.8, -eye.z) * (1. - smoothstep(.36, .495, range));
        softness = smoothstep(5., 15., size);
      }`,
    fragmentShader: `
      #include <logdepthbuf_pars_fragment>
      uniform float night;
      varying float opacity, softness;
      void main() {
        float r = length(gl_PointCoord - .5) * 2.;
        if (r >= 1. || opacity < .005) discard;
        #include <logdepthbuf_fragment>
        float disc = 1. - smoothstep(.36, 1., r);
        float bokeh = exp(-3.6 * r * r) * .62;
        gl_FragColor = vec4(mix(vec3(1.), vec3(.88, .95, 1.), night),
          opacity * mix(disc, bokeh, softness));
      }`,
    transparent: true, depthWrite: false, toneMapped: false,
  });
  const snow = new THREE.Points(geometry, material);
  snow.name = 'falling-snow';
  snow.frustumCulled = false;
  snow.visible = false;
  snow.raycast = () => {};
  return snow;
}

/** One active GPU batch, no DOM particles or per-drop objects. */
export function createWeatherEffects(mobile: boolean, reducedMotion: boolean) {
  const group = new THREE.Group();
  group.name = 'campus-weather';
  const positions: number[] = [], ends: number[] = [];
  let seed = 93481;
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const count = reducedMotion ? 700 : mobile ? 1700 : 3300;
  for (let i = 0; i < count; i++) {
    const x = -560 + random() * 1010, y = random() * 420, z = -570 + random() * 1090;
    positions.push(x, y, z, x, y, z);
    ends.push(0, 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('segmentEnd', new THREE.Float32BufferAttribute(ends, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: { elapsed: { value: 0 }, tint: { value: new THREE.Color('#bdd6ed') }, opacity: { value: 0.45 } },
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute float segmentEnd;
      uniform float elapsed;
      varying float heightFade;
      void main() {
        float y = mod(position.y - elapsed * 155.0, 420.0);
        vec3 point = vec3(position.x - (420.0 - y) * .12, y + segmentEnd * 10.0, position.z);
        point.x += segmentEnd * 1.2;
        heightFade = smoothstep(0.0, 7.0, y);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(point, 1.0);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <logdepthbuf_pars_fragment>
      uniform vec3 tint;
      uniform float opacity;
      varying float heightFade;
      void main() {
        #include <logdepthbuf_fragment>
        gl_FragColor = vec4(tint, opacity * heightFade);
      }`,
    transparent: true, depthWrite: false,
  });
  const rain = new THREE.LineSegments(geometry, material);
  rain.name = 'falling-rain';
  rain.frustumCulled = false;
  rain.visible = false;
  // Weather does not obscure building selection.
  rain.raycast = () => {};
  const snow = createSnow(mobile, reducedMotion, random);
  group.add(rain, snow);
  let disposed = false;
  return {
    group,
    setEnvironment(state: EnvironmentState) {
      if (disposed) return;
      rain.visible = state.weather === 'rain';
      snow.visible = state.weather === 'snow';
      const lampStrength = environmentPalette(state).lampStrength;
      snow.material.uniforms.night.value = lampStrength;
      material.uniforms.tint.value.set('#708da5').lerp(new THREE.Color('#b4cee9'), lampStrength);
      material.uniforms.opacity.value = THREE.MathUtils.lerp(0.42, 0.48, lampStrength);
    },
    update(elapsed: number, pixelScale = 1) {
      if (disposed) return;
      if (snow.visible) {
        snow.material.uniforms.pixelScale.value = pixelScale;
        if (!reducedMotion) snow.material.uniforms.elapsed.value = elapsed;
      } else if (rain.visible && !reducedMotion) material.uniforms.elapsed.value = elapsed;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      geometry.dispose(); material.dispose();
      snow.geometry.dispose(); snow.material.dispose(); group.clear();
    },
  };
}
