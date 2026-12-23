(function () {
  'use strict';

  const data = window.SIB_DATA;
  const game = window.SIB_CORE.createGame(data);
  const tutorial = window.SIB_TUTORIAL.createTutorial(data.tutorial);
  const { createRenderer, props, flora, THEMES } = window.SIB_RENDER;
  const tuning = data.tuning;
  const hubRow = tuning.hubRow;
  const startRow = tuning.startRow;
  const help = data.help;
  const SAVE_KEY = 'sib.save.v1';
  const HUB = { cols: 8, rows: 7, wing: 2 };
  const events = tuning.events;
  const BIOMASS = tuning.botany.resource;
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const $ = (id) => document.getElementById(id);
  const renderer = createRenderer($('view'));
  const space = window.SIB_SPACE.createSpace(renderer.shade);
  const audio = window.SIB_AUDIO.createAudio(data.sounds, window.SIB_SAMPLES || {});
  const sound = (id) => audio.play(id);
  const VOLUMES = { Low: 0.35, Medium: 0.7, High: 1 };
  const BASES = ['A', 'C', 'G', 'T'];

  const stations = [
    { type: 'console', id: 'pilot', x: 1, y: 0, w: 2, d: 1, label: 'Pilot Console' },
    { type: 'genelab', id: 'lab', x: 5, y: 0, w: 2, d: 1, label: 'Gene Lab' },
    { type: 'cargo', id: 'cargo', x: 0, y: 2, w: 1, d: 2, label: 'Cargo Terminal' },
    { type: 'workshop', id: 'workshop', x: 0, y: 5, w: 1, d: 1, label: 'Hull Workshop' },
    { type: 'bed', x: 7, y: 3, w: 1, d: 2 },
    { type: 'pot', x: 7, y: 0, w: 1, d: 1 },
    { type: 'pot', x: 7, y: 6, w: 1, d: 1 },
    // Button and label only: the planters themselves are separate objects.
    { id: 'greenhouse', x: 2, y: 6, w: 4, d: 1, label: 'Greenhouse', virtual: true },
  ];
  // Four planters per row; the second row sits in the wing that research adds.
  const planterSpot = (index) => ({ x: 2 + (index % 4), y: index < 4 ? 6 : 8 });
  const keys = { w: [0, -1], a: [-1, 0], s: [0, 1], d: [1, 0], arrowup: [0, -1], arrowleft: [-1, 0],
    arrowdown: [0, 1], arrowright: [1, 0] };

  let state;
  let sector = null;
  const player = { x: 3.5, y: 3.5, path: [], then: null, workUntil: 0, moving: false, stride: 0, travelled: 0,
    jumpStart: 0, air: 0, lift: 1 };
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
  let finds = [];
  let findTimer = 0;
  let flareUntil = 0;
  let flared = false;
  let announcedVisit = -1;
  let lastMessageAt = -Infinity;
  let expeditionArmed = false;
  let restartArmed = false;
  const companion = { x: 3.5, y: 3.5, fetching: null };
  const portraits = new Map();
  let selectedSeed = null;
  let cross = { a: null, b: null };
  let newHybrid = null;
  const LAB_TABS = ['Genome', 'Crossbreed', 'Sequencer'];
  let labTab = LAB_TABS[0];
  let gelNote = '';
  let seq = null;
  // The version the player last saw, kept for the What's New card because the save moves on at once.
  let newsSince = 6;
  let announcedDaily = false;
  const catHome = data.decor.find((d) => d.look === 'cat');
  const cat = {};
  const resetCat = () => Object.assign(cat, { x: catHome.x + 0.5, y: catHome.y + 0.5, tx: catHome.x, ty: catHome.y,
    nextAt: 0 });
  resetCat();

  // Input waits while the jump runs or the welcome card is still open.
  const blocked = () => !!jump || openPanel?.name === 'welcome';

  // ---------- persistence ----------
  function load() {
    try {
      return game.readSave(localStorage.getItem(SAVE_KEY));
    } catch (error) {
      return null; // storage unavailable: start fresh
    }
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
  const speciesName = (id) => game.speciesOf(state, id).name;
  const hubRows = () => HUB.rows + (game.planterCount(state) > tuning.botany.planters ? HUB.wing : 0);
  const timeText = (seconds) => (seconds < 60 ? seconds + ' s'
    : Math.floor(seconds / 60) + ' min' + (seconds % 60 ? ' ' + (seconds % 60) + ' s' : ''));
  const lookOf = (id) => {
    const species = game.speciesOf(state, id);
    return { shape: species.shape, color: tuning.botany.colors[species.color], accent: tuning.botany.colors[species.accent] };
  };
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
    if (kind === 'station') {
      if (arg === 'greenhouse' && openPanel?.name === 'greenhouse') return { ids: ['plant.all'], spot: null };
      const station = stations.find((s) => s.id === arg);
      return { ids: [step.target],
        spot: { x: station.x + station.w / 2, y: station.y + station.d / 2, z: 2.4 } };
    }
    if (kind === 'jump') return travel(arg);
    if (kind === 'rock' || kind === 'wild') {
      const thing = kind === 'rock' ? sector?.boulders[0] : sector?.wild[0];
      return { ids: [], spot: thing
        ? { x: thing.x + 0.5, y: thing.y + 0.5, z: groundAt(thing.x, thing.y) + 1.2 } : null };
    }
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
    Object.assign(player, centre, { path: [], then: null, stride: 0, jumpStart: 0, air: 0, lift: 1 });
    Object.assign(companion, { x: centre.x - 0.7, y: centre.y + 0.5, fetching: null });
    flareUntil = 0;
    flared = false;
    floats = [];
    particles = [];
    held.clear();
    arrivedAt = performance.now();
    audio.loop(tuning.ambienceBySector[state.location]);
    scheduleFind();
    closePanel();
    refresh();
  }

  // ---------- finds and world events ----------
  function scheduleFind() {
    clearTimeout(findTimer);
    finds = [];
    companion.fetching = null;
    if (!sector) return;
    const wait = events.minSeconds + Math.random() * (events.maxSeconds - events.minSeconds);
    findTimer = setTimeout(spawnFind, wait * 1000);
  }

  function freeTiles() {
    const [px, py] = tileOf();
    const taken = objects().filter((o) => o.type !== 'decor');
    return sector.tiles.filter((t) => walkable(t.x, t.y) && (t.x !== px || t.y !== py)
      && !taken.some((o) => o.x === t.x && o.y === t.y));
  }

  function spawnFind() {
    // Nothing lands during the tutorial or while nobody is looking.
    if (!sector || jump || document.hidden || tutorial.current(state)) return scheduleFind();
    const free = freeTiles();
    if (!free.length) return scheduleFind();
    const world = game.eventOf(state.location);
    // One flare per visit, or staying put in orbit would pay far too much.
    const spent = world?.kind === 'flare' && flared;
    const event = world && !spent && Math.random() < events.worldChance ? world : null;
    if (event?.kind === 'flare') return solarFlare(event);
    const kind = event ? event.look : game.floats(state.location) ? 'pod' : 'meteor';
    const group = { taken: false };
    finds = [];
    for (let i = 0; i < (event ? event.count : 1) && free.length; i++) {
      const [tile] = free.splice(Math.floor(Math.random() * free.length), 1);
      finds.push({ x: tile.x, y: tile.y, kind, event, group, born: performance.now() });
    }
    toast(event ? event.message
      : kind === 'pod' ? 'A supply pod is drifting by. Grab it!' : 'A meteorite is coming down!');
    const [first] = finds;
    if (kind !== 'meteor') sound(event?.kind === 'launch' ? 'launch' : 'star');
    else {
      // The thud and the dust come when it hits, unless the crew member has left by then.
      setTimeout(() => {
        if (!finds.includes(first)) return;
        sound('impact');
        if (!calm) {
          burst(first.x + 0.5, first.y + 0.5, groundAt(first.x, first.y) + 0.2, ['#f6d37a', '#f08a5d', '#5a4a62'], 24);
        }
      }, calm ? 0 : 1200);
    }
    findTimer = setTimeout(scheduleFind, events.lifeSeconds * 1000);
  }

  // A flare needs no walking: the machines here surge at once.
  function solarFlare(event) {
    const loot = game.takeEventLoot(state, state.location, true, Date.now());
    flareUntil = performance.now() + 2500;
    flared = true;
    sound('radiant');
    toast(event.message + ' ' + gainText(loot.gains));
    scheduleFind();
    refresh();
  }

  function collectFind(find, byCompanion) {
    if (!finds.includes(find)) { sound('deny'); return floatText(find.x + 0.5, find.y + 0.5, 'Too late'); }
    finds = finds.filter((f) => f !== find);
    const z = groundAt(find.x, find.y) + 0.6;
    let text;
    let extra = '';
    if (find.event) {
      const loot = game.takeEventLoot(state, state.location, !find.group.taken, Date.now());
      find.group.taken = true;
      text = loot.points ? '+' + loot.points + ' Research Points' : gainText(loot.gains);
      if (find.event.kind === 'launch' && !byCompanion) {
        sound('launch');
        player.jumpStart = performance.now();
        player.lift = events.launchBoost;
      }
    } else {
      const loot = game.recover(state, Math.random);
      text = '+' + loot.amount + ' ' + resourceName(loot.resource);
      extra = ', +' + loot.points + ' Research Points.'
        + (loot.species ? ' New seed: ' + speciesName(loot.species) + '!' : '');
    }
    sound('collect');
    floatText(find.x + 0.5, find.y + 0.5, text);
    toast((byCompanion ? 'Sprig fetched ' : '') + text + extra);
    burst(find.x + 0.5, find.y + 0.5, z, ['#f6d37a', '#f4efe6'], 16);
    if (!finds.length) scheduleFind();
    refresh();
  }

  function objects() {
    if (!sector) {
      const list = stations.filter((s) => !s.virtual);
      for (let i = 0; i < game.planterCount(state); i++) {
        const planter = state.planters[i];
        list.push(Object.assign({ type: 'planter', w: 1, d: 1, planter: i, stage: game.growth(state, i, Date.now()),
          look: planter ? lookOf(planter.species) : null, radiant: !!planter?.radiant }, planterSpot(i)));
      }
      if (game.traderVisit(state, Date.now())) list.push({ type: 'trader', id: 'trader', x: 7, y: 2, w: 1, d: 1 });
      for (const def of data.decor) {
        if (!state.decor[def.id]) continue;
        if (def.look === 'cat') {
          const moving = Math.hypot(cat.tx + 0.5 - cat.x, cat.ty + 0.5 - cat.y) > 0.08;
          list.push({ type: 'cat', x: cat.tx, y: cat.ty, w: 1, d: 1, walkable: true, usable: true, cat: true,
            px: cat.x - 0.5, py: cat.y - 0.5, moving, asleep: !moving && cat.nextAt - performance.now() > 4000 });
        } else {
          list.push({ type: def.look, x: def.x, y: def.y, w: def.w, d: def.d, walkable: def.look === 'rug',
            decor: def.look === 'rug' ? null : def });
        }
      }
      if (deliveryWaiting()) {
        list.push(Object.assign({ type: 'crate', id: 'daily', w: 1, d: 1, walkable: true, usable: true },
          tuning.daily.crate));
      }
      return list;
    }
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
    const native = game.nativeOf(state.location);
    sector.wild.forEach((w, i) => {
      const resting = Date.now() < (state.wild[state.location + ':' + i] || 0);
      list.push({ type: 'wild', x: w.x, y: w.y, w: 1, d: 1, z: groundAt(w.x, w.y), wildIndex: i, walkable: true,
        usable: true, stage: resting ? 0.4 : 1, look: lookOf(native), species: native, theme });
    });
    for (const find of finds) {
      const seconds = (performance.now() - find.born) / 1000;
      list.push({ type: 'debris', x: find.x, y: find.y, w: 1, d: 1, z: groundAt(find.x, find.y), walkable: true,
        usable: true, kind: find.kind, age: calm ? 2 : seconds, left: events.lifeSeconds - seconds, find });
    }
    return list;
  }

  function walkable(x, y) {
    if (sector) {
      if (!sector.tiles.some((t) => t.x === x && t.y === y)) return false;
    } else if (x < 0 || y < 0 || x >= HUB.cols || y >= hubRows()) {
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
    if (!path) { sound('deny'); return toast('No way there.'); }
    closePanel();
    player.path = path;
    player.then = () => use(o);
    updateGuide();
  }

  function tendPlanter(o) {
    if (game.growth(state, o.planter, Date.now()) !== 1) return showPanel('greenhouse');
    harvestAll([o.planter]);
  }

  function harvestAll(indices) {
    let total = 0;
    let golden = false;
    for (const i of indices) {
      const radiant = !!state.planters[i]?.radiant;
      const amount = game.harvest(state, i, Date.now());
      if (!amount) continue;
      total += amount;
      golden = golden || radiant;
      const spot = planterSpot(i);
      burst(spot.x + 0.5, spot.y + 0.5, 0.8, radiant ? ['#ffe08a', '#f6d37a', '#f4efe6'] : ['#8fd8bd', '#f6d37a'],
        radiant ? 30 : 9);
    }
    if (total) {
      sound(golden ? 'radiant' : 'harvest');
      toast((golden ? 'Radiant harvest! +' : 'Harvested: +') + total + ' ' + resourceName(BIOMASS));
    }
    refresh();
  }

  function plantSeeds(indices) {
    let planted = 0;
    for (const i of indices) planted += game.plant(state, i, selectedSeed, Date.now()) ? 1 : 0;
    refresh();
    if (planted) sound('plant');
    if (planted) emit('planted');
  }

  function takeSample(o) {
    const result = game.sample(state, state.location, o.wildIndex, Date.now());
    if (!result) { sound('deny'); return floatText(o.x + 0.5, o.y + 0.5, 'Regrowing'); }
    sound('harvest');
    if (result.found) toast('New seed: ' + speciesName(result.species) + '. Plant it in the Greenhouse.');
    emit('sampled');
    floatText(o.x + 0.5, o.y + 0.5, result.found ? 'New seed!' : '+' + result.biomass + ' ' + resourceName(BIOMASS));
    burst(o.x + 0.5, o.y + 0.5, o.z + 0.6, [o.look.color, o.look.accent], 12);
    refresh();
  }

  function use(o) {
    player.workUntil = performance.now() + 700;
    if (o.cat) return petCat();
    if (o.decor) return toast(o.decor.name + ': ' + o.decor.text);
    if (o.planter !== undefined) return tendPlanter(o);
    if (o.id) return showPanel(o.id);
    if (o.find) return collectFind(o.find);
    if (o.wildIndex !== undefined) return takeSample(o);
    if (o.machine) return showPanel('machine', o.machine.id);
    if (o.padIndex !== undefined) return showPanel('pad', o.padIndex);
    if (o.boulderIndex !== undefined) {
      const amount = game.gather(state, state.location, o.boulderIndex, Date.now());
      sound(amount ? 'rock' : 'deny');
      floatText(o.x + 0.5, o.y + 0.5,
        amount ? '+' + amount + ' ' + resourceName(tuning.handGather.resource) : 'Recovering');
      if (amount) burst(o.x + 0.5, o.y + 0.5, o.z + 0.5, [o.theme.rock, o.theme.rock, '#f6d37a'], 14);
      refresh();
      if (amount) emit('gathered');
    }
  }

  function hop() {
    if (blocked() || player.jumpStart) return;
    player.jumpStart = performance.now();
    sound('hop');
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
    node.addEventListener('click', (event) => {
      if (!options.silent) sound('click');
      action(event);
    });
    return node;
  }

  function showPanel(name, arg) {
    if (name !== 'sequencer') abortSequence();
    openPanel = { name, arg };
    $('sheetBody').textContent = '';
    $('sheet').hidden = false;
    renderPanel();
    $('sheet').scrollTop = 0;
    if (name === 'pilot') emit('panel:pilot');
    if (name === 'pad') emit('panel:pad');
    if (name === 'missions') emit('panel:missions');
    if (name === 'lab') emit('panel:lab');
    updateGuide();
  }

  function closePanel() {
    // Dismissing the welcome card counts as playing without the tutorial.
    if (openPanel?.name === 'welcome' && !state.tutorial?.seen) tutorial.skip(state);
    abortSequence();
    openPanel = null;
    $('sheet').hidden = true;
  }

  function renderPanel() {
    if (!openPanel) return;
    const body = $('sheetBody');
    const focused = body.contains(document.activeElement) ? document.activeElement.textContent : null;
    const scrolled = $('sheet').scrollTop;
    body.textContent = '';
    const build = panels[openPanel.name];
    $('sheetTitle').textContent = build(body, openPanel.arg);
    if (focused) [...body.querySelectorAll('button')].find((b) => b.textContent === focused)?.focus();
    $('sheet').scrollTop = scrolled;
  }

  function progressBar(share) {
    const track = element('div', 'bar');
    const fill = element('div');
    fill.style.width = Math.round(share * 100) + '%';
    track.append(fill);
    return track;
  }

  // Toggle chips for choosing species.
  function speciesChips(isPressed, choose) {
    const chips = element('div', 'chips');
    for (const id of state.discovered) {
      chips.append(button(speciesName(id), () => { choose(id); renderPanel(); updateGuide(); },
        { className: 'chip', pressed: isPressed(id) }));
    }
    return chips;
  }

  // A small picture of a species, drawn once with the same blocks as in the game.
  function portrait(id, known) {
    const key = id + (known ? '' : '?');
    if (!portraits.has(key)) {
      const canvas = element('canvas', known ? 'portrait' : 'portrait unknown');
      canvas.width = 112;
      canvas.height = 112;
      const mini = createRenderer(canvas);
      Object.assign(mini.view, { tw: 56, th: 28, ox: 28, oy: 46 });
      mini.ctx.setTransform(2, 0, 0, 2, 0, 0);
      const species = game.speciesOf(state, id);
      flora(mini, -0.5, -0.5, 0, { shape: species.shape, color: tuning.botany.colors[species.color],
        accent: tuning.botany.colors[species.accent] }, known ? 1 : 0.99, 0);
      portraits.set(key, canvas);
    }
    return portraits.get(key);
  }

  const bonusText = (bonus) => {
    const [kind, value] = bonus.split(':');
    return kind === 'yield' ? '+' + Math.round(value * 100) + '% all yields' : value + ' suit color';
  };

  function launchExpedition() {
    if (!expeditionArmed) {
      expeditionArmed = true;
      renderPanel();
      return setTimeout(() => { expeditionArmed = false; renderPanel(); }, 4000);
    }
    expeditionArmed = false;
    const gained = game.newExpedition(state, Date.now());
    if (!gained) return;
    sound('success');
    resetScene();
    toast('New expedition! +' + gained + ' Star Seeds.');
  }

  // ---------- science: codex, lab bench, mineral kit ----------
  const STATUS_TEXT = { Checked: 'Source page read', Reported: 'From search results', Proposed: 'Hypothesis',
    Simplified: 'Game simplification', Fiction: 'Game fiction' };
  const TEST_LABEL = { streak: 'Streak plate', hardness: 'Hardness picks', luster: 'Luster', magnet: 'Magnet',
    acid: 'Dilute acid', color: 'Color' };
  const SCIENCE_TABS = ['Codex', 'Lab Bench', 'Minerals', 'Cabinet'];
  let scienceTab = SCIENCE_TABS[0];
  let codexSelected = null;
  let bench = null;
  let benchShown = null;
  let mineralRun = { round: -1, tests: [], note: '', last: null };

  function statusBadge(status) {
    const node = element('span', 'badge ' + status.toLowerCase(), STATUS_TEXT[status]);
    node.title = status === 'Checked' ? 'We opened the source page and read it.'
      : status === 'Reported' ? 'We saw this in search results and summaries, but did not open the page ourselves.'
        : status === 'Proposed' ? 'A scientific proposal that still needs testing.'
          : status === 'Simplified' ? 'The game bends reality here on purpose.' : 'Not real: invented for the game.';
    return node;
  }

  // A card that rests on several pages lists one name per link: names split by "; ", links by spaces.
  function sourceLine(item) {
    const urls = item.url ? item.url.split(' ') : [];
    const names = urls.length > 1 ? item.source.split('; ') : [item.source];
    const line = element('p', 'note source');
    line.append(urls.length > 1 ? 'Sources: ' : 'Source: ');
    names.forEach((name, i) => {
      if (i) line.append(' · ');
      if (!urls[i]) return line.append(name);
      const link = element('a', null, name);
      Object.assign(link, { href: urls[i], target: '_blank', rel: 'noopener noreferrer' });
      line.append(link);
    });
    return line;
  }

  function codexTab(body) {
    const open = new Set(game.codexOpen(state).map((e) => e.id));
    body.append(element('p', 'note', help['topic.science']));
    body.append(element('p', null, open.size + ' of ' + data.codex.length + ' entries unlocked · '
      + state.stats.codex + ' read'));
    for (const category of ['Biology', 'Geology', 'Reality Check']) {
      body.append(element('h3', null, category));
      for (const entry of data.codex.filter((e) => e.category === category)) {
        const card = element('div', 'card codex');
        if (!open.has(entry.id)) {
          card.append(element('p', 'locked', entry.title), element('p', 'note', 'Locked · ' + entry.hint));
          body.append(card);
          continue;
        }
        const isNew = !state.science.read[entry.id];
        const selected = codexSelected === entry.id;
        const head = button((isNew ? '● ' : '') + entry.title, () => {
          codexSelected = selected ? null : entry.id;
          if (game.readCodex(state, entry.id)) sound('collect');
          refresh();
        }, { className: 'btn ghost codexHead', pressed: selected, silent: false });
        card.append(head);
        if (selected) card.append(element('p', null, entry.text), statusBadge(entry.status), sourceLine(entry));
        body.append(card);
      }
    }
  }

  function startBench(id) {
    bench = { id, order: game.protocolOrder(state, id), next: 0, mistakes: 0, hint: false };
    benchShown = null;
    renderPanel();
  }

  function pickStep(index) {
    const def = data.protocols.find((p) => p.id === bench.id);
    if (index !== bench.next) {
      bench.mistakes += 1;
      bench.hint = bench.mistakes >= 2;
      sound('deny');
      return renderPanel();
    }
    bench.next += 1;
    bench.hint = false;
    if (bench.next < def.steps.length) {
      sound('collect');
      return renderPanel();
    }
    const { mistakes } = bench;
    const result = game.finishProtocol(state, bench.id);
    benchShown = bench.id;
    bench = null;
    sound('success');
    toast(def.title + ' complete'
      + (result.first ? ': +' + result.points + ' Research Points' : '')
      + (mistakes ? ' (' + mistakes + ' wrong ' + (mistakes === 1 ? 'try' : 'tries') + ')' : ' without a mistake') + '.');
    refresh();
  }

  function stepList(def, count) {
    const list = element('ol', 'steps');
    def.steps.slice(0, count).forEach((step) => {
      const li = element('li');
      li.append(element('strong', null, step.text), element('span', 'note', step.why));
      list.append(li);
    });
    return list;
  }

  function benchTab(body) {
    body.append(element('p', 'note', 'Put the steps of a real lab method in order. Wrong tries cost nothing. The first '
      + 'success pays Research Points, and every method shows why each step comes where it does.'));
    if (bench) {
      const def = data.protocols.find((p) => p.id === bench.id);
      body.append(element('h3', null, def.title), element('p', 'note', def.intro));
      body.append(element('p', null, 'Step ' + (bench.next + 1) + ' of ' + def.steps.length));
      if (bench.next) body.append(stepList(def, bench.next));
      const choices = element('div', 'stack');
      for (const index of bench.order.filter((i) => i >= bench.next)) {
        choices.append(button(def.steps[index].text, () => pickStep(index), { className: 'btn ghost step', silent: true }));
      }
      body.append(choices);
      if (bench.hint) {
        const words = def.steps[bench.next].text.split(' ').slice(0, 3).join(' ');
        body.append(element('p', 'note', 'Hint: the next step begins “' + words + '…”'));
      } else if (bench.mistakes) {
        body.append(element('p', 'note', 'Not yet. Think about what that step needs to have happened first.'));
      }
      body.append(button('Stop', () => { bench = null; renderPanel(); }, { className: 'btn ghost' }));
      return;
    }
    for (const category of ['Biology', 'Geology']) {
      body.append(element('h3', null, category));
      for (const def of data.protocols.filter((p) => p.category === category)) {
        const solved = state.science.protocols[def.id]?.solved;
        const card = element('div', 'card');
        card.append(element('p', null, (solved ? '✓ ' : '') + def.title));
        if (!game.unlockMet(state, def.unlock)) {
          card.append(element('p', 'note', 'Locked · ' + def.hint));
        } else {
          card.append(element('p', 'note', def.intro), statusBadge(def.status),
            button(solved ? 'Practice again' : 'Start · +' + def.points + ' Research Points', () => startBench(def.id),
              { className: solved ? 'btn ghost' : 'btn' }));
          if (solved) {
            const show = benchShown === def.id;
            card.append(button(show ? 'Hide steps' : 'Show steps', () => { benchShown = show ? null : def.id; renderPanel(); },
              { className: 'btn ghost' }));
            if (show) card.append(stepList(def, def.steps.length), sourceLine(def));
          }
        }
        body.append(card);
      }
    }
  }

  function mineralTab(body) {
    body.append(element('p', 'note', 'A sample from the reference collection sits on the bench. Run tests, compare them '
      + 'with the five candidates, then name it. Every test is free.'));
    const run = state.science.minerals;
    if (mineralRun.round !== run.round) mineralRun = { round: run.round, tests: [], note: '', last: mineralRun.last };
    if (mineralRun.last) {
      const m = data.minerals.find((x) => x.id === mineralRun.last.id);
      const card = element('div', 'card');
      card.append(element('p', null, 'Correct: ' + m.name + ' (+' + mineralRun.last.points + ' Research Points)'),
        element('p', 'note', m.fact), statusBadge(m.status), sourceLine(m));
      body.append(card);
    }
    const wait = game.mineralWait(state, Date.now());
    if (wait) {
      body.append(element('p', 'note', 'The next sample arrives in ' + timeText(wait) + '.'));
      return;
    }
    const sample = game.mineralCase(state);
    body.append(element('h3', null, 'Tests'));
    const chips = element('div', 'chips');
    for (const test of data.tuning.science.tests) {
      chips.append(button(TEST_LABEL[test], () => {
        if (!mineralRun.tests.includes(test)) mineralRun.tests.push(test);
        mineralRun.note = '';
        mineralRun.last = null;
        renderPanel();
      }, { className: 'chip', pressed: mineralRun.tests.includes(test) }));
    }
    body.append(chips);
    if (mineralRun.tests.length) {
      const table = element('dl', 'help');
      for (const test of mineralRun.tests) table.append(element('dt', null, TEST_LABEL[test]),
        element('dd', null, game.mineralTest(sample.id, test)));
      body.append(table);
    }
    body.append(element('h3', null, 'It is…'));
    const guesses = element('div', 'chips');
    for (const id of sample.candidates) {
      const m = data.minerals.find((x) => x.id === id);
      guesses.append(button(m.name, () => guessMineral(sample, id), { className: 'chip', silent: true }));
    }
    body.append(guesses);
    if (mineralRun.note) body.append(element('p', 'note', mineralRun.note));
  }

  function guessMineral(sample, id) {
    const result = game.identifyMineral(state, id, Date.now());
    if (!result) return;
    const name = data.minerals.find((m) => m.id === id).name;
    if (result.correct) {
      mineralRun.last = { id, points: result.points };
      sound('success');
      toast((result.first ? 'New mineral: ' : 'Identified: ') + name + ' (+' + result.points + ' Research Points)');
      return refresh();
    }
    sound('deny');
    const why = game.mineralConflict(sample.id, id, mineralRun.tests);
    mineralRun.note = why
      ? 'Not ' + name + ': the ' + TEST_LABEL[why.test].toLowerCase() + ' gave “' + why.seen + '”, but ' + name
        + ' gives “' + why.expected + '”.'
      : 'Not ' + name + ', but your tests so far cannot rule it out. Run another test.';
    renderPanel();
  }

  function cabinetTab(body) {
    const found = state.science.minerals.found;
    body.append(element('p', 'note', 'Minerals you have identified. Each shows what the tests would tell you.'));
    body.append(element('p', null, Object.keys(found).length + ' of ' + data.minerals.length + ' identified'));
    const list = element('div', 'cabinet');
    for (const m of data.minerals) {
      const has = found[m.id];
      const row = element('div', 'mineral');
      const swatch = element('span', 'swatch' + (has ? '' : ' unknown'));
      if (has) swatch.style.background = m.swatch;
      const text = element('div');
      text.append(element('strong', null, has ? m.name : '???'));
      if (has) {
        text.append(element('p', 'note', game.hardnessText(m.hardness) + ' · streak ' + m.streak.toLowerCase() + ' · '
          + m.luster.toLowerCase() + ' · ' + m.magnet.toLowerCase() + ' · ' + m.acid.toLowerCase()),
        element('p', 'note', m.fact), statusBadge(m.status), sourceLine(m));
      }
      row.append(swatch, text);
      list.append(row);
    }
    body.append(list);
  }

  // ---------- gene lab ----------
  function advanceGene() {
    const def = game.tickGene(state, Date.now());
    if (!def) return;
    sound('success');
    toast('Gene Lab: ' + def.name + ' is done.' + (def.kind === 'gel' ? ' Now read the gel.'
      : def.kind === 'finish' ? ' The new line is ready.' : ' The next step is waiting.'));
  }

  function openCard(card) {
    if (data.protocols.some((p) => p.id === card)) scienceTab = 'Lab Bench';
    else {
      scienceTab = 'Codex';
      codexSelected = card;
    }
    showPanel('science');
  }

  // A drawn gel: short DNA pieces run farther down than long ones.
  function gelPicture(sample) {
    const ladder = tuning.genomeProject.ladder;
    const [low, high] = [Math.log(ladder[0]), Math.log(ladder[ladder.length - 1])];
    const band = (size) => {
      const node = element('i');
      node.style.top = 6 + 84 * ((high - Math.log(size)) / (high - low)) + '%';
      return node;
    };
    const gel = element('div', 'gel');
    const rule = element('div', 'lane ladder');
    for (const size of ladder) {
      const mark = band(size);
      mark.append(element('em', null, String(size)));
      rule.append(mark);
    }
    rule.append(element('b', null, 'Ladder'));
    gel.append(rule);
    sample.lanes.forEach((size, i) => {
      const lane = button('', () => {
        const result = game.pickLane(state, i);
        if (!result) return;
        sound(result.correct ? 'success' : 'deny');
        gelNote = result.correct ? '' : 'Lane ' + (i + 1) + ' is not it. Its band ' + (result.longer
          ? 'stayed higher up, so that piece is longer than ' : 'ran farther down, so that piece is shorter than ')
          + sample.target + ' bp.';
        refresh();
      }, { className: 'lane', silent: true });
      lane.setAttribute('aria-label', 'Lane ' + (i + 1) + ', band at ' + size + ' base pairs');
      lane.append(band(size), element('b', null, 'Lane ' + (i + 1)));
      gel.append(lane);
    });
    return gel;
  }

  function genomeTab(body) {
    advanceGene();
    const rules = tuning.geneSplice;
    const status = game.geneStatus(state, Date.now());
    const factor = game.multiplier(state, rules.affectsPrefix);
    body.append(element('p', null, 'Genome level ' + state.spliceLevel + ' of ' + rules.maxLevel
      + ' · Biomass yield x' + factor.toFixed(2)));
    if (status.done) return body.append(element('p', 'note', 'The genome is fully improved.'));
    body.append(element('p', 'note', 'Finish all ' + data.geneSteps.length + ' steps to reach level '
      + (state.spliceLevel + 1) + ' (x' + (factor * rules.yieldMultiplier).toFixed(2) + ').'));
    const list = element('ol', 'pipeline');
    data.geneSteps.forEach((step, i) => {
      const li = element('li', i < status.index ? 'done' : i === status.index ? 'current' : null,
        (i < status.index ? '✓ ' : '') + step.name);
      list.append(li);
    });
    body.append(list);

    const { def, phase } = status;
    body.append(element('h3', null, 'Step ' + (status.index + 1) + ' of ' + data.geneSteps.length + ': ' + def.name),
      element('p', null, def.what));
    // What to do comes first; the explanation sits below it.
    if (phase === 'idle') {
      const short = Object.keys(status.missing);
      body.append(button('[' + def.action + ']', () => {
        gelNote = '';
        if (game.runGene(state, Date.now())) sound('splice');
        refresh();
      }, { disabled: short.length > 0, silent: true }));
      body.append(element('p', 'note', 'Costs ' + costText(def.costs) + ' · takes ' + def.seconds + ' s'
        + (short.length ? '. Still needed: ' + costText(status.missing) + '.' : '.')));
      for (const row of short) body.append(element('p', 'note', resourceName(row) + ': ' + help[row]));
    } else if (phase === 'running') {
      body.append(progressBar(status.share), element('p', 'note', 'Working… ' + timeText(status.wait) + ' left. '
        + 'It carries on while you do something else.'));
    } else if (def.kind === 'gel') {
      const sample = game.gelCase(state);
      body.append(element('p', null, 'Your gene is ' + sample.target + ' bp long (bp = base pairs). '
        + 'Tap the lane whose band sits level with ' + sample.target + ' on the ladder.'), gelPicture(sample));
      if (gelNote) body.append(element('p', 'note', gelNote));
    } else {
      body.append(button('[Plant the New Line]', () => {
        if (game.finishGene(state, Date.now())) {
          sound('upgrade');
          toast('Genome level ' + state.spliceLevel + '! Biomass yield increased.');
          burst(5.8, 0.7, 1.6, ['#a5e6b4', '#d9b8ee'], 22);
        }
        refresh();
      }, { silent: true }));
    }
    body.append(element('p', 'note', 'What happens: ' + def.why));
    if (def.card) {
      body.append(button('How it works for real', () => openCard(def.card), { className: 'btn ghost small' }));
    }
  }

  function crossTab(body) {
    body.append(element('p', 'note', 'Mix two of your species. The child takes traits from both, and no two hybrids '
      + 'are alike.'));
    const known = state.discovered.includes(cross.a) && state.discovered.includes(cross.b);
    if (!known) cross = { a: state.discovered.includes(cross.a) ? cross.a : null, b: null };
    body.append(element('h3', null, '1. Choose the first parent'),
      speciesChips((id) => id === cross.a, (id) => { cross = { a: id, b: cross.b === id ? null : cross.b }; }));
    body.append(element('h3', null, '2. Choose the second parent'),
      speciesChips((id) => id === cross.b, (id) => { cross = { a: cross.a === id ? null : cross.a, b: id }; }));
    body.append(element('h3', null, '3. Check the preview'));
    const preview = game.crossPreview(state, cross.a, cross.b);
    const blocker = game.crossBlocker(state, cross.a, cross.b);
    if (!preview) body.append(element('p', 'note', blocker));
    else {
      const pair = element('div', 'pair');
      pair.append(portrait(cross.a, true), element('span', null, '×'), portrait(cross.b, true));
      const facts = element('ul', 'fleet');
      for (const line of [
        'Gives ' + preview.yield[0] + ' to ' + preview.yield[1] + ' ' + resourceName(BIOMASS) + ' per harvest',
        'Ripe after ' + timeText(preview.grow[0]) + ' to ' + timeText(preview.grow[1]),
        'Shape: ' + preview.shapes.join(' or ') + ' · colors ' + preview.color + ' and ' + preview.accent,
        Math.round(preview.mutationChance * 100) + '% chance of a mutation with a new shape or color',
        'Generation ' + preview.generation + ' of ' + tuning.botany.maxGeneration,
      ]) facts.append(element('li', null, line));
      body.append(pair, facts);
    }
    body.append(element('h3', null, '4. Cross them'));
    const price = preview ? game.crossCost(state, cross.a, cross.b) : {};
    const short = game.missingFor(state, price);
    body.append(button('[Crossbreed Species]', () => {
      newHybrid = game.crossbreed(state, cross.a, cross.b);
      if (newHybrid) {
        cross = { a: null, b: null };
        selectedSeed = newHybrid.id;
        sound('splice');
        toast('New species: ' + newHybrid.name);
        burst(5.8, 0.7, 1.6, [tuning.botany.colors[newHybrid.color], tuning.botany.colors[newHybrid.accent]], 26);
      }
      refresh();
    }, { disabled: !preview || Object.keys(short).length > 0, silent: true }));
    if (preview) {
      body.append(element('p', 'note', 'Costs ' + costText(price)
        + (Object.keys(short).length ? '. Still needed: ' + costText(short) : '') + '.'));
    }
    if (newHybrid) {
      const card = element('div', 'card');
      card.append(portrait(newHybrid.id, true), element('p', null, 'New: ' + newHybrid.name
        + (newHybrid.mutated ? ' · Mutation!' : '')), element('p', 'note', 'Ripe in ' + timeText(newHybrid.grow)
        + ', gives ' + game.harvestAmount(state, newHybrid.id) + ' ' + resourceName(BIOMASS) + '.'),
      button('Plant it in the Greenhouse', () => showPanel('greenhouse'), { className: 'btn ghost' }));
      body.append(card);
    }
  }

  function sequencerTab(body) {
    body.append(element('p', 'note', 'Sequencing means reading the order of the four bases A, C, G and T. '
      + 'Repeat the sequence to earn Research Points and speed up growing plants.'));
    const open = game.sequencerOpen(state);
    if (!open) body.append(element('p', null, 'Locked. Finish one Genome Project first.'));
    body.append(button('Open Sequencer', () => showPanel('sequencer'), { disabled: !open }));
    body.append(element('h3', null, 'Lab Bench'), element('p', 'note', 'Practice real lab methods such as DNA '
      + 'extraction and PCR.'), button('Open Lab Bench', () => { scienceTab = 'Lab Bench'; showPanel('science'); },
      { className: 'btn ghost' }));
  }

  // ---------- missions ----------
  function researchCard(id) {
    const def = data.research[id];
    const card = element('div', 'card');
    const blocker = game.researchBlocker(state, id);
    const price = def.points + ' points' + (Object.keys(def.costs).length ? ', ' + costText(def.costs) : '');
    card.append(button('[Research ' + def.name + ']', () => {
      if (game.research(state, id, Date.now())) {
        sound('success');
        toast(def.name + ' researched.');
        $('actions').dataset.built = '';
      }
      refresh();
    }, { disabled: !!blocker, className: blocker ? 'btn ghost' : 'btn' }));
    card.append(element('p', 'note', def.text + ' Costs ' + price + '.' + (blocker ? ' ' + blocker : '')));
    return card;
  }

  const panels = {
    science(body) {
      const tabs = element('div', 'chips');
      for (const tab of SCIENCE_TABS) {
        tabs.append(button(tab + (tab === 'Codex' && game.codexNew(state).length ? ' (' + game.codexNew(state).length + ')' : ''),
          () => { scienceTab = tab; renderPanel(); $('sheet').scrollTop = 0; },
          { className: 'chip', pressed: scienceTab === tab }));
      }
      body.append(tabs);
      ({ Codex: codexTab, 'Lab Bench': benchTab, Minerals: mineralTab, Cabinet: cabinetTab })[scienceTab](body);
      return 'Science';
    },

    sound(body) {
      body.append(element('p', 'note', help['topic.sound']));
      const toggle = (label, key) => button(label + ': ' + (audio.settings[key] ? 'On' : 'Off'), () => {
        audio.set(key, !audio.settings[key]);
        renderPanel();
      }, { className: 'btn ghost', pressed: audio.settings[key] });
      const stack = element('div', 'stack');
      stack.append(toggle('Sound', 'on'), toggle('Ambience', 'ambience'));
      body.append(stack);
      const choices = (title, key, options) => {
        body.append(element('h3', null, title));
        const chips = element('div', 'chips');
        for (const [name, value] of options) {
          chips.append(button(name, () => { audio.set(key, value); renderPanel(); },
            { className: 'chip', pressed: audio.settings[key] === value }));
        }
        body.append(chips);
      };
      choices('Volume', 'volume', Object.entries(VOLUMES));
      choices('Sound Set', 'set', [['Synth', 'synth'], ['Recorded', 'recorded']]);

      body.append(element('h3', null, 'Compare'));
      const list = element('div', 'compare');
      for (const [id, def] of Object.entries(data.sounds).filter(([id]) => audio.recorded(id))) {
        list.append(element('span', null, def.name),
          button('Synth', () => audio.play(id, 'synth'), { className: 'chip', silent: true }),
          button('Recorded', () => audio.play(id, 'recorded'), { className: 'chip', silent: true }));
      }
      body.append(list);
      body.append(element('h3', null, 'Synth only'));
      const chips = element('div', 'chips');
      for (const [id, def] of Object.entries(data.sounds).filter(([id, def]) => !audio.recorded(id) && !def.loop)) {
        chips.append(button(def.name, () => audio.play(id, 'synth'), { className: 'chip', silent: true }));
      }
      body.append(chips);
      return 'Sound';
    },

    sequencer(body) {
      body.append(button('Back to Gene Lab', () => showPanel('lab'), { className: 'btn ghost small' }));
      body.append(element('p', 'note', help['station.sequencer']));
      if (!game.sequencerOpen(state)) {
        body.append(element('p', null, 'Locked. Finish one Genome Project first.'));
        return 'Gene Sequencer';
      }
      const run = state.sequencer;
      const wait = game.sequencerWait(state, Date.now());
      body.append(element('p', null, 'Level ' + (run.level + 1) + ' · ' + game.sequenceFor(state).length + ' bases'));
      const pads = element('div', 'bases');
      BASES.forEach((letter, value) => {
        const node = button(letter, () => pressBase(value),
          { className: 'base base-' + value + (seq?.lit === value ? ' lit' : ''), silent: true });
        node.setAttribute('aria-disabled', seq?.phase !== 'repeat');
        pads.append(node);
      });
      body.append(pads);
      body.append(element('p', 'note', !seq ? (wait ? 'Ready again in ' + timeText(wait) + '.' : 'Ready.')
        : seq.phase === 'watch' ? 'Watch the sequence.'
          : 'Your turn: ' + seq.input + '/' + seq.values.length + ' (keys 1 to 4 work too).'));
      body.append(button(seq ? 'Running…' : 'Start Sequencing', startSequence, { disabled: !!seq || wait > 0 }));
      return 'Gene Sequencer';
    },

    daily(body) {
      body.append(element('p', 'note', help['station.daily']));
      const status = game.dailyStatus(state, Date.now());
      const rewards = tuning.daily.rewards;
      const list = element('ol', 'days');
      rewards.forEach((reward, i) => {
        const current = (status.streak - 1) % rewards.length === i;
        list.append(element('li', current ? 'today' : null, gainText(reward.items)
          + (reward.points ? ', +' + reward.points + ' Research Points' : '')));
      });
      body.append(list);
      body.append(button(status.ready ? 'Claim Delivery · day ' + status.streak
        : 'Next delivery in ' + timeText(status.wait), claimDelivery, { disabled: !status.ready, silent: true }));
      return 'Daily Delivery';
    },

    trader(body) {
      body.append(element('p', 'note', help['station.trader']));
      const visit = game.traderVisit(state, Date.now());
      if (!visit) {
        body.append(element('p', null, 'The trader has left.'));
        return 'Trader';
      }
      body.append(element('p', null, 'Leaving in ' + timeText(visit.leavesIn) + '.'));
      for (const offer of visit.offers) {
        const card = element('div', 'card');
        const gets = [];
        if (Object.keys(offer.get).length) gets.push(costText(offer.get));
        if (offer.points) gets.push(offer.points + ' Research Points');
        if (offer.species) {
          const species = data.flora[offer.species];
          gets.push(species.name + ' seed (ripe in ' + timeText(species.grow) + ', ' + species.yield + ' Biomass)');
          card.append(portrait(offer.species, true));
        }
        card.append(element('p', null, 'You get: ' + gets.join(', ')),
          element('p', 'note', 'You give: ' + costText(offer.give)));
        const sold = game.traded(state, offer);
        card.append(button(sold ? 'Done' : 'Trade', () => {
          if (game.trade(state, offer.id, Date.now())) { sound('collect'); toast('Deal!'); }
          refresh();
        }, { disabled: sold || Object.keys(game.missingFor(state, offer.give)).length > 0 }));
        body.append(card);
      }
      return 'Trader';
    },

    message(body, message) {
      body.append(element('h3', null, message.title), element('p', null, message.text),
        button('Close', () => { closePanel(); refresh(); }));
      return 'Incoming Transmission';
    },

    logbook(body) {
      body.append(element('p', 'note', help['station.logbook']));
      const known = Object.keys(data.flora).filter((id) => state.discovered.includes(id)).length;
      body.append(element('h3', null, 'Herbarium ' + known + '/' + Object.keys(data.flora).length
        + (state.hybrids.length ? ' + ' + state.hybrids.length + ' hybrids' : '')));
      const grid = element('div', 'herbarium');
      for (const id of Object.keys(data.flora).concat(state.hybrids.map((h) => h.id))) {
        const found = state.discovered.includes(id);
        const home = data.flora[id]?.home;
        const cell = element('figure', state.radiantFound[id] ? 'golden' : null);
        cell.append(portrait(id, found), element('figcaption', null, found ? speciesName(id)
          : home === 'Trader' ? 'Sold by the trader' : 'Grows on ' + data.sectors[home].name));
        grid.append(cell);
      }
      body.append(grid);

      const done = data.achievements.filter((a) => state.achievements[a.id]).length;
      body.append(element('h3', null, 'Achievements ' + done + '/' + data.achievements.length));
      const list = element('dl', 'help');
      for (const a of data.achievements) {
        const got = state.achievements[a.id];
        list.append(element('dt', got ? 'earned' : null, (got ? '★ ' : '') + a.name),
          element('dd', null, a.text + ' ' + (got ? '' : Math.min(game.statValue(state, a.stat), a.target) + '/'
            + a.target + '. ') + 'Reward: ' + bonusText(a.bonus) + '.'));
      }
      body.append(list);

      const suits = game.unlockedSuits(state);
      if (suits.length) {
        body.append(element('h3', null, 'Suit Color'));
        const chips = element('div', 'chips');
        for (const color of [null, ...suits]) {
          chips.append(button(color || 'Standard', () => { state.suit = color; refresh(); },
            { className: 'chip', pressed: (state.suit || null) === color }));
        }
        body.append(chips);
      }

      body.append(element('h3', null, 'New Expedition'), element('p', 'note', help['topic.expedition']));
      if (state.starSeeds) {
        body.append(element('p', null, 'Star Seeds: ' + state.starSeeds + ' (+'
          + Math.round(state.starSeeds * tuning.expedition.yieldPerStarSeed * 100) + '% all yields)'));
      }
      if (game.canExpedition(state)) {
        const gain = game.starSeedsFor(state);
        body.append(button(expeditionArmed ? 'Click again: machines and resources are left behind'
          : '[Launch New Expedition] +' + gain + ' Star Seeds', launchExpedition));
      } else {
        body.append(element('p', 'note', 'Unlock ' + data.research[tuning.expedition.requires].name + ' first.'));
      }

      const read = data.story.filter((m) => state.story.read.includes(m.id));
      if (read.length) {
        body.append(element('h3', null, 'Messages'));
        const log = element('dl', 'help');
        for (const m of read) log.append(element('dt', null, m.title), element('dd', null, m.text));
        body.append(log);
      }
      return 'Logbook';
    },

    welcome(body) {
      body.append(element('p', null, 'You are the botanist of a small research ship, still parked on Earth.'));
      const list = element('ul', 'fleet');
      for (const line of ['Start at Earth Base: gather ore, build machines, take seeds.',
        'Aboard the ship you grow plants and improve their genes.',
        'Research opens one world after another, and every jump costs fuel.',
        'Machines keep working while you are away.']) {
        list.append(element('li', null, line));
      }
      body.append(list);
      const actions = element('div', 'stack');
      actions.append(button('Start Tutorial', () => { tutorial.start(state); closePanel(); refresh(); }));
      actions.append(button('Play without it', () => { tutorial.skip(state); closePanel(); refresh(); },
        { className: 'btn ghost' }));
      body.append(actions);
      return 'Welcome aboard';
    },

    news(body) {
      const list = element('ul', 'fleet');
      const lines = ['A start planet: new games begin at Earth Base.',
        'Flight plan: worlds open one after another through research, and jumps cost Energy Cells.',
        'The Gene Lab now explains every step: a five-step Genome Project and a preview before crossbreeding.',
        'Tap the goal line at the top to see your whole journey.'];
      if (!(newsSince >= 4)) {
        lines.push('Also new: the Science panel, sound, stardust, the Gene Sequencer, furnishings and a daily delivery.');
      }
      for (const line of lines) list.append(element('li', null, line));
      body.append(list, element('p', 'note', 'Your save keeps the worlds you could already reach. To play the new '
        + 'beginning, start over from the button below; that erases this save.'));
      const actions = element('div', 'stack');
      actions.append(button('Keep playing', () => { closePanel(); refresh(); }));
      actions.append(button(restartArmed ? 'Click again to erase this save' : 'Start over at Earth Base', () => {
        if (!restartArmed) {
          restartArmed = true;
          return renderPanel();
        }
        restartArmed = false;
        newGame();
      }, { className: 'btn ghost' }));
      body.append(actions);
      return "What's New";
    },

    journey(body) {
      body.append(element('p', 'note', 'Your way from Earth Base to a new star, one step at a time.'));
      const goals = game.journey(state);
      const current = goals.find((goal) => !goal.done);
      const chapters = [...new Set(goals.map((goal) => goal.chapter))];
      const now = current ? chapters.indexOf(current.chapter) : chapters.length;
      chapters.forEach((chapter, i) => {
        const part = goals.filter((goal) => goal.chapter === chapter);
        const done = part.filter((goal) => goal.done).length;
        body.append(element('h3', null, (i + 1) + ' · ' + chapter + (done === part.length ? ' ✓' : '')));
        if (i > now && !done) return body.append(element('p', 'note', part.length + ' steps · opens later'));
        const list = element('ul', 'journey');
        for (const goal of part) {
          const active = goal === current;
          const li = element('li', goal.done ? 'done' : active ? 'current' : 'todo');
          li.append(element('span', null, (goal.done ? '✓ ' : active ? '▶ ' : '○ ') + goal.title
            + (active && goal.progress ? ' (' + goal.progress + ')' : '')));
          if (active) li.append(element('span', 'note', goal.how));
          list.append(li);
        }
        body.append(list);
      });
      return 'Journey';
    },

    greenhouse(body) {
      const now = Date.now();
      body.append(element('p', 'note', help['station.greenhouse']));
      if (!state.discovered.includes(selectedSeed)) selectedSeed = state.discovered[0];
      body.append(element('h3', null, 'Seed Vault'),
        speciesChips((id) => id === selectedSeed, (id) => { selectedSeed = id; }));
      const chosen = game.speciesOf(state, selectedSeed);
      body.append(element('p', 'note', chosen.name + ': ripe in ' + timeText(chosen.grow) + ', gives '
        + game.harvestAmount(state, selectedSeed) + ' ' + resourceName(BIOMASS) + '.'));
      const indices = [...Array(game.planterCount(state)).keys()];
      const empty = indices.filter((i) => !state.planters[i]);
      const ripe = indices.filter((i) => game.growth(state, i, now) === 1);
      const actions = element('div', 'stack');
      actions.append(button('Plant all free planters (' + empty.length + ')', () => plantSeeds(empty),
        { disabled: !empty.length, guide: 'plant.all' }));
      actions.append(button('Plant one', () => plantSeeds(empty.slice(0, 1)),
        { disabled: !empty.length, className: 'btn ghost' }));
      actions.append(button('Harvest ripe (' + ripe.length + ')', () => harvestAll(ripe),
        { disabled: !ripe.length, className: 'btn ghost' }));
      body.append(actions);
      for (const i of indices) {
        const planter = state.planters[i];
        const share = game.growth(state, i, now);
        body.append(element('p', 'note', 'Planter ' + (i + 1) + ': ' + (planter
          ? speciesName(planter.species) + (share === 1 ? ' · ripe' : ' · ' + Math.floor(share * 100) + '%') : 'empty')));
        if (planter) body.append(progressBar(share));
      }
      if (game.hasDrone(state)) body.append(element('p', 'note', 'Harvest Drone: active.'));
      return 'Greenhouse';
    },

    missions(body) {
      body.append(element('p', 'note', help['station.missions']));
      const daily = game.dailyStatus(state, Date.now());
      body.append(button(daily.ready ? 'Claim Daily Delivery' : 'Daily Delivery in ' + timeText(daily.wait),
        () => showPanel('daily'), { className: daily.ready ? 'btn' : 'btn ghost' }));
      body.append(element('p', null, 'Research Points: ' + state.research.points));
      body.append(element('h3', null, 'Contracts'));
      for (const contract of state.contracts.active) {
        const status = game.contractStatus(state, contract);
        const card = element('div', 'card');
        const reward = Object.keys(status.def.reward).length ? ', ' + gainText(status.def.reward) : '';
        card.append(element('p', null, status.def.text + ' · ' + status.have + '/' + status.amount),
          progressBar(status.have / status.amount),
          element('p', 'note', 'Reward: ' + status.def.points + ' Research Points' + reward));
        card.append(button(status.delivers ? 'Deliver' : 'Claim', () => {
          const done = game.claim(state, contract.id);
          if (done) { sound('success'); toast('Contract complete: +' + done.points + ' Research Points.'); }
          refresh();
        }, { disabled: !status.ready }));
        body.append(card);
      }
      const ids = Object.keys(data.research);
      const isRoute = (id) => data.research[id].effect.startsWith('unlock:');
      body.append(element('h3', null, 'Flight Routes'));
      let shownNext = false;
      for (const id of ids.filter(isRoute)) {
        const def = data.research[id];
        const world = data.sectors[def.effect.split(':')[1]].name;
        if (game.has(state, id)) body.append(element('p', 'note', '✓ ' + def.name + ': ' + world + ' is open.'));
        else if (!shownNext) { body.append(researchCard(id)); shownNext = true; }
        else body.append(element('p', 'note', 'Later: ' + world + ' (' + def.name + ')'));
      }
      body.append(element('h3', null, 'Ship Upgrades'));
      const done = (id) => (game.has(state, id) ? 1 : 0);
      for (const id of ids.filter((key) => !isRoute(key)).sort((a, b) => done(a) - done(b))) {
        const def = data.research[id];
        if (done(id)) body.append(element('p', 'note', '✓ ' + def.name + ': ' + def.text));
        else body.append(researchCard(id));
      }
      return 'Missions';
    },

    help(body) {
      const section = (title, entries) => {
        body.append(element('h3', null, title));
        const list = element('dl', 'help');
        for (const [name, text] of entries) list.append(element('dt', null, name), element('dd', null, text));
        body.append(list);
      };
      section('Basics', [['Controls', help['topic.controls']], ['Idle production', help['topic.offline']],
        ['Plants', help['topic.plants']], ['Upgrades', help['topic.upgrades']], ['Meteorites', help['topic.meteors']],
        ['Gravity', help['topic.gravity']], ['Hull', help['topic.hull']], ['World events', help['topic.events']],
        ['Radiant plants', help['topic.radiant']], ['New expedition', help['topic.expedition']],
        ['Stardust', help['topic.stardust']], ['Travel', help['topic.travel']], ['Genome Project', help['topic.genome']], ['Sound', help['topic.sound']], ['Science', help['topic.science']]]);
      section('Ship', stations.filter((s) => s.id).map((s) => [s.label, help['station.' + s.id]])
        .concat([['Missions', help['station.missions']], ['Logbook', help['station.logbook']],
          ['Trader', help['station.trader']], ['Gene Sequencer', help['station.sequencer']],
          ['Furnishings', help['station.furnishings']], ['Daily Delivery', help['station.daily']]]));
      section('Machines', Object.entries(data.machines).map(([row, def]) => [def.name, help[row]]));
      section('Resources', Object.entries(data.resources).map(([row, def]) => [def.name, help[row]]));
      body.append(button('Restart Tutorial', () => { tutorial.start(state); closePanel(); refresh(); },
        { className: 'btn ghost' }));
      return 'Help';
    },

    pilot(body) {
      body.append(element('p', 'note', help['station.pilot']));
      const fuel = tuning.travel.refuelResource;
      if (selectedDestination === state.location) selectedDestination = null;
      const blocker = selectedDestination ? game.jumpBlocker(state, selectedDestination) : '';
      body.append(element('p', null, 'Fuel: ' + (state.ledger[fuel] || 0) + ' ' + resourceName(fuel)));
      if (selectedDestination) {
        const price = game.tripCost(selectedDestination);
        body.append(element('p', 'note', data.sectors[selectedDestination].name + ' · gravity '
          + game.gravity(selectedDestination).toFixed(2) + ' g · '
          + (Object.keys(price).length ? 'fuel ' + costText(price) : 'free flight')
          + (blocker ? ' · ' + blocker : '')));
      }
      body.append(button('[Initialize Jump Drive]', startJump,
        { disabled: !selectedDestination || !!blocker, guide: 'jump.start' }));
      const choose = (row) => button('[Destination: ' + data.sectors[row].name + ']', () => {
        selectedDestination = row;
        renderPanel();
        updateGuide();
        $('sheet').scrollTop = 0;
      }, { className: 'btn ghost', pressed: selectedDestination === row, guide: 'dest.' + row });
      if (state.location !== hubRow) body.append(choose(hubRow));

      body.append(element('h3', null, 'Flight Plan'));
      let shownLock = false;
      for (const row of Object.keys(data.sectors).filter((r) => r !== hubRow)) {
        const def = data.sectors[row];
        const lock = game.lockOf(state, row);
        // Only the next closed world is described; the ones behind it stay a single line.
        if (lock && shownLock) {
          body.append(element('p', 'note card', '🔒 ' + def.name));
          continue;
        }
        const card = element('div', 'card');
        const here = state.location === row;
        card.append(element('p', null, (lock ? '🔒 ' : '') + def.name + (here ? ' · you are here' : '')),
          element('p', 'note', data.routes[row].summary));
        const native = game.nativeOf(row);
        const price = game.tripCost(row);
        card.append(element('p', 'note', 'Gravity ' + game.gravity(row).toFixed(2) + ' g · Machines: '
          + def.allowed.map((id) => data.machines[id].name).join(', ') + ' · Wild plant: '
          + (state.discovered.includes(native) ? data.flora[native].name : 'unknown') + ' · Fuel: '
          + (Object.keys(price).length ? costText(price) : 'free')));
        if (lock) {
          shownLock = true;
          const need = data.research[lock];
          card.append(element('p', 'note', 'Locked. Research ' + need.name + ' first: ' + need.points
            + ' Research Points' + (Object.keys(need.costs).length ? ', ' + costText(need.costs) : '') + '.'),
          button('Open Research', () => showPanel('missions'), { className: 'btn ghost' }));
        } else if (!here) {
          card.append(choose(row));
        }
        body.append(card);
      }

      const rules = tuning.travel;
      body.append(element('h3', null, 'Fuel by Hand'), element('p', 'note', 'Thermal Generators are the steady '
        + 'source. In a pinch, turn Iron Ore into fuel.'));
      body.append(button('Refuel: ' + costText(rules.refuelCost) + ' → ' + rules.refuelAmount + ' ' + resourceName(fuel),
        () => {
          if (game.refuel(state)) sound('collect');
          refresh();
        }, { className: 'btn ghost', disabled: Object.keys(game.missingFor(state, rules.refuelCost)).length > 0,
          silent: true }));
      body.append(button(autopilotText(), () => { state.autopilot = !state.autopilot; refresh(); },
        { className: 'btn ghost', pressed: state.autopilot }));
      body.append(element('p', 'note', 'Autopilot reduces hull wear per jump.'));
      return 'Navigation';
    },

    lab(body) {
      body.append(element('p', 'note', help['station.lab']));
      const tabs = element('div', 'chips');
      for (const tab of LAB_TABS) {
        tabs.append(button(tab, () => { labTab = tab; renderPanel(); $('sheet').scrollTop = 0; },
          { className: 'chip', pressed: labTab === tab }));
      }
      body.append(tabs);
      ({ Genome: genomeTab, Crossbreed: crossTab, Sequencer: sequencerTab })[labTab](body);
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
      body.append(element('h3', null, 'Furnishings'), element('p', 'note', help['station.furnishings']));
      for (const def of data.decor) {
        const card = element('div', 'card');
        card.append(furnishingPicture(def), element('p', null, def.name), element('p', 'note', def.text));
        if (state.decor[def.id]) {
          card.append(element('p', 'note', 'On board.'));
        } else {
          const short = game.missingFor(state, def.costs);
          card.append(button('Buy · ' + costText(def.costs), () => buyFurnishing(def),
            { disabled: Object.keys(short).length > 0, className: 'btn ghost', silent: true }));
        }
        body.append(card);
      }
      return 'Cargo Terminal';
    },

    workshop(body) {
      const rules = tuning.hull;
      body.append(element('p', 'note', help['station.workshop']));
      body.append(element('p', null, hullText()));
      body.append(element('p', 'note', 'Below ' + rules.lowThreshold + '% the jump drive charges slower.'));
      body.append(button('Repair +' + rules.repairAmount + '% (' + costText(rules.repairCost) + ')', () => {
        if (game.repair(state)) {
          sound('upgrade');
          burst(0.6, 5.5, 0.9, ['#f6d37a', '#f4efe6'], 16);
        }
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
        sound(amount ? 'collect' : 'deny');
        if (amount) celebrate(machine, amount);
        refresh();
        if (amount) emit('collected');
      }));
      const top = game.maxLevel(state);
      body.append(element('p', null, 'Level ' + machine.level + ' of ' + top + '.'));
      if (machine.level < top) {
        const price = game.upgradeCost(machine);
        const short = game.missingFor(state, price);
        body.append(button('[Upgrade to Level ' + (machine.level + 1) + ']', () => {
          if (game.upgrade(state, machine, Date.now())) {
            sound('upgrade');
            const pad = sector.pads[machine.pad];
            burst(pad.x + 0.5, pad.y + 0.5, groundAt(pad.x, pad.y) + 1, ['#f6d37a', '#f4efe6'], 20);
          }
          refresh();
        }, { disabled: Object.keys(short).length > 0, className: 'btn ghost' }));
        body.append(element('p', 'note', 'Cost: ' + costText(price)
          + (Object.keys(short).length ? '. Still needed: ' + costText(short) : '') + '.'));
      }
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
    sound('deploy');
    toast(data.machines[row].name + ' deployed.');
    refresh();
    emit('built');
  }

  // ---------- jump drive ----------
  function startJump() {
    if (jump || !selectedDestination || selectedDestination === state.location) return;
    const blocker = game.jumpBlocker(state, selectedDestination);
    if (blocker) { sound('deny'); return toast(blocker); }
    // The hop between the ship and Earth Base is a short shuttle ride, not a jump.
    const shuttle = game.isShuttle(state.location, selectedDestination);
    jump = { row: selectedDestination, shuttle, started: performance.now(),
      seconds: game.jumpSeconds(state, selectedDestination), caught: 0 };
    closePanel();
    sound(shuttle ? 'launch' : 'jump');
    $('jumpTitle').textContent = !shuttle ? 'Jump drive charging'
      : jump.row === hubRow ? 'Shuttle to the ship' : 'Shuttle to the surface';
    if (shuttle) {
      $('motes').textContent = '';
      $('moteCount').textContent = '';
    } else {
      scatterMotes(jump.seconds);
    }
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
      const { row, caught } = jump;
      game.arrive(state, row, Date.now());
      jump = null;
      $('motes').textContent = '';
      selectedDestination = null;
      $('jumpOverlay').hidden = true;
      enterLocation();
      // Steps like "be on Mars" are satisfied by the new location itself.
      emit('arrived');
      if (caught) toast('Caught ' + caught + ' Stardust.');
      save();
    }, jump.seconds * 1000);
  }

  // Stars to tap while the drive charges. They stay clear of the text in the middle.
  function scatterMotes(seconds) {
    const rules = tuning.stardust;
    const box = $('motes');
    box.textContent = '';
    $('moteCount').textContent = 'Catch the stardust!';
    for (let i = 0; i < rules.motesPerJump; i++) {
      const golden = Math.random() < rules.goldenChance;
      const node = element('button', golden ? 'mote golden' : 'mote');
      node.type = 'button';
      node.setAttribute('aria-label', golden ? 'Golden stardust' : 'Stardust');
      node.style.left = 6 + ((i + Math.random() * 0.7) / rules.motesPerJump) * 80 + '%';
      node.style.top = (i % 2 ? 8 + Math.random() * 16 : 68 + Math.random() * 16) + '%';
      node.style.animationDelay = (i * seconds * 0.5) / rules.motesPerJump + 's';
      for (const type of ['pointerdown', 'click']) node.addEventListener(type, () => catchMote(node));
      box.append(node);
    }
  }

  function catchMote(node) {
    if (!jump || !node.isConnected) return;
    jump.caught += game.catchStardust(state, node.classList.contains('golden'));
    node.remove();
    sound('star');
    $('moteCount').textContent = 'Stardust +' + jump.caught;
  }

  // ---------- gene sequencer ----------
  function abortSequence() {
    seq?.timers.forEach(clearTimeout);
    seq = null;
  }

  function startSequence() {
    if (game.sequencerWait(state, Date.now())) return;
    abortSequence();
    seq = { values: game.sequenceFor(state), phase: 'watch', input: 0, lit: -1, timers: [] };
    const step = tuning.sequencer.stepSeconds * 1000;
    const later = (ms, action) => seq.timers.push(setTimeout(() => { action(); renderPanel(); }, ms));
    seq.values.forEach((value, i) => {
      later(500 + i * step, () => { seq.lit = value; sound('tone' + (value + 1)); });
      later(500 + i * step + step * 0.7, () => { seq.lit = -1; });
    });
    later(500 + seq.values.length * step, () => { seq.phase = 'repeat'; });
    renderPanel();
  }

  function pressBase(value) {
    if (!seq || seq.phase !== 'repeat') return;
    sound('tone' + (value + 1));
    if (value !== seq.values[seq.input]) return endSequence(false);
    seq.input += 1;
    if (seq.input === seq.values.length) return endSequence(true);
    seq.lit = value;
    seq.timers.push(setTimeout(() => { if (seq) seq.lit = -1; renderPanel(); }, 180));
    renderPanel();
  }

  function endSequence(success) {
    abortSequence();
    const result = game.finishSequence(state, success, Date.now());
    if (!result) return refresh();
    // Let the last tone finish before the verdict.
    setTimeout(() => sound(success ? 'success' : 'deny'), 250);
    toast(success ? 'Sequence solved! +' + result.points + ' Research Points. Your plants grew faster.'
      : 'Wrong base. The sequencer resets for a moment.');
    refresh();
  }

  // ---------- furnishings, ship cat and daily delivery ----------
  function deliveryWaiting() {
    return !!state.tutorial?.seen && !tutorial.current(state) && game.dailyStatus(state, Date.now()).ready;
  }

  function claimDelivery() {
    const got = game.claimDaily(state, Date.now());
    if (!got) return;
    announcedDaily = false;
    sound('success');
    toast('Day ' + got.streak + ' delivery: ' + gainText(got.reward.items)
      + (got.reward.points ? ', +' + got.reward.points + ' Research Points' : ''));
    const { x, y } = tuning.daily.crate;
    if (!sector) burst(x + 0.5, y + 0.5, 0.6, ['#f6d37a', '#8fd8bd', '#f4efe6'], 24);
    refresh();
  }

  function buyFurnishing(def) {
    if (!game.buyDecor(state, def.id)) return;
    sound('deploy');
    toast(def.name + ' is now on board.');
    burst(def.x + def.w / 2, def.y + def.d / 2, 0.4, ['#c3ccdf', '#f4efe6', '#f6d37a'], 22);
    // Step aside if it was placed right where the crew member stands.
    const [px, py] = tileOf();
    if (def.look !== 'rug' && def.look !== 'cat' && px >= def.x && px < def.x + def.w && py >= def.y
      && py < def.y + def.d) {
      Object.assign(player, { x: 3.5, y: 3.5, path: [], then: null });
    }
    refresh();
  }

  function petCat() {
    const gift = game.petCat(state, Date.now());
    sound('cat');
    cat.nextAt = performance.now() + 3000;
    floatText(cat.x, cat.y, gift ? 'Purr! +' + gift + ' Stardust' : 'Purr');
    burst(cat.x, cat.y, 0.7, ['#f2a08b', '#e9a0ac'], 8);
    refresh();
  }

  function moveCat(now, seconds) {
    if (sector || !game.hasCat(state)) return;
    if (now > cat.nextAt) {
      // The cat leaves the delivery spot free, so the crate can always be clicked.
      const { crate } = tuning.daily;
      const steps = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [cat.tx + dx, cat.ty + dy])
        .filter(([x, y]) => walkable(x, y) && !(x === crate.x && y === crate.y));
      // Somewhere new, or back to the middle if a new furnishing closed it in.
      [cat.tx, cat.ty] = steps.length ? steps[Math.floor(Math.random() * steps.length)] : [catHome.x, catHome.y];
      const { minRestSeconds, maxRestSeconds } = tuning.cat;
      cat.nextAt = now + (minRestSeconds + Math.random() * (maxRestSeconds - minRestSeconds)) * 1000;
    }
    const ease = Math.min(1, seconds * 3);
    cat.x += (cat.tx + 0.5 - cat.x) * ease;
    cat.y += (cat.ty + 0.5 - cat.y) * ease;
  }

  // A small picture of a furnishing, drawn with the same blocks as on deck.
  function furnishingPicture(def) {
    const key = 'decor:' + def.id;
    if (!portraits.has(key)) {
      const canvas = element('canvas', 'portrait');
      canvas.width = 112;
      canvas.height = 112;
      const mini = createRenderer(canvas);
      const tw = def.w + def.d > 2 ? 34 : 62;
      Object.assign(mini.view, { tw, th: tw / 2, ox: 28, oy: def.look === 'rug' ? 28 : 40 });
      mini.ctx.setTransform(2, 0, 0, 2, 0, 0);
      props[def.look](mini, -def.w / 2, -def.d / 2, 0, 0, { w: def.w, d: def.d, px: -0.5, py: -0.5 });
      portraits.set(key, canvas);
    }
    return portraits.get(key);
  }

  // ---------- HUD (event driven plus the heartbeat) ----------
  function hint() {
    const goal = game.nextGoal(state);
    return goal ? 'Next step: ' + goal.title + (goal.progress ? ' (' + goal.progress + ')' : '') + ' ›' : 'All steps done. Enjoy your garden. ›';
  }

  function newGame() {
    state = game.newState(Date.now());
    resetScene();
    showPanel('welcome');
  }

  // Everything on screen is rebuilt from a fresh state.
  function resetScene() {
    jump = null;
    selectedDestination = null;
    selectedSeed = null;
    newHybrid = null;
    cross = { a: null, b: null };
    labTab = LAB_TABS[0];
    gelNote = '';
    restartArmed = false;
    openPanel = null;
    abortSequence();
    announcedDaily = false;
    resetCat();
    $('motes').textContent = '';
    portraits.clear();
    $('jumpOverlay').hidden = true;
    $('actions').dataset.built = '';
    $('ledger').textContent = '';
    enterLocation();
  }

  function announceAchievements() {
    const fresh = game.checkAchievements(state, Date.now());
    if (!fresh.length) return;
    // Wait a moment so the message about what just happened stays readable.
    setTimeout(() => {
      sound('achievement');
      toast('Achievement: ' + fresh.map((a) => a.name + ' (' + bonusText(a.bonus) + ')').join(', '));
    }, 1800);
  }

  function refresh() {
    announceAchievements();
    const now = Date.now();
    $('place').textContent = data.sectors[state.location].name;
    $('gravity').textContent = 'Gravity ' + game.gravity(state.location).toFixed(2) + ' g';
    $('hull').textContent = hullText();
    $('autopilot').textContent = autopilotText();
    renderLedger();
    pendingLabels = new Map(state.machines.map((m) => [m.id, game.pendingYield(state, m, now)]));
    $('hint').textContent = hint();
    $('points').textContent = 'Research ' + state.research.points;
    renderActions();
    const ready = state.contracts.active.filter((c) => game.contractStatus(state, c).ready).length;
    $('missionsButton').textContent = ready ? 'Missions (' + ready + ')' : 'Missions';
    const labButton = document.querySelector('[data-guide="station.lab"]');
    if (labButton) labButton.textContent = state.gene.phase === 'result' ? 'Gene Lab (1)' : 'Gene Lab';
    const unread = game.codexNew(state).length;
    $('scienceButton').textContent = unread ? 'Science (' + unread + ')' : 'Science';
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
    const missionsButton = () => {
      const node = button('Missions', () => { if (!blocked()) showPanel('missions'); },
        { className: 'btn ghost', guide: 'action.missions' });
      node.id = 'missionsButton';
      return node;
    };
    const logbookButton = () => button('Logbook', () => { if (!blocked()) showPanel('logbook'); },
      { className: 'btn ghost' });
    if (!sector) {
      for (const station of stations.filter((s) => s.id)) {
        bar.append(button(station.label, () => approach(station),
          { className: 'btn ghost', guide: 'station.' + station.id }));
      }
      bar.append(missionsButton(), logbookButton(), jumpButton());
    } else {
      bar.append(button('Collect All', collectAll, { className: 'btn ghost', guide: 'action.collect' }));
      bar.append(jumpButton(), missionsButton(), logbookButton());
      bar.append(button('Navigation', () => showPanel('pilot'), { className: 'btn ghost', guide: 'action.navigation' }));
      bar.append(button(state.location === startRow ? 'Board Ship' : 'Return to Ship',
        () => { selectedDestination = hubRow; startJump(); }, { guide: 'action.return' }));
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
    sound(got ? 'collect' : 'deny');
    toast(got ? gainText(gains) : 'Nothing waiting yet.');
    refresh();
    if (got) emit('collected');
  }

  function heartbeat() {
    // Rebuilding the panel between press and release would swallow the click.
    if (jump || pressing) return;
    advanceGene();
    const exported = game.runExport(state, Date.now());
    const grown = game.runDrone(state, Date.now());
    if (grown && !sector) floatText(4, 6.5, '+' + grown + ' ' + resourceName(BIOMASS));
    refresh();
    if (Object.keys(exported).length) emit('collected');
    visitors();
  }

  // Things that turn up on their own: the trader, messages from home and the helper's errands.
  function visitors() {
    const visit = game.traderVisit(state, Date.now()) && state.trade.visit;
    if (!sector && visit !== null && visit !== announcedVisit && !tutorial.current(state)) {
      announcedVisit = visit;
      sound('trader');
      toast('A trader has docked at the ship.');
    }
    if (!sector && !announcedDaily && deliveryWaiting()) {
      announcedDaily = true;
      toast('A daily delivery is waiting on deck.');
    }
    if (game.hasCompanion(state) && !companion.fetching) {
      companion.fetching = finds.find((f) => f.event?.kind !== 'launch'
        && performance.now() - f.born > events.companionFetchSeconds * 1000) || null;
    }
    const idle = !openPanel && !jump && !player.path.length && !held.size && !tutorial.current(state);
    // Messages are spaced out so they never pile up on the screen.
    const due = performance.now() - lastMessageAt > tuning.story.gapSeconds * 1000;
    const message = idle && due && game.nextMessage(state);
    if (message) {
      lastMessageAt = performance.now();
      game.readMessage(state, message.id);
      sound('message');
      showPanel('message', message);
    }
  }

  // ---------- drawing (presentation only, no economy math) ----------
  function drawHubShell(t) {
    const { box, project, polygon, disc, flame, view } = renderer;
    const rows = hubRows();
    // Thrusters under the deck: the ship is flying.
    for (const [x, y] of [[0.7, rows - 0.4], [3, rows - 0.4], [HUB.cols - 0.4, 0.7], [HUB.cols - 0.4, 3]]) {
      box(x - 0.3, y - 0.3, -1.05, 0.6, 0.6, 0.45, '#4b5182');
      flame(x, y, -1.05, Math.floor(t * 14 + x));
      flame(x + 0.18, y + 0.18, -1.1, Math.floor(t * 11 + y));
    }
    box(-0.25, -0.25, -0.6, HUB.cols + 0.25, rows + 0.25, 0.55, '#6f7a99');
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < HUB.cols; x++) box(x, y, -0.05, 1, 1, 0.05, (x + y) % 2 ? '#c9cfe3' : '#d8ddec');
    }
    box(-0.25, -0.25, 0, HUB.cols + 0.25, 0.25, 2.4, '#b7b0d6');
    box(-0.25, 0, 0, 0.25, rows, 2.4, '#a9bfd9');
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

  // Trees behind the field and the parked ship beside it. They stand outside the walkable tiles.
  function homeScenery(t) {
    const size = sector.size;
    const trees = [[-1.4, 0.6, 1.1], [-1.5, 3.1, 0.85], [-1.3, 5.4, 1.2], [-1.5, 7.6, 0.9], [1.2, -1.4, 0.9],
      [3.6, -1.5, 1.15], [6.1, -1.3, 0.8]];
    const items = trees.map(([x, y, scale]) => ({ depth: x + y,
      draw: () => props.tree(renderer, x, y, 0, t, { scale }) }));
    items.push({ depth: size + 3, draw: () => props.lander(renderer, size + 0.4, 1.4, 0, t) });
    return items;
  }

  function draw(now) {
    const { ctx, view } = renderer;
    const t = calm ? 0 : now / 1000;
    const floating = game.floats(state.location);
    renderer.fit(sector ? sector.size : HUB.cols, sector ? sector.size : hubRows(), sector ? 3.2 : 5);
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
      // The rug lies under everything; the cat is sorted by where it is right now.
      const depth = o.type === 'rug' ? -1 : o.type === 'cat' ? Math.floor(o.px + 0.5) + Math.floor(o.py + 0.5) + 0.2
        : o.x + o.y + (o.walkable || o.type === 'pad' ? 0.05 : 0.3);
      // Loose stones drift above the ground where there is hardly any gravity.
      const lift = floating && o.type === 'decor' && o.kind === 0 ? 0.55 + Math.sin(t * 1.3 + o.x + o.y * 2) * 0.22 : 0;
      items.push({ depth, draw: () => {
        props[o.type](renderer, o.x, o.y, (o.z || 0) + lift, t, o);
        // One gold pip per upgrade level.
        for (let i = 1; i < (o.machine?.level || 1); i++) {
          renderer.box(o.x + 0.02 + i * 0.17, o.y + 0.9, o.z, 0.11, 0.11, 0.13, '#f6d37a');
        }
      } });
    }
    if (sector) {
      if (sector.theme === 'orbit') drawSolarPanels();
      if (sector.theme === 'earth') items.push(...homeScenery(t));
      for (const tile of sector.tiles) items.push({ depth: tile.x + tile.y - 0.001, draw: () => drawTile(tile, t) });
    } else {
      drawHubShell(t);
      if (list.some((o) => o.type === 'trader')) {
        items.push({ depth: 100, draw: () => props.tradership(renderer, HUB.cols + 0.7, 1.6, 0.2, t) });
      }
    }

    const [px, py] = tileOf();
    const ground = groundAt(px, py);
    const mode = player.moving ? 'walk' : now < player.workUntil ? 'work' : 'idle';
    const stepFrame = Math.floor((now / 1000) * (mode === 'work' ? 5 : 8));
    const depth = player.air > 0.9 ? 1000 : Math.floor(player.x + 0.2) + Math.floor(player.y + 0.2) + 0.25;
    const suit = state.suit ? tuning.botany.colors[state.suit] : null;
    items.push({ depth,
      draw: () => renderer.character(player.x, player.y, ground, stepFrame, mode, player.air, floating, suit) });
    if (game.hasCompanion(state)) {
      items.push({ depth: Math.floor(companion.x) + Math.floor(companion.y) + 0.4, draw: () => props.sprig(renderer,
        companion.x - 0.5, companion.y - 0.5, groundAt(Math.floor(companion.x), Math.floor(companion.y)), t) });
    }
    items.sort((a, b) => a.depth - b.depth).forEach((item) => item.draw());

    for (const p of particles) renderer.box(p.x, p.y, p.z, p.size, p.size, p.size, p.color);

    if (!sector) {
      for (const s of stations.filter((o) => o.id)) {
        renderer.label(s.x + s.w / 2, s.y + s.d / 2, s.virtual ? 1.5 : 1.9, s.label);
      }
      if (list.some((o) => o.type === 'trader')) renderer.label(7.5, 2.5, 1.8, 'Trader', '#f6d37a');
      const crate = list.find((o) => o.type === 'crate');
      if (crate) renderer.label(crate.x + 0.5, crate.y + 0.5, 1.3, 'Delivery', '#8fd8bd');
    } else {
      if (sector.theme === 'earth') renderer.label(sector.size + 1, 2.3, 1.9, 'Your Ship');
      for (const o of list.filter((c) => c.type === 'wild' && !state.discovered.includes(c.species))) {
        renderer.label(o.x + 0.5, o.y + 0.5, o.z + 1.5, 'New plant', '#8fd8bd');
      }
      // One label per find or event is enough.
      const [shown] = list.filter((c) => c.find && c.age > 1.2);
      if (shown) {
        renderer.label(shown.x + 0.5, shown.y + 0.5, shown.z + 2, shown.find.event ? shown.find.event.name
          : shown.kind === 'pod' ? 'Supply Pod' : 'Meteorite', '#f6d37a');
      }
      for (const o of list.filter((c) => c.machine)) {
        const waiting = pendingLabels.get(o.machine.id) || 0;
        renderer.label(o.x + 0.5, o.y + 0.5, o.z + 1.8, waiting ? '+' + waiting : '…', waiting ? '#f6d37a' : '#f4efe6');
      }
    }
    floats = floats.filter((f) => now - f.born < 1400);
    for (const f of floats) renderer.label(f.x, f.y, 1.4 + (now - f.born) / 900, f.text, '#8fd8bd', true);
    space.dust(ctx, view, scene, t);
    if (now < flareUntil && !calm) {
      ctx.fillStyle = 'rgba(255,214,120,' + 0.45 * ((flareUntil - now) / 2500) + ')';
      ctx.fillRect(0, 0, view.width, view.height);
    }

    const { spot } = guideTargets();
    if (spot && !openPanel && !jump) renderer.marker(spot.x, spot.y, spot.z, t);

    if (jump && !jump.shuttle && !calm) space.warp(ctx, view, Math.min(1, (now - jump.started) / (jump.seconds * 1000)), now / 1000);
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
    const boost = game.speedFactor(state);
    let budget = tuning.player.tilesPerSecond * pace * boost * seconds;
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
      const height = game.jumpProfile(state.location, boost).height * 0.35 * (1 - gravity);
      const phase = player.stride % 1;
      air = height * 4 * phase * (1 - phase);
    }
    if (player.jumpStart) {
      const profile = game.jumpProfile(state.location, boost);
      // A geyser or dust devil throws the crew member much higher than a jump.
      const height = profile.height * player.lift;
      const phase = (now - player.jumpStart) / (profile.seconds * Math.sqrt(player.lift) * 1000);
      if (phase >= 1) {
        player.jumpStart = 0;
        player.lift = 1;
        if (!floating) {
          const [px, py] = tileOf();
          const dustColor = sector ? THEMES[sector.theme].top[1] : '#c3ccdf';
          burst(player.x, player.y, groundAt(px, py) + 0.05, [dustColor], 9);
        }
      } else if (phase > 0) {
        air += height * 4 * phase * (1 - phase);
      }
    }
    player.air = air;
    moveCompanion(seconds);
    moveCat(now, seconds);
  }

  function moveCompanion(seconds) {
    const goal = companion.fetching;
    const target = goal ? { x: goal.x + 0.5, y: goal.y + 0.5 } : { x: player.x - 0.75, y: player.y + 0.45 };
    const ease = Math.min(1, seconds * (goal ? 2.5 : 3.5));
    companion.x += (target.x - companion.x) * ease;
    companion.y += (target.y - companion.y) * ease;
    if (goal && Math.hypot(target.x - companion.x, target.y - companion.y) < 0.2) {
      companion.fetching = null;
      collectFind(goal, true);
    }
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
    // Ask for the next frame first: one drawing error must not freeze the game.
    requestAnimationFrame(frame);
    const seconds = Math.min(0.1, Math.max(0, (now - lastFrame) / 1000));
    lastFrame = now;
    move(now, seconds);
    physics(seconds);
    draw(now);
  }

  // ---------- input ----------
  function pick(sx, sy) {
    const [gx, gy] = renderer.unproject(sx, sy);
    const usable = objects().filter((o) => (!o.walkable || o.usable) && o.type !== 'bed' && o.type !== 'pot');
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

  // Browsers allow sound only after a first touch or key press. A finger counts when it lifts, not when it lands.
  for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) {
    window.addEventListener(type, audio.unlock, true);
  }

  window.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.toLowerCase();
    // While the drive charges, E or Space catches the next star.
    if (jump && (key === 'e' || key === ' ') && !event.target.classList?.contains('mote')) {
      event.preventDefault();
      const mote = $('motes').firstElementChild;
      if (mote) catchMote(mote);
      return;
    }
    if (blocked()) return;
    if (openPanel?.name === 'sequencer' && '1234'.includes(key)) return pressBase(Number(key) - 1);
    if (keys[key]) {
      event.preventDefault();
      held.add(key);
      if (!player.path.length) stepTowards(key);
    } else if (key === ' ' && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault();
      hop();
    } else if (key === 'e') {
      const [x, y] = tileOf();
      const reach = objects().filter((o) => touches(o, x, y) && (o.usable || o.id || o.planter !== undefined
        || o.padIndex !== undefined || o.boulderIndex !== undefined));
      // A find on the ground goes first, since it does not wait.
      const near = reach.find((o) => o.find) || reach[0];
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
  $('hint').addEventListener('click', () => { if (!blocked()) showPanel('journey'); });
  $('soundButton').addEventListener('click', () => showPanel('sound'));
  $('scienceButton').addEventListener('click', () => showPanel('science'));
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
    newGame();
  });

  // ---------- boot ----------
  function start(carried) {
    const saved = carried?.state || load();
    state = saved || game.newState(Date.now());
    const report = game.resume(state, Date.now());
    enterLocation();
    if (!state.tutorial?.seen) {
      showPanel('welcome');
    } else {
      // Returning players hear about the new content once.
      newsSince = state.news;
      if (!(state.news >= 6)) showPanel('news');
      if (saved && report.awaySeconds > 30 && Object.keys(report.gains).length) {
        toast('While you were away: ' + gainText(report.gains));
      }
    }
    state.news = 6;
    save();
    setInterval(heartbeat, data.heartbeatSeconds * 1000);
    window.addEventListener('pagehide', save);
    window.claude?.hot?.snapshot?.(() => ({ state }));
    requestAnimationFrame(frame);
  }

  if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start(window.claude?.hot?.data ?? {});
})();
