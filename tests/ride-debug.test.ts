import { it, expect } from 'vitest';
import { createStudent } from '../src/student';

it('debugs the mounted helmet attachment',()=>{
  const student=createStudent('player',false);
  expect(student.group.getObjectByName('ride-helmet')).toBeUndefined();
  student.ride(1,0,0,false);
  expect(student.group.getObjectByName('ride-helmet')).toBeDefined();
  student.dispose();
});
