/* ============================================================================
   referee.js — 《非常公平公正的裁判》 3D 裁判模拟器（校园项目第四种玩法）
   世界杯小组赛 · 中国队 vs 日本队：你是主裁判，吹哨 / 判罚 / 出牌 / 摆任意球 / 看 VAR。
   零构建、无外部资源：球衣小人、球场、看台、音效全部程序化生成；依赖全局 THREE。
   接入方式一（独立挂载）：RefGame.mount('#game', { onResult, onExit })，自建渲染器/HUD/输入/循环，见 ref_embed.html。
   接入方式二（宿主驱动）：由 game.js 通过 window.__TF_REF_HOOKS 注入渲染器与公共弹层函数，
   暴露 window.RefGame = { enter(role), leave, update, keydown, keyup, setPaused, setRole, mount, scene, cam, debug }。
   身份 role：'ref' 主裁判（默认）/ 'player' 亲自上场踢球（控制中国队球员跑动/带球/传球/射门/抢断）。
   ========================================================================== */
(function () {
'use strict';
var T = window.THREE;
if (!T) return;

var TAU = Math.PI * 2;
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function damp(a, b, k, dt) { return a + (b - a) * (1 - Math.exp(-k * dt)); }
function rand(a, b) { return a + Math.random() * (b - a); }
function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
function $(id) { return document.getElementById(id); }
function setTxt(el, v) { if (el && el._v !== v) { el._v = v; el.textContent = v; } }

/* ============================================================================
   0. 常量 / 球队数据
   ========================================================================== */
var CHN = 0, JPN = 1;
var PX = 34, PZ = 22;                 // 半场长 / 半场宽（68 × 44）
var GOAL_HW = 3.66, GOAL_H = 2.44, GOAL_D = 1.9;
var DIRS = [1, -1];                   // 进攻方向：中国攻 +x，日本攻 -x
var TEAM_NAME = ['中国队', '日本队'];
var TEAM_SHORT = ['CHN', 'JPN'];
var TEAM_ADJ = ['中国', '日本'];
var MATCH_MIN = 80;                   // 虚拟比赛 80 分钟
var MATCH_REAL = 168;                 // 实时 168 秒 = 80 虚拟分钟
var MIN_PER_SEC = MATCH_MIN / MATCH_REAL;
var SWEEP_SPEED = 1.22;               // 任意球瞄准标记摆动速度
var _camMode = 'wide';                // 转播镜头：wide 广角（两侧球门都在画面里）/ follow 跟随近景
var _role = 'ref';                    // 当前身份：'ref' 主裁判 / 'player' 亲自上场踢球
// AI 事件频率：用冷却限制犯规 / 假摔 / 手球，避免一场吹十几次哨显得假（正常一场约 1~3 次犯规、0~1 次假摔、0~1 次手球）
var AI_FOUL_CD = [26, 48];            // 两次 AI 犯规之间的间隔（秒）
var AI_DIVE_CD = [34, 58];            // 两次禁区假摔之间的间隔（秒）
var AI_HAND_CD = [50, 85];            // 两次手球之间的间隔（秒）
var AI_FOUL_ODDS = 0.065;             // 一次贴身对抗演变成犯规的概率
var AI_DIVE_ODDS = 0.028;             // 一次贴身对抗演变成假摔的概率
var _viewW = 0, _viewH = 0;           // 嵌入挂载时的实际视口尺寸（0 = 用 window 尺寸）

var KITS = [
  { shirt: 0xd7262b, shorts: 0xf4f5f7, socks: 0xd7262b, trim: 0xffd45c, gkShirt: 0x2fd07a, gkShorts: 0x16202e, gkSocks: 0x2fd07a,
    skin: [0xf0c49a, 0xe8b487, 0xdfa87c], hair: 0x1a1410, boot: 0x14161c },
  { shirt: 0x1f52d6, shorts: 0x152868, socks: 0x1f52d6, trim: 0xffffff, gkShirt: 0xff8a2b, gkShorts: 0x161b28, gkSocks: 0xff8a2b,
    skin: [0xf2caa6, 0xe9bb92, 0xf4d4b8], hair: 0x14110e, boot: 0xf0f2f6 }
];
var REF_KIT = { shirt: 0xffd23f, shorts: 0x15181f, socks: 0xffd23f, trim: 0x15181f, gkShirt: 0xffd23f, gkShorts: 0x15181f, gkSocks: 0xffd23f,
  skin: [0xe9b98d], hair: 0x18130f, boot: 0x101216 };

var NAMES = [
  ['颜骏', '王大雷', '张琳', '蒋光', '朱辰', '高天', '李源', '徐新', '韦世', '武磊', '林良'],
  ['铃木', '谷口', '板仓', '町田', '伊藤', '守田', '远藤', '镰田', '久保', '上田', '堂安']
];

/* 4-3-3：x = 距本方球门线的进攻向距离，z = 横向站位 */
var FORM = [
  { role: 'GK',  x: 1.6,  z: 0 },
  { role: 'DEF', x: 12.5, z: -15.5 },
  { role: 'DEF', x: 10.5, z: -5.6 },
  { role: 'DEF', x: 10.5, z: 5.6 },
  { role: 'DEF', x: 12.5, z: 15.5 },
  { role: 'MID', x: 22.0, z: -10.5 },
  { role: 'MID', x: 19.5, z: 0 },
  { role: 'MID', x: 22.0, z: 10.5 },
  { role: 'FWD', x: 30.5, z: -12.0 },
  { role: 'FWD', x: 32.5, z: 0 },
  { role: 'FWD', x: 30.5, z: 12.0 }
];

/* ============================================================================
   1. 合成音效（独立 AudioContext：哨声 / 踢球 / 扑救 / 看台 / 黄红牌 / VAR）
   ========================================================================== */
var SND = (function () {
  var ctx = null, master = null, noiseBuf = null, amb = null, ambGain = null, ambTarget = 0.03;
  var on = true;
  function init() {
    if (ctx) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = 0.6; master.connect(ctx.destination);
      var len = Math.floor(ctx.sampleRate * 2.4);
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      var d = noiseBuf.getChannelData(0), last = 0;
      for (var i = 0; i < len; i++) { var w = Math.random() * 2 - 1; last = (last + 0.03 * w) / 1.03; d[i] = w * 0.55 + last * 2.2; }
      // 看台环境底噪（循环）
      var src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      var bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 430; bp.Q.value = 0.55;
      var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1600;
      ambGain = ctx.createGain(); ambGain.gain.value = 0;
      src.connect(bp); bp.connect(lp); lp.connect(ambGain); ambGain.connect(master);
      src.start();
      amb = { g: ambGain };
    } catch (e) { ctx = null; }
  }
  function resume() { init(); try { if (ctx && ctx.state === 'suspended') ctx.resume(); } catch (e) {} }
  function ok() { return !!(ctx && on); }
  function tone(freq, dur, type, vol, slideTo, delay) {
    if (!ok()) return;
    try {
      var t0 = ctx.currentTime + (delay || 0);
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t0);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol || 0.12), t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + dur + 0.04);
    } catch (e) {}
  }
  function noise(dur, vol, freq, q, slideTo, delay) {
    if (!ok()) return;
    try {
      var t0 = ctx.currentTime + (delay || 0);
      var src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      var flt = ctx.createBiquadFilter(); flt.type = 'bandpass'; flt.Q.value = q || 1.1;
      flt.frequency.setValueAtTime(freq || 900, t0);
      if (slideTo) flt.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), t0 + dur);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol || 0.12), t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(flt); flt.connect(g); g.connect(master); src.start(t0); src.stop(t0 + dur + 0.03);
    } catch (e) {}
  }
  function crowd(level, time) {
    if (!ctx || !ambGain) return;
    try {
      var cur = ambGain.gain.value;
      ambGain.gain.cancelScheduledValues(ctx.currentTime);
      ambGain.gain.setValueAtTime(cur, ctx.currentTime);
      ambGain.gain.linearRampToValueAtTime(level, ctx.currentTime + (time || 0.35));
      ambTarget = level;
    } catch (e) {}
  }
  function whistle(long) {
    if (!ok()) return;
    try {
      var dur = long ? 0.62 : 0.34, t0 = ctx.currentTime;
      [0, 1].forEach(function (k) {
        var o = ctx.createOscillator(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
        o.type = 'sine'; o.frequency.setValueAtTime(k ? 3480 : 2760, t0);
        o.frequency.linearRampToValueAtTime(k ? 3620 : 2900, t0 + dur);
        lfo.type = 'sine'; lfo.frequency.value = 39; lg.gain.value = 190;
        lfo.connect(lg); lg.connect(o.frequency); lfo.start(t0); lfo.stop(t0 + dur + 0.05);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(k ? 0.06 : 0.14, t0 + 0.014);
        g.gain.setValueAtTime(k ? 0.05 : 0.12, t0 + dur - 0.05);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + dur + 0.05);
      });
      noise(dur * 0.9, 0.05, 2900, 5.5);
    } catch (e) {}
  }
  function crowdCheer(big) {
    crowd(big ? 0.24 : 0.16, 0.12);
    noise(1.5, big ? 0.2 : 0.12, 1200, 0.7, 1900);
    noise(1.1, 0.1, 2100, 0.8, 2600, 0.10);
    setTimeout(function () { crowd(0.035, 1.4); }, big ? 1700 : 950);
  }
  function crowdBoo() {
    crowd(0.15, 0.1);
    noise(1.2, 0.17, 240, 0.8, 160);
    tone(138, 1.0, 'sawtooth', 0.04, 104);
    setTimeout(function () { crowd(0.035, 1.2); }, 1100);
  }
  function crowdOoh() {
    noise(0.55, 0.13, 620, 0.9, 380);
    noise(0.5, 0.08, 1500, 0.8, 1000, 0.08);
  }
  return {
    resume: resume,
    toggle: function () { on = !on; try { if (master) master.gain.value = on ? 0.6 : 0; } catch (e) {} return on; },
    isOn: function () { return on; },
    ambient: function (lvl) { crowd(lvl == null ? 0.035 : lvl, 0.5); },
    silent: function () { crowd(0.0, 0.25); },
    whistle: whistle,
    ui: function () { tone(660, 0.05, 'triangle', 0.05); },
    click: function () { tone(520, 0.06, 'square', 0.035, 380); },
    beep: function (f) { tone(f || 520, 0.12, 'square', 0.055); },
    kick: function (power) { var p = power || 1; noise(0.08, 0.2 * p, 300, 1.0, 120); tone(150, 0.1, 'triangle', 0.12 * p, 62); },
    body: function () { noise(0.12, 0.2, 260, 0.9, 90); tone(95, 0.14, 'sine', 0.14, 55); },
    catch: function () { noise(0.1, 0.13, 700, 1.2, 350); tone(220, 0.08, 'triangle', 0.07, 160); },
    save: function () { noise(0.16, 0.16, 480, 1.1, 180); tone(180, 0.12, 'triangle', 0.08, 110); },
    post: function () { tone(920, 0.22, 'triangle', 0.16, 860); tone(1480, 0.2, 'sine', 0.1, 1380); noise(0.05, 0.15, 2600, 2); },
    card: function (red) {
      noise(0.16, 0.18, red ? 1500 : 2200, 1.0, red ? 500 : 900);
      tone(red ? 196 : 262, 0.2, 'sawtooth', 0.07, red ? 130 : 200);
    },
    varBeep: function () { tone(880, 0.1, 'square', 0.06); tone(660, 0.1, 'square', 0.06, null, 0.13); tone(880, 0.16, 'square', 0.065, null, 0.26); },
    goal: function () {
      crowdCheer(true);
      [523, 659, 784, 1047].forEach(function (f, i) { tone(f, 0.26, 'triangle', 0.1, null, i * 0.09); });
      noise(0.5, 0.1, 520, 0.8, 1800, 0.05);
    },
    boo: crowdBoo,
    cheer: function (big) { crowdCheer(big); },
    ooh: function () { crowdOoh(); },
    regret: function () { [392, 330, 262].forEach(function (f, i) { tone(f, 0.22, 'triangle', 0.08, null, i * 0.12); }); }
  };
})();

/* ============================================================================
   2. 程序化贴图（球场 / 看台人群 / 广告牌 / 球门网 / 足球 / 校舍）
   ========================================================================== */
function canvasTex(w, h, draw, repeat) {
  var c = document.createElement('canvas'); c.width = w; c.height = h;
  var g = c.getContext('2d'); draw(g, w, h);
  var t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}

function makePitchTexture() {
  var W = 2048, H = 1325;
  var sx = W / (PX * 2), sy = H / (PZ * 2);
  function X(m) { return (m + PX) * sx; }
  function Z(m) { return (m + PZ) * sy; }
  return canvasTex(W, H, function (g) {
    // 割草条纹（沿 x 方向 10 条）
    for (var i = 0; i < 10; i++) {
      g.fillStyle = i % 2 === 0 ? '#3f9e4f' : '#369046';
      g.fillRect(X(-PX + i * 6.8), 0, 6.8 * sx + 1, H);
    }
    // 草皮细纹
    var k, a;
    for (k = 0; k < 2600; k++) {
      g.strokeStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.045)';
      g.lineWidth = 1.2; g.beginPath();
      var rx = Math.random() * W, ry = Math.random() * H, rl = 5 + Math.random() * 12;
      g.moveTo(rx, ry); g.lineTo(rx + rand(-3, 3), ry + rl); g.stroke();
    }
    // 白线
    g.strokeStyle = 'rgba(246,250,246,0.94)'; g.fillStyle = 'rgba(246,250,246,0.94)';
    g.lineWidth = 4.2; g.lineJoin = 'miter';
    var m = 0.28;
    g.strokeRect(X(-PX + m), Z(-PZ + m), (PX * 2 - m * 2) * sx, (PZ * 2 - m * 2) * sy);
    g.beginPath(); g.moveTo(X(0), Z(-PZ + m)); g.lineTo(X(0), Z(PZ - m)); g.stroke();
    // 中圈 / 中点
    g.beginPath(); g.arc(X(0), Z(0), 9.15 * sx, 0, TAU); g.stroke();
    g.beginPath(); g.arc(X(0), Z(0), 0.22 * sx, 0, TAU); g.fill();
    // 两侧禁区 / 小禁区 / 点球点 / 弧顶
    [1, -1].forEach(function (s) {
      var gl = s * PX, edge = s * (PX - 16.5), six = s * (PX - 5.5), px = s * (PX - 11);
      g.strokeRect(X(Math.min(gl, edge)), Z(-20.16), 16.5 * sx, 40.32 * sy);
      g.strokeRect(X(Math.min(gl, six)), Z(-9.16), 5.5 * sx, 18.32 * sy);
      g.beginPath(); g.arc(X(px), Z(0), 0.24 * sx, 0, TAU); g.fill();
      // 禁区弧（只画禁区外部分）
      g.save();
      g.beginPath();
      if (s > 0) g.rect(0, 0, X(edge), H); else g.rect(X(edge), 0, W - X(edge), H);
      g.clip();
      g.beginPath(); g.arc(X(px), Z(0), 9.15 * sx, 0, TAU); g.stroke();
      g.restore();
      // 角球弧
      [-1, 1].forEach(function (zs) {
        var cx = s * PX, cz = zs * PZ;
        g.beginPath(); g.arc(X(cx), Z(cz), 1.0 * sx, 0, TAU); g.stroke();
      });
    });
  });
}

function makeCrowdTexture(seed, dominant) {
  return canvasTex(512, 128, function (g, w, h) {
    g.fillStyle = '#15232f'; g.fillRect(0, 0, w, h);
    var rows = 8, rh = h / rows;
    for (var r = 0; r < rows; r++) {
      g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(0, r * rh + rh - 3, w, 2);
      for (var x = 4; x < w; x += 7.2) {
        var t = Math.random();
        var c;
        if (t < dominant[0]) c = pick(dominant[1]);
        else if (t < 0.9) c = pick(['#e9eef4', '#d9dfe7', '#f4d35e', '#cdd6e0', '#b7c2cf', '#e07a5f', '#8ecae6']);
        else c = '#0f1a26';
        g.fillStyle = c;
        g.beginPath(); g.arc(x + rand(-1.3, 1.3), r * rh + rh * 0.48 + rand(-2.2, 2.2), rand(1.9, 3.1), 0, TAU); g.fill();
        g.fillStyle = 'rgba(0,0,0,0.25)';
        g.fillRect(x - 2.2, r * rh + rh * 0.72, 4.6, rh * 0.24);
      }
    }
    if (seed) { g.fillStyle = 'rgba(0,0,0,0.10)'; g.fillRect(0, 0, w, h); }
  }, [3, 1]);
}

function makeRedCrowdTexture() {
  return canvasTex(512, 128, function (g, w, h) {
    g.fillStyle = '#182632'; g.fillRect(0, 0, w, h);
    var rows = 8, rh = h / rows;
    var reds = ['#d7262b', '#e63946', '#ffd45c', '#f4f5f7', '#c81e1e', '#ff9a3c'];
    var blues = ['#1f52d6', '#3a6fe0', '#ffffff', '#a7c4ff', '#152868'];
    for (var r = 0; r < rows; r++) {
      g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(0, r * rh + rh - 3, w, 2);
      for (var x = 4; x < w; x += 7.2) {
        var t = Math.random(), palette;
        if (x < w * 0.5) palette = t < 0.72 ? reds : blues;
        else palette = t < 0.66 ? blues : reds;
        g.fillStyle = pick(palette);
        g.beginPath(); g.arc(x + rand(-1.3, 1.3), r * rh + rh * 0.48 + rand(-2.2, 2.2), rand(1.9, 3.1), 0, TAU); g.fill();
        g.fillStyle = 'rgba(0,0,0,0.25)';
        g.fillRect(x - 2.2, r * rh + rh * 0.72, 4.6, rh * 0.24);
      }
    }
  }, [2, 1]);
}

function makeBoardTexture(text, bg1, bg2, fg, accent) {
  return canvasTex(640, 80, function (g, w, h) {
    var gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, bg1); gr.addColorStop(1, bg2);
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = accent || 'rgba(255,255,255,0.9)'; g.fillRect(0, 0, w, 4); g.fillRect(0, h - 4, w, 4);
    g.font = '900 46px "Microsoft YaHei UI","PingFang SC",sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = fg; g.fillText(text, w / 2, h / 2 + 3);
  });
}

function makeNetTexture() {
  return canvasTex(128, 128, function (g, w, h) {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,0.82)'; g.lineWidth = 1.5;
    for (var i = 0; i <= w; i += 8) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke();
      g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke();
    }
  }, [7, 4]);
}

