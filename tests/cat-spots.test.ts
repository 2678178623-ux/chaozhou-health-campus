import { describe, expect, it } from 'vitest';
import { campusCats } from '../src/cat-data';
import { catArrival, catSpots, catSpotFor } from '../src/cat-spots';

describe('named campus cat perches',()=>{
  it('has a walkable arrival point for every named cat and maintains one-to-one ids',()=>{
    expect(catSpots).toHaveLength(25);
    for(const cat of campusCats){
      const spot=catSpotFor('cat-'+cat.id);
      expect(spot?.cat.id).toBe(cat.id);
      const pose=catArrival(spot!,()=>.09);
      expect(pose.position.every(Number.isFinite)).toBe(true);
      expect(pose.target.every(Number.isFinite)).toBe(true);
      expect(Math.hypot(pose.position[0]-spot!.x,pose.position[2]-spot!.z)).toBeLessThan(4);
    }
  });
  it('maps the trip command to the cat selected by name',()=>{
    expect(catSpotFor('cat-xiao-beng-ya')?.cat.name).toBe('小崩牙');
    expect(catSpotFor('cat-xiao-bao')?.cat.name).toBe('小豹');
    expect(catSpotFor('cat-wu-ming-you-mao')?.cat.name).toBe('无名幼猫');
    expect(catSpotFor('cat-not-a-cat')).toBeUndefined();
  });
});
