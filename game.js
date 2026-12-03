// ===== Battle Royale — single player vs 11 AI bots =====
const $ = id => document.getElementById(id);
const FA_D = '۰۱۲۳۴۵۶۷۸۹';
const fa = n => String(n).replace(/\d/g, d => FA_D[d]);
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const BOT_NAMES = ['آرش', 'کیان', 'سارا', 'نیما', 'درسا', 'پارسا', 'مهسا', 'بردیا', 'ترانه', 'آریا', 'نگار'];
const BOT_COLORS = [0xef4444, 0x3b82f6, 0x22c55e, 0x8b5cf6, 0xec4899, 0x14b8a6, 0xf97316, 0x6366f1, 0xeab308, 0x06b6d4, 0x84cc16];
const MAP_R = 105; // playable radius

// ---------- audio (Web Audio, synthesized) ----------
let audioCtx = null, muted = false;
function ac() {
  if (!audioCtx) { try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}
function tone(freq, dur, type, vol, slideTo) {
  if (muted) return;
  const c = ac(); if (!c) return;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type || 'square'; o.frequency.setValueAtTime(freq, c.currentTime);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, c.currentTime + dur);
  g.gain.setValueAtTime(vol || .12, c.currentTime);
  g.gain.exponentialRampToValueAtTime(.001, c.currentTime + dur);
  o.connect(g).connect(c.destination);
  o.start(); o.stop(c.currentTime + dur);
}
function noiseBurst(dur, vol) {
  if (muted) return;
  const c = ac(); if (!c) return;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = c.createBufferSource(), g = c.createGain();
  g.gain.value = vol || .2;
  s.buffer = buf; s.connect(g).connect(c.destination); s.start();
}
const sfx = {
  shoot(w) {
    if (w === 2) { noiseBurst(.18, .3); tone(160, .16, 'square', .14, 60); }
    else if (w === 1) { noiseBurst(.07, .16); tone(520, .06, 'square', .09, 240); }
    else { noiseBurst(.06, .13); tone(720, .05, 'square', .08, 300); }
  },
  hit() { tone(900, .06, 'sine', .14); },
  kill() { tone(520, .12, 'square', .12, 180); setTimeout(() => tone(780, .16, 'square', .12, 240), 110); },
  hurt() { tone(140, .18, 'sawtooth', .14, 70); },
  pickup() { tone(660, .1, 'sine', .14); setTimeout(() => tone(990, .14, 'sine', .14), 100); },
  zone() { tone(110, .4, 'sawtooth', .12, 90); },
  win() { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, .22, 'triangle', .16), i * 160)); },
  lose() { [400, 320, 240, 160].forEach((f, i) => setTimeout(() => tone(f, .25, 'triangle', .14), i * 180)); },
};

// ---------- three.js setup ----------
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0e1f);
scene.fog = new THREE.Fog(0x0a0e1f, 55, 190);
const camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, .1, 500);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
$('game').appendChild(renderer.domElement);
scene.add(new THREE.HemisphereLight(0xbdd7ff, 0x1a2f1a, .95));
const sun = new THREE.DirectionalLight(0xfff2cc, 1.15);
sun.position.set(60, 100, 40);
scene.add(sun);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ground
const ground = new THREE.Mesh(
  new THREE.CircleGeometry(MAP_R + 30, 48),
  new THREE.MeshLambertMaterial({ color: 0x2d5a2e })
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);
// arena edge ring
const edge = new THREE.Mesh(
  new THREE.TorusGeometry(MAP_R, 1.2, 8, 80),
  new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
);
edge.rotation.x = Math.PI / 2;
edge.position.y = .6;
scene.add(edge);

// obstacles: trees, rocks, crates
const obstacles = [];
function addTree(x, z) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.5, .7, 3.4, 7), new THREE.MeshLambertMaterial({ color: 0x6b4423 }));
  trunk.position.y = 1.7; g.add(trunk);
  const top = new THREE.Mesh(new THREE.ConeGeometry(2.6, 6.5, 8), new THREE.MeshLambertMaterial({ color: 0x1d5c24 }));
  top.position.y = 6; g.add(top);
  g.position.set(x, 0, z);
  scene.add(g); obstacles.push(g);
}
function addRock(x, z) {
  const r = new THREE.Mesh(new THREE.DodecahedronGeometry(rand(1.2, 2.4)), new THREE.MeshLambertMaterial({ color: 0x8a8f98 }));
  r.position.set(x, .8, z); r.rotation.set(rand(0, 3), rand(0, 3), 0);
  scene.add(r); obstacles.push(r);
}
function addCrate(x, z) {
  const c = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.2, 2.2), new THREE.MeshLambertMaterial({ color: 0xa16207 }));
  c.position.set(x, 1.1, z); c.rotation.y = rand(0, 3);
  scene.add(c); obstacles.push(c);
}
for (let i = 0; i < 42; i++) {
  const a = rand(0, Math.PI * 2), r = rand(18, MAP_R - 8);
  const x = Math.cos(a) * r, z = Math.sin(a) * r;
  const t = i % 3;
  if (t === 0) addTree(x, z); else if (t === 1) addRock(x, z); else addCrate(x, z);
}

