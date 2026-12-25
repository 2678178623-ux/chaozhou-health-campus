import { buildings } from './data';
import { hillLandmarkSite } from './hill-landmark';
import type { WalkingRoute } from './pedestrians';
import { catSpots } from './cat-spots';
import { vendingPosition } from './vending';
import { welcomeSpots } from './welcome';

const size = 320, half = size / 2, radius = 98;
const atlasSize = 1536, atlasScale = 1.5, origin = 560;
export const campusAtlas = { size: atlasSize, scale: atlasScale, origin };
const outerGrass = '#a4c9a4';
type Context = CanvasRenderingContext2D;

function context(canvas: HTMLCanvasElement) {
  try { return canvas.getContext('2d'); }
  catch { return null; }
}

function disk(ctx: Context, x: number, y: number, r: number, fill: string) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.fillStyle = fill;
  ctx.fill();
}

function pawMark(ctx: Context, x: number, y: number) {
  const fill = '#fff4dc';
  for (const [dx,dy] of [[-12,-8],[-4,-14],[5,-14],[13,-8]]) disk(ctx,x+dx,y+dy,4.8,fill);
  disk(ctx,x,y+5,8.5,fill);
}

// Paint a single north-up sheet in model coordinates. The live view samples a
// circular patch, so a turn never has to redraw the roads or buildings.
export function paintCampus(ctx: Context, routes: WalkingRoute[]) {
  ctx.fillStyle = outerGrass;
  ctx.fillRect(0, 0, atlasSize, atlasSize);
  ctx.scale(atlasScale, atlasScale);
  ctx.translate(origin, origin);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const rect = (x: number, z: number, width: number, depth: number, fill: string) => {
    ctx.fillStyle = fill;
    ctx.fillRect(x - width / 2, z - depth / 2, width, depth);
  };
  const stroke = (color: string, width: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  const oval = (x: number, z: number, rx: number, rz: number, color: string) => {
    ctx.beginPath();
    ctx.ellipse(x, z, rx, rz, 0, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  };

  // The lawn boundary, hill contours, terraces and waterway follow landscape.ts.
  ctx.beginPath();
  for (const [x,z] of [[-425,-467],[-194,-483],[159,-482],[323,-461],[340,-329],
    [336,-149],[349,28],[329,272],[254,360],[76,379],[-112,359],[-288,373],
    [-465,323],[-477,113],[-477,-118]]) ctx.lineTo(x,z);
  ctx.closePath();
  ctx.fillStyle = '#d6e7b9';
  ctx.fill();
  stroke('#79ad82', 4);
  const greens = ['#c2df9e','#aed595','#99c88c','#83bd83','#70af80'];
  greens.forEach((color, i) => {
    oval(-130, 100, 108 - i * 20, 109 - i * 20, color);
    stroke('#d1edbb', 1.8);
  });
  rect(-165, 87, 25, 14, '#fee4ac');
  ctx.save();
  ctx.translate(-125, 96);
  ctx.rotate(.55);
  rect(0, 0, 16, 22, '#fee4ac');
  ctx.restore();

  // Abstract tree crowns add texture in the open spaces, beneath every paved surface.
  for (let i = 0; i < 1350; i++) {
    const x = Math.sin(i * 61.5) * 530, z = Math.cos(i * 1.37) * 486 - 28;
    disk(ctx, x, z, 5 + i % 5, '#53976a39');
    disk(ctx, x - 1, z - 1, 3 + i % 5, '#579f7536');
  }
  ctx.beginPath();
  for (const [x, z] of [[166,-468],[174,-363],[174,-272],[179,-202],[182,-130],
    [174,-55],[166,39],[149,131],[157,205],[181,300],[199,351]]) ctx.lineTo(x,z);
  stroke('#85ba8b', 28);
  stroke('#ebf7df', 21);
  stroke('#72c9d5', 18.5);

  for (const [x,z,w,d] of [[10,-134,106,72],[10,-176.5,8.4,13],[218,-125,176,34],[329,-125,62,23],
    [-282.5,250,37,112],[-293,339,60,79],[-105,-63,24,91],[92,233,125,34]]) {
    rect(x,z,w,d,'#ebe8d4');
  }
  for (const x of [239,263,287]) rect(x,-125,20,13,'#74b181');
  for (const side of [-1,1]) for (let x = 231; x <= 299; x += 8)
    disk(ctx,x,-125 + side * 9,3.35,'#78b48a');

  // Draw all curbs first to join intersections seamlessly. Keep the thinner
  // hill trails distinct, and use the actual clipped segments from the scene.
  for (const curb of [true, false]) for (const route of routes) {
    const trail = route.kind === 'hill' || route.width < 4;
    ctx.beginPath();
    for (const [x,,z] of route.points) ctx.lineTo(x,z);
    if (curb) stroke(trail ? '#8aaa72' : '#9fb7a6', route.width + (trail ? 2.4 : 3.4));
    else stroke(trail ? '#fff1ba' : route.kind === 'highway' ? '#dfd9ce' : '#fffdf1', Math.max(4.4,route.width));
  }

  for (const b of buildings) {
    ctx.save();
    ctx.translate(b.position[0], b.position[2]);
    ctx.rotate(-(b.rotation ?? 0));
    const { width:w, depth:d } = b;
    if (b.kind === 'stadium') {
      const r = w * .405, halfStraight = (d - 2 * r - 5) / 2;
      ctx.beginPath();
      ctx.moveTo(0, -halfStraight);
      ctx.lineTo(0, halfStraight);
      stroke('#fff5da', 2 * r + 5);
      stroke('#d77861', 2 * r);
      stroke('#ffd5b4', 2 * r - 10);
      stroke('#d77861', 2 * r - 13);
      stroke('#7db781', 2 * r - 22);
      for (let i = 0; i < 6; i++) rect(0,-59 + i * 21.6,68,10.8,'#91c685');
      ctx.strokeStyle = '#fffde4';
      ctx.lineWidth = 2;
      ctx.strokeRect(-34,-65,68,130);
      rect(0,0,68,2,'#fffde4');
      ctx.beginPath(); ctx.arc(0,0,9,0,Math.PI * 2); ctx.stroke();
      for (const side of [-1,1]) ctx.strokeRect(-20,side * 65,40,-side * 21);
      rect(-w * .46 - 3.5,0,17,d * .57 + 6,'#687f96');
      rect(-w * .8,0,22,102,'#fffde4');
      rect(-w * .8,0,18,98,'#55b8d0');
      for (let i = -1; i <= 1; i++) rect(-w * .8 + i * 5,0,1,98,'#c2e8f5');
    } else if (b.kind === 'courts') {
      rect(-38,0,70,91,'#db896e');
      rect(38,-2,71,88,'#609e8c');
      for (const x of [-61,-38,-15,15,38,61]) for (const z of [-23,21]) {
        rect(x,z,18,35,'#f5ecd7');
        rect(x,z,15,32,x < 0 ? '#619c81' : z < 0 ? '#d7866d' : '#65aabb');
        rect(x,z,16,1.5,'#f5ecd7');
      }
    } else if (b.kind === 'gate') {
      // Leave the passage open, even at the smallest display size.
      for (const side of [-1,1]) {
        rect(side * w * .32,0,19,12,'#775c47');
        rect(side * w * .32,-1,16,9,'#e7b477');
        rect(side * 9,0,4,7,'#b27d45');
      }
    } else if (b.kind === 'library') {
      const rz = d * .78, centre = rz - d / 2;
      ctx.beginPath();
      ctx.ellipse(0, centre, w * .43, rz * .86, 0, Math.PI - .29, 2 * Math.PI + .29);
      stroke('#937052', 22);
      stroke('#ffe2ac', 17);
      oval(0, centre - .258 * rz, w * .37, rz * .51, '#ffe2ac');
      stroke('#937052', 2.5);
      oval(0, centre - .258 * rz, w * .24, rz * .34, '#83b884');
    } else {
      const [wall, roof] = b.kind === 'canteen' ? ['#af6f3d','#ffc77f'] :
        b.category === 'living' ? ['#a57963','#e8b99a'] : ['#637f90','#adcad7'];
      rect(0,1,w,d,wall);
      rect(0,-1,w-4,d-4,roof);
      rect(0,-d / 2 + 2,w-4,2,'#fff9dd');
      if (b.kind === 'courtyard') {
        rect(0,0,w * .57,d * .48,wall);
        rect(0,1,w * .57 - 4,d * .48 - 4,'#cbe0af');
      } else rect(0,0,w * .68,3,wall);
    }
    ctx.restore();
  }
}

const pins = [
  { point: vendingPosition, glyph:'购', color:'#be5c20' },
  ...Object.values(welcomeSpots).map(point => ({ point, glyph:'迎', color:'#cc4b3d' })),
  { point:[hillLandmarkSite.x,0,hillLandmarkSite.z], glyph:'山', color:'#27744e' },
  ...buildings.filter(b => ['library','gym','teaching','canteen-2'].includes(b.id)).map(b => ({
    point:b.position, glyph: b.kind === 'canteen' ? '食' : b.name.charAt(0), color:'#366371',
  })),
];

// Cat positions come from the same authored spots used by the 3D encounter
// system. They are drawn on top of the sheet so a map update can keep them
// clear of the player and the fixed campus landmarks.
const catPins = catSpots.map(spot => ({
  point: [spot.x, 0, spot.z] as [number, number, number],
  color: '#a9572d',
}));
const catOffsets: [number,number][] = [[0,0]];
for (const distance of [38,55,72]) for (let direction = 0; direction < 8; direction++) {
  const angle = direction * Math.PI / 4;
  catOffsets.push([Math.cos(angle) * distance,Math.sin(angle) * distance]);
}

/** Heading is clockwise in radians from model north (-Z), with +X due east. */
export function createWalkMap(canvas: HTMLCanvasElement, routes: WalkingRoute[]) {
  canvas.width = canvas.height = size;
  const display = context(canvas);
  if (!display) return { update(_x: number, _z: number, _heading: number) {}, dispose() {} };
  const ctx = display;
  const sheet = canvas.ownerDocument.createElement('canvas');
  let painted = false, disposed = false;
  let lastX = Infinity, lastZ = Infinity, lastHeading = Infinity;

  function update(x: number, z: number, heading: number) {
    if (disposed || !Number.isFinite(x + z + heading)) return;
    if (Math.abs(x - lastX) + Math.abs(z - lastZ) < .12 && Math.abs(heading - lastHeading) < .002) return;
    if (!painted) {
      sheet.width = sheet.height = atlasSize;
      const map = context(sheet);
      if (!map) { disposed = true; return; }
      paintCampus(map, routes);
      painted = true;
    }
    lastX = x; lastZ = z; lastHeading = heading;
    ctx.clearRect(0,0,size,size);
    ctx.save();
    ctx.translate(half, half);
    disk(ctx,0,0,half,outerGrass);
    ctx.clip();
    ctx.save();
    ctx.rotate(-heading);
    ctx.drawImage(sheet, (origin + x - radius) * atlasScale, (origin + z - radius) * atlasScale,
      radius * 2 * atlasScale, radius * 2 * atlasScale, -half, -half, size, size);
    ctx.restore();

    const beam = ctx.createRadialGradient(0,0,12,0,0,136);
    beam.addColorStop(0,'#2176d355');
    beam.addColorStop(1,'#389fe900');
    ctx.beginPath(); ctx.moveTo(0,0);
    ctx.arc(0,0,136,-Math.PI / 2 - .58,-Math.PI / 2 + .58);
    ctx.fillStyle = beam; ctx.fill();

    const sin = Math.sin(heading), cos = Math.cos(heading);
    const northX = -sin * 132, northY = -cos * 132;
    const project = (point: readonly number[], allowCenter = false) => {
      const dx = point[0] - x, dz = point[2] - z, distance = Math.hypot(dx,dz);
      if (distance > radius || (!allowCenter && distance < .01)) return null;
      if (distance < .01) {
        return { x: 0, y: -57, anchorX: 0, anchorY: -46, distance: 0 };
      }
      // Keep the same scale as the existing landmark pins. A marker never
      // reaches the rim, which leaves room for a connector back to its spot.
      const scale = Math.min(128,Math.max(57, distance * half / radius)) / distance;
      return {
        x: (dx * cos + dz * sin) * scale,
        y: (dz * cos - dx * sin) * scale,
        anchorX: (dx * cos + dz * sin) * half / radius,
        anchorY: (dz * cos - dx * sin) * half / radius,
        distance,
      };
    };
    const occupied: { x: number; y: number }[] = [];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 29px "Microsoft YaHei", sans-serif';
    for (const {point, glyph, color} of pins) {
      const projected = project(point);
      if (!projected) continue;
      const {distance, anchorX, anchorY} = projected;
      let px = projected.x, py = projected.y;
      if (Math.hypot(px - northX,py - northY) < 46) { px *= .64; py *= .64; }
      if (distance < 35 || distance > 78) {
        ctx.beginPath(); ctx.moveTo(px,py);
        ctx.lineTo(anchorX,anchorY);
        ctx.lineWidth = 4; ctx.strokeStyle = color; ctx.stroke();
      }
      disk(ctx,px,py,25,'#fffef8');
      disk(ctx,px,py,21,color);
      ctx.fillStyle = 'white'; ctx.fillText(glyph,px,py + 1);
      occupied.push({x:px,y:py});
    }

    // Prefer a nearby radial position with room for the paw.
    for (const {point, color} of catPins) {
      const projected = project(point, true);
      if (!projected) continue;
      const candidates = catOffsets.map(([ox,oy]) => {
        let px = projected.x + ox, py = projected.y + oy;
        const fromPlayer = Math.hypot(px,py);
        if (fromPlayer < 46) {
          const scale = 46 / Math.max(.01, fromPlayer);
          px *= scale; py *= scale;
        }
        const fromEdge = Math.hypot(px,py);
        if (fromEdge > 128) {
          const scale = 128 / fromEdge;
          px *= scale; py *= scale;
        }
        let score = Math.hypot(px - projected.x,py - projected.y) * .2;
        for (const mark of occupied) {
          const gap = Math.hypot(px - mark.x,py - mark.y);
          score += Math.max(0, 52 - gap) ** 2 * 6;
        }
        score += Math.max(0, 50 - Math.hypot(px - northX,py - northY)) ** 2 * 2;
        return {px,py,score};
      });
      candidates.sort((a,b) => a.score - b.score);
      const {px,py} = candidates[0];
      const displaced = Math.hypot(px - projected.anchorX,py - projected.anchorY) > 2;
      if (displaced) {
        ctx.beginPath(); ctx.moveTo(px,py); ctx.lineTo(projected.anchorX,projected.anchorY);
        ctx.lineWidth = 3; ctx.strokeStyle = color; ctx.stroke();
      }
      disk(ctx,px,py,26,'#fffdf2');
      disk(ctx,px,py,22,color);
      pawMark(ctx,px,py);
      occupied.push({x:px,y:py});
    }

    disk(ctx,northX,northY,22,'#fffef8');
    disk(ctx,northX,northY,19,'#163c39');
    ctx.font = 'bold 27px Arial, sans-serif';
    ctx.fillStyle = 'white'; ctx.fillText('N',northX,northY + 1);
    disk(ctx,0,0,32,'#163c3940');
    ctx.beginPath();
    ctx.moveTo(0,-29); ctx.lineTo(21,22); ctx.lineTo(0,13); ctx.lineTo(-21,22);
    ctx.closePath();
    ctx.lineJoin = 'round'; ctx.lineWidth = 9; ctx.strokeStyle = 'white'; ctx.stroke();
    ctx.fillStyle = '#126cdc'; ctx.fill();
    ctx.restore();
  }
  return {
    update,
    dispose() {
      disposed = true;
      sheet.width = sheet.height = 0;
      ctx.clearRect(0,0,size,size);
    },
  };
}
