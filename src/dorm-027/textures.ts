import * as THREE from 'three';

/**
 * 学生宿舍 027 · 程序化贴图与材质库
 * 所有贴图均用 Canvas 即时绘制，不依赖外部图片。
 */

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  options: { repeat?: [number, number]; anisotropy?: number } = {},
) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D 不可用');
  draw(ctx, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = options.anisotropy ?? 8;
  if (options.repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(options.repeat[0], options.repeat[1]);
  }
  texture.needsUpdate = true;
  return texture;
}

function noise(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number, count: number, light: string, dark: string, max = 1.6) {
  const r = rng(seed);
  for (let i = 0; i < count; i++) {
    const x = r() * w;
    const y = r() * h;
    const size = 0.4 + r() * max;
    ctx.fillStyle = r() > 0.5 ? light : dark;
    ctx.globalAlpha = 0.08 + r() * 0.2;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** 600×600 浅灰米色抛光地砖，一张贴图铺 2×2 块（1.2m × 1.2m） */
export function createFloorTexture(anisotropy: number) {
  return canvasTexture(
    1024,
    1024,
    (ctx, w, h) => {
      const r = rng(2701);
      const palette = ['#b8bbb6', '#b3b6b1', '#bec0ba', '#b2b5b0'];
      for (let ty = 0; ty < 2; ty++) {
        for (let tx = 0; tx < 2; tx++) {
          const x = tx * 512;
          const y = ty * 512;
          ctx.fillStyle = palette[(tx + ty * 2) % palette.length];
          ctx.fillRect(x, y, 512, 512);
          // 云状釉面变化
          for (let i = 0; i < 22; i++) {
            const gx = x + r() * 512;
            const gy = y + r() * 512;
            const rad = 40 + r() * 90;
            const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, rad);
            g.addColorStop(0, r() > 0.5 ? 'rgba(255,253,244,0.16)' : 'rgba(128,123,112,0.10)');
            g.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = g;
            ctx.fillRect(gx - rad, gy - rad, rad * 2, rad * 2);
          }
          // 细碎颗粒
          for (let i = 0; i < 520; i++) {
            ctx.fillStyle = r() > 0.5 ? 'rgba(255,252,242,0.25)' : 'rgba(108,102,92,0.16)';
            const sx = x + r() * 504;
            const sy = y + r() * 504;
            ctx.fillRect(sx, sy, 1 + r() * 2.2, 1 + r() * 1.4);
          }
          // 轻微拖痕与使用痕迹
          for (let i = 0; i < 5; i++) {
            ctx.strokeStyle = `rgba(95,88,76,${0.03 + r() * 0.05})`;
            ctx.lineWidth = 1.5 + r() * 3;
            ctx.beginPath();
            const sx = x + r() * 512;
            const sy = y + r() * 512;
            ctx.moveTo(sx, sy);
            ctx.quadraticCurveTo(sx + (r() - 0.5) * 160, sy + (r() - 0.5) * 90, sx + (r() - 0.5) * 260, sy + (r() - 0.5) * 140);
            ctx.stroke();
          }
        }
      }
      // 砖缝：暖灰，双线阴缝
      ctx.strokeStyle = '#8c908b';
      ctx.lineWidth = 9;
      ctx.strokeRect(4.5, 4.5, w - 9, h - 9);
      ctx.beginPath();
      ctx.moveTo(512, 0);
      ctx.lineTo(512, h);
      ctx.moveTo(0, 512);
      ctx.lineTo(w, 512);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,252,240,0.32)';
      ctx.lineWidth = 2;
      ctx.strokeRect(11, 11, 490, 490);
      ctx.strokeRect(523, 523, 490, 490);
      noise(ctx, w, h, 88, 800, '#fffdf5', '#6e6658', 1.2);
    },
    { repeat: [3, 5], anisotropy },
  );
}