// health packs
const packs = [];
const packGeo = new THREE.BoxGeometry(1.6, .5, 1.6);
const packMat = new THREE.MeshLambertMaterial({ color: 0x22c55e });
const crossMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
function spawnPack() {
  const g = new THREE.Group();
  const box = new THREE.Mesh(packGeo, packMat); g.add(box);
  const c1 = new THREE.Mesh(new THREE.BoxGeometry(1, .3, .3), crossMat); c1.position.y = .32; g.add(c1);
  const c2 = new THREE.Mesh(new THREE.BoxGeometry(.3, .3, 1), crossMat); c2.position.y = .32; g.add(c2);
  const a = rand(0, Math.PI * 2), r = rand(10, MAP_R - 12);
  g.position.set(Math.cos(a) * r, .6, Math.sin(a) * r);
  scene.add(g);
  packs.push({ mesh: g, taken: false, respawnAt: 0 });
}
for (let i = 0; i < 8; i++) spawnPack();

// zone cylinder (visual)
const zoneMesh = new THREE.Mesh(
  new THREE.CylinderGeometry(1, 1, 70, 64, 1, true),
  new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: .13, side: THREE.DoubleSide, depthWrite: false })
);
scene.add(zoneMesh);

// ---------- fighters ----------
function nameSprite(text, color) {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 64;
  const c = cv.getContext('2d');
  c.font = 'bold 34px Vazirmatn, Tahoma, sans-serif';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.shadowColor = '#000'; c.shadowBlur = 8;
  c.fillStyle = color;
  c.fillText(text, 128, 32);
  const tex = new THREE.CanvasTexture(cv);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sp.scale.set(3.4, .85, 1);
  return sp;
}
function limb(w, h, d, color, px, py, pz) {
  const geo = new THREE.BoxGeometry(w, h, d);
  geo.translate(0, -h / 2, 0); // pivot at the top (shoulder/hip)
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color }));
  m.position.set(px, py, pz);
  return m;
}
function makeFighter(name, colorHex, isPlayer) {
  const g = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: colorHex });
  const dark = new THREE.MeshLambertMaterial({ color: 0x1f2937 });
  const skin = new THREE.MeshLambertMaterial({ color: 0xf2c89b });
  // legs
  const legL = limb(.28, .85, .32, 0x2b3446, -.19, .88, 0);
  const legR = limb(.28, .85, .32, 0x2b3446, .19, .88, 0);
  g.add(legL, legR);
  // torso = hit mesh
  const body = new THREE.Mesh(new THREE.BoxGeometry(.95, 1.05, .52), mat);
  body.position.y = 1.42; body.userData.isBody = true;
  g.add(body);
  // vest
  const vest = new THREE.Mesh(new THREE.BoxGeometry(1, .68, .58), dark);
  vest.position.y = 1.5; g.add(vest);
  // arms (right one holds the gun forward)
  const armL = limb(.22, .85, .26, mat, -.6, 1.88, 0);
  const armR = limb(.22, .85, .26, mat, .6, 1.88, 0);
  armR.rotation.x = -1.15; // forward, gripping the gun
  armL.rotation.x = -.5;
  g.add(armL, armR);
  // head + helmet
  const head = new THREE.Mesh(new THREE.SphereGeometry(.38, 14, 12), skin);
  head.position.y = 2.28; g.add(head);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(.45, 14, 10), dark);
  helmet.scale.y = .72; helmet.position.y = 2.38; g.add(helmet);
  // gun
  const gun = new THREE.Mesh(new THREE.BoxGeometry(.16, .18, 1.2), new THREE.MeshLambertMaterial({ color: 0x111827 }));
  gun.position.set(.42, 1.55, .75); g.add(gun);
  const tag = nameSprite(name, isPlayer ? '#fbbf24' : '#ffffff');
  tag.position.y = 3.15; g.add(tag);
  scene.add(g);
  const f = {
    name, group: g, body, isPlayer, colorHex,
    hp: 100, alive: true, yaw: rand(0, Math.PI * 2),
    speed: isPlayer ? 11 : rand(6.5, 8.5),
    weapon: 0, lastShot: 0, kills: 0,
    wanderTarget: null, wanderAt: 0, shootAt: 0, strafeDir: 1, strafeAt: 0,
    limbs: { legL, legR, armL, armR }, walkPhase: 0, moving: false,
    dying: false, dieT: 0, target: null, acquireAt: 0,
    skill: rand(.7, 1.3), // 0.7 rookie … 1.3 pro
  };
  body.userData.fighter = f;
  g.position.set(0, 0, 0);
  g.rotation.y = f.yaw;
  return f;
}
function animateWalk(f, dt) {
  const l = f.limbs;
  if (!l) return;
  if (f.moving) {
    f.walkPhase += dt * 11;
    const s = Math.sin(f.walkPhase);
    l.legL.rotation.x = s * .6;
    l.legR.rotation.x = -s * .6;
    l.armL.rotation.x = -.5 - s * .3;
    if (!f.isPlayer) l.armR.rotation.x = -1.15 - s * .12;
  } else {
    l.legL.rotation.x *= .8; l.legR.rotation.x *= .8;
    l.armL.rotation.x += (-.5 - l.armL.rotation.x) * .2;
    if (!f.isPlayer) l.armR.rotation.x += (-1.15 - l.armR.rotation.x) * .2;
  }
}