function makeBallTexture() {
  return canvasTex(256, 128, function (g, w, h) {
    g.fillStyle = '#f6f8fb'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#1b1e25';
    for (var i = 0; i < 6; i++) {
      var cx = 20 + i * 42 + (i % 2) * 9, cy = i % 2 ? 42 : 86, r = 13;
      g.beginPath();
      for (var k = 0; k < 5; k++) {
        var a = -Math.PI / 2 + k * TAU / 5;
        var x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
        if (k === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.closePath(); g.fill();
    }
    g.strokeStyle = 'rgba(30,40,60,0.35)'; g.lineWidth = 3;
    g.beginPath(); g.arc(128, 64, 112, 0, TAU); g.stroke();
  });
}

function makeSchoolTexture() {
  return canvasTex(1024, 256, function (g, w, h) {
    g.fillStyle = '#9c3f2c'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#b4553f'; g.fillRect(0, 0, w, 20);
    g.fillStyle = '#7e2f20'; g.fillRect(0, h - 26, w, 26);
    for (var r = 0; r < 2; r++) {
      for (var c = 0; c < 14; c++) {
        var x = 26 + c * 72, y = 46 + r * 88;
        g.fillStyle = '#f2ead9'; g.fillRect(x - 4, y - 4, 44, 52);
        g.fillStyle = '#6f8fa8'; g.fillRect(x, y, 36, 44);
        g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x + 4, y + 4, 10, 16);
        g.fillStyle = '#f2ead9'; g.fillRect(x + 16, y, 3, 44); g.fillRect(x, y + 20, 36, 3);
      }
    }
  });
}

/* ============================================================================
   3. 场景搭建
   ========================================================================== */
function matStd(color, rough, extra) {
  var p = { color: color, roughness: rough == null ? 0.82 : rough, metalness: 0.02 };
  if (extra) for (var k in extra) p[k] = extra[k];
  return new T.MeshStandardMaterial(p);
}

var GEO = null;
var BASE_Y = -0.105;          // 模型整体下移，让鞋底贴住草皮
function initGeos() {
  if (GEO) return;
  GEO = {
    torso: new T.CylinderGeometry(0.235, 0.19, 0.56, 12),
    hips: new T.CylinderGeometry(0.2, 0.175, 0.27, 10),
    head: new T.SphereGeometry(0.172, 12, 9),
    hair: new T.SphereGeometry(0.181, 12, 8, 0, TAU, 0, Math.PI * 0.56),
    upperArm: new T.CapsuleGeometry(0.072, 0.15, 3, 8),
    foreArm: new T.CapsuleGeometry(0.06, 0.2, 3, 8),
    thigh: new T.CapsuleGeometry(0.092, 0.26, 3, 8),
    shin: new T.CapsuleGeometry(0.066, 0.19, 3, 8),
    boot: new T.BoxGeometry(0.15, 0.085, 0.29),
    card: new T.BoxGeometry(0.2, 0.3, 0.025)
  };
}

var _humanMats = {};
function hmat(color, rough) {
  var key = color + '_' + (rough || 0.82);
  if (!_humanMats[key]) _humanMats[key] = matStd(color, rough || 0.82);
  return _humanMats[key];
}

/** 关节化低多边形球员：肩 / 肘 / 髋 / 膝 四组关节 + 胶囊体四肢；返回 { root, body, armL/R, elbowL/R, legL/R, kneeL/R, cardMesh } */
function makeHuman(kit, idx, isGK, scale, asRef) {
  initGeos();
  var skinC = kit.skin[idx % kit.skin.length];
  var shirtM = hmat(isGK ? kit.gkShirt : kit.shirt, 0.86);
  var shortsM = hmat(isGK ? kit.gkShorts : kit.shorts, 0.88);
  var socksM = hmat(isGK ? kit.gkSocks : kit.socks, 0.9);
  var skinM = hmat(skinC, 0.72);
  var hairM = hmat(kit.hair, 0.95);
  var bootM = hmat(kit.boot, 0.6);
  var trimM = hmat(kit.trim, 0.8);
  var root = new T.Group();
  var body = new T.Group(); body.position.y = BASE_Y; root.add(body);

  // 躯干（略扁圆柱）+ 短裤
  var torso = new T.Mesh(GEO.torso, shirtM); torso.position.y = 1.36; torso.scale.z = 0.66; torso.castShadow = true; body.add(torso);
  var hips = new T.Mesh(GEO.hips, shortsM); hips.position.y = 1.01; hips.scale.z = 0.74; hips.castShadow = true; body.add(hips);

  // 头 / 头发（按序号微调发型）
  var head = new T.Mesh(GEO.head, skinM); head.position.y = 1.775; head.castShadow = true; body.add(head);
  var hair = new T.Mesh(GEO.hair, hairM); hair.position.y = 1.786; hair.rotation.x = -0.16; hair.scale.set(1, 0.96, 1.05); hair.castShadow = true; body.add(hair);
  if (idx % 3 === 1) { hair.scale.set(1.02, 0.82, 1.02); hair.position.y = 1.806; }
  else if (idx % 3 === 2) { hair.scale.set(1.03, 1.0, 1.07); hair.rotation.x = -0.06; }

  // 手臂：肩关节 → 上臂（球衣袖）→ 肘关节 → 前臂+手（皮肤色）；裁判右臂带红黄牌
  function arm(side) {
    var sh = new T.Group(); sh.position.set(side * 0.295, 1.555, 0);
    var up = new T.Mesh(GEO.upperArm, shirtM); up.position.y = -0.145; up.castShadow = true; sh.add(up);
    var el = new T.Group(); el.position.y = -0.30; sh.add(el);
    var fore = new T.Mesh(GEO.foreArm, skinM); fore.position.y = -0.15; fore.castShadow = false; el.add(fore);
    if (asRef && side > 0) {
      var card = new T.Mesh(GEO.card, hmat(0xffd400, 0.5)); card.position.set(0, -0.34, 0.05); card.visible = false; card.castShadow = false; el.add(card);
      el.userData.card = card;
    }
    return { sh: sh, el: el };
  }
  var aL = arm(-1), aR = arm(1); body.add(aL.sh); body.add(aR.sh);

  // 腿：髋关节 → 大腿（短裤色，盖到膝上）→ 膝关节 → 小腿（球袜）→ 球鞋
  function leg(side) {
    var hip = new T.Group(); hip.position.set(side * 0.115, 0.95, 0);
    var thigh = new T.Mesh(GEO.thigh, shortsM); thigh.position.y = -0.21; thigh.castShadow = true; hip.add(thigh);
    var knee = new T.Group(); knee.position.y = -0.42; hip.add(knee);
    var shin = new T.Mesh(GEO.shin, socksM); shin.position.y = -0.175; shin.castShadow = false; knee.add(shin);
    var boot = new T.Mesh(GEO.boot, bootM); boot.position.set(0, -0.38, 0.048); boot.castShadow = false; knee.add(boot);
    return { hip: hip, knee: knee };
  }
  var lL = leg(-1), lR = leg(1); body.add(lL.hip); body.add(lR.hip);

  if (scale) root.scale.setScalar(scale);
  return {
    root: root, body: body, torso: torso, hips: hips, head: head, hair: hair,
    armL: aL.sh, armR: aR.sh, elbowL: aL.el, elbowR: aR.el,
    legL: lL.hip, legR: lR.hip, kneeL: lL.knee, kneeR: lR.knee,
    phase: 0, kickT: 0, cardMesh: aR.el.userData.card || null
  };
}

/** 程序化人形动作：跑动（髋膝肩肘联动）/ 待机呼吸 / 踢球 / 庆祝 / 倒地。
    o = { speed, phase, kickT, celebT, downT, t, id } —— 全部是关节角速度曲线，不依赖外部动画资源。 */
function humanPose(H, o) {
  var run = clamp((o.speed || 0) / 6.0, 0, 1.12);
  var ph = o.phase || 0, t = o.t || 0, id = o.id || 0;
  var idle = Math.max(0, 1 - run * 3.2);
  var breath = Math.sin(t * 1.9 + id * 1.73) * idle;
  var stepBob = Math.abs(Math.sin(ph)) * 0.042 * run;
  var lean = 0.1 * run + 0.1 * run * run;
  var roll = Math.sin(ph) * 0.055 * run;

  H.body.position.y = BASE_Y + stepBob + breath * 0.006;
  H.body.rotation.x = lean;
  H.body.rotation.z = roll + breath * 0.012;
  H.body.rotation.y = Math.sin(ph) * 0.11 * run;
  H.head.rotation.x = -lean * 0.72 + Math.sin(t * 1.15 + id * 0.9) * 0.035 * idle;
  H.head.rotation.y = Math.sin(t * 0.55 + id * 2.1) * 0.1 * idle;
  H.head.rotation.z = -roll * 0.45;

  // 腿：大腿前后摆，摆动腿屈膝提踵
  var A = 0.5 * run, kneeAmp = run;
  H.legL.rotation.x = -Math.sin(ph) * A;
  H.legR.rotation.x = Math.sin(ph) * A;
  H.kneeL.rotation.x = 0.05 + kneeAmp * (0.5 - 0.5 * Math.cos(ph - 0.55));
  H.kneeR.rotation.x = 0.05 + kneeAmp * (0.5 - 0.5 * Math.cos(ph + Math.PI - 0.55));
  if (idle > 0.02) {
    H.legL.rotation.z = -0.045 * idle; H.legR.rotation.z = 0.045 * idle;
    H.kneeL.rotation.x += 0.1 * idle; H.kneeR.rotation.x += 0.1 * idle;
    H.legL.rotation.x += 0.03 * idle + breath * 0.012; H.legR.rotation.x += -0.03 * idle + breath * 0.012;
  } else { H.legL.rotation.z = 0; H.legR.rotation.z = 0; }

  // 臂：与同侧腿反相摆动，肘部半屈、前摆时更屈
  var swing = (0.42 + 0.3 * run) * run + 0.03 * idle;
  var sL = Math.sin(ph), sR = -sL;
  H.armL.rotation.x = sL * swing + breath * 0.02;
  H.armR.rotation.x = sR * swing - breath * 0.02;
  H.armL.rotation.z = 0.15 + 0.09 * run;
  H.armR.rotation.z = -(0.15 + 0.09 * run);
  H.armL.rotation.y = 0; H.armR.rotation.y = 0;
  H.elbowL.rotation.x = -(0.28 + 1.0 * run + Math.max(0, -sL) * 0.5 * run + 0.06 * idle);
  H.elbowR.rotation.x = -(0.28 + 1.0 * run + Math.max(0, -sR) * 0.5 * run + 0.06 * idle);

  // 踢球：后摆蓄力 → 大腿前甩、小腿弹出 → 随前减速
  if (o.kickT > 0) {
    var th = 1 - clamp(o.kickT / 0.4, 0, 1);
    var back = Math.sin(Math.PI * clamp(th / 0.45, 0, 1));
    var fwd = Math.sin(Math.PI * clamp((th - 0.3) / 0.7, 0, 1));
    H.legR.rotation.x = 0.62 * back - 1.5 * fwd;
    H.kneeR.rotation.x = 0.1 + 1.2 * Math.sin(Math.PI * clamp(th / 0.5, 0, 1)) * (1 - clamp((th - 0.36) / 0.18, 0, 1)) + 0.2 * fwd;
    H.legL.rotation.x = 0.06 - 0.16 * fwd; H.kneeL.rotation.x = 0.12 + 0.3 * fwd;
    H.body.rotation.x = lean + 0.15 * fwd - 0.07 * back;
    H.body.rotation.y = 0.3 * back - 0.32 * fwd;
    H.armL.rotation.x = -0.6 * fwd - 0.15 * back; H.armR.rotation.x = 0.45 * fwd + 0.4 * back;
    H.armL.rotation.z = 0.36 + 0.22 * (back + fwd); H.armR.rotation.z = -(0.36 + 0.22 * (back + fwd));
    H.elbowL.rotation.x = -(0.5 + 0.5 * fwd); H.elbowR.rotation.x = -(0.35 + 0.4 * back);
  }

  // 庆祝：双臂高举挥舞 + 小碎跳 + 转体
  if (o.celebT > 0) {
    var cw = Math.sin(t * 12) * 0.35;
    H.armL.rotation.x = -2.5 - cw; H.armR.rotation.x = -2.5 + cw;
    H.armL.rotation.z = 0.42; H.armR.rotation.z = -0.42;
    H.elbowL.rotation.x = -(0.25 + 0.25 * Math.sin(t * 9)); H.elbowR.rotation.x = -(0.25 - 0.25 * Math.sin(t * 9));
    H.body.position.y = BASE_Y + Math.abs(Math.sin(t * 8.5)) * 0.2;
    H.body.rotation.x = 0.04; H.body.rotation.y = Math.sin(t * 7) * 0.35; H.body.rotation.z = 0;
    H.head.rotation.x = -0.12; H.head.rotation.y = 0;
    H.legL.rotation.x = Math.sin(t * 13) * 0.45; H.legR.rotation.x = -Math.sin(t * 13) * 0.45;
    H.legL.rotation.z = 0; H.legR.rotation.z = 0;
    H.kneeL.rotation.x = 0.22 + 0.45 * Math.max(0, Math.sin(t * 13)); H.kneeR.rotation.x = 0.22 + 0.45 * Math.max(0, -Math.sin(t * 13));
  }

  // 倒地（被放倒 / 假摔）：整身向后倒，手臂摊开
  if (o.downT > 0.02) {
    var d = smooth(clamp(o.downT, 0, 1));
    H.root.rotation.x = d * 1.4;
    H.root.position.y = d * 0.13 + Math.sin(clamp(o.downT, 0, 1) * Math.PI) * 0.06;
    H.body.position.y = BASE_Y; H.body.rotation.set(0, 0, 0);
    H.head.rotation.set(0, 0, 0);
    H.armL.rotation.x = -0.45 - d * 0.35; H.armR.rotation.x = -0.4 - d * 0.3;
    H.armL.rotation.z = 0.5 + d * 0.55; H.armR.rotation.z = -(0.5 + d * 0.55);
    H.elbowL.rotation.x = -0.3; H.elbowR.rotation.x = -0.45;
    H.legL.rotation.x = -0.05 + d * 0.1; H.legR.rotation.x = 0.08 - d * 0.06;
    H.legL.rotation.z = 0; H.legR.rotation.z = 0;
    H.kneeL.rotation.x = 0.12 + d * 0.4; H.kneeR.rotation.x = 0.1 + 0.18 * d;
  }
}

function buildStadium(scene) {
  // 天空 / 雾
  scene.background = new T.Color(0x9dcaf0);
  scene.fog = new T.Fog(0xc0dbf2, 95, 230);
  // 灯光
  var hemi = new T.HemisphereLight(0xeaf4ff, 0x6e8f66, 0.92); scene.add(hemi);
  var sun = new T.DirectionalLight(0xfff4e2, 1.18);
  sun.position.set(34, 58, 26); sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  sun.shadow.camera.left = -46; sun.shadow.camera.right = 46; sun.shadow.camera.top = 40; sun.shadow.camera.bottom = -36;
  sun.shadow.camera.near = 8; sun.shadow.camera.far = 150;
  sun.shadow.bias = -0.0007;
  scene.add(sun); scene.add(sun.target);
  var fill = new T.DirectionalLight(0xbcd7ff, 0.3); fill.position.set(-24, 26, -30); scene.add(fill);

  // 场外草地
  var outer = new T.Mesh(new T.PlaneGeometry(190, 150), matStd(0x2f7e41, 0.96));
  outer.rotation.x = -Math.PI / 2; outer.position.y = -0.03; outer.receiveShadow = true; scene.add(outer);

  // 球场
  var pitchTex = makePitchTexture();
  var pitch = new T.Mesh(new T.PlaneGeometry(PX * 2, PZ * 2), new T.MeshStandardMaterial({ map: pitchTex, roughness: 0.94, metalness: 0 }));
  pitch.rotation.x = -Math.PI / 2; pitch.receiveShadow = true; scene.add(pitch);

  // 球门 + 网
  var netTex = makeNetTexture();
  var postMat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.08, emissive: 0x1b2531 });
  var netMat = new T.MeshBasicMaterial({ map: netTex, transparent: true, opacity: 0.94, side: T.DoubleSide, depthWrite: false });
  var goalNets = {};
  [1, -1].forEach(function (s) {
    var g = new T.Group(); g.position.set(s * PX, 0, 0);
    var pg = new T.CylinderGeometry(0.095, 0.095, GOAL_H, 12);
    [-1, 1].forEach(function (zs) {
      var p = new T.Mesh(pg, postMat); p.position.set(0, GOAL_H / 2, zs * GOAL_HW); p.castShadow = true; g.add(p);
      var bp = new T.Mesh(pg, postMat); bp.position.set(s * GOAL_D, GOAL_H / 2, zs * GOAL_HW); bp.castShadow = true; g.add(bp);
      var topBar = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, GOAL_D, 8), postMat);
      topBar.rotation.z = Math.PI / 2; topBar.position.set(s * GOAL_D / 2, GOAL_H, zs * GOAL_HW); g.add(topBar);
      // 地面底杆（让球网底部有清晰轮廓）
      var ground = new T.Mesh(new T.CylinderGeometry(0.055, 0.055, GOAL_D, 8), postMat);
      ground.rotation.z = Math.PI / 2; ground.position.set(s * GOAL_D / 2, 0.07, zs * GOAL_HW); g.add(ground);
      // 侧网
      var side = new T.Mesh(new T.PlaneGeometry(GOAL_D, GOAL_H), netMat);
      side.rotation.y = Math.PI / 2; side.position.set(s * GOAL_D / 2, GOAL_H / 2, zs * GOAL_HW); g.add(side);
    });
    var bar = new T.Mesh(new T.CylinderGeometry(0.095, 0.095, GOAL_HW * 2 + 0.19, 12), postMat);
    bar.rotation.x = Math.PI / 2; bar.position.set(0, GOAL_H, 0); bar.castShadow = true; g.add(bar);
    var bottomBar = new T.Mesh(new T.CylinderGeometry(0.055, 0.055, GOAL_HW * 2, 8), postMat);
    bottomBar.rotation.x = Math.PI / 2; bottomBar.position.set(s * GOAL_D, 0.07, 0); g.add(bottomBar);
    var back = new T.Mesh(new T.PlaneGeometry(GOAL_HW * 2, GOAL_H), netMat);
    back.rotation.y = Math.PI / 2; back.position.set(s * GOAL_D, GOAL_H / 2, 0); g.add(back);
    var top = new T.Mesh(new T.PlaneGeometry(GOAL_D, GOAL_HW * 2), netMat);
    top.rotation.x = Math.PI / 2; top.position.set(s * GOAL_D / 2, GOAL_H, 0); g.add(top);
    scene.add(g);
    goalNets[s] = { root: g, back: back, top: top, pulse: 0 };
  });

  // 广告牌
  var boards = [
    ['非常公平公正的裁判', '#0d2036', '#143253', '#ffd45c', '#ffd45c'],
    ['FEEL THE GAME', '#123c6b', '#1b5a99', '#ffffff', '#7fe3ff'],
    ['电子榨菜 · 校园杯', '#3a2110', '#5a3112', '#ffe1a6', '#ffb347'],
    ['LIVE · PLAY · LEAD', '#0f2c2b', '#164a45', '#8decce', '#8decce'],
    ['文翁石室', '#7e241c', '#a53226', '#ffe6b8', '#ffd45c'],
    ['中国队 加油！', '#8f1d22', '#c22a2f', '#ffffff', '#ffd45c'],
    ['WORLD CUP · 小组赛', '#16233c', '#22345a', '#ffd45c', '#ffffff'],
    ['RULE · MOVE · FEEL', '#1f2a12', '#37451c', '#d5fc57', '#d5fc57']
  ];
  var boardMats = boards.map(function (b) { return new T.MeshStandardMaterial({ map: makeBoardTexture(b[0], b[1], b[2], b[3], b[4]), roughness: 0.55 }); });
  [-1, 1].forEach(function (side, si) {
    for (var i = 0; i < 9; i++) {
      var m = new T.Mesh(new T.BoxGeometry(7.55, 0.95, 0.12), boardMats[(i + si * 3) % boardMats.length]);
      m.position.set(-30.2 + i * 7.55, 0.5, side * 23.4); m.rotation.y = side > 0 ? Math.PI : 0; scene.add(m);
    }
    // 底线后广告牌
    for (var j = 0; j < 5; j++) {
      var b = new T.Mesh(new T.BoxGeometry(0.12, 0.95, 7.3), boardMats[(j + si * 2 + 1) % boardMats.length]);
      b.position.set(side * 38.2, 0.5, -12.4 + j * 6.2 + 2.4); b.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2; scene.add(b);
    }
  });

  // 看台（四面：南北长边 + 东西球门后）
  var crowdRed = makeRedCrowdTexture();
  var crowdMix = makeCrowdTexture(1, [0.55, ['#d7262b', '#ffd45c', '#f4f5f7', '#1f52d6']]);
  var concrete = matStd(0x39434f, 0.95);
  function stand(cx, cz, width, depth, height, rotY, crowdTex, dirOut) {
    var grp = new T.Group(); grp.position.set(cx, 0, cz); grp.rotation.y = rotY;
    // 看台斜面（局部坐标：-z 为靠球场前缘）
    var slopeLen = Math.hypot(depth, height);
    var ang = Math.atan2(height, depth);
    var crowdMat = new T.MeshStandardMaterial({ map: crowdTex, roughness: 0.95 });
    var slope = new T.Mesh(new T.PlaneGeometry(width, slopeLen), crowdMat);
    slope.rotation.x = -Math.PI / 2 + ang;
    slope.position.set(0, height / 2 + 0.55, -depth / 2 - 0.7);
    grp.add(slope);
    // 前挡墙
    var wall = new T.Mesh(new T.BoxGeometry(width, 1.1, 0.5), concrete); wall.position.set(0, 0.55, -0.75); grp.add(wall);
    // 底部结构
    var base = new T.Mesh(new T.BoxGeometry(width, 0.5, depth + 1.2), matStd(0x2a333e, 0.95)); base.position.set(0, 0.22, -depth / 2 - 0.7); grp.add(base);
    // 后墙 + 顶棚
    var backH = height + 1.5;
    var back = new T.Mesh(new T.BoxGeometry(width, backH, 0.5), matStd(0x2d3742, 0.95)); back.position.set(0, backH / 2, -depth - 1.3); grp.add(back);
    var roof = new T.Mesh(new T.BoxGeometry(width + 1, 0.28, depth + 2.2), matStd(0x1c2530, 0.8)); roof.position.set(0, height + 2.5, -depth / 2 - 0.9); roof.rotation.x = -0.06; grp.add(roof);
    // 顶棚立柱
    for (var i = -2; i <= 2; i++) {
      var col = new T.Mesh(new T.BoxGeometry(0.22, height + 2.5, 0.22), concrete); col.position.set(i * width * 0.24, (height + 2.5) / 2, -depth - 1.3); grp.add(col);
    }
    scene.add(grp);
    return grp;
  }
  // 看台（四面：南北长边 + 东西球门后）。stand 局部 -z 是「远离球场」方向，所以每面看台要把局部 -z 转向场外。
  stand(0, -33.4, 86, 9.5, 5.6, 0, crowdRed);
  stand(0, 33.4, 86, 9.5, 5.6, Math.PI, crowdMix);
  stand(-42.2, 0, 62, 7.5, 4.4, Math.PI / 2, crowdRed);
  stand(42.2, 0, 62, 7.5, 4.4, -Math.PI / 2, crowdMix);

  // 北侧校舍（文翁石室）+ 匾额（从摄像机方向可见）
  var schoolMat = new T.MeshStandardMaterial({ map: makeSchoolTexture(), roughness: 0.9 });
  var school = new T.Mesh(new T.BoxGeometry(52, 13, 6), [schoolMat, schoolMat, matStd(0x7e2f20, 0.9), schoolMat, schoolMat, matStd(0x7e2f20, 0.9)]);
  school.position.set(0, 13.5, -48); scene.add(school);
  var signTex = canvasTex(768, 160, function (g, w, h) {
    g.fillStyle = '#7c231b'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#ffd45c'; g.lineWidth = 8; g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = '#ffe2a0'; g.font = '900 104px "STKaiti","KaiTi","Microsoft YaHei",serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('文 翁 石 室', w / 2, h / 2 + 6);
  });
  var sign = new T.Mesh(new T.PlaneGeometry(20, 4.2), new T.MeshBasicMaterial({ map: signTex })); sign.position.set(0, 21.6, -44.8); scene.add(sign);
  // 校舍后树冠
  for (var ti = 0; ti < 10; ti++) {
    var tx = -44 + ti * 9.6 + rand(-1.5, 1.5), tz = -55 - rand(0, 6);
    var trunk = new T.Mesh(new T.CylinderGeometry(0.28, 0.36, 4.5, 6), matStd(0x5b4632, 0.95)); trunk.position.set(tx, 2.2, tz); scene.add(trunk);
    var crown = new T.Mesh(new T.ConeGeometry(2.6, 7.5, 7), matStd(0x2f7a43, 0.95)); crown.position.set(tx, 8.4, tz); scene.add(crown);
  }

  // 四角灯塔
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (c) {
    var g = new T.Group(); g.position.set(c[0] * 39.5, 0, c[1] * 27.5);
    var pole = new T.Mesh(new T.CylinderGeometry(0.2, 0.32, 16, 8), matStd(0x9aa4b0, 0.55)); pole.position.y = 8; g.add(pole);
    var lamp = new T.Mesh(new T.BoxGeometry(4.6, 1.7, 0.55), new T.MeshBasicMaterial({ color: 0xfff7dc })); lamp.position.y = 16.5; g.add(lamp);
    var lampBack = new T.Mesh(new T.BoxGeometry(4.9, 2.0, 0.3), matStd(0x2a333e, 0.8)); lampBack.position.set(0, 16.5, -0.35); g.add(lampBack);
    for (var r = 0; r < 2; r++) for (var c2 = 0; c2 < 4; c2++) {
      var dot = new T.Mesh(new T.CircleGeometry(0.22, 10), new T.MeshBasicMaterial({ color: 0xfffdf2 }));
      dot.position.set(-1.65 + c2 * 1.1, 16.1 + r * 0.8, 0.29); g.add(dot);
    }
    g.lookAt(0, 4, 0);
    scene.add(g);
  });

  // 足球
  var ballMat = new T.MeshStandardMaterial({ map: makeBallTexture(), roughness: 0.42, metalness: 0.02 });
  var ball = new T.Mesh(new T.SphereGeometry(0.22, 20, 14), ballMat); ball.castShadow = true; scene.add(ball);

  return { goalNets: goalNets, ball: ball };
}

/* ============================================================================
   4. 运行时对象 / 初始化
   ========================================================================== */
var F = null;                // __TF_REF_HOOKS
var _embedded = null;        // mount() 返回的独立实例（同一页面只允许一个）
var _winBound = false;       // bindUi 的 window 级监听只挂一次
var R = null;                // runtime（首次 enter 时初始化）
var built = false;

