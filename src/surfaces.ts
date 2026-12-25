import * as THREE from 'three';

// A shared, repeatable grain in world space avoids stretching textures across
// long walls, extruded curves, instanced boxes and winding road strips.
export function campusFinish(groundShade: THREE.DataTexture) {
  const n = 256;
  const pixels = new Uint8Array(n * n);
  let seed = 247;
  for (let i = 0; i < pixels.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    pixels[i] = seed >>> 24;
  }
  const grain = new THREE.DataTexture(pixels, n, n, THREE.RedFormat);
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
  grain.minFilter = THREE.LinearMipmapLinearFilter;
  grain.magFilter = THREE.LinearFilter;
  grain.generateMipmaps = true;
  grain.needsUpdate = true;
  const snowCover = { value: 0 };
  const uniforms = { surfaceGrain: { value: grain }, groundShade: { value: groundShade } };
  function apply(material: THREE.MeshStandardMaterial,
    kind: 'turf' | 'stone' | 'road' | 'window' | 'water' | 'foliage' | 'plain', retention = 0) {
    // Apply powder to the existing albedo, before contact shade and lighting.
    // World space keeps drifts fixed while orbiting or switching camera views.
    const snow = retention > 0 ? `
      if (snowCover > 0.) {
        vec2 snowPoint = sitePoint.xz + sitePoint.y * vec2(.21, .33);
        float bank = texture2D(surfaceGrain, snowPoint * .00044).r;
        float flecks = texture2D(surfaceGrain, snowPoint * .0065).r;
        float drift = smoothstep(.24, .76, bank * .68 + flecks * .32);
        float depth = snowRetention * (.70 + .42 * drift);
        vec3 powder = vec3(.82, .91, 1.) * (.92 + .14 * flecks);
        ${kind === 'road' ? `
          // The travelled strip stays dark. Snow collects along the shoulders.
          depth += .38 * smoothstep(.35, .5, abs(siteUv.x - .5) + (drift - .5) * .12);
        ` : ''}
        ${kind === 'foliage' ? `
          // Keep the light/dark variation of the individual leaf sprays.
          powder *= .64 + .36 * smoothstep(.02, .27, diffuseColor.g);
          float facing = smoothstep(.04, .64, siteNormal.y + (flecks - .5) * .28);
        ` : 'float facing = smoothstep(.22, .86, siteNormal.y);'}
        diffuseColor.rgb = mix(diffuseColor.rgb, powder, min(1., depth) * facing * snowCover);
      }
    ` : '';
    const effect = {
      plain: '',
      foliage: '',
      turf: `
        vec2 p = sitePoint.xz;
        float grain = texture2D(surfaceGrain, p * .021).r - .5;
        float mottling = texture2D(surfaceGrain, p * .00025).r - .5;
        float grass = texture2D(surfaceGrain, p * .0016).r - .5;
        diffuseColor.rgb *= 1. + .35 * grain + .19 * grass + .22 * mottling;
        diffuseColor.r += .036 * mottling;
        diffuseColor.rgb *= texture2D(groundShade, p / 1024. + .5).r;
      `,
      stone: `
        vec2 p = sitePoint.xz + sitePoint.y * vec2(.43, 1.);
        diffuseColor.rgb *= .94 + .12 * texture2D(surfaceGrain, p * .03).r;
        diffuseColor.rgb *= mix(texture2D(groundShade, sitePoint.xz / 1024. + .5).r, 1., smoothstep(.3,2.,sitePoint.y));
      `,
      road: `
        vec2 p = sitePoint.xz;
        diffuseColor.rgb *= .77 + .3 * texture2D(surfaceGrain, p * .048).r + .16 * texture2D(surfaceGrain, p * .001).r;
        diffuseColor.rgb *= texture2D(groundShade, p / 1024. + .5).r;
      `,
      water: `
        vec2 p = sitePoint.xz;
        float ripple = texture2D(surfaceGrain, p * vec2(.003, .029)).r;
        float streak = texture2D(surfaceGrain, (p + ripple*.18) * vec2(.0016, .007)).r;
        float bank = abs(siteUv.x - .5) * 2.;
        float reflection = smoothstep(.54,1.18,bank + (streak-.5)*.28);
        diffuseColor.rgb *= .81 + ripple * .25 + .14 * streak;
        diffuseColor.rgb *= mix(vec3(1.), vec3(.25,.42,.29), reflection);
      `,
      window: `
        float bay = texture2D(surfaceGrain, (floor(vec2((sitePoint.x + sitePoint.z)*.34,sitePoint.y*.215))+.5)/256.).r;
        vec3 reflected = reflect(normalize(sitePoint-cameraPosition), normalize(siteNormal));
        float glare = smoothstep(-.1, .65, reflected.y);
        float cloud = texture2D(surfaceGrain, reflected.xz * .021 + reflected.y * .035).r;
        vec3 skyTint = mix(vec3(.1,.18,.21),vec3(.3,.41,.49),cloud);
        diffuseColor.rgb = mix(diffuseColor.rgb * (.6 + bay * .65), skyTint, .12 + glare * .45);
        totalEmissiveRadiance *= mix(.045, 1.85, smoothstep(.73,.9,bay));
      `,
    }[kind];
    material.customProgramCacheKey = () => 'campus-surface-' + kind + (snow ? '-snow' : '');
    material.onBeforeCompile = program => {
      program.uniforms.surfaceGrain = uniforms.surfaceGrain;
      program.uniforms.groundShade = uniforms.groundShade;
      if (snow) {
        program.uniforms.snowCover = snowCover;
        program.uniforms.snowRetention = { value: retention };
      }
      const varying = 'varying vec3 sitePoint; varying vec2 siteUv; varying vec3 siteNormal;\n';
      program.vertexShader = varying + program.vertexShader.replace(
        '#include <project_vertex>', `#include <project_vertex>
        vec4 worldVertex = vec4(transformed,1.);
        #ifdef USE_INSTANCING
          worldVertex = instanceMatrix * worldVertex;
        #endif
        sitePoint = (modelMatrix * worldVertex).xyz;
        siteNormal = inverseTransformDirection(transformedNormal,viewMatrix);
        siteUv = uv;`);
      program.fragmentShader = varying + 'uniform sampler2D surfaceGrain, groundShade;\n' +
        (snow ? 'uniform float snowCover, snowRetention;\n' : '') +
        program.fragmentShader.replace('#include <color_fragment>',
          '#include <color_fragment>\n' + snow + effect);
    };
  }
  return {
    apply,
    setSnow(enabled: boolean) { snowCover.value = Number(enabled); },
    dispose() { grain.dispose(); groundShade.dispose(); },
  };
}

