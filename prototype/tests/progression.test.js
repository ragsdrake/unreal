// Start planet, flight plan, Genome Project, crossbreeding preview and journey.
const test = require('node:test');
const assert = require('node:assert');
const data = require('../js/data.js');
const { createGame } = require('../js/core.js');

const game = createGame(data);
data.tuning.botany.radiantChance = 0;
const T0 = 1_800_000_000_000;
const HOUR = 3600_000;
const ENERGY = 'Res.Energy.Cell';
const { hubRow, startRow } = data.tuning;
const worlds = Object.keys(data.sectors).filter((row) => row !== hubRow);
const unlockFor = (row) => Object.keys(data.research).find((id) => data.research[id].effect === 'unlock:' + row);

test('a new game starts on the start planet with only that world open', () => {
  const state = game.newState(T0);
  assert.strictEqual(state.location, startRow);
  assert.ok(state.seeds[startRow] !== undefined && state.visited[startRow]);
  for (const row of worlds) assert.strictEqual(game.lockOf(state, row) === null, row === startRow, row);
  assert.ok(data.sectors[startRow].allowed.includes('Machine.ThermalGenerator'), 'fuel can be made at home');
});

test('every destination has a route, a fuel price and a research gate in one chain', () => {
  for (const row of worlds) {
    assert.ok(data.routes[row] && data.routes[row].summary, row);
    assert.strictEqual(!!unlockFor(row), row !== startRow, row);
    for (const resource of Object.keys(data.routes[row].costs)) assert.ok(data.resources[resource], row);
  }
  const chain = worlds.filter((row) => row !== startRow).map(unlockFor);
  chain.forEach((id, i) => assert.strictEqual(data.research[id].requires, i ? chain[i - 1] : '', id));
  const fuel = worlds.map((row) => game.tripCost(row)[ENERGY] || 0);
  for (let i = 1; i < fuel.length; i++) assert.ok(fuel[i] > fuel[i - 1], worlds[i] + ' costs more than the stop before');
});

test('a jump costs fuel and wears the hull; the shuttle and the way home do not cost fuel', () => {
  const state = game.newState(T0);
  const hull = state.hull;
  assert.ok(game.isShuttle(startRow, hubRow) && game.isShuttle(hubRow, startRow));
  game.arrive(state, hubRow, T0);
  game.arrive(state, startRow, T0);
  assert.strictEqual(state.hull, hull);
  assert.strictEqual(state.stats.jumps, 0);
  assert.strictEqual(state.ledger[ENERGY], data.startingInventory[ENERGY]);

  assert.match(game.jumpBlocker(state, 'Sector.EarthOrbit'), /Launch Thrusters/);
  state.research.done['Research.Orbit'] = true;
  assert.strictEqual(game.jumpBlocker(state, 'Sector.EarthOrbit'), '');
  game.arrive(state, 'Sector.EarthOrbit', T0);
  const price = data.routes['Sector.EarthOrbit'].costs[ENERGY];
  assert.strictEqual(state.ledger[ENERGY], data.startingInventory[ENERGY] - price);
  assert.ok(state.hull < hull);
  assert.strictEqual(state.stats.jumps, 1);
  state.ledger[ENERGY] = 0;
  assert.strictEqual(game.jumpBlocker(state, hubRow), '');
  assert.strictEqual(game.jumpBlocker(state, startRow), '');
});

test('nobody can get stranded: rocks and a refuel make fuel without any machine', () => {
  const state = game.newState(T0);
  state.ledger = {};
  state.research.done['Research.Orbit'] = true;
  assert.strictEqual(game.jumpBlocker(state, 'Sector.EarthOrbit'), 'Not enough fuel.');
  let now = T0;
  for (let i = 0; i < 40 && game.jumpBlocker(state, 'Sector.EarthOrbit'); i++) {
    game.gather(state, startRow, 0, now += data.tuning.handGather.cooldownSeconds * 1000);
    game.refuel(state);
  }
  assert.strictEqual(game.jumpBlocker(state, 'Sector.EarthOrbit'), '');
});