// ---------- weapons ----------
// dmg per hit, ms between shots, spread (radians), range, pellets
const WEAPONS = [
  { name: 'کلت', dmg: 22, rate: 320, spread: .012, range: 70, pellets: 1 },
  { name: 'تفنگ', dmg: 15, rate: 115, spread: .02, range: 85, pellets: 1 },
  { name: 'شاتگان', dmg: 9, rate: 900, spread: .085, range: 26, pellets: 6 },
];
const state = {
  mode: 'loading', // loading | menu | playing | over
  player: null, bots: [], fighters: [],
  camYaw: 0, camPitch: -.28,
  keys: {}, mouseDown: false, firing: false, ads: false,
  crouched: false, vy: 0, jumpQueued: false,
  zone: { cx: 0, cz: 0, r: MAP_R, targetR: MAP_R, stage: 0, timer: 40, shrinking: false, shrinkT: 0, fromR: MAP_R },
  zoneDamageAt: 0, packTimer: 0,
  feedEl: $('feed'),
};
const ZONE_STAGES = [
  { at: 40, r: 72 }, { at: 95, r: 42 }, { at: 150, r: 16 },
];
const raycaster = new THREE.Raycaster();
const tracerMat = new THREE.LineBasicMaterial({ color: 0xffe08a, transparent: true, opacity: .9 });
const tracers = [];
function spawnTracer(from, to) {
  const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
  const line = new THREE.Line(geo, tracerMat.clone());
  scene.add(line);
  tracers.push({ line, life: .09 });
}
function updateTracers(dt) {
  for (let i = tracers.length - 1; i >= 0; i--) {
    tracers[i].life -= dt;
    if (tracers[i].life <= 0) {
      scene.remove(tracers[i].line);
      tracers[i].line.geometry.dispose();
      tracers.splice(i, 1);
    }
  }
}

// muzzle flash
const flashTex = (() => {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,220,1)');
  g.addColorStop(.4, 'rgba(255,190,60,.9)');
  g.addColorStop(1, 'rgba(255,120,0,0)');
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
})();
const flashes = [];
function flashAt(pos) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, transparent: true, depthWrite: false }));
  sp.position.copy(pos);
  sp.scale.set(1.6, 1.6, 1);
  scene.add(sp);
  flashes.push({ sp, life: .06 });
}
function updateFlashes(dt) {
  for (let i = flashes.length - 1; i >= 0; i--) {
    flashes[i].life -= dt;
    if (flashes[i].life <= 0) {
      scene.remove(flashes[i].sp);
      flashes.splice(i, 1);
    }
  }
}
function gunTip(f) {
  const p = f.group.position.clone();
  p.y = 1.55;
  p.x += Math.sin(f.group.rotation.y) * .8;
  p.z += Math.cos(f.group.rotation.y) * .8;
  return p;
}
// death animation: fall over, then sink and disappear
function updateDying(dt) {
  for (const f of state.fighters) {
    if (!f.dying) continue;
    f.dieT += dt;
    const k = Math.min(1, f.dieT / .4);
    f.group.rotation.x = -Math.PI / 2 * k;
    if (f.dieT > 1.6) f.group.position.y -= dt * .9;
    if (f.dieT > 2.4) { f.group.visible = false; f.dying = false; }
  }
}

