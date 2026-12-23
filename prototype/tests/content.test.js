const test = require('node:test');
const assert = require('node:assert');
const data = require('../js/data.js');
const { createGame, makeStream } = require('../js/core.js');
const { props, THEMES } = require('../js/render.js').SIB_RENDER;

const game = createGame(data);
// Radiant plants are random; they get their own test.
data.tuning.botany.radiantChance = 0;
const T0 = 1_800_000_000_000;
const BIOMASS = 'Res.Organic.Biomass';
const rich = () => {
  const state = game.newState(T0);
  for (const row of Object.keys(data.resources)) state.ledger[row] = 100000;
  return state;
};

test('every machine can be drawn and every destination has a look', () => {
  for (const row of Object.keys(data.machines)) assert.strictEqual(typeof props[row], 'function', row);
  for (const [row, theme] of Object.entries(data.tuning.sectorThemes)) assert.ok(THEMES[theme], row);
});

test('a save from the first version gains the new fields and keeps its progress', () => {
  const state = game.newState(T0);
  game.deploy(state, 'Sector.MarsSurface', 'Machine.MineralExtractor', 0, T0);
  for (const key of ['planters', 'discovered', 'hybrids', 'wild', 'research', 'contracts', 'news', 'stats',
    'achievements', 'radiantFound', 'trade', 'story', 'starSeeds']) delete state[key];
  delete state.machines[0].level;
  const report = game.resume(state, T0 + 100_000);
  assert.strictEqual(report.gains['Res.Mineral.Iron'], 50);
  assert.strictEqual(state.machines[0].level, 1);
  assert.strictEqual(state.contracts.active.length, data.tuning.missions.activeContracts);
  assert.deepStrictEqual(state.discovered, data.tuning.botany.starters);
  assert.strictEqual(state.news, undefined);
});

test('plants grow by timestamp and pay out once', () => {
  const state = game.newState(T0);
  assert.ok(game.plant(state, 0, 'Flora.ShipSprout', T0));
  assert.ok(!game.plant(state, 0, 'Flora.ShipSprout', T0), 'planter is taken');
  assert.ok(!game.plant(state, 1, 'Flora.MarsTorch', T0), 'not discovered yet');
  assert.ok(!game.plant(state, data.tuning.botany.planters, 'Flora.ShipSprout', T0), 'wing not built');
  assert.strictEqual(game.harvest(state, 0, T0 + 44_000), 0);
  assert.strictEqual(game.harvest(state, 0, T0 + 45_000), data.flora['Flora.ShipSprout'].yield);
  assert.strictEqual(state.planters[0], undefined);
});

test('wild plants give a seed once, then biomass, then rest', () => {
  const state = game.newState(T0);
  const first = game.sample(state, 'Sector.MarsSurface', 0, T0);
  assert.ok(first.found && first.biomass === 0);
  assert.strictEqual(game.sample(state, 'Sector.MarsSurface', 0, T0 + 1000), null);
  const again = game.sample(state, 'Sector.MarsSurface', 1, T0 + 1000);
  assert.ok(!again.found && again.biomass > 0);
});

test('every destination has its wild plants on any seed', () => {
  for (const row of Object.keys(data.sectors).filter((r) => r !== data.tuning.hubRow)) {
    assert.ok(game.nativeOf(row), row);
    for (let seed = 1; seed <= 300; seed++) {
      const layout = game.layout(row, seed);
      assert.strictEqual(layout.wild.length, data.tuning.botany.wildPerSector, row + ' ' + seed);
      assert.ok(layout.pads.length > 0, row + ' ' + seed);
    }
  }
});

