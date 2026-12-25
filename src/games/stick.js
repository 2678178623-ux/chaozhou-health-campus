/* ============================================================================
   火柴人足球 · Stickman Soccer —— 街机 2D 横版 3V3（纯 Canvas 2D，无任何依赖）
   ----------------------------------------------------------------------------
   玩法：横版火柴人足球。你控制中国队离球最近的外场球员：
     A / D（← / →）左右移动 · W / ↑ 起跳（可头球、挑射）· 按住 Shift 冲刺
     按住 空格 / J 蓄力，松开射门（按住 W 时踢高球/挑射）· F / K 传球 · S / ↓ 滑铲
     E 换人 · P / Esc 暂停 · M 音效开关
   规则：先到 5 球或 90 秒结束；没有犯规、越位、出界——球撞墙反弹，球从天上掉下来开球。
   接入：window.StickGame.mount('#container', opts) → 实例
     opts = { onResult(o, inst), onExit(flag, inst), onPause(paused, inst),
              againText, backText, matchTime, goalLimit, muted }
   导出：window.StickGame = { mount, version }
   ========================================================================== */
(function () {
  'use strict';

  var W = 1280, H = 720;
  var GROUND = 610;                        // 球员站立的地面线（屏幕 y）
  var GOAL_H = 152, GOAL_TOP = GROUND - GOAL_H;
  var GOAL_L = 92, GOAL_R = W - 92, GOAL_D = 54;
  var G = 1600, BALL_R = 15;
  var TEAM_CHN = 0, TEAM_JPN = 1;
  var MATCH_TIME = 90, GOAL_LIMIT = 5;
  var HSPD = 305, HSPRINT = 392, ASPD = 288, ASPRINT = 344, JUMP_V = 650, SLIDE_V = 690;
  var KICK_RANGE = 80, KICK_HIGH = 116;
  var INK = '#16202c', SKIN = '#ffd6ae';
  var TEAM_NAMES = [
    ['门将 石头', '后卫 文文', '中场 翁翁', '前锋 小满'],
    ['门将 健太', '后卫 翔太', '中场 悠真', '前锋 大辉']
  ];
  var TEAM_LABEL = ['中国', '日本'];
  var ROLE_TAG = ['门将', '后卫', '中场', '前锋'];

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function damp(a, b, k, dt) { return a + (b - a) * (1 - Math.exp(-k * dt)); }
  function easeOut(t) { t = clamp(t, 0, 1); return 1 - (1 - t) * (1 - t); }

  /* ---------- 音效：极简 WebAudio 合成器（失败时静默） ---------- */
  var snd = (function () {
    var ac = null, muted = false;
    function ctx() {
      if (ac) return ac;
      try { var A = window.AudioContext || window.webkitAudioContext; if (!A) return null; ac = new A(); } catch (e) { ac = null; }
      return ac;
    }
    function tone(freq, dur, type, gain, slideTo, delay) {
      if (muted) return;
      var c = ctx(); if (!c) return;
      try {
        var t0 = c.currentTime + (delay || 0);
        var o = c.createOscillator(), g = c.createGain();
        o.type = type || 'sine';
        o.frequency.setValueAtTime(Math.max(30, freq), t0);
        if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain || 0.1), t0 + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        o.connect(g); g.connect(c.destination);
        o.start(t0); o.stop(t0 + dur + 0.04);
      } catch (e) {}
    }
    return {
      resume: function () { var c = ctx(); if (c && c.state === 'suspended') { try { c.resume(); } catch (e) {} } },
      setMuted: function (v) { muted = !!v; }, isMuted: function () { return muted; },
      kick: function (p) { tone(200 + 90 * p, 0.09, 'triangle', 0.14 + 0.1 * p, 85); },
      swish: function () { tone(330, 0.08, 'sine', 0.045, 190); },
      bounce: function (p) { tone(140 + 60 * p, 0.07, 'sine', 0.045 + 0.06 * p, 80); },
      post: function () { tone(680, 0.2, 'triangle', 0.15, 500); },
      parry: function () { tone(250, 0.1, 'square', 0.075, 140); tone(540, 0.06, 'triangle', 0.07, 300, 0.03); },
      head: function () { tone(300, 0.08, 'triangle', 0.12, 180); },
      slide: function () { tone(170, 0.22, 'sawtooth', 0.03, 90); },
      whistle: function (long) { tone(2150, long ? 0.42 : 0.2, 'sine', 0.075, long ? 1750 : 2350); },
      goal: function () {
        var seq = [523, 659, 784, 1046];
        for (var i = 0; i < seq.length; i++) tone(seq[i], 0.17, 'triangle', 0.13, null, i * 0.085);
      },
      cheer: function () { tone(440, 0.5, 'sawtooth', 0.028, 660); tone(660, 0.6, 'sine', 0.045, 880, 0.08); },
      click: function () { tone(620, 0.05, 'triangle', 0.06, 820); }
    };
  })();

  /* ---------- 背景（离屏画一次静态球场） ---------- */
  function drawGoalNet(c, lineX, dir) {
    var backX = lineX - dir * GOAL_D;
    var x0 = Math.min(lineX, backX), x1 = Math.max(lineX, backX);
    c.save();
    c.fillStyle = 'rgba(255,255,255,0.07)';
    c.beginPath(); c.moveTo(backX, GOAL_TOP + 4); c.lineTo(lineX, GOAL_TOP); c.lineTo(lineX, GROUND); c.lineTo(backX, GROUND); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.34)'; c.lineWidth = 1.1;
    for (var i = 1; i < 7; i++) { var gx = x0 + (x1 - x0) * i / 7; c.beginPath(); c.moveTo(gx, GOAL_TOP + 3); c.lineTo(gx, GROUND); c.stroke(); }
    for (var j = 1; j < 11; j++) { var gy = GOAL_TOP + (GROUND - GOAL_TOP) * j / 11; c.beginPath(); c.moveTo(x0, gy); c.lineTo(x1, gy); c.stroke(); }
    c.strokeStyle = 'rgba(255,255,255,0.2)';
    for (var k = 0; k < 6; k++) { c.beginPath(); c.moveTo(backX, GOAL_TOP + 8 + k * 24); c.lineTo(lineX, GOAL_TOP + 30 + k * 24); c.stroke(); }
    c.restore();
    c.save(); c.lineCap = 'round';
    c.strokeStyle = 'rgba(6,14,22,0.32)'; c.lineWidth = 10;
    c.beginPath(); c.moveTo(lineX + 3, GOAL_TOP + 4); c.lineTo(lineX + 3, GROUND + 2); c.stroke();
    c.strokeStyle = '#f4f8fc'; c.lineWidth = 7.5;
    c.beginPath(); c.moveTo(lineX, GOAL_TOP); c.lineTo(lineX, GROUND); c.stroke();
    c.beginPath(); c.moveTo(backX, GOAL_TOP); c.lineTo(lineX, GOAL_TOP); c.stroke();
    c.strokeStyle = 'rgba(244,248,252,0.85)'; c.lineWidth = 5;
    c.beginPath(); c.moveTo(backX, GOAL_TOP + 6); c.lineTo(backX, GROUND); c.stroke();
    c.beginPath(); c.moveTo(backX, GROUND); c.lineTo(lineX, GROUND); c.stroke();
    c.restore();
  }

  function paintBackground(cv) {
    var c = cv.getContext('2d');
    c.clearRect(0, 0, W, H);
    var sky = c.createLinearGradient(0, 0, 0, 470);
    sky.addColorStop(0, '#081627'); sky.addColorStop(0.55, '#12324a'); sky.addColorStop(1, '#1c4a5c');
    c.fillStyle = sky; c.fillRect(0, 0, W, 480);
    c.fillStyle = '#0b1a2c'; c.fillRect(0, 0, W, 78);
    c.fillStyle = '#12283f'; c.fillRect(0, 78, W, 24);
    // 泛光灯
    for (var li = 0; li < 4; li++) {
      var lx = 130 + li * 340;
      c.strokeStyle = '#1d3b55'; c.lineWidth = 6; c.beginPath(); c.moveTo(lx, 78); c.lineTo(lx, 30); c.stroke();
      var gl = c.createRadialGradient(lx, 26, 2, lx, 26, 135);
      gl.addColorStop(0, 'rgba(255,246,200,0.95)'); gl.addColorStop(0.25, 'rgba(255,236,170,0.32)'); gl.addColorStop(1, 'rgba(255,236,170,0)');
      c.fillStyle = gl; c.beginPath(); c.arc(lx, 26, 135, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#fff6cf'; c.fillRect(lx - 34, 19, 68, 12);
      c.fillStyle = '#223d57'; for (var k = 0; k < 6; k++) c.fillRect(lx - 32 + k * 11, 20, 4, 10);
    }
    // 看台
    var s1 = c.createLinearGradient(0, 102, 0, 210); s1.addColorStop(0, '#152c44'); s1.addColorStop(1, '#1e3c58');
    c.fillStyle = s1; c.fillRect(0, 102, W, 110);
    c.fillStyle = '#0c1c2e'; c.fillRect(0, 210, W, 10);
    c.fillStyle = '#132a42'; c.fillRect(0, 220, W, 104);
    // 观众（确定性伪随机，每次一样）
    var seed = 20261224;
    function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
    var cols = ['#ffd45c', '#e23b40', '#3f86ff', '#ffffff', '#ff8a3c', '#5fd3a6', '#f06fb0'];
    for (var row = 0; row < 24; row++) {
      var y = 110 + row * 8.5 + (row > 11 ? 12 : 0);
      if (row === 12) continue;
      for (var x = 8; x < W; x += 11) {
        if (rnd() < 0.74) {
          c.globalAlpha = 0.5 + rnd() * 0.45;
          c.fillStyle = cols[Math.floor(rnd() * cols.length)];
          c.beginPath(); c.arc(x + (rnd() - 0.5) * 5, y + (rnd() - 0.5) * 3, 2.5 + rnd() * 1.7, 0, Math.PI * 2); c.fill();
        }
      }
    }
    c.globalAlpha = 1;
    // 广告牌
    var adY = 422, adH = 36;
    var ads = [['校园杯', '#d5353a'], ['STICKMAN CUP', '#123a63'], ['文翁石室', '#e8a71c'], ['FAIR PLAY', '#1f7a54'], ['火柴人足球', '#d5353a'], ['校园杯', '#123a63'], ['STICKMAN CUP', '#e8a71c'], ['文翁石室', '#1f7a54']];
    for (var ai = 0; ai < ads.length; ai++) {
      var ax = ai * 160;
      c.fillStyle = ads[ai][1]; c.fillRect(ax + 2, adY, 156, adH);
      c.fillStyle = 'rgba(8,14,22,0.35)'; c.fillRect(ax + 2, adY + adH - 4, 156, 4);
      c.fillStyle = 'rgba(255,255,255,0.94)'; c.font = '900 18px "Microsoft YaHei", "PingFang SC", sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(ads[ai][0], ax + 80, adY + adH / 2 + 1);
    }
    // 草皮
    var gr = c.createLinearGradient(0, 458, 0, 720);
    gr.addColorStop(0, '#2c7b46'); gr.addColorStop(0.45, '#3a9a58'); gr.addColorStop(1, '#2a7843');
    c.fillStyle = gr; c.fillRect(0, 458, W, 262);
    for (var bnd = 0; bnd < 8; bnd++) if (bnd % 2 === 0) { c.fillStyle = 'rgba(255,255,255,0.045)'; c.fillRect(0, 458 + bnd * 33, W, 33); }
    // 场地线
    c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 3.4;
    c.beginPath(); c.moveTo(0, 478); c.lineTo(W, 478); c.stroke();
    c.beginPath(); c.moveTo(GOAL_L, 478); c.lineTo(GOAL_L, H); c.stroke();
    c.beginPath(); c.moveTo(GOAL_R, 478); c.lineTo(GOAL_R, H); c.stroke();
    c.beginPath(); c.moveTo(W / 2, 478); c.lineTo(W / 2, H); c.stroke();
    c.beginPath(); c.ellipse(W / 2, 556, 74, 17, 0, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.48)'; c.lineWidth = 3;
    for (var side = 0; side < 2; side++) {
      var lineX = side ? GOAL_R : GOAL_L, dir = side ? -1 : 1;
      c.beginPath(); c.moveTo(lineX, 486); c.lineTo(lineX + dir * 152, 486); c.lineTo(lineX + dir * 152, 704); c.stroke();
      c.beginPath(); c.moveTo(lineX, 500); c.lineTo(lineX + dir * 64, 500); c.lineTo(lineX + dir * 64, 690); c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.7)'; c.beginPath(); c.arc(lineX + dir * 102, 592, 3.4, 0, Math.PI * 2); c.fill();
    }
    drawGoalNet(c, GOAL_L, 1);
    drawGoalNet(c, GOAL_R, -1);
    var vg = c.createLinearGradient(0, 638, 0, 720); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.28)');
    c.fillStyle = vg; c.fillRect(0, 638, W, 82);
  }

  /* ---------- 画火柴人 ---------- */
  function kitOf(p) {
    if (p.isGK) return p.team === TEAM_CHN ? { shirt: '#22bd7d', shorts: '#0f3d30', sock: '#0f3d30', trim: '#eafff5' } : { shirt: '#f2a41f', shorts: '#3d2a08', sock: '#3d2a08', trim: '#fff6df' };
    return p.team === TEAM_CHN ? { shirt: '#e23b40', shorts: '#ffffff', sock: '#c92c31', trim: '#ffffff' } : { shirt: '#2f6fe0', shorts: '#10224d', sock: '#1f56c4', trim: '#ffffff' };
  }

  function drawStick(ctx, p, isCtrl, t) {
    var kit = kitOf(p);
    var fy = GROUND - p.y;
    // 地面影子
    var shS = clamp(1 - p.y / 430, 0.4, 1);
    ctx.save(); ctx.globalAlpha = 0.26 * shS; ctx.fillStyle = '#03140c';
    ctx.beginPath(); ctx.ellipse(p.x, GROUND + 4, 24 * shS, 6.5 * shS, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    if (isCtrl) {
      ctx.save(); ctx.globalAlpha = 0.5 + 0.25 * Math.sin(t * 7); ctx.strokeStyle = '#ffe066'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(p.x, GROUND + 5, 31, 9, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
    ctx.save();
    ctx.translate(p.x, fy);
    ctx.scale(p.facing < 0 ? -1 : 1, 1);
    if (p.downT > 0) ctx.rotate(-1.42);
    else if (p.slideT > 0) ctx.rotate(-1.05);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';

    var amp = (p.onGround && p.slideT <= 0 && p.downT <= 0) ? Math.min(1, Math.abs(p.vx) / 270) : 0;
    var ph = p.runPhase;
    var air = !p.onGround && p.slideT <= 0 && p.downT <= 0;
    var kick = p.kickT > 0 ? Math.sin(clamp(1 - p.kickT / 0.26, 0, 1) * Math.PI) : 0;

    // 双腿：髋 (0,-44)，大腿 22 + 小腿 22；角度 0 = 竖直向下，正 = 向前（+x）
    var t1, s1, t2, s2;
    if (p.downT > 0) { t1 = 0.32; s1 = 0.1; t2 = 0.18; s2 = -0.08; }
    else if (p.slideT > 0) { t1 = 1.15; s1 = 1.05; t2 = 0.78; s2 = 0.56; }
    else if (air) { t1 = 0.52; s1 = 0.05; t2 = -0.34; s2 = -0.92; }
    else {
      t1 = 0.62 * amp * Math.sin(ph); s1 = t1 - Math.max(0, Math.cos(ph)) * 0.82 * amp;
      t2 = -0.62 * amp * Math.sin(ph); s2 = t2 - Math.max(0, -Math.cos(ph)) * 0.82 * amp;
      if (kick > 0) { t2 = lerp(t2, 1.28, kick); s2 = lerp(s2, 1.14, kick); t1 = lerp(t1, -0.38, kick); s1 = lerp(s1, -0.52, kick); }
    }
    function drawLeg(tA, sA) {
      var hx = -2, hy = -44;
      var kx = hx + Math.sin(tA) * 22, ky = hy + Math.cos(tA) * 22;
      var fx = kx + Math.sin(sA) * 22, fy2 = ky + Math.cos(sA) * 22;
      ctx.strokeStyle = INK; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(kx, ky); ctx.lineTo(fx, fy2); ctx.stroke();
      ctx.strokeStyle = kit.shorts; ctx.lineWidth = 5.4; ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(kx, ky); ctx.stroke();
      ctx.strokeStyle = kit.sock; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(kx, ky); ctx.lineTo(fx, fy2); ctx.stroke();
      ctx.strokeStyle = '#0f151d'; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(fx, fy2); ctx.lineTo(fx + 8.5, fy2 + 1.5); ctx.stroke();
    }
    // 双臂：肩 (1,-80)，上臂 15 + 前臂 15
    var aL = -0.55 * Math.sin(ph) * amp - 0.12, eL = aL + 0.7 + 0.3 * amp;
    var aR = 0.55 * Math.sin(ph) * amp - 0.12, eR = aR + 0.7 + 0.3 * amp;
    if (p.downT > 0) { aL = 1.9; eL = 2.3; aR = 1.7; eR = 2.1; }
    else if (p.slideT > 0) { aL = 1.2; eL = 1.7; aR = 1.0; eR = 1.5; }
    else if (air) { aL = 2.35; eL = 2.75; aR = 2.05; eR = 2.45; }
    else if (p.cheerT > 0) { aL = 2.5; eL = 2.78; aR = 2.25; eR = 2.62; }
    else if (p.charge > 0.02) { aL = -1.0; eL = -1.5; aR = -1.12; eR = -1.56; }
    else if (kick > 0) { aL = lerp(aL, 1.15, kick); eL = lerp(eL, 1.5, kick); aR = lerp(aR, -0.85, kick); eR = lerp(eR, -1.15, kick); }
    function drawArm(a, e) {
      var sx = 1, sy = -80;
      var ex = sx + Math.sin(a) * 15, ey = sy + Math.cos(a) * 15;
      var hx = ex + Math.sin(e) * 15, hy = ey + Math.cos(e) * 15;
      ctx.strokeStyle = INK; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.lineTo(hx, hy); ctx.stroke();
      ctx.strokeStyle = kit.shirt; ctx.lineWidth = 4.6; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.strokeStyle = SKIN; ctx.lineWidth = 4.2; ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(hx, hy); ctx.stroke();
      if (p.isGK) {
        ctx.fillStyle = p.team === TEAM_CHN ? '#f6ffd9' : '#fff3cf'; ctx.strokeStyle = INK; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(hx, hy, 5.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    }
    // 远侧腿 & 远侧手（先画）
    drawLeg(t1, s1);
    drawArm(aL, eL);
    // 躯干 + 短裤
    ctx.strokeStyle = INK; ctx.lineWidth = 17.5; ctx.beginPath(); ctx.moveTo(1, -81); ctx.lineTo(0, -45); ctx.stroke();
    ctx.strokeStyle = kit.shirt; ctx.lineWidth = 13; ctx.beginPath(); ctx.moveTo(1, -80); ctx.lineTo(0, -55.5); ctx.stroke();
    ctx.strokeStyle = kit.shorts; ctx.lineWidth = 13.4; ctx.beginPath(); ctx.moveTo(0, -54.5); ctx.lineTo(-0.5, -44); ctx.stroke();
    ctx.strokeStyle = kit.trim; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(-4, -73); ctx.lineTo(4.5, -73); ctx.stroke();
    // 近侧腿 & 近侧手
    drawLeg(t2, s2);
    drawArm(aR, eR);
    // 头
    ctx.fillStyle = SKIN; ctx.strokeStyle = INK; ctx.lineWidth = 3.1;
    ctx.beginPath(); ctx.arc(2, -95, 11.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#20262e'; ctx.beginPath(); ctx.arc(1, -97, 11.6, Math.PI * 0.93, Math.PI * 2.06); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = kit.shirt; ctx.lineWidth = 3.8; ctx.beginPath(); ctx.moveTo(-8, -100); ctx.lineTo(12.5, -100.6); ctx.stroke();
    ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(8.2, -94.6, 1.9, 0, Math.PI * 2); ctx.fill();
    if (p.downT > 0) { ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(7.5, -89); ctx.lineTo(12, -89); ctx.stroke(); }
    ctx.restore();

    // 头顶标记 / 蓄力条（世界坐标，不随翻转）
    if (isCtrl && p.downT <= 0) {
      var ay = fy - 124 - 4 * Math.sin(t * 7);
      ctx.save(); ctx.fillStyle = '#ffe066'; ctx.strokeStyle = INK; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(p.x - 11, ay - 12); ctx.lineTo(p.x + 11, ay - 12); ctx.lineTo(p.x, ay + 5); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    if (p.isHuman && p.charge > 0.02) {
      var bw = 66, bh = 8, bx = p.x - bw / 2, by = fy - 170;
      ctx.save();
      ctx.fillStyle = 'rgba(8,18,28,0.82)'; ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.rect(bx - 2, by - 2, bw + 4, bh + 4); ctx.fill(); ctx.stroke();
      var gr = ctx.createLinearGradient(bx, 0, bx + bw, 0); gr.addColorStop(0, '#ffe066'); gr.addColorStop(1, '#ff7a3c');
      ctx.fillStyle = gr; ctx.fillRect(bx, by, bw * clamp(p.charge, 0, 1), bh);
      ctx.restore();
    }
  }

  function drawBall(ctx, b) {
    var sy = GROUND - b.y;
    var shS = clamp(1 - b.y / 520, 0.35, 1);
    ctx.save(); ctx.globalAlpha = 0.28 * shS; ctx.fillStyle = '#03140c';
    ctx.beginPath(); ctx.ellipse(b.x, GROUND + 4, BALL_R * shS, 5 * shS, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    // 拖尾（球速很快时）
    var sp = Math.hypot(b.vx, b.vy);
    if (sp > 620) {
      ctx.save(); ctx.globalAlpha = 0.22; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(b.x - b.vx * 0.035, sy + b.vy * 0.035); ctx.lineTo(b.x, sy); ctx.stroke(); ctx.restore();
    }
    ctx.save(); ctx.translate(b.x, sy); ctx.rotate(b.rot);
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = INK; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, BALL_R, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // 五边形斑块
    ctx.fillStyle = '#1b2530';
    ctx.beginPath();
    for (var i = 0; i < 5; i++) { var a = -Math.PI / 2 + i * Math.PI * 2 / 5; var px = Math.cos(a) * 5.6, py = Math.sin(a) * 5.6; if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); }
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#1b2530'; ctx.lineWidth = 2.2;
    for (var j = 0; j < 5; j++) { var a2 = -Math.PI / 2 + j * Math.PI * 2 / 5 + Math.PI / 5; ctx.beginPath(); ctx.moveTo(Math.cos(a2) * 9.2, Math.sin(a2) * 9.2); ctx.lineTo(Math.cos(a2) * 14.6, Math.sin(a2) * 14.6); ctx.stroke(); }
    ctx.fillStyle = '#1b2530';
    for (var k = 0; k < 5; k++) { var a3 = -Math.PI / 2 + k * Math.PI * 2 / 5 + Math.PI / 5; ctx.beginPath(); ctx.arc(Math.cos(a3) * 13.2, Math.sin(a3) * 13.2, 2.3, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }

  /* ==========================================================================
     单实例：mount(container, opts)
     ========================================================================== */
  function mount(container, options) {
    var host = typeof container === 'string' ? document.querySelector(container) : container;
    if (!host) return null;
    var opts = options || {};
    var matchTime = opts.matchTime > 0 ? opts.matchTime : MATCH_TIME;
    var goalLimit = opts.goalLimit > 0 ? opts.goalLimit : GOAL_LIMIT;

    var root = document.createElement('div');
    root.className = 'stk-root';
    root.innerHTML = [
      '<div class="stk-stage">',
      '  <canvas class="stk-cv" width="' + W + '" height="' + H + '"></canvas>',
      '  <div class="stk-board">',
      '    <span class="stk-team chn"><i>中国</i><b class="stk-sc chn">0</b></span>',
      '    <span class="stk-mid"><b class="stk-time">01:30</b><small>火柴人足球 · 街机 3V3</small></span>',
      '    <span class="stk-team jpn"><b class="stk-sc jpn">0</b><i>日本</i></span>',
      '  </div>',
      '  <div class="stk-tr">',
      '    <button class="stk-tb" data-act="mute">音效：开</button>',
      '    <button class="stk-tb" data-act="pause">暂停</button>',
      '    <button class="stk-tb" data-act="exit">退出</button>',
      '  </div>',
      '  <div class="stk-tip"><span class="stk-ctrl">你在控制：小满</span><span class="stk-keys"><kbd>A</kbd><kbd>D</kbd> 移动 · <kbd>W</kbd> 跳/挑射 · <kbd>Shift</kbd> 冲刺 · 按住 <kbd>空格</kbd> 蓄力射门 · <kbd>F</kbd> 传球 · <kbd>S</kbd> 滑铲 · <kbd>E</kbd> 换人</span></div>',
      '  <div class="stk-pad">',
      '    <div class="stk-pad-l"><button data-pad="left">◀</button><button data-pad="right">▶</button></div>',
      '    <div class="stk-pad-r"><button data-pad="jump">跳</button><button data-pad="sprint">冲</button><button data-pad="shoot" class="big">射</button><button data-pad="pass">传</button><button data-pad="slide">铲</button></div>',
      '  </div>',
      '  <div class="stk-pause hidden"><div class="stk-card"><div class="stk-kicker">PAUSED</div><h3>已暂停</h3>',
      '    <div class="stk-pbtns"><button class="stk-b primary" data-act="resume">继续</button><button class="stk-b" data-act="exit">退出街机</button></div></div></div>',
      '  <div class="stk-result hidden"><div class="stk-card"><div class="stk-kicker stk-res-kicker">RESULT</div><h3 class="stk-res-title">比赛结束</h3>',
      '    <div class="stk-stats"></div>',
      '    <div class="stk-pbtns"><button class="stk-b primary" data-act="again">再来一场</button><button class="stk-b" data-act="exit">退出街机</button></div></div></div>',
      '</div>'
    ].join('\n');
    host.appendChild(root);

    var $ = function (sel) { return root.querySelector(sel); };
    var stage = $('.stk-stage'), cv = $('.stk-cv'), ctx = cv.getContext('2d');
    var boardChn = $('.stk-sc.chn'), boardJpn = $('.stk-sc.jpn'), timeEl = $('.stk-time'), ctrlEl = $('.stk-ctrl');
    var pauseEl = $('.stk-pause'), resultEl = $('.stk-result');
    var muteBtn = $('[data-act="mute"]');

    // 离屏背景
    var bg = document.createElement('canvas'); bg.width = W; bg.height = H;
    paintBackground(bg);

    var disposed = false, paused = false, rafId = 0, lastTs = 0, ro = null, toastTimer = 0;
    var inst = { canvas: cv, root: root, host: host, stage: stage };
    var g = null;

    function newGameData() {
      var players = [], id = 0;
      var homeChn = [126, 350, 505, 625], homeJpn = [W - 126, W - 350, W - 505, W - 625];
      for (var team = 0; team < 2; team++) {
        for (var i = 0; i < 4; i++) {
          players.push({
            id: id++, team: team, home: i, role: ROLE_TAG[i], isGK: i === 0, name: TEAM_NAMES[team][i],
            x: team ? homeJpn[i] : homeChn[i], y: 0, vx: 0, vy: 0, onGround: true, facing: team ? -1 : 1,
            runPhase: rand(0, 6.28), kickT: 0, kickCd: 0, touchCd: 0, downT: 0, slideT: 0, slideCd: 0, slideDir: 1, slideHit: false,
            diveT: 0, think: 0, kickCd2: 0, aiShotCd: 0, aiPassCd: 0, cheerT: 0, isHuman: false, isChaser: false, targetX: 0, charge: 0
          });
        }
      }
      return {
        state: 'ready', stateT: 0, t: 0, timeLeft: matchTime, score: [0, 0], kickTeam: TEAM_CHN, lastScorer: TEAM_CHN,
        ball: { x: W / 2, y: 250, vx: 0, vy: 0, rot: 0, saveLock: 0, px: W / 2 },
        players: players, ctrl: null, ctrlLock: 0, ctrlIdx: 0,
        charging: false, charge: 0, chargingP: null, keys: {}, touchSprint: false,
        fx: [], confetti: [], shake: 0, msg: null,
        stats: { shots: 0, goals: 0, passes: 0, tackles: 0, savesChn: 0, savesJpn: 0 },
        humanLastKickT: 0, lastTouch: -1, resultShown: false, aiFreezeT: 0
      };
    }

    function cls(sel, name, on) { var e = $(sel); if (e) e.classList.toggle(name, !!on); }

    function updateHudDom() {
      var st = g; if (!st) return;
      var sc0 = String(st.score[TEAM_CHN]), sc1 = String(st.score[TEAM_JPN]);
      if (boardChn.textContent !== sc0) boardChn.textContent = sc0;
      if (boardJpn.textContent !== sc1) boardJpn.textContent = sc1;
      var tl = Math.max(0, Math.ceil(st.timeLeft));
      var tt = '0' + Math.floor(tl / 60) + ':' + (tl % 60 < 10 ? '0' : '') + (tl % 60);
      if (timeEl.textContent !== tt) timeEl.textContent = tt;
      var p = st.ctrl;
      var ct = p ? ('你在控制：' + p.name) : '你在控制：中国队';
      if (ctrlEl.textContent !== ct) ctrlEl.textContent = ct;
    }

    /* ---------- 特效 ---------- */
    function dust(x, n, col, sp) {
      var st = g;
      for (var i = 0; i < (n || 4); i++) {
        st.fx.push({ x: x + rand(-8, 8), y: GROUND - rand(0, 10), vx: rand(-60, 60) * (sp || 1), vy: rand(-70, -10), life: 0, max: rand(0.25, 0.5), r: rand(2.5, 5.5), color: col || 'rgba(230,244,220,0.75)' });
      }
    }
    function spawnConfetti(x, team) {
      var st = g, cols = team === TEAM_CHN ? ['#ffe066', '#e23b40', '#ffffff', '#ff8a3c', '#ffd45c'] : ['#9cc2ff', '#2f6fe0', '#ffffff', '#ffe066', '#7fe3ff'];
      for (var i = 0; i < 90; i++) {
        st.confetti.push({ x: x + rand(-70, 70), y: GROUND - rand(60, 300), vx: rand(-160, 160), vy: rand(-260, 40), rot: rand(0, 6.28), vr: rand(-9, 9), w: rand(5, 11), h: rand(4, 8), color: cols[i % cols.length], life: 0, max: rand(1.6, 2.6) });
      }
    }
    function updateFx(dt) {
      var st = g, i;
      for (i = st.fx.length - 1; i >= 0; i--) { var f = st.fx[i]; f.life += dt; f.x += f.vx * dt; f.y += f.vy * dt; f.vy += 120 * dt; f.vx *= 0.96; if (f.life >= f.max) st.fx.splice(i, 1); }
      for (i = st.confetti.length - 1; i >= 0; i--) {
        var c = st.confetti[i]; c.life += dt; c.x += c.vx * dt; c.y += c.vy * dt; c.vy += 520 * dt; c.vx *= 0.985; c.rot += c.vr * dt;
        if (c.y > H + 20 || c.life >= c.max) st.confetti.splice(i, 1);
      }
    }

    /* ---------- 位置 / 开球 ---------- */
    function placeForKickoff() {
      var st = g;
      var homeChn = [126, 350, 505, 625], homeJpn = [W - 126, W - 350, W - 505, W - 625];
      for (var i = 0; i < st.players.length; i++) {
        var p = st.players[i];
        p.x = p.team ? homeJpn[p.home] : homeChn[p.home];
        p.y = 0; p.vx = 0; p.vy = 0; p.onGround = true; p.facing = p.team ? -1 : 1;
        p.kickT = 0; p.kickCd = 0; p.touchCd = 0; p.downT = 0; p.slideT = 0; p.slideCd = 0; p.slideHit = false;
        p.diveT = 0; p.think = 0; p.aiShotCd = 0; p.aiPassCd = 0; p.cheerT = 0; p.charge = 0; p.isHuman = false;
      }
      st.ball.x = W / 2; st.ball.y = 250; st.ball.vx = 0; st.ball.vy = 0; st.ball.rot = 0; st.ball.px = W / 2; st.ball.saveLock = 0;
      st.charging = false; st.charge = 0; st.chargingP = null; st.ctrl = null; st.ctrlLock = 0;
    }
    function resetAll() {
      g = newGameData();
      resultEl.classList.add('hidden');
      pauseEl.classList.add('hidden');
      updateHudDom();
      showToast('WASD 移动 · W 跳起 · 按住空格 蓄力射门 · F 传球 · S 滑铲 · Shift 冲刺', 2600);
    }
    function dropBall() {
      var st = g;
      st.ball.x = W / 2; st.ball.y = 270; st.ball.vx = rand(-30, 30); st.ball.vy = 0;
      st.state = 'play'; st.stateT = 0;
      snd.whistle(false);
      st.msg = { text: '开球！', sub: '', color: '#ffd45c', t: 0.6, max: 0.6, size: 1 };
    }

    /* ---------- 控制切换 / 角色分配 ---------- */
    function switchCtrlManual() {
      var st = g; if (st.state !== 'play') return;
      var list = [];
      for (var i = 0; i < st.players.length; i++) { var p = st.players[i]; if (p.team === TEAM_CHN && !p.isGK) list.push(p); }
      list.sort(function (a, b) { return Math.abs(a.x - st.ball.x) - Math.abs(b.x - st.ball.x); });
      if (list.length < 2) return;
      var cur = 0; for (var k = 0; k < list.length; k++) if (list[k] === st.ctrl) cur = k;
      var next = list[(cur + 1) % list.length];
      if (st.ctrl) st.ctrl.isHuman = false;
      st.ctrl = next; next.isHuman = true; st.ctrlLock = 1.6;
      if (st.charging) { st.charging = false; st.charge = 0; if (st.chargingP) st.chargingP.charge = 0; st.chargingP = null; }
      snd.click();
      updateHudDom();
    }
    function updateCtrlSwitch() {
      var st = g, b = st.ball, best = null, bd = 1e9;
      for (var i = 0; i < st.players.length; i++) {
        var p = st.players[i]; if (p.team !== TEAM_CHN || p.isGK) continue;
        var d = Math.abs(p.x - (b.x + b.vx * 0.08)) + (p.downT > 0 ? 140 : 0) + (p.slideT > 0 ? 70 : 0);
        if (d < bd) { bd = d; best = p; }
      }
      var keep = st.ctrlLock > 0 && st.ctrl && st.ctrl.downT <= 0 && st.ctrl.slideT <= 0;
      if (keep || !best) return;
      if (best !== st.ctrl) {
        if (st.ctrl) st.ctrl.isHuman = false;
        st.ctrl = best; best.isHuman = true;
        if (st.charging) { st.charging = false; st.charge = 0; if (st.chargingP) st.chargingP.charge = 0; st.chargingP = null; }
        updateHudDom();
      }
    }
    function assignRoles() {
      var st = g, b = st.ball;
      var ax = b.x + b.vx * 0.08;
      for (var team = 0; team < 2; team++) {
        var outs = [], i, p;
        for (i = 0; i < st.players.length; i++) { p = st.players[i]; if (p.team === team && !p.isGK) outs.push(p); }
        outs.sort(function (a, c) { return Math.abs(a.x - ax) - Math.abs(c.x - ax); });
        var chaser = outs[0];
        for (i = 0; i < outs.length; i++) outs[i].isChaser = (i === 0);
        var rest = [outs[1], outs[2]];
        var support = rest[0].home >= rest[1].home ? rest[0] : rest[1];
        var cover = support === rest[0] ? rest[1] : rest[0];
        var atk = team === TEAM_CHN ? 1 : -1;
        for (i = 0; i < 3; i++) {
          p = outs[i];
          if (p === chaser) p.targetX = clamp(ax + (team === TEAM_JPN ? b.vx * 0.06 : 0), 64, W - 64);
          else if (p === support) p.targetX = clamp(b.x + atk * 178, 150, W - 150);
          else p.targetX = clamp(b.x - atk * 238, 150, W - 150);
        }
      }
    }

    /* ---------- 输入动作 ---------- */
    function tryJump() {
      var st = g, p = st.ctrl; if (!p || st.state !== 'play' || paused) return;
      if (p.downT > 0 || p.slideT > 0 || !p.onGround) return;
      p.vy = JUMP_V; p.onGround = false;
      dust(p.x, 4, 'rgba(232,246,224,0.7)', 1.2);
      snd.click();
    }
    function trySlide() {
      var st = g, p = st.ctrl; if (!p || st.state !== 'play' || paused) return;
      if (p.downT > 0 || p.slideT > 0 || p.slideCd > 0 || !p.onGround) return;
      p.slideT = 0.42; p.slideCd = 1.15; p.slideDir = p.facing; p.slideHit = false;
      if (st.charging) { st.charging = false; st.charge = 0; if (st.chargingP) st.chargingP.charge = 0; st.chargingP = null; }
      snd.slide(); dust(p.x, 6, 'rgba(232,246,224,0.85)', 1.6);
    }
    function chargeStart() {
      var st = g, p = st.ctrl; if (!p || st.state !== 'play' || paused) return;
      if (p.downT > 0 || p.slideT > 0) return;
      st.charging = true; st.charge = 0; st.chargingP = p; p.charge = 0.001;
    }
    function chargeEnd() {
      var st = g; if (!st.charging) return;
      var p = st.chargingP, ch = st.charge;
      st.charging = false; st.charge = 0; st.chargingP = null;
      if (p) { p.charge = 0; }
      if (st.state === 'play' && p === st.ctrl) humanKick(p, 0.3 + 0.7 * clamp(ch, 0, 1), aimHigh());
    }
    function aimHigh() {
      var st = g, k = st.keys, p = st.ctrl;
      return !!(k.KeyW || k.ArrowUp || (p && p.y > 24));
    }
    function humanKick(p, power, high) {
      var st = g, b = st.ball; if (!p || st.state !== 'play' || p.downT > 0 || p.slideT > 0) return;
      p.kickT = 0.26; p.kickCd = 0.24; p.touchCd = 0.32; st.humanLastKickT = 2.5;
      if (Math.abs(b.x - p.x) > KICK_RANGE || b.y > p.y + KICK_HIGH) { snd.swish(); return; }
      var dir = p.facing, spd = lerp(560, 1080, power);
      if (dir > 0) {
        var tx = GOAL_R + 16;
        var ty = high ? rand(GOAL_H * 0.62, GOAL_H - 16) : rand(14, GOAL_H * 0.42);
        b.x = p.x + 26; b.y = Math.max(b.y, BALL_R + 2);
        var T = (tx - b.x) / spd;
        if (T > 0.9 || b.x > tx - 90) { b.vx = dir * spd * 0.92; b.vy = high ? 380 : 110; }
        else {
          T = clamp(T, 0.2, 0.9);
          b.vx = (tx - b.x) / T;
          b.vy = (ty - b.y + 0.5 * G * T * T) / T;
        }
        st.stats.shots++;
        st.shake = Math.max(st.shake, 3 + power * 5);
        dust(b.x, 3, 'rgba(240,250,230,0.8)', 1.4);
        snd.kick(power);
      } else {
        b.x = p.x - 26; b.y = Math.max(b.y, BALL_R + 2);
        b.vx = -spd * 0.78; b.vy = high ? 400 : 110;
        dust(b.x, 3, 'rgba(240,250,230,0.8)', 1.2);
        snd.kick(power * 0.8);
      }
      st.lastTouch = TEAM_CHN;
    }
    function humanPass() {
      var st = g, p = st.ctrl, b = st.ball; if (!p || st.state !== 'play' || p.downT > 0 || p.slideT > 0) return;
      if (st.charging) { st.charging = false; st.charge = 0; if (st.chargingP) st.chargingP.charge = 0; st.chargingP = null; p.charge = 0; }
      p.kickT = 0.22; p.kickCd = 0.22; p.touchCd = 0.32;
      if (Math.abs(b.x - p.x) > KICK_RANGE || b.y > p.y + KICK_HIGH) { snd.swish(); return; }
      var best = null, bs = -1e9;
      for (var i = 0; i < st.players.length; i++) {
        var m = st.players[i]; if (m.team !== TEAM_CHN || m.isGK || m === p || m.downT > 0) continue;
        var dxm = m.x - p.x, sc = dxm + (m.home === 3 ? 70 : (m.home === 2 ? 30 : 0));
        if (sc > bs) { bs = sc; best = m; }
      }
      var sgn = best ? (best.x >= p.x ? 1 : -1) : (p.facing || 1);
      if (best && Math.abs(best.x - p.x) < 36) sgn = p.facing || 1;
      b.x = p.x + sgn * 26; b.y = Math.max(b.y, BALL_R + 2);
      b.vx = sgn * rand(600, 700); b.vy = 95;
      st.stats.passes++; st.humanLastKickT = 0; st.lastTouch = TEAM_CHN;
      snd.kick(0.55); dust(b.x, 2, 'rgba(240,250,230,0.7)', 1);
    }

    /* ---------- 玩家控制 ---------- */
    function updateHuman(p, dt) {
      var st = g, k = st.keys;
      if (p.downT > 0) {
        p.downT -= dt; p.vx = damp(p.vx, 0, 6, dt); p.x = clamp(p.x + p.vx * dt, 30, W - 30);
        if (!p.onGround) { p.y += p.vy * dt; p.vy -= G * dt; if (p.y <= 0) { p.y = 0; p.vy = 0; p.onGround = true; } }
        if (p.downT <= 0) { p.downT = 0; }
        if (st.charging) { st.charging = false; st.charge = 0; st.chargingP = null; p.charge = 0; }
        return;
      }
      if (p.slideT > 0) {
        p.slideT -= dt;
        p.vx = p.slideDir * SLIDE_V * clamp(p.slideT / 0.42 + 0.2, 0.25, 1);
        p.x = clamp(p.x + p.vx * dt, 30, W - 30);
        if (p.slideT < 0) p.slideT = 0;
        return;
      }
      var dir = ((k.KeyD || k.ArrowRight) ? 1 : 0) - ((k.KeyA || k.ArrowLeft) ? 1 : 0);
      var sprint = !!(k.ShiftLeft || k.ShiftRight || st.touchSprint) && !(st.charging && st.charge > 0.2);
      var sp = (sprint ? HSPRINT : HSPD) * (st.charging ? 0.62 : 1);
      if (dir) { p.facing = dir; p.vx = damp(p.vx, dir * sp, 24, dt); } else p.vx = damp(p.vx, 0, 20, dt);
      p.x = clamp(p.x + p.vx * dt, 30, W - 30);
      if (!p.onGround) { p.y += p.vy * dt; p.vy -= G * dt; if (p.y <= 0) { p.y = 0; p.vy = 0; p.onGround = true; dust(p.x, 3); } }
      p.runPhase += Math.abs(p.vx) * dt * 0.036;
      if (st.charging && st.chargingP === p) {
        st.charge = Math.min(1, st.charge + dt / 0.6);
        p.charge = st.charge;
        if (p.charge >= 1 && !p._fullChimed) { p._fullChimed = true; snd.click(); }
        if (p.charge < 1) p._fullChimed = false;
      } else p.charge = 0;
    }

    /* ---------- AI 外场 ---------- */
    function updateAI(p, dt) {
      var st = g, b = st.ball;
      if (st.aiFreezeT > 0) { p.vx = damp(p.vx, 0, 14, dt); if (!p.onGround) { p.y += p.vy * dt; p.vy -= G * dt; if (p.y <= 0) { p.y = 0; p.vy = 0; p.onGround = true; } } return; }
      if (p.downT > 0) {
        p.downT -= dt; p.vx = damp(p.vx, 0, 6, dt); p.x = clamp(p.x + p.vx * dt, 30, W - 30);
        if (!p.onGround) { p.y += p.vy * dt; p.vy -= G * dt; if (p.y <= 0) { p.y = 0; p.vy = 0; p.onGround = true; } }
        if (p.downT <= 0) p.downT = 0;
        return;
      }
      if (p.slideT > 0) {
        p.slideT -= dt; p.vx = p.slideDir * SLIDE_V * clamp(p.slideT / 0.42 + 0.2, 0.25, 1);
        p.x = clamp(p.x + p.vx * dt, 30, W - 30);
        if (p.slideT < 0) p.slideT = 0;
        return;
      }
      var dx = p.targetX - p.x, adx = Math.abs(dx);
      var sp = adx > 110 ? ASPRINT : ASPD;
      if (adx > 7) { p.facing = dx > 0 ? 1 : -1; p.vx = damp(p.vx, p.facing * sp, 15, dt); } else p.vx = damp(p.vx, 0, 15, dt);
      p.x = clamp(p.x + p.vx * dt, 30, W - 30);
      if (!p.onGround) { p.y += p.vy * dt; p.vy -= G * dt; if (p.y <= 0) { p.y = 0; p.vy = 0; p.onGround = true; } }
      p.runPhase += Math.abs(p.vx) * dt * 0.036;
      // 追球者（日本队）触球时的决策
      if (p.isChaser && p.kickCd <= 0 && b.y < 72) {
        var ad = Math.abs(b.x - p.x);
        if (ad < 48) {
          var gx = p.team === TEAM_JPN ? GOAL_L : GOAL_R, dir = p.team === TEAM_JPN ? -1 : 1;
          var dGoal = Math.abs(gx - b.x);
          if (dGoal < 400 && p.aiShotCd <= 0) { p.aiShotCd = 0.85; p.kickCd = 0.55; p.kickT = 0.26; p.touchCd = 0.32; aiShoot(p); return; }
          if (dGoal > 660 && p.aiPassCd <= 0) { p.aiPassCd = 0.9; p.kickCd = 0.5; p.kickT = 0.24; p.touchCd = 0.32; b.vx = dir * rand(660, 800); b.vy = rand(320, 460); b.x = p.x + dir * 24; b.y = Math.max(b.y, 24); snd.kick(0.8); return; }
          if (p.aiPassCd <= 0 && Math.random() < 0.012) {
            var mate = pickAIMate(p);
            if (mate) { p.aiPassCd = 1.0; p.kickCd = 0.5; p.kickT = 0.22; p.touchCd = 0.32; aiPass(p, mate); return; }
          }
        }
      }
    }
    function pickAIMate(p) {
      var st = g, dir = p.team === TEAM_JPN ? -1 : 1, best = null, bd = 1e9;
      for (var i = 0; i < st.players.length; i++) {
        var m = st.players[i]; if (m.team !== p.team || m.isGK || m === p || m.downT > 0) continue;
        var ahead = (m.x - p.x) * dir;
        if (ahead < 30) continue;
        var d = Math.abs(ahead);
        if (d < bd) { bd = d; best = m; }
      }
      return best;
    }
    function aiPass(p, m) {
      var st = g, b = st.ball, dir = m.x >= p.x ? 1 : -1;
      b.x = p.x + dir * 24; b.y = Math.max(b.y, BALL_R + 2);
      b.vx = dir * rand(560, 660); b.vy = 90; st.lastTouch = p.team;
      snd.kick(0.5); dust(b.x, 2, 'rgba(240,250,230,0.7)', 1);
    }
    function aiShoot(p) {
      var st = g, b = st.ball, dir = p.team === TEAM_JPN ? -1 : 1, gx = p.team === TEAM_JPN ? GOAL_L : GOAL_R;
      var dist = Math.abs(gx - b.x);
      var hi = Math.random() < 0.28;
      var ty = hi ? rand(GOAL_H * 0.56, GOAL_H - 18) : rand(16, GOAL_H * 0.44);
      var err = rand(-1, 1) * (10 + dist * 0.055);
      ty = clamp(ty + err, 8, GOAL_H + 30);
      b.x = p.x + dir * 20; b.y = Math.max(b.y, 20); b.y = Math.max(b.y, BALL_R + 2);
      if (dist > 660) { b.vx = dir * rand(700, 820); b.vy = rand(300, 430); snd.kick(0.85); st.shake = Math.max(st.shake, 4); return; }
      var spd = rand(760, 950);
      var tx = gx + dir * 18;
      var T = clamp(Math.abs(tx - b.x) / spd, 0.26, 0.8);
      b.vx = (tx - b.x) / T;
      b.vy = (ty - b.y + 0.5 * G * T * T) / T;
      st.shake = Math.max(st.shake, 4);
      dust(b.x, 3, 'rgba(240,250,230,0.8)', 1.4);
      snd.kick(0.9);
      st.lastTouch = p.team;
      if (Math.random() < 0.5) st.msg = null;
    }

    /* ---------- 门将 ---------- */
    function updateGK(p, dt) {
      var st = g, b = st.ball, isRight = p.team === TEAM_JPN;
      var line = isRight ? GOAL_R : GOAL_L, baseX = isRight ? GOAL_R - 34 : GOAL_L + 34;
      p.facing = isRight ? -1 : 1;
      if (st.aiFreezeT > 0) return;
      p.kickCd -= dt; p.think -= dt; p.kickT -= dt; p.diveT -= dt; p.touchCd -= dt; p.kickCd2 -= dt;
      if (p.kickCd < 0) p.kickCd = 0;
      if (p.think < 0) p.think = 0;
      if (p.kickT < 0) p.kickT = 0;
      if (p.diveT < 0) p.diveT = 0;
      if (!p.onGround) { p.y += p.vy * dt; p.vy -= G * dt; if (p.y <= 0) { p.y = 0; p.vy = 0; p.onGround = true; } }
      p.x = damp(p.x, baseX, 7, dt);
      p.runPhase = 0; p.vx = 0;
      if (!p.onGround || p.think > 0) return;
      var approaching = isRight ? (b.x < line - 8 && b.vx > 70) : (b.x > line + 8 && b.vx < -70);
      if (!approaching) return;
      var tHit = (line - b.x) / b.vx;
      if (tHit <= 0.03 || tHit > 0.85) return;
      if (Math.abs(line - b.x) > 640) return;
      var py = b.y + b.vy * tHit - 0.5 * G * tHit * tHit;
      if (py < -14 || py > GOAL_H + 44) return;
      p.think = 0.32;
      if (Math.random() < 0.76) {
        var err = rand(-1, 1) * (py > 80 ? 30 : 20) * clamp(Math.abs(line - b.x) / 280, 0.55, 1.5);
        var ty = clamp(py + err, 4, GOAL_H + 28);
        if (ty > 44) { p.vy = clamp(Math.sqrt(2 * G * (ty - 40)), 220, 730); p.onGround = false; }
        p.diveT = 0.42; p.kickT = 0.26;
      }
    }
    function keeperSave(p) {
      var st = g, b = st.ball; if (b.saveLock > 0) return;
      var hx = p.x + p.facing * 8, hy = p.y + 70;
      var d = Math.hypot(b.x - hx, (b.y - hy) * 0.8);
      var reach = 51 + (p.diveT > 0 ? 7 : 0);
      if (d > reach) return;
      var sp = Math.hypot(b.vx, b.vy);
      b.saveLock = 0.45; p.kickT = 0.26; p.diveT = 0.3;
      st.lastTouch = p.team;
      if (sp < 330) {
        // 慢球：没收后大脚开出去
        b.vx = p.facing * rand(620, 760); b.vy = rand(300, 440); b.y = Math.max(b.y, 44); b.x = p.x + p.facing * 36; p.kickCd = 0.7;
        snd.kick(0.75);
      } else {
        b.vx = p.facing * rand(240, 480); b.vy = rand(180, 430); b.x = p.x + p.facing * 34; b.y = Math.max(b.y, 26);
        st.stats[p.team === TEAM_CHN ? 'savesChn' : 'savesJpn']++;
        snd.parry(); dust(p.x, 5, 'rgba(240,250,230,0.8)', 1.4);
        st.shake = Math.max(st.shake, 3);
      }
    }

    /* ---------- 球 ---------- */
    function scoreGoal(team) {
      var st = g, b = st.ball;
      if (st.state !== 'play') return;
      st.score[team]++;
      st.lastScorer = team;
      st.kickTeam = 1 - team;
      st.state = 'goal'; st.stateT = 0;
      if (team === TEAM_CHN && st.humanLastKickT > 0) st.stats.goals++;
      st.charging = false; st.charge = 0; st.chargingP = null;
      for (var i = 0; i < st.players.length; i++) { var p = st.players[i]; p.charge = 0; if (p.team === team) p.cheerT = 1.9; }
      st.shake = 15;
      b.vx *= 0.22; b.vy = Math.min(b.vy, 70);
      if (team === TEAM_CHN) b.x = Math.max(b.x, GOAL_R - 34); else b.x = Math.min(b.x, GOAL_L + 34);
      b.x = clamp(b.x, 22, W - 22);
      spawnConfetti(team === TEAM_CHN ? GOAL_R - 30 : GOAL_L + 30, team);
      st.msg = { text: 'GOAL!', sub: team === TEAM_CHN ? '中国队进球！' : '日本队进球！', color: team === TEAM_CHN ? '#ffd45c' : '#8fc0ff', t: 1.95, max: 1.95, size: 2 };
      snd.goal(); snd.cheer(team === TEAM_CHN);
      updateHudDom();
    }
    function updateBall(dt) {
      var st = g, b = st.ball, inNet = st.state === 'goal';
      b.px = b.x;
      if (b.saveLock > 0) b.saveLock = Math.max(0, b.saveLock - dt);
      b.vy -= G * dt;
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.rot += (b.vx / BALL_R) * dt * 0.9;
      // 地面反弹 & 滚动摩擦
      if (b.y < BALL_R) {
        b.y = BALL_R;
        if (b.vy < -150) {
          snd.bounce(clamp(-b.vy / 520, 0.15, 1));
          dust(b.x, 2, 'rgba(240,250,230,0.65)', 0.8);
          b.vy = -b.vy * 0.56;
        } else b.vy = 0;
        b.vx *= Math.pow(0.42, dt);
        if (Math.abs(b.vx) < 10) b.vx = 0;
      } else {
        b.vx *= Math.pow(0.8, dt);
      }
      // 左右边界 + 球门
      if (b.x - BALL_R < GOAL_L) {
        if (!inNet && b.y < GOAL_H - 2 && b.x < GOAL_L - 3) { scoreGoal(TEAM_JPN); return; }
        // 横梁 / 门柱 / 后网
        if (b.y >= GOAL_H - 2) {
          if (b.px - BALL_R >= GOAL_L) { b.x = GOAL_L + BALL_R; b.vx = Math.abs(b.vx) * 0.48; b.vy *= 0.55; snd.post(); st.shake = Math.max(st.shake, 4); }
          else if (b.x - BALL_R < GOAL_L - GOAL_D) { b.x = GOAL_L - GOAL_D + BALL_R; b.vx = Math.abs(b.vx) * 0.32; b.y = Math.min(b.y, GOAL_H + 26); }
        } else if (b.x - BALL_R < GOAL_L - GOAL_D) {
          b.x = GOAL_L - GOAL_D + BALL_R; b.vx = Math.abs(b.vx) * 0.3;
        }
        if (b.x - BALL_R < 12) { b.x = 12 + BALL_R; b.vx = Math.abs(b.vx) * 0.3; }
      } else if (b.x + BALL_R > GOAL_R) {
        if (!inNet && b.y < GOAL_H - 2 && b.x > GOAL_R + 3) { scoreGoal(TEAM_CHN); return; }
        if (b.y >= GOAL_H - 2) {
          if (b.px + BALL_R <= GOAL_R) { b.x = GOAL_R - BALL_R; b.vx = -Math.abs(b.vx) * 0.48; b.vy *= 0.55; snd.post(); st.shake = Math.max(st.shake, 4); }
          else if (b.x + BALL_R > GOAL_R + GOAL_D) { b.x = GOAL_R + GOAL_D - BALL_R; b.vx = -Math.abs(b.vx) * 0.32; b.y = Math.min(b.y, GOAL_H + 26); }
        } else if (b.x + BALL_R > GOAL_R + GOAL_D) {
          b.x = GOAL_R + GOAL_D - BALL_R; b.vx = -Math.abs(b.vx) * 0.3;
        }
        if (b.x + BALL_R > W - 12) { b.x = W - 12 - BALL_R; b.vx = -Math.abs(b.vx) * 0.3; }
      }
      if (b.y > 640) { b.y = 640; if (b.vy > 0) b.vy = 0; }
    }

    /* ---------- 球与球员的互动：门将扑救、滑铲、头球、带球 ---------- */
    function ballPlayerInteraction(dt) {
      var st = g, b = st.ball; if (st.state !== 'play') return;
      for (var i = 0; i < st.players.length; i++) {
        var p = st.players[i];
        if (p.isGK) { keeperSave(p); continue; }
        // 滑铲：捅球 + 放倒对手
        if (p.slideT > 0) {
          if (!p.slideHit && Math.abs(b.x - p.x) < 56 && b.y < 84) {
            p.slideHit = true;
            b.vx = p.slideDir * Math.max(600, Math.abs(b.vx) + 360); b.vy = rand(120, 260); b.x = p.x + p.slideDir * 28; b.y = Math.max(b.y, 14);
            st.lastTouch = p.team; st.humanLastKickT = 0;
            if (p.isHuman) st.stats.tackles++;
            snd.kick(0.7); dust(b.x, 4, 'rgba(240,250,230,0.85)', 1.5);
          }
          for (var j = 0; j < st.players.length; j++) {
            var o = st.players[j];
            if (o.team === p.team || o.downT > 0 || o.isGK) continue;
            if (Math.abs(o.x - p.x) < 46 && o.y < 46) {
              o.downT = 1.0; o.vy = 175; o.vx = p.slideDir * 190; o.onGround = false; o.slideT = 0; o.charge = 0;
              if (o === st.ctrl) { st.charging = false; st.charge = 0; st.chargingP = null; }
              if (p.isHuman && st.lastTouch === TEAM_JPN) st.stats.tackles++;
              dust(o.x, 4, 'rgba(240,250,230,0.8)', 1.4); snd.head();
            }
          }
          continue;
        }
        if (p.downT > 0) continue;
        // 头球 / 凌空：球在头部高度
        if (b.y > 52) {
          var hx = p.x + p.facing * 2, hy = p.y + 95;
          if (Math.abs(b.x - hx) < 26 && Math.abs(b.y - hy) < 28) {
            var dirp = p.isHuman ? p.facing : (b.vx >= 0 ? 1 : -1);
            b.vx = dirp * 560 + p.vx * 0.35; b.vy = 250; b.y = Math.max(20, hy - 14); b.x = hx + dirp * 12;
            p.kickT = 0.24; p.touchCd = 0.3; st.lastTouch = p.team;
            if (p.isHuman) st.humanLastKickT = 2.5;
            snd.head(); dust(b.x, 2, 'rgba(240,250,230,0.7)', 1.1);
          }
          continue;
        }
        // 带球 / 停球（球在脚边、低平）
        if (p.kickT > 0.12 || p.kickCd > 0 || p.touchCd > 0) continue;
        var dx = b.x - p.x;
        if (Math.abs(dx) < 37 && b.y < 60) {
          if (Math.abs(p.vx) > 70) {
            var sgn = p.vx > 0 ? 1 : -1;
            b.x = p.x + sgn * 25; b.y = Math.max(b.y, BALL_R);
            b.vx = sgn * (Math.abs(p.vx) * 1.1 + 62);
            if (b.y <= BALL_R + 2) b.vy = Math.max(b.vy, 34);
            p.touchCd = 0.13; st.lastTouch = p.team;
          } else if (b.y < BALL_R + 4 && Math.abs(b.vx) > 40) {
            b.vx *= 0.55; p.touchCd = 0.14; st.lastTouch = p.team;
          }
        }
      }
    }

    function separatePlayers() {
      var st = g, ps = st.players;
      for (var i = 0; i < ps.length; i++) {
        for (var j = i + 1; j < ps.length; j++) {
          var a = ps[i], c = ps[j];
          if (a.downT > 0 || c.downT > 0 || a.slideT > 0 || c.slideT > 0) continue;
          if (Math.abs(a.y - c.y) > 46) continue;
          var dx = c.x - a.x, ad = Math.abs(dx);
          if (ad < 25) {
            var push = (25 - ad) * 0.5 * (dx >= 0 ? 1 : -1);
            a.x = clamp(a.x - push, 30, W - 30);
            c.x = clamp(c.x + push, 30, W - 30);
            if (a.isGK) a.x = clamp(a.x, 60, W - 60);
            if (c.isGK) c.x = clamp(c.x, 60, W - 60);
          }
        }
      }
    }

    /* ---------- 主步进 ---------- */
    function step(dt) {
      var st = g; if (!st) return;
      st.t += dt;
      if (st.shake > 0) st.shake = Math.max(0, st.shake - dt * 42);
      if (st.msg) { st.msg.t -= dt; if (st.msg.t <= 0) st.msg = null; }
      if (st.humanLastKickT > 0) st.humanLastKickT -= dt;
      updateFx(dt);
      var i, p;
      if (st.state === 'ready') {
        st.stateT += dt;
        for (i = 0; i < st.players.length; i++) { p = st.players[i]; p.kickT = Math.max(0, p.kickT - dt); }
        if (st.stateT >= 1.05) dropBall();
        return;
      }
      if (st.state === 'goal') {
        st.stateT += dt;
        for (i = 0; i < st.players.length; i++) {
          p = st.players[i]; p.kickT = Math.max(0, p.kickT - dt); if (p.cheerT > 0) p.cheerT -= dt;
          if (p.slideT > 0) p.slideT -= dt;
          p.vx = damp(p.vx, 0, 12, dt);
        }
        updateBall(dt);
        if (st.stateT >= 2.0) {
          if (st.score[TEAM_CHN] >= goalLimit || st.score[TEAM_JPN] >= goalLimit || st.timeLeft <= 0) { endMatch(); }
          else { placeForKickoff(); st.state = 'ready'; st.stateT = 0; }
        }
        return;
      }
      if (st.state === 'ended') return;
      // ---- play ----
      st.timeLeft -= dt;
      if (st.timeLeft <= 0) { st.timeLeft = 0; endMatch(); return; }
      if (st.aiFreezeT > 0) st.aiFreezeT -= dt;
      if (st.ctrlLock > 0) st.ctrlLock -= dt;
      updateCtrlSwitch();
      assignRoles();
      for (i = 0; i < st.players.length; i++) {
        p = st.players[i];
        if (p.kickT > 0) p.kickT = Math.max(0, p.kickT - dt);
        if (p.kickCd > 0) p.kickCd = Math.max(0, p.kickCd - dt);
        if (p.touchCd > 0) p.touchCd = Math.max(0, p.touchCd - dt);
        if (p.slideCd > 0) p.slideCd = Math.max(0, p.slideCd - dt);
        if (p.aiShotCd > 0) p.aiShotCd = Math.max(0, p.aiShotCd - dt);
        if (p.aiPassCd > 0) p.aiPassCd = Math.max(0, p.aiPassCd - dt);
        if (p.cheerT > 0) p.cheerT = Math.max(0, p.cheerT - dt);
        if (p.isGK) updateGK(p, dt);
        else if (p.isHuman) updateHuman(p, dt);
        else updateAI(p, dt);
      }
      separatePlayers();
      updateBall(dt);
      if (st.state !== 'play') return;
      ballPlayerInteraction(dt);
      updateHudDom();
    }

    /* ---------- 结算 / 退出 / 暂停 ---------- */
    function endMatch() {
      var st = g; if (st.state === 'ended') return;
      st.state = 'ended'; st.stateT = 0;
      st.charging = false; st.charge = 0; st.chargingP = null;
      for (var i = 0; i < st.players.length; i++) st.players[i].charge = 0;
      snd.whistle(true);
      updateHudDom();
      showResult();
    }
    function showResult() {
      var st = g, chn = st.score[TEAM_CHN], jpn = st.score[TEAM_JPN];
      var title = chn > jpn ? '赢啦！火柴人国足赢了！' : (chn < jpn ? '惜败…再来一场！' : '打平了！不分胜负');
      var o = {
        kicker: '火柴人足球 · 街机 3V3', title: title,
        stats: [
          { label: '比分 · 中国 : 日本', value: chn + ' : ' + jpn, hl: true },
          { label: '你的进球', value: st.stats.goals + ' 个', hl: false },
          { label: '你的射门 / 传球 / 滑铲', value: st.stats.shots + ' / ' + st.stats.passes + ' / ' + st.stats.tackles, hl: false },
          { label: '门将扑救 · 中国 / 日本', value: st.stats.savesChn + ' / ' + st.stats.savesJpn, hl: false },
          { label: '观众评价', value: chn > jpn ? '「这脚法，校队主力稳了！」' : (chn < jpn ? '「别急，球是圆的，再踢一场」' : '「有来有回，加时再战！」'), hl: false }
        ],
        again: restart, back: function () { doExit(false); },
        againText: opts.againText || '再来一场', backText: opts.backText || '退出街机'
      };
      $('.stk-res-kicker').textContent = o.kicker;
      $('.stk-res-title').textContent = o.title;
      var box = $('.stk-stats'); box.innerHTML = '';
      for (var i = 0; i < o.stats.length; i++) {
        var d = document.createElement('div'); d.className = 'stk-stat' + (o.stats[i].hl ? ' hl' : '');
        var a = document.createElement('span'); a.textContent = o.stats[i].label;
        var b = document.createElement('b'); b.textContent = o.stats[i].value;
        d.appendChild(a); d.appendChild(b); box.appendChild(d);
      }
      var btns = resultEl.querySelectorAll('.stk-pbtns .stk-b');
      if (btns[0]) btns[0].textContent = o.againText;
      if (btns[1]) btns[1].textContent = o.backText;
      resultEl.classList.remove('hidden');
      st.resultShown = true;
      if (opts.onResult) { try { opts.onResult(o, inst); } catch (e) {} }
    }
    function restart() {
      resultEl.classList.add('hidden');
      pauseEl.classList.add('hidden');
      paused = false;
      resetAll();
    }
    function setPaused(v) {
      if (disposed) return;
      if (g.state === 'ended') return;
      v = !!v;
      if (paused === v) return;
      paused = v;
      pauseEl.classList.toggle('hidden', !paused);
      if (paused) { g.charging = false; g.charge = 0; g.chargingP = null; g.keys = {}; g.touchSprint = false; }
      if (opts.onPause) { try { opts.onPause(paused, inst); } catch (e) {} }
    }
    function togglePause() { if (g.state === 'ended') return; setPaused(!paused); }
    function doExit(flag) {
      if (disposed) return;
      snd.click();
      resultEl.classList.add('hidden'); pauseEl.classList.add('hidden');
      if (opts.onExit) { try { opts.onExit(flag, inst); } catch (e) {} }
      else inst.destroy();
    }
    function showToast(msg, ms) {
      // 简单玩法提示走 st.msg（画在画布上），同时通过 opts.onToast 通知宿主
      if (opts.onToast) { try { opts.onToast(msg, ms || 2000); } catch (e) {} }
      var st = g; if (st && st.state === 'ready') st.msg = { text: '准备开球', sub: '横版火柴人足球 · 球从天上掉下来，抢到就开踢', color: '#ffffff', t: 1.0, max: 1.0, size: 1 };
    }
    function toggleMute() {
      var m = !snd.isMuted(); snd.setMuted(m);
      if (muteBtn) muteBtn.textContent = '音效：' + (m ? '关' : '开');
      if (opts.onToast) { try { opts.onToast('音效：' + (m ? '关' : '开'), 800); } catch (e) {} }
    }

    /* ---------- 渲染 ---------- */
    function drawCenterText(text, sub, color, k, big) {
      // k: 0..1 生命周期进度
      var pop = k < 0.12 ? 0.55 + 0.45 * easeOut(k / 0.12) : 1;
      var alpha = k > 0.86 ? (1 - k) / 0.14 : 1;
      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.translate(W / 2, 250);
      ctx.scale(pop, pop);
      var size = big === 2 ? 112 : 64;
      ctx.font = '900 ' + size + 'px "Microsoft YaHei", "PingFang SC", "Arial Black", sans-serif';
      ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(8,14,22,0.9)'; ctx.lineWidth = size * 0.16;
      ctx.strokeText(text, 0, 0);
      ctx.fillStyle = color; ctx.fillText(text, 0, 0);
      if (sub) {
        ctx.font = '800 27px "Microsoft YaHei", "PingFang SC", sans-serif';
        ctx.strokeStyle = 'rgba(8,14,22,0.85)'; ctx.lineWidth = 7; ctx.strokeText(sub, 0, size * 0.78 + 22);
        ctx.fillStyle = '#ffffff'; ctx.fillText(sub, 0, size * 0.78 + 22);
      }
      ctx.restore();
    }

    function render() {
      var st = g; if (!st) return;
      ctx.save();
      if (st.shake > 0.2) ctx.translate(rand(-1, 1) * st.shake * 0.5, rand(-1, 1) * st.shake * 0.35);
      ctx.drawImage(bg, 0, 0);
      // 球员
      var ctrl = st.ctrl;
      for (var i = 0; i < st.players.length; i++) {
        var p = st.players[i];
        drawStick(ctx, p, p === ctrl, st.t);
      }
      drawBall(ctx, st.ball);
      // 粒子
      for (i = 0; i < st.fx.length; i++) {
        var f = st.fx[i], fk = f.life / f.max;
        ctx.save(); ctx.globalAlpha = (1 - fk) * 0.85; ctx.fillStyle = f.color;
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (0.6 + fk * 0.8), 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }
      for (i = 0; i < st.confetti.length; i++) {
        var c = st.confetti[i], ck = c.life / c.max;
        ctx.save(); ctx.globalAlpha = clamp(1 - ck * ck, 0, 1); ctx.translate(c.x, c.y); ctx.rotate(c.rot);
        ctx.fillStyle = c.color; ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h); ctx.restore();
      }
      // 提示文字
      if (st.state === 'ready') {
        var kk = clamp(st.stateT / 1.05, 0, 1);
        drawCenterText('准备开球', '横版火柴人足球 · 球从天上掉下来，抢到就开踢', '#ffffff', kk, 1);
      }
      if (st.state === 'play' && st.timeLeft <= 10 && st.timeLeft > 0) {
        // 最后 10 秒计时提醒
        ctx.save(); ctx.globalAlpha = 0.7 + 0.3 * Math.sin(st.t * 10);
        ctx.textAlign = 'center'; ctx.font = '900 30px "Microsoft YaHei", sans-serif';
        ctx.strokeStyle = 'rgba(8,14,22,0.85)'; ctx.lineWidth = 7;
        var secTxt = '最后 ' + Math.ceil(st.timeLeft) + ' 秒！';
        ctx.strokeText(secTxt, W / 2, 150); ctx.fillStyle = '#ffe066'; ctx.fillText(secTxt, W / 2, 150);
        ctx.restore();
      }
      if (st.msg) drawCenterText(st.msg.text, st.msg.sub, st.msg.color, 1 - st.msg.t / st.msg.max, st.msg.size || 1);
      if (paused) {
        ctx.fillStyle = 'rgba(4,10,18,0.35)'; ctx.fillRect(0, 0, W, H);
      }
      ctx.restore();
    }

    /* ---------- 事件绑定 ---------- */
    function onKeyDown(e) {
      if (disposed) return;
      var t = e.target, tag = t && t.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
      var c = e.code;
      snd.resume();
      if (c === 'Escape' || c === 'KeyP') {
        togglePause(); e.preventDefault();
        return;
      }
      if (paused) return;
      if (c === 'KeyM') { toggleMute(); return; }
      var st = g;
      if (st.state === 'ended') {
        if (!e.repeat && (c === 'Enter' || c === 'Space')) { restart(); e.preventDefault(); }
        return;
      }
      if (c === 'Space' || c === 'ArrowUp' || c === 'ArrowDown' || c === 'ArrowLeft' || c === 'ArrowRight') e.preventDefault();
      st.keys[c] = true;
      if (e.repeat) return;
      if (c === 'KeyW' || c === 'ArrowUp') tryJump();
      else if (c === 'Space' || c === 'KeyJ') chargeStart();
      else if (c === 'KeyF' || c === 'KeyK') humanPass();
      else if (c === 'KeyS' || c === 'ArrowDown') trySlide();
      else if (c === 'KeyE') switchCtrlManual();
    }
    function onKeyUp(e) {
      if (disposed) return;
      var c = e.code;
      if (!c) { if (g) g.keys = {}; if (g) g.touchSprint = false; return; }
      if (g) g.keys[c] = false;
      if (c === 'Space' || c === 'KeyJ') chargeEnd();
    }
    function onBlur() { if (g) { g.keys = {}; g.touchSprint = false; } }

    // 按钮
    root.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
      if (!b) return;
      var act = b.getAttribute('data-act');
      snd.resume();
      if (act === 'pause') togglePause();
      else if (act === 'resume') setPaused(false);
      else if (act === 'exit') doExit(false);
      else if (act === 'again') restart();
      else if (act === 'mute') toggleMute();
    });
    // 触屏方向键 / 动作键
    var pad = $('.stk-pad');
    Array.prototype.forEach.call(pad.querySelectorAll('[data-pad]'), function (b) {
      var kind = b.getAttribute('data-pad');
      function down(e) {
        e.preventDefault(); if (disposed || paused) return; snd.resume();
        b.classList.add('on');
        var st = g; if (!st) return;
        if (kind === 'left') st.keys.KeyA = true;
        else if (kind === 'right') st.keys.KeyD = true;
        else if (kind === 'sprint') st.touchSprint = true;
        else if (kind === 'jump') tryJump();
        else if (kind === 'shoot') chargeStart();
        else if (kind === 'pass') humanPass();
        else if (kind === 'slide') trySlide();
      }
      function up(e) {
        if (e) e.preventDefault();
        b.classList.remove('on');
        var st = g; if (!st) return;
        if (kind === 'left') st.keys.KeyA = false;
        else if (kind === 'right') st.keys.KeyD = false;
        else if (kind === 'sprint') st.touchSprint = false;
        else if (kind === 'shoot') chargeEnd();
      }
      b.addEventListener('pointerdown', down);
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('pointerleave', up);
    });
    root.addEventListener('pointerdown', function () { snd.resume(); }, { passive: true });

    /* ---------- 尺寸自适应（容器内等比缩放 1280×720） ---------- */
    function resize() {
      var w = host.clientWidth || 960, h = host.clientHeight || 540;
      var s = Math.min(w / W, h / H);
      stage.style.transform = 'translate(-50%,-50%) scale(' + s.toFixed(4) + ')';
    }

    /* ---------- 主循环 ---------- */
    function frame(ts) {
      if (disposed) return;
      rafId = requestAnimationFrame(frame);
      var dt = lastTs ? (ts - lastTs) / 1000 : 0.016; lastTs = ts;
      if (dt > 0.05) dt = 0.05;
      if (!paused && g) step(dt);
      render();
    }

    /* ---------- 实例 API ---------- */
    inst.game = function () { return g; };
    inst.pause = function () { setPaused(true); };
    inst.resume = function () { setPaused(false); };
    inst.isPaused = function () { return paused; };
    inst.restart = restart;
    inst.resize = resize;
    inst.destroy = function () {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(toastTimer);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('resize', resize);
      if (ro) { try { ro.disconnect(); } catch (e) {} ro = null; }
      if (opts.onPause) { try { opts.onPause(false, inst); } catch (e) {} }
      if (root.parentNode) root.parentNode.removeChild(root);
    };
    inst.debug = {
      snap: function () {
        var st = g; if (!st) return null;
        var p = st.ctrl;
        return {
          state: st.state, paused: paused, score: st.score.slice(), timeLeft: +st.timeLeft.toFixed(2),
          ctrl: p ? { name: p.name, x: +p.x.toFixed(1), y: +p.y.toFixed(1), vx: +p.vx.toFixed(1), charging: !!p.charge, charge: +st.charge.toFixed(2) } : null,
          ball: { x: +st.ball.x.toFixed(1), y: +st.ball.y.toFixed(1), vx: +st.ball.vx.toFixed(1), vy: +st.ball.vy.toFixed(1) },
          stats: { shots: st.stats.shots, goals: st.stats.goals, passes: st.stats.passes, tackles: st.stats.tackles, savesChn: st.stats.savesChn, savesJpn: st.stats.savesJpn },
          charge: +st.charge.toFixed(2), charging: st.charging, msg: st.msg ? st.msg.text : '', canvasW: cv.width
        };
      },
      setTime: function (t) { if (g) g.timeLeft = t; },
      setScore: function (a, b) { if (g) { g.score = [a, b]; updateHudDom(); } },
      putBall: function (x, y, vx, vy) { var b = g.ball; b.x = x; b.y = y || BALL_R; b.vx = vx || 0; b.vy = vy || 0; b.px = b.x; },
      giveBall: function () {
        var st = g, p = st.ctrl; if (!p) return '';
        st.ball.x = p.x + p.facing * 22; st.ball.y = 18; st.ball.vx = 0; st.ball.vy = 0;
        p.touchCd = 0; p.kickCd = 0; p.kickT = 0;
        return p.name;
      },
      placeCtrl: function (x, facing) { var p = g.ctrl; if (!p) return; p.x = clamp(x, 40, W - 40); if (facing) p.facing = facing; },
      freeze: function (sec) { if (g) g.aiFreezeT = sec === undefined ? 8 : sec; return true; },
      // 快进推演（不渲染）：按固定步长推进 sec 秒，用于验证 AI 对抗节奏与进球流程
      advance: function (sec, dt) {
        if (!g) return null;
        var stp = dt || 0.033, n = Math.round((sec || 10) / stp), goals = [];
        var lastScore = g.score[0] + g.score[1];
        for (var i = 0; i < n; i++) {
          if (g.state === 'ended') break;
          step(stp);
          var tot = g.score[0] + g.score[1];
          if (tot > lastScore) { lastScore = tot; goals.push({ t: +g.timeLeft.toFixed(1), score: g.score.slice() }); }
        }
        var s = g;
        return { state: s.state, score: s.score.slice(), timeLeft: +s.timeLeft.toFixed(1), goals: goals, savesChn: s.stats.savesChn, savesJpn: s.stats.savesJpn, ball: { x: +s.ball.x.toFixed(0), y: +s.ball.y.toFixed(0) } };
      },
      parkOpp: function () { for (var i = 0; i < g.players.length; i++) { var p = g.players[i]; if (p.team === TEAM_JPN && !p.isGK) { p.x = W - 150 - p.home * 26; p.vx = 0; p.y = 0; p.vy = 0; p.onGround = true; } } return true; },
      kick: function (power, high) { if (!g.ctrl) return; g.charging = false; g.charge = 0; g.chargingP = null; if (g.ctrl.charge) g.ctrl.charge = 0; humanKick(g.ctrl, power === undefined ? 1 : power, !!high); },
      jump: tryJump, slide: trySlide, pass: humanPass,
      spawnAt: function (team, x) { for (var i = 0; i < g.players.length; i++) { var p = g.players[i]; if (p.team === team && p.role === '前锋') { p.x = x; return true; } } return false; }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    window.addEventListener('resize', resize);
    if (window.ResizeObserver) { try { ro = new ResizeObserver(function () { resize(); }); ro.observe(host); } catch (e) { ro = null; } }

    snd.setMuted(!!opts.muted);
    if (muteBtn) muteBtn.textContent = '音效：' + (snd.isMuted() ? '关' : '开');
    resetAll();
    resize();
    lastTs = 0;
    rafId = requestAnimationFrame(frame);
    return inst;
  }

  window.StickGame = { mount: mount, version: '1.0.0' };
})();
