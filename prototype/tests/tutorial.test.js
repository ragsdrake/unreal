const test = require('node:test');
const assert = require('node:assert');
const data = require('../js/data.js');
const { createGame } = require('../js/core.js');
const { createTutorial } = require('../js/tutorial.js');

const game = createGame(data);
const T0 = 1_800_000_000_000;

test('every tutorial step can be completed in order on a new save', () => {
  const state = game.newState(T0);
  const tutorial = createTutorial(data.tutorial);
  tutorial.start(state);
  const actions = [
    ['moved'], ['panel:pilot'],
    ['arrived', () => game.arrive(state, 'Sector.MarsSurface', T0)],
    ['jumped'], ['panel:pad'],
    ['built', () => game.deploy(state, 'Sector.MarsSurface', 'Machine.MineralExtractor', 0, T0)],
    ['collected'],
    ['arrived', () => game.arrive(state, 'Sector.Hub', T0)],
    ['planted', () => game.plant(state, 0, 'Flora.ShipSprout', T0)],
    ['panel:missions'],
    ['ack'],
  ];
  assert.strictEqual(actions.length, data.tutorial.length);
  actions.forEach(([event, change], index) => {
    assert.strictEqual(tutorial.current(state).id, data.tutorial[index].id);
    change?.();
    assert.ok(tutorial.notify(state, event), event);
  });
  assert.strictEqual(tutorial.current(state), null);
});

test('steps the player already fulfilled are skipped, and skipping ends it', () => {
  const state = game.newState(T0);
  const tutorial = createTutorial(data.tutorial);
  tutorial.start(state);
  state.tutorial.step = data.tutorial.findIndex((s) => s.id === 'Tut.Deploy');
  state.location = 'Sector.MarsSurface';
  game.deploy(state, 'Sector.MarsSurface', 'Machine.MineralExtractor', 0, T0);
  tutorial.notify(state, 'anything');
  assert.strictEqual(tutorial.current(state).id, 'Tut.Collect');
  tutorial.skip(state);
  assert.strictEqual(tutorial.current(state), null);
});

test('a save from before the tutorial has none running', () => {
  const state = game.newState(T0);
  delete state.tutorial;
  const tutorial = createTutorial(data.tutorial);
  assert.strictEqual(tutorial.current(state), null);
  assert.strictEqual(tutorial.notify(state, 'moved'), false);
});

test('jumps are higher and longer where gravity is lower', () => {
  const order = ['Sector.Hub', 'Sector.MarsSurface', 'Sector.LunarCrater', 'Sector.AsteroidBelt'];
  for (let i = 1; i < order.length; i++) {
    assert.ok(game.jumpProfile(order[i]).height > game.jumpProfile(order[i - 1]).height, order[i]);
    assert.ok(game.jumpProfile(order[i]).seconds > game.jumpProfile(order[i - 1]).seconds, order[i]);
  }
  assert.ok(game.floats('Sector.AsteroidBelt') && !game.floats('Sector.MarsSurface'));
});

test('every location has a gravity value and every help key exists', () => {
  for (const row of Object.keys(data.sectors)) assert.strictEqual(typeof data.tuning.gravity[row], 'number', row);
  for (const row of [...Object.keys(data.resources), ...Object.keys(data.machines)]) assert.ok(data.help[row], row);
});
