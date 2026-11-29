// TUMBLEWORKS — parts.js
// The build catalogue: every part the player can place, its shape, mass,
// friction, cost and texture key. Mass ratios stay inside ~1:10 so stacks
// stay stable (see physics-tuning skill).
(function () {
  'use strict';

  var M = window.Matter;

  // Density is mass per px^2. A 120x16 plank (area 1920) at 0.0012 weighs ~2.3.
  // The wrecking ball (r 26, density 0.008) weighs ~17: heavy enough to smash,
  // light enough not to explode a stack on contact.
  var CATALOG = {
    plankS:  { name: 'Plank',     w: 84,  h: 16, shape: 'rect', density: 0.0012, friction: 0.7, restitution: 0.05, cost: 1, tex: 'wood',  label: 'Plank' },
    plankM:  { name: 'Long plank', w: 140, h: 16, shape: 'rect', density: 0.0012, friction: 0.7, restitution: 0.05, cost: 2, tex: 'wood',  label: 'Long plank' },
    plankL:  { name: 'Beam',      w: 200, h: 18, shape: 'rect', density: 0.0012, friction: 0.7, restitution: 0.05, cost: 3, tex: 'wood',  label: 'Beam' },
    steel:   { name: 'Steel beam', w: 160, h: 14, shape: 'rect', density: 0.0022, friction: 0.45, restitution: 0.1, cost: 3, tex: 'steel', label: 'Steel beam' },
    block:   { name: 'Block',     w: 44,  h: 44, shape: 'rect', density: 0.0016, friction: 0.8, restitution: 0.02, cost: 1, tex: 'concrete', label: 'Block' },
    wheel:   { name: 'Wheel',     r: 24, shape: 'circle', density: 0.0015, friction: 0.9, restitution: 0.15, cost: 2, tex: 'wheel', label: 'Wheel', rolling: true },
    boulder: { name: 'Boulder',   r: 30, shape: 'circle', density: 0.004, friction: 0.6, restitution: 0.1, cost: 2, tex: 'rock',  label: 'Boulder' },
    tnt:     { name: 'TNT crate', w: 40,  h: 40, shape: 'rect', density: 0.0012, friction: 0.7, restitution: 0.05, cost: 2, tex: 'tnt',   label: 'TNT', kind: 'tnt' },
    barrel:  { name: 'Oil barrel', w: 36, h: 52, shape: 'rect', density: 0.0014, friction: 0.6, restitution: 0.05, cost: 2, tex: 'barrel', label: 'Oil barrel', kind: 'barrel' },
    egg:     { name: 'Egg',       r: 16, shape: 'circle', density: 0.0008, friction: 0.5, restitution: 0.2, cost: 0, tex: 'egg',   label: 'Egg', kind: 'egg' },
    domino:  { name: 'Domino',    w: 12,  h: 60, shape: 'rect', density: 0.0012, friction: 0.6, restitution: 0.05, cost: 1, tex: 'steel', label: 'Domino' },
    rope:    { name: 'Rope',      w: 120, h: 8,  shape: 'rope', density: 0.0004, friction: 0.4, restitution: 0, cost: 1, tex: 'rope',  label: 'Rope' },
  };

  // Toolbar order: the parts a player reaches for first come first.
  var TOOLBAR_ORDER = ['plankS', 'plankM', 'plankL', 'steel', 'block', 'wheel', 'boulder', 'tnt', 'barrel', 'domino', 'rope'];

  function tag(body, kind, extra) {
    body.plugin = body.plugin || {};
    body.plugin.tw = { kind: kind || 'part' };
    if (extra) {
      for (var k in extra) body.plugin.tw[k] = extra[k];
    }
    return body;
  }

  // Build one part body at (x, y) rotated by angle (radians). Returns the
  // body (or, for rope, an array of linked segment bodies + constraints).
  function spawnPart(id, x, y, angle) {
    var def = CATALOG[id];
    if (!def) return null;
    angle = angle || 0;
    var opts = {
      density: def.density,
      friction: def.friction,
      frictionStatic: 0.9,
      restitution: def.restitution,
      angle: angle,
      chamfer: { radius: 2 },
    };
    var body;
    if (def.shape === 'circle') {
      body = M.Bodies.circle(x, y, def.r, opts);
    } else if (def.shape === 'rope') {
      return spawnRope(x, y, angle, def);
    } else {
      body = M.Bodies.rectangle(x, y, def.w, def.h, opts);
    }
    // The renderer draws rects from their true size (w/h), never from the
    // axis-aligned bounds — bounds of a rotated plank are a big blob.
    tag(body, def.kind || 'part', { partId: id, cost: def.cost, homeX: x, homeY: y, w: def.w, h: def.h });
    return body;
  }

  // A rope is a chain of small circles joined by soft constraints. The end
  // segments are the anchor points a player pins to other parts.
  function spawnRope(x, y, angle, def) {
    var segs = [];
    var cons = [];
    var n = 6;
    var segR = 7;
    var step = def.w / n;
    var dx = Math.cos(angle) * step, dy = Math.sin(angle) * step;
    var sx = x - dx * (n - 1) / 2, sy = y - dy * (n - 1) / 2;
    for (var i = 0; i < n; i++) {
      var b = M.Bodies.circle(sx + dx * i, sy + dy * i, segR, {
        density: def.density, friction: def.friction, restitution: 0,
      });
      tag(b, 'ropeSeg', { partId: 'rope', cost: 0, homeX: sx + dx * i, homeY: sy + dy * i });
      segs.push(b);
      if (i > 0) {
        cons.push(M.Constraint.create({
          bodyA: segs[i - 1], bodyB: b, stiffness: 0.35, length: step, damping: 0.1,
        }));
      }
    }
    return { bodies: segs, constraints: cons, cost: def.cost };
  }

  function isRopeSpawn(v) {
    return v && Array.isArray(v.bodies);
  }

  // Static scenery: ground, walls, cliffs. Never counted in the budget.
  function staticRect(x, y, w, h, tex) {
    var b = M.Bodies.rectangle(x, y, w, h, { isStatic: true, friction: 0.9, restitution: 0 });
    tag(b, 'static', { tex: tex || 'concrete' });
    return b;
  }

  function staticCircle(x, y, r, tex) {
    var b = M.Bodies.circle(x, y, r, { isStatic: true, friction: 0.9 });
    tag(b, 'static', { tex: tex || 'rock' });
    return b;
  }

  window.TW = window.TW || {};
  window.TW.Parts = {
    CATALOG: CATALOG,
    TOOLBAR_ORDER: TOOLBAR_ORDER,
    spawnPart: spawnPart,
    isRopeSpawn: isRopeSpawn,
    staticRect: staticRect,
    staticCircle: staticCircle,
  };
})();
