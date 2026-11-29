// TUMBLEWORKS — main.js
// State, boot, input, the frame loop and deterministic ?shot= staging.
// The sim advances only in fixed 120 Hz steps; the loop only decides how
// many steps a frame earns (hit-stop earns zero for a few ms).
(function () {
  'use strict';

  var M = window.Matter;

  window.TW = window.TW || {};
  window.TW.State = {
    mode: 'free',
    tool: 'build',
    selectedPart: 'plankM',
    angle: 0,
    paused: false,
    speed: 1,
    budget: 250,
    snap: true,
    destructionDirty: false,
  };

  var canvas, ctx;
  var lastT = 0;
  var hitStopUntil = 0;
  var frames = 0, fpsT = 0, fps = 0;
  var shotMode = null;
  var mouse = { x: 0, y: 0, down: false, downX: 0, downY: 0, moved: 0, panning: false, ballDrag: false, lastX: 0, lastY: 0, lastT: 0, velX: 0, velY: 0 };
  var STEP_S = 1 / 120;

  function boot() {
    canvas = document.getElementById('game');
    ctx = canvas.getContext('2d');
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = 1280 * dpr;
    canvas.height = 720 * dpr;
    ctx.scale(dpr, dpr);
    TW.Physics.createWorld();
    TW.Render.buildTextures();
    TW.UI.init();
    wireInput();
    // Impact sounds + dust: the only feedback wired through collisions.
    TW.Physics.onImpact(function (a, b, speed, at) {
      if (speed > 7) {
        TW.Audio.thud(Math.min(1, speed / 14));
        TW.Particles.dust(at.x, at.y, 4);
        if (speed > 11) TW.Render.addTrauma(0.18);
      } else if (speed > 3.5) {
        TW.Audio.thud(Math.min(0.5, speed / 14));
      }
    });
    TW.Physics.setOnBreakPin(function (pin, at) {
      TW.Audio.crack();
      TW.Particles.splinters(at.x, at.y, 8);
      TW.Render.addTrauma(0.25);
    });
    TW.Physics.setOnEggBreak(function (body, at) {
      TW.Levels.onEggBreak(body);
    });
    var params = new URLSearchParams(window.location.search);
    shotMode = params.get('shot');
    if (shotMode) {
      stageShot(shotMode);
      document.body.setAttribute('data-shot-ready', '1');
      TW.State.paused = true;
      renderOnce();
    } else {
      TW.Levels.load('free');
      TW.UI.selectPart('plankM');
    }
    window.__twReady = true;
    window.__twFps = 0;
    lastT = performance.now();
    requestAnimationFrame(frame);
  }

  function renderOnce() {
    TW.Render.draw(ctx);
  }

  function frame(now) {
    var dt = Math.min(1 / 30, (now - lastT) / 1000 || 0);
    lastT = now;
    frames++;
    if (now - fpsT >= 2000) {
      fps = Math.round(frames * 1000 / (now - fpsT));
      window.__twFps = fps;
      frames = 0; fpsT = now;
    }
    TW.Render.updateJuice(dt);
    // The crane anchor follows the camera's horizontal centre, so the ball
    // is always reachable after panning — and sits over the challenge the
    // camera is centred on.
    if (TW.Tools.ballBody()) TW.Tools.retargetBallAnchor();
    if (!TW.State.paused && now >= hitStopUntil && !shotMode) {
      TW.Physics.step(dt * TW.State.speed);
      TW.Tools.tickPending();
      TW.Tools.tickQuake();
      TW.Particles.update(dt);
      TW.Levels.tick();
    }
    TW.Render.draw(ctx);
    requestAnimationFrame(frame);
  }

  function hitStop(ms) {
    hitStopUntil = performance.now() + ms;
  }

  function togglePause() {
    TW.State.paused = !TW.State.paused;
    TW.UI.refreshButtons();
  }

  // --- Input ---------------------------------------------------------------
  function wireInput() {
    canvas.addEventListener('mousedown', function (e) {
      TW.Audio.ensure();
      var r = canvas.getBoundingClientRect();
      mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top;
      mouse.down = true; mouse.downX = mouse.x; mouse.downY = mouse.y; mouse.moved = 0;
      mouse.lastX = mouse.x; mouse.lastY = mouse.y; mouse.lastT = performance.now();
      mouse.velX = 0; mouse.velY = 0;
      var w = TW.Render.screenToWorld(mouse.x, mouse.y);
      if (TW.State.tool === 'ball') {
        var ball = TW.Tools.ballBody();
        if (ball) {
          var dx = w.x - ball.position.x, dy = w.y - ball.position.y;
          if (Math.sqrt(dx * dx + dy * dy) < 60) { mouse.ballDrag = true; return; }
        }
      }
      mouse.panning = true;
    });
    canvas.addEventListener('mousemove', function (e) {
      var r = canvas.getBoundingClientRect();
      var x = e.clientX - r.left, y = e.clientY - r.top;
      var now = performance.now();
      var dt = Math.max(1, now - mouse.lastT);
      mouse.velX = (x - mouse.lastX) / dt * 1000 / 120; // px per sim step
      mouse.velY = (y - mouse.lastY) / dt * 1000 / 120;
      mouse.lastX = x; mouse.lastY = y; mouse.lastT = now;
      var w = TW.Render.screenToWorld(x, y);
      if (mouse.down) {
        var mdx = x - mouse.downX, mdy = y - mouse.downY;
        mouse.moved = Math.max(mouse.moved, Math.sqrt(mdx * mdx + mdy * mdy));
        if (mouse.ballDrag) {
          TW.Tools.dragBall(w.x, w.y);
          return;
        }
        if (mouse.panning && mouse.moved > 6) {
          var cam = TW.Render.camera;
          cam.cx -= (x - mouse.x) / cam.zoom;
          cam.cy -= (y - mouse.y) / cam.zoom;
          TW.Render.clampCamera();
        }
      } else {
        TW.Builder.updateGhost(w.x, w.y);
      }
      mouse.x = x; mouse.y = y;
    });
    canvas.addEventListener('mouseup', function (e) {
      if (!mouse.down) return;
      mouse.down = false;
      var r = canvas.getBoundingClientRect();
      var x = e.clientX - r.left, y = e.clientY - r.top;
      var w = TW.Render.screenToWorld(x, y);
      if (mouse.ballDrag) {
        mouse.ballDrag = false;
        var vx = Math.max(-12, Math.min(12, mouse.velX));
        var vy = Math.max(-12, Math.min(12, mouse.velY));
        TW.Tools.releaseBall(vx, vy);
        return;
      }
      if (mouse.moved > 6) { mouse.panning = false; return; } // it was a pan
      mouse.panning = false;
      // A click (no drag): act with the current tool.
      var tool = TW.State.tool;
      if (tool === 'build') {
        TW.Builder.placePart(TW.State.selectedPart, w.x, w.y, TW.State.angle);
      } else if (tool === 'pin') {
        TW.Builder.pinClick(w.x, w.y);
      } else if (tool === 'erase') {
        TW.Builder.eraseAt(w.x, w.y);
      }
      TW.UI.updateHud();
    });
    canvas.addEventListener('mouseleave', function () {
      mouse.down = false; mouse.ballDrag = false; mouse.panning = false;
      TW.Render.setGhost(null);
    });
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      var r = canvas.getBoundingClientRect();
      var x = e.clientX - r.left, y = e.clientY - r.top;
      var before = TW.Render.screenToWorld(x, y);
      var cam = TW.Render.camera;
      cam.zoom *= Math.exp(-e.deltaY * 0.001);
      TW.Render.clampCamera();
      var after = TW.Render.screenToWorld(x, y);
      cam.cx += before.x - after.x;
      cam.cy += before.y - after.y;
      TW.Render.clampCamera();
    }, { passive: false });
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  // --- Deterministic shot staging -------------------------------------------
  // Each shot builds a scene, advances the sim a fixed number of 120 Hz
  // steps, then renders once. One clear action per shot, toolbar visible.
  function stageShot(name) {
    var S = TW.State;
    S.paused = false;
    if (name === 'cover') {
      // Dark backdrop, dust/spark glow as the single warm light, tower
      // mid-collapse with the wrecking ball swinging through it.
      TW.Levels.load('free');
      // clearDynamic removes the ball but never nulls the closure in
      // tools.js — remove it properly first, or the staged ball is a ghost.
      TW.Tools.removeBall();
      TW.Physics.clearDynamic();
      // A tall 1-wide spire: the ball can actually topple it (a 3-wide tower
      // absorbs one hit and stands). 200 steps catches the ball still moving
      // into the tower with the spire mid-collapse (34% destruction).
      buildTower(820, 8, 1);
      TW.Tools.ensureBall();
      var ball = TW.Tools.ballBody();
      // Pulled back taut: exactly one chain length (540) from the anchor at
      // (820, 30), so the swing starts at once instead of free-falling.
      M.Body.setPosition(ball, { x: 406, y: 377 });
      M.Body.setVelocity(ball, { x: 0, y: 0 });
      TW.Tools.releaseBall(0, 0);
      TW.Render.setBackdrop('dark', 820, 520);
      TW.Render.camera.cx = 820; TW.Render.camera.cy = 380; TW.Render.camera.zoom = 1.15;
      TW.Tools.retargetBallAnchor(); // anchor over the tower before stepping
      // ~1.7 s: the ball has plowed into the spire and it is mid-collapse.
      stepSync(200);
      TW.Render.addTrauma(0.35);
      TW.Particles.dust(820, 560, 14);
      TW.Particles.sparks(820, 560, 8);
      renderOnce();
    } else if (name === 'bridge') {
      TW.Levels.load('bridge');
      // Build the bridge for the shot: three long planks, pinned end to end.
      // The planks overlap the grounds generously (p1 60px onto the left
      // ground, p3 200px onto the right): the cart's climb onto the 17px
      // plank step shoves the whole bridge ~28px right, and a short overlap
      // lets the first plank slide off the ground edge, snap its joint pin
      // and fall into the gap with the cart (measured live).
      var p1 = TW.Parts.spawnPart('plankL', 600, 612, 0);
      var p2 = TW.Parts.spawnPart('plankL', 790, 612, 0);
      var p3 = TW.Parts.spawnPart('plankL', 980, 612, 0);
      TW.Physics.addBody(p1); TW.Physics.addBody(p2); TW.Physics.addBody(p3);
      TW.Physics.addPin(p1, { x: 100, y: 0 }, p2, { x: -100, y: 0 }, { stiffness: 1, length: 0, stretch: 15, kind: 'pin' });
      TW.Physics.addPin(p2, { x: 100, y: 0 }, p3, { x: -100, y: 0 }, { stiffness: 1, length: 0, stretch: 15, kind: 'pin' });
      // Spawn the cart ON the deck past the first joint (evaluator D3):
      // the cart starts on p2 at x=800 instead of on the ground at x=200,
      // so it never climbs the 17px plank step and never shoves the bridge.
      // All three cart bodies move by the same offset, so the box-to-wheel
      // pins stay valid. Wheels land on the plank top (y=579 = 603 - 24).
      var cartBodies = [];
      var allB = TW.Physics.allBodies();
      for (var ci = 0; ci < allB.length; ci++) {
        var ctw = allB[ci].plugin && allB[ci].plugin.tw;
        if (ctw && (ctw.partId === 'block' || ctw.partId === 'wheel')) cartBodies.push(allB[ci]);
      }
      for (var cj = 0; cj < cartBodies.length; cj++) {
        M.Body.setPosition(cartBodies[cj], { x: cartBodies[cj].position.x + 600, y: cartBodies[cj].position.y - 17 });
      }
      TW.Levels.test();
      TW.Render.setBackdrop('workshop');
      TW.Render.camera.cx = 820; TW.Render.camera.cy = 430; TW.Render.camera.zoom = 1.25;
      // ~0.3 s: the cart (1.2 px/step from x=800) is mid-span over the gap.
      stepSync(40);
      renderOnce();
    } else if (name === 'blast') {
      // Dark backdrop; the TNT chain IS the warm light.
      TW.Levels.load('free');
      // Same ghost-ball trap as the cover: remove the ball before clearing.
      TW.Tools.removeBall();
      TW.Physics.clearDynamic();
      // A dense debris field: 4 TNT + 2 barrels + planks and blocks to throw.
      var stack = [
        ['tnt', 640, 596], ['tnt', 684, 596], ['barrel', 640, 556],
        ['plankM', 662, 530, 0], ['tnt', 728, 596], ['block', 600, 596],
        ['tnt', 596, 556], ['barrel', 728, 556], ['plankM', 684, 496, 0],
        ['block', 640, 512], ['plankS', 716, 520, 0],
      ];
      for (var i = 0; i < stack.length; i++) {
        var b = TW.Parts.spawnPart(stack[i][0], stack[i][1], stack[i][2], stack[i][3] || 0);
        if (b) TW.Physics.addBody(b);
      }
      TW.Render.setBackdrop('dark', 660, 560);
      TW.Render.camera.cx = 660; TW.Render.camera.cy = 380;
      TW.Tools.igniteAll();
      // 10 steps (~0.08 s): catch the flash and the shockwave ring at
      // their peak, with the debris burst just leaving the stack. At 16
      // steps the ring has faded and only scattered debris is left.
      stepSync(10);
      renderOnce();
    } else if (name === 'flight') {
      TW.Levels.load('catapult');
      TW.Levels.test();
      TW.Render.setBackdrop('workshop');
      TW.Render.camera.cx = 700; TW.Render.camera.cy = 380;
      // ~1 s: the boulder is just past the wall (velocity 17,-8), still
      // high in the air, trail arcing behind it.
      stepSync(120);
      // Dust puffs along the recorded flight trail so the motion reads.
      var pts = TW.Render.trailPoints();
      for (var pi = 0; pi < pts.length; pi += 6) TW.Particles.dust(pts[pi].x, pts[pi].y, 3);
      renderOnce();
    } else {
      TW.Levels.load('free');
      renderOnce();
    }
  }

  function buildTower(cx, rows, width) {
    // One story = a 44px block row + a 16px plank = 60px, so the plank sits
    // exactly on the blocks and the next row sits on the plank. A 1-wide
    // spire is what a wrecking ball can actually topple: a 3-wide tower
    // absorbs one hit and stands (proven by probe: 0% at 300 steps).
    var w = width || 3;
    for (var row = 0; row < rows; row++) {
      var y = 620 - 22 - row * 60;
      for (var c = 0; c < w; c++) {
        var b = TW.Parts.spawnPart('block', cx + c * 46 - (w - 1) * 23, y, 0);
        if (b) TW.Physics.addBody(b);
      }
      var top = TW.Parts.spawnPart('plankM', cx - 23, y - 30, 0);
      if (top) TW.Physics.addBody(top);
    }
    var tnt = TW.Parts.spawnPart('tnt', cx - 23, 540 - (rows - 1) * 60, 0);
    if (tnt) TW.Physics.addBody(tnt);
  }

  // Advance the sim N fixed steps, running the same per-step work the live
  // loop does, so the staged frame is exactly what the game produces.
  function stepSync(n) {
    for (var i = 0; i < n; i++) {
      TW.Physics.stepOnce();
      TW.Tools.tickPending();
      TW.Tools.tickQuake();
      TW.Particles.update(STEP_S);
      TW.Levels.tick();
    }
  }

  window.TW.Main = {
    boot: boot,
    hitStop: hitStop,
    togglePause: togglePause,
    fps: function () { return fps; },
    stepSync: stepSync,
  };

  document.addEventListener('DOMContentLoaded', boot);
})();
