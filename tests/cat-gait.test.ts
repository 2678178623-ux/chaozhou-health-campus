import { describe, expect, it } from 'vitest';
import { campusCats } from '../src/cat-data';
import { createCatModel } from '../src/cat-model';

describe('cat walk gait', () => {
  it('uses four planted paw pivots that move continuously during a walk cycle', () => {
    const look = campusCats.find(cat => cat.look.pose === 'stand')!.look;
    const cat = createCatModel(look);
    const paws = ['front-leg-left', 'front-leg-right', 'hind-leg-left', 'hind-leg-right']
      .map(name => cat.group.getObjectByName(name));
    expect(paws.every(Boolean)).toBe(true);
    if (paws.some(paw => !paw)) { cat.dispose(); return; }

    cat.setWalking(1);
    cat.update(0, false);
    const start = paws.map(paw => paw!.position.clone());
    for (let frame = 1; frame <= 6; frame++) {
      cat.update(frame / 60, false);
      for (const [index, paw] of paws.entries()) expect(paw!.position.distanceTo(start[index]!)).toBeLessThan(.18);
    }
    expect(paws.some((paw, index) => paw!.position.distanceTo(start[index]!) > .01)).toBe(true);
    cat.setWalking(0);
    let previous=paws.map(paw=>paw!.position.clone());
    for(let frame=13;frame<=120;frame++){
      cat.update(frame/60,false);
      for(const [index,paw] of paws.entries()) expect(paw!.position.distanceTo(previous[index]!)).toBeLessThan(.18);
      previous=paws.map(paw=>paw!.position.clone());
    }
    for(const [index,paw] of paws.entries()) expect(paw!.position.distanceTo(start[index]!)).toBeLessThan(1e-7);
    cat.dispose();
  });
});