// ---------- combat ----------
function aliveFighters() { return state.fighters.filter(f => f.alive); }
function botHitMeshes() { return state.bots.filter(b => b.alive).map(b => b.body); }
function damageFighter(target, dmg, killer) {
  if (!target.alive) return;
  target.hp -= dmg;
  // a bot that gets shot turns on its shooter
  if (!target.isPlayer && killer && killer.isPlayer) {
    target.target = killer; target.acquireAt = performance.now();
  }
  if (target.isPlayer) {
    sfx.hurt();
    document.body.style.boxShadow = 'inset 0 0 90px rgba(255,0,0,.55)';
    setTimeout(() => document.body.style.boxShadow = '', 180);
  }
  if (target.hp <= 0) {
    target.hp = 0; target.alive = false;
    target.dying = true; target.dieT = 0; // fall-over animation, then disappear
    if (killer && killer !== target) killer.kills++;
    const killerName = killer ? killer.name : 'منطقه';
    addFeed(`${killerName}، ${target.name} را کشت 💥`);
    if (target.isPlayer) { sfx.lose(); endGame(false); }
    else {
      sfx.kill();
      if (state.player.alive && aliveFighters().length === 1) { sfx.win(); endGame(true); }
    }
    updateHUD();
  }
}
function addFeed(text) {
  const d = document.createElement('div');
  d.className = 'feed-item'; d.textContent = text;
  state.feedEl.prepend(d);
  while (state.feedEl.children.length > 5) state.feedEl.lastChild.remove();
  setTimeout(() => { if (d.parentNode) d.remove(); }, 7000);
}
function aimAssist(origin, dir, range) {
  // gentle magnetism: if a bot is almost under the crosshair, pull the shot onto them
  const threshold = isTouch ? .11 : .06;
  let best = null, bestAng = threshold;
  for (const b of state.bots) {
    if (!b.alive) continue;
    const to = b.group.position.clone(); to.y = 1.5;
    const v = to.sub(origin);
    const dist = v.length();
    if (dist > range) continue;
    const ang = v.normalize().angleTo(dir);
    if (ang < bestAng) { bestAng = ang; best = v; }
  }
  return best || dir;
}
function playerShoot(now) {
  const p = state.player;
  if (!p || !p.alive) return;
  const w = WEAPONS[p.weapon];
  if (now - p.lastShot < w.rate) return;
  p.lastShot = now;
  sfx.shoot(p.weapon);
  flashAt(gunTip(p));
  const origin = p.group.position.clone(); origin.y = 1.6;
  // aim from camera through crosshair (ADS tightens the spread)
  raycaster.setFromCamera({ x: 0, y: 0 }, camera);
  const baseDir = aimAssist(origin, raycaster.ray.direction.clone(), w.range);
  const spread = w.spread * (state.ads ? .35 : 1);
  let hitAny = false;
  for (let i = 0; i < w.pellets; i++) {
    const dir = baseDir.clone();
    dir.x += rand(-spread, spread);
    dir.y += rand(-spread, spread);
    dir.z += rand(-spread, spread);
    dir.normalize();
    const r = new THREE.Raycaster(origin, dir, .1, w.range);
    const hits = r.intersectObjects(botHitMeshes(), false);
    if (hits.length) {
      const target = hits[0].object.userData.fighter;
      damageFighter(target, w.dmg, p);
      hitAny = true;
      spawnTracer(origin, hits[0].point);
      break;
    } else {
      spawnTracer(origin, origin.clone().add(dir.clone().multiplyScalar(w.range)));
    }
  }
  if (hitAny) {
    sfx.hit();
    const hm = $('hitmark');
    hm.classList.remove('show'); void hm.offsetWidth; hm.classList.add('show');
  }
}
function botShoot(bot, target, now) {
  const w = WEAPONS[bot.weapon];
  // aim delay: a bot needs a moment to lock on to a new target
  if (bot.target !== target) { bot.target = target; bot.acquireAt = now; }
  if (now - bot.acquireAt < 700) return;
  if (now - bot.lastShot < w.rate * rand(1.8, 2.8)) return;
  bot.lastShot = now;
  const dist = bot.group.position.distanceTo(target.group.position);
  if (dist > w.range) return;
  // face target
  const dx = target.group.position.x - bot.group.position.x;
  const dz = target.group.position.z - bot.group.position.z;
  bot.yaw = Math.atan2(dx, dz);
  bot.group.rotation.y = bot.yaw;
  const from = gunTip(bot);
  const to = target.group.position.clone(); to.y = 1.4;
  spawnTracer(from, to);
  flashAt(from);
  // hit chance falls with distance (fairer than before)
  const chance = clamp(.30 - dist * .006, .05, .30) * bot.skill;
  if (Math.random() < chance) damageFighter(target, w.dmg, bot);
}

// ---------- controls ----------
addEventListener('keydown', e => {
  state.keys[e.key.toLowerCase()] = true;
  if (state.mode !== 'playing') return;
  if (e.key === ' ') { state.jumpQueued = true; e.preventDefault(); }
  if (e.key.toLowerCase() === 'c') state.crouched = !state.crouched;
  if (e.key === '1') setWeapon(0);
  if (e.key === '2') setWeapon(1);
  if (e.key === '3') setWeapon(2);
});
addEventListener('keyup', e => { state.keys[e.key.toLowerCase()] = false; });
function setWeapon(i) {
  const p = state.player;
  if (!p || !p.alive) return;
  p.weapon = i;
  document.querySelectorAll('.wslot').forEach(el =>
    el.classList.toggle('active', +el.dataset.w === i));
}
document.querySelectorAll('.wslot').forEach(el =>
  el.addEventListener('click', () => setWeapon(+el.dataset.w)));
