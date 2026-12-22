(function () {
  'use strict';

  const data = window.SIB_DATA;
  const game = window.SIB_CORE.createGame(data);
  const tutorial = window.SIB_TUTORIAL.createTutorial(data.tutorial);
  const { createRenderer, props, THEMES } = window.SIB_RENDER;
  const tuning = data.tuning;
  const hubRow = tuning.hubRow;
  const help = data.help;
  const SAVE_KEY = 'sib.save.v1';
  const HUB = { cols: 8, rows: 7 };
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const $ = (id) => document.getElementById(id);
  const renderer = createRenderer($('view'));
  const space = window.SIB_SPACE.createSpace(renderer.shade);

  const stations = [
    { type: 'console', id: 'pilot', x: 1, y: 0, w: 2, d: 1, label: 'Pilot Console' },
    { type: 'genelab', id: 'lab', x: 5, y: 0, w: 2, d: 1, label: 'Gene Lab' },
    { type: 'cargo', id: 'cargo', x: 0, y: 2, w: 1, d: 2, label: 'Cargo Terminal' },
    { type: 'workshop', id: 'workshop', x: 0, y: 5, w: 1, d: 1, label: 'Hull Workshop' },
    { type: 'bed', x: 7, y: 3, w: 1, d: 2 },
    { type: 'pot', x: 7, y: 0, w: 1, d: 1 },
    { type: 'pot', x: 7, y: 6, w: 1, d: 1 },
  ];
  const keys = { w: [0, -1], a: [-1, 0], s: [0, 1], d: [1, 0], arrowup: [0, -1], arrowleft: [-1, 0],
    arrowdown: [0, 1], arrowright: [1, 0] };

  let state;
  let sector = null;
  const player = { x: 3.5, y: 3.5, path: [], then: null, workUntil: 0, moving: false, stride: 0, travelled: 0,
    jumpStart: 0, air: 0 };
  let selectedDestination = null;
  let openPanel = null;
  let jump = null;
  let floats = [];
  let particles = [];
  let pendingLabels = new Map();
  let lastFrame = performance.now();
  let arrivedAt = 0;
  let pressing = false;
  const held = new Set();

  // Input waits while the jump runs or the welcome card is still open.
  const blocked = () => !!jump || openPanel?.name === 'welcome';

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
  const tileOf = () => [Math.floor(player.x), Math.floor(player.y)];
  const groundAt = (x, y) => (sector ? sector.tiles.find((t) => t.x === x && t.y === y)?.h || 0 : 0);

  function toast(text) {
    const node = $('toast');
    node.textContent = text;
    node.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { node.hidden = true; }, Math.min(6000, 2000 + text.length * 35));
  }

  function floatText(x, y, text) {
    floats.push({ x, y, text, born: performance.now() });
  }

  // Block debris that obeys the local gravity: it drops fast on the ship and drifts away in orbit.
  function burst(x, y, z, colors, count) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.4 + Math.random() * 1.1;
      particles.push({ x, y, z, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, vz: 0.8 + Math.random() * 1.8,
        size: 0.07 + Math.random() * 0.07, color: colors[i % colors.length], life: 1 + Math.random() * 1.2 });
    }
  }

  function machineAt(padIndex) {
    return state.machines.find((m) => m.sectorRow === state.location && m.pad === padIndex);
  }

  // ---------- tutorial ----------
  function emit(event) {
    if (!tutorial.notify(state, event)) return;
    updateGuide();
    save();
  }

  function guideStep() {
    const step = tutorial.current(state);
    if (!step) return null;
    const away = step.where && step.where !== state.location ? step.where : null;
    const [kind, ...rest] = step.target.split('.');
    return { step, away, kind, arg: rest.join('.') };
  }

  // Which buttons to outline and where to put the arrow for the current step.
  function guideTargets() {
    const guide = guideStep();
    if (!guide) return { ids: [], spot: null };
    const { away, kind, arg, step } = guide;
    const pilot = { x: 2, y: 0.5, z: 2.4 };
    const travel = (destination) => {
      if (openPanel?.name === 'pilot') {
        return { ids: [selectedDestination === destination ? 'jump.start' : 'dest.' + destination], spot: null };
      }
      if (!sector) return { ids: ['station.pilot'], spot: pilot };
      return { ids: [destination === hubRow ? 'action.return' : 'action.navigation'], spot: null };
    };
    if (away) return travel(away);
    const freePad = () => {
      const pad = sector?.pads.find((p, i) => !machineAt(i));
      return pad ? { x: pad.x + 0.5, y: pad.y + 0.5, z: groundAt(pad.x, pad.y) + 0.6 } : null;
    };
    if (kind === 'station') return { ids: [step.target], spot: pilot };
    if (kind === 'jump') return travel(arg);
    if (kind === 'pad') return { ids: [], spot: freePad() };
    if (kind === 'deploy') {
      return openPanel?.name === 'pad' ? { ids: [step.target], spot: null } : { ids: [], spot: freePad() };
    }
    return { ids: [step.target], spot: null };
  }

  function updateGuide() {
    const guide = guideStep();
    $('tutorial').hidden = !guide;
    $('hint').hidden = !!guide;
    if (guide) {
      $('tutorialCount').textContent = 'Tutorial ' + (state.tutorial.step + 1) + ' of ' + tutorial.count;
      $('tutorialText').textContent = guide.away
        ? (guide.away === hubRow ? 'Return to Ship to continue the tutorial.'
          : 'Fly to ' + data.sectors[guide.away].name + ' to continue the tutorial.')
        : guide.step.text;
      $('tutorialNext').hidden = guide.step.doneWhen !== 'ack';
      $('tutorialSkip').hidden = guide.step.doneWhen === 'ack';
    }
    const { ids } = guideTargets();
    for (const node of document.querySelectorAll('[data-guide]')) {
      node.classList.toggle('guide', ids.includes(node.dataset.guide));
    }
  }

  // ---------- scene ----------
  function enterLocation() {
    const inHub = state.location === hubRow;
    sector = inHub ? null : game.layout(state.location, state.seeds[state.location]);
    const centre = inHub ? { x: 3.5, y: 3.5 }
      : { x: Math.floor(sector.size / 2) + 0.5, y: Math.floor(sector.size / 2) + 0.5 };
    Object.assign(player, centre, { path: [], then: null, stride: 0, jumpStart: 0, air: 0 });
    floats = [];
    particles = [];
    held.clear();
    arrivedAt = performance.now();
    closePanel();
    refresh();
  }

  function objects() {
    if (!sector) return stations;
    const theme = THEMES[sector.theme];
    const list = [];
    sector.pads.forEach((p, i) => {
      const machine = machineAt(i);
      list.push({ type: machine ? machine.machineRow : 'pad', x: p.x, y: p.y, w: 1, d: 1, z: groundAt(p.x, p.y),
        padIndex: i, machine });
    });
    sector.boulders.forEach((b, i) => {
      const ready = Date.now() >= (state.boulders[state.location + ':' + i] || 0);
      list.push({ type: 'boulder', x: b.x, y: b.y, w: 1, d: 1, z: groundAt(b.x, b.y), boulderIndex: i,
        scale: b.scale, ready, theme });
    });
    sector.decor.forEach((d) => list.push(Object.assign({ type: 'decor', w: 1, d: 1, z: groundAt(d.x, d.y), theme,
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
    const start = tileOf();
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
    if (blocked()) return;
    const path = findPath((x, y) => touches(o, x, y) && walkable(x, y));
    if (!path) return toast('No way there.');
    closePanel();
    player.path = path;
    player.then = () => use(o);
    updateGuide();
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
      if (amount) burst(o.x + 0.5, o.y + 0.5, o.z + 0.5, [o.theme.rock, o.theme.rock, '#f6d37a'], 14);
      refresh();
    }
  }

  function hop() {
    if (blocked() || player.jumpStart) return;
    player.jumpStart = performance.now();
    emit('jumped');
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
    if (options.guide) node.dataset.guide = options.guide;
    node.addEventListener('click', action);
    return node;
  }

  function showPanel(name, arg) {
    openPanel = { name, arg };
    $('sheetBody').textContent = '';
    $('sheet').hidden = false;
    renderPanel();
    $('sheet').scrollTop = 0;
    if (name === 'pilot') emit('panel:pilot');
    if (name === 'pad') emit('panel:pad');
    updateGuide();
  }

  function closePanel() {
    // Dismissing the welcome card counts as playing without the tutorial.
    if (openPanel?.name === 'welcome' && !state.tutorial?.seen) tutorial.skip(state);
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
    welcome(body) {
      body.append(element('p', null, 'You are the botanist of a small research ship.'));
      const list = element('ul', 'fleet');
      for (const line of ['Build machines on other worlds.', 'They keep working while you are away.',
        'Use what they gather to grow better plants.']) list.append(element('li', null, line));
      body.append(list);
      const actions = element('div', 'stack');
      actions.append(button('Start Tutorial', () => { tutorial.start(state); closePanel(); refresh(); }));
      actions.append(button('Play without it', () => { tutorial.skip(state); closePanel(); refresh(); },
        { className: 'btn ghost' }));
      body.append(actions);
      return 'Welcome aboard';
    },

    help(body) {
      const section = (title, entries) => {
        body.append(element('h3', null, title));
        const list = element('dl', 'help');
        for (const [name, text] of entries) list.append(element('dt', null, name), element('dd', null, text));
        body.append(list);
      };
      section('Basics', [['Controls', help['topic.controls']], ['Idle production', help['topic.offline']],
        ['Gravity', help['topic.gravity']], ['Hull', help['topic.hull']]]);
      section('Ship', stations.filter((s) => s.id).map((s) => [s.label, help['station.' + s.id]]));
      section('Machines', Object.entries(data.machines).map(([row, def]) => [def.name, help[row]]));
      section('Resources', Object.entries(data.resources).map(([row, def]) => [def.name, help[row]]));
      body.append(button('Restart Tutorial', () => { tutorial.start(state); closePanel(); refresh(); },
        { className: 'btn ghost' }));
      return 'Help';
    },

    pilot(body) {
      body.append(element('p', 'note', help['station.pilot']));
      const list = element('div', 'stack');
      for (const [row, def] of Object.entries(data.sectors)) {
        if (row === state.location) continue;
        list.append(button('[Destination: ' + def.name + ']', () => {
          selectedDestination = row;
          renderPanel();
          updateGuide();
        }, { className: 'btn ghost', pressed: selectedDestination === row, guide: 'dest.' + row }));
      }
      body.append(list);
      if (selectedDestination && selectedDestination !== state.location) {
        const machines = data.sectors[selectedDestination].allowed.map((row) => data.machines[row].name);
        body.append(element('p', 'note', 'Gravity ' + game.gravity(selectedDestination).toFixed(2) + ' g.'
          + (machines.length ? ' Allowed here: ' + machines.join(', ') + '.' : '')));
      }
      body.append(button('[Initialize Jump Drive]', startJump,
        { disabled: !selectedDestination || selectedDestination === state.location, guide: 'jump.start' }));
      body.append(button(autopilotText(), () => { state.autopilot = !state.autopilot; refresh(); },
        { className: 'btn ghost', pressed: state.autopilot }));
      body.append(element('p', 'note', 'Autopilot reduces hull wear per jump.'));
      return 'Navigation';
    },

    lab(body) {
      const rules = tuning.geneSplice;
      const missing = game.missingFor(state, rules.costs);
      const factor = game.multiplier(state, rules.affectsPrefix);
      body.append(element('p', 'note', help['station.lab']));
      body.append(element('p', null, 'Genome level ' + state.spliceLevel + ' of ' + rules.maxLevel
        + '. Organic yield x' + factor.toFixed(2) + '.'));
      body.append(element('p', 'note', 'Cost: ' + costText(rules.costs)
        + (Object.keys(missing).length ? '. Still needed: ' + costText(missing) : '')));
      body.append(button('[Splice Genome]', () => {
        if (game.splice(state, Date.now())) {
          toast('Genome spliced. Organic yield increased.');
          burst(5.8, 0.7, 1.6, ['#a5e6b4', '#d9b8ee'], 22);
        }
        refresh();
      }, { disabled: Object.keys(missing).length > 0 || state.spliceLevel >= rules.maxLevel }));
      return 'Gene Lab';
    },

    cargo(body) {
      body.append(element('p', 'note', help['station.cargo']));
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
      body.append(element('p', 'note', help['station.workshop']));
      body.append(element('p', null, hullText()));
      body.append(element('p', 'note', 'Below ' + rules.lowThreshold + '% the jump drive charges slower.'));
      body.append(button('Repair +' + rules.repairAmount + '% (' + costText(rules.repairCost) + ')', () => {
        if (game.repair(state)) burst(0.6, 5.5, 0.9, ['#f6d37a', '#f4efe6'], 16);
        refresh();
      }, { disabled: state.hull >= rules.max || Object.keys(game.missingFor(state, rules.repairCost)).length > 0 }));
      return 'Hull Workshop';
    },

    pad(body, padIndex) {
      for (const row of data.sectors[state.location].allowed) {
        const def = data.machines[row];
        const missing = game.missingFor(state, def.costs);
        const card = element('div', 'card');
        card.append(button('[Deploy ' + def.name + ']', () => deploy(row, padIndex),
          { disabled: Object.keys(missing).length > 0, guide: 'deploy.' + row }));
        card.append(element('p', 'note', help[row] + ' Makes ' + rateText(def.resource, def.yieldPerSecond)
          + '. Costs ' + costText(def.costs)
          + (Object.keys(missing).length ? '. Still needed: ' + costText(missing) : '') + '.'));
        body.append(card);
      }
      return 'Empty Pad';
    },

    machine(body, id) {
      const machine = state.machines.find((m) => m.id === id);
      const def = data.machines[machine.machineRow];
      body.append(element('p', 'note', help[machine.machineRow]));
      body.append(element('p', null, 'Makes ' + rateText(def.resource, game.rateOf(state, machine)) + '.'));
      body.append(element('p', 'note', game.pendingYield(state, machine, Date.now()) + ' ' + resourceName(def.resource)
        + ' waiting. Storage holds ' + def.maxOfflineHours + ' hours of production.'));
      body.append(button('Collect', () => {
        const amount = game.collect(state, machine, Date.now());
        if (amount) celebrate(machine, amount);
        refresh();
        if (amount) emit('collected');
      }));
      return def.name;
    },
  };

  function celebrate(machine, amount) {
    const pad = sector.pads[machine.pad];
    floatText(pad.x + 0.5, pad.y + 0.5, '+' + amount + ' ' + resourceName(data.machines[machine.machineRow].resource));
    burst(pad.x + 0.5, pad.y + 0.5, groundAt(pad.x, pad.y) + 1, ['#f6d37a', '#8fd8bd'], 12);
  }

  function deploy(row, padIndex) {
    if (!game.deploy(state, state.location, row, padIndex, Date.now())) return refresh();
    const pad = sector.pads[padIndex];
    closePanel();
    burst(pad.x + 0.5, pad.y + 0.5, groundAt(pad.x, pad.y) + 0.2, ['#c3ccdf', '#f4efe6'], 18);
    // Step aside if the machine was built right where the crew member stands.
    const [px, py] = tileOf();
    if (px === pad.x && py === pad.y) {
      const free = [[1, 0], [0, 1], [-1, 0], [0, -1]].find(([dx, dy]) => walkable(pad.x + dx, pad.y + dy));
      if (free) player.path = [{ x: pad.x + free[0] + 0.5, y: pad.y + free[1] + 0.5 }];
    }
    toast(data.machines[row].name + ' deployed.');
    refresh();
    emit('built');
  }

  // ---------- jump drive ----------
  function startJump() {
    if (jump || !selectedDestination || selectedDestination === state.location) return;
    jump = { row: selectedDestination, started: performance.now(), seconds: game.jumpSeconds(state) };
    closePanel();
    player.path = [];
    player.then = null;
    held.clear();
    $('jumpName').textContent = data.sectors[jump.row].name;
    $('jumpGravity').textContent = 'Gravity ' + game.gravity(jump.row).toFixed(2) + ' g';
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
      // Steps like "be on Mars" are satisfied by the new location itself.
      emit('arrived');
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
    $('gravity').textContent = 'Gravity ' + game.gravity(state.location).toFixed(2) + ' g';
    $('hull').textContent = hullText();
    $('autopilot').textContent = autopilotText();
    renderLedger();
    pendingLabels = new Map(state.machines.map((m) => [m.id, game.pendingYield(state, m, now)]));
    $('hint').textContent = hint();
    renderActions();
    renderPanel();
    updateGuide();
    save();
  }

  // The chips are buttons, so they are updated in place rather than rebuilt.
  function renderLedger() {
    const ledger = $('ledger');
    for (const [row, def] of Object.entries(data.resources)) {
      let item = ledger.querySelector('[data-row="' + row + '"]');
      const wanted = row in state.ledger || state.machines.some((m) => data.machines[m.machineRow].resource === row);
      if (!wanted) { item?.remove(); continue; }
      if (!item) {
        item = element('li');
        item.dataset.row = row;
        const chip = button('', () => toast(def.name + ': ' + help[row]), { className: 'chip' });
        chip.append(element('span', null, def.name), element('b'));
        item.append(chip);
        ledger.append(item);
      }
      item.querySelector('b').textContent = String(state.ledger[row] || 0);
    }
  }

  function renderActions() {
    const bar = $('actions');
    if (bar.dataset.built === state.location) return;
    bar.dataset.built = state.location;
    bar.textContent = '';
    const jumpButton = () => button('Jump', hop, { className: 'btn ghost', guide: 'action.jump' });
    if (!sector) {
      for (const station of stations.filter((s) => s.id)) {
        bar.append(button(station.label, () => approach(station),
          { className: 'btn ghost', guide: 'station.' + station.id }));
      }
      bar.append(jumpButton());
    } else {
      bar.append(button('Collect All', collectAll, { className: 'btn ghost', guide: 'action.collect' }));
      bar.append(jumpButton());
      bar.append(button('Navigation', () => showPanel('pilot'), { className: 'btn ghost', guide: 'action.navigation' }));
      bar.append(button('Return to Ship', () => { selectedDestination = hubRow; startJump(); },
        { guide: 'action.return' }));
    }
  }

  function collectAll() {
    const gains = {};
    for (const machine of state.machines.filter((m) => m.sectorRow === state.location)) {
      const amount = game.collect(state, machine, Date.now());
      if (!amount) continue;
      const resource = data.machines[machine.machineRow].resource;
      gains[resource] = (gains[resource] || 0) + amount;
      celebrate(machine, amount);
    }
    const got = Object.keys(gains).length > 0;
    toast(got ? gainText(gains) : 'Nothing waiting yet.');
    refresh();
    if (got) emit('collected');
  }

  function heartbeat() {
    // Rebuilding the panel between press and release would swallow the click.
    if (jump || pressing) return;
    const exported = game.runExport(state, Date.now());
    refresh();
    if (Object.keys(exported).length) emit('collected');
  }

  // ---------- drawing (presentation only, no economy math) ----------
  function drawHubShell(t) {
    const { box, project, polygon, disc, flame, view } = renderer;
    // Thrusters under the deck: the ship is flying.
    for (const [x, y] of [[0.7, HUB.rows - 0.4], [3, HUB.rows - 0.4], [HUB.cols - 0.4, 0.7], [HUB.cols - 0.4, 3]]) {
      box(x - 0.3, y - 0.3, -1.05, 0.6, 0.6, 0.45, '#4b5182');
      flame(x, y, -1.05, Math.floor(t * 14 + x));
      flame(x + 0.18, y + 0.18, -1.1, Math.floor(t * 11 + y));
    }
    box(-0.25, -0.25, -0.6, HUB.cols + 0.25, HUB.rows + 0.25, 0.55, '#6f7a99');
    for (let y = 0; y < HUB.rows; y++) {
      for (let x = 0; x < HUB.cols; x++) box(x, y, -0.05, 1, 1, 0.05, (x + y) % 2 ? '#c9cfe3' : '#d8ddec');
    }
    box(-0.25, -0.25, 0, HUB.cols + 0.25, 0.25, 2.4, '#b7b0d6');
    box(-0.25, 0, 0, 0.25, HUB.rows, 2.4, '#a9bfd9');
    const windowAt = (a, b) => [project(a, 0, 2), project(b, 0, 2), project(b, 0, 1.3), project(a, 0, 1.3)];
    polygon(windowAt(3.1, 4.9), '#161a38');
    for (let k = 0; k < 7; k++) {
      const along = 3.15 + ((k * 0.47 + t * (0.25 + (k % 3) * 0.12)) % 1.65);
      const [x, y] = project(along, 0, 1.4 + ((k * 0.31) % 0.52));
      disc(x, y, 1.2, '#f4efe6');
    }
    const [sx, sy] = project(4.3, 0, 1.65);
    disc(sx, sy, view.th * 0.24, '#e3a684');
    box(0, 4.3, 1.3, 0.04, 0.9, 0.7, '#f6d37a');
    box(5.9, 0, 1.7, 0.8, 0.04, 0.4, '#8fd8bd');
  }

  // Each tile; in open space it also gets a hanging underside so the platform reads as floating.
  function drawTile(tile, t) {
    const theme = THEMES[sector.theme];
    const mid = (sector.size - 1) / 2;
    if (sector.theme === 'belt') {
      const depth = Math.max(0.15, 1.5 - Math.hypot(tile.x - mid, tile.y - mid) * 0.33) + tile.tone * 0.5;
      renderer.box(tile.x + 0.1, tile.y + 0.1, -0.9 - depth, 0.8, 0.8, depth, renderer.shade(theme.side, -0.2));
    } else if (sector.theme === 'orbit' && (tile.x + tile.y) % 4 === 0) {
      renderer.box(tile.x + 0.3, tile.y + 0.3, -1.3, 0.4, 0.4, 0.4, '#4b5182');
      renderer.flame(tile.x + 0.5, tile.y + 0.5, -1.3, Math.floor(t * 12 + tile.x));
    }
    renderer.box(tile.x, tile.y, -0.9, 1, 1, 0.75, theme.side);
    renderer.box(tile.x, tile.y, -0.15, 1, 1, 0.15 + tile.h, theme.top[Math.floor(tile.tone * 3) % 3]);
  }

  function drawSolarPanels() {
    const middle = sector.size / 2;
    for (const x of [-2.9, sector.size + 0.5]) {
      renderer.box(x < 0 ? x + 2.4 : x - 0.5, middle - 0.08, -0.55, 0.5, 0.16, 0.12, '#8d96b0');
      for (let i = 0; i < 4; i++) {
        renderer.box(x + i * 0.6, middle - 1.1, -0.5, 0.55, 2.2, 0.06, i % 2 ? '#3f74b5' : '#5a8fd0');
      }
    }
  }

  function draw(now) {
    const { ctx, view } = renderer;
    const t = calm ? 0 : now / 1000;
    const floating = game.floats(state.location);
    renderer.fit(sector ? sector.size : HUB.cols, sector ? sector.size : HUB.rows, sector ? 3.2 : 5);
    // Free-floating platforms and the flying ship drift gently; arrivals descend into view.
    const arrival = calm ? 1 : Math.min(1, (now - arrivedAt) / 900);
    const sway = calm ? 0 : !sector ? 2.5 : floating ? 6 : 0;
    view.oy += Math.sin(t * 0.9) * sway - Math.pow(1 - arrival, 3) * view.height * 0.5;

    const scene = sector ? sector.theme : 'hub';
    space.draw(ctx, view, scene, t);

    const list = objects();
    const items = [];
    for (const o of list) {
      // Sorted by the back corner; flat things (pads, decor) stay under the crew member.
      const depth = o.x + o.y + (o.walkable || o.type === 'pad' ? 0.05 : 0.3);
      // Loose stones drift above the ground where there is hardly any gravity.
      const lift = floating && o.type === 'decor' && o.kind === 0 ? 0.55 + Math.sin(t * 1.3 + o.x + o.y * 2) * 0.22 : 0;
      items.push({ depth, draw: () => props[o.type](renderer, o.x, o.y, (o.z || 0) + lift, t, o) });
    }
    if (sector) {
      if (sector.theme === 'orbit') drawSolarPanels();
      for (const tile of sector.tiles) items.push({ depth: tile.x + tile.y - 0.001, draw: () => drawTile(tile, t) });
    } else {
      drawHubShell(t);
    }

    const [px, py] = tileOf();
    const ground = groundAt(px, py);
    const mode = player.moving ? 'walk' : now < player.workUntil ? 'work' : 'idle';
    const stepFrame = Math.floor((now / 1000) * (mode === 'work' ? 5 : 8));
    const depth = player.air > 0.9 ? 1000 : Math.floor(player.x + 0.2) + Math.floor(player.y + 0.2) + 0.25;
    items.push({ depth,
      draw: () => renderer.character(player.x, player.y, ground, stepFrame, mode, player.air, floating) });
    items.sort((a, b) => a.depth - b.depth).forEach((item) => item.draw());

    for (const p of particles) renderer.box(p.x, p.y, p.z, p.size, p.size, p.size, p.color);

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
    space.dust(ctx, view, scene, t);

    const { spot } = guideTargets();
    if (spot && !openPanel && !jump) renderer.marker(spot.x, spot.y, spot.z, t);

    if (jump && !calm) space.warp(ctx, view, Math.min(1, (now - jump.started) / (jump.seconds * 1000)), now / 1000);
  }

  // ---------- movement and physics ----------
  function stepTowards(key) {
    const [px, py] = tileOf();
    const x = px + keys[key][0];
    const y = py + keys[key][1];
    if (!walkable(x, y)) return false;
    closePanel();
    player.path = [{ x: x + 0.5, y: y + 0.5 }];
    player.then = null;
    updateGuide();
    return true;
  }

  function move(now, seconds) {
    const gravity = game.gravity(state.location);
    const floating = game.floats(state.location);
    const pace = floating ? 0.65 : 0.6 + 0.4 * Math.min(1, gravity);
    let budget = tuning.player.tilesPerSecond * pace * seconds;
    player.moving = player.path.length > 0;
    while (budget > 0 && player.path.length) {
      const next = player.path[0];
      const dx = next.x - player.x;
      const dy = next.y - player.y;
      const distance = Math.hypot(dx, dy);
      const used = Math.min(distance, budget);
      player.stride += used;
      player.travelled += used;
      budget -= used;
      if (used >= distance) {
        player.x = next.x;
        player.y = next.y;
        player.path.shift();
        // A held key keeps walking without stopping on every tile.
        if (!player.path.length && held.size && !player.then) stepTowards([...held].pop());
      } else {
        player.x += (dx / distance) * used;
        player.y += (dy / distance) * used;
      }
    }
    if (player.travelled >= 1) {
      player.travelled = 0;
      emit('moved');
    }
    if (!player.path.length) {
      player.stride = 0;
      if (player.then) {
        const then = player.then;
        player.then = null;
        then();
      }
    }

    let air = 0;
    if (floating) {
      air = 0.3 + Math.sin(now / 420) * 0.07;
    } else if (player.path.length && gravity < 1) {
      // Low gravity turns every step into a bounding hop.
      const height = game.jumpProfile(state.location).height * 0.35 * (1 - gravity);
      const phase = player.stride % 1;
      air = height * 4 * phase * (1 - phase);
    }
    if (player.jumpStart) {
      const profile = game.jumpProfile(state.location);
      const phase = (now - player.jumpStart) / (profile.seconds * 1000);
      if (phase >= 1) {
        player.jumpStart = 0;
        if (!floating) {
          const [px, py] = tileOf();
          const dustColor = sector ? THEMES[sector.theme].top[1] : '#c3ccdf';
          burst(player.x, player.y, groundAt(px, py) + 0.05, [dustColor], 9);
        }
      } else if (phase > 0) {
        air += profile.height * 4 * phase * (1 - phase);
      }
    }
    player.air = air;
  }

  function physics(seconds) {
    const pull = tuning.movement.debrisGravity * game.gravity(state.location);
    for (const p of particles) {
      p.vz -= pull * seconds;
      p.x += p.vx * seconds;
      p.y += p.vy * seconds;
      p.z += p.vz * seconds;
      const floor = groundAt(Math.floor(p.x), Math.floor(p.y));
      if (p.z < floor && p.vz < 0) {
        p.z = floor;
        p.vz *= -0.35;
        p.vx *= 0.6;
        p.vy *= 0.6;
      }
      p.life -= seconds;
    }
    particles = particles.filter((p) => p.life > 0);
  }

  function frame(now) {
    const seconds = Math.min(0.1, Math.max(0, (now - lastFrame) / 1000));
    lastFrame = now;
    move(now, seconds);
    physics(seconds);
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
    if (blocked()) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const target = pick(event.clientX - rect.left, event.clientY - rect.top);
    if (target.object) return approach(target.object);
    const [tx, ty] = target.tile;
    if (!walkable(tx, ty)) return;
    const path = findPath((x, y) => x === tx && y === ty);
    if (path) { closePanel(); player.path = path; player.then = null; updateGuide(); }
  });

  window.addEventListener('keydown', (event) => {
    if (blocked() || event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.toLowerCase();
    if (keys[key]) {
      event.preventDefault();
      held.add(key);
      if (!player.path.length) stepTowards(key);
    } else if (key === ' ' && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault();
      hop();
    } else if (key === 'e') {
      const [x, y] = tileOf();
      const near = objects().find((o) => !o.walkable && (o.id || o.padIndex !== undefined || o.boulderIndex !== undefined)
        && touches(o, x, y));
      if (near) use(near);
    } else if (key === 'escape') {
      closePanel();
      updateGuide();
    }
  });
  window.addEventListener('keyup', (event) => held.delete(event.key.toLowerCase()));
  window.addEventListener('blur', () => held.clear());

  $('sheet').addEventListener('pointerdown', () => { pressing = true; });
  for (const type of ['pointerup', 'pointercancel']) {
    window.addEventListener(type, () => setTimeout(() => { pressing = false; }, 0));
  }
  $('sheetClose').addEventListener('click', () => { closePanel(); refresh(); });
  $('tutorialSkip').addEventListener('click', () => { tutorial.skip(state); refresh(); });
  $('tutorialNext').addEventListener('click', () => { emit('ack'); refresh(); });
  $('help').addEventListener('click', () => showPanel('help'));
  $('skip').addEventListener('click', () => {
    game.skip(state, 3600);
    const exported = game.runExport(state, Date.now());
    toast('Skipped 1 hour.');
    refresh();
    if (Object.keys(exported).length) emit('collected');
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
    jump = null;
    state = game.newState(Date.now());
    selectedDestination = null;
    openPanel = null;
    $('actions').dataset.built = '';
    $('ledger').textContent = '';
    enterLocation();
    showPanel('welcome');
  });

  // ---------- boot ----------
  function start(carried) {
    const saved = carried?.state || load();
    state = saved || game.newState(Date.now());
    const report = game.resume(state, Date.now());
    enterLocation();
    if (!state.tutorial?.seen) {
      showPanel('welcome');
    } else if (saved && report.awaySeconds > 30 && Object.keys(report.gains).length) {
      toast('While you were away: ' + gainText(report.gains));
    }
    setInterval(heartbeat, data.heartbeatSeconds * 1000);
    window.addEventListener('pagehide', save);
    window.claude?.hot?.snapshot?.(() => ({ state }));
    requestAnimationFrame(frame);
  }

  if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start(window.claude?.hot?.data ?? {});
})();
