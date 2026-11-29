// TUMBLEWORKS — builder.js
// Placement: ghost preview, grid snap, rotate, budget, undo. The pin tool
// welds two overlapping parts with a breakable pin; the eraser removes one.
(function () {
  'use strict';

  var M = window.Matter;
  var GRID = 20;
  var undoStack = []; // {bodies:[], constraints:[]} newest last
  var spent = 0; // budget spent in the current scene

  function resetBudget() {
    spent = 0;
    undoStack = [];
  }

  function budget() {
    return TW.State ? TW.State.budget : 250;
  }

  function canAfford(cost) {
    return spent + cost <= budget();
  }

  function snap(v) {
    return Math.round(v / GRID) * GRID;
  }

  function placePart(id, wx, wy, angle) {
    var def = TW.Parts.CATALOG[id];
    if (!def) return null;
    if (!canAfford(def.cost)) {
      if (TW.Audio) TW.Audio.click('deny');
      if (TW.UI) TW.UI.flashBudget();
      return null;
    }
    var x = TW.State.snap ? snap(wx) : wx;
    var y = TW.State.snap ? snap(wy) : wy;
    var spawned = TW.Parts.spawnPart(id, x, y, angle || TW.State.angle);
    if (!spawned) return null;
    var bodies = [], cons = [];
    if (TW.Parts.isRopeSpawn(spawned)) {
      bodies = spawned.bodies; cons = spawned.constraints;
    } else {
      bodies = [spawned];
    }
    for (var i = 0; i < bodies.length; i++) TW.Physics.addBody(bodies[i]);
    for (var j = 0; j < cons.length; j++) {
      TW.Physics.world();
      M.Composite.add(TW.Physics.engine().world, cons[j]);
    }
    spent += def.cost;
    undoStack.push({ bodies: bodies, constraints: cons });
    if (TW.Audio) TW.Audio.click('place');
    return spawned;
  }

  function undo() {
    var last = undoStack.pop();
    if (!last) return false;
    for (var i = 0; i < last.bodies.length; i++) {
      var b = last.bodies[i];
      var tw = b.plugin && b.plugin.tw;
      // An erased part was already refunded — undo must not refund twice.
      if (tw && tw.cost && !tw.removed) spent -= tw.cost;
      TW.Physics.removeBody(b);
    }
    if (TW.Audio) TW.Audio.click('undo');
    return true;
  }

  function eraseAt(wx, wy) {
    var bodies = TW.Physics.allBodies();
    var found = M.Query.point(bodies, { x: wx, y: wy });
    for (var i = found.length - 1; i >= 0; i--) {
      var b = found[i];
      var tw = b.plugin && b.plugin.tw;
      if (!tw || tw.kind === 'static') continue;
      if (tw.kind === 'ball' || tw.kind === 'crane') continue;
      if (tw.cost) spent -= tw.cost;
      tw.removed = true;
      TW.Particles.splinters(b.position.x, b.position.y, 5);
      TW.Physics.removeBody(b);
      if (TW.Audio) TW.Audio.click('erase');
      return true;
    }
    return false;
  }

  // Pin tool: click two overlapping parts to weld them at the click point.
  // The pin snaps when stretched — that is what makes bridges fail honestly.
  var pinFirst = null; // {body, point}
  function pinClick(wx, wy) {
    var bodies = TW.Physics.allBodies();
    var found = M.Query.point(bodies, { x: wx, y: wy });
    var target = null;
    for (var i = 0; i < found.length; i++) {
      var tw = found[i].plugin && found[i].plugin.tw;
      if (tw && tw.kind !== 'static' && tw.kind !== 'ball' && tw.kind !== 'crane') { target = found[i]; break; }
    }
    if (!target) { pinFirst = null; return false; }
    if (!pinFirst) {
      pinFirst = { body: target, point: { x: wx, y: wy } };
      if (TW.UI) TW.UI.setHint('Pin: klik bagian kedua untuk menyambung.');
      return true;
    }
    if (pinFirst.body === target) { pinFirst = null; return false; }
    var localA = toLocal(pinFirst.body, pinFirst.point);
    var localB = toLocal(target, { x: wx, y: wy });
    TW.Physics.addPin(pinFirst.body, localA, target, localB, { stiffness: 1, length: 0, stretch: 7, kind: 'pin' });
    TW.Particles.sparks(wx, wy, 5);
    if (TW.Audio) TW.Audio.click('pin');
    if (TW.UI) TW.UI.setHint('Tersambung. Pin putus kalau terlalu tertarik.');
    pinFirst = null;
    return true;
  }

  function toLocal(body, worldPoint) {
    var dx = worldPoint.x - body.position.x;
    var dy = worldPoint.y - body.position.y;
    var cos = Math.cos(-body.angle), sin = Math.sin(-body.angle);
    return { x: dx * cos - dy * sin, y: dx * sin + dy * cos };
  }

  function cancelPin() { pinFirst = null; }

  // Ghost preview for the current part at the cursor (world coords).
  function updateGhost(wx, wy) {
    var tool = TW.State.tool;
    if (tool !== 'build') { TW.Render.setGhost(null); return; }
    var id = TW.State.selectedPart;
    var def = TW.Parts.CATALOG[id];
    if (!def) { TW.Render.setGhost(null); return; }
    var x = TW.State.snap ? snap(wx) : wx;
    var y = TW.State.snap ? snap(wy) : wy;
    TW.Render.setGhost({ x: x, y: y, angle: TW.State.angle, def: def, valid: canAfford(def.cost) });
  }

  window.TW = window.TW || {};
  window.TW.Builder = {
    placePart: placePart,
    undo: undo,
    eraseAt: eraseAt,
    pinClick: pinClick,
    cancelPin: cancelPin,
    updateGhost: updateGhost,
    resetBudget: resetBudget,
    spent: function () { return spent; },
  };
})();