renderer.domElement.addEventListener('mousedown', e => {
  if (state.mode !== 'playing') return;
  if (e.button === 2) { setAds(true); return; } // right mouse = aim down sights
  if (document.pointerLockElement !== renderer.domElement) {
    try {
      const pr = renderer.domElement.requestPointerLock();
      if (pr && pr.catch) pr.catch(() => {});
    } catch (err) { /* pointer lock unavailable — drag fallback below */ }
    state.mouseDown = true; state._lx = e.clientX; state._ly = e.clientY;
    return; // first click only locks the mouse, does not fire
  }
  state.firing = true;
});
addEventListener('mouseup', e => {
  if (e.button === 2) { setAds(false); return; }
  state.mouseDown = false; state.firing = false;
});
addEventListener('mousemove', e => {
  if (state.mode !== 'playing') return;
  const sens = state.ads ? .0016 : .0026;
  if (document.pointerLockElement === renderer.domElement) {
    state.camYaw -= e.movementX * sens;
    state.camPitch = clamp(state.camPitch - e.movementY * sens, -.9, .35);
  } else if (state.mouseDown) {
    // drag fallback when pointer lock is unavailable
    state.camYaw -= (e.clientX - state._lx) * .0042;
    state.camPitch = clamp(state.camPitch - (e.clientY - state._ly) * .0032, -.9, .35);
    state._lx = e.clientX; state._ly = e.clientY;
  }
});
addEventListener('contextmenu', e => { if (state.mode === 'playing') e.preventDefault(); });
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement !== renderer.domElement) state.firing = false;
});
function setAds(on) {
  state.ads = !!(on && state.mode === 'playing');
  $('crosshair').classList.toggle('ads', state.ads);
}
// touch controls — PUBG Mobile style:
// left thumb = dynamic joystick (appears where you touch), right thumb drags
// anywhere on the right half to turn the camera, big right button fires,
// scope button toggles ADS, jump/crouch buttons on the right.
const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
let stickVec = { x: 0, y: 0 }, stickId = null, aimId = null, aimLast = null;
let stickBase = null; // {x,y} where the left thumb landed
if (isTouch) $('touchUI').classList.remove('hidden');
const stick = $('stick'), knob = $('stickKnob');
const STICK_R = 52; // knob travel radius (px)
function moveKnob(dx, dy) {
  knob.style.left = (37 + dx * STICK_R) + 'px';
  knob.style.top = (37 + dy * STICK_R) + 'px';
}
function resetStick() {
  stickId = null; stickBase = null; stickVec = { x: 0, y: 0 };
  moveKnob(0, 0);
  stick.style.left = '24px'; stick.style.bottom = '84px'; stick.style.top = '';
}
function stickTouch(t) {
  let dx = (t.clientX - stickBase.x) / STICK_R;
  let dy = (t.clientY - stickBase.y) / STICK_R;
  const len = Math.hypot(dx, dy);
  if (len > 1) { dx /= len; dy /= len; }
  // small deadzone so the character does not drift
  stickVec = len < .12 ? { x: 0, y: 0 } : { x: dx, y: dy };
  moveKnob(dx, dy);
}
addEventListener('touchstart', e => {
  if (state.mode !== 'playing') return;
  for (const t of e.changedTouches) {
    const el = document.elementFromPoint(t.clientX, t.clientY);
    if (el && el.closest('#fireBtn,#scopeBtn,#jumpBtn,#crouchBtn,#swapBtn,.wslot,#muteBtn')) continue;
    if (t.clientX < innerWidth * .45 && stickId === null) {
      // dynamic joystick: base jumps to the thumb (PUBG-style)
      stickId = t.identifier;
      stickBase = { x: t.clientX, y: t.clientY };
      stick.style.left = (t.clientX - 66) + 'px';
      stick.style.top = (t.clientY - 66) + 'px';
      stick.style.bottom = '';
      stickTouch(t);
    } else if (aimId === null) {
      aimId = t.identifier;
      aimLast = { x: t.clientX, y: t.clientY };
    }
  }
}, { passive: true });
addEventListener('touchmove', e => {
  if (state.mode === 'playing') e.preventDefault(); // no page scroll / pull-refresh
  for (const t of e.changedTouches) {
    if (t.identifier === stickId && stickBase) {
      stickTouch(t);
    } else if (t.identifier === aimId && aimLast) {
      if (state.mode === 'playing') {
        const sens = state.ads ? .0021 : .0034;
        state.camYaw -= (t.clientX - aimLast.x) * sens;
        state.camPitch = clamp(state.camPitch - (t.clientY - aimLast.y) * sens * .85, -.9, .35);
      }
      aimLast = { x: t.clientX, y: t.clientY };
    }
  }
}, { passive: false });
function endTouch(e) {
  for (const t of e.changedTouches) {
    if (t.identifier === stickId) resetStick();
    if (t.identifier === aimId) { aimId = null; aimLast = null; }
  }
}
addEventListener('touchend', endTouch);
addEventListener('touchcancel', endTouch);
function holdBtn(id, down, up) {
  const el = $(id);
  el.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); down(); }, { passive: false });
  el.addEventListener('touchend', e => { e.preventDefault(); if (up) up(); }, { passive: false });
  el.addEventListener('touchcancel', () => { if (up) up(); });
}
holdBtn('fireBtn', () => { state.firing = true; }, () => { state.firing = false; });
holdBtn('scopeBtn', () => { setAds(!state.ads); $('scopeBtn').classList.toggle('on', state.ads); });
holdBtn('jumpBtn', () => { state.jumpQueued = true; });
holdBtn('crouchBtn', () => {
  state.crouched = !state.crouched;
  $('crouchBtn').classList.toggle('on', state.crouched);
});
$('swapBtn').addEventListener('click', () => setWeapon((state.player.weapon + 1) % 3));
$('muteBtn').addEventListener('click', () => {
  muted = !muted;
  $('muteBtn').textContent = muted ? '🔇' : '🔊';
});