test('a Genome Project runs step by step on timestamps and ends in a level', () => {
  const state = game.newState(T0);
  assert.strictEqual(game.runGene(state, T0), false, 'no Biomass yet');
  Object.assign(state.ledger, { 'Res.Organic.Biomass': 100, [ENERGY]: 100 });
  let now = T0;
  for (const [i, def] of data.geneSteps.entries()) {
    assert.strictEqual(game.geneStatus(state, now).index, i);
    assert.ok(game.runGene(state, now), def.id);
    assert.strictEqual(game.runGene(state, now), false, 'one step at a time');
    if (def.seconds) {
      assert.strictEqual(game.tickGene(state, now + def.seconds * 1000 - 1), null);
      assert.strictEqual(game.tickGene(state, now += def.seconds * 1000).id, def.id);
    }
    if (def.kind === 'gel') {
      const sample = game.gelCase(state);
      assert.deepStrictEqual(game.gelCase(state), sample, 'closing the panel does not re-roll');
      assert.ok(sample.lanes.includes(sample.target) && new Set(sample.lanes).size === data.tuning.genomeProject.lanes);
      const wrong = sample.lanes.findIndex((size) => size !== sample.target);
      assert.deepStrictEqual(game.pickLane(state, wrong), { correct: false, longer: sample.lanes[wrong] > sample.target });
      assert.deepStrictEqual(game.pickLane(state, sample.lanes.indexOf(sample.target)), { correct: true });
    }
    if (def.kind === 'finish') assert.ok(game.finishGene(state, now));
  }
  assert.strictEqual(state.spliceLevel, 1);
  assert.strictEqual(state.stats.genomes, 1);
  assert.deepStrictEqual([state.gene.step, state.gene.phase], [0, 'idle']);
  assert.ok(game.sequencerOpen(state));
});

test('every gene step is well formed and its card exists', () => {
  const cards = data.codex.map((c) => c.id).concat(data.protocols.map((p) => p.id));
  for (const [i, def] of data.geneSteps.entries()) {
    assert.ok(['work', 'gel', 'finish'].includes(def.kind) && def.action && def.what && def.why, def.id);
    assert.strictEqual(def.kind === 'finish', i === data.geneSteps.length - 1, def.id);
    for (const resource of Object.keys(def.costs)) assert.ok(data.resources[resource], def.id);
    if (def.card) assert.ok(cards.includes(def.card), def.id);
  }
});

test('the crossbreeding preview covers what really comes out', () => {
  for (let seed = 0; seed < 60; seed++) {
    const state = game.newState(T0 + seed * 977);
    state.ledger['Res.Organic.Biomass'] = 1000;
    state.spliceLevel = seed % 3;
    const preview = game.crossPreview(state, 'Flora.ShipSprout', 'Flora.DeckFern');
    const child = game.crossbreed(state, 'Flora.ShipSprout', 'Flora.DeckFern');
    const harvest = game.harvestAmount(state, child.id);
    assert.ok(harvest >= preview.yield[0] && harvest <= preview.yield[1], 'yield ' + seed);
    assert.ok(child.grow >= preview.grow[0] && child.grow <= preview.grow[1], 'grow ' + seed);
    if (!child.mutated) assert.ok(preview.shapes.includes(child.shape), 'shape ' + seed);
  }
  assert.strictEqual(game.crossPreview(game.newState(T0), 'Flora.ShipSprout', 'Flora.ShipSprout'), null);
});

test('saves survive a reload, old and new', () => {
  const state = game.newState(T0);
  state.ledger[ENERGY] = 77;
  assert.strictEqual(game.readSave(JSON.stringify(state)).ledger[ENERGY], 77);
  assert.ok(game.readSave(JSON.stringify({ ...state, version: 1 })));
  assert.strictEqual(game.readSave(null), null);
  assert.strictEqual(game.readSave('not a save'), null);
  assert.strictEqual(game.readSave(JSON.stringify({ ...state, version: state.version + 1 })), null);
});

test('a save from before the start planet keeps the worlds it could reach', () => {
  const state = game.newState(T0);
  Object.assign(state, { version: 1, location: hubRow, tutorial: { seen: true, active: true, step: 3 } });
  delete state.granted;
  state.machines.push({ id: 1, machineRow: 'Machine.MineralExtractor', sectorRow: 'Sector.MarsSurface', pad: 0,
    lastCollectAt: T0 });
  game.resume(state, T0 + 1000);
  for (const row of ['Sector.EarthOrbit', 'Sector.LunarCrater', 'Sector.MarsSurface', 'Sector.AsteroidBelt']) {
    assert.strictEqual(game.lockOf(state, row), null, row);
  }
  assert.ok(game.lockOf(state, 'Sector.EuropaIce'));
  assert.deepStrictEqual([state.tutorial.seen, state.tutorial.active], [true, false]);
  assert.strictEqual(game.starSeedsFor(state), 0, 'granted routes are not research');
  game.resume(state, T0 + 2000);
  assert.strictEqual(state.version, 2);
});