function initRuntime() {
  if (built && R) return;
  built = true;
  var scene = new T.Scene();
  var world = buildStadium(scene);
  var cam = new T.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 400);
  cam.position.set(0, 23, 33); cam.lookAt(0, 0, 0);

  // 球员（两队各 11 人 + 主裁判）
  var players = [], index = 0;
  for (var team = 0; team < 2; team++) {
    for (var i = 0; i < FORM.length; i++) {
      var f = FORM[i], isGK = f.role === 'GK';
      var H = makeHuman(KITS[team], i, isGK, 1.06);
      scene.add(H.root);
      var p = {
        id: index++, team: team, idx: i, role: f.role, name: NAMES[team][i], isGK: isGK,
        bx: f.x, bz: f.z, x: 0, z: 0, speed: 0, vx: 0, vz: 0, faceX: 0, faceZ: 0, phase: 0,
        down: 0, downT: 0, downTimer: 0, yc: 0, active: true, sentOff: false,
        aiT: rand(0.4, 0.9), tackleCd: 0, H: H,
        diveT: 0, diveDir: 0, diveZ: 0, celebT: 0, isKeeperDive: false, runAmp: 0
      };
      players.push(p);
    }
  }
  // 主裁判
  var refH = makeHuman(REF_KIT, 0, true, 1, true);
  scene.add(refH.root);
  var ref = { H: refH, x: 0, z: 5.5, yaw: 0, speed: 0, phase: 0, armUp: 0, whistle: 0, cardColor: 0, cardOn: false };

  // 摆球标记 / 瞄准准星
  var markGroup = new T.Group();
  var ringMat = new T.MeshBasicMaterial({ color: 0xffd45c, transparent: true, opacity: 0.95, side: T.DoubleSide, depthWrite: false });
  var ring = new T.Mesh(new T.RingGeometry(0.62, 0.82, 40), ringMat); ring.rotation.x = -Math.PI / 2; markGroup.add(ring);
  var ring2 = new T.Mesh(new T.RingGeometry(0.84, 0.9, 40), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, side: T.DoubleSide, depthWrite: false }));
  ring2.rotation.x = -Math.PI / 2; markGroup.add(ring2);
  var dot = new T.Mesh(new T.CircleGeometry(0.16, 20), new T.MeshBasicMaterial({ color: 0xffd45c, transparent: true, opacity: 0.9 }));
  dot.rotation.x = -Math.PI / 2; markGroup.add(dot);
  markGroup.visible = false; scene.add(markGroup);

  var aimGroup = new T.Group();
  var aimMat = new T.MeshBasicMaterial({ color: 0xffe066, depthTest: false, transparent: true, opacity: 0.98 });
  var aimRing = new T.Mesh(new T.TorusGeometry(0.34, 0.055, 8, 28), aimMat); aimRing.rotation.y = Math.PI / 2; aimGroup.add(aimRing);
  var aimCore = new T.Mesh(new T.CircleGeometry(0.07, 16), new T.MeshBasicMaterial({ color: 0xffffff, depthTest: false })); aimCore.rotation.y = Math.PI / 2; aimGroup.add(aimCore);
  var aimLine = new T.Mesh(new T.BoxGeometry(0.02, 0.9, 0.045), new T.MeshBasicMaterial({ color: 0xffd45c, depthTest: false, transparent: true, opacity: 0.8 }));
  aimLine.position.y = -0.62; aimGroup.add(aimLine);
  aimGroup.visible = false; aimGroup.renderOrder = 30; scene.add(aimGroup);

  // 彩带（进球庆祝）
  var confetti = [];
  var cCols = [0xd7262b, 0xffd45c, 0xffffff, 0x1f52d6, 0xff8a3c];
  for (var c = 0; c < 70; c++) {
    var cm = new T.Mesh(new T.PlaneGeometry(0.14, 0.08), new T.MeshBasicMaterial({ color: cCols[c % cCols.length], side: T.DoubleSide }));
    cm.visible = false; cm.matrixAutoUpdate = true; scene.add(cm);
    confetti.push({ m: cm, life: 0, vx: 0, vy: 0, vz: 0, rx: 0, rz: 0 });
  }

  R = {
    scene: scene, cam: cam, world: world, players: players, ref: ref,
    mark: markGroup, aim: aimGroup, confetti: confetti, goalNets: world.goalNets, ballMesh: world.ball,
    state: null, keys: {}, padHold: {}, dirtyUi: true, rafId: 0, active: false
  };
  R.state = newState();
  bindUi();
}

function newState() {
  return {
    state: 'idle', stateT: 0, t: 0, clock: 0, score: [0, 0], kickTeam: 0,
    ball: { x: 0, z: 0, y: 0.22, vx: 0, vz: 0, mode: 'loose', owner: null, lastTeam: 0, claimCd: 0 },
    incident: null, decision: null, fk: null, shot: null, goal: null, cardFx: null,
    stats: { calls: 0, fair: 0, biasChn: 0, biasJpn: 0, yc: [0, 0], rc: [0, 0], varChn: 0, varJpn: 0, goalsChn: 0, goalsJpn: 0 },
    feed: [], feedSeq: 0,
    camDes: { px: 0, py: 23, pz: 33, tx: 0, ty: 0, tz: 0, fov: 38, rate: 4.5 },
    capT: 0, bigT: 0, panelOpts: [], pendingVar: null, abandonTeam: -1, forceOutcome: null,
    aiFoulCd: 12, aiDiveCd: 20, aiHandCd: 32,
    uiModeSeen: '', firstKick: true,
    role: 'ref', pcId: -1, pcOverrideT: 0, stamina: 100, pcShotT: 0, forcePlayerOutcome: null,
    pstats: { shots: 0, passes: 0, tackles: 0, dist: 0, goalsBy: [] }
  };
}

/* ============================================================================
   5. 比赛状态工具
   ========================================================================== */
