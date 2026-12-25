import { describe, expect, it } from 'vitest';
import { createMascot, mascotIds, selectableMascotIds } from '../src/mascot';
import { importedRigSpecs } from '../src/mascot-assets';

const sides = [-1, 1] as const;

describe('orange hippo rig (juzi)', () => {
  it('joins the open mascot cast after the previous imported characters', () => {
    expect(mascotIds[mascotIds.length - 1]).toBe('juzi');
    expect(selectableMascotIds).toContain('juzi');
    expect(selectableMascotIds.indexOf('juzi')).toBe(selectableMascotIds.length - 1);
  });

  it('keeps the shared imported-mascot skeleton contract for every gesture', () => {
    const mascot = createMascot('juzi');
    for (const name of ['jacket', 'head', 'left-arm', 'right-arm', 'left-arm-skin', 'right-arm-skin',
      'left-hand', 'right-hand', 'left-thigh', 'right-thigh', 'left-leg-skin', 'right-leg-skin', 'rounded-foot']) {
      expect(mascot.group.getObjectByName(name), name).toBeDefined();
    }
    // Same idle / walk driver as the other imported mascots: finite transforms for both states.
    mascot.animate(0, false);
    mascot.animate(1.3, true);
    mascot.group.traverse(object => {
      expect(object.position.toArray().every(Number.isFinite)).toBe(true);
      expect(object.rotation.toArray().slice(0, 3).every(Number.isFinite)).toBe(true);
    });
    mascot.dispose();
  });

  it('fits joints and limb weights to the chubby hippo silhouette', () => {
    const spec = importedRigSpecs.juzi;
    expect(spec.height).toBeGreaterThan(1.8);
    expect(spec.height).toBeLessThanOrEqual(1.92);
    expect(spec.bottom).toBeLessThan(0);
    // Shoulder / hand and hip / foot are symmetric pairs on either side of the torso.
    expect(spec.shoulder[0]).toBeGreaterThan(spec.hip[0]);
    expect(spec.hand[0]).toBeGreaterThan(spec.shoulder[0]);
    expect(spec.hand[1]).toBeLessThan(spec.shoulder[1]);
    expect(spec.foot[1]).toBeLessThan(spec.hip[1]);
    expect(spec.headCenter[1]).toBeGreaterThan(spec.shoulder[1]);
    const weight = spec.weight;
    const sum = (w: ReturnType<typeof weight>) => w.arm + w.leg + w.head;

    // Head, tangerine and snout follow the head bone; belly stays on the torso.
    expect(weight(0, 1.2, 0).head).toBeGreaterThan(.99);
    expect(weight(0, 1.8, 0).head).toBeGreaterThan(.99);
    expect(weight(0, 1.0, .45).head).toBeGreaterThan(.99);
    const belly = weight(0, .5, .3);
    expect(belly.head).toBeLessThan(.01);
    expect(Math.max(belly.arm, belly.leg)).toBeLessThan(.05);
    expect(sum(belly)).toBeLessThan(.05);

    // Each hand / foot is driven by its own end bone; limbs read as arm / leg totals.
    for (const side of sides) {
      const hand = weight(spec.hand[0] * side, spec.hand[1], spec.hand[2]);
      expect(hand.arm).toBeGreaterThan(.6);
      expect(hand.hand).toBeGreaterThan(hand.arm * .6);
      expect(hand.leg).toBeLessThan(.01);
      const foot = weight(spec.foot[0] * side, .04, spec.foot[2]);
      expect(foot.leg).toBeGreaterThan(.7);
      expect(foot.foot).toBeGreaterThan(foot.leg * .8);
      expect(foot.arm).toBeLessThan(.01);
      // Shoulder-adjacent upper torso blends head / arm / torso instead of snapping.
      expect(weight(spec.shoulder[0] * side, spec.shoulder[1], spec.shoulder[2]).arm).toBeGreaterThan(.3);
    }
    // Weights stay bounded so the leftover torso weight never goes negative.
    for (let y = 0.02; y < 1.92; y += .08) {
      for (let x = -.62; x <= .62; x += .08) {
        for (let z = -.6; z <= .6; z += .15) {
          const w = weight(x, y, z);
          expect(w.arm, `${x},${y},${z}`).toBeGreaterThanOrEqual(0);
          expect(w.leg, `${x},${y},${z}`).toBeGreaterThanOrEqual(0);
          expect(w.head, `${x},${y},${z}`).toBeGreaterThanOrEqual(0);
          expect(sum(w), `${x},${y},${z}`).toBeLessThanOrEqual(1.4);
        }
      }
    }
  });

  it('carries riding / winter / guard gear fit values for the bigger head', () => {
    const { gear } = importedRigSpecs.juzi;
    expect(gear.helmetScale).toBeGreaterThan(1);
    expect(gear.capScale).toBeGreaterThan(1.3);
    expect(gear.scarfScale).toBeGreaterThan(1.8);
    expect(gear.guardCapScale).toBeGreaterThan(1.2);
    expect(gear.badge.every(Number.isFinite)).toBe(true);
  });
});