test('crossbreeding costs biomass, names a hybrid and stops after a few generations', () => {
  const state = rich();
  assert.strictEqual(game.crossbreed(state, 'Flora.ShipSprout', 'Flora.ShipSprout'), null);
  let parent = game.crossbreed(state, 'Flora.ShipSprout', 'Flora.DeckFern');
  assert.match(parent.name, /^Ship Fern [a-z]+$/);
  assert.ok(state.discovered.includes(parent.id));
  assert.ok(state.ledger[BIOMASS] < 100000);
  const names = new Set();
  for (let i = 0; i < 10; i++) {
    const child = game.crossbreed(state, parent.id, 'Flora.DeckFern');
    if (!child) break;
    assert.ok(child.yield > 0 && child.grow > 0 && data.tuning.botany.colors[child.accent]);
    names.add(child.id);
    parent = child;
  }
  assert.strictEqual(names.size, data.tuning.botany.maxGeneration - 1);
});

test('upgrades raise the rate without repricing the past', () => {
  const state = rich();
  const machine = game.deploy(state, 'Sector.MarsSurface', 'Machine.MineralExtractor', 0, T0);
  const before = state.ledger['Res.Mineral.Iron'];
  assert.ok(game.upgrade(state, machine, T0 + 100_000));
  assert.strictEqual(state.ledger['Res.Mineral.Iron'] - before, 50);
  assert.strictEqual(game.rateOf(state, machine), 0.8);
  assert.ok(game.upgrade(state, machine, T0 + 100_000));
  assert.ok(!game.upgrade(state, machine, T0 + 100_000), 'level 3 is the limit without research');
});

test('contracts count actions, pay research points and rotate', () => {
  const state = game.newState(T0);
  assert.deepStrictEqual(state.contracts.active.map((c) => c.id),
    ['Contract.Sample', 'Contract.Harvest', 'Contract.Iron']);
  assert.strictEqual(game.claim(state, 'Contract.Sample'), null);
  game.sample(state, 'Sector.MarsSurface', 0, T0);
  game.sample(state, 'Sector.MarsSurface', 1, T0);
  assert.ok(game.claim(state, 'Contract.Sample'));
  assert.strictEqual(state.research.points, 15);
  assert.ok(!state.contracts.active.some((c) => c.id === 'Contract.Sample'));
  state.ledger['Res.Mineral.Iron'] = 500;
  assert.ok(game.claim(state, 'Contract.Iron'));
  assert.strictEqual(state.ledger['Res.Mineral.Iron'], 380);
});

test('every contract goal can be tracked and every research effect is known', () => {
  for (const c of data.contracts) {
    const [kind, arg] = c.goal.split(':');
    assert.ok(['sample', 'harvest', 'meteor', 'splice', 'upgrade', 'deliver', 'visit', 'event', 'trade'].includes(kind),
      c.id);
    if (kind === 'deliver') assert.ok(data.resources[arg], c.id);
    if (kind === 'visit') assert.ok(data.sectors[arg], c.id);
  }
  for (const [id, r] of Object.entries(data.research)) {
    const [kind, arg] = r.effect.split(':');
    assert.ok(['speed', 'planters', 'storage', 'maxlevel', 'unlock', 'drone', 'companion'].includes(kind), id);
    if (kind === 'unlock') assert.ok(data.sectors[arg], id);
    if (r.requires) assert.ok(data.research[r.requires], id);
  }
  for (const id of Object.keys(data.sectors)) assert.strictEqual(typeof data.tuning.gravity[id], 'number', id);
});

test('playing contracts unlocks every research without a dead end', () => {
  const state = rich();
  let now = T0;
  for (let round = 0; round < 200 && Object.keys(state.research.done).length < Object.keys(data.research).length; round++) {
    for (const contract of [...state.contracts.active]) {
      contract.progress = 1000;
      game.claim(state, contract.id);
    }
    for (const id of Object.keys(data.research)) game.research(state, id, now += 1000);
  }
  assert.strictEqual(Object.keys(state.research.done).length, Object.keys(data.research).length);
  assert.strictEqual(game.planterCount(state), 8);
  assert.strictEqual(game.maxLevel(state), 5);
  assert.strictEqual(game.lockOf(state, 'Sector.TitanDunes'), null);
});

