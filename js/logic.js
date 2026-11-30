/* =========================================================================
 * logic.js - منطق خالص بازی بتل رویال (بدون وابستگی به Three.js)
 * هم در مرورگر (window.BR) و هم در Node (module.exports) کار می‌کند.
 * ========================================================================= */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.BR = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ------------------------------------------------------------------ اعداد فارسی */
  var FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

  function faNum(n) {
    var v = Number(n);
    if (isNaN(v)) { return String(n); }
    var neg = v < 0;
    var s = String(Math.abs(Math.round(v)));
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      out += (c >= '0' && c <= '9') ? FA_DIGITS[+c] : c;
    }
    return (neg ? '−' : '') + out;
  }

  function faTime(sec) {
    var s = Math.max(0, Math.ceil(sec));
    var m = Math.floor(s / 60);
    var r = s % 60;
    return faNum(m) + ':' + (r < 10 ? '۰' : '') + faNum(r);
  }

  /* ------------------------------------------------------------------ اسلحه‌ها */
  var WEAPONS = {
    pistol: {
      key: 'pistol', name: 'کلت', damage: 26, rate: 0.34, range: 65,
      spread: 0.010, pellets: 1, auto: false, color: 0xffe27a, kick: 0.9
    },
    rifle: {
      key: 'rifle', name: 'تفنگ', damage: 15, rate: 0.105, range: 130,
      spread: 0.018, pellets: 1, auto: true, color: 0x7dffb0, kick: 0.5
    },
    shotgun: {
      key: 'shotgun', name: 'شاتگان', damage: 12, rate: 0.85, range: 30,
      spread: 0.085, pellets: 6, auto: false, color: 0xff8f5a, kick: 1.6
    }
  };
  var WEAPON_ORDER = ['pistol', 'rifle', 'shotgun'];

  /* ------------------------------------------------------------------ دایره امن */
  var ZONE = {
    startRadius: 105,
    stages: [
      { wait: 24, dur: 10, radius: 62 },
      { wait: 22, dur: 10, radius: 34 },
      { wait: 20, dur: 9, radius: 15 }
    ],
    // بعد از مرحله‌ی سوم دایره آرام تا صفر جمع می‌شود تا بازی هرگز قفل نشود
    finalShrinkRate: 0.55,
    finalDps: 8,
    minRadius: 1.5
  };

  function stageDps(stage) {
    var table = [1, 2, 5, 9];
    return table[Math.max(0, Math.min(table.length - 1, stage | 0))];
  }

  /** وضعیت دایره در ثانیه t از شروع مسابقه. */
  function zoneState(t) {
    var r = ZONE.startRadius;
    var stage = 0;
    var cursor = 0;
    for (var i = 0; i < ZONE.stages.length; i++) {
      var st = ZONE.stages[i];
      var shrinkStart = cursor + st.wait;
      if (t < shrinkStart) {
        return { radius: r, stage: stage, dps: stageDps(stage), nextIn: shrinkStart - t, shrinking: false };
      }
      var shrinkEnd = shrinkStart + st.dur;
      if (t < shrinkEnd) {
        var k = (t - shrinkStart) / st.dur;
        return {
          radius: r + (st.radius - r) * k, stage: stage,
          dps: stageDps(stage), nextIn: 0, shrinking: true
        };
      }
      r = st.radius;
      stage = i + 1;
      cursor = shrinkEnd;
    }
    // پایان مرحله‌ی سوم: دایره به‌آرامی تا صفر جمع می‌شود تا بازی هرگز به بن‌بست نخورد
    var over = t - cursor;
    var finalR = Math.max(ZONE.minRadius, r - over * ZONE.finalShrinkRate);
    return {
      radius: finalR, stage: stage, dps: ZONE.finalDps,
      nextIn: 0, shrinking: true, final: true
    };
  }

  /* ------------------------------------------------------------------ نقشه */
  // boxes: x/z مرکز، w/d ابعاد افقی، h ارتفاع. type: building | cover
  var MAP = {
    halfSize: 104,
    boxes: [
      // ساختمان‌ها
      { x: -30, z: -26, w: 22, d: 16, h: 5.0, type: 'building' },
      { x: 28, z: -30, w: 18, d: 18, h: 4.2, type: 'building' },
      { x: -25, z: 32, w: 16, d: 20, h: 6.0, type: 'building' },
      { x: 36, z: 28, w: 20, d: 14, h: 4.6, type: 'building' },
      { x: 0, z: -62, w: 24, d: 12, h: 5.0, type: 'building' },
      { x: 60, z: 5, w: 14, d: 24, h: 4.2, type: 'building' },
      { x: -62, z: 0, w: 14, d: 26, h: 5.2, type: 'building' },
      { x: 0, z: 64, w: 26, d: 12, h: 4.4, type: 'building' },
      { x: 72, z: -56, w: 16, d: 16, h: 6.5, type: 'building' },
      { x: -72, z: 60, w: 18, d: 14, h: 4.4, type: 'building' },
      { x: -76, z: -70, w: 12, d: 12, h: 5.4, type: 'building' },
      { x: 62, z: 72, w: 14, d: 12, h: 5.0, type: 'building' },

      // سنگر مرکزی (چهار دیوار با راه‌های گوشه‌ای)
      { x: 0, z: 7, w: 12, d: 1.2, h: 1.45, type: 'cover' },
      { x: 0, z: -7, w: 12, d: 1.2, h: 1.45, type: 'cover' },
      { x: 7, z: 0, w: 1.2, d: 14, h: 1.45, type: 'cover' },
      { x: -7, z: 0, w: 1.2, d: 14, h: 1.45, type: 'cover' },

      // سنگر و جعبه‌های پراکنده
      { x: 18, z: 20, w: 3.2, d: 3.2, h: 1.6, type: 'cover' },
      { x: -18, z: -14, w: 3.2, d: 3.2, h: 1.6, type: 'cover' },
      { x: 46, z: -8, w: 5, d: 1.4, h: 1.35, type: 'cover' },
      { x: -46, z: 12, w: 1.4, d: 5, h: 1.35, type: 'cover' },
      { x: 8, z: 46, w: 5, d: 1.4, h: 1.35, type: 'cover' },
      { x: -10, z: -46, w: 1.4, d: 5, h: 1.35, type: 'cover' },
      { x: 56, z: 52, w: 6, d: 1.4, h: 1.35, type: 'cover' },
      { x: -56, z: -50, w: 6, d: 1.4, h: 1.35, type: 'cover' },
      { x: 22, z: -56, w: 4, d: 4, h: 1.5, type: 'cover' },
      { x: -36, z: 60, w: 4, d: 4, h: 1.5, type: 'cover' },
      { x: 22, z: 8, w: 2.4, d: 2.4, h: 1.3, type: 'cover' },
      { x: -22, z: -8, w: 2.4, d: 2.4, h: 1.3, type: 'cover' },
      { x: 78, z: 30, w: 4, d: 4, h: 1.5, type: 'cover' },
      { x: -78, z: -30, w: 4, d: 4, h: 1.5, type: 'cover' }
    ]
  };

  // جای‌های خالی برای پخش آیتم‌ها (داخل محوطه و بیرون از ساختمان‌ها)
  var LOOT_SPOTS = [
    { x: 0, z: 0 }, { x: 14, z: 12 }, { x: -14, z: -12 }, { x: 12, z: -14 },
    { x: -12, z: 14 }, { x: 34, z: -14 }, { x: -34, z: 14 }, { x: 18, z: 38 },
    { x: -18, z: -38 }, { x: 49, z: 16 }, { x: -44, z: -22 }, { x: 4, z: 26 },
    { x: -4, z: -28 }, { x: 54, z: -30 }, { x: -54, z: 34 }, { x: 26, z: 54 },
    { x: -26, z: -64 }, { x: 66, z: 40 }, { x: -66, z: -40 }
  ];

  /* ------------------------------------------------------------------ ریاضی و برخورد */
  function dist2(ax, az, bx, bz) {
    var dx = ax - bx, dz = az - bz;
    return Math.sqrt(dx * dx + dz * dz);
  }

  function inCircle(x, z, cx, cz, r) {
    return dist2(x, z, cx, cz) <= r;
  }

  function insideBox(x, z, b, pad) {
    var p = pad || 0;
    return Math.abs(x - b.x) <= b.w / 2 + p && Math.abs(z - b.z) <= b.d / 2 + p;
  }

  function insideAnyBox(x, z, boxes, pad) {
    for (var i = 0; i < boxes.length; i++) {
      if (insideBox(x, z, boxes[i], pad)) { return true; }
    }
    return false;
  }

  /** دفع بازیکن/ربات از داخل جعبه‌ها (برخورد دایره با مستطیل). */
  function resolveCollisions(pos, radius, boxes) {
    var list = boxes || MAP.boxes;
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      var minX = b.x - b.w / 2 - radius, maxX = b.x + b.w / 2 + radius;
      var minZ = b.z - b.d / 2 - radius, maxZ = b.z + b.d / 2 + radius;
      if (pos.x > minX && pos.x < maxX && pos.z > minZ && pos.z < maxZ) {
        var dxL = pos.x - minX, dxR = maxX - pos.x;
        var dzB = pos.z - minZ, dzT = maxZ - pos.z;
        var m = Math.min(dxL, dxR, dzB, dzT);
        if (m === dxL) { pos.x = minX; }
        else if (m === dxR) { pos.x = maxX; }
        else if (m === dzB) { pos.z = minZ; }
        else { pos.z = maxZ; }
      }
    }
    return pos;
  }

  function clampToMap(pos, half) {
    var h = half || MAP.halfSize;
    if (pos.x > h) { pos.x = h; }
    if (pos.x < -h) { pos.x = -h; }
    if (pos.z > h) { pos.z = h; }
    if (pos.z < -h) { pos.z = -h; }
    return pos;
  }

  /** آیا پاره‌خط دو‌بعدی a→b با مستطیل b برخورد دارد؟ (روش slab) */
  function segmentHitsBox(ax, az, bx, bz, boxge, pad) {
    var b = boxge;
    var p = pad || 0;
    var minX = b.x - b.w / 2 - p, maxX = b.x + b.w / 2 + p;
    var minZ = b.z - b.d / 2 - p, maxZ = b.z + b.d / 2 + p;
    if (Math.max(ax, bx) < minX || Math.min(ax, bx) > maxX) { return false; }
    if (Math.max(az, bz) < minZ || Math.min(az, bz) > maxZ) { return false; }
    var dx = bx - ax, dz = bz - az;
    var tmin = 0, tmax = 1;
    // محور X
    if (Math.abs(dx) < 1e-9) {
      if (ax < minX || ax > maxX) { return false; }
    } else {
      var t1 = (minX - ax) / dx, t2 = (maxX - ax) / dx;
      if (t1 > t2) { var tmp = t1; t1 = t2; t2 = tmp; }
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      if (tmin > tmax) { return false; }
    }
    // محور Z
    if (Math.abs(dz) < 1e-9) {
      if (az < minZ || az > maxZ) { return false; }
    } else {
      var s1 = (minZ - az) / dz, s2 = (maxZ - az) / dz;
      if (s1 > s2) { var tmp2 = s1; s1 = s2; s2 = tmp2; }
      tmin = Math.max(tmin, s1); tmax = Math.min(tmax, s2);
      if (tmin > tmax) { return false; }
    }
    return true;
  }

  /**
   * آیا دید بین دو نقطه (در ارتفاع مشخص) توسط دیواری بسته است؟
   * از yA تا yB در نظر گرفته می‌شود؛ اگر دیوار از خط دید پایین‌تر باشد مانع نیست.
   */
  function lineOfSight(ax, az, bx, bz, boxes, yA, yB) {
    var list = boxes || MAP.boxes;
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      var h = b.h || 3;
      var limit = Math.min(yA === undefined ? 1.4 : yA, yB === undefined ? 1.4 : yB);
      if (h < limit) { continue; }
      if (segmentHitsBox(ax, az, bx, bz, b, 0.05)) { return false; }
    }
    return true;
  }

  /** برخورد پرتو با کره؛ فاصله t در صورت برخورد، وگرنه null. */
  function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
    var ex = ox - cx, ey = oy - cy, ez = oz - cz;
    var b = ex * dx + ey * dy + ez * dz;
    var c = ex * ex + ey * ey + ez * ez - r * r;
    var disc = b * b - c;
    if (disc < 0) { return null; }
    var sq = Math.sqrt(disc);
    var t = -b - sq;
    if (t < 0.01) { t = -b + sq; }
    if (t < 0.01) { return null; }
    return t;
  }

  /**
   * کمک‌نشانه‌گیری: نزدیک‌ترین هدفی که در مخروط دید قرار دارد.
   * candidates: [{ id, x, y, z }]
   */
  function pickTarget(origin, dir, candidates, maxDist, maxCos) {
    var best = null, bestCos = maxCos;
    var len = Math.sqrt(dir.x * dir.x + dir.y * dir.y + dir.z * dir.z) || 1;
    var dx = dir.x / len, dy = dir.y / len, dz = dir.z / len;
    for (var i = 0; i < candidates.length; i++) {
      var c = candidates[i];
      var vx = c.x - origin.x, vy = c.y - origin.y, vz = c.z - origin.z;
      var d = Math.sqrt(vx * vx + vy * vy + vz * vz);
      if (d < 0.001 || d > maxDist) { continue; }
      var cos = (vx * dx + vy * dy + vz * dz) / d;
      if (cos >= bestCos) { bestCos = cos; best = c; }
    }
    return best;
  }

  /** پراکندگی تصادفی حول جهت؛ نتیجه نرمال‌شده است. */
  function applySpread(dir, spread, rnd) {
    var r = rnd || Math.random;
    var ang = r() * Math.PI * 2;
    var mag = Math.sqrt(r()) * spread;
    // دو بردار عمود بر dir
    var ux, uy, uz;
    if (Math.abs(dir.y) > 0.9) { ux = 1; uy = 0; uz = 0; }
    else { ux = 0; uy = 1; uz = 0; }
    var tx = uy * dir.z - uz * dir.y, ty = uz * dir.x - ux * dir.z, tz = ux * dir.y - uy * dir.x;
    var tl = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
    tx /= tl; ty /= tl; tz /= tl;
    var sx = ty * dir.z - tz * dir.y, sy = tz * dir.x - tx * dir.z, sz = tx * dir.y - ty * dir.x;
    var ox = Math.cos(ang) * mag, oy = Math.sin(ang) * mag;
    var nx = dir.x + tx * ox + sx * oy;
    var ny = dir.y + ty * ox + sy * oy;
    var nz = dir.z + tz * ox + sz * oy;
    var nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    return { x: nx / nl, y: ny / nl, z: nz / nl };
  }

  /* ------------------------------------------------------------------ تصادفی قطعی */
  function makeRng(seed) {
    var a = (seed >>> 0) || 1;
    return function () {
      a += 0x6D2B79F5;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ------------------------------------------------------------------ نام‌ها و فید کشتار */
  var BOT_NAMES = [
    'آرش', 'بابک', 'پرویز', 'تهمینه', 'داریوش', 'رستم', 'سهراب',
    'فرنگیس', 'کاوه', 'مهتاب', 'نیما', 'شیرین', 'بهرام', 'گلنار',
    'اردشیر', 'سودابه', 'فریدون', 'آزاده', 'جمشید', 'رویا'
  ];

  function pickBotNames(rnd, count) {
    var pool = BOT_NAMES.slice();
    var out = [];
    for (var i = 0; i < count && pool.length; i++) {
      var idx = Math.floor((rnd ? rnd() : Math.random()) * pool.length) % pool.length;
      out.push(pool.splice(idx, 1)[0]);
    }
    return out;
  }

  function weaponName(key) {
    return (WEAPONS[key] || WEAPONS.pistol).name;
  }

  /** یک خط فید کشتار فارسی. */
  function killLine(killerName, victimName, weaponKey, killerIsPlayer, victimIsPlayer) {
    var wn = weaponName(weaponKey);
    if (killerIsPlayer) { return 'تو با ' + wn + ' ' + victimName + ' را از پا درآوردی'; }
    if (victimIsPlayer) { return killerName + ' با ' + wn + ' تو را شکست داد'; }
    return killerName + ' با ' + wn + ' ' + victimName + ' را از پا درآورد';
  }

  function zoneLine(stage) {
    if (stage === 0) { return 'دایره‌ی امن در حال بسته شدن است!'; }
    return 'دایره‌ی امن کوچک‌تر شد — مرحله‌ی ' + faNum(stage) + ' از ' + faNum(ZONE.stages.length);
  }

  function pickupLine(weaponKey) {
    return weaponName(weaponKey) + ' برداشتی';
  }

  function rankText(rank, total) {
    return 'رتبه‌ی تو: ' + faNum(rank) + ' از ' + faNum(total);
  }

  /* ------------------------------------------------------------------ پخش آیتم‌ها */
  function spawnLoot(rng) {
    var r = rng || Math.random;
    var spots = LOOT_SPOTS.slice();
    // شافل
    for (var i = spots.length - 1; i > 0; i--) {
      var j = Math.floor(r() * (i + 1));
      var t = spots[i]; spots[i] = spots[j]; spots[j] = t;
    }
    var items = [];
    // حداقل یک نسخه از هر سه اسلحه + نسخه‌ی دوم
    var plan = ['rifle', 'shotgun', 'pistol', 'rifle', 'shotgun', 'pistol'];
    var k = 0;
    for (var w = 0; w < plan.length; w++) {
      var sp = spots[k++];
      items.push({ type: 'weapon', key: plan[w], x: sp.x, z: sp.z, taken: false });
    }
    for (var h = 0; h < 5; h++) {
      var sp2 = spots[k++ % spots.length];
      items.push({ type: 'health', key: 'health', x: sp2.x + 0.6, z: sp2.z - 0.6, taken: false });
    }
    return items;
  }

  /** نقاط تولد دایره‌ای روی حلقه‌ی نقشه. */
  function makeSpawnPoints(count, rng, radius) {
    var r = rng || Math.random;
    var out = [];
    var base = r() * Math.PI * 2;
    var rad = radius || 82;
    for (var i = 0; i < count; i++) {
      var ang = base + (i / count) * Math.PI * 2 + (r() - 0.5) * 0.35;
      var rr = rad + (r() - 0.5) * 14;
      var x = Math.cos(ang) * rr;
      var z = Math.sin(ang) * rr;
      var p = resolveCollisions({ x: x, z: z }, 0.9, MAP.boxes);
      out.push(clampToMap(p));
    }
    return out;
  }

  return {
    FA_DIGITS: FA_DIGITS,
    faNum: faNum,
    faTime: faTime,
    WEAPONS: WEAPONS,
    WEAPON_ORDER: WEAPON_ORDER,
    ZONE: ZONE,
    stageDps: stageDps,
    zoneState: zoneState,
    MAP: MAP,
    LOOT_SPOTS: LOOT_SPOTS,
    dist2: dist2,
    inCircle: inCircle,
    insideBox: insideBox,
    insideAnyBox: insideAnyBox,
    resolveCollisions: resolveCollisions,
    clampToMap: clampToMap,
    segmentHitsBox: segmentHitsBox,
    lineOfSight: lineOfSight,
    raySphere: raySphere,
    pickTarget: pickTarget,
    applySpread: applySpread,
    makeRng: makeRng,
    BOT_NAMES: BOT_NAMES,
    pickBotNames: pickBotNames,
    weaponName: weaponName,
    killLine: killLine,
    zoneLine: zoneLine,
    pickupLine: pickupLine,
    rankText: rankText,
    spawnLoot: spawnLoot,
    makeSpawnPoints: makeSpawnPoints
  };
});
