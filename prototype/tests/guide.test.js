// The yellow arrow: a player who does nothing but what it says must get through the whole game.
const test = require('node:test');
const assert = require('node:assert');
const data = require('../js/data.js');
const { createGame } = require('../js/core.js');
const { createGuide } = require('../js/guide.js');
const icons = require('../js/icons.js');

const game = createGame(data);
const guide = createGuide(data, game);
data.tuning.botany.radiantChance = 0;
const T0 = 1_800_000_000_000;
const { hubRow, startRow } = data.tuning;

// Does one action the way a tap would, and says whether it had any effect.
function follow(state, action, now) {
  const at = state.location;
  const planters = [...Array(game.planterCount(state)).keys()];
  switch (action.do) {
    case 'rock': return game.gather(state, at, guide.readyRock(state, at, now) ?? 0, now) > 0
      || guide.readyRock(state, at, now) === undefined;
    case 'sample': return !!game.sample(state, at, guide.readyWild(state, at, now), now);
    case 'build': return !!game.deploy(state, at, action.arg, action.pad, now);
    case 'fly':
      if (game.jumpBlocker(state, action.arg)) return false;
      game.arrive(state, action.arg, now);
      return state.location === action.arg;
    case 'plant': return planters.filter((i) => game.plant(state, i, state.discovered[0], now)).length > 0;
    case 'harvest': return planters.reduce((sum, i) => sum + game.harvest(state, i, now), 0) > 0;
    case 'gene': return state.gene.phase === 'idle' ? game.runGene(state, now) : !!game.finishGene(state, now);
    case 'gel': {
      const sample = game.gelCase(state);
      return game.pickLane(state, sample.lanes.indexOf(sample.target)).correct;
    }
    case 'claim': return !!game.claim(state, action.arg);
    case 'research': return !!game.research(state, action.arg, now);
    case 'cross': return !!game.crossbreed(state, ...action.arg);
    case 'collect': return state.machines.filter((m) => m.sectorRow === at)
      .reduce((sum, m) => sum + game.collect(state, m, now), 0) > 0;
    case 'refuel': return game.refuel(state);
    case 'upgrade': return !!game.upgrade(state, state.machines.find((m) => m.id === action.arg), now);
    case 'sequence': return !!game.finishSequence(state, true, now);
    case 'find': {
      // A meteorite or world event turns up and is tapped.
      for (const contract of state.contracts.active) {
        if (['meteor', 'event'].includes(data.contracts.find((c) => c.id === contract.id).goal)) contract.progress += 1;
      }
      return true;
    }
    case 'expedition': return game.newExpedition(state, now) > 0;
    default: throw new Error('unknown action ' + action.do);
  }
}

// Plays by the arrow alone until the journey is done. Returns how long it took.
function play(seed) {
  const state = game.newState(T0 + seed * 7919);
  let now = T0;
  let taps = 0;
  let waited = 0;
  const reached = new Set();
  const expeditions = () => state.stats.expeditions;
  for (let turn = 0; turn < 40000 && !expeditions(); turn++) {
    now += 2000; // a slow finger
    game.tickGene(state, now);
    const action = guide.next(state, now);
    reached.add(game.nextGoal(state).id);
    if (action.do === 'wait') {
      waited += 10;
      now += 10_000;
      continue;
    }
    assert.notStrictEqual(action.do, 'done');
    assert.ok(!action.world || action.world === state.location, 'arrow points elsewhere: ' + action.do);
    assert.ok(follow(state, action, now), turn + ': nothing happens on ' + JSON.stringify(action)
      + ' at ' + state.location + ' for ' + game.nextGoal(state)?.id);
    taps += 1;
  }
  assert.strictEqual(expeditions(), 1, 'stuck at ' + game.nextGoal(state)?.id + ' after ' + taps + ' taps, waiting '
    + waited + ' s, next ' + JSON.stringify(guide.next(state, now)) + ' ' + JSON.stringify(state.ledger));
  return { taps, waited, seconds: (now - T0) / 1000, reached };
}

test('following only the arrow finishes the whole journey', () => {
  for (let seed = 0; seed < 8; seed++) {
    const run = play(seed);
    if (seed === 0) console.log('taps', run.taps, 'waiting', Math.round(run.waited / 60), 'min, goals', run.reached.size);
  }
});

