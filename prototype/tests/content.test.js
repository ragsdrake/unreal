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
    'achievements', 'radiantFound', 'trade', 'story', 'starSeeds', 'decor', 'sequencer', 'daily', 'cat', 'granted',
    'gene']) delete state[key];
  state.version = 1;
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
    assert.ok(['sample', 'harvest', 'meteor', 'splice', 'genome', 'upgrade', 'deliver', 'visit', 'event', 'trade', 'stardust',
      'sequence'].includes(kind),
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
  assert.strictEqual(game.lockOf(state, 'Sector.MarsSurface'), 'Research.Mars');
  assert.strictEqual(game.lockOf(state, data.tuning.startRow), null, 'the start world is open');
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
  assert.strictEqual(game.traderVisit(state, start), null, 'no trader before the ship has left Earth');
  state.research.done[data.tuning.trader.requires] = true;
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
  assert.strictEqual(state.stats.events, 7);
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
  assert.deepStrictEqual(state.ledger, Object.assign({ 'Res.Stardust': state.ledger['Res.Stardust'] },
    data.startingInventory));
  assert.ok(state.ledger['Res.Stardust'] > 0, 'stardust is kept');
  assert.ok(state.discovered.includes(hybrid.id) && game.speciesOf(state, hybrid.id));
  assert.ok(state.achievements['Ach.FirstHarvest']);
  assert.strictEqual(state.stats.expeditions, 1);
  assert.ok(Math.abs(game.yieldFactor(state) - (1.02 + expected * 0.1)) < 1e-9);
});

test('stardust caught during jumps is counted, golden stars are worth more', () => {
  const state = game.newState(T0);
  assert.strictEqual(game.catchStardust(state, false), 1);
  assert.strictEqual(game.catchStardust(state, true), data.tuning.stardust.goldenValue);
  assert.strictEqual(state.ledger['Res.Stardust'], 1 + data.tuning.stardust.goldenValue);
  assert.strictEqual(state.stats.stardust, state.ledger['Res.Stardust']);
});

test('a gene sequence is stable for a round, pays on success and then rests', () => {
  const rules = data.tuning.sequencer;
  const state = game.newState(T0);
  const first = game.sequenceFor(state);
  assert.strictEqual(first.length, rules.startLength);
  assert.ok(first.every((v) => Number.isInteger(v) && v >= 0 && v < 4));
  assert.deepStrictEqual(game.sequenceFor(state), first, 'closing the panel does not re-roll');

  game.plant(state, 0, 'Flora.ShipSprout', T0);
  const result = game.finishSequence(state, true, T0);
  assert.deepStrictEqual(result, { success: true, points: rules.basePoints + rules.pointsPerLevel });
  assert.strictEqual(state.research.points, result.points);
  assert.ok(Math.abs(game.growth(state, 0, T0) - rules.growthBoost) < 1e-9, 'plants jump ahead');
  assert.strictEqual(game.finishSequence(state, true, T0 + 1000), null, 'resting');
  assert.strictEqual(game.sequencerWait(state, T0), rules.cooldownSeconds);

  const later = T0 + rules.cooldownSeconds * 1000;
  assert.strictEqual(game.sequenceFor(state).length, rules.startLength + 1);
  assert.deepStrictEqual(game.finishSequence(state, false, later), { success: false, points: 0 });
  assert.strictEqual(state.sequencer.level, 1, 'a mistake keeps the level');
  assert.strictEqual(game.sequencerWait(state, later), rules.retrySeconds);

  let now = later;
  for (let i = 0; i < 20; i++) { now += rules.cooldownSeconds * 1000; game.finishSequence(state, true, now); }
  assert.strictEqual(game.sequenceFor(state).length, rules.maxLength);
});

test('furnishings cost resources once and the cat gives a gift now and then', () => {
  const state = game.newState(T0);
  assert.ok(!game.buyDecor(state, 'Decor.Cat'), 'no stardust yet');
  for (const def of data.decor) {
    for (const row of Object.keys(def.costs)) assert.ok(data.resources[row], def.id + ' ' + row);
  }
  for (const row of Object.keys(data.resources)) state.ledger[row] = 1000;
  assert.ok(!game.hasCat(state));
  assert.ok(game.buyDecor(state, 'Decor.Cat'));
  assert.ok(!game.buyDecor(state, 'Decor.Cat'), 'only once');
  assert.ok(game.hasCat(state));
  assert.strictEqual(state.stats.decor, 1);
  assert.strictEqual(game.petCat(state, T0), data.tuning.cat.giftStardust);
  assert.strictEqual(game.petCat(state, T0 + 1000), 0);
  assert.strictEqual(game.petCat(state, T0 + data.tuning.cat.petCooldownSeconds * 1000), data.tuning.cat.giftStardust);
});