// ---------- bots AI ----------
function lerpAngle(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
function nearestEnemy(bot) {
  let best = null, bd = 1e9;
  for (const f of state.fighters) {
    if (f === bot || !f.alive) continue;
    const d = bot.group.position.distanceTo(f.group.position);
    if (d < bd) { bd = d; best = f; }
  }
  return { enemy: best, dist: bd };
}
function collide(pos, radius) {
  for (const o of obstacles) {
    const dx = pos.x - o.position.x, dz = pos.z - o.position.z;
    const d = Math.hypot(dx, dz);
    if (d < radius + 1.6 && d > .001) {
      pos.x = o.position.x + dx / d * (radius + 1.6);
      pos.z = o.position.z + dz / d * (radius + 1.6);
    }
  }
  const dc = Math.hypot(pos.x, pos.z);
  if (dc > MAP_R) { pos.x *= MAP_R / dc; pos.z *= MAP_R / dc; }
}
function updateBot(bot, dt, now) {
  if (!bot.alive) return;
  const pos = bot.group.position;
  const { enemy, dist } = nearestEnemy(bot);
  const zoneD = Math.hypot(pos.x - state.zone.cx, pos.z - state.zone.cz);
  let mx = 0, mz = 0;
  if (zoneD > state.zone.r - 4) {
    // run to the safe zone
    mx = (state.zone.cx - pos.x) / zoneD;
    mz = (state.zone.cz - pos.z) / zoneD;
  } else if (enemy && dist < 46) {
    const dx = (enemy.group.position.x - pos.x) / dist;
    const dz = (enemy.group.position.z - pos.z) / dist;
    if (dist > 20) { mx = dx; mz = dz; }
    else {
      // strafe around the enemy
      if (now - bot.strafeAt > 1600) { bot.strafeDir *= -1; bot.strafeAt = now; }
      mx = -dz * bot.strafeDir; mz = dx * bot.strafeDir;
    }
    bot.yaw = Math.atan2(dx, dz);
    botShoot(bot, enemy, now);
  } else {
    if (!bot.wanderTarget || now - bot.wanderAt > 5000) {
      const a = rand(0, Math.PI * 2), r = rand(8, state.zone.r - 6);
      bot.wanderTarget = { x: state.zone.cx + Math.cos(a) * r, z: state.zone.cz + Math.sin(a) * r };
      bot.wanderAt = now;
    }
    const dx = bot.wanderTarget.x - pos.x, dz = bot.wanderTarget.z - pos.z;
    const d = Math.hypot(dx, dz);
    if (d > 2) { mx = dx / d; mz = dz / d; bot.yaw = Math.atan2(mx, mz); }
  }
  if (mx || mz) {
    pos.x += mx * bot.speed * dt;
    pos.z += mz * bot.speed * dt;
    bot.yaw = Math.atan2(mx, mz);
  }
  bot.moving = !!(mx || mz);
  collide(pos, .8);
  bot.group.rotation.y = lerpAngle(bot.group.rotation.y, bot.yaw, Math.min(1, dt * 10));
  animateWalk(bot, dt);
}

// ---------- zone ----------
const ZONE_WAITS = [40, 55, 55];
function updateZone(dt) {
  const z = state.zone;
  if (z.shrinking) {
    z.shrinkT += dt;
    const k = Math.min(1, z.shrinkT / 8);
    z.r = z.fromR + (z.targetR - z.fromR) * k;
    z.cx = z.fromCx + (z.targetCx - z.fromCx) * k;
    z.cz = z.fromCz + (z.targetCz - z.fromCz) * k;
    if (k >= 1) {
      z.shrinking = false;
      z.stage++;
      z.timer = ZONE_WAITS[z.stage] || 0;
      $('zoneWarn').classList.add('hidden');
    }
  } else if (z.stage < ZONE_STAGES.length) {
    z.timer -= dt;
    if (z.timer <= 0) {
      const next = ZONE_STAGES[z.stage];
      z.fromR = z.r; z.targetR = next.r;
      z.fromCx = z.cx; z.fromCz = z.cz;
      const a = rand(0, Math.PI * 2), rr = rand(0, z.r * .35);
      z.targetCx = clamp(z.cx + Math.cos(a) * rr, -40, 40);
      z.targetCz = clamp(z.cz + Math.sin(a) * rr, -40, 40);
      z.shrinking = true; z.shrinkT = 0;
      $('zoneWarn').classList.remove('hidden');
      sfx.zone();
    }
  }
  zoneMesh.scale.set(z.r, 1, z.r);
  zoneMesh.position.set(z.cx, 35, z.cz);
  // damage outside the zone, once per second
  if (Date.now() - state.zoneDamageAt > 1000) {
    state.zoneDamageAt = Date.now();
    for (const f of state.fighters) {
      if (!f.alive) continue;
      const d = Math.hypot(f.group.position.x - z.cx, f.group.position.z - z.cz);
      if (d > z.r) damageFighter(f, 6, null);
    }
  }
}

// ---------- HUD ----------
function updateHUD() {
  const p = state.player;
  const hp = Math.max(0, Math.ceil(p ? p.hp : 0));
  $('healthFill').style.width = hp + '%';
  $('healthText').textContent = fa(hp);
  $('healthWrap').classList.toggle('low', hp <= 30);
  $('aliveCount').textContent = fa(aliveFighters().length);
  $('killCount').textContent = fa(p ? p.kills : 0);
  const z = state.zone;
  $('zoneTimer').textContent = z.shrinking ? '…' : fa(Math.max(0, Math.ceil(z.timer)));
}

// ---------- game flow ----------
function spawnAll() {
  // clear old fighters
  for (const f of state.fighters) scene.remove(f.group);
  state.fighters = []; state.bots = [];
  const spots = [];
  function spot() {
    for (let t = 0; t < 30; t++) {
      const a = rand(0, Math.PI * 2), r = rand(10, 88);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (spots.every(s => Math.hypot(s.x - x, s.z - z) > 14)) {
        spots.push({ x, z }); return { x, z };
      }
    }
    const x = rand(-80, 80), z = rand(-80, 80);
    spots.push({ x, z }); return { x, z };
  }
  const p = makeFighter('تو (غفور)', 0xfbbf24, true);
  const s = spot(); p.group.position.set(s.x, 0, s.z);
  state.player = p; state.fighters.push(p);
  BOT_NAMES.forEach((n, i) => {
    const b = makeFighter(n, BOT_COLORS[i], false);
    b.weapon = Math.floor(rand(0, 3));
    const sp = spot(); b.group.position.set(sp.x, 0, sp.z);
    state.bots.push(b); state.fighters.push(b);
  });
  state.zone = { cx: 0, cz: 0, r: MAP_R, targetR: MAP_R, stage: 0, timer: ZONE_WAITS[0], shrinking: false, shrinkT: 0, fromR: MAP_R, fromCx: 0, fromCz: 0, targetCx: 0, targetCz: 0 };
  state.feedEl.innerHTML = '';
  state.camYaw = 0; state.camPitch = -.28;
  state.ads = false; state.firing = false; state.crouched = false; state.vy = 0;
  $('scopeBtn').classList.remove('on'); $('crouchBtn').classList.remove('on');
  setWeapon(0);
  updateHUD();
}
function startGame() {
  ac();
  spawnAll();
  $('menu').classList.add('hidden');
  $('gameover').classList.add('hidden');
  $('hud').classList.remove('hidden');
  if (isTouch) $('touchUI').classList.remove('hidden');
  state.mode = 'playing';
}
function endGame(won) {
  if (state.mode !== 'playing') return;
  state.mode = 'over';
  state.firing = false;
  const p = state.player;
  const place = aliveFighters().length + (won ? 0 : 1);
  const best = Math.min(place, +(localStorage.getItem('br_best_place') || 99));
  localStorage.setItem('br_best_place', best);
  $('endTitle').textContent = won ? '🏆 برنده شدی!' : '💀 کشته شدی!';
  $('endSub').textContent = won
    ? 'تو آخرین بازمانده‌ی میدان شدی — افسانه‌ای!'
    : `از بین ${fa(12)} نفر، رتبه‌ی ${fa(place)} را گرفتی. دفعه‌ی بعد قهرمان می‌شوی!`;
  $('endPlace').textContent = fa(place);
  $('endKills').textContent = fa(p.kills);
  $('endBest').textContent = fa(best);
  $('hud').classList.add('hidden');
  $('touchUI').classList.add('hidden');
  $('gameover').classList.remove('hidden');
  updateHUD();
}
$('startBtn').addEventListener('click', startGame);
$('againBtn').addEventListener('click', startGame);

// ---------- player movement ----------
function updatePlayer(dt, now) {
  const p = state.player;
  if (!p || !p.alive) return;
  let ix = 0, iz = 0;
  const k = state.keys;
  if (k['w'] || k['arrowup']) iz -= 1;
  if (k['s'] || k['arrowdown']) iz += 1;
  if (k['a'] || k['arrowleft']) ix -= 1;
  if (k['d'] || k['arrowright']) ix += 1;
  ix += stickVec.x; iz += stickVec.y;
  const rawLen = Math.hypot(ix, iz);
  const len = Math.min(rawLen, 1);
  if (rawLen > 1) { ix /= rawLen; iz /= rawLen; }
  p.moving = len > .05;
  // jump / gravity (PUBG-style)
  const pos0 = p.group.position;
  if (state.jumpQueued) {
    state.jumpQueued = false;
    if (pos0.y <= .01 && !state.crouched) state.vy = 5.2;
  }
  if (pos0.y > 0 || state.vy > 0) {
    state.vy -= 13.5 * dt;
    pos0.y = Math.max(0, pos0.y + state.vy * dt);
    if (pos0.y === 0) state.vy = 0;
  }
  // crouch: squashed model, slower move
  p.group.scale.y += ((state.crouched ? .72 : 1) - p.group.scale.y) * Math.min(1, dt * 10);
  if (p.moving) {
    // analog speed: gentle push = walk, full push = run,
    // full push straight up = sprint (like PUBG's sprint lock zone)
    const sprint = stickVec.y < -.92 && Math.abs(stickVec.x) < .4 && !state.ads && !state.crouched;
    let spd = p.speed * (.35 + .65 * len);
    if (sprint) spd *= 1.45;
    if (state.ads) spd *= .55;
    if (state.crouched) spd *= .55;
    const sin = Math.sin(state.camYaw), cos = Math.cos(state.camYaw);
    // forward = (sin, cos), right = (cos, -sin); W must move AWAY from camera
    const mx = -iz * sin + ix * cos;
    const mz = -iz * cos - ix * sin;
    const pos = p.group.position;
    pos.x += mx * spd * dt;
    pos.z += mz * spd * dt;
    // while aiming or firing the character faces the camera direction
    // and strafes, exactly like PUBG; otherwise he turns where he runs
    p.yaw = (state.ads || state.firing) ? state.camYaw : Math.atan2(mx, mz);
    collide(pos, .8);
  } else if (state.ads || state.firing) {
    p.yaw = state.camYaw;
  }
  p.group.rotation.y = lerpAngle(p.group.rotation.y, p.yaw, Math.min(1, dt * 12));
  animateWalk(p, dt);
  if (state.firing) playerShoot(now);
  // health packs
  for (const pk of packs) {
    if (pk.taken) {
      if (now > pk.respawnAt) {
        pk.taken = false;
        pk.mesh.visible = true;
        const a = rand(0, Math.PI * 2), r = rand(10, MAP_R - 12);
        pk.mesh.position.set(Math.cos(a) * r, .6, Math.sin(a) * r);
      }
      continue;
    }
    pk.mesh.rotation.y += dt * 1.5;
    pk.mesh.position.y = .6 + Math.sin(now / 300) * .15;
    if (p.hp < 100 && p.group.position.distanceTo(pk.mesh.position) < 2.6) {
      p.hp = Math.min(100, p.hp + 40);
      pk.taken = true; pk.mesh.visible = false;
      pk.respawnAt = now + 15000;
      sfx.pickup();
      addFeed('💊 بسته‌ی سلامتی برداشتی (+۴۰)');
      updateHUD();
    }
  }
}

// ---------- camera ----------
function updateCamera(dt) {
  const p = state.player;
  if (state.mode === 'menu' || state.mode === 'loading') {
    const t = Date.now() / 1000;
    camera.position.set(Math.cos(t * .08) * 55, 26, Math.sin(t * .08) * 55);
    camera.lookAt(0, 2, 0);
    return;
  }
  if (!p) return;
  const px = p.group.position.x, py = p.group.position.y, pz = p.group.position.z;
  const cy = Math.cos(state.camYaw), sy = Math.sin(state.camYaw);
  const cp = Math.cos(state.camPitch), sp = Math.sin(state.camPitch);
  let dist, height, side, lookY, lookDist, targetFov;
  if (state.ads) {
    // over-the-shoulder aim (PUBG-style): close, right side, zoomed
    dist = 2.6; height = 2.05; side = 1.05; lookY = 1.7; lookDist = 30; targetFov = 42;
  } else {
    // over-the-shoulder always (PUBG-style): character sits left of the
    // crosshair instead of the crosshair sitting on his head
    const portrait = innerWidth < innerHeight;
    dist = portrait ? 10.5 : 7.5; height = portrait ? 4.4 : 3.4;
    side = portrait ? 2.1 : 1.7; lookY = 1.9; lookDist = 14; targetFov = 68;
  }
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 10);
  camera.updateProjectionMatrix();
  const cx = px - sy * cp * dist + cy * side;
  const cz = pz - cy * cp * dist - sy * side;
  const cyy = py + height - sp * dist;
  camera.position.lerp(new THREE.Vector3(cx, Math.max(1.4, cyy), cz), Math.min(1, dt * 12));
  camera.lookAt(px + sy * lookDist, py + lookY, pz + cy * lookDist);
}

// ---------- main loop ----------
const clock = new THREE.Clock();
function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), .05);
  const now = performance.now();
  if (state.mode === 'playing') {
    updatePlayer(dt, now);
    for (const b of state.bots) updateBot(b, dt, now);
    updateZone(dt);
    updateHUD();
  }
  updateTracers(dt);
  updateFlashes(dt);
  updateDying(dt);
  updateCamera(dt);
  renderer.render(scene, camera);
}

// ---------- loading ----------
(function loading() {
  state.mode = 'loading';
  // a demo scene behind the menu: a few fighters standing around
  spawnAll();
  state.mode = 'menu';
  let p = 0;
  const iv = setInterval(() => {
    p = Math.min(100, p + rand(9, 22));
    $('loadFill').style.width = p + '%';
    $('loadText').textContent = p < 100 ? 'در حال آماده‌سازی میدان نبرد…' : 'آماده است!';
    if (p >= 100) {
      clearInterval(iv);
      setTimeout(() => {
        $('loading').classList.add('hidden');
        $('menu').classList.remove('hidden');
      }, 350);
    }
  }, 130);
  loop();
})();
