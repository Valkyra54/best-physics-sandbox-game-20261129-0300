// TUMBLEWORKS — ui.js
// The DOM chrome around the canvas: toolbar, HUD, challenge card, result
// banner. The game itself never touches the DOM except through here.
(function () {
  'use strict';

  var els = {};
  var partButtons = {};
  var toolButtons = {};

  function $(id) { return document.getElementById(id); }

  function init() {
    els.toolbar = $('toolbar');
    els.parts = $('part-bar');
    els.tools = $('tool-bar');
    els.mode = $('mode-select');
    els.hudBudget = $('hud-budget');
    els.hudDestr = $('hud-destruction');
    els.hudStatus = $('hud-status');
    els.card = $('challenge-card');
    els.cardName = $('card-name');
    els.cardDesc = $('card-desc');
    els.banner = $('result-banner');
    els.bannerTitle = $('banner-title');
    els.bannerStars = $('banner-stars');
    els.bannerMsg = $('banner-msg');
    els.hint = $('hint');
    els.help = $('help-overlay');
    buildParts();
    buildTools();
    buildModes();
    wireButtons();
    wireKeys();
  }

  var PART_ICONS = {
    plankS: '▬', plankM: '▬▬', plankL: '▬▬▬', steel: '═', block: '■',
    wheel: '◉', boulder: '●', tnt: '✹', barrel: '▮', domino: '▯', rope: '〰',
  };

  function buildParts() {
    var order = TW.Parts.TOOLBAR_ORDER;
    for (var i = 0; i < order.length; i++) {
      (function (id) {
        var def = TW.Parts.CATALOG[id];
        var b = document.createElement('button');
        b.className = 'part-btn';
        b.title = def.name + ' — cost ' + def.cost + ' (key ' + (i + 1) + ')';
        b.innerHTML = '<span class="ic">' + (PART_ICONS[id] || '▬') + '</span><span class="nm">' + def.name + '</span><span class="cost">' + def.cost + '</span>';
        b.addEventListener('click', function () { selectPart(id); });
        els.parts.appendChild(b);
        partButtons[id] = b;
      })(order[i]);
    }
  }

  function buildTools() {
    var tools = [
      { id: 'build', label: 'Build', icon: '🔨', key: 'B' },
      { id: 'pin', label: 'Pin', icon: '📌', key: 'P' },
      { id: 'erase', label: 'Erase', icon: '⌫', key: 'E' },
      { id: 'ball', label: 'Ball', icon: '🏀', key: 'V' },
      { id: 'tnt', label: 'Detonate', icon: '💥', key: 'X' },
      { id: 'quake', label: 'Quake', icon: '〰', key: 'Q' },
    ];
    for (var i = 0; i < tools.length; i++) {
      (function (t) {
        var b = document.createElement('button');
        b.className = 'tool-btn';
        b.title = t.label + ' (' + t.key + ')';
        b.innerHTML = '<span class="ic">' + t.icon + '</span><span class="nm">' + t.label + '</span>';
        b.addEventListener('click', function () { selectTool(t.id); });
        els.tools.appendChild(b);
        toolButtons[t.id] = b;
      })(tools[i]);
    }
  }

  function buildModes() {
    var list = TW.Levels.list;
    for (var i = 0; i < list.length; i++) {
      var o = document.createElement('option');
      o.value = list[i].id;
      o.textContent = list[i].name;
      els.mode.appendChild(o);
    }
    els.mode.addEventListener('change', function () {
      TW.Levels.load(els.mode.value);
      if (TW.Audio) TW.Audio.click('place');
    });
  }

  function wireButtons() {
    $('btn-test').addEventListener('click', function () { TW.Levels.test(); });
    $('btn-reset').addEventListener('click', function () { TW.Levels.reset(); });
    $('btn-undo').addEventListener('click', function () { TW.Builder.undo(); });
    $('btn-play').addEventListener('click', function () { TW.Main.togglePause(); });
    $('btn-sound').addEventListener('click', function () {
      var m = !TW.Audio.isMuted();
      TW.Audio.setMuted(m);
      $('btn-sound').textContent = m ? '🔇' : '🔊';
    });
    $('btn-help').addEventListener('click', function () { els.help.classList.toggle('hidden'); });
    $('help-close').addEventListener('click', function () { els.help.classList.add('hidden'); });
    $('banner-again').addEventListener('click', function () {
      els.banner.classList.add('hidden');
      TW.Levels.reset();
    });
    $('banner-next').addEventListener('click', function () {
      els.banner.classList.add('hidden');
      var list = TW.Levels.list;
      var cur = TW.Levels.current();
      var idx = 0;
      for (var i = 0; i < list.length; i++) if (list[i].id === cur.id) idx = i;
      var next = list[(idx + 1) % list.length];
      els.mode.value = next.id;
      TW.Levels.load(next.id);
    });
  }

  function wireKeys() {
    document.addEventListener('keydown', function (e) {
      if (e.target && (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT')) return;
      var k = e.key.toLowerCase();
      if (e.ctrlKey && k === 'z') { e.preventDefault(); TW.Builder.undo(); return; }
      if (k === ' ') { e.preventDefault(); TW.Main.togglePause(); return; }
      if (k === 'r') { TW.State.angle += Math.PI / 8; return; }
      if (k === 'b') { selectTool('build'); return; }
      if (k === 'p') { selectTool('pin'); return; }
      if (k === 'e') { selectTool('erase'); return; }
      if (k === 'v') { selectTool('ball'); return; }
      if (k === 'x') { selectTool('tnt'); return; }
      if (k === 'q') { TW.Tools.quake(); return; }
      if (k === 't') { TW.Levels.test(); return; }
      var n = parseInt(k, 10);
      if (n >= 1 && n <= TW.Parts.TOOLBAR_ORDER.length) {
        selectPart(TW.Parts.TOOLBAR_ORDER[n - 1]);
      }
    });
  }

  function selectPart(id) {
    TW.State.selectedPart = id;
    TW.State.tool = 'build';
    TW.Builder.cancelPin();
    refreshButtons();
    if (TW.Audio) TW.Audio.click('place');
  }

  function selectTool(id) {
    if (id === 'tnt') {
      TW.Tools.igniteAll();
      return;
    }
    if (id === 'quake') {
      TW.Tools.quake();
      return;
    }
    TW.State.tool = id;
    if (id !== 'pin') TW.Builder.cancelPin();
    if (id === 'ball') TW.Tools.ensureBall();
    refreshButtons();
    if (TW.Audio) TW.Audio.click('place');
  }

  function refreshButtons() {
    for (var id in partButtons) {
      partButtons[id].classList.toggle('active', TW.State.tool === 'build' && TW.State.selectedPart === id);
    }
    for (var t in toolButtons) {
      toolButtons[t].classList.toggle('active', TW.State.tool === t);
    }
    $('btn-play').textContent = TW.State.paused ? '▶' : '⏸';
  }

  function setChallenge(ch) {
    els.cardName.textContent = ch.name;
    els.cardDesc.textContent = ch.desc;
    els.banner.classList.add('hidden');
    setHint(ch.desc);
    updateHud();
    refreshButtons();
  }

  function setStatus(st) {
    els.hudStatus.textContent = st.message;
    updateHud();
  }

  function updateHud() {
    var spent = TW.Builder.spent();
    var b = TW.State.budget;
    // Count actual dynamic bodies in the scene — the budget cost is not a
    // part count, and staged parts never pass through placePart.
    var count = 0;
    var bodies = TW.Physics.allBodies();
    for (var i = 0; i < bodies.length; i++) {
      var bd = bodies[i];
      var tw = bd.plugin && bd.plugin.tw;
      if (!bd.isStatic && tw && tw.kind !== 'ball' && tw.kind !== 'crane') count++;
    }
    els.hudBudget.textContent = 'Parts ' + count + ' · Cost ' + spent + '/' + b;
    els.hudBudget.classList.toggle('over', spent > b);
    els.hudDestr.textContent = 'Destruction ' + TW.Levels.destructionPct() + '%';
  }

  function flashBudget() {
    els.hudBudget.classList.add('flash');
    setTimeout(function () { els.hudBudget.classList.remove('flash'); }, 400);
  }

  function setHint(text) {
    els.hint.textContent = text;
    els.hint.classList.remove('hidden');
    clearTimeout(setHint._t);
    setHint._t = setTimeout(function () { els.hint.classList.add('hidden'); }, 5000);
  }

  function showResult(r) {
    els.bannerTitle.textContent = r.state === 'won' ? 'Challenge complete!' : 'Not quite…';
    els.bannerStars.textContent = r.stars > 0 ? '★'.repeat(r.stars) + '☆'.repeat(3 - r.stars) : '☆☆☆';
    els.bannerMsg.textContent = r.message;
    $('banner-next').style.display = r.state === 'won' ? '' : 'none';
    els.banner.classList.remove('hidden');
  }

  window.TW = window.TW || {};
  window.TW.UI = {
    init: init,
    selectPart: selectPart,
    selectTool: selectTool,
    refreshButtons: refreshButtons,
    setChallenge: setChallenge,
    setStatus: setStatus,
    updateHud: updateHud,
    flashBudget: flashBudget,
    setHint: setHint,
    showResult: showResult,
  };
})();