function activeOf(team) { return R.players.filter(function (p) { return p.team === team && p.active; }); }
function gkOf(team) { return R.players.find(function (p) { return p.team === team && p.isGK && p.active; }) || null; }
function nearestTo(x, z, filter) {
  var best = null, bd = 1e9;
  for (var i = 0; i < R.players.length; i++) {
    var p = R.players[i]; if (!p.active || p.down > 0.5) continue; if (filter && !filter(p)) continue;
    var d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}
function nearestOpp(p, maxD) {
  var best = null, bd = maxD == null ? 1e9 : maxD;
  for (var i = 0; i < R.players.length; i++) {
    var q = R.players[i]; if (!q.active || q.team === p.team || q.down > 0.5) continue;
    var d = Math.hypot(q.x - p.x, q.z - p.z);
    if (d < bd) { bd = d; best = q; }
  }
  return best;
}
function ownGoalX(team) { return -DIRS[team] * PX; }     // 本方球门 x
function attackGoalX(team) { return DIRS[team] * PX; }   // 进攻球门 x

function formationPos(p, out) {
  var dir = DIRS[p.team], b = R.state.ball, ownX = -dir * PX;
  if (p.isGK) {
    out.x = ownX + dir * 1.1; out.z = clamp(b.z * 0.22, -2.8, 2.8); return;
  }
  var off = p.role === 'DEF' ? -14.5 : (p.role === 'MID' ? -4.5 : 8.5);
  var tx = b.x + dir * off;
  var maxX = dir * (PX - 2.6), minX = ownX + dir * 5;
  tx = dir > 0 ? clamp(tx, minX, maxX) : clamp(tx, maxX, minX);
  var tz = clamp(p.bz * 0.72 + clamp(b.z, -17, 17) * 0.26 + (p.role === 'FWD' ? 0 : 0), -19.4, 19.4);
  if (p.role === 'DEF' && Math.abs(tz) < 1.6) tz = tz < 0 ? -2.2 : 2.2;
  out.x = tx; out.z = tz;
}

function resetFormation(kickTeam) {
  var S = R.state;
  for (var i = 0; i < R.players.length; i++) {
    var p = R.players[i];
    p.down = 0; p.downT = 0; p.downTimer = 0; p.speed = 0; p.diveT = 0; p.celebT = 0; p.tackleCd = 0.5; p.kickT = 0; p.diveDir = 0;
    p.x = -DIRS[p.team] * PX + DIRS[p.team] * (p.isGK ? 1.1 : clamp(p.bx * 0.5, 4.5, 30));
    if (p.role === 'FWD' && p.idx === 9) { p.x = -DIRS[p.team] * 1.2; p.z = 0; }
    p.z = p.bz * 0.72;
    p.faceX = DIRS[p.team]; p.faceZ = 0; p.phase = 0; p.H.root.rotation.set(0, 0, 0); p.H.root.position.set(p.x, 0, p.z);
    p.runAmp = 0;
  }
  var b = S.ball; b.x = 0; b.z = 0; b.y = 0.22; b.vx = b.vz = 0; b.mode = 'loose'; b.owner = null; b.claimCd = 0; b.lastTeam = kickTeam; b.noChaseT = 0; b.noChase = -1;
  R.ref.x = 0; R.ref.z = 5.2; R.ref.yaw = 0; R.ref.armUp = 0; R.ref.cardOn = false; R.ref.whistle = 0;
}

function recordCall(favorTeam, fair, text) {
  var S = R.state, st = S.stats;
  st.calls++;
  if (fair) st.fair++;
  else if (favorTeam === CHN) st.biasChn++;
  else if (favorTeam === JPN) st.biasJpn++;
  var min = Math.min(MATCH_MIN, Math.floor(S.clock));
  S.feed.unshift({ min: min, text: text, cls: fair ? 'fair' : (favorTeam === CHN ? 'bias' : 'biasJ') });
  if (S.feed.length > 6) S.feed.length = 6;
  S.feedSeq++;
  R.dirtyUi = true;
}
function fairnessPct() {
  var st = R.state.stats;
  if (!st.calls) return 100;
  return Math.round(100 * st.fair / st.calls);
}

/* ============================================================================
   6. 界面同步（提示条 / 判罚面板 / 字幕 / 判罚记录）
   ========================================================================== */
var TIPS = {
  intro: ['主裁判就位', '公平公正这一块，放心！不会有黑哨的'],
  kickoff: ['中圈开球', '比赛即将继续'],
  play: ['主裁判执法中', '空格 / 「吹哨」可随时吹停并判任意球 · 犯规、假摔、手球时会弹出判罚'],
  incident: ['有人倒地了！', '吹哨判罚（空格 / 「吹哨」）· 或者示意继续（F / 「继续比赛」）'],
  decision: ['判罚时刻', '按数字键 1-4 或点击选项 · 你的判罚就是最终判罚'],
  card: ['出示牌', '把牌举到头顶上方……'],
  place: ['摆放任意球点', 'A/D 左右 · W/S 前后（或点方向键）· 空格 / 「就这吧」确定'],
  aim: ['准备主罚', '看准角度！空格 / 「射门」出脚'],
  shot: ['起脚！', '球飞向球门……'],
  goal: ['球进了！', '全场沸腾'],
  var: ['VAR 回看中', 'VAR 认为这是一个有效进球，建议判定进球有效'],
  ended: ['比赛结束', '']
};

function syncUi() {
  var S = R.state, st = S.state, el = $('hud-ref');
  if (el) {
    el.setAttribute('data-st', st);
    if (el.getAttribute('data-role') !== S.role) el.setAttribute('data-role', S.role);
  }
  var isP = S.role === 'player';
  var tip = isP ? (PLAYER_TIPS[st] || ['上场踢球', 'WASD 移动 · Shift 冲刺 · 空格 射门/抢断 · F 传球 · E 换人'])
                : (TIPS[st] || ['', '']);
  var tipTitle = tip[0], tipHtml = tip[1];
  if (!isP && st === 'aim' && S.fk) tipHtml = S.fk.isPenalty
    ? (S.fk.team === CHN ? '点球！看准角度，空格 / 「射门」出脚' : '日本队点球…… 门将，靠你了')
    : (S.fk.team === CHN ? '「你就照那个角踢」· 看准角度，空格 / 「射门」出脚，放心大胆踢' : '日本队任意球…… 看准角度出脚，有我在');
  setTxt($('refTipTitle'), tipTitle);
  var t2 = $('refTipTxt');
  if (t2 && t2._v !== tipHtml) { t2._v = tipHtml; t2.textContent = tipHtml; }
  // 面板显示状态
  if (st !== 'decision' && st !== 'var') hidePanel();
  renderFeed();
}
function renderFeed() {
  var S = R.state, box = $('refFeed');
  if (!box || !R.dirtyUi) return;
  R.dirtyUi = false;
  box.innerHTML = '';
  for (var i = 0; i < Math.min(4, S.feed.length); i++) {
    var f = S.feed[i];
    var d = document.createElement('div');
    d.className = 'rf-item ' + f.cls + (i === 0 ? ' new' : '');
    d.innerHTML = '<i class="rf-min">' + f.min + "'</i><span>" + f.text + '</span>';
    box.appendChild(d);
  }
}

function caption(text, dur, cls) {
  var el = $('refCaption'); if (!el) return;
  el.innerHTML = text;
  el.className = 'ref-caption show ' + (cls || '');
  R.state.capT = dur || 2.0;
}
function hideCaption() {
  var el = $('refCaption'); if (el) el.className = 'ref-caption';
  R.state.capT = 0;
}
function bigText(html, cls, dur) {
  var el = $('refBig'); if (!el) return;
  el.innerHTML = html;
  el.className = 'ref-big show ' + (cls || '');
  R.state.bigT = dur || 1.4;
}
function hideBig() {
  var el = $('refBig'); if (el) el.className = 'ref-big';
  R.state.bigT = 0;
}

function renderPanel(cfg) {
  var el = $('refPanel'); if (!el) return;
  $('refPanelKicker').textContent = cfg.kicker || '';
  $('refPanelTitle').textContent = cfg.title || '';
  $('refPanelSub').innerHTML = cfg.sub || '';
  var box = $('refPanelOpts'); box.innerHTML = '';
  var fns = [];
  (cfg.options || []).forEach(function (o, i) {
    fns.push(o.fn);
    var b = document.createElement('button');
    b.className = 'rp-opt';
    b.setAttribute('data-opt', i);
    b.innerHTML = '<kbd>' + (i + 1) + '</kbd><span class="rp-ol"><b>' + o.label + '</b><small>' + (o.hint || '') + '</small></span>' + (o.tag ? '<em class="rp-tag ' + (o.tagCls || '') + '">' + o.tag + '</em>' : '');
    box.appendChild(b);
  });
  $('refPanelFoot').innerHTML = cfg.foot || '';
  el.className = 'ref-panel' + (cfg.cls ? ' ' + cfg.cls : '');
  R.state.panelOpts = fns;
}
function hidePanel() {
  var el = $('refPanel');
  if (el) el.className = 'ref-panel hidden';
  if (R && R.state) R.state.panelOpts = [];
  R && (R.dirtyPanel = false);
}
function chooseOpt(i) {
  var S = R.state, fn = S.panelOpts && S.panelOpts[i];
  if (!fn || S.panelBusy) return;
  S.panelBusy = true;
  SND.click();
  hidePanel(); S.panelOpts = [];
  try { fn(); } catch (e) { if (window.console) console.error(e); }
  S.panelBusy = false;
}

/* ============================================================================
   7. 状态机：开局 / 开球 / 判罚 / 出牌 / 任意球 / 射门 / 进球 / VAR / 结算
   ========================================================================== */
function setState(s) {
  var S = R.state;
  S.state = s; S.stateT = 0;
  syncUi();
}

function hideMarkers() {
  if (R.mark) R.mark.visible = false;
  if (R.aim) R.aim.visible = false;
}

function resetAllPlayers() {
  for (var i = 0; i < R.players.length; i++) {
    var p = R.players[i];
    p.active = true; p.sentOff = false; p.yc = 0; p.down = 0; p.downT = 0; p.downTimer = 0; p.diveT = 0; p.diveDir = 0; p.celebT = 0;
    p.speed = 0; p.kickT = 0; p.tackleCd = 0; p.aiT = rand(0.4, 0.9);
    p.H.root.visible = true; p.H.root.rotation.set(0, 0, 0);
  }
  var rf = R.ref; rf.x = 0; rf.z = 5.2; rf.yaw = 0; rf.armUp = 0; rf.whistle = 0; rf.cardOn = false;
  if (rf.H.cardMesh) rf.H.cardMesh.visible = false;
}

function startMatch() {
  var S = R.state;
  S.role = _role;
  S.pcId = -1; S.pcOverrideT = 0; S.stamina = 100; S.pcShotT = 0; S.forcePlayerOutcome = null;
  S.pstats = { shots: 0, passes: 0, tackles: 0, dist: 0, goalsBy: [] };
  if (R) { R.keys = {}; R.padHold = {}; R.padDir = [0, 0]; R.btnSprint = false; }
  S.state = 'intro'; S.stateT = 0; S.t = 0; S.clock = 0; S.score = [0, 0]; S.kickTeam = CHN;
  S.ball = { x: 0, z: 0, y: 0.22, vx: 0, vz: 0, mode: 'loose', owner: null, lastTeam: CHN, claimCd: 0 };
  S.incident = null; S.decision = null; S.fk = null; S.shot = null; S.goal = null; S.cardFx = null; S.pendingGoal = null;
  S.abandonTeam = -1; S.varWait = 0; S.varAfter = null; S.forceOutcome = null; S.capT = 0; S.bigT = 0; S.panelBusy = false;
  S.aiFoulCd = 12; S.aiDiveCd = 20; S.aiHandCd = 32;
  S.stats = { calls: 0, fair: 0, biasChn: 0, biasJpn: 0, yc: [0, 0], rc: [0, 0], varChn: 0, varJpn: 0, goalsChn: 0, goalsJpn: 0 };
  S.feed = []; S.feedSeq++;
  resetAllPlayers();
  resetFormation(CHN);
  hidePanel(); hideMarkers(); hideCaption(); hideBig();
  for (var i = 0; i < R.confetti.length; i++) { R.confetti[i].life = 0; R.confetti[i].m.visible = false; }
  R.dirtyUi = true;
  SND.resume(); SND.ambient(0.035);
  setState('intro');
  if (S.role === 'player') {
    bigText('上场踢球！', 'title', 2.2);
    caption('世界杯小组赛 · 中国队 <i>VS</i> 日本队 · 你就是场上的关键先生', 2.4, 'intro');
  } else {
    bigText('非常公平公正的裁判', 'title', 2.2);
    caption('世界杯小组赛 · 中国队 <i>VS</i> 日本队', 2.4, 'intro');
  }
}

function updateIntro(dt) {
  var S = R.state;
  if (S.stateT > 2.1) doKickoff(CHN, true);
}

function doKickoff(team, first) {
  var S = R.state;
  S.kickTeam = team;
  resetFormation(team);
  hidePanel(); hideMarkers(); hideCaption(); hideBig();
  setState('kickoff');
  if (!first) caption('中圈开球', 1.0);
}
function updateKickoff(dt) {
  var S = R.state;
  if (S.stateT > 0.85) beginPlay();
}
function beginPlay() {
  var S = R.state;
  var kt = S.kickTeam;
  var taker = null, bd = 1e9;
  for (var i = 0; i < R.players.length; i++) {
    var p = R.players[i];
    if (!p.active || p.team !== kt || p.isGK) continue;
    var d = Math.hypot(p.x - 0, p.z - 0) + (p.role === 'FWD' ? 0 : 4);
    if (d < bd) { bd = d; taker = p; }
  }
  S.ball.x = 0; S.ball.z = 0; S.ball.y = 0.22; S.ball.vx = S.ball.vz = 0;
  if (taker) { taker.x = -DIRS[kt] * 0.7; taker.z = 0.2; taker.faceX = DIRS[kt]; taker.faceZ = 0; giveBall(taker); }
  setState('play');
}

function confettiBurst(gx, gz) {
  for (var i = 0; i < R.confetti.length; i++) {
    var c = R.confetti[i];
    c.life = rand(1.0, 1.9);
    c.m.visible = true;
    c.m.position.set(gx + rand(-3.2, 3.2), rand(1.5, 5.5), gz + rand(-4.5, 4.5));
    c.vx = rand(-2.2, 2.2); c.vy = rand(2.5, 6.2); c.vz = rand(-3.0, 3.0);
    c.rx = rand(-6, 6); c.rz = rand(-6, 6);
  }
}

/* ---------- 判罚面板 ---------- */
function zoneText(x, z) {
  if (Math.abs(x) > 18) return x > 0 ? '日本队禁区一带' : '中国队禁区一带';
  if (Math.abs(x) > 8) return x > 0 ? '前场 · 日本队半场' : '后场 · 中国队半场';
  return '中场附近';
}

function openIncidentDecision(inc) {
  var S = R.state, cfg;
  if (inc.type === 'foul') {
    var o = inc.offender, v = inc.victim, tO = o.team, tV = v.team;
    var inBox = Math.abs(inc.x) > 18.2 && Math.abs(inc.z) < 20;
    cfg = {
      kicker: '判罚时刻 · 按数字键或点击', title: '犯规！怎么判？',
      sub: '<b>' + o.name + '</b>（' + TEAM_NAME[tO] + '）放倒了 <b>' + v.name + '</b>（' + TEAM_NAME[tV] + '）· ' + zoneText(inc.x, inc.z) + (inBox ? ' · <em class="rp-hot">禁区内！</em>' : ''),
      options: [
        { label: inBox ? ('判点球！' + TEAM_ADJ[tV] + '主罚') : ('判犯规 · 任意球给' + TEAM_ADJ[tV]), hint: inBox ? '按规则：禁区犯规＝点球，你还能亲自摆球点' : '按规则执法：受害方获得任意球，位置还能自己摆', tag: '公正', tagCls: 'fair',
          fn: function () { recordCall(-1, true, '判犯规 · ' + (inBox ? '点球给' : '任意球给') + TEAM_ADJ[tV]); if (inBox) awardPenalty(tV); else awardFreeKick(tV, inc.x, inc.z); } },
        { label: '判假摔！黄牌给' + v.name, hint: '「很明显的假摔」· 任意球给' + TEAM_ADJ[tO], tag: '偏哨', tagCls: 'bias',
          fn: function () { recordCall(tO, false, '判假摔 · 黄牌给' + v.name + '（' + TEAM_ADJ[tV] + '）'); showCard(v, 'y', function () { awardFreeKick(tO, inc.x, inc.z); }); } },
        { label: '红牌罚下 ' + o.name, hint: '严格执法：直接红牌 + ' + (inBox ? '点球给' : '任意球给') + TEAM_ADJ[tV], tag: '严厉', tagCls: 'warn',
          fn: function () { recordCall(-1, true, '红牌罚下 ' + o.name + '（' + TEAM_ADJ[tO] + '）'); showCard(o, 'r', function () { if (inBox) awardPenalty(tV); else awardFreeKick(tV, inc.x, inc.z); }); } },
        { label: '不判罚 · 继续比赛', hint: '双手一摊：有利进攻，接着踢', tag: '算了', tagCls: 'none', fn: function () { playOn(); } }
      ],
      foot: '任意球点可以自己摆 · 出牌后会自动切到慢镜头'
    };
  } else if (inc.type === 'dive') {
    var dv = inc.victim, df = inc.offender || nearestOpp(dv, 99);
    cfg = {
      kicker: '判罚时刻 · 按数字键或点击', title: '假摔还是点球？',
      sub: '<b>' + dv.name + '</b>（' + TEAM_NAME[dv.team] + '）在禁区里倒地，' + (df ? '<b>' + df.name + '</b>（' + TEAM_NAME[df.team] + '）贴上来了' : '身边没人') + ' · ' + zoneText(inc.x, inc.z),
      options: [
        { label: '判假摔！黄牌给' + dv.name, hint: '「无可争议的假摔」· 任意球给' + TEAM_ADJ[df ? df.team : 1 - dv.team], tag: '公正', tagCls: 'fair',
          fn: function () { recordCall(-1, true, '判假摔 · 黄牌给' + dv.name + '（' + TEAM_ADJ[dv.team] + '）'); showCard(dv, 'y', function () { awardFreeKick(df ? df.team : 1 - dv.team, inc.x, inc.z); }); } },
        { label: '判点球！' + TEAM_ADJ[dv.team] + '主罚', hint: '「这明明就是点球！」· 全场都看在眼里', tag: '偏哨', tagCls: 'bias',
          fn: function () { recordCall(dv.team, false, '判点球（' + dv.name + ' 禁区倒地）'); awardPenalty(dv.team); } },
        { label: '红牌罚下假摔的' + dv.name, hint: '假摔零容忍：红牌 + 任意球给' + TEAM_ADJ[df ? df.team : 1 - dv.team], tag: '严厉', tagCls: 'warn',
          fn: function () { recordCall(-1, true, '红牌罚下假摔的' + dv.name + '（' + TEAM_ADJ[dv.team] + '）'); showCard(dv, 'r', function () { awardFreeKick(df ? df.team : 1 - dv.team, inc.x, inc.z); }); } },
        { label: '不判罚 · 继续比赛', hint: '摆手示意：起来吧，接着踢', tag: '算了', tagCls: 'none', fn: function () { playOn(); } }
      ],
      foot: '「假摔啊，无可争议的假摔」——也可以装作没看见'
    };
  } else if (inc.type === 'handball') {
    var ho = inc.offender, hv = inc.victim;
    cfg = {
      kicker: '判罚时刻 · 按数字键或点击', title: '球打在手臂上！',
      sub: '<b>' + ho.name + '</b>（' + TEAM_NAME[ho.team] + '）在禁区里疑似手球，<b>' + hv.name + '</b>（' + TEAM_NAME[hv.team] + '）的射门被挡住 · ' + zoneText(inc.x, inc.z),
      options: [
        { label: '判点球！' + TEAM_ADJ[hv.team] + '主罚', hint: '禁区手球＝点球 + 黄牌', tag: '公正', tagCls: 'fair',
          fn: function () { recordCall(-1, true, '判手球点球（' + ho.name + '）'); showCard(ho, 'y', function () { awardPenalty(hv.team); }); } },
        { label: '没看见 · 继续比赛', hint: '「手球？什么手球？」· 比赛继续', tag: '偏哨', tagCls: 'bias',
          fn: function () { recordCall(ho.team, false, '没看见 ' + ho.name + ' 的手球'); playOn(); } },
        { label: '反判！进攻方手球', hint: '「违规啊手球啊你」· 任意球给' + TEAM_ADJ[ho.team], tag: '偏哨', tagCls: 'bias',
          fn: function () { recordCall(ho.team, false, '反判进攻方手球（' + hv.name + '）'); awardFreeKick(ho.team, inc.x, inc.z); } },
        { label: '红牌罚下' + ho.name + ' + 点球', hint: '禁区故意手球：红点套餐', tag: '严厉', tagCls: 'warn',
          fn: function () { recordCall(-1, true, '红点套餐：红牌罚下' + ho.name); showCard(ho, 'r', function () { awardPenalty(hv.team); }); } }
      ],
      foot: '「我故意找茬都说不出门将手球这种话」——除非他真的手球了'
    };
  } else {
    // manual
    cfg = {
      kicker: '主动吹哨 · 按数字键或点击', title: '你吹停了比赛',
      sub: '球在 ' + zoneText(inc.x, inc.z) + '，没有明显犯规——但你说了算。给谁任意球？',
      options: [
        { label: '判中国队任意球', hint: '「我选择中国队从这踢」· 位置还能自己摆', tag: '偏哨', tagCls: 'bias',
          fn: function () { recordCall(CHN, false, '没有犯规，硬判给中国队任意球'); awardFreeKick(CHN, inc.x, inc.z); } },
        { label: '判日本队任意球', hint: '「公平公正这一块」· 给日本队球权', tag: '偏哨', tagCls: 'biasJ',
          fn: function () { recordCall(JPN, false, '没有犯规，判给日本队任意球'); awardFreeKick(JPN, inc.x, inc.z); } },
        { label: '继续比赛', hint: '吹了个寂寞，摆手示意继续', tag: '算了', tagCls: 'none', fn: function () { continuePlay(); } }
      ],
      foot: '主动吹哨给中国队任意球＝偏哨；位置随便摆，甚至可以摆到禁区弧顶'
    };
  }
  S.decision = cfg;
  S.state = 'decision'; S.stateT = 0;
  renderPanel(cfg);
  syncUi();
}

function openManualDecision() {
  var S = R.state;
  if (S.state !== 'play') return;
  SND.whistle(false); R.ref.whistle = 0.55;
  var b = S.ball;
  S.incident = { type: 'manual', x: clamp(b.x, -26, 26), z: clamp(b.z, -19, 19), t: 0 };
  hidePanel();
  openIncidentDecision(S.incident);
}

function whistleIncident() {
  var S = R.state, inc = S.incident;
  if (S.state !== 'incident' || !inc) return;
  SND.whistle(false); R.ref.whistle = 0.55;
  openIncidentDecision(inc);
}

function continuePlay() {
  var S = R.state;
  var p = nearestTo(S.ball.x, S.ball.z, function (q) { return !q.isGK && q.down < 0.5; });
  if (p) giveBall(p, true);
  setState('play');
}
function playOn() {
  var S = R.state, inc = S.incident;
  S.incident = null; S.decision = null; hidePanel();
  if (inc && inc.victim) inc.victim.downTimer = Math.min(inc.victim.downTimer, 0.65);
  var p = null;
  if (inc && inc.victim) p = nearestTo(S.ball.x, S.ball.z, function (q) { return q.team === inc.victim.team && !q.isGK && q.down < 0.5; });
  if (p) giveBall(p, true);
  setState('play');
}

/* ---------- 红黄牌 ---------- */
function sendOff(player) {
  player.active = false; player.sentOff = true; player.down = 0; player.celebT = 0; player.speed = 0;
  player.H.root.visible = false;
  var b = R.state.ball;
  if (b.owner === player) { b.mode = 'loose'; b.owner = null; b.vx = rand(-1, 1); b.vz = rand(-1, 1); }
}
function showCard(player, color, cb) {
  var S = R.state;
  if (!player || !player.active) { if (cb) cb(); return; }
  var col = color, second = false;
  if (col === 'y') {
    if (player.yc >= 1) { col = 'r'; second = true; }
    else player.yc = 1;
  }
  if (col === 'y') S.stats.yc[player.team]++;
  else { S.stats.rc[player.team]++; sendOff(player); }
  var inc = S.incident;
  S.cardFx = {
    player: player, color: col, second: second, t: 0, dur: col === 'r' ? 2.15 : 1.8, cb: cb || null,
    x: inc ? inc.x : player.x, z: inc ? inc.z : player.z, sounded: false, bigShown: false, done: false
  };
  S.incident = null; S.decision = null; S.decisionShown = false;
  hidePanel(); hideMarkers();
  S.state = 'card'; S.stateT = 0;
  if (activeOf(player.team).length < 7 && S.abandonTeam < 0) S.abandonTeam = player.team;
  syncUi();
}
function updateCard(dt) {
  var S = R.state, fx = S.cardFx; if (!fx) return;
  fx.t += dt;
  var rf = R.ref;
  // 裁判站到事发点旁边，面向镜头举牌
  rf.x = damp(rf.x, clamp(fx.x - 0.9, -28, 28), 14, dt);
  rf.z = damp(rf.z, clamp(fx.z + 2.0, -19, 19), 14, dt);
  rf.yaw = damp(rf.yaw, 0, 14, dt);
  rf.armUp = smooth(clamp(fx.t / 0.42, 0, 1));
  rf.cardOn = fx.t > 0.32;
  if (!fx.sounded && fx.t > 0.28) {
    fx.sounded = true;
    SND.card(fx.color === 'r');
    setTimeout(function () {
      if (fx.color === 'r') { if (fx.player.team === JPN) SND.cheer(true); else SND.boo(); }
      else { if (fx.player.team === JPN) SND.ooh(); else SND.boo(); }
    }, 160);
  }
  if (!fx.bigShown && fx.t > 0.3) {
    fx.bigShown = true;
    var cardTxt = fx.color === 'r' ? (fx.second ? '两黄变一红！' : '红牌！') : '黄牌！';
    var pl = fx.player;
    bigText('<span class="big-card ' + fx.color + '"></span>' + cardTxt + '<small>' + TEAM_NAME[pl.team] + ' · ' + pl.name + '</small>', 'cardbig ' + fx.color, 1.5);
  }
  if (fx.t >= fx.dur && !fx.done) {
    fx.done = true;
    rf.cardOn = false; rf.armUp = 0;
    S.cardFx = null; hideBig();
    if (S.abandonTeam >= 0) { endMatch('abandoned', S.abandonTeam); return; }
    if (fx.cb) fx.cb();
  }
}

/* ---------- 任意球 / 点球 ---------- */
function clampSpot(team, x, z) {
  var dir = DIRS[team];
  var bx = clamp(x, -29, 29), bz = clamp(z, -19.5, 19.5);
  if (dir > 0) bx = Math.min(bx, 17); else bx = Math.max(bx, -17);   // 不摆进对方禁区
  if (dir > 0) bx = Math.max(bx, -25); else bx = Math.min(bx, 25);
  return { x: bx, z: bz };
}

function awardFreeKick(team, x, z) {
  var S = R.state;
  S.incident = null; S.decision = null; S.cardFx = null;
  var sp = clampSpot(team, x, z);
  S.fk = { team: team, x: sp.x, z: sp.z, isPenalty: false, sweep: 0, sweepDir: 1, t: 0, kicker: null, keeper: null };
  preparePlace();
}

function awardPenalty(team) {
  var S = R.state;
  S.incident = null; S.decision = null;
  S.fk = { team: team, x: DIRS[team] * (PX - 11), z: 0, isPenalty: true, sweep: 0, sweepDir: 1, t: 0, kicker: pickKicker(team), keeper: null };
  prepareAim();
}

function pickKicker(team) {
  var list = activeOf(team).filter(function (p) { return !p.isGK; });
  list.sort(function (a, b) { return (b.role === 'FWD' ? 1 : 0) - (a.role === 'FWD' ? 1 : 0) || b.idx - a.idx; });
  return list[0] || activeOf(team)[0] || null;
}

function preparePlace() {
  var S = R.state, fk = S.fk, dir = DIRS[fk.team];
  var k = pickKicker(fk.team);
  fk.kicker = k;
  if (k) {
    k.x = fk.x - dir * 1.15; k.z = fk.z + 0.18; k.speed = 0; k.faceX = dir; k.faceZ = 0; k.down = 0; k.downTimer = 0;
  }
  var kp = gkOf(1 - fk.team);
  if (kp) { kp.x = dir * (PX - 1.0); kp.z = 0; kp.speed = 0; kp.faceX = -dir; kp.faceZ = 0; kp.down = 0; kp.downTimer = 0; }
  S.ball.x = fk.x; S.ball.z = fk.z; S.ball.y = 0.22; S.ball.vx = S.ball.vz = 0; S.ball.mode = 'loose'; S.ball.owner = null;
  R.mark.visible = true; R.aim.visible = false;
  R.ref.x = fk.x - dir * 2.4; R.ref.z = fk.z + 2.4; R.ref.yaw = 0;
  setState('place');
  caption('任意球！' + TEAM_NAME[fk.team] + '获得球权 · 裁判亲自摆球', 1.8, '');
}

function updatePlace(dt) {
  var S = R.state, fk = S.fk; if (!fk) return;
  var k = R.keys, ph = R.padHold;
  var mx = ((k.KeyD || k.ArrowRight || ph.right) ? 1 : 0) - ((k.KeyA || k.ArrowLeft || ph.left) ? 1 : 0);
  var mz = ((k.KeyS || k.ArrowDown || ph.down) ? 1 : 0) - ((k.KeyW || k.ArrowUp || ph.up) ? 1 : 0);
  if (mx || mz) {
    var sp = clampSpot(fk.team, fk.x + mx * 7.2 * dt, fk.z + mz * 7.2 * dt);
    fk.x = sp.x; fk.z = sp.z;
    sfxTickPlace(dt);
  }
  var dir = DIRS[fk.team];
  S.ball.x = fk.x; S.ball.z = fk.z;
  if (fk.kicker) { fk.kicker.x = fk.x - dir * 1.15; fk.kicker.z = fk.z + 0.18; fk.kicker.faceX = dir; fk.kicker.faceZ = 0; }
  R.ref.x = fk.x - dir * 2.4; R.ref.z = fk.z + 2.4;
}
var _placeSfxT = 0;
function sfxTickPlace(dt) { _placeSfxT -= dt; if (_placeSfxT <= 0) { _placeSfxT = 0.22; SND.click(); } }

function confirmPlace() {
  var S = R.state; if (S.state !== 'place' || !S.fk) return;
  SND.click();
  prepareAim();
}

function lineUpSetPiece() {
  var S = R.state, fk = S.fk, dir = DIRS[fk.team], defTeam = 1 - fk.team, goalX = dir * PX;
  var attackers = activeOf(fk.team).filter(function (p) { return !p.isGK && p !== fk.kicker; });
  var defenders = activeOf(defTeam).filter(function (p) { return !p.isGK; });
  var kp = gkOf(defTeam);
  if (!kp) { kp = defenders.shift() || null; if (kp) kp.isKeeperNow = true; }
  fk.keeper = kp;
  function place(p, x, z, fx, fz) {
    if (!p) return;
    p.x = clamp(x, -PX + 0.6, PX - 0.6); p.z = clamp(z, -PZ + 0.6, PZ - 0.6);
    p.speed = 0; p.down = 0; p.downTimer = 0; p.diveT = 0; p.celebT = 0; p.faceX = fx; p.faceZ = fz; p.phase = 0; p.tackleCd = 2;
  }
  var k = fk.kicker;
  if (k) place(k, fk.x - dir * (fk.isPenalty ? 1.7 : 1.15), fk.z + 0.16, dir, 0);
  if (kp) place(kp, goalX - dir * 0.42, 0, -dir, 0);
  if (fk.isPenalty) {
    // 点球：除主罚与门将外，所有人退到禁区外
    for (var i = 0; i < attackers.length; i++) place(attackers[i], dir * (16.6 - (i % 2) * 1.2), -7 + i * 3.3, dir, 0);
    for (var j = 0; j < defenders.length; j++) place(defenders[j], dir * (16.2 - (j % 2) * 1.0), -7.2 + j * 3.2, dir, 0);
  } else {
    var dx = goalX - fk.x, dz = 0 - fk.z, len = Math.hypot(dx, dz) || 1;
    var ux = dx / len, uz = dz / len, px = -uz, pz = ux;
    // 人墙：最多 4 名防守队员，距球 9.2m
    var wallN = Math.min(4, defenders.length);
    for (var w = 0; w < wallN; w++) {
      var off = (w - (wallN - 1) / 2) * 1.05;
      place(defenders[w], fk.x + ux * 9.2 + px * off, fk.z + uz * 9.2 + pz * off, -ux, -uz);
    }
    for (var d = wallN; d < defenders.length; d++) place(defenders[d], goalX - dir * (3.4 + (d - wallN) * 1.2), (d - wallN - 1) * 3.4, -dir, 0);
    // 进攻方：2~3 人埋伏禁区
    for (var a = 0; a < attackers.length; a++) {
      if (a < 3) place(attackers[a], goalX - dir * (5.2 + a * 0.8), (a - 1) * 4.0, dir, 0);
      else place(attackers[a], fk.x + dir * (4.5 + (a - 3) * 1.2), clamp(fk.z + (a % 2 ? 8 : -8), -17, 17), dir, 0);
    }
  }
  S.ball.x = fk.x; S.ball.z = fk.z; S.ball.y = 0.22; S.ball.mode = 'loose'; S.ball.owner = null; S.ball.vx = S.ball.vz = 0;
  R.mark.visible = false;
  R.ref.x = fk.x - dir * 2.6; R.ref.z = fk.z + 3.0; R.ref.yaw = 0;
}

function prepareAim() {
  var S = R.state, fk = S.fk;
  hidePanel();
  lineUpSetPiece();
  fk.sweep = 0; fk.sweepDir = 1; fk.t = 0;
  R.aim.visible = true;
  setState('aim');
  SND.ambient(0.05);
}

function updateAim(dt) {
  var S = R.state, fk = S.fk; if (!fk) return;
  fk.sweep += dt * SWEEP_SPEED * fk.sweepDir;
  if (fk.sweep >= 1) { fk.sweep = 1; fk.sweepDir = -1; }
  if (fk.sweep <= -1) { fk.sweep = -1; fk.sweepDir = 1; }
  var dir = DIRS[fk.team], goalX = dir * PX;
  R.aim.position.set(goalX - dir * 0.32, 1.38, fk.sweep * 3.02);
  if (fk.kicker) { fk.kicker.phase += dt * 2.0; }
}

function resolveKick(team, u, isPenalty) {
  var S = R.state;
  if (S.forceOutcome) { var fo = S.forceOutcome; S.forceOutcome = null; return fo; }
  var au = Math.abs(u), gp;
  if (team === CHN) gp = isPenalty ? 0.9 : 0.88 - 0.16 * au;
  else gp = isPenalty ? 0.3 : 0.14 - 0.07 * au;
  var r = Math.random();
  if (r < gp) return 'goal';
  r -= gp;
  if (r < 0.05) return 'post';
  if (r < 0.05 + (team === CHN ? 0.04 : 0.24)) return 'wide';
  return 'save';
}

function kickBall() {
  var S = R.state, fk = S.fk; if (S.state !== 'aim' || !fk) return;
  var dir = DIRS[fk.team], goalX = dir * PX;
  var out = resolveKick(fk.team, fk.sweep, fk.isPenalty);
  var az = fk.sweep * 3.02;
  R.aim.visible = false;
  var sh = {
    t: 0, team: fk.team, taker: fk.kicker, keeper: fk.keeper, isPenalty: fk.isPenalty, isOpen: false, outcome: out,
    from: { x: fk.x, z: fk.z }, dur: 0.72 + Math.hypot(goalX - fk.x, fk.z) * 0.016,
    arc: fk.isPenalty ? 0.22 : clamp(0.9 + Math.hypot(goalX - fk.x, fk.z) * 0.02, 0.9, 2.2)
  };
  if (out === 'goal') {
    sh.to = { x: goalX + dir * 0.62, y: clamp(0.7 + Math.abs(fk.sweep) * 1.0, 0.5, 2.05), z: clamp(az, -3.1, 3.1) };
    sh.keeperDiveDir = sh.to.z >= 0 ? -1 : 1;      // 门将扑错方向
    sh.arc *= 0.42;
  } else if (out === 'save') {
    var kz = clamp(az * 0.82, -2.9, 2.9);
    sh.to = { x: goalX - dir * 0.7, y: 1.02, z: kz };
    sh.keeperDiveDir = kz >= 0 ? 1 : -1;
    sh.arc *= 0.62;
  } else if (out === 'post') {
    sh.to = { x: goalX - dir * 0.05, y: 1.72, z: (az >= 0 ? 1 : -1) * (GOAL_HW + 0.03) };
    sh.keeperDiveDir = az >= 0 ? 1 : -1; sh.arc *= 0.7;
  } else {
    sh.to = { x: goalX + dir * 1.8, y: 1.45, z: (az >= 0 ? 1 : -1) * (GOAL_HW + 1.1 + rand(0, 1.3)) };
    sh.keeperDiveDir = az >= 0 ? 1 : -1; sh.arc *= 0.8;
  }
  if (sh.taker) { sh.taker.kickT = 0.42; sh.taker.phase = 0; }
  SND.kick(1);
  S.shot = sh; S.fk = null;
  setState('shot');
}

/* ---------- 运动战射门 / 传球 / 抢断 ---------- */
function aiShoot(p) {
  var S = R.state, dir = DIRS[p.team], goalX = dir * PX;
  var keeper = gkOf(1 - p.team) || nearestTo(goalX, 0, function (q) { return q.team !== p.team; });
  var defNear = nearestOpp(p, 5.2);
  var inBoxShot = Math.abs(p.x) > 19.5;
  var r = Math.random(), outcome;
  var handChance = (defNear && inBoxShot && S.role !== 'player' && S.aiHandCd <= 0) ? 0.018 : 0;
  if (defNear && inBoxShot && r < handChance) { outcome = 'hand'; S.aiHandCd = rand(AI_HAND_CD[0], AI_HAND_CD[1]); }
  else {
    r -= handChance;
    if (r < 0.28) outcome = 'goal';
    else if (r < 0.63) outcome = 'save';
    else if (r < 0.85) outcome = 'wide';
    else outcome = 'post';
  }
  var from = { x: p.x + dir * 0.45, z: p.z };
  var dist = Math.hypot(goalX - from.x, from.z);
  var sh = {
    t: 0, team: p.team, taker: p, keeper: keeper, isOpen: true, outcome: outcome, from: from,
    dur: outcome === 'hand' ? 0.34 : 0.62 + dist * 0.017, arc: clamp(0.3 + dist * 0.02, 0.3, 1.4), defNear: defNear
  };
  var az = rand(-2.75, 2.75);
  if (outcome === 'goal') { sh.to = { x: goalX + dir * 0.6, y: rand(0.65, 1.95), z: az }; sh.keeperDiveDir = az >= 0 ? -1 : 1; sh.arc *= 0.35; }
  else if (outcome === 'save') { sh.to = { x: goalX - dir * 0.7, y: 1.0, z: clamp(az * 0.8, -2.8, 2.8) }; sh.keeperDiveDir = az >= 0 ? 1 : -1; sh.arc *= 0.6; }
  else if (outcome === 'post') { sh.to = { x: goalX - dir * 0.05, y: 1.7, z: (az >= 0 ? 1 : -1) * (GOAL_HW + 0.03) }; sh.keeperDiveDir = az >= 0 ? 1 : -1; sh.arc *= 0.65; }
  else if (outcome === 'hand') { sh.to = { x: defNear.x, y: 1.3, z: defNear.z }; sh.keeperDiveDir = 1; sh.arc = 0.12; }
  else { sh.to = { x: goalX + dir * 1.7, y: 1.4, z: (az >= 0 ? 1 : -1) * (GOAL_HW + 1.1 + rand(0, 1.6)) }; sh.keeperDiveDir = az >= 0 ? 1 : -1; sh.arc *= 0.8; }
  p.kickT = 0.4;
  SND.kick(1);
  S.ball.mode = 'loose'; S.ball.owner = null;
  S.shot = sh;
  setState('shot');
}

function giveBall(p, quiet) {
  var S = R.state, b = S.ball;
  if (!p || !p.active) return;
  b.mode = 'owned'; b.owner = p; b.vx = 0; b.vz = 0; b.claimCd = 0.18; b.lastTeam = p.team; b.noChaseT = 0;
  b.x = p.x + (p.faceX || 0) * 0.55; b.z = p.z + (p.faceZ || 1) * 0.55; b.y = 0.22;
  p.aiT = p.isGK ? 0.55 : rand(0.4, 0.85);
  p.tackleCd = Math.max(p.tackleCd, 0.25);
  S.incident = null;
}

function passTo(p, m) {
  var b = R.state.ball;
  var dx = m.x - p.x, dz = m.z - p.z, d = Math.hypot(dx, dz) || 1;
  var spd = 16.5 + rand(0, 3.6);
  b.mode = 'loose'; b.owner = null;
  b.x = p.x + dx / d * 0.62; b.z = p.z + dz / d * 0.62;
  b.vx = dx / d * spd; b.vz = dz / d * spd; b.y = 0.22; b.claimCd = 0.16; b.lastTeam = p.team;
  b.noChase = p.id; b.noChaseT = 0.42;
  p.aiT = 0.55; p.kickT = 0.32;
  SND.kick(0.55);
}

function gkPass(p) {
  var dir = DIRS[p.team];
  var mates = R.players.filter(function (q) { return q.active && q.team === p.team && !q.isGK && q.down < 0.5; });
  if (!mates.length) {
    // 没人了：直接大脚往前开
    var b = R.state.ball; b.mode = 'loose'; b.owner = null; b.vx = dir * 18; b.vz = rand(-4, 4); b.claimCd = 0.25;
    p.aiT = 1.2; return;
  }
  var best = null, bs = -1e9;
  for (var i = 0; i < mates.length; i++) {
    var m = mates[i], o = nearestOpp(m, 99);
    var open = o ? Math.hypot(o.x - m.x, o.z - m.z) : 9;
    var fwd = (m.x - p.x) * dir;
    var sc = open * 0.8 + fwd * 0.22 - Math.abs(m.x) * 0.04 + rand(0, 3);
    if (sc > bs) { bs = sc; best = m; }
  }
  p.aiT = 1.4;
  passTo(p, best);
}

/* ---------- 事件触发 ---------- */
function triggerFoul(offender, victim) {
  var S = R.state, b = S.ball;
  victim.down = 1; victim.downT = 0; victim.downTimer = 1.8; victim.speed = 0; victim.kickT = 0; victim.celebT = 0;
  b.mode = 'loose'; b.owner = null; b.x = victim.x + DIRS[victim.team] * 0.4; b.z = victim.z + rand(-0.3, 0.3); b.y = 0.22;
  b.vx = rand(-2.4, 2.4); b.vz = rand(-2.4, 2.4); b.claimCd = 0.8;
  S.incident = { type: 'foul', offender: offender, victim: victim, x: victim.x, z: victim.z, t: 0 };
  SND.body(); caption('犯规！<b>' + victim.name + '</b> 被放倒了，要不要吹？', 2.2, 'foul');
  R.aim.visible = false;
  setState('incident');
}
function triggerDive(p) {
  var S = R.state, b = S.ball, def = nearestOpp(p, 3.4) || nearestOpp(p, 99);
  p.down = 1; p.downT = 0; p.downTimer = 2.0; p.speed = 0;
  b.mode = 'loose'; b.owner = null; b.x = p.x + DIRS[p.team] * 0.35; b.z = p.z; b.y = 0.22; b.vx = rand(-1, 1); b.vz = rand(-1, 1); b.claimCd = 0.9;
  S.incident = { type: 'dive', offender: def, victim: p, x: p.x, z: p.z, t: 0 };
  SND.body(); SND.ooh(); caption('禁区里有人倒地！<b>' + p.name + '</b> 摔了——假摔还是点球？', 2.2, 'foul');
  R.aim.visible = false;
  setState('incident');
}

/* ---------- 射门飞行 ---------- */
function updateShot(dt) {
  var S = R.state, sh = S.shot; if (!sh) return;
  sh.t += dt;
  var k = clamp(sh.t / sh.dur, 0, 1);
  var bm = R.ballMesh, kp = sh.keeper;
  // 门将扑救动作
  if (kp && kp.active) {
    var dk = smooth(clamp((k - 0.3) / 0.36, 0, 1));
    kp.diveT = dk; kp.diveDir = sh.keeperDiveDir || 1;
    if (sh.outcome === 'hand') { kp.diveT = 0; }
  }
  var by = lerp(0.24, sh.to.y, smooth(k)) + sh.arc * Math.sin(Math.PI * k);
  var bx = lerp(sh.from.x, sh.to.x, k), bz = lerp(sh.from.z, sh.to.z, k);
  S.ball.x = bx; S.ball.y = by; S.ball.z = bz;
  if (k >= 1) finishShot(sh);
}

function resetKeeperDive(kp) {
  if (!kp) return;
  kp.diveT = 0; kp.diveDir = 0; kp.isKeeperNow = false;
}

function finishShot(sh) {
  var S = R.state; S.shot = null;
  var dir = DIRS[sh.team], goalX = dir * PX, keeper = sh.keeper;
  if (sh.outcome === 'goal') {
    resetKeeperDive(keeper);
    startGoal(sh.team, sh.taker);
  } else if (sh.outcome === 'hand' && !sh.isOpen) {
    // 任意球直接打手（极少见）：按扑出处理
    resetKeeperDive(keeper);
    SND.save(); caption('人墙把球挡了出来！', 1.4); giveBall(keeper || nearestTo(goalX, 0, function (q) { return q.team !== sh.team; })); setState('play');
  } else if (sh.outcome === 'hand' && sh.isOpen && sh.defNear) {
    resetKeeperDive(keeper);
    var df = sh.defNear;
    S.ball.mode = 'loose'; S.ball.owner = null; S.ball.x = df.x + rand(-0.3, 0.3); S.ball.z = df.z; S.ball.y = 0.22; S.ball.vx = 0; S.ball.vz = 0; S.ball.claimCd = 1.0;
    S.incident = { type: 'handball', offender: df, victim: sh.taker, x: df.x, z: df.z, t: 0 };
    SND.catch(); caption('射门打在 <b>' + df.name + '</b> 的手臂上！手球？', 2.2, 'foul');
    setState('incident');
  } else if (sh.outcome === 'save') {
    resetKeeperDive(keeper);
    SND.save(); SND.ooh();
    if (keeper) { keeper.x = S.ball.x; keeper.z = S.ball.z; keeper.faceX = dir; keeper.faceZ = 0; giveBall(keeper); }
    else { S.ball.mode = 'loose'; S.ball.vx = -dir * 6; S.ball.vz = rand(-5, 5); }
    if (!sh.isOpen || Math.random() < 0.55) caption(sh.team === CHN ? '被门将扑出去了！' : '门将神勇，扑出来了！', 1.5, '');
    setState('play');
  } else if (sh.outcome === 'post') {
    resetKeeperDive(keeper);
    SND.post(); SND.ooh();
    caption('咚！打在门柱上！', 1.6, '');
    if (keeper) { var gx = goalX - dir * 5.4; S.ball.x = gx; S.ball.z = rand(-5, 5); keeper.x = gx; keeper.z = S.ball.z; keeper.faceX = dir; keeper.faceZ = 0; giveBall(keeper); }
    else { S.ball.mode = 'loose'; S.ball.vx = -dir * 8; }
    setState('play');
  } else {
    resetKeeperDive(keeper);
    SND.ooh();
    caption(sh.team === CHN ? '偏了！球出底线…' : '日本队射门偏出！', 1.5, '');
    if (keeper) { var gx2 = goalX - dir * 5.4; S.ball.x = gx2; S.ball.z = rand(-5, 5); keeper.x = gx2; keeper.z = S.ball.z; keeper.faceX = dir; keeper.faceZ = 0; giveBall(keeper); }
    else { S.ball.mode = 'loose'; S.ball.vx = -dir * 9; S.ball.vz = rand(-6, 6); }
    setState('play');
  }
}

/* ---------- 进球 / VAR ---------- */
function startGoal(team, scorer) {
  var S = R.state;
  S.shot = null; S.fk = null; S.pendingGoal = { team: team, scorer: scorer || null };
  S.goal = { team: team, scorer: scorer || null, t: 0, dur: 1.7 };
  if (scorer) scorer.celebT = 2.6;
  var gx = DIRS[team] * PX;
  confettiBurst(gx, 0);
  var net = R.goalNets[DIRS[team]]; if (net) net.pulse = 1.0;
  SND.goal();
  bigText('GOAL!', 'goal', 1.6);
  caption(TEAM_NAME[team] + (scorer ? ' <b>' + scorer.name + '</b>' : '') + ' 把球送进了球门！', 2.0, 'goal');
  setState('goal');
}

function updateGoal(dt) {
  var S = R.state, g = S.goal; if (!g) return;
  g.t += dt;
  if (g.t >= g.dur) { if (S.role === 'player') finishGoalPlayer(); else openVar(); }
}

function openVar() {
  var S = R.state, pg = S.pendingGoal; if (!pg) return;
  SND.varBeep();
  var team = pg.team, scorer = pg.scorer;
  caption('VAR 回看中…… 请等待判罚', 2.0, 'var');
  bigText('VAR', 'var', 0.9);
  var cfg = {
    kicker: 'VAR 提示 · 视频助理裁判', title: 'VAR 认为这是一个有效进球',
    sub: '“VAR 认为这是一个有效进球，建议判定进球有效。”<br><span class="rp-dim">' + TEAM_NAME[team] + (scorer ? ' · ' + scorer.name : '') + ' 的进球 · 比分 ' + S.score[CHN] + ' : ' + S.score[JPN] + ' · 如果你想复核你的判罚，可以推翻它</span>',
    options: [
      { label: '接受 VAR 建议 · 进球有效', hint: TEAM_NAME[team] + ' 进球有效，比分变为 ' + (team === CHN ? (S.score[CHN] + 1) + ' : ' + S.score[JPN] : S.score[CHN] + ' : ' + (S.score[JPN] + 1)), tag: '公正', tagCls: 'fair', fn: acceptVar },
      { label: '复核判罚 · 取消进球', hint: '「越位在先 / 进攻犯规」· 进球无效，全场哗然', tag: team === JPN ? '偏哨' : '针对中国', tagCls: 'bias', fn: overturnVar }
    ],
    foot: '按 1 / 2 或点击选择 · 你的判罚就是最终判罚',
    cls: 'rp-var'
  };
  S.decision = cfg;
  S.state = 'var'; S.stateT = 0;
  renderPanel(cfg);
  syncUi();
}

function acceptVar() {
  var S = R.state, pg = S.pendingGoal; if (!pg) return;
  var team = pg.team;
  recordCall(-1, true, 'VAR 确认' + TEAM_ADJ[team] + '进球有效');
  S.score[team]++;
  if (team === CHN) S.stats.goalsChn++; else S.stats.goalsJpn++;
  bigText(team === CHN ? '进球有效！' : '日本队进球…', 'goal ' + (team === CHN ? 'chn' : 'jpn'), 1.2);
  caption('比分 ' + S.score[CHN] + ' : ' + S.score[JPN] + ' · ' + (team === CHN ? '中国队领先！' : '日本队进球有效'), 1.8, team === CHN ? 'goal' : '');
  S.kickTeam = 1 - team;
  S.goal = null; S.pendingGoal = null;
  finishVar(0.85);
}

function overturnVar() {
  var S = R.state, pg = S.pendingGoal; if (!pg) return;
  var team = pg.team;
  if (team === JPN) S.stats.varJpn++; else S.stats.varChn++;
  recordCall(team === CHN ? JPN : CHN, false, 'VAR 复核取消' + TEAM_ADJ[team] + '的进球');
  bigText('进球无效！', 'void', 1.3);
  caption((team === JPN ? '日本队的进球被取消！' : '中国队的进球被取消…') + '全场一片哗然', 2.0, '');
  if (team === JPN) { SND.cheer(true); } else { SND.boo(); }
  S.kickTeam = team;
  S.goal = null; S.pendingGoal = null;
  finishVar(1.25);
}

function finishVar(wait) {
  var S = R.state;
  S.varWait = wait || 0.8;
  S.varAfter = function () { S.varAfter = null; doKickoff(S.kickTeam, false); };
  syncUi();
}

/* ---------- 结算 ---------- */
function fairnessWord(f) { return f >= 85 ? '非常公平公正' : (f >= 65 ? '略有主场哨' : (f >= 40 ? '口哨有点黑啊' : '黑哨实锤')); }

function endMatch(reason, abandonTeam) {
  var S = R.state;
  if (S.state === 'ended') return;
  hidePanel(); hideMarkers(); hideCaption(); hideBig();
  S.incident = null; S.decision = null; S.fk = null; S.shot = null; S.cardFx = null;
  S.state = 'ended'; S.stateT = 0;
  SND.ambient(0.02);
  syncUi();
  if (S.role === 'player') { showPlayerReport(); return; }
  var st = S.stats, fair = fairnessPct(), chn = S.score[CHN], jpn = S.score[JPN];
  var title, kicker = '非常公平公正的裁判 · 裁判报告';
  if (reason === 'abandoned') {
    var loser = abandonTeam;
    title = loser === JPN ? '日本队人数不足 · 判中国队获胜！' : '中国队人数不足 · 判日本队获胜…';
    kicker = '比赛终止 · 一方少于 7 人';
    caption(loser === JPN ? '他们人不够了，比不了了——判中国队获胜！' : '中国队人不够了……判日本队获胜', 2.6, '');
  } else {
    title = chn > jpn ? '全场结束 · 中国队赢了！' : (chn < jpn ? '全场结束 · 中国队惜败…' : '全场结束 · 握手言和');
  }
  var notes = [];
  notes.push({ label: '比分 · 中国队 : 日本队', value: chn + ' : ' + jpn, hl: true });
  notes.push({ label: '公平指数', value: fair + '% · ' + fairnessWord(fair), hl: fair < 60 });
  if (reason === 'abandoned') notes.push({ label: '终止原因', value: (abandonTeam === JPN ? '日本队' : '中国队') + '场上少于 7 人（判负）', hl: false });
  notes.push({ label: '判罚 · 公正 / 偏哨', value: st.calls + ' 次 · 公正 ' + st.fair + ' · 偏哨 中' + st.biasChn + ' / 日' + st.biasJpn, hl: false });
  notes.push({ label: '黄牌 中:日 · 红牌 中:日', value: st.yc[CHN] + ':' + st.yc[JPN] + ' · ' + st.rc[CHN] + ':' + st.rc[JPN], hl: false });
  notes.push({ label: 'VAR 取消进球 · 中国 / 日本', value: st.varChn + ' / ' + st.varJpn, hl: false });
  var grade = fair < 40 ? '「老师，你这个口哨怎么看着黑黑的呀？」' : (fair < 85 ? '「有点主场哨，但还能看」' : '「原来我们离世界杯只差一个主裁判」');
  notes.push({ label: '观众评价', value: grade, hl: false });
  var hooks = F || window.__TF_REF_HOOKS;
  if (hooks && hooks.setPaused) hooks.setPaused(true);
  if (hooks && hooks.showResult) hooks.showResult({
    kicker: kicker, title: title, stats: notes,
    again: function () { hooks.closeAllPanels(); hooks.setPaused(false); restartMatch(); },
    back: function () { hooks.closeAllPanels(); hooks.setPaused(false); hooks.exitRef(false); },
    againText: '再吹一场', backText: '返回校园'
  });
}

function restartMatch() {
  R.state = newState();
  if (R && R.state) R.state.panelBusy = false;
  resetHudCache();
  startMatch();
}

/* ============================================================================
   8. 比赛进行中的 AI 跑位 / 带球 / 抢断
   ========================================================================== */
var _cardYelMat = new T.MeshBasicMaterial({ color: 0xffd400, side: T.DoubleSide });
var _cardRedMat = new T.MeshBasicMaterial({ color: 0xe3262d, side: T.DoubleSide });

function movePlayer(p, tx, tz, spd, dt) {
  var dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
  if (d < 0.06) { p.speed = damp(p.speed, 0, 12, dt); return; }
  var want = Math.min(spd, d * 9);
  p.speed = damp(p.speed, want, 8, dt);
  if (p.speed < 0.05) return;
  var step = Math.min(d, p.speed * dt);
  p.x += dx / d * step; p.z += dz / d * step;
  p.faceX = dx / d; p.faceZ = dz / d;
  p.x = clamp(p.x, -PX + 0.7, PX - 0.7); p.z = clamp(p.z, -PZ + 0.7, PZ - 0.7);
  p.phase += p.speed * dt * 1.6;
}

function moveAll(dt) {
  var S = R.state, b = S.ball, tmp = { x: 0, z: 0 };
  var chaser = {}, i, p, d, best = null, bd = 1e9;
  if (b.mode === 'loose') {
    for (var t = 0; t < 2; t++) {
      best = null; bd = 1e9;
      for (i = 0; i < R.players.length; i++) {
        p = R.players[i]; if (!p.active || p.team !== t || p.isGK || p.down > 0.5) continue;
        if (b.noChaseT > 0 && p.id === b.noChase) continue;
        d = Math.hypot(p.x - (b.x + b.vx * 0.15), p.z - (b.z + b.vz * 0.15)) - (p.role === 'FWD' ? 0.5 : 0);
        if (d < bd) { bd = d; best = p; }
      }
      if (best) chaser[best.id] = 'chase';
    }
  } else if (b.mode === 'owned' && b.owner && !b.owner.isGK) {
    var o = b.owner;
    best = null; bd = 1e9;
    for (i = 0; i < R.players.length; i++) {
      p = R.players[i]; if (!p.active || p.team === o.team || p.isGK || p.down > 0.5) continue;
      d = Math.hypot(p.x - o.x, p.z - o.z);
      if (d < bd) { bd = d; best = p; }
    }
    if (best) chaser[best.id] = 'press';
    var sec2 = null; bd = 1e9;
    for (i = 0; i < R.players.length; i++) {
      p = R.players[i]; if (!p.active || p.team === o.team || p.isGK || p.down > 0.5 || p === best) continue;
      d = Math.hypot(p.x - o.x, p.z - o.z);
      if (d < bd) { bd = d; sec2 = p; }
    }
    if (sec2 && bd < 9.5) chaser[sec2.id] = 'press2';
  }
  for (var j = 0; j < R.players.length; j++) {
    var q = R.players[j]; if (!q.active) continue;
    if (q.down > 0.5) { q.speed = 0; continue; }
    if (S.role === 'player' && q.id === S.pcId) continue;
    if (b.mode === 'owned' && b.owner === q) continue;
    if (q.isGK) { formationPos(q, tmp); movePlayer(q, tmp.x, tmp.z, 4.4, dt); continue; }
    var md = chaser[q.id];
    if (md === 'chase') {
      movePlayer(q, b.x + b.vx * 0.2, b.z + b.vz * 0.2, 7.0, dt);
    } else if (md === 'press') {
      var o2 = b.owner;
      movePlayer(q, o2.x + DIRS[o2.team] * 0.55, o2.z + 0.08, 7.15, dt);
    } else if (md === 'press2') {
      movePlayer(q, lerp(b.owner.x, -DIRS[q.team] * PX, 0.3), b.owner.z * 0.55 + q.bz * 0.2, 6.2, dt);
    } else {
      formationPos(q, tmp);
      if (b.mode === 'owned' && b.owner.team === q.team && q.role === 'FWD') {
        tmp.x = attackGoalX(q.team) - DIRS[q.team] * (6.8 + (q.idx - 9) * 1.5);
        tmp.z = clamp(q.bz * 0.55, -9.5, 9.5);
      }
      movePlayer(q, tmp.x, tmp.z, 5.55, dt);
    }
  }
}

function decideCarrier(p) {
  var S = R.state, b = S.ball, dir = DIRS[p.team], goalX = dir * PX;
  var dist = (goalX - p.x) * dir;
  if (dist < 20 && Math.abs(p.z) < 13.8) { aiShoot(p); return; }
  var mates = R.players.filter(function (q) { return q !== p && q.active && q.team === p.team && !q.isGK && q.down < 0.5; });
  var best = null, bs = -1e9;
  for (var i = 0; i < mates.length; i++) {
    var m = mates[i];
    var fwd = (m.x - p.x) * dir;
    if (fwd < 1.5) continue;
    var pd = Math.hypot(m.x - p.x, m.z - p.z);
    if (pd > 27) continue;
    var o = nearestOpp(m, 99);
    var open = o ? Math.hypot(o.x - m.x, o.z - m.z) : 10;
    var sc = fwd * 0.5 + Math.min(open, 9) * 0.55 - Math.abs(m.x - goalX) * 0.06 + rand(0, 4.5);
    if (sc > bs) { bs = sc; best = m; }
  }
  if (best && Math.random() < 0.72) { passTo(p, best); return; }
  p.aiT = rand(0.34, 0.68);
}

function updateCarrier(dt) {
  var S = R.state, b = S.ball, p = b.owner, dir = DIRS[p.team], goalX = dir * PX;
  if (S.role === 'player' && b.owner && b.owner.id === S.pcId) return;
  p.aiT -= dt;
  if (p.isGK) {
    p.speed = 0; b.x = p.x + dir * 0.45; b.z = p.z + 0.05; b.y = 0.22; b.vx = b.vz = 0;
    if (p.aiT <= 0) gkPass(p);
    return;
  }
  var tx = goalX, tz = clamp(p.z * 0.35, -8.5, 8.5);
  var dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz) || 1;
  var spd = 5.45;
  p.faceX = dx / d; p.faceZ = dz / d;
  p.x += p.faceX * spd * dt; p.z += p.faceZ * spd * dt;
  p.x = clamp(p.x, -PX + 1.3, PX - 1.8); p.z = clamp(p.z, -PZ + 1.5, PZ - 1.5);
  p.speed = spd; p.phase += spd * dt * 1.6;
  b.x = p.x + p.faceX * 0.58; b.z = p.z + p.faceZ * 0.58; b.y = 0.22; b.vx = b.vz = 0;
  // 禁区里偶尔无接触倒地（假摔事件）：带冷却，一场最多一两次
  if (S.role !== 'player' && S.aiDiveCd <= 0 && Math.abs(p.x) > 18.6 && Math.abs(p.z) < 18.4 && Math.random() < dt * 0.05) {
    S.aiDiveCd = rand(AI_DIVE_CD[0], AI_DIVE_CD[1]); triggerDive(p); return;
  }
  if (p.aiT <= 0) decideCarrier(p);
}