test('furnishings never overlap each other, stations or planters', () => {
  const cells = new Set();
  const add = (x, y, name) => { assert.ok(!cells.has(x + ',' + y), name); cells.add(x + ',' + y); };
  // Mirrors the fixed hub layout in js/app.js.
  for (const [x, y] of [[1, 0], [2, 0], [5, 0], [6, 0], [0, 2], [0, 3], [0, 5], [7, 3], [7, 4], [7, 0], [7, 6], [7, 2],
    [2, 6], [3, 6], [4, 6], [5, 6]]) add(x, y, 'station');
  add(data.tuning.daily.crate.x, data.tuning.daily.crate.y, 'crate');
  // The rug lies flat and the cat walks, so neither blocks anything.
  for (const def of data.decor.filter((d) => d.look !== 'rug' && d.look !== 'cat')) {
    for (let x = def.x; x < def.x + def.w; x++) for (let y = def.y; y < def.y + def.d; y++) add(x, y, def.id);
  }
});

test('the daily delivery builds a streak and drops it after a long break', () => {
  const HOUR = 3600_000;
  const state = game.newState(T0);
  let status = game.dailyStatus(state, T0);
  assert.ok(status.ready && status.streak === 1);
  assert.ok(game.claimDaily(state, T0));
  assert.strictEqual(game.claimDaily(state, T0 + HOUR), null);
  assert.strictEqual(game.dailyStatus(state, T0 + HOUR).wait, (data.tuning.daily.cooldownHours - 1) * 3600);
  assert.strictEqual(game.claimDaily(state, T0 + 24 * HOUR).streak, 2);
  assert.strictEqual(game.dailyStatus(state, T0 + 24 * HOUR + 1).streak, 3);
  assert.strictEqual(game.claimDaily(state, T0 + 100 * HOUR).streak, 1, 'too long away');
  game.skip(state, 24 * 3600);
  assert.ok(game.dailyStatus(state, T0 + 100 * HOUR).ready);
  assert.strictEqual(state.stats.dailies, 3);
  for (const reward of data.tuning.daily.rewards) {
    for (const row of Object.keys(reward.items)) assert.ok(data.resources[row], row);
  }
});

test('every sound has a synth recipe and recorded files belong to a sound', () => {
  const samples = require('../js/samples.js');
  const waves = ['sine', 'square', 'triangle', 'sawtooth', 'noise'];
  for (const [id, sound] of Object.entries(data.sounds)) {
    assert.ok(sound.volume > 0 && sound.volume <= 1 && sound.sampleGain > 0, id);
    assert.ok(sound.synth.length, id);
    for (const layer of sound.synth) {
      assert.ok(waves.includes(layer.wave) && layer.dur > 0 && layer.gain > 0 && layer.gain <= 1, id);
      assert.ok(layer.wave === 'noise' ? layer.filter : layer.freq.length === 2, id);
    }
  }
  assert.ok(Object.keys(samples).length >= 12);
  for (const id of Object.keys(samples)) assert.ok(data.sounds[id], id);
});

