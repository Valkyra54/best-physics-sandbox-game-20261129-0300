// TUMBLEWORKS — particles.js
// One pooled particle system for dust, sparks and splinters. Pooled and
// updated inside the fixed sim step, so effects are deterministic and never
// allocate in the hot loop.
(function () {
  'use strict';

  var MAX = 420;
  var pool = [];
  var alive = 0; // particles are kept packed at the front of the pool

  function reset() {
    alive = 0;
  }

  // kind: 'dust' | 'spark' | 'splinter' | 'smoke' | 'flame' | 'shard'
  function spawn(x, y, opts) {
    if (alive >= MAX) return;
    var p = pool[alive];
    if (!p) {
      p = {};
      pool[alive] = p;
    }
    var a = opts.angle == null ? Math.random() * Math.PI * 2 : opts.angle;
    var sp = opts.speed == null ? 60 : opts.speed;
    p.x = x; p.y = y;
    p.vx = Math.cos(a) * sp * (0.4 + Math.random() * 0.6);
    p.vy = Math.sin(a) * sp * (0.4 + Math.random() * 0.6) - (opts.lift || 0);
    p.life = 0;
    p.maxLife = opts.life || 0.7;
    p.size = opts.size || 3;
    p.grav = opts.grav == null ? 300 : opts.grav;
    p.drag = opts.drag == null ? 0.98 : opts.drag;
    p.kind = opts.kind || 'dust';
    p.rot = Math.random() * Math.PI * 2;
    p.vrot = (Math.random() - 0.5) * 10;
    alive++;
  }

  function burst(x, y, kind, n, opts) {
    opts = opts || {};
    for (var i = 0; i < n; i++) {
      spawn(x, y, {
        kind: kind,
        speed: opts.speed || 120,
        life: opts.life || 0.8,
        size: opts.size || 3,
        grav: opts.grav,
        lift: opts.lift,
      });
    }
  }

  function dust(x, y, n) { burst(x, y, 'dust', n || 8, { speed: 70, life: 0.9, size: 4, grav: 60, lift: 30 }); }
  function sparks(x, y, n) { burst(x, y, 'spark', n || 10, { speed: 260, life: 0.45, size: 2.5, grav: 500 }); }
  function splinters(x, y, n) { burst(x, y, 'splinter', n || 7, { speed: 170, life: 0.7, size: 5, grav: 700 }); }
  function smoke(x, y, n) { burst(x, y, 'smoke', n || 10, { speed: 40, life: 1.4, size: 7, grav: -40, lift: 40 }); }
  function flame(x, y, n) { burst(x, y, 'flame', n || 12, { speed: 90, life: 0.4, size: 5, grav: -260, lift: 60 }); }
  function shards(x, y, n) { burst(x, y, 'shard', n || 9, { speed: 200, life: 0.8, size: 4, grav: 800 }); }

  // dt in seconds (called from the fixed step with STEP_MS, so deterministic).
  function update(dt) {
    for (var i = alive - 1; i >= 0; i--) {
      var p = pool[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        alive--;
        pool[i] = pool[alive];
        pool[alive] = p;
        continue;
      }
      p.vy += p.grav * dt;
      p.vx *= p.drag;
      p.vy *= p.drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
    }
  }

  var COLORS = {
    dust: 'rgba(196,164,120,',
    smoke: 'rgba(120,116,110,',
    spark: 'rgba(255,196,80,',
    flame: 'rgba(255,120,40,',
    splinter: 'rgba(150,104,52,',
    shard: 'rgba(230,230,225,',
  };

  function draw(ctx) {
    for (var i = 0; i < alive; i++) {
      var p = pool[i];
      var t = 1 - p.life / p.maxLife; // 1 -> 0
      var base = COLORS[p.kind] || COLORS.dust;
      if (p.kind === 'splinter' || p.kind === 'shard') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = base + (0.9 * t) + ')';
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      } else if (p.kind === 'spark' || p.kind === 'flame') {
        ctx.fillStyle = base + t + ')';
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.6, p.size * t), 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = base + (0.55 * t) + ')';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1.6 - 0.6 * t), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  window.TW = window.TW || {};
  window.TW.Particles = {
    reset: reset, spawn: spawn, burst: burst,
    dust: dust, sparks: sparks, splinters: splinters,
    smoke: smoke, flame: flame, shards: shards,
    update: update, draw: draw,
    count: function () { return alive; },
  };
})();