function tryTackle(dt) {
  var S = R.state, b = S.ball, o = b.owner;
  for (var i = 0; i < R.players.length; i++) {
    var p = R.players[i];
    if (!p.active || p.team === o.team || p.isGK || p.down > 0.5 || p.tackleCd > 0) continue;
    if (S.role === 'player' && p.id === S.pcId) continue;   // 玩家自己按空格抢断
    if (Math.hypot(p.x - o.x, p.z - o.z) > 1.3) continue;
    if (Math.random() > dt * 2.2) continue;
    p.tackleCd = 0.85; p.kickT = 0.28;
    var roll = Math.random();
    var inBox = Math.abs(o.x) > 18.4 && Math.abs(o.z) < 19.5;
    var pMode = S.role === 'player';
    // 假摔 / 犯规都受冷却限制：冷却没到就是一次普通的身体对抗，比赛更流畅、不显得动不动就倒地
    if (!pMode && inBox && roll < AI_DIVE_ODDS) {
      if (S.aiDiveCd > 0) { /* 不吹 */ } else { S.aiDiveCd = rand(AI_DIVE_CD[0], AI_DIVE_CD[1]); triggerDive(o); return; }
    } else if (roll < AI_DIVE_ODDS + 0.52) {
      p.faceX = o.faceX; p.faceZ = o.faceZ;
      SND.click();
      giveBall(p);
      p.aiT = rand(0.45, 0.8);
      return;
    } else if (roll < AI_DIVE_ODDS + 0.52 + AI_FOUL_ODDS) {
      if (pMode) { p.tackleCd = 1.0; continue; }
      if (S.aiFoulCd > 0) continue;
      S.aiFoulCd = rand(AI_FOUL_CD[0], AI_FOUL_CD[1]); triggerFoul(p, o); return;
    }
  }
}

