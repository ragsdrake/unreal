const test = require('node:test');
const assert = require('node:assert');
const data = require('../js/data.js');
const { createGame } = require('../js/core.js');

const game = createGame(data);
const T0 = 1_800_000_000_000;

test('a new save can afford its first machine', () => {
  const state = game.newState(T0);
  assert.ok(game.deploy(state, data.tuning.startRow, 'Machine.ThermalGenerator', 0, T0));
});

test('every machine is reachable from a new save without deadlock', () => {
  const state = game.newState(T0);
  let now = T0;
  const build = (sector, row, pad) => {
    for (let i = 0; i < 100 && !game.deploy(state, sector, row, pad, now); i++) {
      now += 60_000;
      game.collectWhere(state, now, () => true);
    }
    assert.ok(state.machines.some((m) => m.machineRow === row), row);
  };
  build('Sector.MarsSurface', 'Machine.MineralExtractor', 0);
  build('Sector.EarthOrbit', 'Machine.ThermalGenerator', 0);
  build('Sector.AsteroidBelt', 'Machine.SilicateHarvester', 0);
  build('Sector.MarsSurface', 'Machine.BotanyPod', 1);
});

test('collecting often loses nothing to rounding', () => {
  const state = game.newState(T0);
  game.deploy(state, 'Sector.EarthOrbit', 'Machine.ThermalGenerator', 0, T0);
  const before = state.ledger['Res.Energy.Cell'];
  for (let s = 1; s <= 100; s++) game.collect(state, state.machines[0], T0 + s * 1000);
  assert.strictEqual(state.ledger['Res.Energy.Cell'] - before, 20);
});

test('offline yield is capped and a rewound clock pays nothing', () => {
  const state = game.newState(T0);
  game.deploy(state, 'Sector.MarsSurface', 'Machine.MineralExtractor', 0, T0);
  assert.strictEqual(game.pendingYield(state, state.machines[0], T0 + 100 * 3600_000), 12 * 3600 * 0.5);
  assert.strictEqual(game.pendingYield(state, state.machines[0], T0 - 3600_000), 0);
});

test('sectors reject machines they do not allow', () => {
  const state = game.newState(T0);
  assert.strictEqual(game.deploy(state, 'Sector.AsteroidBelt', 'Machine.ThermalGenerator', 0, T0), null);
});

test('export moves minerals only', () => {
  const state = game.newState(T0);
  state.ledger['Res.Mineral.Silicate'] = 30;
  game.deploy(state, 'Sector.MarsSurface', 'Machine.MineralExtractor', 0, T0);
  game.deploy(state, 'Sector.MarsSurface', 'Machine.BotanyPod', 1, T0);
  state.automatedExport = true;
  assert.deepStrictEqual(Object.keys(game.runExport(state, T0 + 100_000)), ['Res.Mineral.Iron']);
});

test('a genome level boosts organic yield from now on, not for past time', () => {
  const state = game.newState(T0);
  state.ledger['Res.Mineral.Silicate'] = 30;
  game.deploy(state, 'Sector.MarsSurface', 'Machine.BotanyPod', 0, T0);
  state.gene = { step: data.geneSteps.length - 1, phase: 'result', readyAt: 0 };
  assert.ok(game.finishGene(state, T0 + 1000_000));
  assert.strictEqual(state.ledger['Res.Organic.Biomass'], 250);
  assert.strictEqual(game.pendingYield(state, state.machines[0], T0 + 2000_000), 287);
});

test('the same seed rebuilds a sector, another seed changes it', () => {
  for (const sector of Object.keys(data.tuning.sectorThemes)) {
    assert.deepStrictEqual(game.layout(sector, 7), game.layout(sector, 7));
    assert.notDeepStrictEqual(game.layout(sector, 7), game.layout(sector, 8));
    for (let seed = 0; seed < 300; seed++) {
      assert.strictEqual(game.layout(sector, seed).pads.length, data.tuning.sector.padCount, sector + seed);
    }
  }
});