test('new worlds start locked', () => {
  const state = game.newState(T0);
  assert.strictEqual(game.lockOf(state, 'Sector.EuropaIce'), 'Research.Europa');
  assert.strictEqual(game.lockOf(state, 'Sector.MarsSurface'), null);
});

test('storage research does not hand out time that already passed', () => {
  const state = rich();
  const machine = game.deploy(state, 'Sector.MarsSurface', 'Machine.MineralExtractor', 0, T0);
  const later = T0 + 100 * 3600_000;
  state.research.points = 40;
  const before = game.pendingYield(state, machine, later);
  assert.ok(game.research(state, 'Research.Storage', later));
  assert.strictEqual(game.pendingYield(state, machine, later), before);
  assert.strictEqual(game.pendingYield(state, machine, later + 100 * 3600_000), before * 1.5);
});

test('the drone harvests and replants, limited while away', () => {
  const state = game.newState(T0);
  game.plant(state, 0, 'Flora.ShipSprout', T0);
  state.research.done['Research.Drone'] = true;
  const yieldOf = data.flora['Flora.ShipSprout'].yield;
  assert.strictEqual(game.runDrone(state, T0 + 95_000), 2 * yieldOf);
  assert.strictEqual(state.planters[0].plantedAt, T0 + 90_000);
  assert.strictEqual(game.runDrone(state, T0 + 24 * 3600_000), data.tuning.botany.droneMaxCycles * yieldOf);
  assert.strictEqual(game.runDrone(state, T0 + 24 * 3600_000), 0);
});

test('finds pay loot and research points', () => {
  const state = game.newState(T0);
  const rand = makeStream(5);
  for (let i = 0; i < 60; i++) game.recover(state, rand);
  assert.strictEqual(state.research.points, 60 * data.tuning.events.researchPoints);
  const findable = Object.values(data.flora).filter((f) => f.home !== 'Trader').length;
  assert.strictEqual(state.discovered.length, findable, 'seeds turn up over time, trader species do not');
});

test('radiant plants pay more and are remembered', () => {
  const state = game.newState(T0);
  data.tuning.botany.radiantChance = 1;
  game.plant(state, 0, 'Flora.ShipSprout', T0);
  data.tuning.botany.radiantChance = 0;
  const plain = data.flora['Flora.ShipSprout'].yield;
  assert.strictEqual(game.harvest(state, 0, T0 + 45_000), plain * data.tuning.botany.radiantMultiplier);
  assert.ok(state.radiantFound['Flora.ShipSprout']);
  assert.deepStrictEqual(game.checkAchievements(state, T0).map((a) => a.id), ['Ach.FirstHarvest', 'Ach.Golden']);
  assert.deepStrictEqual(game.unlockedSuits(state), ['Butter']);
});

test('achievements unlock once, pay from now on and use known stats', () => {
  const state = game.newState(T0);
  const machine = game.deploy(state, 'Sector.MarsSurface', 'Machine.MineralExtractor', 0, T0);
  const iron = state.ledger['Res.Mineral.Iron'];
  state.stats.harvests = 1;
  assert.strictEqual(game.checkAchievements(state, T0 + 100_000).length, 1);
  assert.strictEqual(state.ledger['Res.Mineral.Iron'] - iron, 50, 'the past is paid at the old rate');
  assert.ok(Math.abs(game.rateOf(state, machine) - 0.5 * 1.02) < 1e-9);
  assert.strictEqual(game.checkAchievements(state, T0 + 100_000).length, 0);
  for (const a of data.achievements) {
    assert.strictEqual(typeof game.statValue(state, a.stat), 'number', a.id);
    const [kind, value] = a.bonus.split(':');
    assert.ok(kind === 'yield' ? Number(value) > 0 : kind === 'suit' && data.tuning.botany.colors[value], a.id);
  }
});

