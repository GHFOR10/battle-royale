/* =========================================================================
 * game.js — میدان نبرد: بتل رویال سه‌بعدی
 * ساخته‌ی غفور مدیرزاده
 * موتور: Three.js (نسخه‌ی محلی) — منطق خالص در js/logic.js
 * ========================================================================= */
(function () {
  'use strict';

  var THREE = window.THREE;
  var BR = window.BR;
  function $(id) { return document.getElementById(id); }

  if (!THREE || !BR) {
    var note = $('loadNote');
    if (note) { note.textContent = 'خطا: کتابخانه‌های بازی بارگذاری نشدند.'; }
    return;
  }

  /* =====================================================================
   * ۱) صدا — همه با Web Audio API ساخته می‌شود (بدون فایل خارجی)
   * ===================================================================== */
  var Sound = (function () {
    var ctx = null, master = null, on = true;

    function ac() {
      if (ctx) { return ctx; }
      var A = window.AudioContext || window.webkitAudioContext;
      if (!A) { return null; }
      ctx = new A();
      master = ctx.createGain();
      master.gain.value = 0.33;
      master.connect(ctx.destination);
      return ctx;
    }
    function t0() { return ctx.currentTime; }

    function noiseSrc(dur) {
      var n = Math.max(1, Math.floor(ctx.sampleRate * dur));
      var buf = ctx.createBuffer(1, n, ctx.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < n; i++) { d[i] = (Math.random() * 2 - 1) * (1 - i / n); }
      var s = ctx.createBufferSource();
      s.buffer = buf;
      return s;
    }
    function blip(f1, f2, dur, type, gain) {
      if (!on || !ac()) { return; }
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(Math.max(20, f1), t0());
      o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t0() + dur);
      g.gain.setValueAtTime(0.0001, t0());
      g.gain.exponentialRampToValueAtTime(Math.max(0.001, gain || 0.25), t0() + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0() + dur);
      o.connect(g); g.connect(master);
      o.start(); o.stop(t0() + dur + 0.04);
    }
    function noiseHit(dur, freq, gain) {
      if (!on || !ac()) { return; }
      var s = noiseSrc(dur);
      var f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(freq, t0());
      f.frequency.exponentialRampToValueAtTime(Math.max(140, freq * 0.3), t0() + dur);
      var g = ctx.createGain();
      g.gain.setValueAtTime(Math.max(0.001, gain), t0());
      g.gain.exponentialRampToValueAtTime(0.0001, t0() + dur);
      s.connect(f); f.connect(g); g.connect(master);
      s.start();
    }

    return {
      resume: function () {
        if (ac() && ctx.state === 'suspended') { ctx.resume(); }
      },
      setOn: function (v) { on = !!v; if (on) { ac(); } },
      isOn: function () { return on; },
      shoot: function (kind) {
        if (!on) { return; }
        if (kind === 'rifle') { noiseHit(0.085, 2400, 0.24); blip(340, 120, 0.08, 'square', 0.12); }
        else if (kind === 'shotgun') { noiseHit(0.30, 1500, 0.30); blip(160, 52, 0.24, 'sawtooth', 0.15); }
        else { noiseHit(0.12, 1900, 0.20); blip(440, 150, 0.09, 'square', 0.11); }
      },
      hit: function () { blip(1500, 800, 0.05, 'triangle', 0.13); },
      kill: function () { blip(700, 1100, 0.10, 'triangle', 0.18); blip(1050, 1500, 0.12, 'sine', 0.12); },
      hurt: function () { noiseHit(0.16, 700, 0.18); blip(240, 90, 0.16, 'sawtooth', 0.12); },
      pickup: function () { blip(660, 990, 0.09, 'sine', 0.18); setTimeout(function () { blip(990, 1320, 0.10, 'sine', 0.15); }, 85); },
      zone: function () { blip(300, 520, 0.35, 'sine', 0.10); },
      win: function () {
        var notes = [523, 659, 784, 1046];
        for (var i = 0; i < notes.length; i++) {
          (function (f, i) { setTimeout(function () { blip(f, f * 1.01, 0.22, 'triangle', 0.20); }, i * 140); })(notes[i], i);
        }
      },
      lose: function () {
        blip(330, 180, 0.5, 'sawtooth', 0.16);
        setTimeout(function () { blip(220, 110, 0.6, 'sine', 0.16); }, 220);
      }
    };
  })();

  /* =====================================================================
   * ۲) وضعیت بازی
   * ===================================================================== */
  var dom = {
    hud: $('hud'), loading: $('loading'), start: $('start'), end: $('end'),
    aliveCount: $('aliveCount'), killCount: $('killCount'), zoneTimer: $('zoneTimer'),
    weaponName: $('weaponName'), hpFill: $('hpFill'), feed: $('feed'), toast: $('toast'),
    vignette: $('vignette'), muteBtn: $('muteBtn'),
    loadBar: $('loadBar'), loadPercent: $('loadPercent'), loadNote: $('loadNote'),
    bestRank: $('bestRank'), startBtn: $('startBtn'), startMuteBtn: $('startMuteBtn'),
    endTitle: $('endTitle'), endSub: $('endSub'), endRank: $('endRank'),
    endKills: $('endKills'), endTime: $('endTime'), bestLine: $('bestLine'),
    againBtn: $('againBtn'), menuBtn: $('menuBtn'),
    joyZone: $('joyZone'), joyBase: $('joyBase'), joyKnob: $('joyKnob'),
    lookZone: $('lookZone'), fireBtn: $('fireBtn'), crosshair: $('crosshair')
  };

  var S = {
    phase: 'loading',       // loading | menu | playing | over
    time: 0,
    alive: 12,
    total: 12,
    kills: 0,
    rank: 0,
    won: false,
    zoneRadius: BR.ZONE.startRadius,
    zoneStage: 0,
    zoneNext: 0,
    lastStage: 0,
    finalNotified: false,
    shake: 0,
    hurt: 0,
    muted: false
  };

  var P = {
    name: 'تو', isPlayer: true, alive: true, hp: 100,
    x: 0, z: 0, yaw: 0, cool: 0, weapon: 'pistol',
    group: null, moving: false, flash: 0
  };

  var chars = [];
  var bots = [];
  var items = [];
  var fx = [];

  var scene = null, camera = null, renderer = null;
  var zoneLine = null, zoneWall = null, zoneRendered = -1;
  var lastT = 0, rafId = null, hudAcc = 0, menuAngle = 0;

  var camYaw = 0, camPitch = 0.08;
  var input = { mx: 0, mz: 0, firing: false, keys: {} };

  /* =====================================================================
   * ۳) ابزارهای کوچک
   * ===================================================================== */
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function shortAngle(a) {
    while (a > Math.PI) { a -= Math.PI * 2; }
    while (a < -Math.PI) { a += Math.PI * 2; }
    return a;
  }
  function vibrate(ms) {
    try { if (navigator.vibrate) { navigator.vibrate(ms); } } catch (e) { /* ignore */ }
  }

  function getBest() {
    try {
      var v = parseInt(localStorage.getItem('br_best_rank') || '0', 10);
      return (v >= 1 && v <= S.total) ? v : 0;
    } catch (e) { return 0; }
  }
  function setBest(v) {
    try { localStorage.setItem('br_best_rank', String(v)); } catch (e) { /* ignore */ }
  }
  function bestLabel(v) {
    if (!v) { return '—'; }
    if (v === 1) { return '۱ از ۱۲ — قهرمان!'; }
    return BR.faNum(v) + ' از ' + BR.faNum(S.total);
  }

  /* =====================================================================
   * ۴) ساخت دنیا
   * ===================================================================== */
  function buildScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a1120);
    scene.fog = new THREE.Fog(0x0a1120, 75, 240);

    camera = new THREE.PerspectiveCamera(66, window.innerWidth / window.innerHeight, 0.1, 500);
    camera.position.set(0, 40, 90);

    renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight);
    $('game').appendChild(renderer.domElement);

    var hemi = new THREE.HemisphereLight(0x9fc4ff, 0x1a2433, 0.95);
    scene.add(hemi);
    var dir = new THREE.DirectionalLight(0xfff2d0, 0.9);
    dir.position.set(60, 90, 35);
    scene.add(dir);
    var fill = new THREE.DirectionalLight(0x5fa8ff, 0.25);
    fill.position.set(-50, 40, -60);
    scene.add(fill);

    // زمین
    var half = BR.MAP.halfSize;
    var ground = new THREE.Mesh(
      new THREE.PlaneGeometry(half * 2, half * 2),
      new THREE.MeshLambertMaterial({ color: 0x1c2637 })
    );
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);
    var grid = new THREE.GridHelper(half * 2, 26, 0x2d4058, 0x1f2b3c);
    grid.position.y = 0.02;
    if (grid.material) { grid.material.transparent = true; grid.material.opacity = 0.55; }
    scene.add(grid);

    // دیوارهای مرزی (فقط ظاهری)
    var wallMat = new THREE.MeshLambertMaterial({ color: 0x111a28 });
    var bmat = [
      [0, half, half * 2, 2], [0, -half, half * 2, 2],
      [half, 0, 2, half * 2], [-half, 0, 2, half * 2]
    ];
    for (var i = 0; i < bmat.length; i++) {
      var bd = bmat[i];
      var wm = new THREE.Mesh(new THREE.BoxGeometry(bd[2], 9, bd[3]), wallMat);
      wm.position.set(bd[0], 4.5, bd[1]);
      scene.add(wm);
    }

    // ساختمان‌ها و سنگرها
    var palette = [0x33445f, 0x3a4a63, 0x2e3f57, 0x3f4f6a];
    for (var k = 0; k < BR.MAP.boxes.length; k++) {
      var b = BR.MAP.boxes[k];
      var isBuilding = b.type === 'building';
      var col = isBuilding ? palette[k % palette.length] : 0x46543a;
      var mesh = new THREE.Mesh(
        new THREE.BoxGeometry(b.w, b.h, b.d),
        new THREE.MeshLambertMaterial({ color: col })
      );
      mesh.position.set(b.x, b.h / 2, b.z);
      scene.add(mesh);
      if (isBuilding) {
        var cap = new THREE.Mesh(
          new THREE.BoxGeometry(b.w + 0.7, 0.35, b.d + 0.7),
          new THREE.MeshLambertMaterial({ color: 0x4a5c78 })
        );
        cap.position.set(b.x, b.h + 0.15, b.z);
        scene.add(cap);
      }
    }

    // نمایانگر دایره‌ی امن
    var segs = 96;
    var pos = new Float32Array((segs + 1) * 3);
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    zoneLine = new THREE.Line(g, new THREE.LineBasicMaterial({
      color: 0x66e0ff, transparent: true, opacity: 0.85, fog: false
    }));
    zoneLine.position.y = 0.07;
    scene.add(zoneLine);

    zoneWall = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 26, 48, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x55d0ff, transparent: true, opacity: 0.10,
        side: THREE.DoubleSide, depthWrite: false, fog: false
      })
    );
    zoneWall.position.y = 13;
    scene.add(zoneWall);

    // بازیکن
    P.group = makeCharacterMesh(0x4de1ff, true);
    scene.add(P.group);

    updateZoneVisual(BR.ZONE.startRadius, true);
  }

  function makeCharacterMesh(color, isPlayer) {
    var group = new THREE.Group();
    var bodyMat = new THREE.MeshLambertMaterial({ color: color });
    var darkMat = new THREE.MeshLambertMaterial({ color: 0x18202e });

    var legs = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.9, 0.36), darkMat);
    legs.position.y = 0.46;
    var torso = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.8, 0.48), bodyMat);
    torso.position.y = 1.3;
    var head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 12, 10), bodyMat);
    head.position.y = 1.88;
    var gun = new THREE.Mesh(
      new THREE.BoxGeometry(0.13, 0.15, 0.85),
      new THREE.MeshLambertMaterial({ color: 0x0d131b })
    );
    gun.position.set(0.33, 1.28, -0.48);
    var flash = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffe27a })
    );
    flash.position.set(0.33, 1.28, -0.98);
    flash.visible = false;

    group.add(legs); group.add(torso); group.add(head); group.add(gun); group.add(flash);
    group.userData = { legs: legs, torso: torso, head: head, flash: flash, gun: gun };
    return group;
  }

  function updateZoneVisual(radius, force) {
    if (!zoneLine) { return; }
    if (!force && Math.abs(radius - zoneRendered) < 0.12) { return; }
    zoneRendered = radius;
    var segs = 96;
    var attr = zoneLine.geometry.getAttribute('position');
    for (var i = 0; i <= segs; i++) {
      var a = (i / segs) * Math.PI * 2;
      attr.setX(i, Math.cos(a) * radius);
      attr.setY(i, 0);
      attr.setZ(i, Math.sin(a) * radius);
    }
    attr.needsUpdate = true;
    zoneLine.geometry.computeBoundingSphere();
    zoneWall.scale.set(radius, 1, radius);
  }

  /* =====================================================================
   * ۵) آیتم‌ها
   * ===================================================================== */
  function makeItemMesh(item) {
    var group = new THREE.Group();
    var ring = new THREE.Mesh(
      new THREE.RingGeometry(0.5, 0.68, 20),
      new THREE.MeshBasicMaterial({
        color: item.type === 'health' ? 0x2ee08a : (BR.WEAPONS[item.key] || { color: 0xffffff }).color,
        transparent: true, opacity: 0.55, side: THREE.DoubleSide
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.5;
    group.add(ring);

    if (item.type === 'weapon') {
      var def = BR.WEAPONS[item.key];
      var body = new THREE.Mesh(
        new THREE.BoxGeometry(0.20, 0.22, 0.95),
        new THREE.MeshLambertMaterial({ color: def.color, emissive: def.color, emissiveIntensity: 0.4 })
      );
      body.position.y = 0.1;
      var barrel = new THREE.Mesh(
        new THREE.BoxGeometry(0.09, 0.09, 0.4),
        new THREE.MeshLambertMaterial({ color: 0x1b2333 })
      );
      barrel.position.set(0, 0.12, -0.6);
      group.add(body); group.add(barrel);
    } else {
      var box = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 0.45, 0.36),
        new THREE.MeshLambertMaterial({ color: 0x2ee08a, emissive: 0x0d6039, emissiveIntensity: 0.5 })
      );
      var c1 = new THREE.Mesh(
        new THREE.BoxGeometry(0.30, 0.09, 0.38),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
      );
      c1.position.y = 0.12;
      var c2 = new THREE.Mesh(
        new THREE.BoxGeometry(0.09, 0.30, 0.38),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
      );
      c2.position.y = 0.12;
      group.add(box); group.add(c1); group.add(c2);
    }
    group.position.set(item.x, 0.62, item.z);
    return group;
  }

  function spawnItems() {
    for (var i = 0; i < items.length; i++) {
      if (items[i].mesh) { scene.remove(items[i].mesh); }
    }
    items = BR.spawnLoot(Math.random);
    for (var j = 0; j < items.length; j++) {
      items[j].mesh = makeItemMesh(items[j]);
      scene.add(items[j].mesh);
    }
  }

  /* =====================================================================
   * ۶) شروع مسابقه
   * ===================================================================== */
  function resetMatch() {
    // پاک‌سازی ربات‌ها
    for (var i = 0; i < bots.length; i++) {
      if (bots[i].group) { scene.remove(bots[i].group); }
    }
    bots = [];
    chars = [];
    fx.length = 0;

    var spawns = BR.makeSpawnPoints(S.total, Math.random, 78);
    // بازیکن
    P.alive = true; P.hp = 100; P.cool = 0; P.weapon = 'pistol'; P.flash = 0;
    P.x = spawns[0].x; P.z = spawns[0].z;
    P.group.visible = true;
    P.group.rotation.set(0, 0, 0);
    P.group.position.set(P.x, 0, P.z);
    var dc = Math.sqrt(P.x * P.x + P.z * P.z) || 1;
    camYaw = Math.atan2(P.x / dc, P.z / dc);
    camPitch = 0.06;

    chars.push(P);

    // ۱۱ ربات
    var names = BR.pickBotNames(Math.random, S.total - 1);
    var colors = [0xff8f5a, 0xff5b6e, 0xffd166, 0x9d7cff, 0x7dffb0, 0x66c8ff,
      0xff7bd0, 0xc0ff7d, 0xffa8a8, 0x8fa9ff, 0xffe27a];
    for (var b = 0; b < names.length; b++) {
      var sp = spawns[(b + 1) % spawns.length];
      var wpn = BR.WEAPON_ORDER[Math.floor(Math.random() * BR.WEAPON_ORDER.length)];
      var bot = {
        name: names[b], isPlayer: false, alive: true, hp: 100,
        x: sp.x, z: sp.z, yaw: 0, cool: rnd(0.4, 1.6), weapon: wpn,
        group: makeCharacterMesh(colors[b % colors.length], false),
        think: 0, target: null, wp: { x: 0, z: 0 }, wpT: 0,
        speed: rnd(3.8, 5.2), pref: 0, accuracy: rnd(0.35, 0.72),
        strafe: Math.random() < 0.5 ? 1 : -1, phase: Math.random() * 6.28,
        deadT: 0, fallDir: 1, flash: 0, moving: false, hitT: 0
      };
      bot.pref = clamp(BR.WEAPONS[wpn].range * 0.42, 7, 26);
      bot.weaponRange = Math.min(BR.WEAPONS[wpn].range, 46);
      bot.group.position.set(bot.x, 0, bot.z);
      scene.add(bot.group);
      bots.push(bot);
      chars.push(bot);
      pickWaypoint(bot);
    }

    spawnItems();
    updateZoneVisual(BR.ZONE.startRadius, true);
    zoneRendered = -1;
  }

  function startMatch() {
    dom.start.classList.add('hidden');
    dom.end.classList.add('hidden');
    dom.hud.classList.remove('hidden');
    dom.feed.innerHTML = '';
    S.time = 0; S.kills = 0; S.alive = S.total; S.rank = 0; S.won = false;
    S.lastStage = 0; S.shake = 0; S.hurt = 0; S.zoneStage = 0; S.finalNotified = false;
    input.firing = false; input.mx = 0; input.mz = 0;
    resetMatch();
    S.zoneRadius = BR.ZONE.startRadius;
    S.zoneNext = BR.ZONE.stages[0].wait;
    S.phase = 'playing';
    lastT = 0;
    Sound.resume();
    updateHudText(true);
    updateHpBar();
    addFeed('مسابقه شروع شد — ' + BR.faNum(S.total) + ' جنگجو در میدان', false, false);
  }

  /* =====================================================================
   * ۷) حلقه‌ی بازی
   * ===================================================================== */
  function loop(now) {
    rafId = requestAnimationFrame(loop);
    if (!lastT) { lastT = now; }
    var dt = Math.min(0.05, Math.max(0, (now - lastT) / 1000));
    lastT = now;

    if (S.phase === 'menu' || S.phase === 'loading') {
      menuAngle += dt * 0.07;
      camera.position.set(Math.cos(menuAngle) * 96, 46, Math.sin(menuAngle) * 96);
      camera.lookAt(0, 2, 0);
      renderer.render(scene, camera);
      return;
    }
    if (S.phase === 'playing') {
      updatePlaying(dt);
    } else if (S.phase === 'over') {
      updateAfterEnd(dt);
    }
    updateFx(dt);
    renderer.render(scene, camera);
  }

  function updatePlaying(dt) {
    S.time += dt;

    updateZone(dt);
    updatePlayer(dt);
    updateCamera(dt);
    for (var i = 0; i < bots.length; i++) { updateBot(bots[i], dt); }
    updateItems(dt);
    updateFlash(dt);

    S.shake = Math.max(0, S.shake - dt * 2.2);
    S.hurt = Math.max(0, S.hurt - dt * 1.7);
    dom.vignette.style.opacity = (S.hurt * 0.9).toFixed(2);

    hudAcc += dt;
    if (hudAcc > 0.12) { hudAcc = 0; updateHudText(false); }
    updateHpBar();
  }

  function updateAfterEnd(dt) {
    for (var i = 0; i < bots.length; i++) {
      var b = bots[i];
      if (!b.alive) {
        b.deadT += dt;
        var k = Math.min(1, b.deadT * 3);
        b.group.rotation.z = b.fallDir * k * 1.45;
        b.group.position.y = -0.2 * k;
      }
    }
    if (!P.alive) {
      P.group.rotation.z = Math.min(1.4, P.group.rotation.z + dt * 3);
    }
    if (S.shake > 0) { S.shake = Math.max(0, S.shake - dt * 2); }
    dom.vignette.style.opacity = '0';
    updateCamera(dt);
  }

  /* =====================================================================
   * ۸) بازیکن
   * ===================================================================== */
  function camForward() {
    var cp = Math.cos(camPitch), sp = Math.sin(camPitch);
    return new THREE.Vector3(-Math.sin(camYaw) * cp, sp, -Math.cos(camYaw) * cp);
  }

  function updatePlayer(dt) {
    if (!P.alive) { return; }
    P.yaw = camYaw;
    P.cool = Math.max(0, P.cool - dt);

    var fx_ = -Math.sin(camYaw), fz_ = -Math.cos(camYaw);
    var rx = Math.cos(camYaw), rz = -Math.sin(camYaw);

    var mx = input.mx, mz = input.mz;
    if (input.keys.w) { mz -= 1; }
    if (input.keys.s) { mz += 1; }
    if (input.keys.a) { mx -= 1; }
    if (input.keys.d) { mx += 1; }
    var len = Math.sqrt(mx * mx + mz * mz);
    if (len > 1) { mx /= len; mz /= len; }

    var speed = 6.6;
    var vx = (fx_ * (-mz) + rx * mx) * speed;
    var vz = (fz_ * (-mz) + rz * mx) * speed;
    P.x += vx * dt;
    P.z += vz * dt;
    BR.resolveCollisions(P, 0.44);
    BR.clampToMap(P, BR.MAP.halfSize - 1.2);

    P.moving = len > 0.06;
    var bob = P.moving ? Math.abs(Math.sin(S.time * 10)) * 0.06 : 0;
    P.group.position.set(P.x, bob, P.z);
    P.group.rotation.y = P.yaw;

    if (P.flash > 0) {
      P.flash -= dt;
      P.group.userData.flash.visible = P.flash > 0;
    }

    if (input.firing) { tryFire(); }
  }

  function updateCamera(dt) {
    var head = new THREE.Vector3(P.x, 1.66, P.z);
    var dirv = camForward();
    var dist = 5.6;
    var pos = head.clone().addScaledVector(dirv, -dist);
    pos.y = Math.max(0.9, pos.y + 0.5);
    if (!P.alive) { pos.y += 1.6; }
    if (S.shake > 0) {
      pos.x += rnd(-1, 1) * S.shake * 0.16;
      pos.y += rnd(-1, 1) * S.shake * 0.16;
    }
    var a = 1 - Math.exp(-24 * dt);
    camera.position.lerp(pos, a);
    var look = head.clone().addScaledVector(dirv, 16);
    camera.lookAt(look.x, look.y, look.z);
  }

  function tryFire() {
    if (!P.alive) { return; }
    var w = BR.WEAPONS[P.weapon];
    if (P.cool > 0) { return; }
    P.cool = w.rate;
    P.flash = 0.06;
    P.group.userData.flash.visible = true;
    S.shake = Math.min(1.1, S.shake + w.kick * 0.4);
    camPitch = clamp(camPitch + w.kick * 0.010, -0.55, 0.72);
    Sound.shoot(P.weapon);

    var camPos = camera.position.clone();
    var camDir = camForward();

    // کمک‌نشانه‌گیری خودکار
    var cands = [];
    for (var i = 0; i < chars.length; i++) {
      var c = chars[i];
      if (!c.alive || c === P) { continue; }
      if (!BR.lineOfSight(P.x, P.z, c.x, c.z, BR.MAP.boxes, 1.55, 1.3)) { continue; }
      cands.push({ id: i, x: c.x, y: 1.15, z: c.z, ref: c });
    }
    var assist = BR.pickTarget(
      { x: camPos.x, y: camPos.y, z: camPos.z },
      { x: camDir.x, y: camDir.y, z: camDir.z },
      cands, Math.min(w.range, 70), Math.cos(0.11)
    );

    var origin = new THREE.Vector3(P.x, 1.5, P.z).addScaledVector(camDir, 0.7);
    var aimPoint;
    if (assist) {
      aimPoint = new THREE.Vector3(assist.x, 1.15, assist.z);
    } else {
      var hd = wallRayDist(camPos, camDir, w.range);
      aimPoint = camPos.clone().addScaledVector(camDir, Math.min(hd, w.range));
    }
    var baseDir = aimPoint.clone().sub(origin).normalize();

    for (var k = 0; k < w.pellets; k++) {
      var d = BR.applySpread({ x: baseDir.x, y: baseDir.y, z: baseDir.z }, w.spread, Math.random);
      castPlayerRay(origin, d, w, P);
    }
  }

  function castPlayerRay(origin, d, w, shooter) {
    var maxT = w.range;
    var bestT = maxT, best = null;
    for (var i = 0; i < chars.length; i++) {
      var c = chars[i];
      if (!c.alive || c === shooter) { continue; }
      var t = BR.raySphere(origin.x, origin.y, origin.z, d.x, d.y, d.z, c.x, 1.15, c.z, 0.64);
      if (t !== null && t < bestT) {
        if (BR.lineOfSight(origin.x, origin.z, c.x, c.z, BR.MAP.boxes, origin.y, 1.25)) {
          bestT = t; best = c;
        }
      }
    }
    var wallT = wallRayDist(origin, d, maxT);
    var endT = Math.min(bestT, wallT, maxT);
    var end = new THREE.Vector3(
      origin.x + d.x * endT, origin.y + d.y * endT, origin.z + d.z * endT
    );
    spawnTracer(origin, end, w.color);

    if (best && bestT <= wallT + 0.05) {
      var dmg = w.damage * (bestT > w.range * 0.7 ? 0.72 : 1);
      spawnSpark(end);
      damageCharacter(best, dmg, shooter, w.key, false);
    } else if (wallT < maxT - 0.1) {
      spawnSpark(end);
    }
  }

  /** فاصله‌ی برخورد پرتو با نزدیک‌ترین دیوار (تقریب سه‌بعدی) */
  function wallRayDist(origin, d, maxT) {
    var hl = Math.sqrt(d.x * d.x + d.z * d.z);
    var best = maxT;
    if (hl < 1e-5) { return best; }
    for (var i = 0; i < BR.MAP.boxes.length; i++) {
      var b = BR.MAP.boxes[i];
      if (b.h < 1.1) { continue; }
      var t2 = rayBoxDist2D(origin.x, origin.z, d.x, d.z, b);
      if (t2 === Infinity || t2 < 0) { continue; }
      var t3 = t2 / hl;
      if (t3 > 0.05 && t3 < best) {
        var y = origin.y + d.y * t3;
        if (y <= b.h) { best = t3; }
      }
    }
    return best;
  }

  function rayBoxDist2D(ox, oz, dx, dz, b) {
    var minX = b.x - b.w / 2, maxX = b.x + b.w / 2;
    var minZ = b.z - b.d / 2, maxZ = b.z + b.d / 2;
    var tmin = 0, tmax = Infinity;
    if (Math.abs(dx) < 1e-8) {
      if (ox < minX || ox > maxX) { return Infinity; }
    } else {
      var t1 = (minX - ox) / dx, t2 = (maxX - ox) / dx;
      if (t1 > t2) { var tt = t1; t1 = t2; t2 = tt; }
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    }
    if (Math.abs(dz) < 1e-8) {
      if (oz < minZ || oz > maxZ) { return Infinity; }
    } else {
      var s1 = (minZ - oz) / dz, s2 = (maxZ - oz) / dz;
      if (s1 > s2) { var ss = s1; s1 = s2; s2 = ss; }
      tmin = Math.max(tmin, s1); tmax = Math.min(tmax, s2);
    }
    if (tmax < tmin) { return Infinity; }
    return tmin;
  }

  /* =====================================================================
   * ۹) ربات‌ها
   * ===================================================================== */
  function pickWaypoint(b) {
    var r = Math.max(12, S.zoneRadius * 0.82);
    for (var i = 0; i < 12; i++) {
      var a = Math.random() * Math.PI * 2;
      var rad = Math.sqrt(Math.random()) * r;
      var x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      if (!BR.insideAnyBox(x, z, BR.MAP.boxes, 1.2)) {
        b.wp.x = x; b.wp.z = z; b.wpT = rnd(5, 11);
        return;
      }
    }
    b.wp.x = 0; b.wp.z = 0; b.wpT = 6;
  }

  function findTarget(b, maxDist) {
    var best = null, bd = maxDist;
    for (var i = 0; i < chars.length; i++) {
      var c = chars[i];
      if (c === b || !c.alive) { continue; }
      var d = BR.dist2(b.x, b.z, c.x, c.z);
      if (d < bd && BR.lineOfSight(b.x, b.z, c.x, c.z, BR.MAP.boxes, 1.45, 1.2)) {
        bd = d; best = c;
      }
    }
    return best;
  }

  function updateBot(b, dt) {
    var g = b.group;
    if (!b.alive) {
      b.deadT += dt;
      var k = Math.min(1, b.deadT * 3);
      g.rotation.z = b.fallDir * k * 1.45;
      g.position.y = -0.2 * k;
      if (b.deadT > 7) { g.visible = false; }
      return;
    }
    if (b.flash > 0) {
      b.flash -= dt;
      g.userData.flash.visible = b.flash > 0;
    }
    if (b.hitT > 0) {
      b.hitT -= dt;
      if (b.hitT <= 0) { g.userData.torso.material.emissive.setHex(0x000000); }
    }
    b.cool = Math.max(0, b.cool - dt);
    b.think -= dt;
    if (b.think <= 0) {
      b.think = 0.3 + Math.random() * 0.4;
      b.target = findTarget(b, S.alive <= 5 ? 95 : 48);
    }

    var mvx = 0, mvz = 0;
    var speed = b.speed;
    var dc = Math.sqrt(b.x * b.x + b.z * b.z);

    if (dc > S.zoneRadius - 4) {
      // فرار به سمت مرکز دایره
      var inv = 1 / (dc || 1);
      mvx = -b.x * inv; mvz = -b.z * inv;
      speed *= 1.18;
      b.yaw = Math.atan2(-mvx, -mvz);
    } else if (b.target && b.target.alive) {
      var t = b.target;
      var d = BR.dist2(b.x, b.z, t.x, t.z) || 0.001;
      var dx = (t.x - b.x) / d, dz = (t.z - b.z) / d;
      var los = BR.lineOfSight(b.x, b.z, t.x, t.z, BR.MAP.boxes, 1.45, 1.2);
      if (!los || d > b.pref * 1.4) { mvx = dx; mvz = dz; }
      else if (d < b.pref * 0.7) { mvx = -dx; mvz = -dz; }
      else { mvx = -dz * b.strafe; mvz = dx * b.strafe; }
      b.yaw = Math.atan2(-dx, -dz);

      if (los && d < b.weaponRange && b.cool <= 0) {
        var w = BR.WEAPONS[b.weapon];
        b.cool = w.rate * rnd(1.15, 2.0) + 0.2;
        b.flash = 0.06;
        g.userData.flash.visible = true;
        if (BR.dist2(b.x, b.z, P.x, P.z) < 34) { Sound.shoot(b.weapon); }
        var chance = clamp(b.accuracy * (1.15 - d / (b.weaponRange + 1)), 0.05, 0.85);
        var miss = new THREE.Vector3(t.x + rnd(-2.2, 2.2), 1.2, t.z + rnd(-2.2, 2.2));
        if (Math.random() < chance) {
          spawnTracer(new THREE.Vector3(b.x, 1.5, b.z), new THREE.Vector3(t.x, 1.2, t.z), w.color);
          damageCharacter(t, w.damage * rnd(0.75, 1.2), b, b.weapon, false);
        } else {
          spawnTracer(new THREE.Vector3(b.x, 1.5, b.z), miss, w.color);
        }
      }
    } else {
      // گشت‌زنی — در پایان مسابقه به سمت بازیکن می‌روند تا بازی قفل نشود
      if (S.alive <= 5 && P.alive) {
        b.wp.x = P.x + rnd(-5, 5);
        b.wp.z = P.z + rnd(-5, 5);
        b.wpT = 2;
      }
      b.wpT -= dt;
      var wpd = BR.dist2(b.x, b.z, b.wp.x, b.wp.z) || 0.001;
      if (b.wpT <= 0 || wpd < 1.8) { pickWaypoint(b); wpd = BR.dist2(b.x, b.z, b.wp.x, b.wp.z) || 0.001; }
      mvx = (b.wp.x - b.x) / wpd;
      mvz = (b.wp.z - b.z) / wpd;
      b.yaw = Math.atan2(-mvx, -mvz);
      speed *= 0.85;
    }

    var len = Math.sqrt(mvx * mvx + mvz * mvz);
    if (len > 1e-4) {
      b.x += (mvx / len) * speed * dt;
      b.z += (mvz / len) * speed * dt;
      b.moving = true;
    } else { b.moving = false; }
    BR.resolveCollisions(b, 0.44);
    BR.clampToMap(b, BR.MAP.halfSize - 1.2);

    var bob = b.moving ? Math.abs(Math.sin(S.time * 9 + b.phase)) * 0.07 : 0;
    g.position.set(b.x, bob, b.z);
    g.rotation.y += shortAngle(b.yaw - g.rotation.y) * Math.min(1, dt * 12);
  }

  /* =====================================================================
   * ۱۰) دایره‌ی امن، آسیب، مرگ
   * ===================================================================== */
  function updateZone(dt) {
    var z = BR.zoneState(S.time);
    S.zoneRadius = z.radius;
    S.zoneStage = z.stage;
    S.zoneNext = z.nextIn;

    if (z.stage !== S.lastStage) {
      S.lastStage = z.stage;
      addFeed(BR.zoneLine(z.stage), false, true);
      Sound.zone();
    }
    if (z.final && !S.finalNotified) {
      S.finalNotified = true;
      addFeed('دایره‌ی امن کاملاً در حال بسته شدن است — از مرکز دور نشو', false, true);
      Sound.zone();
    }
    updateZoneVisual(z.radius, false);

    var dmg = z.dps * dt;
    for (var i = 0; i < chars.length; i++) {
      var c = chars[i];
      if (!c.alive) { continue; }
      if (BR.dist2(c.x, c.z, 0, 0) > z.radius) {
        damageCharacter(c, dmg, null, null, true);
      }
    }
  }

  function damageCharacter(target, amount, source, weaponKey, isZone) {
    if (!target.alive || amount <= 0) { return; }
    target.hp -= amount;

    if (target.isPlayer) {
      S.hurt = Math.min(1.4, S.hurt + (isZone ? 0.12 : 0.55));
      if (!isZone) { Sound.hurt(); vibrate(45); }
    } else if (!isZone) {
      target.hitT = 0.11;
      if (target.group && target.group.userData.torso) {
        target.group.userData.torso.material.emissive.setHex(0x6a2a2a);
      }
    }

    if (target.hp <= 0) {
      die(target, source, weaponKey, isZone);
    } else if (!isZone && source && source.isPlayer) {
      Sound.hit();
    }
  }

  function die(target, source, weaponKey, isZone) {
    var aliveBefore = S.alive;
    target.alive = false;
    target.hp = 0;
    target.deadT = 0;
    S.alive = Math.max(0, S.alive - 1);

    if (!target.isPlayer) {
      target.fallDir = Math.random() < 0.5 ? -1 : 1;
      if (target.group) { target.group.userData.flash.visible = false; }
    } else {
      P.group.userData.flash.visible = false;
    }

    var line, mine = false;
    if (isZone) {
      line = target.isPlayer ? 'بیرون از دایره‌ی امن از پا درآمدی' : target.name + ' بیرون از دایره‌ی امن از پا درآمد';
      mine = target.isPlayer;
    } else {
      line = BR.killLine(
        source ? source.name : '؟', target.name,
        weaponKey || 'pistol', !!(source && source.isPlayer), !!target.isPlayer
      );
      mine = !!(source && source.isPlayer) || target.isPlayer;
    }
    addFeed(line, mine, !!isZone);

    if (target.isPlayer) {
      S.rank = aliveBefore;
      endMatch(false);
      return;
    }

    if (source && source.isPlayer) {
      P.kills = (P.kills || 0) + 1;
      S.kills++;
      Sound.kill();
      updateHudText(true);
    }
    if (P.alive && S.alive <= 1) {
      S.rank = 1;
      endMatch(true);
    }
  }

  /* =====================================================================
   * ۱۱) پایان بازی
   * ===================================================================== */
  function endMatch(won) {
    if (S.phase === 'over') { return; }
    S.phase = 'over';
    S.won = !!won;
    input.firing = false; input.mx = 0; input.mz = 0;
    if (won) { Sound.win(); vibrate(120); } else { Sound.lose(); }

    var rank = won ? 1 : (S.rank || 1);
    var best = getBest();
    if (!best || rank < best) { setBest(rank); best = rank; }

    setTimeout(function () {
      dom.hud.classList.add('hidden');
      if (won) {
        dom.endTitle.textContent = 'برنده شدی!';
        dom.endTitle.className = 'title win';
        dom.endSub.textContent = 'آخرین بازمانده‌ی میدان نبرد — ' + BR.faNum(S.total) + ' جنگجو را پشت سر گذاشتی';
      } else {
        dom.endTitle.textContent = 'باختی';
        dom.endTitle.className = 'title lose';
        dom.endSub.textContent = 'در این مسابقه از میدان بیرون افتادی؛ دوباره تلاش کن';
      }
      dom.endRank.textContent = BR.rankText(rank, S.total);
      dom.endKills.textContent = BR.faNum(S.kills);
      dom.endTime.textContent = BR.faTime(S.time);
      dom.bestLine.textContent = 'بهترین رتبه‌ی تو: ' + bestLabel(best);
      dom.end.classList.remove('hidden');
      updateBestOnMenu(best);
    }, won ? 1100 : 900);
  }

  function updateBestOnMenu(best) {
    if (dom.bestRank) { dom.bestRank.textContent = bestLabel(best || getBest()); }
  }

  /* =====================================================================
   * ۱۲) افکت‌ها
   * ===================================================================== */
  function spawnTracer(from, to, color) {
    if (fx.length > 90) { return; }
    var geo = new THREE.BufferGeometry();
    var arr = new Float32Array([
      from.x, from.y, from.z,
      to.x, to.y, to.z
    ]);
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    var mat = new THREE.LineBasicMaterial({ color: color || 0xffe27a, transparent: true, opacity: 0.95 });
    var line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    scene.add(line);
    fx.push({ mesh: line, life: 0.08, max: 0.08, type: 'tracer' });
  }

  function spawnSpark(pos) {
    if (fx.length > 90) { return; }
    var m = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 6, 5),
      new THREE.MeshBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 1 })
    );
    m.position.copy(pos);
    scene.add(m);
    fx.push({ mesh: m, life: 0.22, max: 0.22, type: 'spark' });
  }

  function updateFx(dt) {
    for (var i = fx.length - 1; i >= 0; i--) {
      var f = fx[i];
      f.life -= dt;
      if (f.life <= 0) {
        scene.remove(f.mesh);
        if (f.mesh.geometry) { f.mesh.geometry.dispose(); }
        if (f.mesh.material) { f.mesh.material.dispose(); }
        fx.splice(i, 1);
        continue;
      }
      var k = f.life / f.max;
      if (f.type === 'spark') {
        f.mesh.material.opacity = k;
        f.mesh.scale.setScalar(0.6 + k * 1.4);
      } else {
        f.mesh.material.opacity = k * 0.95;
      }
    }
  }

  function updateFlash(dt) {
    if (P.flash > 0) { P.flash -= dt; P.group.userData.flash.visible = P.flash > 0; }
  }

  function updateItems(dt) {
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (it.taken || !it.mesh) { continue; }
      it.mesh.position.y = 0.62 + Math.sin(S.time * 2.2 + it.x * 0.3) * 0.09;
      it.mesh.rotation.y += dt * 1.3;
      if (P.alive && BR.dist2(P.x, P.z, it.x, it.z) < 1.9) { pickItem(it); }
    }
  }

  function pickItem(it) {
    it.taken = true;
    if (it.mesh) { it.mesh.visible = false; }
    if (it.type === 'weapon') {
      P.weapon = it.key;
      showToast(BR.pickupLine(it.key));
    } else {
      P.hp = Math.min(100, P.hp + 35);
      showToast('بسته‌ی سلامت برداشتی (+۳۵)');
    }
    Sound.pickup();
    updateHudText(true);
    updateHpBar();
  }

  /* =====================================================================
   * ۱۳) رابط کاربری
   * ===================================================================== */
  function updateHudText(force) {
    dom.aliveCount.textContent = BR.faNum(S.alive);
    dom.killCount.textContent = BR.faNum(S.kills);
    dom.weaponName.textContent = BR.weaponName(P.weapon);

    if (S.phase !== 'playing') { dom.zoneTimer.textContent = '—'; return; }
    if (!isFinite(S.zoneNext)) { dom.zoneTimer.textContent = 'بسته شد'; }
    else if (S.zoneNext <= 0.01) { dom.zoneTimer.textContent = 'در حال بسته شدن'; }
    else { dom.zoneTimer.textContent = BR.faTime(S.zoneNext); }
  }

  function updateHpBar() {
    var hp = Math.max(0, Math.min(100, P.hp));
    dom.hpFill.style.width = hp.toFixed(1) + '%';
    dom.hpFill.style.background = hp > 55
      ? 'linear-gradient(90deg,#2ee08a,#7dffb0)'
      : (hp > 25
        ? 'linear-gradient(90deg,#ffb03a,#ffd166)'
        : 'linear-gradient(90deg,#ff3b52,#ff7b8a)');
  }

  var toastTimer = null;
  function showToast(text) {
    dom.toast.textContent = text;
    dom.toast.classList.remove('hidden');
    if (toastTimer) { clearTimeout(toastTimer); }
    toastTimer = setTimeout(function () { dom.toast.classList.add('hidden'); }, 1500);
  }

  function addFeed(text, mine, isZone) {
    var d = document.createElement('div');
    d.className = 'feedItem' + (mine ? ' mine' : '') + (isZone ? ' zone' : '');
    d.textContent = text;
    dom.feed.insertBefore(d, dom.feed.firstChild);
    while (dom.feed.children.length > 5) { dom.feed.removeChild(dom.feed.lastChild); }
    setTimeout(function () {
      if (d.parentNode) { d.parentNode.removeChild(d); }
    }, 7000);
  }

  /* =====================================================================
   * ۱۴) ورودی‌ها
   * ===================================================================== */
  function setupInput() {
    /* ---------- جوی‌استیک چپ ---------- */
    var joyId = null, joyCX = 0, joyCY = 0, joyMax = 46;
    var baseEl = dom.joyBase, knob = dom.joyKnob, zoneEl = dom.joyZone;

    function startJoy(e) {
      if (joyId !== null) { return; }
      joyId = e.pointerId;
      var zr = zoneEl.getBoundingClientRect();
      var rad = baseEl.offsetWidth / 2 || 66;
      joyMax = rad * 0.72;
      var cx = clamp(e.clientX, zr.left + rad, zr.right - rad);
      var cy = clamp(e.clientY, zr.top + rad, zr.bottom - rad);
      baseEl.style.bottom = 'auto';
      baseEl.style.left = (cx - zr.left - rad) + 'px';
      baseEl.style.top = (cy - zr.top - rad) + 'px';
      baseEl.classList.add('active');
      joyCX = cx; joyCY = cy;
      moveJoy(e.clientX, e.clientY);
      try { zoneEl.setPointerCapture(joyId); } catch (err) { /* ignore */ }
      e.preventDefault();
    }
    function moveJoy(x, y) {
      var dx = x - joyCX, dy = y - joyCY;
      var len = Math.sqrt(dx * dx + dy * dy);
      if (len > joyMax) { dx = dx / len * joyMax; dy = dy / len * joyMax; }
      knob.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)';
      input.mx = clamp(dx / joyMax, -1, 1);
      input.mz = clamp(dy / joyMax, -1, 1);
    }
    function endJoy() {
      joyId = null;
      input.mx = 0; input.mz = 0;
      knob.style.transform = 'translate(0,0)';
      baseEl.classList.remove('active');
    }
    zoneEl.addEventListener('pointerdown', startJoy);
    zoneEl.addEventListener('pointermove', function (e) {
      if (e.pointerId !== joyId) { return; }
      moveJoy(e.clientX, e.clientY);
      e.preventDefault();
    });
    zoneEl.addEventListener('pointerup', function (e) { if (e.pointerId === joyId) { endJoy(); } });
    zoneEl.addEventListener('pointercancel', function (e) { if (e.pointerId === joyId) { endJoy(); } });
    zoneEl.addEventListener('pointerleave', function (e) { if (e.pointerId === joyId) { endJoy(); } });

    /* ---------- نشانه‌گیری با کشیدن انگشت ---------- */
    var lookId = null, lookX = 0, lookY = 0;
    var SENS = 0.0042;

    function isControlTarget(t) {
      if (!t || !t.closest) { return false; }
      return !!t.closest('#joyZone, #fireBtn, #topBar, .overlay');
    }
    window.addEventListener('pointerdown', function (e) {
      if (S.phase !== 'playing') { return; }
      if (isControlTarget(e.target)) { return; }
      if (e.pointerType === 'mouse') { input.firing = true; Sound.resume(); }
      if (lookId !== null) { return; }
      lookId = e.pointerId;
      lookX = e.clientX; lookY = e.clientY;
    }, { passive: true });

    window.addEventListener('pointermove', function (e) {
      if (e.pointerId !== lookId || S.phase !== 'playing') { return; }
      var dx = e.clientX - lookX, dy = e.clientY - lookY;
      lookX = e.clientX; lookY = e.clientY;
      camYaw -= dx * SENS;
      camPitch = clamp(camPitch - dy * SENS, -0.55, 0.72);
      if (e.cancelable) { e.preventDefault(); }
    }, { passive: false });

    function endLook(e) {
      if (e.pointerId === lookId) { lookId = null; }
      if (e.pointerType === 'mouse') { input.firing = false; }
    }
    window.addEventListener('pointerup', endLook);
    window.addEventListener('pointercancel', endLook);

    /* ---------- دکمه‌ی شلیک ---------- */
    dom.fireBtn.addEventListener('pointerdown', function (e) {
      input.firing = true;
      dom.fireBtn.classList.add('pressed');
      Sound.resume();
      try { dom.fireBtn.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      e.preventDefault();
    });
    function stopFire() {
      input.firing = false;
      dom.fireBtn.classList.remove('pressed');
    }
    dom.fireBtn.addEventListener('pointerup', stopFire);
    dom.fireBtn.addEventListener('pointercancel', stopFire);
    dom.fireBtn.addEventListener('pointerleave', stopFire);

    /* ---------- کیبورد (دسکتاپ) ---------- */
    window.addEventListener('keydown', function (e) {
      var k = e.key.toLowerCase();
      if (k === 'w' || k === 'arrowup') { input.keys.w = true; }
      if (k === 's' || k === 'arrowdown') { input.keys.s = true; }
      if (k === 'a' || k === 'arrowleft') { input.keys.a = true; }
      if (k === 'd' || k === 'arrowright') { input.keys.d = true; }
      if (k === ' ') { input.firing = true; Sound.resume(); e.preventDefault(); }
      if (k === 'm') { toggleMute(); }
    });
    window.addEventListener('keyup', function (e) {
      var k = e.key.toLowerCase();
      if (k === 'w' || k === 'arrowup') { input.keys.w = false; }
      if (k === 's' || k === 'arrowdown') { input.keys.s = false; }
      if (k === 'a' || k === 'arrowleft') { input.keys.a = false; }
      if (k === 'd' || k === 'arrowright') { input.keys.d = false; }
      if (k === ' ') { input.firing = false; }
    });

    /* ---------- دکمه‌های رابط ---------- */
    dom.muteBtn.addEventListener('click', toggleMute);
    dom.startMuteBtn.addEventListener('click', toggleMute);
    dom.startBtn.addEventListener('click', function () { startMatch(); });
    dom.againBtn.addEventListener('click', function () { startMatch(); });
    dom.menuBtn.addEventListener('click', function () {
      dom.end.classList.add('hidden');
      dom.hud.classList.add('hidden');
      S.phase = 'menu';
      lastT = 0;
      updateBestOnMenu(0);
      dom.start.classList.remove('hidden');
    });

    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', function () { setTimeout(onResize, 250); });
  }

  function toggleMute() {
    S.muted = !S.muted;
    Sound.setOn(!S.muted);
    var label = S.muted ? '🔇' : '🔊';
    dom.muteBtn.textContent = label;
    dom.startMuteBtn.textContent = S.muted ? '🔇 صدا قطع' : '🔊 صدا وصل';
  }

  function onResize() {
    if (!renderer || !camera) { return; }
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }

  /* =====================================================================
   * ۱۵) صفحه‌ی بارگذاری
   * ===================================================================== */
  var LOAD_STEPS = [
    'آماده‌سازی میدان نبرد…',
    'ساخت زمین و سنگرها…',
    'چیدن ساختمان‌ها…',
    'پخش اسلحه‌ها روی نقشه…',
    'آماده‌سازی بسته‌های سلامت…',
    'هماهنگ‌سازی دایره‌ی امن…',
    'بیدار کردن ۱۱ رقیب…',
    'آماده‌سازی صداها…',
    'تنظیم کنترل‌ها…',
    'همه چیز آماده است'
  ];

  function runLoading() {
    var pct = 0;
    var stepIdx = 0;
    var timer = setInterval(function () {
      pct = Math.min(100, pct + 4);
      dom.loadBar.style.width = pct + '%';
      dom.loadPercent.textContent = BR.faNum(pct) + '٪';
      var want = Math.min(LOAD_STEPS.length - 1, Math.floor(pct / 100 * LOAD_STEPS.length));
      if (want !== stepIdx) {
        stepIdx = want;
        dom.loadNote.textContent = LOAD_STEPS[stepIdx];
      }
      if (pct >= 100) {
        clearInterval(timer);
        finishLoading();
      }
    }, 55);
  }

  function finishLoading() {
    try {
      buildScene();
      setupInput();
    } catch (err) {
      dom.loadNote.textContent = 'خطا در راه‌اندازی موتور بازی: ' + (err && err.message ? err.message : err);
      return;
    }
    updateBestOnMenu(0);
    dom.loading.classList.add('hidden');
    dom.start.classList.remove('hidden');
    S.phase = 'menu';
    lastT = 0;
    if (!rafId) { rafId = requestAnimationFrame(loop); }
  }

  /* =====================================================================
   * ۱۶) راه‌اندازی
   * ===================================================================== */
  updateBestOnMenu(0);
  updateHudText(true);

  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    runLoading();
  } else {
    document.addEventListener('DOMContentLoaded', runLoading);
  }

  // دسترسی برای عیب‌یابی/تست
  window.BattleRoyale = {
    state: S, player: P, start: startMatch, sound: Sound,
    input: input,
    aimAt: function (tx, tz) {
      var dx = tx - P.x, dz = tz - P.z;
      var d = Math.sqrt(dx * dx + dz * dz) || 1;
      camYaw = Math.atan2(-dx / d, -dz / d);
      camPitch = 0;
    },
    getBots: function () { return bots; },
    getChars: function () { return chars; },
    getItems: function () { return items; },
    getZone: function () { return BR.zoneState(S.time); }
  };
})();
