// TUMBLEWORKS — render.js
// Procedural textures, the pan/zoom camera, body drawing, trauma-based
// screenshake (trauma^2, summed sines, real-time decay) and blast flashes.
// Juice moves the camera only — never the sim (see game-feel skill).
(function () {
  'use strict';

  var W = 1280, H = 720;
  var textures = {};
  var trauma = 0;
  var flashA = 0;
  var blasts = []; // {x, y, t} expanding shockwave rings
  var trail = []; // {x, y} recent positions of the catapult payload (motion trail)
  var ghost = null; // {x, y, angle, def, valid} set by the builder
  var shakeT = 0;
  // Backdrop: 'workshop' is the light warm default; 'dark' is the reference
  // look — near-black with ONE warm light (dust/spark glow) at a focal point.
  var backdrop = 'workshop';
  var glow = null; // {x, y} world coords of the warm light source

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeTex(size, drawFn, seed) {
    var c = document.createElement('canvas');
    c.width = size; c.height = size;
    var g = c.getContext('2d');
    drawFn(g, size, mulberry32(seed));
    return c;
  }

  function buildTextures() {
    textures.wood = makeTex(128, function (g, s, rnd) {
      g.fillStyle = '#c89b5a'; g.fillRect(0, 0, s, s);
      for (var i = 0; i < 26; i++) {
        g.strokeStyle = 'rgba(120,78,30,' + (0.12 + rnd() * 0.22) + ')';
        g.lineWidth = 1 + rnd() * 1.6;
        var y = rnd() * s;
        g.beginPath();
        g.moveTo(0, y);
        g.bezierCurveTo(s * 0.3, y + (rnd() - 0.5) * 8, s * 0.7, y + (rnd() - 0.5) * 8, s, y + (rnd() - 0.5) * 5);
        g.stroke();
      }
      g.fillStyle = 'rgba(90,58,22,0.5)';
      g.fillRect(0, 0, s, 3); g.fillRect(0, s - 3, s, 3);
      for (var k = 0; k < 5; k++) {
        g.beginPath(); g.arc(rnd() * s, rnd() * s, 2 + rnd() * 3, 0, Math.PI * 2);
        g.fillStyle = 'rgba(96,62,24,0.35)'; g.fill();
      }
    }, 11);
    textures.steel = makeTex(128, function (g, s, rnd) {
      g.fillStyle = '#8f959c'; g.fillRect(0, 0, s, s);
      for (var i = 0; i < 40; i++) {
        g.fillStyle = 'rgba(255,255,255,' + (rnd() * 0.08) + ')';
        g.fillRect(rnd() * s, rnd() * s, 2, 2);
      }
      g.strokeStyle = 'rgba(60,64,70,0.55)'; g.lineWidth = 2;
      g.strokeRect(4, 4, s - 8, s - 8);
      var riv = function (x, y) {
        g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2);
        g.fillStyle = '#6d7278'; g.fill();
        g.beginPath(); g.arc(x - 1, y - 1, 2, 0, Math.PI * 2);
        g.fillStyle = 'rgba(255,255,255,0.5)'; g.fill();
      };
      riv(14, 14); riv(s - 14, 14); riv(14, s - 14); riv(s - 14, s - 14);
    }, 23);
    textures.concrete = makeTex(128, function (g, s, rnd) {
      g.fillStyle = '#9aa0a3'; g.fillRect(0, 0, s, s);
      for (var i = 0; i < 220; i++) {
        var v = 130 + Math.floor(rnd() * 60);
        g.fillStyle = 'rgba(' + v + ',' + v + ',' + (v - 4) + ',' + (0.25 + rnd() * 0.3) + ')';
        g.fillRect(rnd() * s, rnd() * s, 1.5 + rnd() * 2, 1.5 + rnd() * 2);
      }
      g.strokeStyle = 'rgba(70,74,78,0.35)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(rnd() * s, 0); g.lineTo(rnd() * s, s); g.stroke();
    }, 37);
    textures.rope = makeTex(64, function (g, s, rnd) {
      g.fillStyle = '#b59a6a'; g.fillRect(0, 0, s, s);
      g.strokeStyle = 'rgba(90,66,30,0.6)'; g.lineWidth = 2;
      for (var x = -s; x < s * 2; x += 10) {
        g.beginPath(); g.moveTo(x, 0); g.lineTo(x + s, s); g.stroke();
      }
    }, 51);
    textures.tnt = makeTex(64, function (g, s, rnd) {
      g.fillStyle = '#c0392b'; g.fillRect(0, 0, s, s);
      g.fillStyle = '#f5f0e6'; g.fillRect(0, s * 0.32, s, s * 0.36);
      g.fillStyle = '#1c1c1c';
      g.font = 'bold 20px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('TNT', s / 2, s / 2 + 1);
      g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 2; g.strokeRect(2, 2, s - 4, s - 4);
    }, 67);
    textures.barrel = makeTex(64, function (g, s, rnd) {
      g.fillStyle = '#a34d1f'; g.fillRect(0, 0, s, s);
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.fillRect(0, 8, s, 4); g.fillRect(0, s - 12, s, 4);
      g.fillStyle = '#e8b13c';
      g.font = 'bold 15px sans-serif'; g.textAlign = 'center';
      g.fillText('OIL', s / 2, s / 2 + 5);
    }, 71);
    textures.rock = makeTex(128, function (g, s, rnd) {
      g.fillStyle = '#7d838a'; g.fillRect(0, 0, s, s);
      for (var i = 0; i < 10; i++) {
        g.beginPath();
        var cx = rnd() * s, cy = rnd() * s, r = 8 + rnd() * 22;
        g.moveTo(cx + r, cy);
        for (var a = 0; a <= Math.PI * 2 + 0.1; a += 0.9) {
          g.lineTo(cx + Math.cos(a) * r * (0.7 + rnd() * 0.5), cy + Math.sin(a) * r * (0.7 + rnd() * 0.5));
        }
        g.fillStyle = 'rgba(' + (90 + Math.floor(rnd() * 40)) + ',' + (95 + Math.floor(rnd() * 40)) + ',' + (100 + Math.floor(rnd() * 40)) + ',0.5)';
        g.fill();
      }
    }, 83);
    textures.wheel = makeTex(64, function (g, s, rnd) {
      g.fillStyle = '#3a3a3f'; g.fillRect(0, 0, s, s);
      g.beginPath(); g.arc(s / 2, s / 2, s * 0.42, 0, Math.PI * 2);
      g.fillStyle = '#242428'; g.fill();
      g.beginPath(); g.arc(s / 2, s / 2, s * 0.16, 0, Math.PI * 2);
      g.fillStyle = '#8f959c'; g.fill();
    }, 97);
    textures.egg = makeTex(64, function (g, s, rnd) {
      g.fillStyle = '#f7f2e6'; g.fillRect(0, 0, s, s);
      g.fillStyle = 'rgba(210,190,160,0.5)';
      g.beginPath(); g.arc(s * 0.35, s * 0.4, 6, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(s * 0.65, s * 0.62, 4, 0, Math.PI * 2); g.fill();
    }, 101);
  }

  // Camera: world point (cx, cy) sits at screen centre; zoom 0.5..2.
  var camera = { cx: 640, cy: 380, zoom: 1 };

  function worldToScreen(wx, wy) {
    return {
      x: (wx - camera.cx) * camera.zoom + W / 2,
      y: (wy - camera.cy) * camera.zoom + H / 2,
    };
  }

  function screenToWorld(sx, sy) {
    return {
      x: (sx - W / 2) / camera.zoom + camera.cx,
      y: (sy - H / 2) / camera.zoom + camera.cy,
    };
  }

  function clampCamera() {
    camera.zoom = Math.max(0.5, Math.min(2, camera.zoom));
    var hw = W / 2 / camera.zoom, hh = H / 2 / camera.zoom;
    camera.cx = Math.max(-400 + hw * 0.4, Math.min(2200 - hw * 0.4, camera.cx));
    camera.cy = Math.max(-200 + hh * 0.4, Math.min(900 - hh * 0.4, camera.cy));
  }

  function addTrauma(amount) {
    trauma = Math.max(0, Math.min(1, trauma + amount));
  }

  function addFlash(amount) {
    flashA = Math.max(0, Math.min(0.85, flashA + amount));
  }

  function addBlast(x, y) {
    blasts.push({ x: x, y: y, t: 0 });
    if (blasts.length > 8) blasts.shift();
  }

  function addTrailPoint(x, y) {
    trail.push({ x: x, y: y });
    if (trail.length > 48) trail.shift();
  }

  function clearTrail() { trail = []; }

  // dt is real seconds; shake decays in real time so it never freezes
  // off-centre during a hit-stop.
  function updateJuice(dt) {
    shakeT += dt * 30;
    trauma = Math.max(0, trauma - 1.2 * dt);
    flashA = Math.max(0, flashA - 2.2 * dt);
    for (var i = blasts.length - 1; i >= 0; i--) {
      blasts[i].t += dt;
      if (blasts[i].t > 0.6) blasts.splice(i, 1);
    }
  }

  function shakeOffset() {
    var s = trauma * trauma;
    return {
      x: 13 * s * Math.sin(shakeT * 1.7) + 6 * s * Math.sin(shakeT * 3.1),
      y: 9 * s * Math.sin(shakeT * 2.3) + 5 * s * Math.sin(shakeT * 2.9),
    };
  }

  function patternFor(tex) {
    return textures[tex] || textures.wood;
  }

  function drawBody(ctx, body) {
    var tw = body.plugin && body.plugin.tw;
    var tex = (tw && tw.tex) || 'wood';
    var kind = tw ? tw.kind : 'part';
    if (kind === 'static') {
      if (body.circleRadius) {
        // Static circles (the catapult pivot): draw a steel disc, not a box.
        ctx.fillStyle = '#6d7278';
        ctx.beginPath(); ctx.arc(body.position.x, body.position.y, body.circleRadius, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#3a3d41';
        ctx.beginPath(); ctx.arc(body.position.x, body.position.y, body.circleRadius * 0.4, 0, Math.PI * 2); ctx.fill();
        return;
      }
      // Ground and walls: flat concrete band with a darker top edge.
      var b = body.bounds;
      ctx.fillStyle = '#8d9094';
      ctx.fillRect(b.min.x, b.min.y, b.max.x - b.min.x, b.max.y - b.min.y);
      ctx.fillStyle = '#6e7276';
      ctx.fillRect(b.min.x, b.min.y, b.max.x - b.min.x, 6);
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.strokeRect(b.min.x, b.min.y, b.max.x - b.min.x, b.max.y - b.min.y);
      return;
    }
    ctx.save();
    ctx.translate(body.position.x, body.position.y);
    ctx.rotate(body.angle);
    // True size from the part record: bounds of a rotated rect are a blob.
    var w = (tw && tw.w) || (body.bounds.max.x - body.bounds.min.x);
    var h = (tw && tw.h) || (body.bounds.max.y - body.bounds.min.y);
    // Circles are drawn from their radius, not their (rotated) bounds.
    if (body.circleRadius) {
      var r = body.circleRadius;
      var pat = ctx.createPattern(patternFor(tex), 'repeat');
      ctx.fillStyle = pat;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
      if (tex === 'wheel') {
        ctx.strokeStyle = '#c8ccd2'; ctx.lineWidth = 3;
        for (var s = 0; s < 3; s++) {
          var a = s * Math.PI * 2 / 3;
          ctx.beginPath(); ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.85); ctx.stroke();
        }
        ctx.fillStyle = '#d7dade';
        ctx.beginPath(); ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2); ctx.fill();
      }
      if (kind === 'egg') {
        ctx.fillStyle = 'rgba(90,70,40,0.8)';
        ctx.beginPath(); ctx.arc(-r * 0.3, -r * 0.25, 1.6, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(r * 0.3, -r * 0.25, 1.6, 0, Math.PI * 2); ctx.fill();
      }
      if (kind === 'ball') {
        // Rim light so the rock ball reads on the dark backdrop.
        ctx.strokeStyle = 'rgba(255,214,140,0.9)';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(0, 0, r - 1.5, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = 'rgba(255,230,170,0.9)';
        ctx.beginPath(); ctx.arc(-r * 0.35, -r * 0.4, r * 0.16, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
      return;
    }
    // Rectangles: pattern fill + dark edge + a lighter top face for weight.
    var pat2 = ctx.createPattern(patternFor(tex), 'repeat');
    ctx.fillStyle = pat2;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(-w / 2, -h / 2, w, 3);
    ctx.strokeStyle = 'rgba(0,0,0,0.38)'; ctx.lineWidth = 1.6;
    ctx.strokeRect(-w / 2, -h / 2, w, h);
    if (tex === 'tnt') {
      ctx.fillStyle = '#1c1c1c';
      ctx.font = 'bold ' + Math.max(11, Math.min(18, h - 6)) + 'px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('TNT', 0, 1);
    }
    ctx.restore();
  }

  function drawPins(ctx, pins) {
    for (var i = 0; i < pins.length; i++) {
      var c = pins[i].c;
      if (!c.bodyA || !c.bodyB) continue;
      var pa = pinPoint(c, 'A'), pb = pinPoint(c, 'B');
      ctx.strokeStyle = pins[i].kind === 'rope' ? '#8a6f3f' : '#4a3220';
      ctx.lineWidth = pins[i].kind === 'rope' ? 2 : 3;
      ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
      ctx.fillStyle = '#2e2013';
      ctx.beginPath(); ctx.arc(pa.x, pa.y, 3, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(pb.x, pb.y, 3, 0, Math.PI * 2); ctx.fill();
    }
  }

  function pinPoint(c, side) {
    var body = side === 'A' ? c.bodyA : c.bodyB;
    var local = side === 'A' ? c.pointA : c.pointB;
    if (!body) return { x: local.x, y: local.y };
    var cos = Math.cos(body.angle), sin = Math.sin(body.angle);
    return {
      x: body.position.x + local.x * cos - local.y * sin,
      y: body.position.y + local.x * sin + local.y * cos,
    };
  }

  function drawGhost(ctx) {
    if (!ghost) return;
    var def = ghost.def;
    ctx.save();
    ctx.translate(ghost.x, ghost.y);
    ctx.rotate(ghost.angle);
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = ghost.valid ? '#7ec850' : '#e05252';
    var w = def.w || (def.r ? def.r * 2 : 40);
    var h = def.h || (def.r ? def.r * 2 : 40);
    if (def.shape === 'circle') {
      ctx.beginPath(); ctx.arc(0, 0, def.r, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillRect(-w / 2, -h / 2, w, h);
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = ghost.valid ? '#4d8a2f' : '#a02828';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    if (def.shape === 'circle') {
      ctx.beginPath(); ctx.arc(0, 0, def.r, 0, Math.PI * 2); ctx.stroke();
    } else {
      ctx.strokeRect(-w / 2, -h / 2, w, h);
    }
    ctx.restore();
  }

  function draw(ctx) {
    if (backdrop === 'dark') {
      // Near-black warm gradient; the single warm light comes later, as a
      // radial glow at the focal point (see the glow pass after the world).
      var dark = ctx.createLinearGradient(0, 0, 0, H);
      dark.addColorStop(0, '#171208');
      dark.addColorStop(0.6, '#1f170c');
      dark.addColorStop(1, '#2a1e10');
      ctx.fillStyle = dark;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(60, 120, 180, 10); ctx.fillRect(60, 200, 140, 10);
      ctx.fillRect(W - 260, 90, 200, 10); ctx.fillRect(W - 220, 170, 150, 10);
    } else {
      // Sky: warm workshop gradient, painted in screen space.
      var sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, '#e8d9b0');
      sky.addColorStop(0.55, '#d9c49a');
      sky.addColorStop(1, '#b89a68');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);
      // Faint workshop shelving silhouettes for depth.
      ctx.fillStyle = 'rgba(120,90,50,0.16)';
      ctx.fillRect(60, 120, 180, 10); ctx.fillRect(60, 200, 140, 10);
      ctx.fillRect(W - 260, 90, 200, 10); ctx.fillRect(W - 220, 170, 150, 10);
    }

    var sh = shakeOffset();
    ctx.save();
    ctx.translate(W / 2 + sh.x, H / 2 + sh.y);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.cx, -camera.cy);

    // Dotted build grid, subtle.
    ctx.fillStyle = 'rgba(90,66,30,0.18)';
    var gs = 80;
    var x0 = Math.floor((camera.cx - W / 2 / camera.zoom) / gs) * gs;
    var x1 = camera.cx + W / 2 / camera.zoom;
    var y0 = Math.floor((camera.cy - H / 2 / camera.zoom) / gs) * gs;
    var y1 = camera.cy + H / 2 / camera.zoom;
    for (var gx = x0; gx < x1; gx += gs) {
      for (var gy = y0; gy < y1; gy += gs) {
        ctx.fillRect(gx - 1, gy - 1, 2, 2);
      }
    }

    var bodies = window.TW.Physics.allBodies();
    for (var i = 0; i < bodies.length; i++) drawBody(ctx, bodies[i]);
    drawPins(ctx, window.TW.Physics.pins());
    // The wrecking ball's chain is a plain constraint, not a breakable pin,
    // so it needs its own line — otherwise the ball floats.
    if (window.TW.Tools) {
      var bb = window.TW.Tools.ballBody();
      var ba = window.TW.Tools.ballAnchor();
      if (bb && ba) {
        ctx.strokeStyle = '#2e2013';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(ba.x, ba.y); ctx.lineTo(bb.position.x, bb.position.y); ctx.stroke();
        ctx.fillStyle = '#4a3220';
        ctx.beginPath(); ctx.arc(ba.x, ba.y, 7, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#8f959c';
        ctx.beginPath(); ctx.arc(ba.x, ba.y, 3, 0, Math.PI * 2); ctx.fill();
      }
    }
    // Motion trail: a fading amber polyline behind the catapult payload.
    if (trail.length > 1) {
      ctx.save();
      ctx.lineCap = 'round';
      for (var ti = 1; ti < trail.length; ti++) {
        var ta = ti / trail.length;
        ctx.strokeStyle = 'rgba(210,130,40,' + (0.65 * ta).toFixed(3) + ')';
        ctx.lineWidth = 1 + 5 * ta;
        ctx.beginPath();
        ctx.moveTo(trail[ti - 1].x, trail[ti - 1].y);
        ctx.lineTo(trail[ti].x, trail[ti].y);
        ctx.stroke();
      }
      ctx.restore();
    }
    // Challenge zones: dashed outline + label, drawn under the particles.
    if (window.TW.Levels) {
      var zones = window.TW.Levels.zones();
      ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.font = 'bold 15px sans-serif';
      var labels = [];
      for (var z = 0; z < zones.length; z++) {
        var zn = zones[z];
        if (!zn.w || !zn.h) continue;
        ctx.save();
        ctx.strokeStyle = zn.color;
        ctx.globalAlpha = 0.75;
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.strokeRect(zn.x, zn.y, zn.w, zn.h);
        ctx.setLineDash([]);
        ctx.fillStyle = zn.color;
        ctx.globalAlpha = 0.12;
        ctx.fillRect(zn.x, zn.y, zn.w, zn.h);
        ctx.globalAlpha = 0.9;
        // Avoid printing one label on top of another: drop it below the rect.
        var lx = zn.x + zn.w / 2, ly = zn.y - 6;
        for (var li = 0; li < labels.length; li++) {
          if (Math.abs(labels[li].y - ly) < 20 && Math.abs(labels[li].x - lx) < 120) { ly = zn.y + zn.h + 18; break; }
        }
        labels.push({ x: lx, y: ly });
        ctx.fillText(zn.label, lx, ly);
        ctx.restore();
      }
    }
    if (window.TW.Particles) window.TW.Particles.draw(ctx);

    // Shockwave rings.
    for (var b = 0; b < blasts.length; b++) {
      var bl = blasts[b];
      var t = bl.t / 0.6;
      ctx.strokeStyle = 'rgba(255,220,140,' + (0.8 * (1 - t)) + ')';
      ctx.lineWidth = 10 * (1 - t) + 2;
      ctx.beginPath(); ctx.arc(bl.x, bl.y, 30 + t * 260, 0, Math.PI * 2); ctx.stroke();
    }
    drawGhost(ctx);
    ctx.restore();

    // The single warm light: a radial glow at the focal point, additive so
    // the dust and sparks read as the light source on a dark backdrop.
    if (backdrop === 'dark' && glow) {
      var gs = worldToScreen(glow.x, glow.y);
      var grad = ctx.createRadialGradient(gs.x, gs.y, 10, gs.x, gs.y, 460);
      grad.addColorStop(0, 'rgba(255,170,70,0.42)');
      grad.addColorStop(0.45, 'rgba(255,140,50,0.16)');
      grad.addColorStop(1, 'rgba(255,140,50,0)');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      // Vignette to keep the edges black and the action the only bright thing.
      var vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H * 0.95);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(0,0,0,0.55)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, W, H);
    }

    // TNT flash, screen space.
    if (flashA > 0.01) {
      ctx.fillStyle = 'rgba(255,240,200,' + flashA.toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
    }
  }

  window.TW = window.TW || {};
  window.TW.Render = {
    W: W, H: H,
    buildTextures: buildTextures,
    camera: camera,
    worldToScreen: worldToScreen,
    screenToWorld: screenToWorld,
    clampCamera: clampCamera,
    addTrauma: addTrauma,
    addFlash: addFlash,
    addBlast: addBlast,
    addTrailPoint: addTrailPoint,
    clearTrail: clearTrail,
    trailPoints: function () { return trail.slice(); },
    updateJuice: updateJuice,
    draw: draw,
    setGhost: function (g) { ghost = g; },
    getGhost: function () { return ghost; },
    setBackdrop: function (mode, gx, gy) {
      backdrop = mode === 'dark' ? 'dark' : 'workshop';
      glow = (gx == null) ? null : { x: gx, y: gy };
    },
    getBackdrop: function () { return backdrop; },
  };
})();