test('codex, protocols and minerals are well formed and honest about their evidence', () => {
  const statuses = ['Checked', 'Reported', 'Proposed', 'Simplified', 'Fiction'];
  const rules = (rule) => rule === 'none' || /^(visit:Sector\.\w+|research:[\w.]+|\w+:\d+)$/.test(rule);
  const stats = Object.keys(game.newState(T0).stats).concat(['hybrids', 'species', 'minerals']);
  const check = (entry) => {
    assert.ok(statuses.includes(entry.status), entry.id);
    assert.ok(rules(entry.unlock), entry.id + ' ' + entry.unlock);
    const [kind, arg] = entry.unlock.split(':');
    if (kind === 'visit') assert.ok(data.sectors[arg], entry.id);
    else if (kind !== 'none' && kind !== 'research') assert.ok(stats.includes(kind), entry.id + ' ' + kind);
    if (entry.unlock !== 'none') assert.ok(entry.hint, entry.id + ' needs a hint');
    // Anything we claim is "Checked" or "Reported" must say where it comes from.
    if (['Checked', 'Reported', 'Proposed'].includes(entry.status)) assert.match(entry.url, /^https:\/\//, entry.id);
    // Several links need one name each, or a card would show a link under the wrong name.
    const urls = entry.url ? entry.url.split(' ') : [];
    for (const url of urls) assert.match(url, /^https:\/\/\S+$/, entry.id);
    if (urls.length > 1) assert.equal(entry.source.split('; ').length, urls.length, entry.id);
  };
  data.codex.forEach(check);
  data.protocols.forEach(check);
  data.minerals.forEach((m) => check({ unlock: 'none', ...m }));
  assert.ok(new Set(data.codex.map((e) => e.id)).size === data.codex.length);
  assert.ok(data.codex.length >= 25 && data.protocols.length >= 6 && data.minerals.length >= 12);
  for (const entry of data.codex) assert.ok(['Biology', 'Geology', 'Reality Check'].includes(entry.category), entry.id);
  for (const p of data.protocols) {
    assert.ok(p.steps.length >= 4 && p.steps.every((s) => s.text && s.why), p.id);
    assert.ok(p.points > 0, p.id);
  }
  for (const m of data.minerals) {
    assert.ok(m.hardness[0] >= 1 && m.hardness[1] <= 10 && m.hardness[0] <= m.hardness[1], m.id);
    assert.match(m.swatch, /^#[0-9a-f]{6}$/i, m.id);
  }
});

test('every codex entry unlocks through play and unlock rules use one format', () => {
  const state = game.newState(T0);
  const open = () => game.codexOpen(state).length;
  const before = open();
  assert.ok(before > 0 && before < data.codex.length);
  state.stats.harvests = 1;
  assert.ok(open() > before);
  const lunar = game.codexOpen(state).length;
  game.arrive(state, 'Sector.LunarCrater', T0);
  assert.ok(open() > lunar, 'a visit opens entries');
  const id = game.codexNew(state)[0].id;
  assert.ok(game.readCodex(state, id));
  assert.ok(!game.readCodex(state, id), 'reading counts once');
  assert.ok(!game.readCodex(state, 'Codex.Titan'), 'a locked entry cannot be read');
  assert.strictEqual(state.stats.codex, 1);
  // Old saves get the new fields and know the sector they are standing in.
  const old = game.newState(T0);
  delete old.science; delete old.visited; delete old.stats.protocols;
  old.location = 'Sector.MarsSurface';
  game.prepare(old);
  assert.ok(old.visited['Sector.MarsSurface'] && old.science.minerals && old.stats.protocols === 0);
});

test('a protocol is scrambled the same way until it is finished, and pays once', () => {
  const state = game.newState(T0);
  const id = 'Protocol.Pcr';
  const order = game.protocolOrder(state, id);
  assert.deepStrictEqual(game.protocolOrder(state, id), order, 'closing the panel does not re-shuffle');
  assert.deepStrictEqual([...order].sort(), order.map((_, i) => i), 'a permutation');
  assert.ok(order.some((v, i) => v !== i), 'never starts solved');
  assert.strictEqual(game.finishProtocol(state, id), null, 'locked until its unlock rule is met');
  state.stats.sequences = 3;
  const points = data.protocols.find((p) => p.id === id).points;
  assert.deepStrictEqual(game.finishProtocol(state, id), { first: true, points });
  assert.deepStrictEqual(game.finishProtocol(state, id), { first: false, points: 0 });
  assert.strictEqual(state.research.points, points);
  assert.strictEqual(state.stats.protocols, 1);
  assert.notDeepStrictEqual(game.protocolOrder(state, id), order, 'a new run is shuffled differently');
});

test('the mineral kit always has exactly one answer the tests can find', () => {
  const state = game.newState(T0);
  const rules = data.tuning.science.mineral;
  const seen = new Set();
  for (let round = 0; round < 80; round++) {
    state.science.minerals.round = round;
    const sample = game.mineralCase(state);
    assert.deepStrictEqual(game.mineralCase(state), sample, 'stable within a round');
    assert.strictEqual(sample.candidates.length, rules.decoys + 1);
    assert.strictEqual(new Set(sample.candidates).size, sample.candidates.length);
    assert.ok(sample.candidates.includes(sample.id));
    const truth = data.minerals.find((m) => m.id === sample.id);
    for (const other of sample.candidates.filter((c) => c !== sample.id)) {
      assert.ok(game.mineralsDiffer(truth, data.minerals.find((m) => m.id === other)), sample.id + ' vs ' + other);
    }
    seen.add(sample.id);
  }
  assert.ok(seen.size >= 10, 'many different minerals come up');
});

test('a wrong guess is explained by a test that was run; a right one pays and rests', () => {
  const state = game.newState(T0);
  const sample = game.mineralCase(state);
  const wrong = sample.candidates.find((id) => id !== sample.id);
  assert.deepStrictEqual(game.identifyMineral(state, wrong, T0), { correct: false });
  assert.strictEqual(game.mineralConflict(sample.id, wrong, []), null, 'without tests nothing rules it out');
  const all = data.tuning.science.tests;
  const why = game.mineralConflict(sample.id, wrong, all);
  assert.ok(why && why.seen !== why.expected);
  const rules = data.tuning.science.mineral;
  assert.deepStrictEqual(game.identifyMineral(state, sample.id, T0), { correct: true, first: true, points: rules.firstPoints });
  assert.strictEqual(game.identifyMineral(state, sample.id, T0 + 1000), null, 'resting');
  assert.strictEqual(game.mineralWait(state, T0), rules.cooldownSeconds);
  assert.strictEqual(game.statValue(state, 'minerals'), 1);
  // A mineral not yet found is preferred, so the cabinet fills up.
  let now = T0;
  for (let i = 0; i < 12; i++) {
    now += (rules.cooldownSeconds + 1) * 1000;
    const next = game.mineralCase(state);
    assert.ok(!state.science.minerals.found[next.id] || game.statValue(state, 'minerals') === data.minerals.length);
    game.identifyMineral(state, next.id, now);
  }
  assert.strictEqual(game.statValue(state, 'minerals'), data.minerals.length);
  const repeat = game.mineralCase(state);
  now += (rules.cooldownSeconds + 1) * 1000;
  assert.deepStrictEqual(game.identifyMineral(state, repeat.id, now), { correct: true, first: false, points: rules.repeatPoints });
});

test('a new expedition keeps what the player learned', () => {
  const state = game.newState(T0);
  state.stats.sequences = 3;
  state.science.read['Codex.Bases'] = true;
  state.science.protocols['Protocol.Pcr'] = { runs: 1, solved: true };
  state.science.minerals.found['Mineral.Quartz'] = true;
  state.visited['Sector.EuropaIce'] = true;
  state.research.done[data.tuning.expedition.requires] = true;
  game.newExpedition(state, T0);
  assert.ok(state.science.read['Codex.Bases'] && state.science.protocols['Protocol.Pcr'].solved);
  assert.ok(state.science.minerals.found['Mineral.Quartz'] && state.visited['Sector.EuropaIce']);
});

test('the Earth in the backdrop follows real geography', () => {
  const { surfaceAt } = require('../js/space.js').SIB_SPACE;
  const land = { London: [0, 52], Moscow: [37, 55], Delhi: [77, 28], Tokyo: [139, 36], Sydney: [150, -33],
    NewYork: [-75, 41], BuenosAires: [-60, -35], Nairobi: [37, -1] };
  const sea = { MidAtlantic: [-35, 30], Pacific: [-150, 0], IndianOcean: [75, -25], Mediterranean: [18, 35],
    HudsonBay: [-85, 60], GulfOfMexico: [-90, 25] };
  for (const [name, [lon, lat]] of Object.entries(land)) {
    assert.ok(!['ocean', 'shallows'].includes(surfaceAt(lon, lat)), name + ' should be land');
  }
  for (const [name, [lon, lat]] of Object.entries(sea)) {
    assert.ok(['ocean', 'shallows'].includes(surfaceAt(lon, lat)), name + ' should be sea');
  }
  assert.strictEqual(surfaceAt(10, 23), 'desert', 'Sahara');
  assert.strictEqual(surfaceAt(-62, -4), 'jungle', 'Amazon');
  assert.strictEqual(surfaceAt(0, -82), 'ice', 'Antarctica');
  assert.strictEqual(surfaceAt(-42, 72), 'ice', 'Greenland');
});
