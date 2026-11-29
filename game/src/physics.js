// TUMBLEWORKS — physics.js
// Owns the matter-js world: engine setup, the fixed 120 Hz step, collision
// routing (impacts, egg breaks, joint stress) and breakable pins.
// Everything visual (shake, particles, sound) is only *triggered* from here;
// the sim itself never depends on wall-clock time.
(function () {
  'use strict';

  var M = window.Matter;
  var STEP_MS = 1000 / 120; // fixed step: 120 Hz
  var MAX_STEPS_PER_FRAME = 5; // clamp: a hitch never launches bodies

  var engine = null;
  var acc = 0;
  var simTime = 0; // seconds of simulated time
  var breakablePins = []; // {c, rest, stretch, stress}
  var impactHandlers = []; // fns called on hard collisions
  var onBreakPin = null; // (pin, point) => visual/audio feedback
  var onEggBreak = null; // (body) => challenge feedback
  var timeScale = 1; // hit-stop writes 0.05 here briefly; render loop restores

  function createWorld() {
    engine = M.Engine.create({
      enableSleeping: true,
      positionIterations: 10,
      velocityIterations: 8,
      constraintIterations: 3,
    });
    engine.gravity.y = 1;
    engine.gravity.x = 0;
    acc = 0;
    simTime = 0;
    breakablePins = [];
    M.Events.on(engine, 'collisionStart', handleCollisions);
    return engine;
  }

  function world() {
    return engine ? engine.world : null;
  }

  // Relative impact speed of a collision pair (px per step, 120 Hz).
  function impactSpeed(pair) {
    var a = pair.bodyA, b = pair.bodyB;
    var dx = a.velocity.x - b.velocity.x;
    var dy = a.velocity.y - b.velocity.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function bodyKind(body) {
    return body && body.plugin && body.plugin.tw ? body.plugin.tw.kind : null;
  }

  function handleCollisions(ev) {
    for (var i = 0; i < ev.pairs.length; i++) {
      var pair = ev.pairs[i];
      var speed = impactSpeed(pair);
      if (speed < 0.6) continue;
      var a = pair.bodyA, b = pair.bodyB;
      var at = pair.collision && pair.collision.supports && pair.collision.supports[0]
        ? pair.collision.supports[0]
        : { x: (a.position.x + b.position.x) / 2, y: (a.position.y + b.position.y) / 2 };
      // Egg: fragile — any hard knock cracks it.
      if (bodyKind(a) === 'egg' && speed > 4.5) crackEgg(a, at);
      else if (bodyKind(b) === 'egg' && speed > 4.5) crackEgg(b, at);
      // Oil barrel: hard knock or blast ignites it.
      if (bodyKind(a) === 'barrel' && speed > 7) igniteBarrel(a, at);
      else if (bodyKind(b) === 'barrel' && speed > 7) igniteBarrel(b, at);
      for (var h = 0; h < impactHandlers.length; h++) {
        impactHandlers[h](a, b, speed, at);
      }
    }
  }

  function crackEgg(body, at) {
    if (body.plugin.tw.broken) return;
    body.plugin.tw.broken = true;
    M.Composite.remove(engine.world, body);
    if (onEggBreak) onEggBreak(body, at);
  }

  function igniteBarrel(body, at) {
    if (body.plugin.tw.lit) return;
    body.plugin.tw.lit = true;
    body.plugin.tw.fuse = 0.55; // seconds until it blows
    if (TW.Tools) TW.Tools.markLit(body, at);
  }

  // A pin constraint that snaps when stretched past its limit. Stiffness 1.0
  // reads rigid; ropes use lower stiffness and a larger stretch allowance.
  function addPin(bodyA, pointA, bodyB, pointB, opts) {
    opts = opts || {};
    var c = M.Constraint.create({
      bodyA: bodyA, pointA: pointA,
      bodyB: bodyB, pointB: pointB,
      stiffness: opts.stiffness == null ? 1 : opts.stiffness,
      length: opts.length == null ? 0 : opts.length,
      damping: 0.05,
    });
    M.Composite.add(engine.world, c);
    var pin = {
      c: c,
      rest: c.length,
      stretch: opts.stretch == null ? 7 : opts.stretch,
      stress: 0,
      kind: opts.kind || 'pin',
    };
    breakablePins.push(pin);
    return pin;
  }

  function removePin(pin) {
    M.Composite.remove(engine.world, pin.c);
    var i = breakablePins.indexOf(pin);
    if (i >= 0) breakablePins.splice(i, 1);
  }

  function worldPoint(constraint, side) {
    var body = side === 'A' ? constraint.bodyA : constraint.bodyB;
    var local = side === 'A' ? constraint.pointA : constraint.pointB;
    if (!body) return { x: local.x, y: local.y };
    var cos = Math.cos(body.angle), sin = Math.sin(body.angle);
    return {
      x: body.position.x + local.x * cos - local.y * sin,
      y: body.position.y + local.x * sin + local.y * cos,
    };
  }

  function checkPins() {
    for (var i = breakablePins.length - 1; i >= 0; i--) {
      var pin = breakablePins[i];
      var pa = worldPoint(pin.c, 'A');
      var pb = worldPoint(pin.c, 'B');
      var dx = pb.x - pa.x, dy = pb.y - pa.y;
      var dist = Math.sqrt(dx * dx + dy * dy);
      var over = dist - pin.rest;
      if (over > pin.stretch * 2) {
        snapPin(pin, { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 });
      } else if (over > pin.stretch) {
        pin.stress++;
        if (pin.stress >= 4) snapPin(pin, { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 });
      } else {
        pin.stress = 0;
      }
    }
  }

  function snapPin(pin, at) {
    removePin(pin);
    if (onBreakPin) onBreakPin(pin, at);
  }

  // One fixed step. Returns false when the engine does not exist yet.
  function stepOnce() {
    if (!engine) return false;
    M.Engine.update(engine, STEP_MS);
    simTime += STEP_MS / 1000;
    checkPins();
    // Lit barrels count down in sim time, so a blast chain is deterministic.
    var bodies = M.Composite.allBodies(engine.world);
    for (var i = 0; i < bodies.length; i++) {
      var tw = bodies[i].plugin && bodies[i].plugin.tw;
      if (tw && tw.lit && tw.fuse != null) {
        tw.fuse -= STEP_MS / 1000;
        if (tw.fuse <= 0) {
          tw.fuse = null;
          if (TW.Tools) TW.Tools.detonateBarrel(bodies[i]);
        }
      }
    }
    return true;
  }

  // Advance the sim by wall-clock dt (seconds), scaled by timeScale (hit-stop).
  // Never more than MAX_STEPS_PER_FRAME steps: a hitch slows the game instead
  // of launching bodies.
  function step(dtSeconds) {
    if (!engine) return;
    var scaled = dtSeconds * timeScale;
    acc += scaled;
    var n = 0;
    while (acc >= STEP_MS / 1000 && n < MAX_STEPS_PER_FRAME) {
      stepOnce();
      acc -= STEP_MS / 1000;
      n++;
    }
    if (n === MAX_STEPS_PER_FRAME) acc = 0;
  }

  // Synchronous stepping for deterministic screenshot staging.
  function stepN(count) {
    for (var i = 0; i < count; i++) stepOnce();
  }

  function addBody(body) {
    M.Composite.add(engine.world, body);
    return body;
  }

  function removeBody(body) {
    // Remove its pins first so no constraint dangles.
    for (var i = breakablePins.length - 1; i >= 0; i--) {
      var pin = breakablePins[i];
      if (pin.c.bodyA === body || pin.c.bodyB === body) removePin(pin);
    }
    M.Composite.remove(engine.world, body);
  }

  function clearDynamic() {
    var bodies = M.Composite.allBodies(engine.world);
    for (var i = bodies.length - 1; i >= 0; i--) {
      if (!bodies[i].isStatic) removeBody(bodies[i]);
    }
    // Any pins left reference only static bodies; drop them too.
    for (var j = breakablePins.length - 1; j >= 0; j--) removePin(breakablePins[j]);
  }

  function clearAll() {
    if (!engine) return;
    M.Composite.clear(engine.world, false, true);
    breakablePins = [];
  }

  function allBodies() {
    return engine ? M.Composite.allBodies(engine.world) : [];
  }

  window.TW = window.TW || {};
  window.TW.Physics = {
    STEP_MS: STEP_MS,
    createWorld: createWorld,
    world: world,
    engine: function () { return engine; },
    step: step,
    stepN: stepN,
    stepOnce: stepOnce,
    addBody: addBody,
    removeBody: removeBody,
    clearDynamic: clearDynamic,
    clearAll: clearAll,
    allBodies: allBodies,
    addPin: addPin,
    removePin: removePin,
    pins: function () { return breakablePins; },
    bodyKind: bodyKind,
    simTime: function () { return simTime; },
    setTimeScale: function (v) { timeScale = v; },
    getTimeScale: function () { return timeScale; },
    onImpact: function (fn) { impactHandlers.push(fn); },
    setOnBreakPin: function (fn) { onBreakPin = fn; },
    setOnEggBreak: function (fn) { onEggBreak = fn; },
  };
})();