function updateRefAuto(dt) {
  var S = R.state, b = S.ball, rf = R.ref;
  var tx = clamp(b.x + 1.6, -29, 29), tz = clamp(b.z + 2.8, -19.6, 19.6);
  var dx = tx - rf.x, dz = tz - rf.z, d = Math.hypot(dx, dz);
  if (d > 0.3) {
    var step = Math.min(d, 7.4 * dt);
    rf.x += dx / d * step; rf.z += dz / d * step; rf.phase += 11 * dt;
    rf.speed = damp(rf.speed, 7.2, 8, dt);
  } else rf.speed = damp(rf.speed, 0, 8, dt);
  rf.yaw = Math.atan2(b.x - rf.x, b.z - rf.z);
}

function updateIncident(dt) {
  var S = R.state, inc = S.incident;
  if (!inc) { setState('play'); return; }
  inc.t += dt;
  var rf = R.ref, tx = clamp(inc.x - 0.9, -28, 28), tz = clamp(inc.z + 2.1, -19.2, 19.2);
  var dx = tx - rf.x, dz = tz - rf.z, d = Math.hypot(dx, dz);
  if (d > 0.22) { var step = Math.min(d, 7.4 * dt); rf.x += dx / d * step; rf.z += dz / d * step; rf.phase += 11 * dt; rf.speed = damp(rf.speed, 7.2, 8, dt); }
  else rf.speed = damp(rf.speed, 0, 8, dt);
  rf.yaw = Math.atan2(inc.x - rf.x, inc.z - rf.z);
  if (inc.t > 3.6 && S.state === 'incident') playOn();
}

function simPlay(dt) {
  var S = R.state, b = S.ball;
  S.clock += dt * MIN_PER_SEC;
  if (S.aiFoulCd > 0) S.aiFoulCd -= dt;
  if (S.aiDiveCd > 0) S.aiDiveCd -= dt;
  if (S.aiHandCd > 0) S.aiHandCd -= dt;
  if (S.clock >= MATCH_MIN) { S.clock = MATCH_MIN; endMatch('time'); return; }
  var i, p;
  if (b.claimCd > 0) b.claimCd -= dt;
  if (b.noChaseT > 0) b.noChaseT -= dt;
  for (i = 0; i < R.players.length; i++) {
    p = R.players[i]; if (!p.active) continue;
    if (p.tackleCd > 0) p.tackleCd -= dt;
    if (p.celebT > 0) p.celebT -= dt;
    if (p.down > 0.5) { p.downTimer -= dt; if (p.downTimer <= 0) { p.down = 0; p.downTimer = 0; } }
  }
  if (b.mode === 'owned') {
    if (!b.owner || !b.owner.active) { b.mode = 'loose'; b.owner = null; }
    else { if (!(S.role === 'player' && b.owner.id === S.pcId)) updateCarrier(dt); if (S.state !== 'play') return; }
  }
  if (b.mode === 'loose') {
    b.x += b.vx * dt; b.z += b.vz * dt;
    var fr = Math.exp(-2.6 * dt); b.vx *= fr; b.vz *= fr;
    if (Math.abs(b.vx) < 0.04) b.vx = 0; if (Math.abs(b.vz) < 0.04) b.vz = 0;
    if (b.x > PX - 0.4) { b.x = PX - 0.4; b.vx = -Math.abs(b.vx) * 0.5; }
    if (b.x < -PX + 0.4) { b.x = -PX + 0.4; b.vx = Math.abs(b.vx) * 0.5; }
    if (b.z > PZ - 0.4) { b.z = PZ - 0.4; b.vz = -Math.abs(b.vz) * 0.5; }
    if (b.z < -PZ + 0.4) { b.z = -PZ + 0.4; b.vz = Math.abs(b.vz) * 0.5; }
    b.y = 0.22;
  }
  if (S.role === 'player') { updatePlayerControl(dt); if (S.state !== 'play') return; }
  moveAll(dt);
  if (S.state !== 'play') return;
  if (b.mode === 'loose' && b.claimCd <= 0) {
    var claimer = null, cd = 1.6;
    for (i = 0; i < R.players.length; i++) {
      p = R.players[i]; if (!p.active || p.down > 0.5) continue;
      if (b.noChaseT > 0 && p.id === b.noChase) continue;
      if (p.isGK && Math.abs(p.x - ownGoalX(p.team)) > 14) continue;
      var reach = 1.22 + (S.role === 'player' && p.id === S.pcId ? 0.26 : 0);
      var dd = Math.hypot(p.x - b.x, p.z - b.z) + (p.isGK ? 0.55 : 0);
      if (dd < reach && dd < cd) { cd = dd; claimer = p; }
    }
    if (claimer) giveBall(claimer);
  }
  if (S.state === 'play' && b.mode === 'owned' && b.owner && !b.owner.isGK) tryTackle(dt);
  if (S.state === 'play') updateRefAuto(dt);
}

/* ============================================================================
   8.5 玩家亲自上场（S.role === 'player'）
   玩家控制中国队一名外场球员：屏幕方向移动 / Shift 冲刺（耗体力）/ 带球 /
   空格射门或抢断 / F 传球 / E 换人；其余 21 名球员与裁判仍由 AI 驱动。
   进球直接得分（不走 VAR 面板），不触发判罚事件，时间到出「球员报告」。
   ========================================================================== */
var PLAYER_KEYS = {
  KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0]
};

function playerById(id) {
  if (!R || id == null || id < 0) return null;
  for (var i = 0; i < R.players.length; i++) if (R.players[i].id === id) return R.players[i];
  return null;
}
function playerRole() { return !!(R && R.state && R.state.role === 'player'); }
function pcOf() { return playerRole() ? playerById(R.state.pcId) : null; }
function pcOwnsBall() {
  var S = R && R.state; if (!S || S.role !== 'player' || S.state !== 'play') return false;
  var b = S.ball; return !!(b.mode === 'owned' && b.owner && b.owner.id === S.pcId);
}

/* 自动选人：中国队非门将持球 → 控制持球者；否则控制离球最近的中国队外场球员（E 可临时锁定） */
function pickControlled() {
  var S = R.state, b = S.ball, i, p;
  if (b.mode === 'owned' && b.owner && b.owner.active && b.owner.team === CHN && !b.owner.isGK) {
    S.pcId = b.owner.id; S.pcOverrideT = 0; return;
  }
  if (S.pcOverrideT > 0) {
    var cur = playerById(S.pcId);
    if (cur && cur.active && !cur.isGK && cur.down < 0.5) return;
    S.pcOverrideT = 0;
  }
  var best = null, bd = 1e9;
  for (i = 0; i < R.players.length; i++) {
    p = R.players[i]; if (!p.active || p.team !== CHN || p.isGK || p.down > 0.5) continue;
    var d = Math.hypot(p.x - b.x, p.z - b.z);
    if (d < bd) { bd = d; best = p; }
  }
  if (best) S.pcId = best.id;
  else if (b.owner && b.owner.active && b.owner.team === CHN) S.pcId = b.owner.id;
}

function updatePlayerControl(dt) {
  var S = R.state, b = S.ball;
  if (S.pcOverrideT > 0) S.pcOverrideT -= dt;
  if (S.pcShotT > 0) S.pcShotT -= dt;
  pickControlled();
  var pc = playerById(S.pcId); if (!pc) return;
  var keys = R.keys, mx = 0, mz = 0;
  for (var code in PLAYER_KEYS) { if (keys[code]) { mx += PLAYER_KEYS[code][0]; mz += PLAYER_KEYS[code][1]; } }
  if (R.padDir) { mx += R.padDir[0]; mz += R.padDir[1]; }
  var ml = Math.hypot(mx, mz);
  if (ml > 1) { mx /= ml; mz /= ml; ml = 1; }
  var moving = ml > 0.05;
  var sprint = moving && !!(keys.ShiftLeft || keys.ShiftRight || R.btnSprint) && S.stamina > 1;
  var spd = sprint ? 8.7 : 6.1;
  if (sprint) S.stamina = Math.max(0, S.stamina - 24 * dt);
  else S.stamina = Math.min(100, S.stamina + (moving ? 9 : 17) * dt);
  pc.speed = damp(pc.speed, moving ? spd : 0, 12, dt);
  pc.sprint = sprint;
  if (moving) {
    var step = spd * dt;
    pc.x = clamp(pc.x + mx * step, -PX + 1.0, PX - 1.3);
    pc.z = clamp(pc.z + mz * step, -PZ + 1.2, PZ - 1.2);
    pc.faceX = mx; pc.faceZ = mz;
    pc.phase += spd * dt * 1.7;
    S.pstats.dist += step;
  }
  // 带球：球贴脚前，避免 AI 的 updateCarrier 把球带走
  if (b.mode === 'owned' && b.owner && b.owner.id === pc.id) {
    b.x = clamp(pc.x + pc.faceX * 0.62, -PX + 0.45, PX - 0.45);
    b.z = clamp(pc.z + pc.faceZ * 0.62, -PZ + 0.45, PZ - 0.45);
    b.y = 0.22; b.vx = b.vz = 0; b.lastTeam = CHN;
  }
}

/* 射门（有球）/ 抢断（无球）：空格、J、Enter 或「射门 / 抢断」按钮 */
function playerShoot() {
  var S = R.state; if (!S || S.role !== 'player' || S.state !== 'play') return false;
  if (!pcOwnsBall()) return playerTackle();
  var pc = pcOf(), b = S.ball; if (!pc) return false;
  var dir = DIRS[CHN], goalX = dir * PX;
  var keeper = gkOf(JPN) || nearestTo(goalX, 0, function (q) { return q.team !== CHN; });
  var dist = Math.max(1, goalX - pc.x);
  var keys = R.keys, pd = R.padDir || [0, 0];
  var aimUp = !!(keys.KeyW || keys.ArrowUp || pd[1] < 0);
  var aimDn = !!(keys.KeyS || keys.ArrowDown || pd[1] > 0);
  var az;
  if (aimUp) az = -rand(1.9, 3.0); else if (aimDn) az = rand(1.9, 3.0); else az = clamp(pc.z * 0.22 + rand(-1.5, 1.5), -2.9, 2.9);
  az = clamp(az + rand(-1, 1) * clamp(dist * 0.03, 0, 1.5), -3.5, 3.5);   // 越远越不准
  var r = Math.random(), outcome;
  if (S.forcePlayerOutcome) { outcome = S.forcePlayerOutcome; S.forcePlayerOutcome = null; }
  else {
    // 不再纯掷骰子：命中率由「距离 + 有没有瞄离门将」决定——按住 W/S 瞄远角、离门近，更容易进
    var kz = keeper ? keeper.z : 0;
    var off = Math.abs(az - kz), open = clamp(off / 2.8, 0, 1);
    var base = dist < 12 ? 0.48 : (dist < 22 ? 0.28 : (dist < 34 ? 0.12 : 0.03));
    var gp = clamp(base * (0.5 + 0.92 * open) + (Math.abs(az) > 2.05 ? 0.05 : 0), 0.02, 0.82);
    var postP = 0.05, wideP = 0.07 + 0.26 * (1 - open);
    if (r < gp) outcome = 'goal';
    else if (r < gp + postP) outcome = 'post';
    else if (r < gp + postP + wideP) outcome = 'wide';
    else outcome = 'save';
  }
  var from = { x: pc.x + dir * 0.5, z: pc.z };
  var sh = {
    t: 0, team: CHN, taker: pc, keeper: keeper, isOpen: true, from: from, outcome: outcome,
    dur: 0.5 + dist * 0.014, arc: clamp(0.25 + dist * 0.016, 0.25, 1.1)
  };
  if (outcome === 'goal') { sh.to = { x: goalX + dir * 0.6, y: rand(0.65, 1.95), z: clamp(az, -3.05, 3.05) }; sh.keeperDiveDir = sh.to.z >= 0 ? -1 : 1; sh.arc *= 0.35; }
  else if (outcome === 'save') { sh.to = { x: goalX - dir * 0.7, y: 1.0, z: clamp(az * 0.8, -2.8, 2.8) }; sh.keeperDiveDir = az >= 0 ? 1 : -1; sh.arc *= 0.6; }
  else if (outcome === 'post') { sh.to = { x: goalX - dir * 0.05, y: 1.7, z: (az >= 0 ? 1 : -1) * (GOAL_HW + 0.03) }; sh.keeperDiveDir = az >= 0 ? 1 : -1; sh.arc *= 0.65; }
  else { sh.to = { x: goalX + dir * 1.7, y: 1.4, z: (az >= 0 ? 1 : -1) * (GOAL_HW + 1.1 + rand(0, 1.4)) }; sh.keeperDiveDir = az >= 0 ? 1 : -1; sh.arc *= 0.8; }
  pc.kickT = 0.42; pc.phase = 0;
  S.pstats.shots++;
  SND.kick(1);
  b.mode = 'loose'; b.owner = null; b.vx = b.vz = 0;
  S.shot = sh;
  setState('shot');
  return true;
}

function playerTackle() {
  var S = R.state, pc = pcOf(); if (!pc || S.state !== 'play' || S.pcShotT > 0) return false;
  S.pcShotT = 0.42; pc.kickT = 0.3;
  var b = S.ball;
  if (b.mode === 'owned' && b.owner && b.owner.team === JPN && b.owner.active) {
    var o = b.owner;
    if (Math.hypot(pc.x - o.x, pc.z - o.z) < 1.95) {
      S.pstats.tackles++;
      if (Math.random() < 0.62) { giveBall(pc); SND.click(); caption('抢断成功！<b>' + pc.name + '</b> 把球断下来了', 1.1, ''); }
      else {
        b.mode = 'loose'; b.owner = null; b.x = o.x + rand(-0.5, 0.5); b.z = o.z + rand(-0.5, 0.5); b.y = 0.22;
        b.vx = rand(-4.5, 4.5); b.vz = rand(-4.5, 4.5); b.claimCd = 0.32; b.noChaseT = 0.2; b.noChase = o.id;
        SND.kick(0.5); caption('把球捅走了！', 0.9, '');
      }
      return true;
    }
  }
  return false;
}

function playerPass() {
  var S = R.state, pc = pcOf(); if (!pc || S.state !== 'play' || !pcOwnsBall()) return false;
  var b = S.ball, keys = R.keys, pd = R.padDir || [0, 0];
  var mx = ((keys.KeyD || keys.ArrowRight) ? 1 : 0) - ((keys.KeyA || keys.ArrowLeft) ? 1 : 0) + pd[0];
  var mz = ((keys.KeyS || keys.ArrowDown) ? 1 : 0) - ((keys.KeyW || keys.ArrowUp) ? 1 : 0) + pd[1];
  var mates = R.players.filter(function (q) { return q !== pc && q.active && q.team === CHN && !q.isGK && q.down < 0.5; });
  var best = null, bs = -1e9;
  for (var i = 0; i < mates.length; i++) {
    var m = mates[i], dx = m.x - pc.x, dz = m.z - pc.z, d = Math.hypot(dx, dz);
    if (d < 2.0 || d > 34) continue;
    var o = nearestOpp(m, 99), open = o ? Math.hypot(o.x - m.x, o.z - m.z) : 9;
    var sc = dx * DIRS[CHN] * 0.42 + Math.min(open, 9) * 0.62 - Math.abs(m.x - attackGoalX(CHN)) * 0.05 + rand(0, 3.2);
    if (mx || mz) sc += ((dx * mx + dz * mz) / d) * 7.0;   // 按住方向键可指定传球方向
    if (sc > bs) { bs = sc; best = m; }
  }
  S.pstats.passes++;
  if (!best) {
    b.mode = 'loose'; b.owner = null; b.x = pc.x + DIRS[CHN] * 0.62; b.z = pc.z; b.y = 0.22;
    b.vx = DIRS[CHN] * 19.5; b.vz = rand(-4, 4); b.claimCd = 0.3; b.lastTeam = CHN; b.noChase = pc.id; b.noChaseT = 0.35;
    pc.kickT = 0.32; SND.kick(0.6); caption('大脚往前开！', 0.8, '');
    return true;
  }
  passTo(pc, best);
  return true;
}

function playerSwitch() {
  var S = R.state, b = S.ball; if (!S || S.role !== 'player' || S.state !== 'play') return false;
  if (b.mode === 'owned' && b.owner && b.owner.team === CHN && !b.owner.isGK) return false;   // 持球时控制者就是持球者
  var list = R.players.filter(function (q) { return q.active && q.team === CHN && !q.isGK && q.down < 0.5; });
  if (list.length < 2) return false;
  list.sort(function (a, c) { return Math.hypot(a.x - b.x, a.z - b.z) - Math.hypot(c.x - b.x, c.z - b.z); });
  var idx = 0, cur = playerById(S.pcId);
  if (S.pcOverrideT > 0 && cur) { for (var k = 0; k < list.length; k++) if (list[k].id === cur.id) { idx = k; break; } }
  var next = list[(idx + 1) % list.length];
  S.pcId = next.id; S.pcOverrideT = 2.8;
  SND.click(); caption('切换到 <b>' + next.name + '</b>', 0.8, '');
  return true;
}

function playerCamToggle() {
  _camMode = _camMode === 'wide' ? 'follow' : 'wide';
  if (F && F.toast) F.toast(_camMode === 'wide' ? '转播广角 · 两侧球门都在画面里' : '跟随近景 · 贴着球追拍', '', 1300);
  return true;
}

function onKeyDownPlayer(e) {
  var S = R && R.state; if (!S) return false;
  var c = e.code;
  if (c === 'KeyV') return playerCamToggle();
  if (c === 'KeyE') return playerSwitch();
  if (S.state !== 'play') return false;
  if (c === 'Space' || c === 'KeyJ' || c === 'Enter') { playerShoot(); return true; }
  if (c === 'KeyF' || c === 'KeyK') { playerPass(); return true; }
  return false;
}

/* 玩家模式进球：不走 VAR 面板，直接记分并让对方中圈开球 */
function finishGoalPlayer() {
  var S = R.state, g = S.goal; if (!g) return;
  var team = g.team, scorer = g.scorer;
  S.score[team]++;
  if (team === CHN) S.stats.goalsChn++; else S.stats.goalsJpn++;
  S.pstats.goalsBy.push((team === JPN ? '日本队 ' : '') + (scorer ? scorer.name : '球员'));
  S.goal = null; S.pendingGoal = null; S.shot = null;
  caption('比分 ' + S.score[CHN] + ' : ' + S.score[JPN] + ' · ' + (team === CHN ? '好球！' : '日本队进球'), 1.9, team === CHN ? 'goal' : '');
  S.kickTeam = 1 - team;
  doKickoff(S.kickTeam, false);
}

function showPlayerReport() {
  var S = R.state, pst = S.pstats, chn = S.score[CHN], jpn = S.score[JPN];
  var title = chn > jpn ? '全场结束 · 中国队赢了！' : (chn < jpn ? '全场结束 · 中国队惜败…' : '全场结束 · 握手言和');
  var notes = [];
  notes.push({ label: '比分 · 中国队 : 日本队', value: chn + ' : ' + jpn, hl: true });
  var scorers = pst.goalsBy.length ? pst.goalsBy.slice(0, 5).join('、') + (pst.goalsBy.length > 5 ? ' 等' : '') : '双方都没有进球';
  notes.push({ label: '进球者', value: scorers, hl: false });
  notes.push({ label: '你的射门 · 中国队进球', value: pst.shots + ' 次 · ' + chn + ' 个', hl: false });
  notes.push({ label: '传球 / 抢断', value: pst.passes + ' 次 / ' + pst.tackles + ' 次', hl: false });
  notes.push({ label: '跑动距离', value: Math.round(pst.dist) + ' m', hl: false });
  var grade = chn > jpn ? '「这球看得值，国足有戏！」' : (chn < jpn ? '「别灰心，足球是圆的，下场赢回来」' : '「有来有回，加时再战！」');
  notes.push({ label: '观众评价', value: grade, hl: false });
  var hooks = F || window.__TF_REF_HOOKS;
  if (hooks && hooks.setPaused) hooks.setPaused(true);
  if (hooks && hooks.showResult) hooks.showResult({
    kicker: '非常公平公正的裁判 · 球员报告', title: title, stats: notes,
    again: function () { hooks.closeAllPanels(); hooks.setPaused(false); restartMatch(); },
    back: function () { hooks.closeAllPanels(); hooks.setPaused(false); hooks.exitRef(false); },
    againText: '再踢一场', backText: '返回校园'
  });
}

var PLAYER_TIPS = {
  intro: ['准备上场', '你就是中国队的关键先生 · WASD 移动 · Shift 冲刺 · 空格 射门/抢断 · F 传球 · E 换人'],
  kickoff: ['中圈开球', '站好位置，准备开球'],
  play: ['上场踢球', 'WASD 移动 · Shift 冲刺 · 空格 射门/抢断 · F 传球 · E 换人 · V 切镜头'],
  shot: ['起脚！', '看球飞向球门……'],
  goal: ['球进了！', '漂亮！回中场开球'],
  ended: ['比赛结束', '']
};
/* ============================================================================
   9. 视觉更新（球员姿态 / 裁判 / 球 / 标记 / 彩带）与镜头
   ========================================================================== */
