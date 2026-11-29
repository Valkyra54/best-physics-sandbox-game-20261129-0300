// TUMBLEWORKS — tools.js
// The three ways to wreck things: the wrecking ball, TNT (with chain
// detonation) and the earthquake. Every explosion is one small blast, one
// long falloff, one hit-stop — never a screen-filling mess.
(function () {
  'use strict';

  var M = window.Matter;
  var ball = null; // {body, anchor, chain}
  var ballDragging = false;
  var quakeUntil = 0; // sim seconds; 0 = not quaking
  var pendingBooms = []; // {body, at} TNT ignited, waiting out its fuse
  var blastRadius = 260;

  // --- Wrecking ball -------------------------------------------------------
  function ensureBall() {
    if (ball) {
      // The body may have been removed without nulling this closure (e.g.
      // by clearDynamic) — verify it is still in the world before trusting it.
      if (TW.Physics.allBodies().indexOf(ball.body) >= 0) return ball;
      ball = null;
    }
    var engine = TW.Physics.engine();
    // Anchor near the top of the screen, chain long enough for the ball to
    // reach the ground: rest point (anchor.x, anchor.y + 540) hangs just
    // above the ground, and the swing passes through tower mid-height.
    var anchor = { x: 640, y: 30 };
    var body = M.Bodies.circle(anchor.x - 200, anchor.y + 420, 26, {
      density: 0.008, friction: 0.4, restitution: 0.25, frictionAir: 0.006,
    });
    body.plugin = body.plugin || {};
    body.plugin.tw = { kind: 'ball', tex: 'rock', homeX: body.position.x, homeY: body.position.y };
    var chain = M.Constraint.create({
      pointA: anchor, bodyB: body, pointB: { x: 0, y: 0 },
      stiffness: 1, length: 540, damping: 0.02,
    });
    M.Composite.add(engine.world, body);
    M.Composite.add(engine.world, chain);
    ball = { body: body, anchor: anchor, chain: chain };
    return ball;
  }

  function removeBall() {
    if (!ball) return;
    M.Composite.remove(TW.Physics.engine().world, ball.chain);
    TW.Physics.removeBody(ball.body);
    ball = null;
  }

  function dragBall(wx, wy) {
    if (!ball) return;
    ballDragging = true;
    M.Body.setPosition(ball.body, { x: wx, y: wy });
    M.Body.setVelocity(ball.body, { x: 0, y: 0 });
    M.Body.setAngularVelocity(ball.body, 0);
  }

  function releaseBall(vx, vy) {
    if (!ball) return;
    ballDragging = false;
    M.Body.setVelocity(ball.body, { x: vx || 0, y: vy || 0 });
  }

  function isBallDragging() { return ballDragging; }
  function ballBody() { return ball ? ball.body : null; }
  function ballAnchor() { return ball ? { x: ball.anchor.x, y: ball.anchor.y } : null; }

  // The crane anchor follows the camera's horizontal centre so the ball is
  // always reachable after panning.
  function retargetBallAnchor() {
    if (!ball) return;
    var cx = TW.Render.camera.cx;
    ball.anchor.x = Math.max(200, Math.min(2100, cx));
    ball.chain.pointA.x = ball.anchor.x;
  }

  // --- TNT ----------------------------------------------------------------
  function igniteAll() {
    var bodies = TW.Physics.allBodies();
    var lit = 0;
    for (var i = 0; i < bodies.length; i++) {
      var tw = bodies[i].plugin && bodies[i].plugin.tw;
      if (tw && tw.kind === 'tnt' && !tw.lit) {
        tw.lit = true;
        pendingBooms.push({ body: bodies[i], at: TW.Physics.simTime() + lit * 0.12 });
        lit++;
      }
    }
    if (lit === 0 && TW.UI) TW.UI.setHint('Tidak ada TNT di arena.');
    return lit;
  }

  // Called from the fixed step so chain timing is deterministic.
  function tickPending() {
    if (!pendingBooms.length) return;
    var now = TW.Physics.simTime();
    for (var i = pendingBooms.length - 1; i >= 0; i--) {
      if (pendingBooms[i].at <= now) {
        var item = pendingBooms.splice(i, 1)[0];
        if (item.body.plugin && item.body.plugin.tw && !item.body.plugin.tw.gone) {
          detonate(item.body.position.x, item.body.position.y, item.body);
        }
      }
    }
  }

  function markLit(body, at) {
    if (TW.Render) TW.Render.addBlast(body.position.x, body.position.y);
    if (TW.Audio) TW.Audio.boom(0.4);
  }

  function detonateBarrel(body) {
    detonate(body.position.x, body.position.y, body);
  }

  // One blast: radial impulse with distance falloff, pins near the centre
  // snap, nearby TNT chains with a short fuse, and the juice fires once.
  function detonate(x, y, sourceBody) {
    var bodies = TW.Physics.allBodies();
    var R = blastRadius;
    for (var i = 0; i < bodies.length; i++) {
      var b = bodies[i];
      if (b.isStatic || b === sourceBody) continue;
      var dx = b.position.x - x, dy = b.position.y - y;
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d > R + 60) continue;
      var fall = Math.max(0, 1 - d / R);
      var dir = d < 1 ? { x: 0, y: -1 } : { x: dx / d, y: dy / d };
      // Centre kick ≈ 8 px/step — a hard throw, not orbit: a body falling
      // 300px only reaches ~6.4 px/step, so 8 reads as a blast without
      // launching debris off the screen.
      var kick = 10 * fall + 2;
      var mass = Math.max(1, Math.min(8, b.mass));
      var k = kick / Math.sqrt(mass);
      M.Body.setVelocity(b, {
        x: b.velocity.x + dir.x * k,
        y: b.velocity.y + dir.y * k - fall * 2,
      });
      M.Body.setAngularVelocity(b, b.angularVelocity + (Math.random() - 0.5) * 0.6 * fall);
      var tw = b.plugin && b.plugin.tw;
      if (tw && tw.kind === 'tnt' && !tw.lit && b !== sourceBody) {
        tw.lit = true;
        pendingBooms.push({ body: b, at: TW.Physics.simTime() + 0.12 });
      }
    }
    // Pins whose midpoint is inside the blast snap.
    var pins = TW.Physics.pins();
    for (var j = pins.length - 1; j >= 0; j--) {
      var c = pins[j].c;
      if (!c.bodyA || !c.bodyB) continue;
      var mx = (c.bodyA.position.x + c.bodyB.position.x) / 2;
      var my = (c.bodyA.position.y + c.bodyB.position.y) / 2;
      var pd = Math.sqrt((mx - x) * (mx - x) + (my - y) * (my - y));
      if (pd < R * 0.7) {
        TW.Physics.removePin(pins[j]);
        TW.Particles.splinters(mx, my, 4);
      }
    }
    if (sourceBody) {
      var stw = sourceBody.plugin && sourceBody.plugin.tw;
      if (stw) stw.gone = true;
      TW.Physics.removeBody(sourceBody);
    }
    TW.Particles.flame(x, y, 14);
    TW.Particles.smoke(x, y, 10);
    TW.Particles.sparks(x, y, 8);
    if (TW.Render) {
      TW.Render.addTrauma(0.55);
      TW.Render.addFlash(0.5);
      TW.Render.addBlast(x, y);
    }
    if (TW.Audio) TW.Audio.boom(1);
    // Hit-stop: 50 ms of frozen sim so the blast reads as one event.
    if (TW.Main) TW.Main.hitStop(50);
    if (TW.State) TW.State.destructionDirty = true;
  }

  // --- Earthquake ---------------------------------------------------------
  function quake() {
    if (quakeUntil > TW.Physics.simTime()) return false;
    quakeUntil = TW.Physics.simTime() + 1.2;
    if (TW.Render) TW.Render.addTrauma(0.8);
    if (TW.Audio) TW.Audio.rumble();
    return true;
  }

  function tickQuake() {
    if (quakeUntil <= TW.Physics.simTime()) return;
    var bodies = TW.Physics.allBodies();
    var t = TW.Physics.simTime() * 22;
    for (var i = 0; i < bodies.length; i++) {
      var b = bodies[i];
      if (b.isStatic) continue;
      M.Body.setVelocity(b, {
        x: b.velocity.x + Math.sin(t + b.position.x * 0.01) * 0.35,
        y: b.velocity.y,
      });
    }
    if (TW.Render) TW.Render.addTrauma(0.12);
  }

  window.TW = window.TW || {};
  window.TW.Tools = {
    ensureBall: ensureBall,
    removeBall: removeBall,
    dragBall: dragBall,
    releaseBall: releaseBall,
    isBallDragging: isBallDragging,
    ballBody: ballBody,
    ballAnchor: ballAnchor,
    retargetBallAnchor: retargetBallAnchor,
    igniteAll: igniteAll,
    tickPending: tickPending,
    markLit: markLit,
    detonateBarrel: detonateBarrel,
    detonate: detonate,
    quake: quake,
    tickQuake: tickQuake,
    blastRadius: blastRadius,
  };
})();
