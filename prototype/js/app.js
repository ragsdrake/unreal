(function () {
  'use strict';

  const data = window.SIB_DATA;
  const game = window.SIB_CORE.createGame(data);
  const { createRenderer, props, THEMES } = window.SIB_RENDER;
  const tuning = data.tuning;
  const hubRow = tuning.hubRow;
  const SAVE_KEY = 'sib.save.v1';
  const HUB = { cols: 8, rows: 7 };

  const $ = (id) => document.getElementById(id);
  const renderer = createRenderer($('view'));

  const stations = [
    { type: 'console', id: 'pilot', x: 1, y: 0, w: 2, d: 1, label: 'Pilot Console' },
    { type: 'genelab', id: 'lab', x: 5, y: 0, w: 2, d: 1, label: 'Gene Lab' },
    { type: 'cargo', id: 'cargo', x: 0, y: 2, w: 1, d: 2, label: 'Cargo Terminal' },
    { type: 'workshop', id: 'workshop', x: 0, y: 5, w: 1, d: 1, label: 'Hull Workshop' },
    { type: 'bed', x: 7, y: 3, w: 1, d: 2 },
    { type: 'pot', x: 7, y: 0, w: 1, d: 1 },
    { type: 'pot', x: 7, y: 6, w: 1, d: 1 },
  ];

  let state;
  let sector = null;
  const player = { x: 3.5, y: 3.5, path: [], then: null, workUntil: 0, moving: false };
  let selectedDestination = null;
  let openPanel = null;
  let jump = null;
  let floats = [];
  let pendingLabels = new Map();
  let lastFrame = performance.now();
  let pressing = false;

  // ---------- persistence ----------
  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (saved && saved.version === 1) return saved;
    } catch (error) { /* storage unavailable: start fresh */ }
    return null;
  }

  function save() {
    state.lastSessionAt = Date.now();
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch (error) { /* play without saving */ }
  }

  // ---------- helpers ----------
  const resourceName = (row) => data.resources[row].name;
  const costText = (costs) =>
    Object.entries(costs).map(([row, n]) => n + ' ' + resourceName(row)).join(', ');
  const gainText = (gains) =>
    Object.entries(gains).map(([row, n]) => '+' + n + ' ' + resourceName(row)).join(', ');
  const rateText = (row, rate) => (rate * 60).toFixed(1).replace(/\.0$/, '') + ' ' + resourceName(row) + '/min';
  const hullText = () => '[Hull Integrity: ' + Math.round(state.hull) + '%]';
  const autopilotText = () => '[Autopilot: ' + (state.autopilot ? 'Engaged' : 'Disengaged') + ']';

  function toast(text) {
    const node = $('toast');
    node.textContent = text;
    node.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { node.hidden = true; }, 2600);
  }

  function floatText(x, y, text) {
    floats.push({ x, y, text, born: performance.now() });
  }

  function machineAt(padIndex) {
    return state.machines.find((m) => m.sectorRow === state.location && m.pad === padIndex);
  }

  // ---------- scene ----------
  function enterLocation() {
    const inHub = state.location === hubRow;
    sector = inHub ? null : game.layout(state.location, state.seeds[state.location]);
    const centre = inHub ? { x: 3.5, y: 3.5 } : { x: Math.floor(sector.size / 2) + 0.5, y: Math.floor(sector.size / 2) + 0.5 };
    Object.assign(player, centre, { path: [], then: null });
    floats = [];
    closePanel();
    refresh();
  }

  function objects() {
    if (!sector) return stations;
    const theme = THEMES[sector.theme];
    const heightAt = (x, y) => sector.tiles.find((t) => t.x === x && t.y === y)?.h || 0;
    const list = [];
    sector.pads.forEach((p, i) => {
      const machine = machineAt(i);
      list.push({ type: machine ? machine.machineRow : 'pad', x: p.x, y: p.y, w: 1, d: 1, z: heightAt(p.x, p.y),
        padIndex: i, machine });
    });
    sector.boulders.forEach((b, i) => {
      const ready = Date.now() >= (state.boulders[state.location + ':' + i] || 0);
      list.push({ type: 'boulder', x: b.x, y: b.y, w: 1, d: 1, z: heightAt(b.x, b.y), boulderIndex: i,
        scale: b.scale, ready, theme });
    });
    sector.decor.forEach((d) => list.push(Object.assign({ type: 'decor', w: 1, d: 1, z: heightAt(d.x, d.y), theme,
      walkable: true }, d)));
    return list;
  }

  function walkable(x, y) {
    if (sector) {
      if (!sector.tiles.some((t) => t.x === x && t.y === y)) return false;
    } else if (x < 0 || y < 0 || x >= HUB.cols || y >= HUB.rows) {
      return false;
    }
    return !objects().some((o) => !o.walkable && o.type !== 'pad'
      && x >= o.x && x < o.x + o.w && y >= o.y && y < o.y + o.d);
  }

  function findPath(isGoal) {
    const start = [Math.floor(player.x), Math.floor(player.y)];
    const queue = [[start]];
    const seen = new Set([start.join()]);
    while (queue.length) {
      const path = queue.shift();
      const [x, y] = path[path.length - 1];
      if (isGoal(x, y)) return path.slice(1).map(([px, py]) => ({ x: px + 0.5, y: py + 0.5 }));
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const next = [x + dx, y + dy];
        if (seen.has(next.join()) || !walkable(next[0], next[1])) continue;
        seen.add(next.join());
        queue.push(path.concat([next]));
      }
    }
    return null;
  }

  const touches = (o, x, y) => {
    const dx = Math.max(o.x - x, 0, x - (o.x + o.w - 1));
    const dy = Math.max(o.y - y, 0, y - (o.y + o.d - 1));
    return dx + dy <= 1;
  };

  function approach(o) {
    const path = findPath((x, y) => touches(o, x, y) && walkable(x, y));
    if (!path) return;
    closePanel();
    player.path = path;
    player.then = () => use(o);
  }

  function use(o) {
    player.workUntil = performance.now() + 700;
    if (o.id) return showPanel(o.id);
    if (o.machine) return showPanel('machine', o.machine.id);
    if (o.padIndex !== undefined) return showPanel('pad', o.padIndex);
    if (o.boulderIndex !== undefined) {
      const amount = game.gather(state, state.location, o.boulderIndex, Date.now());
      floatText(o.x + 0.5, o.y + 0.5,
        amount ? '+' + amount + ' ' + resourceName(tuning.handGather.resource) : 'Recovering');
      refresh();
    }
  }

  // ---------- panels ----------
  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function button(text, action, options = {}) {
    const node = element('button', options.className || 'btn', text);
    node.type = 'button';
    node.disabled = !!options.disabled;
    if (options.pressed !== undefined) node.setAttribute('aria-pressed', options.pressed);
    node.addEventListener('click', action);
    return node;
  }

  function showPanel(name, arg) {
    openPanel = { name, arg };
    $('sheetBody').textContent = '';
    renderPanel();
    $('sheet').hidden = false;
  }

  function closePanel() {
    openPanel = null;
    $('sheet').hidden = true;
  }

  function renderPanel() {
    if (!openPanel) return;
    const body = $('sheetBody');
    const focused = body.contains(document.activeElement) ? document.activeElement.textContent : null;
    body.textContent = '';
    const build = panels[openPanel.name];
    $('sheetTitle').textContent = build(body, openPanel.arg);
    if (focused) [...body.querySelectorAll('button')].find((b) => b.textContent === focused)?.focus();
  }

  const panels = {
    pilot(body) {
      body.append(element('p', 'note', 'Choose a destination, then start the jump.'));
      const list = element('div', 'stack');
      for (const [row, def] of Object.entries(data.sectors)) {
        if (row === state.location) continue;
        list.append(button('[Destination: ' + def.name + ']', () => { selectedDestination = row; renderPanel(); },
          { className: 'btn ghost', pressed: selectedDestination === row }));
      }
      body.append(list);
      if (selectedDestination && selectedDestination !== hubRow) {
        const machines = data.sectors[selectedDestination].allowed.map((row) => data.machines[row].name);
        body.append(element('p', 'note', 'Allowed here: ' + machines.join(', ')));
      }
      body.append(button('[Initialize Jump Drive]', startJump,
        { disabled: !selectedDestination || selectedDestination === state.location }));
      body.append(button(autopilotText(), () => { state.autopilot = !state.autopilot; refresh(); },
        { className: 'btn ghost', pressed: state.autopilot }));
      body.append(element('p', 'note', 'Autopilot reduces hull wear per jump.'));
      return 'Navigation';
    },

    lab(body) {
      const rules = tuning.geneSplice;
      const missing = game.missingFor(state, rules.costs);
      const factor = game.multiplier(state, rules.affectsPrefix);
      body.append(element('p', null, 'Genome level ' + state.spliceLevel + ' of ' + rules.maxLevel
        + '. Organic yield x' + factor.toFixed(2) + '.'));
      body.append(element('p', 'note', 'Cost: ' + costText(rules.costs)
        + (Object.keys(missing).length ? '. Still needed: ' + costText(missing) : '')));
      body.append(button('[Splice Genome]', () => {
        if (game.splice(state, Date.now())) toast('Genome spliced. Organic yield increased.');
        refresh();
      }, { disabled: Object.keys(missing).length > 0 || state.spliceLevel >= rules.maxLevel }));
      return 'Gene Lab';
    },

    cargo(body) {
      body.append(button('[Automated Mineral Export]', () => {
        state.automatedExport = !state.automatedExport;
        game.runExport(state, Date.now());
        refresh();
      }, { className: 'btn ghost', pressed: state.automatedExport }));
      body.append(element('p', 'note', (state.automatedExport ? 'On. ' : 'Off. ')
        + 'When on, mineral yields are sent to the ship automatically.'));
      const list = element('ul', 'fleet');
      for (const machine of state.machines) {
        const def = data.machines[machine.machineRow];
        list.append(element('li', null, def.name + ' · ' + data.sectors[machine.sectorRow].name + ' · '
          + game.pendingYield(state, machine, Date.now()) + ' waiting'));
      }
      if (!state.machines.length) list.append(element('li', null, 'No machines deployed yet.'));
      body.append(list);
      return 'Cargo Terminal';
    },

    workshop(body) {
      const rules = tuning.hull;
      body.append(element('p', null, hullText()));
      body.append(element('p', 'note', 'Each jump wears the hull. Below ' + rules.lowThreshold
        + '% the jump drive charges slower.'));
      body.append(button('Repair +' + rules.repairAmount + '% (' + costText(rules.repairCost) + ')', () => {
        game.repair(state);
        refresh();
      }, { disabled: state.hull >= rules.max || Object.keys(game.missingFor(state, rules.repairCost)).length > 0 }));
      return 'Hull Workshop';
    },

    pad(body, padIndex) {
      for (const row of data.sectors[state.location].allowed) {
        const def = data.machines[row];
        const missing = game.missingFor(state, def.costs);
        const card = element('div', 'card');
        card.append(button('[Deploy ' + def.name + ']', () => {
          if (game.deploy(state, state.location, row, padIndex, Date.now())) {
            closePanel();
            toast(def.name + ' deployed.');
          }
          refresh();
        }, { disabled: Object.keys(missing).length > 0 }));
        card.append(element('p', 'note', 'Makes ' + rateText(def.resource, def.yieldPerSecond)
          + '. Costs ' + costText(def.costs)
          + (Object.keys(missing).length ? '. Still needed: ' + costText(missing) : '') + '.'));
        body.append(card);
      }
      return 'Empty Pad';
    },

    machine(body, id) {
      const machine = state.machines.find((m) => m.id === id);
      const def = data.machines[machine.machineRow];
      body.append(element('p', null, 'Makes ' + rateText(def.resource, game.rateOf(state, machine)) + '.'));
      body.append(element('p', 'note', game.pendingYield(state, machine, Date.now()) + ' ' + resourceName(def.resource)
        + ' waiting. Storage holds ' + def.maxOfflineHours + ' hours of production.'));
      body.append(button('Collect', () => {
        const amount = game.collect(state, machine, Date.now());
        const pad = sector.pads[machine.pad];
        if (amount) floatText(pad.x + 0.5, pad.y + 0.5, '+' + amount + ' ' + resourceName(def.resource));
        refresh();
      }));
      return def.name;
    },
  };

  // ---------- jump drive ----------
  function startJump() {
    if (jump || !selectedDestination || selectedDestination === state.location) return;
    jump = { row: selectedDestination, start: Date.now(), seconds: game.jumpSeconds(state) };
    closePanel();
    player.path = [];
    $('jumpName').textContent = data.sectors[jump.row].name;
    $('jumpBar').style.transitionDuration = jump.seconds + 's';
    $('jumpBar').style.width = '0';
    $('jumpOverlay').hidden = false;
    requestAnimationFrame(() => requestAnimationFrame(() => { $('jumpBar').style.width = '100%'; }));
    setTimeout(() => {
      game.arrive(state, jump.row, Date.now());
      jump = null;
      selectedDestination = null;
      $('jumpOverlay').hidden = true;
      enterLocation();
      save();
    }, jump.seconds * 1000);
  }

  // ---------- HUD (event driven plus the heartbeat) ----------
  function hint() {
    const has = (row) => state.machines.some((m) => m.machineRow === row);
    if (!has('Machine.MineralExtractor')) return 'Goal: build a Mineral Extractor on Mars Surface.';
    if (!has('Machine.ThermalGenerator')) return 'Goal: build a Thermal Generator for Energy Cells (Earth Orbit).';
    if (!has('Machine.SilicateHarvester')) return 'Goal: build a Silicate Harvester in the Asteroid Belt.';
    if (!has('Machine.BotanyPod')) return 'Goal: build a Botany Pod to grow Biomass.';
    if (!state.spliceLevel) return 'Goal: use [Splice Genome] in the Gene Lab aboard the ship.';
    return 'All systems running. Try [Automated Mineral Export] at the Cargo Terminal.';
  }

  function refresh() {
    const now = Date.now();
    $('place').textContent = data.sectors[state.location].name;
    $('hull').textContent = hullText();
    $('autopilot').textContent = autopilotText();
    const ledger = $('ledger');
    ledger.textContent = '';
    for (const [row, def] of Object.entries(data.resources)) {
      if (!(row in state.ledger) && !state.machines.some((m) => data.machines[m.machineRow].resource === row)) continue;
      const item = element('li');
      item.append(element('span', null, def.name), element('b', null, String(state.ledger[row] || 0)));
      ledger.append(item);
    }
    pendingLabels = new Map(state.machines.map((m) => [m.id, game.pendingYield(state, m, now)]));
    $('hint').textContent = hint();
    renderActions();
    renderPanel();
    save();
  }

  function renderActions() {
    const bar = $('actions');
    const wanted = state.location + '|' + state.machines.length;
    if (bar.dataset.built === wanted) return;
    bar.dataset.built = wanted;
    bar.textContent = '';
    if (!sector) {
      for (const station of stations.filter((s) => s.id)) {
        bar.append(button(station.label, () => approach(station), { className: 'btn ghost' }));
      }
    } else {
      bar.append(button('Collect All', () => {
        const gains = game.collectWhere(state, Date.now(), (m) => m.sectorRow === state.location);
        toast(Object.keys(gains).length ? gainText(gains) : 'Nothing waiting yet.');
        refresh();
      }, { className: 'btn ghost' }));
      bar.append(button('Navigation', () => showPanel('pilot'), { className: 'btn ghost' }));
      bar.append(button('Return to Ship', () => { selectedDestination = hubRow; startJump(); }, { className: 'btn' }));
    }
  }

  function heartbeat() {
    // Rebuilding the panel between press and release would swallow the click.
    if (jump || pressing) return;
    game.runExport(state, Date.now());
    refresh();
  }

  // ---------- drawing (presentation only, no economy math) ----------
  function drawBackground(now) {
    const { ctx, view } = renderer;
    ctx.fillStyle = sector ? THEMES[sector.theme].sky : '#1d2140';
    ctx.fillRect(0, 0, view.width, view.height);
    for (let i = 0; i < 70; i++) {
      const x = (i * 193.7) % view.width;
      const y = (i * 97.3) % view.height;
      renderer.disc(x, y, i % 9 === 0 ? 1.6 : 0.9, 'rgba(244,239,230,' + (0.25 + 0.2 * Math.sin(now / 900 + i)) + ')');
    }
    if (sector?.theme === 'orbit') {
      renderer.disc(view.width * 0.5, view.height * 1.45, view.width * 0.8, '#3f74b5');
      renderer.disc(view.width * 0.3, view.height * 0.93, view.width * 0.07, '#8fbf9a');
    }
    if (sector) {
      for (const f of sector.floaters) {
        const x = f.u * view.width;
        const y = f.v * view.height + Math.sin(now / 1600 + f.phase) * 7;
        const colour = THEMES[sector.theme].rock;
        renderer.polygon([[x, y - f.size * 0.5], [x + f.size * 0.7, y - f.size * 0.15], [x + f.size * 0.4, y + f.size * 0.45],
          [x - f.size * 0.5, y + f.size * 0.3], [x - f.size * 0.65, y - f.size * 0.2]], renderer.shade(colour, -0.3));
      }
    }
  }

  function drawHubShell() {
    const { box, project, polygon, disc, view } = renderer;
    box(-0.25, -0.25, -0.6, HUB.cols + 0.25, HUB.rows + 0.25, 0.55, '#6f7a99');
    for (let y = 0; y < HUB.rows; y++) {
      for (let x = 0; x < HUB.cols; x++) box(x, y, -0.05, 1, 1, 0.05, (x + y) % 2 ? '#c9cfe3' : '#d8ddec');
    }
    box(-0.25, -0.25, 0, HUB.cols + 0.25, 0.25, 2.4, '#b7b0d6');
    box(-0.25, 0, 0, 0.25, HUB.rows, 2.4, '#a9bfd9');
    const windowAt = (a, b) => [project(a, 0, 2), project(b, 0, 2), project(b, 0, 1.3), project(a, 0, 1.3)];
    polygon(windowAt(3.1, 4.9), '#161a38');
    const [sx, sy] = project(4.3, 0, 1.65);
    disc(sx, sy, view.th * 0.28, '#e3a684');
    box(0, 4.3, 1.3, 0.04, 0.9, 0.7, '#f6d37a');
    box(5.9, 0, 1.7, 0.8, 0.04, 0.4, '#8fd8bd');
  }

  function draw(now) {
    const size = sector ? sector.size : HUB.cols;
    renderer.fit(size, sector ? sector.size : HUB.rows, sector ? 3.2 : 5);
    drawBackground(now);
    const t = now / 1000;
    const list = objects();
    // Sorted by the back corner; flat things (pads, decor) stay under the crew member.
    const items = list.map((o) => ({ depth: o.x + o.y + (o.walkable || o.type === 'pad' ? 0.05 : 0.3),
      draw: () => props[o.type](renderer, o.x, o.y, o.z || 0, t, o) }));
    let playerZ = 0;
    if (sector) {
      for (const tile of sector.tiles) {
        items.push({ depth: tile.x + tile.y - 0.001, draw: () => {
          const theme = THEMES[sector.theme];
          renderer.box(tile.x, tile.y, -0.9, 1, 1, 0.75, theme.side);
          renderer.box(tile.x, tile.y, -0.15, 1, 1, 0.15 + tile.h, theme.top[Math.floor(tile.tone * 3) % 3]);
        } });
      }
      playerZ = sector.tiles.find((c) => c.x === Math.floor(player.x) && c.y === Math.floor(player.y))?.h || 0;
    } else {
      drawHubShell();
    }
    const mode = player.moving ? 'walk' : now < player.workUntil ? 'work' : 'idle';
    const frame = Math.floor(t * (mode === 'work' ? 5 : 8));
    items.push({ depth: Math.floor(player.x + 0.2) + Math.floor(player.y + 0.2) + 0.25,
      draw: () => renderer.character(player.x, player.y, playerZ, frame, mode) });
    items.sort((a, b) => a.depth - b.depth).forEach((item) => item.draw());

    if (!sector) {
      for (const s of stations.filter((o) => o.id)) renderer.label(s.x + s.w / 2, s.y + s.d / 2, 1.9, s.label);
    } else {
      for (const o of list.filter((c) => c.machine)) {
        const waiting = pendingLabels.get(o.machine.id) || 0;
        renderer.label(o.x + 0.5, o.y + 0.5, o.z + 1.8, waiting ? '+' + waiting : '…', waiting ? '#f6d37a' : '#f4efe6');
      }
    }
    floats = floats.filter((f) => now - f.born < 1400);
    for (const f of floats) renderer.label(f.x, f.y, 1.4 + (now - f.born) / 900, f.text, '#8fd8bd');
  }

  function move(seconds) {
    let budget = tuning.player.tilesPerSecond * seconds;
    player.moving = player.path.length > 0;
    while (budget > 0 && player.path.length) {
      const next = player.path[0];
      const dx = next.x - player.x;
      const dy = next.y - player.y;
      const distance = Math.hypot(dx, dy);
      if (distance <= budget) {
        player.x = next.x;
        player.y = next.y;
        player.path.shift();
        budget -= distance;
      } else {
        player.x += (dx / distance) * budget;
        player.y += (dy / distance) * budget;
        budget = 0;
      }
    }
    if (!player.path.length && player.then) {
      const then = player.then;
      player.then = null;
      then();
    }
  }

  function frame(now) {
    move(Math.min(0.1, (now - lastFrame) / 1000));
    lastFrame = now;
    draw(now);
    requestAnimationFrame(frame);
  }

  // ---------- input ----------
  function pick(sx, sy) {
    const [gx, gy] = renderer.unproject(sx, sy);
    const usable = objects().filter((o) => !o.walkable && o.type !== 'bed' && o.type !== 'pot');
    // Props are taller than their tile, so also test the ground below the tap.
    for (const lift of [0, 0.7, 1.4]) {
      const [x, y] = renderer.unproject(sx, sy + lift * renderer.view.th);
      const hit = usable.find((o) => {
        const zShift = o.z || 0;
        return x + zShift >= o.x && x + zShift < o.x + o.w && y + zShift >= o.y && y + zShift < o.y + o.d;
      });
      if (hit) return { object: hit };
    }
    if (sector) {
      // Raised tiles are drawn higher up, so test each top face at its own height.
      const front = sector.tiles.filter((t) => {
        const [x, y] = renderer.unproject(sx, sy + t.h * renderer.view.th);
        return Math.floor(x) === t.x && Math.floor(y) === t.y;
      }).sort((a, b) => b.x + b.y - a.x - a.y)[0];
      if (front) return { tile: [front.x, front.y] };
    }
    return { tile: [Math.floor(gx), Math.floor(gy)] };
  }

  $('view').addEventListener('pointerdown', (event) => {
    if (jump) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const target = pick(event.clientX - rect.left, event.clientY - rect.top);
    if (target.object) return approach(target.object);
    const [tx, ty] = target.tile;
    if (!walkable(tx, ty)) return;
    const path = findPath((x, y) => x === tx && y === ty);
    if (path) { closePanel(); player.path = path; player.then = null; }
  });

  const keys = { w: [0, -1], a: [-1, 0], s: [0, 1], d: [1, 0], arrowup: [0, -1], arrowleft: [-1, 0],
    arrowdown: [0, 1], arrowright: [1, 0] };
  window.addEventListener('keydown', (event) => {
    if (jump || event.ctrlKey || event.metaKey) return;
    const key = event.key.toLowerCase();
    if (keys[key]) {
      event.preventDefault();
      if (player.path.length) return;
      const x = Math.floor(player.x) + keys[key][0];
      const y = Math.floor(player.y) + keys[key][1];
      if (walkable(x, y)) { closePanel(); player.path = [{ x: x + 0.5, y: y + 0.5 }]; player.then = null; }
    } else if (key === 'e') {
      const x = Math.floor(player.x);
      const y = Math.floor(player.y);
      const near = objects().find((o) => !o.walkable && (o.id || o.padIndex !== undefined || o.boulderIndex !== undefined)
        && touches(o, x, y));
      if (near) use(near);
    } else if (key === 'escape') {
      closePanel();
    }
  });

  $('sheet').addEventListener('pointerdown', () => { pressing = true; });
  for (const type of ['pointerup', 'pointercancel']) {
    window.addEventListener(type, () => setTimeout(() => { pressing = false; }, 0));
  }
  $('sheetClose').addEventListener('click', closePanel);
  $('skip').addEventListener('click', () => {
    game.skip(state, 3600);
    game.runExport(state, Date.now());
    toast('Skipped 1 hour.');
    refresh();
  });
  $('reset').addEventListener('click', () => {
    const node = $('reset');
    if (node.dataset.armed !== 'yes') {
      node.dataset.armed = 'yes';
      node.textContent = 'Click again to erase';
      setTimeout(() => { node.dataset.armed = ''; node.textContent = 'Reset save'; }, 3000);
      return;
    }
    node.dataset.armed = '';
    node.textContent = 'Reset save';
    state = game.newState(Date.now());
    $('actions').dataset.built = '';
    enterLocation();
  });

  // ---------- boot ----------
  function start(carried) {
    const saved = carried?.state || load();
    state = saved || game.newState(Date.now());
    const report = game.resume(state, Date.now());
    enterLocation();
    if (saved && report.awaySeconds > 30 && Object.keys(report.gains).length) {
      toast('While you were away: ' + gainText(report.gains));
    }
    setInterval(heartbeat, data.heartbeatSeconds * 1000);
    window.addEventListener('pagehide', save);
    window.claude?.hot?.snapshot?.(() => ({ state }));
    requestAnimationFrame(frame);
  }

  if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start(window.claude?.hot?.data ?? {});
})();