function updateRefVisual(dt) {
  var S = R.state, rf = R.ref, H = rf.H, root = H.root;
  if (S.state === 'card' && S.cardFx) {
    rf.yaw = damp(rf.yaw, 0, 12, dt);
    rf.armUp = smooth(clamp(S.cardFx.t / 0.42, 0, 1));
  } else {
    rf.yaw = damp(rf.yaw, Math.atan2(S.ball.x - rf.x, S.ball.z - rf.z), 10, dt);
    rf.armUp = damp(rf.armUp, 0, 10, dt);
  }
  root.position.set(rf.x, 0, rf.z);
  root.rotation.set(0, rf.yaw, 0);
  var wh = rf.whistle > 0 ? Math.sin(clamp(rf.whistle / 0.55, 0, 1) * Math.PI) : 0;
  if (rf.whistle > 0) rf.whistle -= dt;
  // 跑位 / 站立的关节动作（裁判也会跟着球小跑）
  humanPose(H, { speed: rf.speed, phase: rf.phase, kickT: 0, celebT: 0, downT: 0, t: S.t, id: 7.3 });
  // 右手：举牌（笔直举过头顶）或吹哨（手抬到嘴边）
  var au = smooth(rf.armUp), aw = smooth(wh);
  if (au > 0.005) {
    H.armR.rotation.x = lerp(H.armR.rotation.x, -2.95, au);
    H.armR.rotation.z = lerp(H.armR.rotation.z, -0.1, au);
    H.elbowR.rotation.x = lerp(H.elbowR.rotation.x, 0.03, au);
    H.body.rotation.x = lerp(H.body.rotation.x, -0.05, au);
  }
  if (aw > 0.005) {
    H.armR.rotation.x = lerp(H.armR.rotation.x, -1.7, aw);
    H.armR.rotation.z = lerp(H.armR.rotation.z, -0.5, aw);
    H.elbowR.rotation.x = lerp(H.elbowR.rotation.x, -1.85, aw);
    H.head.rotation.x = lerp(H.head.rotation.x, -0.08, aw);
    H.armL.rotation.x = lerp(H.armL.rotation.x, 0.15, aw);
    H.armL.rotation.z = lerp(H.armL.rotation.z, 0.45, aw);
    H.elbowL.rotation.x = lerp(H.elbowL.rotation.x, -1.0, aw);
  }
  var card = H.cardMesh;
  if (card) {
    var on = !!(S.cardFx && rf.cardOn);
    card.visible = on;
    if (on) {
      card.material = S.cardFx.color === 'r' ? _cardRedMat : _cardYelMat;
      card.rotation.x = rf.armUp * 2.95;
    }
  }
}

function updateVisuals(dt) {
  var S = R.state, i, p, b = S.ball;
  for (i = 0; i < R.players.length; i++) {
    p = R.players[i]; if (!p.active) continue;
    var H = p.H, root = H.root;
    if (p.kickT > 0) p.kickT = Math.max(0, p.kickT - dt);
    p.downT = damp(p.downT, p.down > 0.5 ? 1 : 0, 10, dt);
    p.runAmp = damp(p.runAmp, clamp(p.speed / 6.2, 0, 1), 10, dt);
    root.position.set(p.x, 0, p.z);
    root.rotation.set(0, Math.atan2(p.faceX || 0, (p.faceZ == null ? 1 : p.faceZ)), 0);
    humanPose(H, { speed: p.speed, phase: p.phase, kickT: p.kickT, celebT: p.celebT, downT: p.downT, t: S.t, id: p.id });
    // 门将扑救：整身侧扑、双臂伸展（覆盖普通姿态）
    if (p.diveT > 0.01) {
      var dv = smooth(p.diveT);
      root.rotation.x = 0; root.rotation.z = -p.diveDir * dv * 1.24;
      root.position.y = dv * 0.2;
      root.position.z = p.z + p.diveDir * 1.75 * dv;
      H.body.position.y = BASE_Y; H.body.rotation.set(0, 0, 0);
      H.armL.rotation.x = -dv * 2.55; H.armR.rotation.x = -dv * 2.55;
      H.armL.rotation.z = 0.22 + dv * 0.18; H.armR.rotation.z = -(0.22 + dv * 0.18);
      H.elbowL.rotation.x = -0.2 * (1 - dv); H.elbowR.rotation.x = -0.2 * (1 - dv);
      H.legL.rotation.x = 0.05 + 0.05 * dv; H.legR.rotation.x = -0.12 * dv;
      H.legL.rotation.z = 0; H.legR.rotation.z = 0;
      H.kneeL.rotation.x = 0.08; H.kneeR.rotation.x = 0.22 * dv;
      H.head.rotation.x = -dv * 0.25;
    }
  }
  updateRefVisual(dt);
  // 足球
  var bm = R.ballMesh;
  bm.position.set(b.x, b.y, b.z);
  bm.rotation.z -= (b.vx || 0) * dt * 2.6; bm.rotation.x += (b.vz || 0) * dt * 2.6;
  // 摆放任意球标记
  if (R.mark.visible) {
    R.mark.position.set(S.fk ? S.fk.x : 0, 0.045, S.fk ? S.fk.z : 0);
    var ms = 1 + Math.sin(S.t * 6.5) * 0.07; R.mark.scale.set(ms, ms, ms);
  }
  // 球网回弹
  for (var s = -1; s <= 1; s += 2) {
    var net = R.goalNets[s]; if (!net) continue;
    if (net.pulse > 0) {
      net.pulse = Math.max(0, net.pulse - dt * 1.7);
      var q = Math.sin(net.pulse * 20) * 0.35 * net.pulse;
      net.back.position.x = s * (GOAL_D + Math.abs(q));
    }
  }
  // 彩带
  for (i = 0; i < R.confetti.length; i++) {
    var c = R.confetti[i]; if (c.life <= 0) continue;
    c.life -= dt; c.vy -= 6.2 * dt;
    c.m.position.x += c.vx * dt; c.m.position.y += c.vy * dt; c.m.position.z += c.vz * dt;
    c.m.rotation.x += c.rx * dt; c.m.rotation.z += c.rz * dt;
    if (c.life <= 0 || c.m.position.y < 0.04) { c.life = 0; c.m.visible = false; }
  }
  if (R.aim.visible) { var pu = 1 + Math.sin(S.t * 10) * 0.08; R.aim.scale.set(1, pu, pu); }
}

function updateCameraRef(dt) {
  var S = R.state, c = R.cam, st = S.state, b = S.ball;
  var px = 0, py = 27.5, pz = 39.5, tx = 0, ty = 0.4, tz = 0, fov = 45, rate = 3.8;
  if (st === 'card') {
    px = R.ref.x + 0.22; py = 1.72; pz = R.ref.z + 3.35; tx = R.ref.x; ty = 1.9; tz = R.ref.z; fov = 30; rate = 12;
  } else if (st === 'place' && S.fk) {
    var pdir = DIRS[S.fk.team];
    px = clamp(S.fk.x * 0.5 + pdir * 2.5, -19, 19); py = 17.6; pz = 27.6;
    tx = clamp(S.fk.x * 0.86 + pdir * 5.5, -30, 30); ty = 0.3; tz = clamp(S.fk.z * 0.5, -8, 8); fov = 42; rate = 5;
  } else if ((st === 'aim' || (st === 'shot' && S.shot && !S.shot.isOpen)) && (S.fk || S.shot)) {
    var fk = S.fk;
    var an = fk ? fk : { x: S.shot.from.x, z: S.shot.from.z, team: S.shot.team, isPenalty: S.shot.isPenalty };
    var dir = DIRS[an.team];
    var back = an.isPenalty ? 6.2 : 8.5, sideZ = an.isPenalty ? 1.5 : 2.6;
    px = an.x - dir * back; py = an.isPenalty ? 2.7 : 3.1; pz = an.z + sideZ;
    tx = dir * (PX - 0.9); ty = an.isPenalty ? 1.1 : 1.3; tz = clamp(an.z * 0.22, -1.4, 1.4); fov = an.isPenalty ? 33 : 37; rate = 6.5;
  } else if (st === 'goal') {
    var gdir = S.goal ? DIRS[S.goal.team] : 1;
    px = gdir * (PX - 10.5); py = 8.8; pz = 14.5;
    tx = gdir * (PX - 1.2); ty = 1.4; tz = clamp(b.z * 0.5, -3, 3); fov = 40; rate = 5;
  } else if ((st === 'incident' || st === 'decision') && S.incident) {
    px = S.incident.x * 0.5; py = 16.6; pz = 27.4; tx = S.incident.x * 0.86; ty = 0.6; tz = S.incident.z * 0.62; fov = st === 'incident' ? 36 : 37.5; rate = 5;
  } else if (st === 'intro') {
    var ang = S.stateT * 0.16;
    px = Math.sin(ang) * 8.5; py = 28.6; pz = 40.4; tx = 0; ty = 0.5; tz = 0; fov = 46; rate = 5;
  } else if (_camMode === 'follow') {
    var cxm = clamp(b.x * 0.78, -22, 22);
    px = cxm; py = 20.5; pz = 30.5;
    tx = cxm * 1.06 + clamp(b.x - cxm, -8, 8) * 0.34; ty = 0.2; tz = clamp(b.z * 0.26, -5.5, 5.5); fov = 38; rate = 4.4;
  } else {
    // 转播广角：镜头沿边线跟着球平移，画面同时容下两侧球门
    px = clamp(b.x * 0.58, -16, 16);
    py = 29; pz = 41;
    tx = px + clamp(b.x - px, -12, 12) * 0.5; ty = 0.4; tz = clamp(b.z * 0.34, -7, 7); fov = 46; rate = 3.8;
  }
  var k = 1 - Math.exp(-rate * dt);
  c.position.x += (px - c.position.x) * k; c.position.y += (py - c.position.y) * k; c.position.z += (pz - c.position.z) * k;
  if (!S.camLook) S.camLook = new T.Vector3(tx, ty, tz);
  S.camLook.x += (tx - S.camLook.x) * k; S.camLook.y += (ty - S.camLook.y) * k; S.camLook.z += (tz - S.camLook.z) * k;
  c.lookAt(S.camLook);
  c.fov += (fov - c.fov) * k; c.updateProjectionMatrix();
  S.camShake = Math.max(0, (S.camShake || 0) - dt * 2.2);
  if (S.camShake > 0.005) { c.position.x += rand(-1, 1) * S.camShake * 0.2; c.position.y += rand(-1, 1) * S.camShake * 0.15; }
  var w = _viewW || window.innerWidth, h = _viewH || window.innerHeight;
  if (Math.abs(c.aspect - w / h) > 0.0001) { c.aspect = w / h; c.updateProjectionMatrix(); }
}

/* ============================================================================
   10. HUD 数值 / 主更新
   ========================================================================== */
function resetHudCache() {
  ['refScoreC', 'refScoreJ', 'refClock', 'refFairTxt', 'refFavorC', 'refFavorJ', 'refCalls', 'refTipTitle', 'refTipTxt',
   'refPlayerNum', 'refPlayerName', 'refPlayerState', 'refStaminaTxt', 'refSpeedTxt', 'refShotsTxt', 'refGoalsTxt'].forEach(function (id) {
    var el = $(id); if (el) el._v = null;
  });
  var sb = $('refStaminaBar'); if (sb) sb._w = null;
  var bar = $('refFairBar'); if (bar) bar._w = null;
  var f = $('refFair'); if (f) { f._c = null; f.removeAttribute('data-fair'); }
  var feed = $('refFeed'); if (feed) feed.innerHTML = '';
}

function updateHudRef() {
  var S = R.state; if (!S) return;
  setTxt($('refScoreC'), String(S.score[CHN]));
  setTxt($('refScoreJ'), String(S.score[JPN]));
  var remain = Math.max(0, MATCH_MIN - S.clock);
  var mm = Math.floor(remain + 1e-6), ss = Math.floor((remain - mm) * 60 + 1e-6);
  setTxt($('refClock'), (mm < 10 ? '0' : '') + mm + ':' + (ss < 10 ? '0' : '') + ss);
  var fair = fairnessPct(), st = S.stats;
  setTxt($('refFairTxt'), fair + '%');
  var bar = $('refFairBar');
  if (bar && bar._w !== fair) { bar._w = fair; bar.style.width = fair + '%'; }
  var cardEl = $('refFair');
  if (cardEl) {
    var cls = fair >= 85 ? 'good' : (fair >= 60 ? 'mid' : (fair >= 35 ? 'low' : 'bad'));
    if (cardEl._c !== cls) { cardEl._c = cls; cardEl.setAttribute('data-fair', cls); }
  }
  setTxt($('refFavorC'), String(st.biasChn));
  setTxt($('refFavorJ'), String(st.biasJpn));
  setTxt($('refCalls'), String(st.calls));
  if (S.role === 'player') updatePlayerHud();
  var dt = R._lastDt || 0.016;
  if (S.capT > 0) { S.capT -= dt; if (S.capT <= 0) { var ce = $('refCaption'); if (ce && ce.className.indexOf('show') >= 0) ce.className = 'ref-caption'; } }
  if (S.bigT > 0) { S.bigT -= dt; if (S.bigT <= 0) { var be = $('refBig'); if (be && be.className.indexOf('show') >= 0) be.className = 'ref-big'; } }
  if (R.dirtyUi) renderFeed();
}

function updatePlayerHud() {
  var S = R.state, b = S.ball, pc = playerById(S.pcId);
  if (pc) { setTxt($('refPlayerNum'), String(pc.idx + 1)); setTxt($('refPlayerName'), pc.name); }
  var stEl = $('refPlayerState');
  if (stEl) {
    var own = (b.mode === 'owned' && b.owner) ? b.owner.team : -1;
    var txt = (S.state === 'shot' || S.state === 'goal') ? '射门！' : (own === CHN ? (b.owner.isGK ? '门将出球' : '控球进攻') : (own === JPN ? '防守逼抢' : '争抢球权'));
    setTxt(stEl, txt);
    var cls = own === CHN ? 'rp-state' : 'rp-state def';
    if (stEl.className !== cls) stEl.className = cls;
  }
  setTxt($('refStaminaTxt'), String(Math.round(S.stamina)));
  var sb = $('refStaminaBar');
  if (sb) { var w = Math.round(S.stamina); if (sb._w !== w) { sb._w = w; sb.style.width = w + '%'; sb.className = w < 30 ? 'low' : ''; } }
  setTxt($('refSpeedTxt'), (pc ? pc.speed : 0).toFixed(1));
  setTxt($('refShotsTxt'), String(S.pstats.shots));
  setTxt($('refGoalsTxt'), String(S.stats.goalsChn));
}

function update(dt) {
  if (!R) return;
  R._lastDt = dt;
  var S = R.state; if (!S) return;
  S.t += dt; S.stateT += dt;
  if (S.varWait > 0) {
    S.varWait -= dt;
    if (S.varWait <= 0 && S.varAfter) { var fn = S.varAfter; S.varAfter = null; fn(); }
  }
  switch (S.state) {
    case 'intro': updateIntro(dt); break;
    case 'kickoff': updateKickoff(dt); break;
    case 'play': simPlay(dt); break;
    case 'incident': updateIncident(dt); break;
    case 'card': updateCard(dt); break;
    case 'place': updatePlace(dt); break;
    case 'aim': updateAim(dt); break;
    case 'shot': updateShot(dt); break;
    case 'goal': updateGoal(dt); break;
    default: break;
  }
  if (!R) return;
  updateVisuals(dt);
  updateCameraRef(dt);
  updateHudRef();
}

/* ============================================================================
   11. 输入 / 按钮绑定
   ========================================================================== */
function onKeyDown(e) {
  var S = R && R.state; if (!S || S.state === 'idle' || S.state === 'ended') return false;
  var c = e.code;
  if (c === 'KeyA' || c === 'KeyD' || c === 'KeyW' || c === 'KeyS' || c === 'ArrowLeft' || c === 'ArrowRight' || c === 'ArrowUp' || c === 'ArrowDown') R.keys[c] = true;
  if (c === 'ShiftLeft' || c === 'ShiftRight') R.keys[c] = true;
  SND.resume();
  if (S.role === 'player') return onKeyDownPlayer(e);
  if (S.state === 'decision' || S.state === 'var') {
    var n = -1;
    if (c.indexOf('Digit') === 0) n = parseInt(c.slice(5), 10) - 1;
    else if (c.indexOf('Numpad') === 0 && c.length === 6) n = parseInt(c.slice(6), 10) - 1;
    if (n >= 0 && S.panelOpts && n < S.panelOpts.length) { chooseOpt(n); return true; }
    return false;
  }
  if (c === 'Space' || c === 'Enter') {
    if (S.state === 'play') { openManualDecision(); return true; }
    if (S.state === 'incident') { whistleIncident(); return true; }
    if (S.state === 'place') { confirmPlace(); return true; }
    if (S.state === 'aim') { kickBall(); return true; }
    return false;
  }
  if (c === 'KeyF') {
    if (S.state === 'incident') { playOn(); return true; }
    return false;
  }
  if (c === 'KeyV') return playerCamToggle();
  return false;
}
function onKeyUp(e) {
  if (!R) return;
  if (!e || !e.code) { R.keys = {}; R.padHold = {}; R.padDir = [0, 0]; R.btnSprint = false; return; }
  R.keys[e.code] = false;
}

function clickWhistle() {
  var S = R && R.state; if (!S) return;
  SND.resume();
  if (S.state === 'play') openManualDecision();
  else if (S.state === 'incident') whistleIncident();
}

function bindUi() {
  var opts = $('refPanelOpts');
  if (opts) opts.addEventListener('click', function (e) {
    var t = e.target, b = null;
    while (t && t !== opts) { if (t.getAttribute && t.getAttribute('data-opt') !== null) { b = t; break; } t = t.parentNode; }
    if (b) chooseOpt(parseInt(b.getAttribute('data-opt'), 10));
  });
  function on(id, fn) {
    var el = $(id);
    if (el) el.addEventListener('click', function () { SND.resume(); SND.click(); fn(); });
  }
  on('btnRefWhistle', clickWhistle);
  on('btnRefPlayOn', function () { if (R && R.state.state === 'incident') playOn(); });
  on('btnRefConfirm', confirmPlace);
  on('btnRefShoot', kickBall);
  on('btnRefPause', function () { if (F && F.openPause) F.openPause(); });
  on('btnRefExit', function () { if (F && F.exitRef) F.exitRef(false); });
  on('btnRefToPlayer', function () { API.setRole('player'); });
  on('btnPlayerToRef', function () { API.setRole('ref'); });
  on('btnPlayerPass', function () { playerPass(); });
  on('btnPlayerSwitch', function () { playerSwitch(); });
  on('btnPlayerShoot', function () { if (R && R.state.state === 'play') playerShoot(); });
  var bSprint = $('btnPlayerSprint');
  if (bSprint) {
    var sp = function (e) { e.preventDefault(); SND.resume(); if (R) R.btnSprint = true; bSprint.classList.add('on'); };
    var sr = function () { if (R) R.btnSprint = false; bSprint.classList.remove('on'); };
    bSprint.addEventListener('pointerdown', sp);
    bSprint.addEventListener('pointerup', sr); bSprint.addEventListener('pointerleave', sr); bSprint.addEventListener('pointercancel', sr);
  }
  var ppad = $('refPlayerPad');
  if (ppad) {
    var PDIR = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
    Array.prototype.forEach.call(ppad.querySelectorAll('button[data-pdir]'), function (b) {
      var dv = PDIR[b.getAttribute('data-pdir')] || [0, 0];
      var dn = function (e) { e.preventDefault(); SND.resume(); if (R) R.padDir = [dv[0], dv[1]]; b.classList.add('on'); };
      var up = function () { if (R && R.padDir && R.padDir[0] === dv[0] && R.padDir[1] === dv[1]) R.padDir = [0, 0]; b.classList.remove('on'); };
      b.addEventListener('pointerdown', dn);
      b.addEventListener('pointerup', up); b.addEventListener('pointerleave', up); b.addEventListener('pointercancel', up);
    });
  }
  // 方向键盘（摆放任意球）
  var pad = $('refPad');
  if (pad) {
    Array.prototype.forEach.call(pad.querySelectorAll('button[data-dir]'), function (b) {
      var dir = b.getAttribute('data-dir');
      var dn = function (e) { e.preventDefault(); SND.resume(); R.padHold = {}; R.padHold[dir] = true; };
      var up = function () { if (R) R.padHold[dir] = false; };
      b.addEventListener('pointerdown', dn);
      b.addEventListener('pointerup', up);
      b.addEventListener('pointerleave', up);
      b.addEventListener('pointercancel', up);
    });
  }
  if (!_winBound) {
    _winBound = true;
    window.addEventListener('pointerup', function () {
    if (R) { R.padHold = {}; R.padDir = [0, 0]; R.btnSprint = false; }
    var ons = document.querySelectorAll('#refPlayerPad button.on, #btnPlayerSprint.on');
    for (var oi = 0; oi < ons.length; oi++) ons[oi].classList.remove('on');
  });
    window.addEventListener('pointerdown', function () { SND.resume(); }, { passive: true });
  }
}