test('the trader keeps the same offers for a visit and each works once', () => {
  const state = game.newState(T0);
  const { periodSeconds, staySeconds, offers } = data.tuning.trader;
  const start = Math.ceil(T0 / 1000 / periodSeconds) * periodSeconds * 1000;
  assert.strictEqual(game.traderVisit(state, start + staySeconds * 1000), null);
  for (const row of Object.keys(data.resources)) state.ledger[row] = 100000;
  const first = game.traderVisit(state, start);
  assert.strictEqual(first.offers.length, offers);
  const offer = first.offers[0];
  assert.ok(game.trade(state, offer.id, start + 1000));
  assert.ok(!game.trade(state, offer.id, start + 2000));
  assert.deepStrictEqual(game.traderVisit(state, start + 3000).offers.map((o) => o.id), first.offers.map((o) => o.id));
  assert.strictEqual(state.stats.trades, 1);
  assert.ok(!game.trade(state, offer.id, start + staySeconds * 1000 + 1), 'gone');
  for (const t of data.trades) {
    if (t.species) assert.strictEqual(data.flora[t.species].home, 'Trader', t.id);
    if (t.requires) assert.ok(data.research[t.requires], t.id);
  }
});

test('every world has an event that pays', () => {
  const state = game.newState(T0);
  game.deploy(state, 'Sector.EarthOrbit', 'Machine.ThermalGenerator', 0, T0);
  for (const row of Object.keys(data.sectors).filter((r) => r !== data.tuning.hubRow)) {
    assert.ok(game.eventOf(row), row);
    const loot = game.takeEventLoot(state, row, true, T0);
    assert.ok(loot.points > 0 || Object.values(loot.gains).some((n) => n > 0), row);
  }
  assert.strictEqual(state.stats.events, 6);
  assert.strictEqual(state.stats.relics, 1);
  // A flare gives five minutes of the machine's production.
  assert.strictEqual(game.takeEventLoot(state, 'Sector.EarthOrbit', false, T0).gains['Res.Energy.Cell'], 60);
});

test('messages arrive one at a time as things happen', () => {
  const state = game.newState(T0);
  assert.strictEqual(game.nextMessage(state), null);
  game.arrive(state, 'Sector.MarsSurface', T0);
  game.deploy(state, 'Sector.MarsSurface', 'Machine.MineralExtractor', 0, T0);
  assert.strictEqual(game.nextMessage(state).id, 'Story.Drive');
  game.readMessage(state, 'Story.Drive');
  assert.strictEqual(game.nextMessage(state).id, 'Story.Machine');
  for (const m of data.story) {
    const [kind, arg] = m.trigger.split(':');
    assert.ok(kind === 'research' ? data.research[arg] : Number(arg) > 0, m.id);
  }
});

test('a new expedition starts over, keeps the collection and pays Star Seeds', () => {
  const state = rich();
  assert.strictEqual(game.newExpedition(state, T0), 0);
  for (const id of Object.keys(data.research)) state.research.done[id] = true;
  state.contracts.completed = { 'Contract.Iron': 10 };
  state.achievements['Ach.FirstHarvest'] = true;
  const hybrid = game.crossbreed(state, 'Flora.ShipSprout', 'Flora.DeckFern');
  game.deploy(state, 'Sector.MarsSurface', 'Machine.MineralExtractor', 0, T0);
  const expected = Object.keys(data.research).length + 2;
  assert.strictEqual(game.newExpedition(state, T0 + 1000), expected);
  assert.strictEqual(state.starSeeds, expected);
  assert.deepStrictEqual(state.machines, []);
  assert.deepStrictEqual(state.research.done, {});
  assert.deepStrictEqual(state.ledger, data.startingInventory);
  assert.ok(state.discovered.includes(hybrid.id) && game.speciesOf(state, hybrid.id));
  assert.ok(state.achievements['Ach.FirstHarvest']);
  assert.strictEqual(state.stats.expeditions, 1);
  assert.ok(Math.abs(game.yieldFactor(state) - (1.02 + expected * 0.1)) < 1e-9);
});