test('a new expedition closes the routes again and returns to the start planet', () => {
  const state = game.newState(T0);
  state.granted['Research.Orbit'] = true;
  state.research.done[data.tuning.expedition.requires] = true;
  game.newExpedition(state, T0);
  assert.strictEqual(state.location, startRow);
  assert.ok(state.seeds[startRow] !== undefined);
  assert.ok(game.lockOf(state, 'Sector.EarthOrbit'));
});

test('the journey has valid rules and can be walked from the first step to the last', () => {
  const state = game.newState(T0);
  let now = T0;
  const wait = (seconds) => { now += seconds * 1000; game.collectWhere(state, now, () => true); };
  const build = (world, machine, pad) => {
    for (let i = 0; i < 200 && !game.deploy(state, world, machine, pad, now); i++) wait(600);
    assert.ok(state.machines.some((m) => m.machineRow === machine && m.sectorRow === world), machine);
  };
  // Research points only from contracts, the way a player earns them.
  const research = (id) => {
    for (let i = 0; i < 400 && !game.has(state, id); i++) {
      for (const contract of [...state.contracts.active]) {
        const status = game.contractStatus(state, contract);
        if (!status.delivers) contract.progress = status.amount;
        game.claim(state, contract.id);
      }
      game.research(state, id, now);
      wait(600);
    }
    assert.ok(game.has(state, id), id);
  };
  const fly = (world) => {
    for (let i = 0; i < 400 && game.jumpBlocker(state, world); i++) wait(600);
    game.arrive(state, world, now);
    assert.strictEqual(state.location, world);
  };
  const genome = () => {
    for (let i = 0; i < 40 && !state.spliceLevel; i++) {
      const status = game.geneStatus(state, now);
      if (status.phase === 'idle' && !game.runGene(state, now)) {
        game.plant(state, 0, 'Flora.ShipSprout', now);
        wait(60);
        game.harvest(state, 0, now);
      } else if (status.phase === 'running') {
        wait(status.def.seconds);
        game.tickGene(state, now);
      } else if (status.def.kind === 'gel') {
        const sample = game.gelCase(state);
        game.pickLane(state, sample.lanes.indexOf(sample.target));
      } else if (status.def.kind === 'finish') game.finishGene(state, now);
    }
  };
  const actions = {
    'Journey.Iron': () => { for (let i = 0; i < 3; i++) game.gather(state, startRow, 0, now += 10_000); },
    'Journey.Generator': () => build(startRow, 'Machine.ThermalGenerator', 0),
    'Journey.Extractor': () => build(startRow, 'Machine.MineralExtractor', 1),
    'Journey.Sample': () => game.sample(state, startRow, 0, now),
    'Journey.Harvest': () => { game.plant(state, 0, 'Flora.MeadowDaisy', now); wait(70); game.harvest(state, 0, now); },
    'Journey.Genome': genome,
    'Journey.Contract': () => { wait(600); const c = state.contracts.active[0];
      c.progress = 99; game.claim(state, c.id); },
    'Journey.Orbit': () => research('Research.Orbit'),
    'Journey.VisitOrbit': () => fly('Sector.EarthOrbit'),
    'Journey.Cross': () => { state.ledger['Res.Organic.Biomass'] = 200;
      game.crossbreed(state, 'Flora.ShipSprout', 'Flora.DeckFern'); },
    'Journey.Moon': () => research('Research.Moon'),
    'Journey.VisitMoon': () => fly('Sector.LunarCrater'),
    'Journey.Mars': () => research('Research.Mars'),
    'Journey.VisitMars': () => fly('Sector.MarsSurface'),
    'Journey.Belt': () => research('Research.Belt'),
    'Journey.Silicate': () => build('Sector.AsteroidBelt', 'Machine.SilicateHarvester', 0),
    'Journey.Pod': () => build('Sector.EarthOrbit', 'Machine.BotanyPod', 0),
    'Journey.Europa': () => research('Research.Europa'),
    'Journey.VisitEuropa': () => fly('Sector.EuropaIce'),
    'Journey.Titan': () => { build('Sector.EuropaIce', 'Machine.IceDrill', 0); research('Research.Titan'); },
    'Journey.VisitTitan': () => fly('Sector.TitanDunes'),
    'Journey.Expedition': () => assert.ok(game.newExpedition(state, now) > 0),
  };
  assert.deepStrictEqual(data.journey.map((g) => g.id), Object.keys(actions));
  for (const goal of data.journey) {
    actions[goal.id]();
    assert.ok(game.unlockMet(state, goal.doneWhen) || goal.id === 'Journey.Orbit' && game.has(state, 'Research.Orbit'),
      goal.id);
  }
});
