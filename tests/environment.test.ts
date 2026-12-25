import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createCampus } from '../src/campus';
import { buildings } from '../src/data';
import { skyVisibility } from '../src/sky';
import { createWeatherEffects, environmentPalette, timeOfDay, formatCampusTime } from '../src/environment';

describe('campus atmosphere', () => {
  it.each(['rain', 'snow'] as const)('keeps the campus visible from the mobile overview in %s', weather => {
    const mobileEye = new THREE.Vector3(1140, 1320, 1540);
    for (const hour of [0, 6, 12, 18, 22, 24]) {
      const palette = environmentPalette({ hour, weather }, true);
      for (const building of buildings) {
        const distance = mobileEye.distanceTo(new THREE.Vector3(...building.position));
        // Three.js linear fog uses smoothstep; this is a conservative distance bound
        // because actual shader depth is no larger than this eye-to-building distance.
        const fog = THREE.MathUtils.smoothstep(distance, palette.fogNear, palette.fogFar);
        expect(1 - fog, `${hour}: ${building.id} visible contribution`).toBeGreaterThan(0.35);
      }
    }
  });

  it('switches between snow, rain and clear without overlaying them or ticking hidden flakes', () => {
    const effects = createWeatherEffects(false, false);
    const snow = effects.group.getObjectByName('falling-snow') as THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
    const rain = effects.group.getObjectByName('falling-rain')!;
    const { elapsed, pixelScale, night } = snow.material.uniforms;
    expect(snow.visible).toBe(false);
    expect(snow.material.depthTest).toBe(true);
    expect(snow.material.depthWrite).toBe(false);
    expect(snow.geometry.getAttribute('seed').count).toBe(snow.geometry.getAttribute('position').count);
    effects.setEnvironment({ hour: 12, weather: 'snow' });
    effects.update(7, 1.5);
    expect([snow.visible, rain.visible, elapsed.value, pixelScale.value, night.value]).toEqual([true, false, 7, 1.5, 0]);
    effects.setEnvironment({ hour: 22, weather: 'snow' });
    expect(night.value).toBe(1);
    effects.setEnvironment({ hour: 22, weather: 'rain' });
    effects.update(10);
    expect([snow.visible, rain.visible, elapsed.value]).toEqual([false, true, 7]);
    effects.setEnvironment({ hour: 22, weather: 'clear' });
    expect([snow.visible, rain.visible]).toEqual([false, false]);
    let released = 0;
    snow.geometry.addEventListener('dispose', () => released++);
    snow.material.addEventListener('dispose', () => released++);
    effects.dispose(); effects.dispose();
    expect(released).toBe(2);
    expect(effects.group.children).toHaveLength(0);
  });

  it('keeps winter light distinct at each hour and respects reduced motion', () => {
    const effects = createWeatherEffects(true, true);
    const snow = effects.group.getObjectByName('falling-snow') as THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
    effects.setEnvironment({ hour: 22, weather: 'snow' });
    effects.update(17);
    expect(snow.visible).toBe(true);
    expect(snow.material.uniforms.elapsed.value).toBe(0);
    expect(skyVisibility({ hour: 22, weather: 'snow' }).stars).toBe(0);
    expect(skyVisibility({ hour: 18, weather: 'snow' }).glow).toBeGreaterThan(0);
    for (const hour of [0, 6, 12, 18, 22, 24]) {
      const winter = environmentPalette({ hour, weather: 'snow' });
      const fair = environmentPalette({ hour, weather: 'clear' });
      expect(winter.fog).not.toEqual(fair.fog);
      expect(winter.lampStrength).toBe(fair.lampStrength);
      expect(winter.sunlight).toBeLessThan(fair.sunlight);
    }
    effects.dispose();
  });

  it('switches streetlights and wet road surfaces independently, then restores daytime materials', () => {
    const campus = createCampus(buildings);
    const road = campus.group.getObjectByName('campus-road') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    const dryRoughness = road.material.roughness;
    const lamps = campus.group.getObjectByName('lotus-lamp-heads') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    expect(campus).toHaveProperty('setEnvironment');
    const change = campus.setEnvironment;
    change({ hour: 22, weather: 'clear' });
    expect(lamps.material.emissiveIntensity).toBeGreaterThan(1);
    expect(campus.group.getObjectByName('streetlight-ground-glow')?.visible).toBe(true);
    expect(road.material.roughness).toBe(dryRoughness);
    change({ hour: 22, weather: 'rain' });
    expect(road.material.roughness).toBeLessThan(dryRoughness / 2);
    expect(lamps.material.emissiveIntensity).toBeGreaterThan(1);
    change({ hour: 12, weather: 'rain' });
    expect(campus.group.getObjectByName('streetlight-ground-glow')?.visible).toBe(false);
    expect(road.material.roughness).toBeLessThan(dryRoughness / 2);
    change({ hour: 12, weather: 'clear' });
    expect(road.material.roughness).toBe(dryRoughness);
    expect(lamps.material.emissiveIntensity).toBe(0);
    campus.dispose();
  });

  it('stops rain animation while clear and releases the particle resources exactly once', () => {
    const effects = createWeatherEffects(false, false);
    const rain = effects.group.getObjectByName('falling-rain') as THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial>;
    let geometryDisposals = 0, materialDisposals = 0;
    rain.geometry.addEventListener('dispose', () => geometryDisposals++);
    rain.material.addEventListener('dispose', () => materialDisposals++);
    effects.setEnvironment({ hour: 22, weather: 'rain' });
    effects.update(5);
    expect(rain.visible).toBe(true);
    expect(rain.material.uniforms.elapsed.value).toBe(5);
    effects.setEnvironment({ hour: 12, weather: 'clear' });
    effects.update(10);
    expect(rain.visible).toBe(false);
    expect(rain.material.uniforms.elapsed.value).toBe(5);
    effects.dispose(); effects.dispose();
    effects.setEnvironment({ hour: 12, weather: 'rain' });
    effects.update(20);
    expect(geometryDisposals).toBe(1);
    expect(materialDisposals).toBe(1);
    expect(rain.material.uniforms.elapsed.value).toBe(5);
  });

  it('keeps reduced-motion rain still while preserving its visible rainy atmosphere', () => {
    const effects = createWeatherEffects(true, true);
    const rain = effects.group.getObjectByName('falling-rain') as THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial>;
    effects.setEnvironment({ hour: 22, weather: 'rain' });
    effects.update(2); effects.update(20);
    expect(rain.visible).toBe(true);
    expect(rain.material.uniforms.elapsed.value).toBe(0);
    effects.dispose();
  });

  it('renders a warmer low sunset with gradually lit lamps before a blue night', () => {
    const midday = environmentPalette({ hour: 12, weather: 'clear' });
    const sunset = environmentPalette({ hour: 18, weather: 'clear' });
    const night = environmentPalette({ hour: 22, weather: 'clear' });
    const sunColor = new THREE.Color(sunset.sun);
    expect(sunColor.r).toBeGreaterThan(sunColor.b * 2);
    expect(sunset.sunPosition[1]).toBeLessThan(midday.sunPosition[1] / 2);
    expect(sunset.lampStrength).toBeGreaterThan(0);
    expect(sunset.lampStrength).toBeLessThan(night.lampStrength);
    expect(night.sunlight).toBeLessThan(midday.sunlight);
    const campus = createCampus(buildings);
    const lamps = campus.group.getObjectByName('lotus-lamp-heads') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    campus.setEnvironment({ hour: 18, weather: 'clear' });
    const sunsetStrength = lamps.material.emissiveIntensity;
    expect(sunsetStrength).toBeGreaterThan(0);
    campus.setEnvironment({ hour: 22, weather: 'clear' });
    expect(lamps.material.emissiveIntensity).toBeGreaterThan(sunsetStrength);
    campus.dispose();
  });

  it('keeps time, lighting and weather continuous across midnight and every slider step', () => {
    const midnight = environmentPalette({ hour: 0, weather: 'clear' });
    expect(environmentPalette({ hour: 24, weather: 'clear' })).toEqual(midnight);
    expect(timeOfDay(18)).toBe('sunset');
    expect(timeOfDay(12)).toBe('day');
    expect(timeOfDay(0)).toBe('night');
    expect(formatCampusTime(18.25)).toBe('18:15');
    expect(formatCampusTime(24)).toBe('24:00');
    for (let hour = 0; hour <= 24; hour += 0.25) {
      for (const weather of ['clear', 'rain', 'snow'] as const) {
        const palette = environmentPalette({ hour, weather });
        for (const value of [palette.ambient, palette.sunlight, palette.exposure, ...palette.sunPosition]) expect(Number.isFinite(value)).toBe(true);
        expect(palette.lampStrength).toBeGreaterThanOrEqual(0);
        expect(palette.lampStrength).toBeLessThanOrEqual(1);
      }
      if (!hour) continue;
      const before = environmentPalette({ hour: hour - 0.001, weather: 'clear' });
      const after = environmentPalette({ hour, weather: 'clear' });
      expect(Math.abs(before.ambient - after.ambient)).toBeLessThan(0.01);
      expect(Math.abs(before.lampStrength - after.lampStrength)).toBeLessThan(0.01);
    }
  });
});