test('a far building trip is only started with enough for the flight and the machine', () => {
  // Flying to Europa costs Silicate, and the Ice Drill there costs Silicate too.
  for (const [goalWorld, machine] of [['Sector.AsteroidBelt', 'Machine.SilicateHarvester'], ['Sector.EuropaIce', 'Machine.IceDrill']]) {
    const state = game.newState(T0);
    for (const id of Object.keys(data.research)) state.research.done[id] = true;
    game.arrive(state, hubRow, T0);
    const trip = game.tripCost(goalWorld);
    const costs = data.machines[machine].costs;
    for (const resource of Object.keys(data.resources)) state.ledger[resource] = (trip[resource] || 0) + (costs[resource] || 0);
    const short = Object.keys(trip).find((resource) => costs[resource]) || Object.keys(trip)[0];
    state.ledger[short] -= 1;
    const action = guide.toAction(state, T0, { do: 'build', world: goalWorld, arg: machine, pad: 0, costs });
    assert.notStrictEqual(action.arg, goalWorld, 'set off for ' + goalWorld + ' one ' + short + ' short');
    state.ledger[short] += 1;
    const ready = guide.toAction(state, T0, { do: 'build', world: goalWorld, arg: machine, pad: 0, costs });
    assert.deepStrictEqual([ready.do, ready.arg], ['fly', goalWorld]);
  }
});

test('the arrow always has something to say, from the first second', () => {
  const state = game.newState(T0);
  const first = guide.next(state, T0);
  assert.deepStrictEqual([first.do, first.world], ['rock', null || startRow]);
  for (const key of ['say.walk', 'say.rock', 'say.wait', 'say.done']) assert.ok(data.help[key], key);
});

test('from the ship the arrow leads back down, and between worlds it goes through the ship', () => {
  const state = game.newState(T0);
  game.arrive(state, hubRow, T0);
  assert.deepStrictEqual([guide.next(state, T0).do, guide.next(state, T0).arg], ['fly', startRow]);
  state.research.done['Research.Orbit'] = true;
  game.arrive(state, 'Sector.EarthOrbit', T0);
  const action = guide.toAction(state, T0, { do: 'rock', world: startRow });
  assert.deepStrictEqual([action.do, action.arg], ['fly', hubRow]);
});

test('every picture the tables ask for exists, and every text is short', () => {
  const named = [...data.tutorial, ...data.journey, ...data.geneSteps].map((row) => row.icon)
    .concat(Object.values(icons.RESOURCES), Object.values(icons.WORLDS), Object.values(icons.CONTRACTS));
  for (const name of named) assert.ok(icons.has(name), name);
  for (const row of Object.keys(data.resources)) assert.ok(icons.RESOURCES[row], row);
  for (const row of Object.keys(data.sectors)) assert.ok(icons.WORLDS[row], row);
  for (const contract of data.contracts) assert.ok(icons.CONTRACTS[contract.goal.split(':')[0]], contract.goal);
  // Words a six-year-old can take in at once.
  const words = (text) => text.split(/\s+/).length;
  for (const step of data.tutorial) assert.ok(words(step.text) <= 9, step.id + ': ' + step.text);
  for (const goal of data.journey) assert.ok(words(goal.title) <= 6, goal.id + ': ' + goal.title);
  for (const step of data.geneSteps) assert.ok(words(step.easy) <= 7, step.id);
  for (const [key, text] of Object.entries(data.help)) {
    if (/^(say|howto)\./.test(key)) assert.ok(words(text) <= 9, key + ': ' + text);
  }
});

test('buttons appear when they are first needed', () => {
  const state = game.newState(T0);
  for (const key of Object.keys(data.tuning.reveal)) assert.strictEqual(game.visible(state, key), false, key);
  assert.strictEqual(game.visible(state, 'station.greenhouse'), true, 'no rule means always there');
  game.deploy(state, startRow, 'Machine.ThermalGenerator', 0, T0);
  assert.strictEqual(game.visible(state, 'action.collect'), true);
});

test('the plant in the tutorial is ripe after a few seconds', () => {
  const state = game.newState(T0);
  state.tutorial = { seen: true, active: true, step: 0 };
  game.plant(state, 0, 'Flora.DeckFern', T0);
  assert.strictEqual(game.growth(state, 0, T0 + data.tuning.tutorial.growSeconds * 1000), 1);
  state.tutorial.active = false;
  game.plant(state, 1, 'Flora.DeckFern', T0);
  assert.ok(game.growth(state, 1, T0 + data.tuning.tutorial.growSeconds * 1000) < 1);
});