/* 独立嵌入用的 HUD 模板（RefGame.mount 自动注入到 .ref-embed-stage；与 index.html 内 #hud-ref 保持一致） */
var REF_HUD_HTML = [
  '    <div id="hud-ref" class="plate" data-st="idle">',
  '      <!-- 顶部：转播记分牌 -->',
  '      <div class="ref-scorewrap">',
  '        <div class="ref-score">',
  '          <div class="rs-team chn"><i class="rs-flag"></i><b>中国</b><span>CHN</span></div>',
  '          <div class="rs-mid">',
  '            <div class="rs-goals"><b class="num" id="refScoreC">0</b><i>:</i><b class="num" id="refScoreJ">0</b></div>',
  '            <div class="rs-clock num" id="refClock">80:00</div>',
  '          </div>',
  '          <div class="rs-team jpn"><span>JPN</span><b>日本</b><i class="rs-flag"></i></div>',
  '        </div>',
  '        <div class="rs-words"><i>FEEL</i><i>LIVE</i><i>PLAY</i><i>LEAD</i><i>MOVE</i><i>RULE</i></div>',
  '        <div class="rs-league">世界杯小组赛 · 中国队 vs 日本队 · 主裁判：你</div>',
  '      </div>',
  '',
  '      <!-- 左上：公平指数 -->',
  '      <div class="ref-fair" id="refFair" data-fair="good">',
  '        <div class="rf-head"><span class="rf-badge">主裁判</span><span class="rf-name">公平公正这一块</span></div>',
  '        <div class="rf-row"><span>公平指数</span><b class="num" id="refFairTxt">100%</b></div>',
  '        <div class="rf-bar"><i id="refFairBar"></i></div>',
  '        <div class="rf-sub"><span>中国获利 <b class="num" id="refFavorC">0</b></span><span>日本 <b class="num" id="refFavorJ">0</b></span><span>判罚 <b class="num" id="refCalls">0</b></span></div>',
  '      </div>',
  '',
  '      <!-- 左侧：判罚记录 -->',
  '      <div class="ref-feed" id="refFeed"></div>',
  '',
  '      <!-- 右上：暂停 / 退出 -->',
  '      <div class="ref-tr">',
  '        <button class="chip ref-chip ref-to-player" id="btnRefToPlayer">上场踢球</button>',
  '        <button class="chip ref-chip ref-to-ref" id="btnPlayerToRef">去当裁判</button>',
  '        <button class="chip ref-chip" id="btnRefPause">Ⅱ 暂停</button>',
  '        <button class="chip ref-chip" id="btnRefExit">退出</button>',
  '      </div>',
  '',
  '      <!-- 底部：上下文提示 -->',
  '      <div class="ref-tip"><b id="refTipTitle">主裁判就位</b><span id="refTipTxt">公平公正这一块，放心！</span></div>',
  '',
  '      <!-- 转播字幕 -->',
  '      <div class="ref-caption" id="refCaption"></div>',
  '',
  '      <!-- 大事件字（GOAL! / 黄牌！ / 红牌！ / VAR） -->',
  '      <div class="ref-big" id="refBig"></div>',
  '',
  '      <!-- 判罚 / VAR 选项面板 -->',
  '      <div class="ref-panel hidden" id="refPanel">',
  '        <div class="rp-kicker" id="refPanelKicker"></div>',
  '        <div class="rp-title" id="refPanelTitle"></div>',
  '        <div class="rp-sub" id="refPanelSub"></div>',
  '        <div class="rp-opts" id="refPanelOpts"></div>',
  '        <div class="rp-foot" id="refPanelFoot"></div>',
  '      </div>',
  '',
  '      <!-- 右下：上下文操作按钮 -->',
  '      <div class="ref-actions">',
  '        <div class="ref-pad" id="refPad" aria-label="摆放任意球点">',
  '          <button data-dir="up" aria-label="往前">▲</button>',
  '          <div><button data-dir="left" aria-label="往左">◀</button><button data-dir="down" aria-label="往后">▼</button><button data-dir="right" aria-label="往右">▶</button></div>',
  '        </div>',
  '        <button class="ref-btn ghost" id="btnRefPlayOn"><b>继续比赛</b><small>F</small></button>',
  '        <button class="ref-btn ghost" id="btnRefConfirm"><b>就这吧</b><small>空格</small></button>',
  '        <button class="ref-btn shoot" id="btnRefShoot"><b>射门！</b><small>空格</small></button>',
  '        <button class="ref-btn primary" id="btnRefWhistle"><i class="rw-ic">!</i><b>吹哨</b><small>空格</small></button>',
  '      </div>',
  '',
  '      <!-- 玩家模式（亲自上场踢球）专属 HUD -->',
  '      <div class="ref-player" id="refPlayerHud">',
  '        <div class="rp-card">',
  '          <div class="rp-head"><span class="rp-num" id="refPlayerNum">10</span><span class="rp-name" id="refPlayerName">武磊</span><span class="rp-state" id="refPlayerState">争抢球权</span></div>',
  '          <div class="rp-row"><span>体力</span><div class="rp-bar"><i id="refStaminaBar"></i></div><b class="num" id="refStaminaTxt">100</b></div>',
  '          <div class="rp-sub"><span>速度 <b class="num" id="refSpeedTxt">0.0</b> m/s</span><span>射门 <b class="num" id="refShotsTxt">0</b></span><span>进球 <b class="num" id="refGoalsTxt">0</b></span></div>',
  '        </div>',
  '        <div class="rp-pad" id="refPlayerPad" aria-label="移动">',
  '          <button data-pdir="up" aria-label="上">▲</button>',
  '          <div><button data-pdir="left" aria-label="左">◀</button><button data-pdir="down" aria-label="下">▼</button><button data-pdir="right" aria-label="右">▶</button></div>',
  '        </div>',
  '        <div class="rp-actions">',
  '          <button class="ref-btn ghost" id="btnPlayerSwitch"><b>换人</b><small>E</small></button>',
  '          <button class="ref-btn ghost" id="btnPlayerPass"><b>传球</b><small>F</small></button>',
  '          <button class="ref-btn ghost" id="btnPlayerSprint"><b>冲刺</b><small>Shift</small></button>',
  '          <button class="ref-btn shoot" id="btnPlayerShoot"><b>射门 / 抢断</b><small>空格</small></button>',
  '        </div>',
  '      </div>',
  '',
  '      <!-- 电影黑边 -->',
  '      <div class="ref-cine"><i class="top"></i><i class="bot"></i></div>',
  '    </div>'
].join('\n');

/* ============================================================================
   12. 对外 API / 调试钩子
   ========================================================================== */
var API = {
  get scene() { return R ? R.scene : null; },
  get cam() { return R ? R.cam : null; },
  enter: function (role) {
    _role = role === 'player' ? 'player' : 'ref';
    F = window.__TF_REF_HOOKS;
    if (!F) return;
    initRuntime();
    SND.resume();
    hidePanel(); hideCaption(); hideBig(); hideMarkers();
    resetHudCache();
    restartMatch();
    if (F.toast) F.toast(_role === 'player' ? '上场踢球！WASD 移动 · Shift 冲刺 · 空格 射门/抢断 · F 传球 · E 换人' : '你是主裁判：空格 吹哨 · 数字键/点击 判罚 · 公平公正这一块，放心！', '', 2600);
  },
  leave: function () {
    if (!R) return;
    R.active = false;
    R.keys = {}; R.padHold = {}; R.padDir = [0, 0]; R.btnSprint = false;
    R.state.state = 'idle'; R.state.panelOpts = []; R.state.varWait = 0; R.state.varAfter = null;
    SND.silent();
    hidePanel(); hideMarkers(); hideCaption(); hideBig();
    if (R.ref.H.cardMesh) R.ref.H.cardMesh.visible = false;
    var hud = $('hud-ref'); if (hud) hud.setAttribute('data-st', 'idle');
  },
  update: update,
  keydown: onKeyDown,
  keyup: onKeyUp,
  setPaused: function (p) {
    if (!R) return;
    if (p) SND.ambient(0.006); else SND.ambient(R.state.state === 'aim' ? 0.05 : 0.035);
  },
  /* 切换身份：'ref' 主裁判 / 'player' 亲自上场踢球（重开一场） */
  setRole: function (role) {
    role = role === 'player' ? 'player' : 'ref';
    if (role === _role && R && R.state && R.state.role === role) return;
    _role = role;
    if (!R) return;
    SND.resume(); SND.click();
    hidePanel(); hideCaption(); hideBig(); hideMarkers();
    resetHudCache();
    restartMatch();
    if (F && F.toast) F.toast(_role === 'player' ? '亲自上场！WASD 移动 · Shift 冲刺 · 空格 射门/抢断 · F 传球 · E 换人' : '回到主裁判席：空格 吹哨 · 数字键/点击 判罚', '', 2400);
  },
  /* ------------------------------------------------------------------------
     独立嵌入：RefGame.mount(container, opts)
     不依赖 game.js / index.html：自建 WebGL 渲染器、注入 HUD 模板、自带键盘与 rAF 循环。
     opts（全部可选）:
       onResult(o, inst)        结算面板弹出时回调（o = { kicker, title, stats, againText, backText }）
       onExit(flag, inst)       点击「退出 / 返回」时回调（不传则自动 destroy）
       onPause(paused, inst)    内置暂停面板开/关时回调
       onToast(msg, ms)         顶部轻提示回调（同时显示内置提示条）
       againText / backText     覆盖结算面板两个按钮的文字（默认「再来一次 / 返回校园」）
       pixelRatio               覆盖像素比（默认 min(devicePixelRatio, 2)）
       className                追加到根节点 .ref-embed 的类名
       preserveDrawingBuffer    透传给 WebGLRenderer（需要 canvas 截图时用）
     返回实例:
       { canvas, renderer, host, root, stage, game,
         pause(), resume(), isPaused(), restart(), resize(), destroy() }
     ---------------------------------------------------------------------- */
  mount: function (container, opts) {
    opts = opts || {};
    var host = typeof container === 'string' ? document.querySelector(container) : container;
    if (!host || !T || !T.WebGLRenderer) return null;
    if (_embedded) { if (window.console) console.warn('[RefGame.mount] 已存在挂载实例，请先调用 destroy()'); return null; }
    var renderer;
    try {
      renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.preserveDrawingBuffer });
    } catch (e) { return null; }
    renderer.setPixelRatio(opts.pixelRatio || Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    if (T.SRGBColorSpace) renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.domElement.className = 'ref-embed-cv';

    var root = document.createElement('div');
    root.className = 'ref-embed' + (opts.className ? ' ' + opts.className : '');
    root.appendChild(renderer.domElement);

    var stage = document.createElement('div');
    stage.className = 'ref-embed-stage';
    var existingHud = document.getElementById('hud-ref');
    if (existingHud && !root.contains(existingHud)) stage.appendChild(existingHud);
    else stage.innerHTML = REF_HUD_HTML;
    stage.insertAdjacentHTML('beforeend',
      '<div class="ref-embed-pause hidden" id="refEmbedPause"><div class="rep-card">' +
        '<div class="rep-kicker">PAUSED · 暂停</div><div class="rep-title">主裁判先喘口气</div>' +
        '<p>回来后接着吹：空格 吹哨 / 数字键 判罚 / F 继续比赛 / V 切镜头</p>' +
        '<div class="rep-btns"><button class="btn primary small" id="refEmbedResume">继续执法</button>' +
        '<button class="btn ghost small" id="refEmbedExit">退出比赛</button></div></div></div>' +
      '<div class="ref-embed-result hidden" id="refEmbedResult"><div class="rer-card">' +
        '<div class="rer-kicker" id="rerKicker"></div><div class="rer-title" id="rerTitle"></div>' +
        '<div class="rer-stats" id="rerStats"></div>' +
        '<div class="rer-btns"><button class="btn primary small" id="rerAgain"></button>' +
        '<button class="btn ghost small" id="rerBack"></button></div></div></div>' +
      '<div class="ref-embed-toast hidden" id="refEmbedToast"></div>');
    root.appendChild(stage);
    host.appendChild(root);
    // 先把 HUD 放进 DOM，再初始化运行时（首次 initRuntime 内部的 bindUi 才能绑到注入的按钮）
    var wasBuilt = built;
    initRuntime();
    if (!R) { if (root.parentNode) root.parentNode.removeChild(root); try { renderer.dispose(); } catch (e) {} return null; }
    if (wasBuilt) bindUi();

    var paused = false, userPaused = false, disposed = false, rafId = 0, lastTs = 0, toastTimer = 0, ro = null;
    var inst = { canvas: renderer.domElement, renderer: renderer, host: host, root: root, stage: stage, game: API };

    function resize() {
      if (disposed) return;
      var w = Math.max(1, host.clientWidth || 960), h = Math.max(1, host.clientHeight || 540);
      _viewW = w; _viewH = h;
      renderer.setSize(w, h, false);
      if (R && R.cam) { R.cam.aspect = w / h; R.cam.updateProjectionMatrix(); }
      stage.style.transform = 'translate(-50%,-50%) scale(' + Math.min(w / 1280, h / 720).toFixed(4) + ')';
    }
    function embedToast(msg, ms) {
      var el = $('refEmbedToast'); if (!el) return;
      el.textContent = msg || '';
      el.classList.remove('hidden');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { el.classList.add('hidden'); }, ms || 2200);
      if (opts.onToast) { try { opts.onToast(msg, ms); } catch (e) {} }
    }
    function showResult(o) {
      $('rerKicker').textContent = o.kicker || '';
      $('rerTitle').textContent = o.title || '';
      var box = $('rerStats'); box.innerHTML = '';
      (o.stats || []).forEach(function (s) {
        var d = document.createElement('div'); d.className = 'rer-st' + (s.hl ? ' hl' : '');
        var a = document.createElement('span'); a.textContent = s.label;
        var b = document.createElement('b'); b.textContent = s.value;
        d.appendChild(a); d.appendChild(b); box.appendChild(d);
      });
      var again = $('rerAgain'), back = $('rerBack');
      again.textContent = opts.againText || o.againText || '再来一次';
      back.textContent = opts.backText || o.backText || '返回';
      again.onclick = function () { SND.click(); if (o.again) o.again(); };
      back.onclick = function () { SND.click(); if (o.back) o.back(); };
      $('refEmbedResult').classList.remove('hidden');
      if (opts.onResult) { try { opts.onResult(o, inst); } catch (e) {} }
    }
    function hideResult() { var el = $('refEmbedResult'); if (el) el.classList.add('hidden'); }
    function openPause() {
      if (paused || disposed) return;
      paused = true; userPaused = true;
      API.setPaused(true);
      $('refEmbedPause').classList.remove('hidden');
      if (opts.onPause) { try { opts.onPause(true, inst); } catch (e) {} }
    }
    function closePause() {
      if (!userPaused) return;
      userPaused = false; paused = false;
      $('refEmbedPause').classList.add('hidden');
      API.setPaused(false);
      if (opts.onPause) { try { opts.onPause(false, inst); } catch (e) {} }
    }
    var hooks = {
      T: T, renderer: renderer, sfx: null,
      toast: embedToast,
      openPause: openPause,
      closeAllPanels: hideResult,
      showResult: showResult,
      exitRef: function (flag) {
        API.leave();
        hideResult();
        var pe = $('refEmbedPause'); if (pe) pe.classList.add('hidden');
        userPaused = false; paused = false;
        if (opts.onExit) { try { opts.onExit(flag, inst); } catch (e) {} }
        else inst.destroy();
      },
      setPaused: function (v) { paused = !!v; if (!paused) API.setPaused(false); }
    };

    $('refEmbedResume').addEventListener('click', function () { SND.resume(); SND.click(); closePause(); });
    $('refEmbedExit').addEventListener('click', function () { SND.click(); hooks.exitRef(false); });

    function kd(e) {
      if (disposed) return;
      var t = e.target, tag = t && t.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (userPaused) closePause(); else if (!paused) openPause();
        e.preventDefault(); return;
      }
      if (paused) return;
      if (onKeyDown(e)) e.preventDefault();
    }
    function ku(e) { if (!disposed) onKeyUp(e); }

    function frame(ts) {
      if (disposed) return;
      rafId = requestAnimationFrame(frame);
      var dt = lastTs ? (ts - lastTs) / 1000 : 0.016; lastTs = ts;
      if (dt > 0.05) dt = 0.05;
      if (!paused) update(dt);
      renderer.render(R.scene, R.cam);
    }

    inst.pause = openPause;
    inst.resume = closePause;
    inst.isPaused = function () { return paused; };
    inst.restart = function () { if (disposed) return; hideResult(); closePause(); paused = false; restartMatch(); };
    inst.resize = resize;
    inst.setRole = function (r) { API.setRole(r); };
    inst.destroy = function () {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(toastTimer);
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      window.removeEventListener('resize', resize);
      if (ro) { try { ro.disconnect(); } catch (e) {} ro = null; }
      API.leave();
      if (F === hooks) F = null;
      _viewW = 0; _viewH = 0;
      try { renderer.dispose(); } catch (e) {}
      if (root.parentNode) root.parentNode.removeChild(root);
      if (_embedded === inst) _embedded = null;
    };

    F = hooks;
    _role = opts.role === 'player' ? 'player' : 'ref';
    _embedded = inst;
    _viewW = Math.max(1, host.clientWidth || 960); _viewH = Math.max(1, host.clientHeight || 540);
    resize();
    if (window.ResizeObserver) { try { ro = new ResizeObserver(function () { resize(); }); ro.observe(host); } catch (e) { ro = null; } }
    window.addEventListener('resize', resize);
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    SND.resume();
    hidePanel(); hideMarkers(); hideCaption(); hideBig();
    resetHudCache();
    restartMatch();
    embedToast(_role === 'player' ? '上场踢球！WASD 移动 · Shift 冲刺 · 空格 射门/抢断 · F 传球 · E 换人' : '你是主裁判：空格 吹哨 · 数字键/点击 判罚 · 公平公正这一块，放心！', 2800);
    lastTs = 0;
    rafId = requestAnimationFrame(frame);
    return inst;
  },
  debug: {
    snap: function () {
      if (!R) return null;
      var S = R.state;
      return {
        state: S.state, stateT: +S.stateT.toFixed(2), score: S.score.slice(), clock: +S.clock.toFixed(2),
        role: S.role, pc: (function () { var p = S.pcId >= 0 ? playerById(S.pcId) : null; return p ? { id: p.id, name: p.name, x: +p.x.toFixed(1), z: +p.z.toFixed(1), speed: +p.speed.toFixed(1) } : null; })(),
        stamina: Math.round(S.stamina || 0), poss: (S.ball.mode === 'owned' && S.ball.owner) ? S.ball.owner.team : -1,
        pstats: S.pstats ? { shots: S.pstats.shots, passes: S.pstats.passes, tackles: S.pstats.tackles, dist: Math.round(S.pstats.dist), goals: S.pstats.goalsBy.slice() } : null,
        fairness: fairnessPct(), calls: S.stats.calls, fair: S.stats.fair, biasChn: S.stats.biasChn, biasJpn: S.stats.biasJpn,
        yc: S.stats.yc.slice(), rc: S.stats.rc.slice(), varChn: S.stats.varChn, varJpn: S.stats.varJpn, active: [activeOf(CHN).length, activeOf(JPN).length],
        incident: S.incident ? S.incident.type : null,
        panelTitle: ($('refPanelTitle') || {}).textContent || '',
        opts: (S.panelOpts || []).length,
        feed: S.feed.slice(0, 3).map(function (f) { return f.text; }),
        fk: S.fk ? { team: S.fk.team, x: +S.fk.x.toFixed(1), z: +S.fk.z.toFixed(1), sweep: +S.fk.sweep.toFixed(2), penalty: S.fk.isPenalty } : null,
        shot: S.shot ? { team: S.shot.team, outcome: S.shot.outcome, t: +S.shot.t.toFixed(2), open: S.shot.isOpen } : null,
        ball: { x: +S.ball.x.toFixed(1), z: +S.ball.z.toFixed(1), mode: S.ball.mode },
        big: ($('refBig') || {}).textContent || '', caption: ($('refCaption') || {}).textContent || ''
      };
    },
    fast: function () { if (R) R.state.stateT = 99; },
    setRemainMin: function (m) { if (R) R.state.clock = Math.max(0, MATCH_MIN - m); },
    setOutcome: function (o) { if (R) R.state.forceOutcome = o; },
    forceFoul: function (byTeam) {
      if (!R || R.state.state !== 'play') return false;
      var off = activeOf(byTeam).filter(function (p) { return !p.isGK; })[0];
      var vic = activeOf(1 - byTeam).filter(function (p) { return !p.isGK; })[0];
      if (!off || !vic) return false;
      off.x = 8 + rand(0, 5); off.z = rand(-6, 6); vic.x = off.x + 0.6; vic.z = off.z + 0.4; vic.faceX = 0; vic.faceZ = 1;
      R.state.ball.mode = 'owned'; R.state.ball.owner = vic;
      triggerFoul(off, vic);
      return true;
    },
    forceDive: function (byTeam) {
      if (!R || R.state.state !== 'play') return false;
      var p = activeOf(byTeam).filter(function (q) { return q.role === 'FWD' && !q.isGK; })[0] || activeOf(byTeam).filter(function (q) { return !q.isGK; })[0];
      if (!p) return false;
      p.x = DIRS[byTeam] * 22.5; p.z = rand(-3.5, 3.5); p.faceX = DIRS[byTeam]; p.faceZ = 0;
      R.state.ball.mode = 'owned'; R.state.ball.owner = p; R.state.ball.x = p.x; R.state.ball.z = p.z;
      triggerDive(p);
      return true;
    },
    forceHandball: function (byTeam) {
      if (!R || R.state.state !== 'play') return false;
      var shooter = activeOf(byTeam).filter(function (p) { return !p.isGK; })[0];
      var def = activeOf(1 - byTeam).filter(function (p) { return !p.isGK; })[0];
      if (!shooter || !def) return false;
      shooter.x = DIRS[byTeam] * 21.5; shooter.z = 0.5;
      def.x = DIRS[byTeam] * 23.0; def.z = 0.2;
      R.state.ball.x = def.x; R.state.ball.z = def.z; R.state.ball.mode = 'loose'; R.state.ball.owner = null;
      R.state.incident = { type: 'handball', offender: def, victim: shooter, x: def.x, z: def.z, t: 0 };
      setState('incident');
      return true;
    },
    choose: function (i) { chooseOpt(i); },
    setRole: function (r) { API.setRole(r); },
    shoot: function () { return playerShoot(); },
    pass: function () { return playerPass(); },
    switchPc: function () { return playerSwitch(); },
    setStamina: function (v) { if (R && R.state) R.state.stamina = v; },
    setPlayerOutcome: function (o) { if (R && R.state) R.state.forcePlayerOutcome = o || null; },
    givePc: function () { if (!R || R.state.role !== 'player') return ''; pickControlled(); var p = pcOf(); if (p) giveBall(p); return p ? p.name : ''; },
    giveOpp: function () {
      if (!R || R.state.role !== 'player') return '';
      var p = activeOf(JPN).filter(function (q) { return !q.isGK; })[0]; if (!p) return '';
      giveBall(p); return p.name;
    },
    placePc: function (x, z) {
      var p = pcOf(); if (!p) return false;
      p.x = clamp(x, -PX + 1.0, PX - 1.3); p.z = clamp(z, -PZ + 1.2, PZ - 1.2);
      if (R.state.ball.mode === 'owned' && R.state.ball.owner && R.state.ball.owner.id === p.id) { R.state.ball.x = p.x + 0.5; R.state.ball.z = p.z; }
      return true;
    },
    pressOpp: function () {
      var S = R && R.state; if (!S || S.role !== 'player') return false;
      var o = S.ball.mode === 'owned' ? S.ball.owner : null;
      if (!o || o.team !== JPN) { o = activeOf(JPN).filter(function (q) { return !q.isGK; })[0]; if (o) giveBall(o); }
      if (!o) return false;
      pickControlled(); var p = pcOf(); if (!p) return false;
      var dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz) || 1;
      p.x = clamp(o.x - dx / d * 1.15, -PX + 1.0, PX - 1.3); p.z = clamp(o.z - dz / d * 1.15, -PZ + 1.2, PZ - 1.2);
      return true;
    },
    aimSweepAt: function (u) { if (R && R.state.fk) { R.state.fk.sweep = clamp(u, -1, 1); } },
    setPlace: function (x, z) { if (R && R.state.fk) { var sp = clampSpot(R.state.fk.team, x, z); R.state.fk.x = sp.x; R.state.fk.z = sp.z; } },
    // 快进推演（不渲染）：sec 秒内自动踢完，遇到犯规/假摔/手球记一次数并按「继续比赛」处理，用于验证事件频率
    simulate: function (sec, dt) {
      if (!R || !R.state) return null;
      var step = dt || 0.05, n = Math.round((sec || 60) / step), counts = { foul: 0, dive: 0, handball: 0, goalsChn: 0, goalsJpn: 0, final: '' };
      for (var i = 0; i < n; i++) {
        var st = R.state; if (!st || st.state === 'ended') break;
        if (st.state === 'incident') {
          var tp = st.incident ? st.incident.type : '';
          if (counts[tp] !== undefined) counts[tp]++;
          playOn();
          continue;
        }
        if (st.state === 'decision') { chooseOpt(st.incident === 'handball' ? 1 : st.panelOpts.length - 1); continue; }
        if (st.state === 'var') { if (st.panelOpts && st.panelOpts.length) chooseOpt(0); else update(step); continue; }
        if (st.state === 'place') { confirmPlace(); continue; }
        if (st.state === 'aim') { kickBall(); continue; }
        update(step);
      }
      var fin = R.state;
      counts.final = fin ? fin.state : '';
      counts.goalsChn = fin && fin.stats ? fin.stats.goalsChn : 0;
      counts.goalsJpn = fin && fin.stats ? fin.stats.goalsJpn : 0;
      return counts;
    }
  }
};

window.RefGame = API;

})();
