(function () {
  'use strict';

  const { t, num, lang } = window.SIB_I18N;
  const data = window.SIB_I18N.localize(window.SIB_DATA);
  const game = window.SIB_CORE.createGame(data);
  const tutorial = window.SIB_TUTORIAL.createTutorial(data.tutorial);
  const guide = window.SIB_GUIDE.createGuide(data, game);
  const icons = window.SIB_ICONS;
  const { icon } = icons;
  const hub = window.SIB_HUB;
  const { createRenderer, props, flora, THEMES } = window.SIB_RENDER;
  const tuning = data.tuning;
  const hubRow = tuning.hubRow;
  const startRow = tuning.startRow;
  const help = data.help;
  const SAVE_KEY = 'sib.save.v1';
  const PREFS_KEY = 'sib.prefs.v1';
  const NEWS = 8;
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
  // What a grown-up can switch. Kept apart from the save, so a new game keeps it.
  const prefs = { voice: true, arrow: true, showAll: false };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem(PREFS_KEY))); } catch (error) { /* defaults */ }
  const shows = (key) => prefs.showAll || game.visible(state, key);

  const stations = [
    { type: 'console', id: 'pilot', x: 1, y: 0, w: 2, d: 1, label: 'Fly', icon: 'fly' },
    { type: 'genelab', id: 'lab', x: 5, y: 0, w: 2, d: 1, label: 'Lab', icon: 'lab' },
    { type: 'cargo', id: 'cargo', x: 0, y: 2, w: 1, d: 2, label: 'Cargo', icon: 'cargo' },
    { type: 'workshop', id: 'workshop', x: 0, y: 5, w: 1, d: 1, label: 'Repair', icon: 'repair' },
    { type: 'bed', x: 7, y: 3, w: 1, d: 2 },
    { type: 'pot', x: 7, y: 0, w: 1, d: 1 },
    { type: 'pot', x: 7, y: 6, w: 1, d: 1 },
    // Button and label only: the planters themselves are separate objects.
    { id: 'greenhouse', x: 2, y: 6, w: 4, d: 1, label: 'Plants', icon: 'plant', virtual: true },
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
  const LAB_LOOK = { Genome: ['Stronger', 'lab'], Crossbreed: ['Mix', 'mix'], Sequencer: ['Color Game', 'star'] };
  // Sections a grown-up folded open; panels are rebuilt every heartbeat and must not close them.
  const unfolded = new Set();
  let gelMisses = 0;
  let arrow = null;
  let marked = '';
  let spoken = '';
  let speakTimer = 0;
  let sentenceNow = '';
  let labTab = LAB_TABS[0];
  let gelNote = '';
  let seq = null;
  // The version the player last saw, kept for the What's New card because the save moves on at once.
  let newsSince = NEWS;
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
  const rateText = (row, rate) => num(rate * 60, 1).replace(/[.,]0$/, '') + ' ' + resourceName(row) + t('/min');
  const hullText = () => t('[Hull Integrity: {n}%]', { n: Math.round(state.hull) });
  const autopilotText = () => (state.autopilot ? t('[Autopilot: Engaged]') : t('[Autopilot: Disengaged]'));
  const tileOf = () => [Math.floor(player.x), Math.floor(player.y)];
  const speciesName = (id) => game.speciesOf(state, id).name;
  const hubRows = () => HUB.rows + (game.planterCount(state) > tuning.botany.planters ? HUB.wing : 0);
  const timeText = (seconds) => (seconds < 60 ? t('{s} s', { s: seconds })
    : t('{m} min', { m: Math.floor(seconds / 60) }) + (seconds % 60 ? ' ' + t('{s} s', { s: seconds % 60 }) : ''));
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

  // ---------- tutorial and yellow arrow ----------
  function emit(event) {
    if (!tutorial.notify(state, event)) return;
    updateGuide();
    save();
  }

  const say = (key, name) => (help['say.' + key] || '').replace('{name}', name || '');

  // The one thing to do now: the tutorial's step while it runs, then the next journey goal.
  function currentAction() {
    const step = tutorial.current(state);
    if (!step) return guide.next(state, Date.now());
    const [kind, arg] = step.action.split(':');
    const action = { do: kind, world: step.where || null, arg };
    if (kind === 'build') action.pad = sector?.pads.findIndex((p, i) => !machineAt(i));
    return guide.toAction(state, Date.now(), action);
  }

  // Where an action is on screen: the sentence, the buttons to mark and the spot for the arrow.
  // `detour` means the player has something else to tap first, so the tutorial says that instead of its own text.
  function point(action) {
    const panel = openPanel?.name;
    const found = (key, ids = [], spot = null, detour = false, name) => ({ say: say(key, name), ids, spot, detour });
    // Things on the ground cannot be tapped behind an open panel.
    const onGround = (result) => (panel ? found('close', ['close'], null, true) : result());
    const above = (thing, lift, tap) => (thing ? { x: thing.x + 0.5, y: thing.y + 0.5, on: [thing.x, thing.y],
      z: groundAt(thing.x, thing.y) + lift, tap: groundAt(thing.x, thing.y) + tap } : null);
    // The planters are tapped one by one, so the greenhouse as a whole is only marked on its button.
    const station = (id) => {
      const s = stations.find((o) => o.id === id);
      return s.virtual ? null : { x: s.x + s.w / 2, y: s.y + s.d / 2, on: [s.x, s.y], z: 2.4, tap: 1 };
    };
    // A station is reached by its button below, or by tapping it on deck.
    const open = (id, key, detour) => found(key, ['station.' + id], station(id), detour);
    const inLab = (tab, result) => {
      if (panel !== 'lab') return open('lab', 'lab', true);
      return labTab === tab ? result() : found(tab === 'Genome' ? 'genome' : tab === 'Crossbreed' ? 'cross'
        : 'colorgame', ['tab.' + tab], null, true);
    };
    const pad = (index) => (sector && sector.pads[index] ? above(sector.pads[index], 1.3, 0.1) : null);

    switch (action.do) {
      case 'walk': return onGround(() => {
        const [px, py] = tileOf();
        const free = [[2, 0], [0, 2], [-2, 0], [0, -2], [1, 1], [-1, -1], [1, -1], [-1, 1]]
          .filter(([dx, dy]) => walkable(px + dx, py + dy))
          .map(([dx, dy]) => Object.assign(above({ x: px + dx, y: py + dy }, 1, 0), { ground: true }));
        // Only a spot where a tap really means walking.
        return found('walk', [], free.find((spot) => landing(spot) !== null) || free[0] || null);
      });
      case 'rock': return onGround(() => {
        const ready = sector && guide.readyRock(state, state.location, Date.now());
        return ready === undefined || !sector ? found('wait', [], null, true)
          : found('rock', [], above(sector.boulders[ready], 1.4, 0.35));
      });
      case 'pad': return onGround(() => found('pad', [], pad(sector?.pads.findIndex((p, i) => !machineAt(i)))));
      case 'build':
        if (panel === 'pad') return found('build', ['deploy.' + action.arg]);
        return onGround(() => found('pad', [], pad(action.pad), true));
      case 'sample': return onGround(() => {
        const ready = sector && guide.readyWild(state, state.location, Date.now());
        return ready === undefined || !sector ? found('wait', [], null, true)
          : found('sample', [], above(sector.wild[ready], 1.4, 0.5));
      });
      case 'ship': return found('ship', ['action.return']);
      case 'plants': return open('greenhouse', 'greenhouse');
      case 'lab': return open('lab', 'lab');
      case 'tasks': return found('missions', ['action.missions']);
      case 'plant':
        return panel === 'greenhouse' ? found('plant', ['plant.all']) : open('greenhouse', 'greenhouse', true);
      case 'harvest': {
        const ripe = [...Array(game.planterCount(state)).keys()].some((i) => game.growth(state, i, Date.now()) === 1);
        if (!ripe) return found('wait');
        return panel === 'greenhouse' ? found('harvest', ['harvest.all']) : open('greenhouse', 'greenhouse', true);
      }
      case 'gene': return inLab('Genome', () => found('gene', ['gene.next']));
      case 'gel': return inLab('Genome', () => found('gel', gelMisses >= 2 ? ['lane.correct'] : []));
      case 'claim': return panel === 'missions' ? found('claim', ['claim.' + action.arg])
        : found('missions', ['action.missions'], null, true);
      case 'research': return panel === 'missions' ? found('research', ['research.' + action.arg])
        : found('missions', ['action.missions'], null, true);
      case 'cross': return inLab('Crossbreed', () => {
        const [a, b] = action.arg;
        if (!cross.a) return found('parentA', ['parent.a.' + a]);
        if (!cross.b) return found('parentB', ['parent.b.' + (b === cross.a ? a : b)]);
        return found('mix', ['cross.go']);
      });
      case 'sequence':
        if (panel === 'sequencer') return found('colors', seq ? [] : ['sequencer.start']);
        return inLab('Sequencer', () => found('colorgame', ['sequencer.open']));
      case 'fly': {
        // From another world, home is one button; from the ship the flight plan does the rest.
        if (sector) return found('ship', ['action.return']);
        if (panel !== 'pilot') return open('pilot', 'pilot', true);
        return selectedDestination === action.arg ? found('go', ['jump.start'], null, true)
          : found('choose', ['dest.' + action.arg], null, true, data.sectors[action.arg].name);
      }
      case 'collect': return found('collect', ['action.collect']);
      case 'refuel': return panel === 'pilot' ? found('refuel', ['refuel']) : open('pilot', 'pilot', true);
      case 'upgrade': {
        if (panel === 'machine' && openPanel.arg === action.arg) return found('upgrade', ['upgrade']);
        const machine = state.machines.find((m) => m.id === action.arg);
        return onGround(() => found('machine', [], pad(machine.pad)));
      }
      case 'find': return onGround(() => {
        const [first] = finds;
        return first ? found('found', [], above(first, 1.6, 0.3)) : found('find');
      });
      case 'expedition': return panel === 'logbook' ? found('expedition', ['expedition'])
        : found('logbook', ['action.logbook']);
      case 'done': return found('done', ['finish']);
      default: return found('wait');
    }
  }

  // The height at which a tap really reaches the thing, not something standing in front of it.
  function landing(spot) {
    for (const tap of [spot.tap, spot.tap + 0.25, spot.tap - 0.25, spot.tap + 0.55]) {
      const hit = pick(...renderer.project(spot.x, spot.y, tap));
      // Bare ground has to stay bare ground: a pad or rock there would open instead of walking.
      const at = hit.object ? !spot.ground && [hit.object.x, hit.object.y] : hit.tile;
      if (at && at[0] === spot.on[0] && at[1] === spot.on[1]) return tap;
    }
    return null;
  }

  // Reads a sentence out with the browser's own voice.
  function speak(text, again) {
    if (!text || (!again && text === spoken)) return;
    spoken = text;
    clearTimeout(speakTimer);
    // A short pause, so a sentence that changes at once is not started and cut off.
    speakTimer = setTimeout(() => {
      const voice = window.speechSynthesis;
      // Browsers stay silent until the first tap; the sentence is tried again after it.
      if (!again && navigator.userActivation && !navigator.userActivation.hasBeenActive) { spoken = ''; return; }
      // The speaker button always reads; reading on its own stops with the switch or with the sound.
      if (!voice || (!again && (!audio.settings.on || !prefs.voice || document.hidden))) return;
      voice.cancel();
      const line = new SpeechSynthesisUtterance(text);
      line.lang = lang === 'de' ? 'de-DE' : 'en-US';
      // Some browsers keep their English voice unless one is picked by hand. A voice on the device comes first,
      // because an online voice sends the sentence to its provider.
      const voices = voice.getVoices().filter((v) => v.lang.replace('_', '-').startsWith(lang));
      line.voice = voices.find((v) => v.localService) || voices[0] || null;
      line.rate = 0.9;
      voice.speak(line);
    }, 350);
  }

  function setIcon(holder, name) {
    if (holder.dataset.name === name) return;
    holder.dataset.name = name;
    holder.textContent = '';
    holder.append(icon(name, 'big'));
  }

  function updateGuide() {
    if (!state) return;
    const step = tutorial.current(state);
    const welcome = openPanel?.name === 'welcome';
    const target = welcome ? { say: say('welcome'), ids: ['welcome.start'], spot: null, detour: false }
      : jump ? { say: '', ids: [], spot: null, detour: false } : point(currentAction());
    // The yellow arrow can be switched off once the tutorial is over.
    const marks = step || welcome || prefs.arrow ? target : { ids: [], spot: null };
    renderActions(marks.ids);

    $('guidecard').hidden = welcome;
    $('tutorial').hidden = !step;
    $('goal').hidden = !!step;
    let sentence = target.say;
    if (step) {
      if (!target.detour && target.say !== say('wait')) sentence = step.text;
      $('tutorialCount').textContent = t('Tutorial {a} of {b}', { a: state.tutorial.step + 1, b: tutorial.count });
      $('tutorialDots').textContent = '●'.repeat(state.tutorial.step + 1)
        + '○'.repeat(tutorial.count - state.tutorial.step - 1);
      $('tutorialText').textContent = sentence;
      $('tutorialNext').hidden = step.doneWhen !== 'ack';
      $('tutorialSkip').hidden = step.doneWhen === 'ack';
      setIcon($('tutorialIcon'), step.icon);
    } else {
      const goal = game.nextGoal(state);
      $('hint').textContent = goal ? goal.title + (goal.progress ? ' (' + goal.progress + ')' : '') + ' ›'
        : t('All done!') + ' ›';
      $('say').textContent = sentence;
      setIcon($('goalIcon'), goal ? goal.icon : 'star');
    }
    sentenceNow = sentence;
    if (!jump) speak(sentence);

    arrow = marks.spot;
    const fresh = marks.ids.join() !== marked;
    marked = marks.ids.join();
    for (const node of document.querySelectorAll('[data-guide]')) {
      const on = marks.ids.includes(node.dataset.guide);
      node.classList.toggle('guide', on);
      // Bring a marked button inside a long panel into view, once.
      if (on && fresh && $('sheetBody').contains(node)) node.scrollIntoView({ block: 'nearest' });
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
      : kind === 'pod' ? t('A supply pod is drifting by. Grab it!') : t('A meteorite is coming down!'));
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
    if (!finds.includes(find)) { sound('deny'); return floatText(find.x + 0.5, find.y + 0.5, t('Too late')); }
    finds = finds.filter((f) => f !== find);
    const z = groundAt(find.x, find.y) + 0.6;
    let text;
    let extra = '';
    if (find.event) {
      const loot = game.takeEventLoot(state, state.location, !find.group.taken, Date.now());
      find.group.taken = true;
      text = loot.points ? t('+{n} Research Points', { n: loot.points }) : gainText(loot.gains);
      if (find.event.kind === 'launch' && !byCompanion) {
        sound('launch');
        player.jumpStart = performance.now();
        player.lift = events.launchBoost;
      }
    } else {
      const loot = game.recover(state, Math.random);
      text = '+' + loot.amount + ' ' + resourceName(loot.resource);
      extra = ', ' + t('+{n} Research Points', { n: loot.points }) + '.'
        + (loot.species ? ' ' + t('New seed: {name}!', { name: speciesName(loot.species) }) : '');
    }
    sound('collect');
    floatText(find.x + 0.5, find.y + 0.5, text);
    toast((byCompanion ? t('Sprig fetched {what}', { what: text }) : text) + extra);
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
    if (!path) { sound('deny'); return toast(t('No way there.')); }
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
      const what = { n: total, name: resourceName(BIOMASS) };
      toast(golden ? t('Radiant harvest! +{n} {name}', what) : t('Harvested: +{n} {name}', what));
    }
    refresh();
    if (total) emit('harvested');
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
    if (!result) { sound('deny'); return floatText(o.x + 0.5, o.y + 0.5, t('Regrowing')); }
    sound('harvest');
    if (result.found) {
      // The seed just found is the one that goes into the pots next.
      selectedSeed = result.species;
      toast(t('New seed: {name}!', { name: speciesName(result.species) }));
    }
    emit('sampled');
    floatText(o.x + 0.5, o.y + 0.5, result.found ? t('New seed!') : '+' + result.biomass + ' ' + resourceName(BIOMASS));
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
        amount ? '+' + amount + ' ' + resourceName(tuning.handGather.resource) : t('Recovering'));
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

  // A picture and a name in one line.
  function thing(picture, name, className) {
    const row = element('p', 'thing' + (className ? ' ' + className : ''));
    row.append(icon(picture, 'big'), element('b', null, name));
    return row;
  }

  // A button with a big word; the ship's official name for the command stands below it.
  function bigButton(label, official, picture, action, options = {}) {
    const node = button('', action, Object.assign({}, options, { className: 'btn big ' + (options.className || '') }));
    const words = element('span', 'words');
    words.append(element('span', 'label', label));
    if (official) words.append(element('small', null, official));
    node.append(icon(picture, 'big'), words);
    return node;
  }

  // Prices as pictures and numbers. A price that cannot be paid yet is marked.
  function costChips(costs, stars) {
    const row = element('div', 'costs');
    const chip = (picture, amount, name, short) => {
      const node = element('span', short ? 'cost short' : 'cost');
      node.append(icon(picture), element('b', null, String(amount)), element('span', null, name));
      row.append(node);
    };
    if (stars) chip('star', stars, t('Stars'), state.research.points < stars);
    for (const [resource, amount] of Object.entries(costs)) {
      chip(icons.RESOURCES[resource], amount, resourceName(resource), (state.ledger[resource] || 0) < amount);
    }
    return row;
  }

  // Longer explanations stay folded away until someone wants them.
  function more(id, title, ...nodes) {
    const box = element('details', 'more');
    box.open = unfolded.has(id);
    const head = element('summary', null, title);
    head.addEventListener('click', () => {
      if (unfolded.has(id)) unfolded.delete(id);
      else unfolded.add(id);
    });
    box.append(head, ...nodes);
    return box;
  }

  function pictureCards(cards) {
    const grid = element('div', 'howto');
    for (const [picture, key] of cards) {
      const card = element('figure');
      card.append(icon(picture, 'huge'), element('figcaption', null, help[key]));
      grid.append(card);
    }
    return grid;
  }

  // The five looks of the ship, each shown with its wall and floor color.
  function lookPicker() {
    const grid = element('div', 'looks');
    for (const design of hub.DESIGNS) {
      const chip = button('', () => { state.station = design.id; refresh(); },
        { className: 'chip', pressed: hub.byId(state.station).id === design.id });
      const paint = element('i', 'paint');
      paint.style.background = 'linear-gradient(135deg, ' + design.back + ' 50%, ' + design.floor[0] + ' 50%)';
      chip.append(paint, element('span', null, t(design.name)));
      grid.append(chip);
    }
    return grid;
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
    if (name === 'greenhouse') emit('panel:greenhouse');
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
  function speciesChips(isPressed, choose, slot) {
    const chips = element('div', 'chips species');
    for (const id of state.discovered) {
      const chip = button('', () => { choose(id); renderPanel(); updateGuide(); },
        { className: 'chip', pressed: isPressed(id), guide: slot && 'parent.' + slot + '.' + id });
      chip.append(portraitCopy(id), element('span', null, speciesName(id)));
      chips.append(chip);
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

  function portraitCopy(id) {
    const copy = element('canvas', 'portrait');
    copy.width = 112;
    copy.height = 112;
    copy.getContext('2d').drawImage(portrait(id, true), 0, 0);
    return copy;
  }

  const bonusText = (bonus) => {
    const [kind, value] = bonus.split(':');
    return kind === 'yield' ? t('+{n}% all yields', { n: Math.round(value * 100) })
      : t('{color} suit color', { color: t(value) });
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
    toast(t('New expedition! +{n} Star Seeds.', { n: gained }));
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
    const node = element('span', 'badge ' + status.toLowerCase(), t(STATUS_TEXT[status]));
    node.title = status === 'Checked' ? t('We opened the source page and read it.')
      : status === 'Reported' ? t('We saw this in search results and summaries, but did not open the page ourselves.')
        : status === 'Proposed' ? t('A scientific proposal that still needs testing.')
          : status === 'Simplified' ? t('The game bends reality here on purpose.') : t('Not real: invented for the game.');
    return node;
  }

  // A card that rests on several pages lists one name per link: names split by "; ", links by spaces.
  function sourceLine(item) {
    const urls = item.url ? item.url.split(' ') : [];
    const names = urls.length > 1 ? item.source.split('; ') : [item.source];
    const line = element('p', 'note source');
    line.append((urls.length > 1 ? t('Sources:') : t('Source:')) + ' ');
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
    body.append(element('p', null, t('{open} of {total} entries unlocked · {read} read',
      { open: open.size, total: data.codex.length, read: state.stats.codex })));
    for (const category of ['Biology', 'Geology', 'Reality Check']) {
      body.append(element('h3', null, t(category)));
      for (const entry of data.codex.filter((e) => e.category === category)) {
        const card = element('div', 'card codex');
        if (!open.has(entry.id)) {
          card.append(element('p', 'locked', entry.title), element('p', 'note', t('Locked · {hint}', { hint: entry.hint })));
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
    toast(t('{title} complete', { title: def.title })
      + (result.first ? ': ' + t('+{n} Research Points', { n: result.points }) : '')
      + (!mistakes ? ' ' + t('without a mistake')
        : ' (' + (mistakes === 1 ? t('1 wrong try') : t('{n} wrong tries', { n: mistakes })) + ')') + '.');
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
    body.append(element('p', 'note', t('Put the steps of a real lab method in order. Wrong tries cost nothing. The first success pays Research Points, and every method shows why each step comes where it does.')));
    if (bench) {
      const def = data.protocols.find((p) => p.id === bench.id);
      body.append(element('h3', null, def.title), element('p', 'note', def.intro));
      body.append(element('p', null, t('Step {a} of {b}', { a: bench.next + 1, b: def.steps.length })));
      if (bench.next) body.append(stepList(def, bench.next));
      const choices = element('div', 'stack');
      for (const index of bench.order.filter((i) => i >= bench.next)) {
        choices.append(button(def.steps[index].text, () => pickStep(index), { className: 'btn ghost step', silent: true }));
      }
      body.append(choices);
      if (bench.hint) {
        const words = def.steps[bench.next].text.split(' ').slice(0, 3).join(' ');
        body.append(element('p', 'note', t('Hint: the next step begins “{words}…”', { words })));
      } else if (bench.mistakes) {
        body.append(element('p', 'note', t('Not yet. Think about what that step needs to have happened first.')));
      }
      body.append(button(t('Stop'), () => { bench = null; renderPanel(); }, { className: 'btn ghost' }));
      return;
    }
    for (const category of ['Biology', 'Geology']) {
      body.append(element('h3', null, t(category)));
      for (const def of data.protocols.filter((p) => p.category === category)) {
        const solved = state.science.protocols[def.id]?.solved;
        const card = element('div', 'card');
        card.append(element('p', null, (solved ? '✓ ' : '') + def.title));
        if (!game.unlockMet(state, def.unlock)) {
          card.append(element('p', 'note', t('Locked · {hint}', { hint: def.hint })));
        } else {
          card.append(element('p', 'note', def.intro), statusBadge(def.status),
            button(solved ? t('Practice again') : t('Start · +{n} Research Points', { n: def.points }), () => startBench(def.id),
              { className: solved ? 'btn ghost' : 'btn' }));
          if (solved) {
            const show = benchShown === def.id;
            card.append(button(show ? t('Hide steps') : t('Show steps'), () => { benchShown = show ? null : def.id; renderPanel(); },
              { className: 'btn ghost' }));
            if (show) card.append(stepList(def, def.steps.length), sourceLine(def));
          }
        }
        body.append(card);
      }
    }
  }

  function mineralTab(body) {
    body.append(element('p', 'note', t('A sample from the reference collection sits on the bench. Run tests, compare them with the five candidates, then name it. Every test is free.')));
    const run = state.science.minerals;
    if (mineralRun.round !== run.round) mineralRun = { round: run.round, tests: [], note: '', last: mineralRun.last };
    if (mineralRun.last) {
      const m = data.minerals.find((x) => x.id === mineralRun.last.id);
      const card = element('div', 'card');
      card.append(element('p', null, t('Correct: {name} (+{n} Research Points)', { name: m.name, n: mineralRun.last.points })),
        element('p', 'note', m.fact), statusBadge(m.status), sourceLine(m));
      body.append(card);
    }
    const wait = game.mineralWait(state, Date.now());
    if (wait) {
      body.append(element('p', 'note', t('The next sample arrives in {time}.', { time: timeText(wait) })));
      return;
    }
    const sample = game.mineralCase(state);
    body.append(element('h3', null, t('Tests')));
    const chips = element('div', 'chips');
    for (const test of data.tuning.science.tests) {
      chips.append(button(t(TEST_LABEL[test]), () => {
        if (!mineralRun.tests.includes(test)) mineralRun.tests.push(test);
        mineralRun.note = '';
        mineralRun.last = null;
        renderPanel();
      }, { className: 'chip', pressed: mineralRun.tests.includes(test) }));
    }
    body.append(chips);
    if (mineralRun.tests.length) {
      const table = element('dl', 'help');
      for (const test of mineralRun.tests) table.append(element('dt', null, t(TEST_LABEL[test])),
        element('dd', null, game.mineralTest(sample.id, test)));
      body.append(table);
    }
    body.append(element('h3', null, t('It is…')));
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
      const what = { name, n: result.points };
      toast(result.first ? t('New mineral: {name} (+{n} Research Points)', what)
        : t('Identified: {name} (+{n} Research Points)', what));
      return refresh();
    }
    sound('deny');
    const why = game.mineralConflict(sample.id, id, mineralRun.tests);
    // German nouns keep their capital letter inside a sentence; English test names do not.
    const testName = why && (lang === 'de' ? t(TEST_LABEL[why.test]) : TEST_LABEL[why.test].toLowerCase());
    mineralRun.note = why
      ? t('Not {name}: the {test} gave “{seen}”, but {name} gives “{expected}”.',
        { name, test: testName, seen: why.seen, expected: why.expected })
      : t('Not {name}, but your tests so far cannot rule it out. Run another test.', { name });
    renderPanel();
  }

  function cabinetTab(body) {
    const found = state.science.minerals.found;
    body.append(element('p', 'note', t('Minerals you have identified. Each shows what the tests would tell you.')));
    body.append(element('p', null, t('{a} of {b} identified', { a: Object.keys(found).length, b: data.minerals.length })));
    const list = element('div', 'cabinet');
    for (const m of data.minerals) {
      const has = found[m.id];
      const row = element('div', 'mineral');
      const swatch = element('span', 'swatch' + (has ? '' : ' unknown'));
      if (has) swatch.style.background = m.swatch;
      const text = element('div');
      text.append(element('strong', null, has ? m.name : '???'));
      if (has) {
        text.append(element('p', 'note', game.hardnessText(m.hardness) + ' · ' + t('streak {color}', { color: m.streak.toLowerCase() }) + ' · '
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
    toast(t('Gene Lab: {name} is done.', { name: def.name }) + ' ' + (def.kind === 'gel' ? t('Now read the gel.')
      : def.kind === 'finish' ? t('The new line is ready.') : t('The next step is waiting.')));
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
      if (size === sample.target) mark.classList.add('want');
      mark.append(element('em', null, String(size)));
      rule.append(mark);
    }
    rule.append(element('b', null, t('Ladder')));
    gel.append(rule);
    sample.lanes.forEach((size, i) => {
      const lane = button('', () => {
        const result = game.pickLane(state, i);
        if (!result) return;
        sound(result.correct ? 'success' : 'deny');
        gelMisses = result.correct ? 0 : gelMisses + 1;
        gelNote = result.correct ? '' : result.longer ? t('Not that one. It is too high.') : t('Not that one. It is too low.');
        refresh();
      }, { className: 'lane', silent: true, guide: sample.lanes[i] === sample.target ? 'lane.correct' : null });
      lane.setAttribute('aria-label', t('Lane {n}, band at {size} base pairs', { n: i + 1, size }));
      lane.append(band(size), element('b', null, t('Lane {n}', { n: i + 1 })));
      const aim = band(sample.target);
      aim.className = 'aim';
      lane.append(aim);
      gel.append(lane);
    });
    return gel;
  }

  function genomeTab(body) {
    advanceGene();
    const rules = tuning.geneSplice;
    const status = game.geneStatus(state, Date.now());
    const factor = game.multiplier(state, rules.affectsPrefix);
    body.append(element('p', null, t('Level {a} of {b} · Biomass x{factor}',
      { a: state.spliceLevel, b: rules.maxLevel, factor: num(factor, 2) })));
    if (status.done) return body.append(element('p', 'bigtext', t('Your plants are as strong as can be!')));
    const list = element('ol', 'pipeline');
    data.geneSteps.forEach((step, i) => {
      const li = element('li', i < status.index ? 'done' : i === status.index ? 'current' : null);
      li.title = step.name;
      li.setAttribute('aria-label', step.name + (i < status.index ? ', ' + t('done') : ''));
      li.append(icon(i < status.index ? 'check' : step.icon));
      list.append(li);
    });
    body.append(list);

    const { def, phase } = status;
    body.append(element('p', 'bigtext', def.easy));
    if (phase === 'idle') {
      const short = Object.keys(status.missing);
      body.append(costChips(def.costs), bigButton(def.button, '[' + def.action + ']', def.icon, () => {
        gelNote = '';
        gelMisses = 0;
        if (game.runGene(state, Date.now())) sound('splice');
        refresh();
      }, { disabled: short.length > 0, silent: true, guide: 'gene.next' }));
      if (short.length) {
        body.append(element('p', 'note', t('You need more {list}.', { list: short.map(resourceName).join(t(' and ')) })));
      }
    } else if (phase === 'running') {
      body.append(progressBar(status.share), thing('wait', t('Wait {time}', { time: timeText(status.wait) })));
    } else if (def.kind === 'gel') {
      const sample = game.gelCase(state);
      body.append(element('p', null, t('Which line is as high as the yellow one? Tap it!')), gelPicture(sample));
      if (gelNote) body.append(element('p', 'bigtext', gelNote));
    } else {
      body.append(bigButton(def.button, t('[Plant the New Line]'), def.icon, () => {
        if (game.finishGene(state, Date.now())) {
          sound('upgrade');
          toast(t('Genome level {n}! Biomass yield increased.', { n: state.spliceLevel }));
          burst(5.8, 0.7, 1.6, ['#a5e6b4', '#d9b8ee'], 22);
        }
        refresh();
      }, { silent: true, guide: 'gene.next' }));
    }
    const why = [element('h3', null, t('Step {a} of {b}', { a: status.index + 1, b: data.geneSteps.length }) + ': ' + def.name),
      element('p', null, def.what), element('p', 'note', t('What happens: {why}', { why: def.why }))];
    if (def.kind === 'gel') {
      why.push(element('p', 'note', t('The yellow line is your gene, {n} bp long (bp = base pairs). The ladder shows known sizes.',
        { n: game.gelCase(state)?.target })));
    }
    if (def.card) why.push(button(t('How it works for real'), () => openCard(def.card), { className: 'btn ghost small' }));
    body.append(more('gene', t('Why?'), ...why));
  }

  function crossTab(body) {
    const known = state.discovered.includes(cross.a) && state.discovered.includes(cross.b);
    if (!known) cross = { a: state.discovered.includes(cross.a) ? cross.a : null, b: null };
    body.append(element('p', 'bigtext', t('Mix two plants. You get a new one!')));
    body.append(element('h3', null, t('1. Pick a plant')), speciesChips((id) => id === cross.a,
      (id) => { cross = { a: id, b: cross.b === id ? null : cross.b }; }, 'a'));
    body.append(element('h3', null, t('2. Pick another plant')), speciesChips((id) => id === cross.b,
      (id) => { cross = { a: cross.a === id ? null : cross.a, b: id }; }, 'b'));
    const preview = game.crossPreview(state, cross.a, cross.b);
    const price = preview ? game.crossCost(state, cross.a, cross.b) : {};
    const short = game.missingFor(state, price);
    if (preview) {
      const pair = element('div', 'pair');
      pair.append(portraitCopy(cross.a), element('span', null, '+'), portraitCopy(cross.b));
      body.append(pair, costChips(price));
    }
    body.append(bigButton(t('Mix Them!'), t('[Crossbreed Species]'), 'mix', () => {
      newHybrid = game.crossbreed(state, cross.a, cross.b);
      if (newHybrid) {
        cross = { a: null, b: null };
        selectedSeed = newHybrid.id;
        sound('splice');
        toast(t('New species: {name}', { name: newHybrid.name }));
        burst(5.8, 0.7, 1.6, [tuning.botany.colors[newHybrid.color], tuning.botany.colors[newHybrid.accent]], 26);
      }
      refresh();
    }, { disabled: !preview || Object.keys(short).length > 0, silent: true, guide: 'cross.go' }));
    if (preview) {
      const facts = element('ul', 'fleet');
      for (const line of [
        t('Gives {a} to {b} {name} per harvest', { a: preview.yield[0], b: preview.yield[1], name: resourceName(BIOMASS) }),
        t('Ripe after {a} to {b}', { a: timeText(preview.grow[0]), b: timeText(preview.grow[1]) }),
        t('Shape: {shapes} · colors {a} and {b}',
          { shapes: preview.shapes.map((s) => t(s)).join(t(' or ')), a: t(preview.color), b: t(preview.accent) }),
        t('{n}% chance of a mutation with a new shape or color', { n: Math.round(preview.mutationChance * 100) }),
        t('Generation {a} of {b}', { a: preview.generation, b: tuning.botany.maxGeneration }),
      ]) facts.append(element('li', null, line));
      body.append(more('cross', t('What will it be like?'), facts));
    } else if (cross.a && cross.b) {
      body.append(element('p', 'note', game.crossBlocker(state, cross.a, cross.b)));
    }
    if (newHybrid) {
      const card = element('div', 'card');
      card.append(portraitCopy(newHybrid.id), element('p', 'bigtext', t('New: {name}', { name: newHybrid.name })
        + (newHybrid.mutated ? ' · ' + t('Mutation!') : '')), element('p', 'note', t('Ripe in {time}, gives {n} {name}.',
        { time: timeText(newHybrid.grow), n: game.harvestAmount(state, newHybrid.id), name: resourceName(BIOMASS) })),
      button(t('Plant it'), () => showPanel('greenhouse'), { className: 'btn ghost' }));
      body.append(card);
    }
  }

  function sequencerTab(body) {
    body.append(element('p', 'bigtext', t('Watch the colors. Then tap them!')));
    const open = game.sequencerOpen(state);
    if (!open) body.append(thing('lock', t('First make your plants stronger once.')));
    body.append(bigButton(t('Color Game'), t('Open Sequencer'), 'star', () => showPanel('sequencer'),
      { disabled: !open, guide: 'sequencer.open' }));
    body.append(more('sequencer', t('Why?'), element('p', 'note', t('Sequencing means reading the order of the four bases A, C, G and T. A solved sequence gives Stars and speeds up growing plants.')),
    button(t('Open Lab Bench'), () => { scienceTab = 'Lab Bench'; showPanel('science'); }, { className: 'btn ghost' })));
  }

  // ---------- missions ----------
  function researchCard(id) {
    const def = data.research[id];
    const world = def.effect.startsWith('unlock:') ? def.effect.split(':')[1] : null;
    const card = element('div', 'card');
    const blocker = game.researchBlocker(state, id);
    card.append(thing(world ? icons.WORLDS[world] : 'build', world ? data.sectors[world].name : def.name),
      costChips(def.costs, def.points),
      bigButton(world ? t('Unlock') : t('Get'), t('[Research {name}]', { name: def.name }), blocker ? 'lock' : 'check', () => {
        if (game.research(state, id, Date.now())) {
          sound('success');
          toast(t('{name} researched.', { name: def.name }));
        }
        refresh();
      }, { disabled: !!blocker, guide: 'research.' + id }),
      element('p', 'note', def.text + (blocker ? ' ' + blocker : '')));
    return card;
  }

  const panels = {
    science(body) {
      const tabs = element('div', 'chips');
      for (const tab of SCIENCE_TABS) {
        tabs.append(button(t(tab) + (tab === 'Codex' && game.codexNew(state).length ? ' (' + game.codexNew(state).length + ')' : ''),
          () => { scienceTab = tab; renderPanel(); $('sheet').scrollTop = 0; },
          { className: 'chip', pressed: scienceTab === tab }));
      }
      body.append(tabs);
      ({ Codex: codexTab, 'Lab Bench': benchTab, Minerals: mineralTab, Cabinet: cabinetTab })[scienceTab](body);
      return t('Science');
    },

    sound(body) {
      body.append(element('p', 'note', help['topic.sound']));
      const toggle = (label, key) => button(t(label) + ': ' + (audio.settings[key] ? t('On') : t('Off')), () => {
        audio.set(key, !audio.settings[key]);
        renderPanel();
      }, { className: 'btn ghost', pressed: audio.settings[key] });
      const stack = element('div', 'stack');
      stack.append(toggle('Sound', 'on'), toggle('Ambience', 'ambience'));
      body.append(stack);
      const choices = (title, key, options) => {
        body.append(element('h3', null, t(title)));
        const chips = element('div', 'chips');
        for (const [name, value] of options) {
          chips.append(button(t(name), () => { audio.set(key, value); renderPanel(); },
            { className: 'chip', pressed: audio.settings[key] === value }));
        }
        body.append(chips);
      };
      choices('Volume', 'volume', Object.entries(VOLUMES));
      choices('Sound Set', 'set', [['Synth', 'synth'], ['Recorded', 'recorded']]);

      body.append(element('h3', null, t('Compare')));
      const list = element('div', 'compare');
      for (const [id, def] of Object.entries(data.sounds).filter(([id]) => audio.recorded(id))) {
        list.append(element('span', null, def.name),
          button(t('Synth'), () => audio.play(id, 'synth'), { className: 'chip', silent: true }),
          button(t('Recorded'), () => audio.play(id, 'recorded'), { className: 'chip', silent: true }));
      }
      body.append(list);
      body.append(element('h3', null, t('Synth only')));
      const chips = element('div', 'chips');
      for (const [id, def] of Object.entries(data.sounds).filter(([id, def]) => !audio.recorded(id) && !def.loop)) {
        chips.append(button(def.name, () => audio.play(id, 'synth'), { className: 'chip', silent: true }));
      }
      body.append(chips);
      return t('Sound');
    },

    sequencer(body) {
      body.append(button(t('Back to Lab'), () => showPanel('lab'), { className: 'btn ghost small' }));
      body.append(element('p', 'note', help['station.sequencer']));
      if (!game.sequencerOpen(state)) {
        body.append(element('p', null, t('Locked. Finish one Genome Project first.')));
        return t('Gene Sequencer');
      }
      const run = state.sequencer;
      const wait = game.sequencerWait(state, Date.now());
      body.append(element('p', null, t('Level {n} · {m} bases', { n: run.level + 1, m: game.sequenceFor(state).length })));
      const pads = element('div', 'bases');
      BASES.forEach((letter, value) => {
        const node = button(letter, () => pressBase(value),
          { className: 'base base-' + value + (seq?.lit === value ? ' lit' : ''), silent: true });
        node.setAttribute('aria-disabled', seq?.phase !== 'repeat');
        pads.append(node);
      });
      body.append(pads);
      body.append(element('p', 'note', !seq ? (wait ? t('Ready again in {time}.', { time: timeText(wait) }) : t('Ready.'))
        : seq.phase === 'watch' ? t('Watch the sequence.')
          : t('Your turn: {a}/{b} (keys 1 to 4 work too).', { a: seq.input, b: seq.values.length })));
      body.append(button(seq ? t('Running…') : t('Start Sequencing'), startSequence,
        { disabled: !!seq || wait > 0, guide: 'sequencer.start' }));
      return t('Gene Sequencer');
    },

    daily(body) {
      body.append(element('p', 'note', help['station.daily']));
      const status = game.dailyStatus(state, Date.now());
      const rewards = tuning.daily.rewards;
      const list = element('ol', 'days');
      rewards.forEach((reward, i) => {
        const current = (status.streak - 1) % rewards.length === i;
        list.append(element('li', current ? 'today' : null, gainText(reward.items)
          + (reward.points ? ', ' + t('+{n} Research Points', { n: reward.points }) : '')));
      });
      body.append(list);
      body.append(button(status.ready ? t('Claim Delivery · day {n}', { n: status.streak })
        : t('Next delivery in {time}', { time: timeText(status.wait) }), claimDelivery, { disabled: !status.ready, silent: true }));
      return t('Daily Delivery');
    },

    trader(body) {
      body.append(element('p', 'note', help['station.trader']));
      const visit = game.traderVisit(state, Date.now());
      if (!visit) {
        body.append(element('p', null, t('The trader has left.')));
        return t('Trader');
      }
      body.append(element('p', null, t('Leaving in {time}.', { time: timeText(visit.leavesIn) })));
      for (const offer of visit.offers) {
        const card = element('div', 'card');
        const gets = [];
        if (Object.keys(offer.get).length) gets.push(costText(offer.get));
        if (offer.points) gets.push(t('{n} Research Points', { n: offer.points }));
        if (offer.species) {
          const species = data.flora[offer.species];
          gets.push(t('{name} seed (ripe in {time}, {n} Biomass)',
            { name: species.name, time: timeText(species.grow), n: species.yield }));
          card.append(portrait(offer.species, true));
        }
        card.append(element('p', null, t('You get: {list}', { list: gets.join(', ') })),
          element('p', 'note', t('You give: {list}', { list: costText(offer.give) })));
        const sold = game.traded(state, offer);
        card.append(button(sold ? t('Done') : t('Trade'), () => {
          if (game.trade(state, offer.id, Date.now())) { sound('collect'); toast(t('Deal!')); }
          refresh();
        }, { disabled: sold || Object.keys(game.missingFor(state, offer.give)).length > 0 }));
        body.append(card);
      }
      return t('Trader');
    },

    message(body, message) {
      body.append(element('h3', null, message.title), element('p', null, message.text),
        button(t('Close'), () => { closePanel(); refresh(); }));
      return t('Incoming Transmission');
    },

    logbook(body) {
      body.append(element('p', 'note', help['station.logbook']));
      const known = Object.keys(data.flora).filter((id) => state.discovered.includes(id)).length;
      body.append(element('h3', null, t('Herbarium {a}/{b}', { a: known, b: Object.keys(data.flora).length })
        + (state.hybrids.length ? ' + ' + t('{n} hybrids', { n: state.hybrids.length }) : '')));
      const grid = element('div', 'herbarium');
      for (const id of Object.keys(data.flora).concat(state.hybrids.map((h) => h.id))) {
        const found = state.discovered.includes(id);
        const home = data.flora[id]?.home;
        const cell = element('figure', state.radiantFound[id] ? 'golden' : null);
        cell.append(portrait(id, found), element('figcaption', null, found ? speciesName(id)
          : home === 'Trader' ? t('Sold by the trader') : t('Grows on {name}', { name: data.sectors[home].name })));
        grid.append(cell);
      }
      body.append(grid);

      const done = data.achievements.filter((a) => state.achievements[a.id]).length;
      body.append(element('h3', null, t('Achievements {a}/{b}', { a: done, b: data.achievements.length })));
      const list = element('dl', 'help');
      for (const a of data.achievements) {
        const got = state.achievements[a.id];
        list.append(element('dt', got ? 'earned' : null, (got ? '★ ' : '') + a.name),
          element('dd', null, a.text + ' ' + (got ? '' : Math.min(game.statValue(state, a.stat), a.target) + '/'
            + a.target + '. ') + t('Reward: {bonus}.', { bonus: bonusText(a.bonus) })));
      }
      body.append(list);

      const suits = game.unlockedSuits(state);
      if (suits.length) {
        body.append(element('h3', null, t('Suit Color')));
        const chips = element('div', 'chips');
        for (const color of [null, ...suits]) {
          chips.append(button(t(color || 'Standard'), () => { state.suit = color; refresh(); },
            { className: 'chip', pressed: (state.suit || null) === color }));
        }
        body.append(chips);
      }

      body.append(element('h3', null, t('New Expedition')), element('p', 'note', help['topic.expedition']));
      if (state.starSeeds) {
        body.append(element('p', null, t('Star Seeds: {n}', { n: state.starSeeds }) + ' ('
          + t('+{n}% all yields', { n: Math.round(state.starSeeds * tuning.expedition.yieldPerStarSeed * 100) }) + ')'));
      }
      if (game.canExpedition(state)) {
        const gain = game.starSeedsFor(state);
        body.append(button(expeditionArmed ? t('Click again: machines and resources are left behind')
          : t('[Launch New Expedition] +{n} Star Seeds', { n: gain }), launchExpedition, { guide: 'expedition' }));
      } else {
        body.append(element('p', 'note', t('Unlock {name} first.', { name: data.research[tuning.expedition.requires].name })));
      }

      const read = data.story.filter((m) => state.story.read.includes(m.id));
      if (read.length) {
        body.append(element('h3', null, t('Messages')));
        const log = element('dl', 'help');
        for (const m of read) log.append(element('dt', null, m.title), element('dd', null, m.text));
        body.append(log);
      }
      return t('Logbook');
    },

    welcome(body) {
      body.append(element('p', 'bigtext', t('You grow space plants!')),
        pictureCards([['walk', 'howto.walk'], ['plant', 'howto.plant'], ['fly', 'howto.fly']]));
      const actions = element('div', 'stack');
      actions.append(bigButton(t('Start'), t('Start Tutorial'), 'check',
        () => { tutorial.start(state); closePanel(); refresh(); }, { guide: 'welcome.start' }));
      actions.append(button(t('Play without it'), () => { tutorial.skip(state); closePanel(); refresh(); },
        { className: 'btn ghost' }));
      body.append(actions);
      return t('Welcome aboard');
    },

    news(body) {
      const list = element('ul', 'fleet');
      const lines = [t('The game speaks German now. The button at the bottom switches the language.'),
        t('Five station looks to choose from, a glass greenhouse and a meadow at Earth Base.')];
      if (!(newsSince >= 7)) {
        lines.push(t('Easier for young players: pictures, short words, read aloud and a yellow arrow that shows the next tap.'),
          t('Buttons appear when they are needed. Grown-ups settings are at the bottom.'));
      }
      if (!(newsSince >= 6)) {
        lines.push(t('A start planet: new games begin at Earth Base.'),
          t('Flight plan: worlds open one after another through research, and jumps cost Energy Cells.'),
          t('The Gene Lab explains every step: a five-step Genome Project and a preview before crossbreeding.'));
      }
      if (!(newsSince >= 4)) {
        lines.push(t('Also new: the Science panel, sound, stardust, the Gene Sequencer, furnishings and a daily delivery.'));
      }
      for (const line of lines) list.append(element('li', null, line));
      body.append(list, element('p', 'note', t('Your save keeps everything you reached. To play the new beginning, start over from the button below; that erases this save.')));
      const actions = element('div', 'stack');
      actions.append(button(t('Keep playing'), () => { closePanel(); refresh(); }));
      actions.append(button(restartArmed ? t('Click again to erase this save') : t('Start over at Earth Base'), () => {
        if (!restartArmed) {
          restartArmed = true;
          return renderPanel();
        }
        restartArmed = false;
        newGame();
      }, { className: 'btn ghost' }));
      body.append(actions);
      return t("What's New");
    },

    journey(body) {
      const goals = game.journey(state);
      const current = goals.find((goal) => !goal.done);
      const chapters = [...new Set(goals.map((goal) => goal.chapter))];
      const now = current ? chapters.indexOf(current.chapter) : chapters.length;
      chapters.forEach((chapter, i) => {
        const part = goals.filter((goal) => goal.chapter === chapter);
        const done = part.filter((goal) => goal.done).length;
        body.append(element('h3', null, (i + 1) + ' · ' + chapter + (done === part.length ? ' ✓' : '')));
        if (i > now && !done) return body.append(thing('lock', t('{n} steps, later', { n: part.length }), 'later'));
        const list = element('ul', 'journey');
        for (const goal of part) {
          const active = goal === current;
          const li = element('li', goal.done ? 'done' : active ? 'current' : 'todo');
          const row = element('span', 'thing');
          row.append(icon(goal.done ? 'check' : goal.icon, 'big'), element('span', null,
            goal.title + (active && goal.progress ? ' (' + goal.progress + ')' : '')));
          li.append(row);
          if (active) li.append(more('goal', t('Tell me more'), element('p', 'note', goal.how)));
          list.append(li);
        }
        body.append(list);
      });
      return t('What to Do');
    },

    greenhouse(body) {
      const now = Date.now();
      if (!state.discovered.includes(selectedSeed)) selectedSeed = state.discovered[0];
      const indices = [...Array(game.planterCount(state)).keys()];
      const empty = indices.filter((i) => !state.planters[i]);
      const ripe = indices.filter((i) => game.growth(state, i, now) === 1);
      const actions = element('div', 'stack');
      actions.append(bigButton(t('Pick ({n})', { n: ripe.length }), null, 'hand', () => harvestAll(ripe),
        { disabled: !ripe.length, guide: 'harvest.all' }));
      actions.append(bigButton(t('Plant ({n})', { n: empty.length }), null, 'plant', () => plantSeeds(empty),
        { disabled: !empty.length, guide: 'plant.all' }));
      body.append(actions);
      const pots = element('div', 'pots');
      for (const i of indices) {
        const planter = state.planters[i];
        const share = game.growth(state, i, now);
        const pot = element('figure', share === 1 ? 'ripe' : null);
        pot.append(planter ? portraitCopy(planter.species) : icon('pot', 'huge'), progressBar(share || 0),
          element('figcaption', null, !planter ? t('Empty') : share === 1 ? t('Pick me!') : Math.floor(share * 100) + '%'));
        pot.title = t('Planter {n}', { n: i + 1 }) + (planter ? ': ' + speciesName(planter.species) : '');
        pots.append(pot);
      }
      body.append(pots, element('h3', null, t('Seeds')),
        speciesChips((id) => id === selectedSeed, (id) => { selectedSeed = id; }));
      if (game.hasDrone(state)) body.append(thing('build', t('Harvest Drone: active.')));
      const chosen = game.speciesOf(state, selectedSeed);
      body.append(more('greenhouse', t('Why?'), element('p', 'note', help['station.greenhouse']),
        element('p', 'note', t('{plant}: ripe in {time}, gives {n} {name}.', { plant: chosen.name, time: timeText(chosen.grow),
          n: game.harvestAmount(state, selectedSeed), name: resourceName(BIOMASS) })),
        button(t('Plant one'), () => plantSeeds(empty.slice(0, 1)), { disabled: !empty.length, className: 'btn ghost' })));
      return t('Plants');
    },

    missions(body) {
      const daily = game.dailyStatus(state, Date.now());
      body.append(bigButton(daily.ready ? t('Open Gift') : t('Gift in {time}', { time: timeText(daily.wait) }), null, 'cargo',
        () => showPanel('daily'), { className: daily.ready ? '' : 'ghost' }));
      body.append(element('h3', null, t('Jobs')));
      for (const contract of state.contracts.active) {
        const status = game.contractStatus(state, contract);
        const card = element('div', 'card');
        card.append(thing(icons.CONTRACTS[status.def.goal.split(':')[0]], status.def.text),
          progressBar(status.have / status.amount), element('p', 'note', t('{a} of {b}', { a: status.have, b: status.amount })));
        const prize = costChips({}, 0);
        const win = (picture, amount, name) => {
          const chip = element('span', 'cost');
          chip.append(icon(picture), element('b', null, '+' + amount), element('span', null, name));
          prize.append(chip);
        };
        win('star', status.def.points, t('Stars'));
        for (const [row, amount] of Object.entries(status.def.reward)) win(icons.RESOURCES[row], amount, resourceName(row));
        card.append(prize, bigButton(status.delivers ? t('Give it') : t('Get Prize'), null, status.ready ? 'check' : 'wait',
          () => {
            const done = game.claim(state, contract.id);
            if (done) { sound('success'); toast(t('Contract complete: +{n} Stars.', { n: done.points })); }
            refresh();
          }, { disabled: !status.ready, guide: 'claim.' + contract.id }));
        body.append(card);
      }
      const ids = Object.keys(data.research);
      const isRoute = (id) => data.research[id].effect.startsWith('unlock:');
      body.append(element('h3', null, t('New Planets')));
      let shownNext = false;
      for (const id of ids.filter(isRoute)) {
        const def = data.research[id];
        const row = def.effect.split(':')[1];
        if (game.has(state, id)) body.append(thing('check', t('{name} is open.', { name: data.sectors[row].name }), 'done'));
        else if (!shownNext) { body.append(researchCard(id)); shownNext = true; }
        else body.append(thing('lock', data.sectors[row].name, 'later'));
      }
      const done = (id) => (game.has(state, id) ? 1 : 0);
      const upgrades = ids.filter((key) => !isRoute(key)).sort((a, b) => done(a) - done(b)).map((id) => (done(id)
        ? thing('check', data.research[id].name + ': ' + data.research[id].text, 'done') : researchCard(id)));
      body.append(more('upgrades', t('Better ship'), ...upgrades));
      return t('Tasks');
    },

    help(body) {
      body.append(pictureCards([['walk', 'howto.walk'], ['iron', 'howto.rock'], ['pad', 'howto.build'],
        ['flower', 'howto.flower'], ['plant', 'howto.plant'], ['fly', 'howto.fly'], ['star', 'howto.arrow']]));
      body.append(button(t('Restart Tutorial'), () => { tutorial.start(state); closePanel(); refresh(); }));
      const details = [];
      const section = (title, entries) => {
        const list = element('dl', 'help');
        for (const [name, text] of entries) list.append(element('dt', null, name), element('dd', null, text));
        details.push(element('h3', null, title), list);
      };
      const named = (entries) => entries.map(([name, text]) => [t(name), text]);
      section(t('Basics'), named([['Controls', help['topic.controls']], ['Idle production', help['topic.offline']],
        ['Plants', help['topic.plants']], ['Upgrades', help['topic.upgrades']], ['Meteorites', help['topic.meteors']],
        ['Gravity', help['topic.gravity']], ['Hull', help['topic.hull']], ['World events', help['topic.events']],
        ['Radiant plants', help['topic.radiant']], ['New expedition', help['topic.expedition']],
        ['Stardust', help['topic.stardust']], ['Travel', help['topic.travel']], ['Genome Project', help['topic.genome']],
        ['Sound', help['topic.sound']], ['Science', help['topic.science']]]));
      section(t('Ship'), named(stations.filter((s) => s.id).map((s) => [s.label, help['station.' + s.id]])
        .concat([['Tasks', help['station.missions']], ['Book', help['station.logbook']],
          ['Trader', help['station.trader']], ['Gene Sequencer', help['station.sequencer']],
          ['Furnishings', help['station.furnishings']], ['Daily Delivery', help['station.daily']]])));
      section(t('Machines'), Object.entries(data.machines).map(([row, def]) => [def.name, help[row]]));
      section(t('Resources'), Object.entries(data.resources).map(([row, def]) => [def.name, help[row]]));
      body.append(more('help', t('For grown-ups: all the details'), ...details));
      return t('How to Play');
    },

    pilot(body) {
      const fuel = tuning.travel.refuelResource;
      if (selectedDestination === state.location) selectedDestination = null;
      const blocker = selectedDestination ? game.jumpBlocker(state, selectedDestination) : '';
      body.append(thing(icons.RESOURCES[fuel], t('Fuel: {n} {name}', { n: state.ledger[fuel] || 0, name: resourceName(fuel) })));
      if (selectedDestination) {
        const price = game.tripCost(selectedDestination);
        body.append(element('p', 'bigtext', t('To: {name}', { name: data.sectors[selectedDestination].name })
          + (blocker ? ' · ' + blocker : '')));
        if (Object.keys(price).length) body.append(costChips(price));
      }
      body.append(bigButton(t('GO!'), t('[Initialize Jump Drive]'), 'fly', startJump,
        { disabled: !selectedDestination || !!blocker, guide: 'jump.start' }));
      const choose = (row) => bigButton(data.sectors[row].name, t('[Destination: {name}]', { name: data.sectors[row].name }),
        icons.WORLDS[row], () => {
          selectedDestination = row;
          renderPanel();
          updateGuide();
          $('sheet').scrollTop = 0;
        }, { className: 'ghost', pressed: selectedDestination === row, guide: 'dest.' + row });
      if (state.location !== hubRow) body.append(choose(hubRow));

      body.append(element('h3', null, t('Planets')));
      let shownLock = false;
      for (const row of Object.keys(data.sectors).filter((r) => r !== hubRow)) {
        const def = data.sectors[row];
        const lock = game.lockOf(state, row);
        // Only the next closed world is described; the ones behind it stay a single line.
        if (lock && shownLock) {
          body.append(thing('lock', def.name, 'later'));
          continue;
        }
        const card = element('div', 'card');
        const here = state.location === row;
        const price = game.tripCost(row);
        if (lock) {
          shownLock = true;
          const need = data.research[lock];
          card.append(thing('lock', def.name), element('p', 'note', t('Locked. First unlock it in Tasks ({name}).',
            { name: need.name })), costChips(need.costs, need.points),
          button(t('Open Tasks'), () => showPanel('missions'), { className: 'btn ghost' }));
        } else if (here) {
          card.append(thing(icons.WORLDS[row], def.name + ' · ' + t('you are here')));
        } else {
          card.append(choose(row));
          if (Object.keys(price).length) card.append(costChips(price));
        }
        const native = game.nativeOf(row);
        card.append(more('world.' + row, t('About'), element('p', 'note', data.routes[row].summary),
          element('p', 'note', t('Gravity {g} g', { g: num(game.gravity(row), 2) }) + ' · ' + t('Machines: {list}',
            { list: def.allowed.map((id) => data.machines[id].name).join(', ') }) + ' · ' + t('Wild plant: {name}',
            { name: state.discovered.includes(native) ? data.flora[native].name : t('unknown') }))));
        body.append(card);
      }

      const rules = tuning.travel;
      body.append(element('h3', null, t('Fuel by Hand')), costChips(rules.refuelCost));
      body.append(bigButton(t('Make Fuel'), '+' + rules.refuelAmount + ' ' + resourceName(fuel), icons.RESOURCES[fuel],
        () => {
          if (game.refuel(state)) sound('collect');
          refresh();
        }, { className: 'ghost', disabled: Object.keys(game.missingFor(state, rules.refuelCost)).length > 0,
          silent: true, guide: 'refuel' }));
      if (shows('hud.ship')) {
        body.append(more('autopilot', t('Autopilot'), button(autopilotText(),
          () => { state.autopilot = !state.autopilot; refresh(); }, { className: 'btn ghost', pressed: state.autopilot }),
        element('p', 'note', t('Autopilot reduces hull wear per jump.'))));
      }
      return t('Fly');
    },

    lab(body) {
      const tabs = element('div', 'chips tabs');
      for (const tab of LAB_TABS) {
        const [label, picture] = LAB_LOOK[tab];
        const chip = button('', () => { labTab = tab; renderPanel(); updateGuide(); $('sheet').scrollTop = 0; },
          { className: 'chip', pressed: labTab === tab, guide: 'tab.' + tab });
        chip.append(icon(picture), element('span', null, t(label)));
        tabs.append(chip);
      }
      body.append(tabs);
      ({ Genome: genomeTab, Crossbreed: crossTab, Sequencer: sequencerTab })[labTab](body);
      return t('Lab');
    },

    cargo(body) {
      body.append(element('p', 'note', help['station.cargo']));
      body.append(button(t('[Automated Mineral Export]'), () => {
        state.automatedExport = !state.automatedExport;
        game.runExport(state, Date.now());
        refresh();
      }, { className: 'btn ghost', pressed: state.automatedExport }));
      body.append(element('p', 'note', (state.automatedExport ? t('On.') : t('Off.')) + ' '
        + t('When on, mineral yields are sent to the ship automatically.')));
      const list = element('ul', 'fleet');
      for (const machine of state.machines) {
        const def = data.machines[machine.machineRow];
        list.append(element('li', null, def.name + ' · ' + data.sectors[machine.sectorRow].name + ' · '
          + t('{n} waiting', { n: game.pendingYield(state, machine, Date.now()) })));
      }
      if (!state.machines.length) list.append(element('li', null, t('No machines deployed yet.')));
      body.append(list);
      body.append(element('h3', null, t('Furnishings')), element('p', 'note', help['station.furnishings']));
      for (const def of data.decor) {
        const card = element('div', 'card');
        card.append(furnishingPicture(def), element('p', null, def.name), element('p', 'note', def.text));
        if (state.decor[def.id]) {
          card.append(thing('check', t('On board.'), 'done'));
        } else {
          const short = game.missingFor(state, def.costs);
          card.append(costChips(def.costs), button(t('Buy'), () => buyFurnishing(def),
            { disabled: Object.keys(short).length > 0, className: 'btn ghost', silent: true }));
        }
        body.append(card);
      }
      return t('Cargo');
    },

    workshop(body) {
      const rules = tuning.hull;
      body.append(thing('repair', hullText()));
      body.append(element('p', 'bigtext', t('Fix your ship.')), costChips(rules.repairCost));
      body.append(bigButton(t('Repair'), '+' + rules.repairAmount + '%', 'repair', () => {
        if (game.repair(state)) {
          sound('upgrade');
          burst(0.6, 5.5, 0.9, ['#f6d37a', '#f4efe6'], 16);
        }
        refresh();
      }, { disabled: state.hull >= rules.max || Object.keys(game.missingFor(state, rules.repairCost)).length > 0 }));
      body.append(more('workshop', t('Why?'), element('p', 'note', help['station.workshop']),
        element('p', 'note', t('Below {n}% the jump drive charges slower.', { n: rules.lowThreshold }))));
      body.append(element('h3', null, t('Station Look')), lookPicker());
      return t('Repair');
    },

    looks(body) {
      body.append(element('p', 'bigtext', t('Pick your station!')), lookPicker());
      return t('Station Look');
    },

    pad(body, padIndex) {
      for (const row of data.sectors[state.location].allowed) {
        const def = data.machines[row];
        const missing = game.missingFor(state, def.costs);
        const card = element('div', 'card');
        card.append(thing(icons.RESOURCES[def.resource], def.name),
          element('p', 'note', t('Makes {what}.', { what: resourceName(def.resource) })), costChips(def.costs),
          bigButton(t('Build'), t('[Deploy {name}]', { name: def.name }), 'build', () => deploy(row, padIndex),
            { disabled: Object.keys(missing).length > 0, guide: 'deploy.' + row }),
          more('machine.' + row, t('Why?'), element('p', 'note', help[row] + ' '
            + t('Makes {what}.', { what: rateText(def.resource, def.yieldPerSecond) }))));
        body.append(card);
      }
      return t('New Machine');
    },

    machine(body, id) {
      const machine = state.machines.find((m) => m.id === id);
      const def = data.machines[machine.machineRow];
      const waiting = game.pendingYield(state, machine, Date.now());
      body.append(thing(icons.RESOURCES[def.resource], t('{n} waiting', { n: waiting + ' ' + resourceName(def.resource) })));
      body.append(bigButton(t('Pick Up'), null, 'hand', () => {
        const amount = game.collect(state, machine, Date.now());
        sound(amount ? 'collect' : 'deny');
        if (amount) celebrate(machine, amount);
        refresh();
        if (amount) emit('collected');
      }));
      const top = game.maxLevel(state);
      body.append(element('p', null, t('Level {a} of {b}.', { a: machine.level, b: top })));
      if (machine.level < top) {
        const price = game.upgradeCost(machine);
        const short = game.missingFor(state, price);
        body.append(costChips(price), bigButton(t('Make Better'), t('[Upgrade to Level {n}]', { n: machine.level + 1 }), 'build',
          () => {
            if (game.upgrade(state, machine, Date.now())) {
              sound('upgrade');
              const spot = sector.pads[machine.pad];
              burst(spot.x + 0.5, spot.y + 0.5, groundAt(spot.x, spot.y) + 1, ['#f6d37a', '#f4efe6'], 20);
            }
            refresh();
          }, { disabled: Object.keys(short).length > 0, className: 'ghost', guide: 'upgrade' }));
      }
      body.append(more('machine', t('Why?'), element('p', 'note', help[machine.machineRow]),
        element('p', 'note', t('Makes {what}.', { what: rateText(def.resource, game.rateOf(state, machine)) }) + ' '
          + t('Storage holds {n} hours of production.', { n: def.maxOfflineHours }))));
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
    toast(t('{name} deployed.', { name: data.machines[row].name }));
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
    $('jumpTitle').textContent = !shuttle ? t('Jump drive charging')
      : jump.row === hubRow ? t('Shuttle to the ship') : t('Shuttle to the surface');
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
    $('jumpGravity').textContent = t('Gravity {g} g', { g: num(game.gravity(jump.row), 2) });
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
      if (caught) toast(t('Caught {n} Stardust.', { n: caught }));
      save();
    }, jump.seconds * 1000);
  }

  // Stars to tap while the drive charges. They stay clear of the text in the middle.
  function scatterMotes(seconds) {
    const rules = tuning.stardust;
    const box = $('motes');
    box.textContent = '';
    $('moteCount').textContent = t('Catch the stardust!');
    for (let i = 0; i < rules.motesPerJump; i++) {
      const golden = Math.random() < rules.goldenChance;
      const node = element('button', golden ? 'mote golden' : 'mote');
      node.type = 'button';
      node.setAttribute('aria-label', golden ? t('Golden stardust') : t('Stardust'));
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
    $('moteCount').textContent = t('Stardust +{n}', { n: jump.caught });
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
    toast(success ? t('Sequence solved! +{n} Research Points. Your plants grew faster.', { n: result.points })
      : t('Wrong base. The sequencer resets for a moment.'));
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
    toast(t('Day {n} delivery: {list}', { n: got.streak, list: gainText(got.reward.items) })
      + (got.reward.points ? ', ' + t('+{n} Research Points', { n: got.reward.points }) : ''));
    const { x, y } = tuning.daily.crate;
    if (!sector) burst(x + 0.5, y + 0.5, 0.6, ['#f6d37a', '#8fd8bd', '#f4efe6'], 24);
    refresh();
  }

  function buyFurnishing(def) {
    if (!game.buyDecor(state, def.id)) return;
    sound('deploy');
    toast(t('{name} is now on board.', { name: def.name }));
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
    floatText(cat.x, cat.y, gift ? t('Purr! +{n} Stardust', { n: gift }) : t('Purr'));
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
    gelMisses = 0;
    enterLocation();
  }

  function announceAchievements() {
    const fresh = game.checkAchievements(state, Date.now());
    if (!fresh.length) return;
    // Wait a moment so the message about what just happened stays readable.
    setTimeout(() => {
      sound('achievement');
      toast(t('Achievement: {list}', { list: fresh.map((a) => a.name + ' (' + bonusText(a.bonus) + ')').join(', ') }));
    }, 1800);
  }

  function refresh() {
    announceAchievements();
    const now = Date.now();
    $('place').textContent = data.sectors[state.location].name;
    $('gravity').textContent = t('Gravity {g} g', { g: num(game.gravity(state.location), 2) });
    $('hull').textContent = hullText();
    $('autopilot').textContent = autopilotText();
    for (const id of ['gravity', 'hull', 'autopilot']) $(id).hidden = !shows('hud.ship');
    $('points').textContent = '';
    $('points').append(icon('star'), t('Stars {n}', { n: state.research.points }));
    $('points').hidden = !shows('hud.points');
    renderLedger();
    pendingLabels = new Map(state.machines.map((m) => [m.id, game.pendingYield(state, m, now)]));
    const unread = game.codexNew(state).length;
    $('scienceButton').textContent = unread ? t('Science') + ' (' + unread + ')' : t('Science');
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
        chip.append(icon(icons.RESOURCES[row]), element('b'), element('span', null, def.name));
        item.append(chip);
        ledger.append(item);
      }
      item.querySelector('b').textContent = String(state.ledger[row] || 0);
    }
  }

  // The buttons below: a picture and one short word each. They turn up when they are first needed, and always
  // when the arrow points at them.
  function renderActions(wanted) {
    const bar = $('actions');
    const list = [];
    const add = (id, label, picture, action, options = {}) => {
      if (shows(id) || wanted.includes(id)) list.push({ id, label, picture, action, options });
    };
    const panel = (name) => () => { if (!blocked()) showPanel(name); };
    const missions = () => add('action.missions', t('Tasks'), 'tasks', panel('missions'));
    const logbook = () => add('action.logbook', t('Book'), 'book', panel('logbook'));
    const hopButton = () => add('action.jump', t('Hop'), 'hop', hop);
    if (!sector) {
      for (const id of ['greenhouse', 'pilot', 'lab', 'cargo', 'workshop']) {
        const station = stations.find((s) => s.id === id);
        add('station.' + id, t(station.label), station.icon, () => approach(station));
      }
      missions();
      logbook();
      hopButton();
    } else {
      add('action.collect', t('Pick Up'), 'hand', collectAll);
      hopButton();
      missions();
      logbook();
      add('action.navigation', t('Map'), 'map', panel('pilot'));
      add('action.return', t('Go to Ship'), 'ship', () => { selectedDestination = hubRow; startJump(); },
        { primary: true });
    }
    const key = state.location + '|' + list.map((entry) => entry.id).join();
    if (bar.dataset.built !== key) {
      bar.dataset.built = key;
      bar.textContent = '';
      for (const entry of list) {
        const node = button('', entry.action,
          { className: entry.options.primary ? 'btn' : 'btn ghost', guide: entry.id });
        if (entry.id === 'action.missions') node.id = 'missionsButton';
        node.append(icon(entry.picture, 'big'), element('span', null, entry.label));
        bar.append(node);
      }
    }
    // A small number on a button says something is waiting there.
    const badge = (id, count) => {
      const node = bar.querySelector('[data-guide="' + id + '"]');
      if (!node) return;
      if (count) node.dataset.badge = count;
      else delete node.dataset.badge;
    };
    badge('action.missions', state.contracts.active.filter((c) => game.contractStatus(state, c).ready).length);
    badge('station.lab', state.gene.phase === 'result' ? 1 : 0);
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
    toast(got ? gainText(gains) : t('Nothing waiting yet.'));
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
      toast(t('A trader has docked at the ship.'));
    }
    if (!sector && !announcedDaily && deliveryWaiting()) {
      announcedDaily = true;
      toast(t('A daily delivery is waiting on deck.'));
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
  // Each tile; in open space it also gets a hanging underside so the platform reads as floating.
  function drawTile(tile, t) {
    const theme = THEMES[sector.theme];
    if (tile.meadow) {
      renderer.box(tile.x, tile.y, -0.9, 1, 1, 0.75, theme.side);
      return renderer.box(tile.x, tile.y, -0.15, 1, 1, 0.15, theme.meadow[Math.floor(tile.tone * 3) % 3]);
    }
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

  // The meadow around the Earth Base field, so that trees, hut and ship stand on something.
  function meadow() {
    if (sector?.theme !== 'earth') return [];
    const size = sector.size;
    const field = new Set(sector.tiles.map((tile) => tile.x + ',' + tile.y));
    const list = [];
    for (let y = -2; y < size; y++) {
      for (let x = -2; x < size + 2; x++) {
        if (!field.has(x + ',' + y)) list.push({ x, y, h: 0, tone: ((x * 7 + y * 13 + 101) % 10) / 10, meadow: true });
      }
    }
    return list;
  }

  // Trees, bushes, a fence and the base hut behind the field, the parked ship beside it.
  function homeScenery(t) {
    const size = sector.size;
    const items = [];
    const add = (depth, draw) => items.push({ depth, draw });
    for (const [x, y, scale] of [[-1.4, 0.9, 1.1], [-1.5, 3.1, 0.85], [-1.3, 5.4, 1.2], [-1.5, 7.6, 0.9],
      [1.2, -1.4, 0.9], [3.6, -1.5, 1.15], [6.1, -1.3, 0.8]]) {
      add(x + y + 1, () => props.tree(renderer, x, y, 0, t, { scale }));
    }
    add(-1.5, () => props.hut(renderer, -1.8, -1.8, 0, t));
    for (const [x, y] of [[-0.8, 2.1], [-0.9, 4.4], [-0.8, 6.6], [2.4, -0.8], [5, -0.9], [8.2, -0.7], [9.9, 5.4],
      [9.5, 7.6]]) {
      add(x + y + 0.9, () => props.bush(renderer, x, y, 0, t));
    }
    for (let i = -1; i < size; i++) add(i - 2 + 0.8, () => props.fence(renderer, i, -2, 0, t, { along: 'x' }));
    for (let i = -1; i < size; i++) add(i - 2 + 0.8, () => props.fence(renderer, -2, i, 0, t, { along: 'y' }));
    for (const [x, y] of [[size + 0.2, 4], [size + 0.1, 4.7], [size - 0.1, 5.4]]) {
      add(x + y + 0.5, () => renderer.box(x, y, 0, 0.55, 0.45, 0.04, '#d9cbb0'));
    }
    add(size + 4.5, () => props.lander(renderer, size + 0.4, 1.4, 0, t));
    return items;
  }

  function draw(now) {
    const { ctx, view } = renderer;
    const time = calm ? 0 : now / 1000;
    const floating = game.floats(state.location);
    renderer.fit(sector ? sector.size : HUB.cols, sector ? sector.size : hubRows(), sector ? 3.2 : 5);
    // Free-floating platforms and the flying ship drift gently; arrivals descend into view.
    const arrival = calm ? 1 : Math.min(1, (now - arrivedAt) / 900);
    const sway = calm ? 0 : !sector ? 2.5 : floating ? 6 : 0;
    view.oy += Math.sin(time * 0.9) * sway - Math.pow(1 - arrival, 3) * view.height * 0.5;
    // The thrusters hang below the deck and need their room on screen.
    if (!sector) view.oy -= view.tw * 0.35;

    const scene = sector ? sector.theme : 'hub';
    space.draw(ctx, view, scene, time);

    const list = objects();
    const items = [];
    for (const o of list) {
      // Sorted by the back corner; flat things (pads, decor) stay under the crew member.
      // The rug lies under everything; the cat is sorted by where it is right now.
      const depth = o.type === 'rug' ? -1 : o.type === 'cat' ? Math.floor(o.px + 0.5) + Math.floor(o.py + 0.5) + 0.2
        : o.x + o.y + (o.walkable || o.type === 'pad' ? 0.05 : 0.3);
      // Loose stones drift above the ground where there is hardly any gravity.
      const lift = floating && o.type === 'decor' && o.kind === 0 ? 0.55 + Math.sin(time * 1.3 + o.x + o.y * 2) * 0.22 : 0;
      items.push({ depth, draw: () => {
        props[o.type](renderer, o.x, o.y, (o.z || 0) + lift, time, o);
        // One gold pip per upgrade level.
        for (let i = 1; i < (o.machine?.level || 1); i++) {
          renderer.box(o.x + 0.02 + i * 0.17, o.y + 0.9, o.z, 0.11, 0.11, 0.13, '#f6d37a');
        }
      } });
    }
    if (sector) {
      if (sector.theme === 'orbit') drawSolarPanels();
      if (sector.theme === 'earth') items.push(...homeScenery(time));
      for (const tile of sector.tiles.concat(meadow())) {
        items.push({ depth: tile.x + tile.y - 0.001, draw: () => drawTile(tile, time) });
      }
    } else {
      hub.draw(renderer, state.station, hubRows(), time);
      // The glass house stands around each row of planters.
      for (const row of game.planterCount(state) > tuning.botany.planters ? [6, 8] : [6]) {
        for (let x = 2; x < 6; x++) {
          const ends = { first: x === 2, last: x === 5 };
          items.push({ depth: x + row - 0.05, draw: () => hub.glassBack(renderer, state.station, x, row, ends) });
          items.push({ depth: x + row + 0.6, draw: () => hub.glassFront(renderer, state.station, x, row, ends) });
        }
      }
      if (list.some((o) => o.type === 'trader')) {
        items.push({ depth: 100, draw: () => props.tradership(renderer, HUB.cols + 0.7, 1.6, 0.2, time) });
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
        companion.x - 0.5, companion.y - 0.5, groundAt(Math.floor(companion.x), Math.floor(companion.y)), time) });
    }
    items.sort((a, b) => a.depth - b.depth).forEach((item) => item.draw());

    for (const p of particles) renderer.box(p.x, p.y, p.z, p.size, p.size, p.size, p.color);

    if (!sector) {
      for (const s of stations.filter((o) => o.id && shows('station.' + o.id))) {
        renderer.label(s.x + s.w / 2, s.y + s.d / 2, s.virtual ? 2.5 : 1.9, t(s.label));
      }
      if (list.some((o) => o.type === 'trader')) renderer.label(7.5, 2.5, 1.8, t('Trader'), '#f6d37a');
      const crate = list.find((o) => o.type === 'crate');
      if (crate) renderer.label(crate.x + 0.5, crate.y + 0.5, 1.3, t('Gift'), '#8fd8bd');
    } else {
      if (sector.theme === 'earth') renderer.label(sector.size + 1, 2.3, 1.9, t('Your Ship'));
      for (const o of list.filter((c) => c.type === 'wild' && !state.discovered.includes(c.species))) {
        renderer.label(o.x + 0.5, o.y + 0.5, o.z + 1.5, t('New plant'), '#8fd8bd');
      }
      // One label per find or event is enough.
      const [shown] = list.filter((c) => c.find && c.age > 1.2);
      if (shown) {
        renderer.label(shown.x + 0.5, shown.y + 0.5, shown.z + 2, shown.find.event ? shown.find.event.name
          : shown.kind === 'pod' ? t('Supply Pod') : t('Meteorite'), '#f6d37a');
      }
      for (const o of list.filter((c) => c.machine)) {
        const waiting = pendingLabels.get(o.machine.id) || 0;
        renderer.label(o.x + 0.5, o.y + 0.5, o.z + 1.8, waiting ? '+' + waiting : '…', waiting ? '#f6d37a' : '#f4efe6');
      }
    }
    floats = floats.filter((f) => now - f.born < 1400);
    for (const f of floats) renderer.label(f.x, f.y, 1.4 + (now - f.born) / 900, f.text, '#8fd8bd', true);
    space.dust(ctx, view, scene, time);
    if (now < flareUntil && !calm) {
      ctx.fillStyle = 'rgba(255,214,120,' + 0.45 * ((flareUntil - now) / 2500) + ')';
      ctx.fillRect(0, 0, view.width, view.height);
    }

    const spot = !openPanel && !jump ? arrow : null;
    if (spot) {
      // Checked once the view has its size, and again whenever that changes.
      if (spot.checked !== renderer.view.tw) {
        spot.tap = landing(spot) ?? spot.tap;
        spot.checked = renderer.view.tw;
      }
      renderer.marker(spot.x, spot.y, spot.z, time, spot.tap);
      // Where to tap, in screen pixels of the canvas.
      $('view').dataset.tap = renderer.project(spot.x, spot.y, spot.tap).map(Math.round).join(',');
    } else {
      delete $('view').dataset.tap;
    }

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

  // The game can sit in a frame on another page (itch.io). Scroll keys must not move that page,
  // so they scroll the open panel instead, or nothing.
  const SCROLLS = { arrowup: -60, arrowdown: 60, pageup: -300, pagedown: 300, home: -1e6, end: 1e6, ' ': 300 };
  function keepPageStill(event, key) {
    if (!(key in SCROLLS) || event.target instanceof HTMLInputElement) return;
    // Space presses the button that has the focus.
    if (key === ' ' && event.target.closest?.('button, summary, a')) return;
    event.preventDefault();
    $('sheet').scrollBy(0, SCROLLS[key]);
  }

  window.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.toLowerCase();
    keepPageStill(event, key);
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
  // A test shortcut. The release build leaves the button out.
  $('skip')?.addEventListener('click', () => {
    game.skip(state, 3600);
    const exported = game.runExport(state, Date.now());
    toast(t('Skipped 1 hour.'));
    refresh();
    if (Object.keys(exported).length) emit('collected');
  });
  const SWITCHES = { prefVoice: 'voice', prefArrow: 'arrow', prefAll: 'showAll' };
  const paintSwitches = () => {
    for (const [id, key] of Object.entries(SWITCHES)) $(id).setAttribute('aria-pressed', String(prefs[key]));
  };
  for (const [id, key] of Object.entries(SWITCHES)) {
    $(id).addEventListener('click', () => {
      prefs[key] = !prefs[key];
      try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (error) { /* not remembered */ }
      if (key === 'voice' && !prefs.voice) window.speechSynthesis?.cancel();
      spoken = '';
      paintSwitches();
      refresh();
    });
  }
  paintSwitches();
  $('grownups').addEventListener('click', () => {
    const hidden = !$('adult').hidden;
    $('adult').hidden = hidden;
    $('grownups').setAttribute('aria-expanded', String(!hidden));
  });
  $('looksButton').addEventListener('click', () => showPanel('looks'));
  // The button names the other language. The game starts again so that every text is read anew.
  $('langButton').textContent = lang === 'de' ? 'English' : 'Deutsch';
  $('langButton').addEventListener('click', () => {
    prefs.lang = lang === 'de' ? 'en' : 'de';
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (error) { /* not remembered */ }
    save();
    const address = new URL(window.location.href);
    if (!address.searchParams.has('lang')) return window.location.reload();
    address.searchParams.delete('lang');
    window.location.replace(address);
  });
  $('speakButton').append(icon('speaker', 'big'));
  $('speakButton').addEventListener('click', () => speak(sentenceNow, true));
  $('reset').addEventListener('click', () => {
    const node = $('reset');
    if (node.dataset.armed !== 'yes') {
      node.dataset.armed = 'yes';
      node.textContent = t('Click again to erase');
      setTimeout(() => { node.dataset.armed = ''; node.textContent = t('Reset save'); }, 3000);
      return;
    }
    node.dataset.armed = '';
    node.textContent = t('Reset save');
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
      if (!(state.news >= NEWS)) showPanel('news');
      if (saved && report.awaySeconds > 30 && Object.keys(report.gains).length) {
        toast(t('While you were away: {list}', { list: gainText(report.gains) }));
      }
    }
    state.news = NEWS;
    save();
    setInterval(heartbeat, data.heartbeatSeconds * 1000);
    window.addEventListener('pagehide', save);
    window.claude?.hot?.snapshot?.(() => ({ state }));
    requestAnimationFrame(frame);
  }

  if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start(window.claude?.hot?.data ?? {});
})();
