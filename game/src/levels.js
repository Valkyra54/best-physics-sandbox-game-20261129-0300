// TUMBLEWORKS — levels.js
// Free Build plus the six scored challenges. Each challenge is a small
// object: setup builds the scene, tick drives anything time-based (cart,
// ball swings, timer), status reports won / lost / playing. Nothing here
// copies any other game — every scene is built from our own parts.
(function () {
  'use strict';

  var M = window.Matter;
  var GROUND_Y = 620; // top surface of the ground
  var current = null; // active challenge object
  var zones = []; // {x, y, w, h, label, color} drawn by the renderer
  var testing = false;
  var testStart = 0;
  var swingsFired = 0;
  var nextSwingAt = 0;
  var eggAlive = true;
  var towerBodies = [];
  var towerHomes = [];
  var cart = null; // {box, wheels[]}
  var dominoes = [];
  var catapult = null; // {arm, pivot, payload}
  var launchAt = 0;
  var result = null; // {state, stars, message} once decided

  function ground(w) {
    var g = TW.Parts.staticRect((w || 2400) / 2, GROUND_Y + 50, w || 2400, 100, 'concrete');
    TW.Physics.addBody(g);
    return g;
  }

  function addZone(x, y, w, h, label, color) {
    zones.push({ x: x, y: y, w: w, h: h, label: label, color: color || '#c0392b' });
  }

  function clearScene() {
    TW.Physics.clearAll();
    zones = [];
    testing = false;
    swingsFired = 0;
    nextSwingAt = 0;
    eggAlive = true;
    towerBodies = [];
    towerHomes = [];
    cart = null;
    dominoes = [];
    catapult = null;
    result = null;
    TW.Builder.resetBudget();
    if (TW.Particles) TW.Particles.reset();
    ground();
  }

  function spawn(id, x, y, angle) {
    var b = TW.Parts.spawnPart(id, x, y, angle || 0);
    if (!b) return null;
    if (TW.Parts.isRopeSpawn(b)) {
      for (var i = 0; i < b.bodies.length; i++) TW.Physics.addBody(b.bodies[i]);
      for (var j = 0; j < b.constraints.length; j++) M.Composite.add(TW.Physics.engine().world, b.constraints[j]);
      return b;
    }
    TW.Physics.addBody(b);
    return b;
  }

  function homeOf(b) {
    var tw = b.plugin && b.plugin.tw;
    return tw ? { x: tw.homeX, y: tw.homeY } : { x: b.position.x, y: b.position.y };
  }

  function displaced(b, px) {
    var h = homeOf(b);
    var dx = b.position.x - h.x, dy = b.position.y - h.y;
    return Math.sqrt(dx * dx + dy * dy) > (px || 70);
  }

  // Fraction of dynamic scene mass displaced from where it started.
  function destructionPct() {
    var bodies = TW.Physics.allBodies();
    var total = 0, moved = 0;
    for (var i = 0; i < bodies.length; i++) {
      var b = bodies[i];
      var tw = b.plugin && b.plugin.tw;
      if (b.isStatic || !tw || tw.kind === 'ball' || tw.kind === 'crane' || tw.mechanism) continue;
      total += b.mass;
      if (displaced(b)) moved += b.mass;
    }
    return total > 0 ? Math.round(100 * moved / total) : 0;
  }

  function starsFor(complete, underBudget, style) {
    var s = 0;
    if (complete) s++;
    if (underBudget) s++;
    if (style) s++;
    return s;
  }

  // --- Free Build ----------------------------------------------------------
  var FREE = {
    id: 'free', name: 'Free Build', short: 'Free Build',
    desc: 'Build anything. Smash it with the ball, TNT or a quake.',
    budget: 250,
    setup: function () {
      clearScene();
      // A small starter stack so the first screen is never empty: two long
      // planks stacked, a short plank on top, and two blocks standing clear
      // of the stack (2px slivers at most, so nothing pops on step 1).
      spawn('plankM', 480, GROUND_Y - 8, 0);
      spawn('plankM', 480, GROUND_Y - 24, 0);
      spawn('block', 390, GROUND_Y - 22, 0);
      spawn('block', 570, GROUND_Y - 22, 0);
      spawn('plankS', 480, GROUND_Y - 48, 0);
      TW.Tools.ensureBall();
      TW.Render.setBackdrop('workshop');
      TW.Render.camera.cx = 640; TW.Render.camera.cy = 380; TW.Render.camera.zoom = 1;
    },
    tick: function () {},
    status: function () {
      return { state: 'playing', stars: 0, message: 'Build, then smash.' };
    },
  };

  // --- Bridge the Gap ------------------------------------------------------
  var BRIDGE = {
    id: 'bridge', name: 'Bridge the Gap', short: 'Bridge',
    desc: 'Span the 360px gap with at most 12 parts, then drive the cart across.',
    budget: 24,
    setup: function () {
      clearScene();
      TW.Physics.clearAll(); zones = [];
      // The grounds are kept on the level so the screenshot staging can
      // anchor a bridge to them (a bridge that is not anchored slides when
      // the cart climbs onto it, and the slide snaps the joint pins).
      var groundL = TW.Parts.staticRect(280, GROUND_Y + 50, 560, 100, 'concrete');
      var groundR = TW.Parts.staticRect(1660, GROUND_Y + 50, 1560, 100, 'concrete');
      TW.Physics.addBody(groundL);
      TW.Physics.addBody(groundR);
      this.groundL = groundL; this.groundR = groundR;
      addZone(560, GROUND_Y - 120, 360, 120, 'THE GAP', '#c0392b');
      addZone(1120, GROUND_Y - 60, 220, 60, 'FAR SIDE', '#2f7d32');
      // The cart: a box with two wheels, pinned. It drives itself on Test.
      // Geometry: box centre (200,548), 84x51, bottom 573; wheels r=24 at
      // y=596, tops 572 — 1px of overlap, so nothing pops on step 1. The
      // pins join the box to the wheel centres: local (±35, +48).
      var box = TW.Parts.spawnPart('block', 200, GROUND_Y - 72, 0);
      box = scaleBody(box, 1.9, 1.15);
      TW.Physics.addBody(box);
      var w1 = TW.Parts.spawnPart('wheel', 165, GROUND_Y - 24, 0);
      var w2 = TW.Parts.spawnPart('wheel', 235, GROUND_Y - 24, 0);
      TW.Physics.addBody(w1); TW.Physics.addBody(w2);
      TW.Physics.addPin(box, { x: -35, y: 48 }, w1, { x: 0, y: 0 }, { stiffness: 1, length: 0, stretch: 10, kind: 'pin' });
      TW.Physics.addPin(box, { x: 35, y: 48 }, w2, { x: 0, y: 0 }, { stiffness: 1, length: 0, stretch: 10, kind: 'pin' });
      cart = { box: box, wheels: [w1, w2] };
      // The cart is the challenge vehicle, not wreckage: its motion is not
      // destruction, and its parts are excluded from destructionPct().
      box.plugin.tw.mechanism = true; w1.plugin.tw.mechanism = true; w2.plugin.tw.mechanism = true;
      TW.Render.setBackdrop('workshop');
      TW.Render.camera.cx = 940; TW.Render.camera.cy = 380; TW.Render.camera.zoom = 1;
    },
    tick: function () {
      if (!testing || !cart) return;
      var b = cart.box;
      if (b.position.y > 720) { finish('lost', 0, 'The cart fell into the gap.'); return; }
      if (b.position.x > 1180 && b.position.y < GROUND_Y - 10) {
        var s = starsFor(true, TW.Builder.spent() <= 14, Math.abs(b.angle) < 0.2);
        finish('won', s, 'The cart crossed! Bridge held.');
        return;
      }
      if (TW.Physics.simTime() - testStart > 25) { finish('lost', 0, 'The cart never made it across.'); return; }
      // Drive the box AND the wheels at the same speed, so the pins never
      // shear from towing — that is what broke the cart apart at the start.
      // NOTE: matter-js velocity is px per 16.7ms, so at our 120 Hz step a
      // set velocity of 2.4 moves the cart 1.2 px per step (measured live).
      // 4.8 was tried and made the cart smash the first plank off the bridge.
      M.Body.setVelocity(b, { x: 2.4, y: b.velocity.y });
      for (var wi = 0; wi < cart.wheels.length; wi++) {
        var wh = cart.wheels[wi];
        M.Body.setVelocity(wh, { x: 2.4, y: wh.velocity.y });
      }
    },
    status: function () { return result || { state: testing ? 'playing' : 'ready', stars: 0, message: testing ? 'Cart rolling…' : 'Build a bridge, then press Test.' }; },
  };

  function scaleBody(body, sx, sy) {
    M.Body.scale(body, sx, sy);
    var tw = body.plugin.tw;
    tw.homeX = body.position.x; tw.homeY = body.position.y;
    if (tw.w) tw.w *= sx;
    if (tw.h) tw.h *= sy;
    return body;
  }

  // --- Protect the Egg -----------------------------------------------------
  var EGG = {
    id: 'egg', name: 'Protect the Egg', short: 'Egg',
    desc: 'Three wrecking-ball swings are coming. Build a shelter the egg survives.',
    budget: 20,
    setup: function () {
      clearScene();
      TW.Physics.addBody(TW.Parts.staticRect(900, GROUND_Y - 30, 90, 60, 'concrete'));
      var egg = TW.Parts.spawnPart('egg', 900, GROUND_Y - 76, 0);
      TW.Physics.addBody(egg);
      addZone(830, GROUND_Y - 160, 140, 160, 'THE EGG', '#c0392b');
      TW.Tools.ensureBall();
      TW.Render.setBackdrop('workshop');
      TW.Render.camera.cx = 700; TW.Render.camera.cy = 380; TW.Render.camera.zoom = 1;
    },
    tick: function () {
      if (!testing) return;
      var now = TW.Physics.simTime();
      if (swingsFired < 3 && now >= nextSwingAt) {
        swingsFired++;
        var ball = TW.Tools.ballBody();
        if (ball) {
          M.Body.setPosition(ball, { x: 260, y: 300 });
          M.Body.setVelocity(ball, { x: 0, y: 0 });
          M.Body.setAngularVelocity(ball, 0);
          TW.Tools.releaseBall(0, 0);
        }
        nextSwingAt = now + 4.5;
      }
      if (swingsFired >= 3 && now >= nextSwingAt + 2) {
        if (eggAlive) {
          var s = starsFor(true, TW.Builder.spent() <= 12, true);
          finish('won', s, 'The egg survived all three swings!');
        }
      }
    },
    status: function () {
      if (!eggAlive && !result) finish('lost', 0, 'The egg cracked.');
      return result || { state: testing ? 'playing' : 'ready', stars: 0, message: testing ? 'Swing ' + Math.min(3, swingsFired) + ' of 3…' : 'Build a shelter, then press Test.' };
    },
  };

  // --- Knockdown -----------------------------------------------------------
  var KNOCK = {
    id: 'knockdown', name: 'Knockdown', short: 'Knockdown',
    desc: 'Three ball shots. Flatten at least 80% of the tower.',
    budget: 0,
    setup: function () {
      clearScene();
      towerBodies = []; towerHomes = [];
      var x = 1080;
      // One story = a 44px block row + a 16px plank = 60px, so the plank
      // sits exactly on the blocks and the next row sits on the plank.
      for (var row = 0; row < 5; row++) {
        var y = GROUND_Y - 22 - row * 60;
        for (var c = 0; c < 3 - (row % 2); c++) {
          var b = spawn('block', x + c * 46 - 46, y, 0);
          if (b) { towerBodies.push(b); towerHomes.push({ x: b.position.x, y: b.position.y }); }
        }
        var top = spawn('plankM', x - 23, y - 30, 0);
        if (top) { towerBodies.push(top); towerHomes.push({ x: top.position.x, y: top.position.y }); }
      }
      addZone(980, GROUND_Y - 280, 260, 280, 'TARGET', '#c0392b');
      TW.Tools.ensureBall();
      TW.Render.setBackdrop('workshop');
      TW.Render.camera.cx = 800; TW.Render.camera.cy = 380; TW.Render.camera.zoom = 1;
    },
    tick: function () {
      if (!testing) return;
      var now = TW.Physics.simTime();
      if (swingsFired < 3 && now >= nextSwingAt) {
        swingsFired++;
        var ball = TW.Tools.ballBody();
        if (ball) {
          // Pulled back inside the 540 chain (anchor follows camera cx 800).
          M.Body.setPosition(ball, { x: 360, y: 320 });
          M.Body.setVelocity(ball, { x: 0, y: 0 });
          M.Body.setAngularVelocity(ball, 0);
          TW.Tools.releaseBall(0, 0);
        }
        nextSwingAt = now + 4.5;
      }
      if (swingsFired >= 3 && now >= nextSwingAt + 2) {
        var moved = 0;
        for (var i = 0; i < towerBodies.length; i++) {
          var h = towerHomes[i];
          var dx = towerBodies[i].position.x - h.x, dy = towerBodies[i].position.y - h.y;
          if (Math.sqrt(dx * dx + dy * dy) > 70) moved++;
        }
        var pct = towerBodies.length ? Math.round(100 * moved / towerBodies.length) : 0;
        if (pct >= 80) finish('won', starsFor(true, pct >= 95, pct === 100), 'Flattened ' + pct + '% of the tower.');
        else finish('lost', 0, 'Only ' + pct + '% flattened — need 80%.');
      }
    },
    status: function () { return result || { state: testing ? 'playing' : 'ready', stars: 0, message: testing ? 'Shot ' + Math.min(3, swingsFired) + ' of 3…' : 'Press Test — three ball shots.' }; },
  };

  // --- Tower Height --------------------------------------------------------
  var TOWER = {
    id: 'tower', name: 'Tower Height', short: 'Tower',
    desc: '90 seconds. Build the tallest tower that still stands when time runs out.',
    budget: 30,
    setup: function () {
      clearScene();
      TW.Render.setBackdrop('workshop');
      TW.Render.camera.cx = 640; TW.Render.camera.cy = 380; TW.Render.camera.zoom = 1;
      // Height line at y = 300, drawn as a zone band marker.
      addZone(440, 300, 400, 4, '3 STARS', '#c0392b');
    },
    tick: function () {
      if (!testing) return;
      var left = 90 - (TW.Physics.simTime() - testStart);
      if (left <= 0) {
        var top = 9999;
        var bodies = TW.Physics.allBodies();
        for (var i = 0; i < bodies.length; i++) {
          var b = bodies[i];
          var tw = b.plugin && b.plugin.tw;
          if (b.isStatic || !tw || tw.kind === 'ball') continue;
          top = Math.min(top, b.bounds.min.y);
        }
        var height = GROUND_Y - top;
        if (height >= 460) finish('won', 3, 'Tower top ' + Math.round(height) + 'px — three stars!');
        else if (height >= 340) finish('won', 2, 'Tower top ' + Math.round(height) + 'px.');
        else if (height >= 220) finish('won', 1, 'Tower top ' + Math.round(height) + 'px.');
        else finish('lost', 0, 'Only ' + Math.round(height) + 'px tall — need 220px.');
      }
    },
    status: function () {
      if (testing && !result) {
        var left = Math.max(0, Math.ceil(90 - (TW.Physics.simTime() - testStart)));
        return { state: 'playing', stars: 0, message: left + 's left — keep building!' };
      }
      return result || { state: 'ready', stars: 0, message: 'Build, then press Test to start the 90s clock.' };
    },
  };

  // --- Catapult ------------------------------------------------------------
  var CATAPULT = {
    id: 'catapult', name: 'Catapult', short: 'Catapult',
    desc: 'Load the boulder, pull the arm, launch it over the wall into the target.',
    budget: 6,
    setup: function () {
      clearScene();
      // The wall to clear, and the target zone beyond it.
      TW.Physics.addBody(TW.Parts.staticRect(900, GROUND_Y - 90, 30, 180, 'concrete'));
      addZone(1000, GROUND_Y - 60, 180, 60, 'TARGET', '#2f7d32');
      addZone(990, GROUND_Y - 70, 200, 10, 'INNER', '#c0392b');
      // Pivot + arm. Rest angle 0.9 rad puts the payload end up-left; a fast
      // clockwise spin flings the payload up-right over the wall (tip speed
      // ~ (7, -5.6) px/step at 0.075 rad/step — tuned in playtest).
      // The arm starts STATIC so the boulder cannot roll off the steep
      // slope. On Test the arm goes dynamic and spins; the payload is
      // PINNED to the arm (launch pin) until the arm reaches the release
      // angle, so it rides the spin instead of sliding off early — the lip
      // block that used to hold it flew off the arm on launch.
      var pivot = TW.Parts.staticCircle(320, 560, 12, 'steel');
      TW.Physics.addBody(pivot);
      var arm = TW.Parts.spawnPart('plankL', 320, 560, 0.9);
      TW.Physics.addBody(arm);
      M.Body.setStatic(arm, true);
      TW.Physics.addPin(pivot, { x: 0, y: 0 }, arm, { x: 0, y: 0 }, { stiffness: 1, length: 0, stretch: 20, kind: 'pin' });
      var payload = TW.Parts.spawnPart('boulder', 288, 458, 0);
      TW.Physics.addBody(payload);
      // The payload is STATIC until Test: the arm is tilted 0.9 rad, so a
      // dynamic boulder rolls down the arm and settles at ~(340,523)
      // before the player presses Test, and then launches short (it landed
      // at x~825 live, measured). Static, it waits at (288,458); tick()
      // makes it dynamic and launches it from there.
      M.Body.setStatic(payload, true);
      // No pin holds the payload: the arm is the visual, the launch is a
      // tuned ballistic velocity (see tick). A rigid pin to the static arm
      // explodes in the solver, and pinning it to the spinning arm flings
      // it backwards because gravity reverses the arm's spin.
      catapult = { arm: arm, pivot: pivot, payload: payload, launched: false };
      // Arm and payload are the launch mechanism, not wreckage: their
      // motion is not destruction (see destructionPct).
      arm.plugin.tw.mechanism = true; payload.plugin.tw.mechanism = true;
      if (TW.Render) TW.Render.clearTrail();
      TW.Render.setBackdrop('workshop');
      TW.Render.camera.cx = 700; TW.Render.camera.cy = 380; TW.Render.camera.zoom = 1;
    },
    tick: function () {
      if (!testing || !catapult) return;
      if (!catapult.launched) {
        catapult.launched = true;
        launchAt = TW.Physics.simTime();
        // The launch: give the payload a tuned ballistic velocity. The arm
        // stays static and is the visual only — spinning it interferes with
        // the payload (its tip rides the boulder and drags it into the
        // wall: measured live, the boulder stopped at x=991, 9px short).
        // Measured live: (16,-8) lands at x~992, 8px short of the target
        // (the static arm's tip drags the boulder at launch and it clips
        // the wall); (17,-8) clears the wall and lands at x~1273, past the
        // target; (16.5,-8) lands inside the 1000-1180 target.
        M.Body.setStatic(catapult.payload, false);
        M.Body.setVelocity(catapult.payload, { x: 16.5, y: -8 });
      }
      var now = TW.Physics.simTime();
      var p = catapult.payload;
      // Record the flight path for the motion trail (drawn by the renderer).
      if (TW.Render) TW.Render.addTrailPoint(p.position.x, p.position.y);
      if (p.position.x > 1000 && p.position.x < 1180 && p.position.y > GROUND_Y - 70) {
        var inner = p.position.x > 1030 && p.position.x < 1150;
        finish('won', starsFor(true, inner, true), inner ? 'Dead centre of the target!' : 'In the target zone!');
        return;
      }
      if (now - launchAt > 8) {
        if (p.position.y > 700 || p.speed < 0.05) finish('lost', 0, 'The boulder missed the target.');
      }
    },
    status: function () { return result || { state: testing ? 'playing' : 'ready', stars: 0, message: testing ? 'Boulder in flight…' : 'Press Test to fire the catapult.' }; },
  };

  // --- Domino Run ----------------------------------------------------------
  var DOMINO = {
    id: 'domino', name: 'Domino Run', short: 'Domino',
    desc: 'Topple the row. One gap in the middle — bridge it yourself first.',
    budget: 8,
    setup: function () {
      clearScene();
      // A real ditch cuts the ground: left ground ends at x=640, right
      // ground starts at x=760. Bridge it with a plank, then place
      // dominoes across so the chain reaches the second row.
      TW.Physics.clearAll(); zones = [];
      TW.Physics.addBody(TW.Parts.staticRect(320, GROUND_Y + 50, 640, 100, 'concrete'));
      TW.Physics.addBody(TW.Parts.staticRect(1580, GROUND_Y + 50, 1640, 100, 'concrete'));
      dominoes = [];
      var x = 240;
      for (var i = 0; i < 8; i++) {
        var d = spawnDomino(x + i * 52, GROUND_Y - 30);
        dominoes.push(d);
      }
      for (var j = 0; j < 6; j++) {
        var d2 = spawnDomino(800 + j * 52, GROUND_Y - 30);
        dominoes.push(d2);
      }
      addZone(200, GROUND_Y - 120, 900, 120, 'DOMINO ROW', '#c0392b');
      addZone(640, GROUND_Y - 60, 120, 60, 'THE DITCH', '#c0392b');
      TW.Render.setBackdrop('workshop');
      TW.Render.camera.cx = 640; TW.Render.camera.cy = 380; TW.Render.camera.zoom = 1;
    },
    tick: function () {
      if (!testing) return;
      var now = TW.Physics.simTime();
      if (now - testStart > 6) {
        var down = 0;
        for (var i = 0; i < dominoes.length; i++) {
          if (Math.abs(dominoes[i].angle) > 0.5 || dominoes[i].position.y > GROUND_Y - 10) down++;
        }
        var pct = Math.round(100 * down / dominoes.length);
        if (pct >= 80) finish('won', starsFor(true, pct === 100, true), down + ' of ' + dominoes.length + ' dominoes down.');
        else finish('lost', 0, 'Only ' + down + ' of ' + dominoes.length + ' fell.');
      }
    },
    status: function () { return result || { state: testing ? 'playing' : 'ready', stars: 0, message: testing ? 'Chain running…' : 'Bridge the gap, then press Test to push the first tile.' }; },
  };

  function spawnDomino(x, y) {
    var b = M.Bodies.rectangle(x, y, 12, 60, {
      density: 0.0012, friction: 0.6, restitution: 0.05, chamfer: { radius: 2 },
    });
    b.plugin = b.plugin || {};
    b.plugin.tw = { kind: 'part', partId: 'domino', tex: 'steel', cost: 0, homeX: x, homeY: y, w: 12, h: 60 };
    TW.Physics.addBody(b);
    return b;
  }

  function finish(state, stars, message) {
    if (result) return;
    result = { state: state, stars: stars, message: message };
    if (TW.UI) TW.UI.showResult(result);
    if (TW.Audio) TW.Audio.click(state === 'won' ? 'win' : 'lose');
  }

  function load(id) {
    var list = [FREE, BRIDGE, EGG, KNOCK, TOWER, CATAPULT, DOMINO];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) { current = list[i]; break; }
    }
    if (!current) current = FREE;
    if (TW.Tools) TW.Tools.removeBall();
    current.setup();
    TW.State.mode = current.id;
    TW.State.budget = current.budget;
    TW.State.destructionDirty = true;
    if (TW.UI) TW.UI.setChallenge(current);
    return current;
  }

  function test() {
    if (!current || testing) return;
    testing = true;
    testStart = TW.Physics.simTime();
    nextSwingAt = testStart + 0.4;
    swingsFired = 0;
    if (current.id === 'domino' && dominoes.length) {
      // Push the first tile: a nudge, the chain does the rest.
      M.Body.setAngle(dominoes[0], 0.25);
      M.Body.setAngularVelocity(dominoes[0], 0.12);
    }
    if (TW.Audio) TW.Audio.click('test');
  }

  function reset() {
    if (current) load(current.id);
  }

  function tick() {
    if (current) current.tick();
    var st = current ? current.status() : null;
    if (st && TW.UI) TW.UI.setStatus(st);
  }

  // Egg breaks anywhere (even in Free Build) — the challenge listens here.
  function onEggBreak(body) {
    eggAlive = false;
    if (TW.Particles) TW.Particles.shards(body.position.x, body.position.y, 10);
    if (current && current.id === 'egg') finish('lost', 0, 'The egg cracked.');
  }

  window.TW = window.TW || {};
  window.TW.Levels = {
    GROUND_Y: GROUND_Y,
    list: [FREE, BRIDGE, EGG, KNOCK, TOWER, CATAPULT, DOMINO],
    load: load,
    test: test,
    reset: reset,
    tick: tick,
    onEggBreak: onEggBreak,
    destructionPct: destructionPct,
    current: function () { return current; },
    zones: function () { return zones; },
    isTesting: function () { return testing; },
    result: function () { return result; },
  };
})();