export function createWallTexture(anisotropy: number) {
  return canvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#ebe7dc';
      ctx.fillRect(0, 0, w, h);
      const r = rng(1103);
      for (let i = 0; i < 90; i++) {
        const x = r() * w;
        const y = r() * h;
        const rad = 20 + r() * 90;
        const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
        g.addColorStop(0, r() > 0.5 ? 'rgba(255,253,246,0.10)' : 'rgba(164,155,138,0.055)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
      noise(ctx, w, h, 41, 900, '#fffef8', '#9b9384', 1.1);
    },
    { repeat: [2, 2], anisotropy },
  );
}

export function createCeilingTexture(anisotropy: number) {
  return canvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#f2efe7';
      ctx.fillRect(0, 0, w, h);
      noise(ctx, w, h, 72, 500, '#ffffff', '#c0b9ab', 1.0);
    },
    { repeat: [2, 2], anisotropy },
  );
}

/** 浅橡木纹：桌面、床板、椅子 */
export function createOakTexture(anisotropy: number, tone = 'light') {
  return canvasTexture(
    512,
    512,
    (ctx, w, h) => {
      const light = tone === 'light' ? '#d5b17b' : '#c59a62';
      const dark = tone === 'light' ? '#b88c55' : '#a37643';
      const base = ctx.createLinearGradient(0, 0, w, 0);
      base.addColorStop(0, light);
      base.addColorStop(0.5, '#d9b784');
      base.addColorStop(1, light);
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      const r = rng(tone === 'light' ? 501 : 502);
      // 长条木纹
      for (let i = 0; i < 130; i++) {
        const x = r() * w;
        const width = 0.7 + r() * 2.4;
        ctx.strokeStyle = r() > 0.45 ? dark : '#e8ca9a';
        ctx.globalAlpha = 0.08 + r() * 0.22;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(x, -20);
        let cx = x;
        for (let y = 0; y <= h + 20; y += 44) {
          cx += (r() - 0.5) * 9;
          ctx.lineTo(cx, y);
        }
        ctx.stroke();
      }
      // 木节
      for (let i = 0; i < 3; i++) {
        const cx = 80 + r() * 350;
        const cy = 80 + r() * 350;
        for (let k = 0; k < 4; k++) {
          ctx.strokeStyle = 'rgba(122,86,47,0.16)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.ellipse(cx, cy, 5 + k * 4, 12 + k * 8, 0.3, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      noise(ctx, w, h, 13, 300, '#f5e3c0', '#8a6238', 0.8);
    },
    { repeat: [1, 1], anisotropy },
  );
}

/** 门板胡桃木纹 */
export function createWalnutTexture(anisotropy: number) {
  return canvasTexture(
    512,
    1024,
    (ctx, w, h) => {
      const base = ctx.createLinearGradient(0, 0, w, 0);
      base.addColorStop(0, '#704225');
      base.addColorStop(0.22, '#7d4b2b');
      base.addColorStop(0.5, '#6d3d23');
      base.addColorStop(0.76, '#7c4a2b');
      base.addColorStop(1, '#693a21');
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      const r = rng(802);
      for (let i = 0; i < 210; i++) {
        const x = r() * w;
        ctx.strokeStyle = r() > 0.5 ? 'rgba(44,22,10,0.24)' : 'rgba(166,108,64,0.18)';
        ctx.lineWidth = 0.6 + r() * 2.3;
        ctx.beginPath();
        ctx.moveTo(x, -10);
        let cx = x;
        for (let y = 0; y <= h + 10; y += 36) {
          cx += (r() - 0.5) * 11;
          ctx.lineTo(cx, y);
        }
        ctx.stroke();
      }
      for (let i = 0; i < 5; i++) {
        const cx = 60 + r() * 380;
        const cy = 90 + r() * 820;
        for (let k = 0; k < 5; k++) {
          ctx.strokeStyle = 'rgba(40,18,8,0.14)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.ellipse(cx, cy, 4 + k * 3, 16 + k * 9, 0.18, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      noise(ctx, w, h, 33, 500, '#c58a5c', '#2f160b', 0.9);
    },
    { anisotropy },
  );
}

/** 图片里辨识度最高的薄荷绿 027 衣柜门：底纹 + 房号圆贴 + 小磁贴贴纸 */
export function createGreenDoor027Texture(anisotropy: number) {
  return canvasTexture(
    512,
    2048,
    (ctx, w, h) => {
      // 烤漆/喷塑的薄荷绿，带一点点竖向明暗和颗粒
      const base = ctx.createLinearGradient(0, 0, w, 0);
      base.addColorStop(0, '#7fa98c');
      base.addColorStop(0.25, '#8eb69a');
      base.addColorStop(0.55, '#82ac90');
      base.addColorStop(0.82, '#8cb497');
      base.addColorStop(1, '#7aa488');
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      const r = rng(27);
      for (let i = 0; i < 90; i++) {
        const x = r() * w;
        const width = 6 + r() * 36;
        ctx.fillStyle = r() > 0.5 ? 'rgba(231,245,233,0.075)' : 'rgba(44,88,64,0.07)';
        ctx.fillRect(x, 0, width, h);
      }
      noise(ctx, w, h, 270, 2600, '#d9ecdc', '#356a4d', 1.3);
      // 边角轻微磨损
      const wear = ctx.createLinearGradient(0, h - 160, 0, h);
      wear.addColorStop(0, 'rgba(40,70,52,0)');
      wear.addColorStop(1, 'rgba(40,70,52,0.20)');
      ctx.fillStyle = wear;
      ctx.fillRect(0, h - 160, w, 160);

      // 黑色圆形房号贴 "027"
      const cx = w * 0.27;
      const cy = h * 0.192;
      const rad = w * 0.235;
      ctx.fillStyle = 'rgba(20,24,22,0.28)';
      ctx.beginPath();
      ctx.arc(cx + 4, cy + 5, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#171a19';
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.10)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, rad - 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#eef1ec';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${Math.round(w * 0.205)}px "Arial Black", "Microsoft YaHei", Arial, sans-serif`;
      ctx.fillText('027', cx - 3, cy + 6);

      // 一枚紫色小爱心贴纸
      const hx = w * 0.16;
      const hy = h * 0.452;
      ctx.fillStyle = '#8078b8';
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(hx, hy + 13);
      ctx.bezierCurveTo(hx - 22, hy - 4, hx - 8, hy - 22, hx, hy - 8);
      ctx.bezierCurveTo(hx + 9, hy - 22, hx + 23, hy - 4, hx, hy + 13);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 红白小圆磁贴两枚
      const magnets: [number, number, string][] = [
        [0.255, 0.572, '#e9e4da'],
        [0.345, 0.580, '#d9d2c5'],
      ];
      for (const [mx, my, col] of magnets) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(w * mx, h * my, w * 0.036, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#b23a30';
        ctx.beginPath();
        ctx.arc(w * mx, h * my, w * 0.021, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f6efe4';
        ctx.font = `700 ${Math.round(w * 0.036)}px Arial, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('2', w * mx, h * my + 1);
      }

      // 左下角一枚灰白色小方标
      const stx = w * 0.115;
      const sty = h * 0.846;
      const s = w * 0.13;
      ctx.fillStyle = '#d9dcd4';
      ctx.strokeStyle = '#4c5650';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(stx, sty, s, s * 1.12, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#6e7872';
      ctx.fillRect(stx + s * 0.18, sty + s * 0.24, s * 0.64, s * 0.12);
      ctx.fillRect(stx + s * 0.18, sty + s * 0.50, s * 0.44, s * 0.1);
      ctx.fillRect(stx + s * 0.18, sty + s * 0.74, s * 0.56, s * 0.1);

      // 中上部的轻微划痕
      for (let i = 0; i < 9; i++) {
        ctx.strokeStyle = `rgba(238,250,240,${0.10 + r() * 0.15})`;
        ctx.lineWidth = 1.2;
        const sx = r() * w;
        const sy = h * (0.15 + r() * 0.7);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + (r() - 0.5) * 90, sy + (r() - 0.5) * 24);
        ctx.stroke();
      }
    },
    { anisotropy },
  );
}

export function createGreenMetalTexture(anisotropy: number) {
  return canvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#86ae92';
      ctx.fillRect(0, 0, w, h);
      noise(ctx, w, h, 17, 900, '#d5e8d8', '#3d6e52', 1.3);
    },
    { repeat: [1, 1], anisotropy },
  );
}

export function createNoticeTexture(anisotropy: number) {
  return canvasTexture(
    420,
    540,
    (ctx, w, h) => {
      ctx.fillStyle = '#f4f1e7';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(178,172,158,0.55)';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, w - 2, h - 2);
      // 顶部蓝条与单位名
      ctx.fillStyle = '#3e6e9b';
      ctx.fillRect(0, 0, w, 12);
      ctx.fillStyle = '#3d5c7c';
      ctx.font = '700 21px "Microsoft YaHei", "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('学 生 宿 舍 温 馨 提 示', w / 2, 48);
      ctx.fillStyle = '#9a3b32';
      ctx.fillRect(w / 2 - 72, 60, 144, 2.5);
      ctx.fillStyle = '#4e4d49';
      ctx.font = '500 13px "Microsoft YaHei", "PingFang SC", sans-serif';
      ctx.textAlign = 'left';
      const lines = [
        '为营造安全、整洁、文明的住宿环境，请同学们',
        '自觉遵守宿舍管理规定，注意以下事项：',
        '一、严禁使用大功率违规电器，人离断电；',
        '二、保持室内卫生，垃圾及时带下楼；',
        '三、贵重物品妥善保管，离开随手关门窗；',
        '四、按时归寝，不夜不归宿，不留宿外来人员；',
        '五、节约用水用电，共同维护公共设施。',
        '　　如有问题请及时联系宿管员或辅导员。',
      ];
      let y = 92;
      for (const line of lines) {
        ctx.fillStyle = '#55534d';
        ctx.fillText(line, 42, y);
        y += 27;
      }
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = 'rgba(105,102,94,0.22)';
        ctx.fillRect(42, y + 2, 240 + (i % 3) * 36, 5);
        y += 17;
      }
      // 红色印章
      ctx.strokeStyle = 'rgba(176,57,47,0.62)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(w - 96, h - 130, 46, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(176,57,47,0.62)';
      ctx.beginPath();
      ctx.arc(w - 96, h - 130, 16, 0, Math.PI * 2);
      ctx.fill();
      // 蓝色页脚
      ctx.fillStyle = '#34638e';
      ctx.fillRect(0, h - 38, w, 38);
      ctx.fillStyle = '#e9eef0';
      ctx.font = '600 14px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('学生宿舍 027 · 住宿须知', w / 2, h - 14);
      // 胶带
      ctx.fillStyle = 'rgba(231,220,190,0.78)';
      ctx.fillRect(w / 2 - 42, -8, 84, 22);
      ctx.fillStyle = 'rgba(231,220,190,0.65)';
      ctx.fillRect(w / 2 - 42, h - 14, 84, 18);
    },
    { anisotropy },
  );
}

export function createFrostedGlassTexture(anisotropy: number, seed = 1, tone: 'cool' | 'warm' = 'cool') {
  return canvasTexture(
    256,
    512,
    (ctx, w, h) => {
      const base = ctx.createLinearGradient(0, 0, 0, h);
      if (tone === 'cool') {
        base.addColorStop(0, '#637179');
        base.addColorStop(0.45, '#7f8b90');
        base.addColorStop(1, '#9da6a6');
      } else {
        base.addColorStop(0, '#7b756b');
        base.addColorStop(1, '#a9a395');
      }
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      const r = rng(seed * 97 + 5);
      for (let i = 0; i < 2600; i++) {
        ctx.fillStyle = r() > 0.5 ? 'rgba(240,246,246,0.16)' : 'rgba(33,43,48,0.14)';
        const s = 0.6 + r() * 2.2;
        ctx.fillRect(r() * w, r() * h, s, s);
      }
      for (let i = 0; i < 14; i++) {
        ctx.fillStyle = `rgba(236,244,244,${0.04 + r() * 0.07})`;
        ctx.fillRect(r() * w, 0, 2 + r() * 9, h);
      }
      // 压花玻璃的隐约竖向压纹
      ctx.strokeStyle = 'rgba(30,40,44,0.10)';
      ctx.lineWidth = 3;
      for (let x = 18; x < w; x += 42) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
    },
    { anisotropy },
  );
}

export function createPlaidTexture(anisotropy: number) {
  return canvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#b6403d';
      ctx.fillRect(0, 0, w, h);
      const step = 42;
      ctx.globalAlpha = 0.55;
      for (let x = 0; x < w; x += step) {
        ctx.fillStyle = '#2f4668';
        ctx.fillRect(x, 0, step * 0.32, h);
      }
      for (let y = 0; y < h; y += step) {
        ctx.fillStyle = '#263b5a';
        ctx.fillRect(0, y, w, step * 0.3);
      }
      ctx.globalAlpha = 0.35;
      for (let x = 0; x < w; x += step) {
        ctx.fillStyle = '#f0e4cd';
        ctx.fillRect(x + step * 0.62, 0, 3, h);
      }
      for (let y = 0; y < h; y += step) {
        ctx.fillStyle = '#f0e4cd';
        ctx.fillRect(0, y + step * 0.66, w, 3);
      }
      ctx.globalAlpha = 1;
      noise(ctx, w, h, 12, 300, '#ffffff', '#1e1712', 1.0);
    },
    { anisotropy },
  );
}

export function createCardboardTexture(anisotropy: number) {
  return canvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#b58e60';
      ctx.fillRect(0, 0, w, h);
      const r = rng(77);
      for (let i = 0; i < 70; i++) {
        ctx.strokeStyle = r() > 0.5 ? 'rgba(219,190,146,0.30)' : 'rgba(92,65,35,0.20)';
        ctx.lineWidth = 1 + r() * 2;
        ctx.beginPath();
        ctx.moveTo(r() * w, r() * h);
        ctx.lineTo(r() * w, r() * h);
        ctx.stroke();
      }
      noise(ctx, w, h, 9, 700, '#e1c79b', '#6f502e', 1.2);
    },
    { anisotropy },
  );
}

export function createTealTexture(anisotropy: number) {
  return canvasTexture(
    512,
    128,
    (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#149b97');
      g.addColorStop(0.5, '#17918d');
      g.addColorStop(1, '#0f7976');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(8,40,40,0.6)';
      ctx.fillRect(0, 0, 30, h);
      ctx.fillRect(w - 30, 0, 30, h);
      ctx.fillStyle = '#e9f1ef';
      ctx.font = '700 25px Arial, sans-serif';
      ctx.save();
      ctx.translate(55, 82);
      ctx.rotate(-0.02);
      ctx.fillText('TBOF', 0, 0);
      ctx.restore();
      const r = rng(19);
      for (let i = 0; i < 40; i++) {
        ctx.strokeStyle = `rgba(230,250,246,${0.05 + r() * 0.12})`;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        const y = r() * h;
        ctx.moveTo(r() * w, y);
        ctx.lineTo(r() * w, y + (r() - 0.5) * 6);
        ctx.stroke();
      }
    },
    { anisotropy },
  );
}

/** 阳台外的天空与树影（画得像虚焦的校园绿化，隔着压花玻璃只露一点颜色） */
export function createBackdropTexture(mode: 'day' | 'dusk', anisotropy: number) {
  return canvasTexture(
    1024,
    640,
    (ctx, w, h) => {
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      if (mode === 'day') {
        sky.addColorStop(0, '#a9c7db');
        sky.addColorStop(0.45, '#d6e3e3');
        sky.addColorStop(0.75, '#e9ebdc');
        sky.addColorStop(1, '#b5c6a3');
      } else {
        sky.addColorStop(0, '#7e88a8');
        sky.addColorStop(0.36, '#d79579');
        sky.addColorStop(0.62, '#f2b57f');
        sky.addColorStop(0.82, '#e8c690');
        sky.addColorStop(1, '#8d8f68');
      }
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);
      const r = rng(mode === 'day' ? 310 : 311);
      if (mode === 'day') {
        const glow = ctx.createRadialGradient(w * 0.7, h * 0.24, 0, w * 0.7, h * 0.24, w * 0.5);
        glow.addColorStop(0, 'rgba(255,250,226,0.65)');
        glow.addColorStop(1, 'rgba(255,250,226,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, w, h);
      } else {
        const glow = ctx.createRadialGradient(w * 0.32, h * 0.56, 0, w * 0.32, h * 0.56, w * 0.48);
        glow.addColorStop(0, 'rgba(255,224,166,0.75)');
        glow.addColorStop(1, 'rgba(255,224,166,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, w, h);
      }
      // 远处楼体剪影
      ctx.fillStyle = mode === 'day' ? 'rgba(158,173,173,0.65)' : 'rgba(92,81,83,0.75)';
      ctx.fillRect(w * 0.02, h * 0.44, w * 0.22, h * 0.34);
      ctx.fillRect(w * 0.8, h * 0.5, w * 0.2, h * 0.28);
      ctx.fillStyle = mode === 'day' ? 'rgba(223,227,208,0.6)' : 'rgba(236,190,142,0.45)';
      for (let i = 0; i < 9; i++) {
        ctx.fillRect(w * 0.045 + (i % 3) * 0.06 * w, h * 0.48 + Math.floor(i / 3) * 0.07 * h, w * 0.032, h * 0.035);
        ctx.fillRect(w * 0.82 + (i % 2) * 0.07 * w, h * 0.54 + Math.floor(i / 2) * 0.055 * h, w * 0.035, h * 0.03);
      }
      // 树冠：由远及近的团簇
      const layers: [string, number, number][] =
        mode === 'day'
          ? [
              ['rgba(94,128,95,0.85)', 0.58, 0.9],
              ['rgba(62,104,74,0.92)', 0.7, 0.86],
              ['rgba(42,83,58,0.95)', 0.84, 0.8],
            ]
          : [
              ['rgba(70,79,62,0.9)', 0.6, 0.88],
              ['rgba(48,62,48,0.94)', 0.72, 0.85],
              ['rgba(31,43,35,0.97)', 0.86, 0.8],
            ];
      for (const [color, top, spread] of layers) {
        ctx.fillStyle = color;
        for (let i = 0; i < 80; i++) {
          const cx = r() * w;
          const base = h * (top + r() * (1 - top) * 0.65);
          const rad = (22 + r() * 62) * spread;
          ctx.beginPath();
          ctx.arc(cx, base, rad, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillRect(0, h * (top + 0.23), w, h);
      }
      // 漏下来的天光
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 30; i++) {
        const gx = r() * w;
        const gy = h * (0.5 + r() * 0.45);
        const rad = 8 + r() * 26;
        const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, rad);
        g.addColorStop(0, mode === 'day' ? 'rgba(240,246,214,0.28)' : 'rgba(255,208,150,0.3)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(gx - rad, gy - rad, rad * 2, rad * 2);
      }
      ctx.globalCompositeOperation = 'source-over';
      noise(ctx, w, h, 3, 1600, '#ffffff', '#1c261c', 2.2);
    },
    { anisotropy },
  );
}

export interface DormMaterials {
  floor: THREE.MeshStandardMaterial;
  wall: THREE.MeshStandardMaterial;
  ceiling: THREE.MeshStandardMaterial;
  baseboard: THREE.MeshStandardMaterial;
  cream: THREE.MeshStandardMaterial;
  creamSoft: THREE.MeshStandardMaterial;
  cabinet: THREE.MeshStandardMaterial;
  chairSeat: THREE.MeshStandardMaterial;
  oak: THREE.MeshStandardMaterial;
  oakDark: THREE.MeshStandardMaterial;
  walnut: THREE.MeshStandardMaterial;
  walnutDark: THREE.MeshStandardMaterial;
  greenMetal: THREE.MeshStandardMaterial;
  greenDoor: THREE.MeshStandardMaterial;
  greenDoorPlain: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  chrome: THREE.MeshStandardMaterial;
  darkMetal: THREE.MeshStandardMaterial;
  black: THREE.MeshStandardMaterial;
  whitePlastic: THREE.MeshStandardMaterial;
  appliance: THREE.MeshStandardMaterial;
  paper: THREE.MeshStandardMaterial;
  notice: THREE.MeshStandardMaterial;
  windowFrame: THREE.MeshStandardMaterial;
  frosted: THREE.MeshStandardMaterial;
  frostedEntry: THREE.MeshStandardMaterial;
  duvetNavy: THREE.MeshStandardMaterial;
  duvetBlue: THREE.MeshStandardMaterial;
  duvetGrey: THREE.MeshStandardMaterial;
  duvetPlaid: THREE.MeshStandardMaterial;
  sheet: THREE.MeshStandardMaterial;
  pillow: THREE.MeshStandardMaterial;
  yellowCloth: THREE.MeshStandardMaterial;
  helmet: THREE.MeshStandardMaterial;
  teal: THREE.MeshStandardMaterial;
  maroon: THREE.MeshStandardMaterial;
  cardboard: THREE.MeshStandardMaterial;
  tape: THREE.MeshStandardMaterial;
  red: THREE.MeshStandardMaterial;
  redLabel: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  orangeLiquid: THREE.MeshStandardMaterial;
  greenBox: THREE.MeshStandardMaterial;
  amberGlass: THREE.MeshStandardMaterial;
  bluePlastic: THREE.MeshStandardMaterial;
  clothWhite: THREE.MeshStandardMaterial;
  clothDark: THREE.MeshStandardMaterial;
  pink: THREE.MeshStandardMaterial;
}

export function createDormMaterials(anisotropy: number): { mats: DormMaterials; doors: { greenDoor027: THREE.CanvasTexture } } {
  const floorMap = createFloorTexture(anisotropy);
  const wallMap = createWallTexture(anisotropy);
  const ceilingMap = createCeilingTexture(anisotropy);
  const oakMap = createOakTexture(anisotropy, 'light');
  const oakDarkMap = createOakTexture(anisotropy, 'dark');
  const walnutMap = createWalnutTexture(anisotropy);
  const greenDoor027 = createGreenDoor027Texture(anisotropy);
  const greenMetalMap = createGreenMetalTexture(anisotropy);
  const noticeMap = createNoticeTexture(anisotropy);
  const frostedMap = createFrostedGlassTexture(anisotropy, 3, 'cool');
  const frostedEntryMap = createFrostedGlassTexture(anisotropy, 8, 'cool');
  const plaidMap = createPlaidTexture(anisotropy);
  const cardboardMap = createCardboardTexture(anisotropy);
  const tealMap = createTealTexture(anisotropy);

  const std = (params: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(params);

  const mats: DormMaterials = {
    floor: std({ map: floorMap, roughness: 0.42, metalness: 0.03, envMapIntensity: 0.5 }),
    wall: std({ map: wallMap, roughness: 0.94, metalness: 0 }),
    ceiling: std({ map: ceilingMap, roughness: 0.96, metalness: 0 }),
    baseboard: std({ color: '#343a3c', roughness: 0.55, metalness: 0.08 }),
    cream: std({ color: '#e7e1d2', roughness: 0.48, metalness: 0.16 }),
    creamSoft: std({ color: '#dcd5c4', roughness: 0.68, metalness: 0.04 }),
    cabinet: std({ color: '#e8e2d3', roughness: 0.56, metalness: 0.06 }),
    chairSeat: std({ color: '#e3cd9c', roughness: 0.52, metalness: 0.04 }),
    oak: std({ map: oakMap, roughness: 0.5, metalness: 0.02, envMapIntensity: 0.5 }),
    oakDark: std({ map: oakDarkMap, roughness: 0.58, metalness: 0.02 }),
    walnut: std({ map: walnutMap, roughness: 0.52, metalness: 0.05 }),
    walnutDark: std({ color: '#4c2c19', roughness: 0.56, metalness: 0.05 }),
    greenMetal: std({ map: greenMetalMap, roughness: 0.44, metalness: 0.2, envMapIntensity: 0.7 }),
    greenDoor: std({ map: greenDoor027, roughness: 0.43, metalness: 0.2, envMapIntensity: 0.7 }),
    greenDoorPlain: std({ map: greenMetalMap, roughness: 0.45, metalness: 0.2, envMapIntensity: 0.7 }),
    steel: std({ color: '#b9bdbe', roughness: 0.3, metalness: 0.82 }),
    chrome: std({ color: '#d7dadb', roughness: 0.16, metalness: 0.95 }),
    darkMetal: std({ color: '#4a5052', roughness: 0.42, metalness: 0.55 }),
    black: std({ color: '#222526', roughness: 0.62, metalness: 0.1 }),
    whitePlastic: std({ color: '#eeece4', roughness: 0.42, metalness: 0.02 }),
    appliance: std({ color: '#f2f1ec', roughness: 0.26, metalness: 0.04, envMapIntensity: 0.7 }),
    paper: std({ color: '#f3f0e6', roughness: 0.9, metalness: 0 }),
    notice: std({ map: noticeMap, roughness: 0.86, metalness: 0 }),
    windowFrame: std({ color: '#9aa0a2', roughness: 0.42, metalness: 0.55 }),
    frosted: std({
      map: frostedMap,
      color: '#dfe7e8',
      roughness: 0.5,
      metalness: 0.06,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      emissive: '#8f9ba0',
      emissiveIntensity: 0.18,
      side: THREE.DoubleSide,
    }),
    frostedEntry: std({
      map: frostedEntryMap,
      color: '#c9d2d5',
      roughness: 0.44,
      metalness: 0.08,
      emissive: '#8796a0',
      emissiveIntensity: 0.22,
    }),
    duvetNavy: std({ color: '#233650', roughness: 0.93, metalness: 0 }),
    duvetBlue: std({ color: '#537591', roughness: 0.92, metalness: 0 }),
    duvetGrey: std({ color: '#79838a', roughness: 0.93, metalness: 0 }),
    duvetPlaid: std({ map: plaidMap, roughness: 0.92, metalness: 0 }),
    sheet: std({ color: '#d8d3c4', roughness: 0.94, metalness: 0 }),
    pillow: std({ color: '#e9e5da', roughness: 0.94, metalness: 0 }),
    yellowCloth: std({ color: '#e4c22a', roughness: 0.86, metalness: 0, side: THREE.DoubleSide }),
    helmet: std({ color: '#efbb1c', roughness: 0.3, metalness: 0.05, envMapIntensity: 0.8 }),
    teal: std({ map: tealMap, roughness: 0.42, metalness: 0.25 }),
    maroon: std({ color: '#5b2730', roughness: 0.55, metalness: 0.12 }),
    cardboard: std({ map: cardboardMap, roughness: 0.9, metalness: 0 }),
    tape: std({ color: '#d8c59e', roughness: 0.62, metalness: 0 }),
    red: std({ color: '#ab362d', roughness: 0.58, metalness: 0.02 }),
    redLabel: std({ color: '#c2483c', roughness: 0.55, metalness: 0.02 }),
    gold: std({ color: '#c9a04e', roughness: 0.32, metalness: 0.65 }),
    orangeLiquid: std({ color: '#d88622', roughness: 0.16, metalness: 0.02, transparent: true, opacity: 0.9, emissive: '#7a3d08', emissiveIntensity: 0.22 }),
    greenBox: std({ color: '#3d9b68', roughness: 0.5, metalness: 0 }),
    amberGlass: std({ color: '#7e4a20', roughness: 0.18, metalness: 0.05 }),
    bluePlastic: std({ color: '#4a7ea8', roughness: 0.45, metalness: 0.04 }),
    clothWhite: std({ color: '#e8e5db', roughness: 0.95, metalness: 0 }),
    clothDark: std({ color: '#2b3138', roughness: 0.94, metalness: 0 }),
    pink: std({ color: '#c87183', roughness: 0.8, metalness: 0 }),
  };
  return { mats, doors: { greenDoor027 } };
}
