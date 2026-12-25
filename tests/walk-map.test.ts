// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWalkMap, paintCampus } from '../src/walk-map';
import { catSpots } from '../src/cat-spots';
import { vendingPosition } from '../src/vending';
import { welcomeSpots } from '../src/welcome';

function canvasRecorder() {
  const noop = () => {};
  return {
    rotate:vi.fn(), drawImage:vi.fn(), fillText:vi.fn(), lineTo:vi.fn(), arc:vi.fn(),
    beginPath:noop, closePath:noop, fillRect:noop, clearRect:noop, clip:noop, moveTo:noop,
    fill:noop, stroke:noop, strokeRect:noop, ellipse:noop, save:noop, restore:noop,
    translate:noop, scale:noop, createRadialGradient:() => ({addColorStop:noop}),
  };
}

afterEach(() => { vi.restoreAllMocks(); });

describe('walking compass', () => {
  it('keeps the forward direction up and turns the sheet, compass and nearby markers with the camera', () => {
    const screen = canvasRecorder(), atlas = canvasRecorder();
    const proto: { getContext(mode:'2d'): CanvasRenderingContext2D | null } = HTMLCanvasElement.prototype;
    vi.spyOn(proto, 'getContext')
      .mockReturnValueOnce(screen as unknown as CanvasRenderingContext2D)
      .mockReturnValue(atlas as unknown as CanvasRenderingContext2D);
    const canvas = document.createElement('canvas');
    const map = createWalkMap(canvas,[{id:'crossing',kind:'campus',width:6,points:[[5,0,2],[11.75,0,8.5]]}]);
    const x = vendingPosition[0] - 50, z = vendingPosition[2];
    map.update(x,z,0);
    expect(canvas.width).toBe(320);
    expect(canvas.height).toBe(320);
    expect(atlas.lineTo).toHaveBeenCalledWith(11.75,8.5);
    const strokes = atlas.lineTo.mock.calls.length;
    const shop = screen.fillText.mock.calls.find(([label]) => label === '购')!;
    expect(shop[1]).toBeGreaterThan(65);
    expect(shop[2]).toBeCloseTo(1);
    screen.fillText.mockClear();
    map.update(x,z,Math.PI/2);
    expect(screen.rotate).toHaveBeenLastCalledWith(-Math.PI/2);
    const forward = screen.fillText.mock.calls.find(([label]) => label === '购')!;
    expect(forward[1]).toBeCloseTo(0);
    expect(forward[2]).toBeLessThan(-65);
    const north = screen.fillText.mock.calls.find(([label]) => label === 'N')!;
    expect(north[1]).toBeLessThan(-120);
    expect(north[2]).toBeCloseTo(1);
    for (const point of Object.values(welcomeSpots)) {
      screen.fillText.mockClear();
      map.update(point[0],point[2]+46,0);
      expect(screen.fillText.mock.calls.some(([label]) => label === '迎')).toBe(true);
    }
    expect(atlas.lineTo.mock.calls).toHaveLength(strokes);
    expect(screen.drawImage).toHaveBeenCalledTimes(4);
    map.dispose();
    map.update(x,z,0);
    expect(screen.drawImage).toHaveBeenCalledTimes(4);
  });

  it('does not interrupt walking when 2D drawing is unavailable', () => {
    vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(() => { throw Error('no canvas'); });
    const map = createWalkMap(document.createElement('canvas'),[]);
    expect(() => { map.update(1,2,3); map.dispose(); }).not.toThrow();
  });

  it('draws nearby cat perches as distinct paw markers, even under the player arrow', () => {
    const screen = canvasRecorder(), atlas = canvasRecorder();
    const proto: { getContext(mode:'2d'): CanvasRenderingContext2D | null } = HTMLCanvasElement.prototype;
    vi.spyOn(proto, 'getContext')
      .mockReturnValueOnce(screen as unknown as CanvasRenderingContext2D)
      .mockReturnValue(atlas as unknown as CanvasRenderingContext2D);
    const canvas = document.createElement('canvas');
    const map = createWalkMap(canvas, []);
    const player = catSpots.find(spot => spot.cat.zone === 'dorm')!;
    map.update(player.x, player.z, 0);

    const pads = screen.arc.mock.calls.filter(([, , radius]) => radius === 8.5);
    expect(pads.length).toBe(catSpots.filter(spot => spot.cat.zone === 'dorm').length);
    const raw = pads.map(([px, py]) => [px as number, (py as number) - 5]);
    const positions = raw.filter((position, index) => raw.findIndex(other => Math.hypot(position[0]-other[0],position[1]-other[1]) < .01) === index);
    expect(positions.length).toBe(catSpots.filter(spot => spot.cat.zone === 'dorm').length);
    for (const [px, py] of positions) expect(Math.hypot(px, py)).toBeGreaterThanOrEqual(46);
    for (let i = 0; i < positions.length; i++) for (let j = i + 1; j < positions.length; j++) {
      expect(Math.hypot(positions[i][0] - positions[j][0], positions[i][1] - positions[j][1])).toBeGreaterThan(36);
    }
    expect(positions.every(([px, py]) => Math.hypot(px, py) < 128)).toBe(true);
    map.dispose();
  });

  it('exports the campus painter while preserving route coordinates and labels', () => {
    const atlas = canvasRecorder();
    paintCampus(atlas as unknown as CanvasRenderingContext2D, [
      {id:'reuse-route',kind:'campus',width:6,points:[[5,0,2],[11.75,0,8.5]]},
    ]);
    expect(atlas.lineTo).toHaveBeenCalledWith(11.75,8.5);
  });
});
