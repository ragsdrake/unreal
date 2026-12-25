// Game rules only: no DOM, no rendering. Each block names the Unreal class it mirrors.
(function (root) {
  'use strict';

  const { t } = typeof module !== 'undefined' ? require('./i18n.js') : root.SIB_I18N;
  const HOUR_SECONDS = 3600;
  // Raised when a save needs converting; upgradeSave brings older ones up to date.
  const SAVE_VERSION = 2;

  // USIBRandomLibrary: content-hashed seeds and a deterministic stream.
  function hashString(text) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return hash >>> 0;
  }

  function makeStream(seed) {
    let a = seed >>> 0;
    return function next() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function createGame(data) {
    const tuning = data.tuning;
    const hubRow = tuning.hubRow;
    const startRow = tuning.startRow;

    // USIBSaveGame
    function newState(now) {
      return prepare({
        version: SAVE_VERSION,
        granted: {},
        ledger: Object.assign({}, data.startingInventory),
        machines: [],
        nextId: 1,
        seeds: {},
        entropy: now % 4294967296,
        hull: tuning.hull.start,
        autopilot: false,
        spliceLevel: 0,
        automatedExport: false,
        location: startRow,
        boulders: {},
        lastSessionAt: now,
        news: 6,
      });
    }

    // A hybrid takes the first word of one parent and the second of the other: "Deck Daisy lumen".
    // German plant names join their two words with a hyphen, and so do their hybrids.
    function hybridName(first, second, epithet) {
      const words = (species) => species.name.split(/[ -]/);
      const join = (first.name + second.name).includes('-') ? '-' : ' ';
      return words(first)[0] + join + (words(second)[1] || words(second)[0]) + ' ' + epithet;
    }

    // Names are kept in the save; rebuilding them lets them follow the player's language.
    function renameHybrids(state) {
      for (const hybrid of state.hybrids) {
        const [first, second] = (hybrid.parents || []).map((id) => speciesOf(state, id));
        if (!first || !second) continue;
        hybrid.epithet = hybrid.epithet || hybrid.name.split(' ').pop();
        hybrid.name = hybridName(first, second, hybrid.epithet);
      }
    }

    // Fills in whatever an older save does not have yet.
    function prepare(state) {
      state.planters = state.planters || {};
      state.discovered = state.discovered || tuning.botany.starters.slice();
      state.hybrids = state.hybrids || [];
      state.wild = state.wild || {};
      state.research = state.research || { points: 0, done: {} };
      state.contracts = state.contracts || { active: [], completed: {} };
      for (const machine of state.machines) machine.level = machine.level || 1;
      const completed = Object.values(state.contracts.completed).reduce((sum, n) => sum + n, 0);
      state.stats = Object.assign({ harvests: 0, jumps: 0, machines: state.machines.length, finds: 0, radiant: 0,
        events: 0, trades: 0, contracts: completed, relics: 0, planted: 0, expeditions: 0, stardust: 0, sequences: 0,
        decor: 0, dailies: 0, pets: 0, protocols: 0, codex: 0, gathered: 0, samples: 0, genomes: 0 }, state.stats);
      state.granted = state.granted || {};
      state.gene = state.gene || { step: 0, phase: 'idle', readyAt: 0 };
      if ((state.version || 1) < 2) upgradeSave(state);
      state.achievements = state.achievements || {};
      state.radiantFound = state.radiantFound || {};
      state.trade = state.trade || { visit: -1, offers: [], used: [] };
      state.story = state.story || { read: [] };
      renameHybrids(state);
      state.starSeeds = state.starSeeds || 0;
      state.decor = state.decor || {};
      state.sequencer = state.sequencer || { level: 0, round: 0, readyAt: 0 };
      state.daily = state.daily || { last: 0, streak: 0 };
      state.cat = state.cat || { readyAt: 0 };
      state.visited = state.visited || {};
      if (state.location) state.visited[state.location] = true;
      state.science = state.science || { read: {}, protocols: {}, minerals: { found: {}, round: 0, readyAt: 0 } };
      if (state.location && state.location !== hubRow && state.seeds[state.location] === undefined) {
        state.seeds[state.location] = hashString(state.entropy + ':' + state.lastSessionAt + ':' + state.location);
      }
      fillContracts(state);
      return state;
    }

    // Saves from before the start planet keep the worlds that were open then, and count what was already done.
    function upgradeSave(state) {
      for (const id of tuning.openBeforeRoutes) state.granted[id] = true;
      if (state.machines.length) state.stats.gathered = Math.max(state.stats.gathered, 3);
      if ((state.discovered || []).length > tuning.botany.starters.length) state.stats.samples = 1;
      // The tutorial starts at Earth Base, so a running game hears about the changes through What's New instead.
      state.tutorial = { seen: true, active: false, step: 0 };
      state.version = SAVE_VERSION;
    }

    // A stored save of this or an earlier version, or null if there is none that can be read.
    function readSave(text) {
      try {
        const saved = JSON.parse(text);
        return saved && saved.version >= 1 && saved.version <= SAVE_VERSION ? saved : null;
      } catch (error) {
        return null;
      }
    }

    // Researched, or open from before the flight plan existed.
    function has(state, id) {
      return !!(state.research.done[id] || state.granted[id]);
    }

    // Unlocks and bonuses granted by finished research (DT_Research, Effect column).
    function bonus(state, key, base) {
      let value = base;
      for (const id of Object.keys(state.research.done)) {
        const [name, arg] = data.research[id].effect.split(':');
        if (name === key) value = Number(arg);
      }
      return value;
    }

    const speedFactor = (state) => bonus(state, 'speed', 1);
    const storageFactor = (state) => bonus(state, 'storage', 1);
    const maxLevel = (state) => bonus(state, 'maxlevel', tuning.upgrades.maxLevel);
    const planterCount = (state) => tuning.botany.planters + bonus(state, 'planters', 0);
    const hasDrone = (state) => bonus(state, 'drone', 0) > 0;
    const hasCompanion = (state) => bonus(state, 'companion', 0) > 0;

    // Permanent bonus from achievements and Star Seeds; applies to machines and plants.
    function yieldFactor(state) {
      let extra = state.starSeeds * tuning.expedition.yieldPerStarSeed;
      for (const a of data.achievements) {
        const [kind, value] = a.bonus.split(':');
        if (kind === 'yield' && state.achievements[a.id]) extra += Number(value);
      }
      return 1 + extra;
    }

    // The research that still keeps a destination closed, or null.
    function lockOf(state, sectorRow) {
      return Object.keys(data.research).find((id) =>
        data.research[id].effect === 'unlock:' + sectorRow && !has(state, id)) || null;
    }

    // UIdleEconomySubsystem
    function multiplier(state, resource) {
      return resource.startsWith(tuning.geneSplice.affectsPrefix)
        ? Math.pow(tuning.geneSplice.yieldMultiplier, state.spliceLevel)
        : 1;
    }

    function rateOf(state, machine) {
      const def = data.machines[machine.machineRow];
      const level = 1 + tuning.upgrades.yieldPerLevel * ((machine.level || 1) - 1);
      return def.yieldPerSecond * level * multiplier(state, def.resource) * yieldFactor(state);
    }

    function capSeconds(state, machine) {
      return data.machines[machine.machineRow].maxOfflineHours * storageFactor(state) * HOUR_SECONDS;
    }

    function elapsedSeconds(machine, now) {
      return (now - machine.lastCollectAt) / 1000;
    }

    function pendingYield(state, machine, now) {
      const seconds = Math.min(Math.max(elapsedSeconds(machine, now), 0), capSeconds(state, machine));
      return Math.floor(seconds * rateOf(state, machine) + 1e-6);
    }

    function addResource(state, resource, amount) {
      state.ledger[resource] = (state.ledger[resource] || 0) + amount;
    }

    function collect(state, machine, now) {
      const def = data.machines[machine.machineRow];
      const amount = pendingYield(state, machine, now);
      const elapsed = elapsedSeconds(machine, now);
      if (elapsed < 0 || elapsed >= capSeconds(state, machine)) {
        machine.lastCollectAt = now;
      } else {
        // Advance only by the time actually paid out, so fractions are never lost.
        machine.lastCollectAt += (amount / rateOf(state, machine)) * 1000;
      }
      if (amount > 0) addResource(state, def.resource, amount);
      return amount;
    }

    function collectWhere(state, now, filter) {
      const gains = {};
      for (const machine of state.machines) {
        if (!filter(machine)) continue;
        const amount = collect(state, machine, now);
        const resource = data.machines[machine.machineRow].resource;
        if (amount > 0) gains[resource] = (gains[resource] || 0) + amount;
      }
      return gains;
    }

    function missingFor(state, costs) {
      const missing = {};
      for (const resource of Object.keys(costs)) {
        const short = costs[resource] - (state.ledger[resource] || 0);
        if (short > 0) missing[resource] = short;
      }
      return missing;
    }

    function trySpend(state, costs) {
      if (Object.keys(missingFor(state, costs)).length) return false;
      for (const resource of Object.keys(costs)) state.ledger[resource] -= costs[resource];
      return true;
    }

    // APlanetarySector::TryDeployMachine
    function deploy(state, sectorRow, machineRow, pad, now) {
      const sector = data.sectors[sectorRow];
      if (!sector || !sector.allowed.includes(machineRow)) return null;
      if (state.machines.some((m) => m.sectorRow === sectorRow && m.pad === pad)) return null;
      if (!trySpend(state, data.machines[machineRow].costs)) return null;
      const machine = { id: state.nextId++, machineRow, sectorRow, pad, level: 1, deployedAt: now, lastCollectAt: now };
      state.machines.push(machine);
      state.stats.machines += 1;
      return machine;
    }

    // AGeneLab: a Genome Project runs through the steps of DT_GeneSteps, one after the other, by timestamp.
    function geneStatus(state, now) {
      const run = state.gene;
      const def = data.geneSteps[run.step];
      return { index: run.step, def, phase: run.phase, done: state.spliceLevel >= tuning.geneSplice.maxLevel,
        wait: run.phase === 'running' ? Math.max(0, Math.ceil((run.readyAt - now) / 1000)) : 0,
        share: run.phase === 'running' && def.seconds
          ? Math.min(1, Math.max(0, 1 - (run.readyAt - now) / (def.seconds * 1000))) : 0,
        missing: missingFor(state, def.costs) };
    }

    // Moves a finished step on. Returns it, or null while nothing has changed.
    function tickGene(state, now) {
      const run = state.gene;
      if (run.phase !== 'running' || now < run.readyAt) return null;
      const def = data.geneSteps[run.step];
      if (def.kind === 'work') {
        run.step += 1;
        run.phase = 'idle';
      } else {
        // The gel waits to be read, the new line waits to be planted.
        run.phase = 'result';
      }
      return def;
    }

    function runGene(state, now) {
      const run = state.gene;
      if (run.phase !== 'idle' || state.spliceLevel >= tuning.geneSplice.maxLevel) return false;
      const def = data.geneSteps[run.step];
      if (!trySpend(state, def.costs)) return false;
      if (def.seconds) {
        run.phase = 'running';
        run.readyAt = now + def.seconds * 1000;
      } else if (def.kind === 'work') {
        run.step += 1;
      } else {
        run.phase = 'result';
      }
      return true;
    }

    // Which band sits in which lane. Fixed per project, so closing the panel cannot re-roll it.
    function gelCase(state) {
      const { ladder, lanes } = tuning.genomeProject;
      const rand = makeStream(hashString(state.entropy + ':gel:' + state.spliceLevel + ':' + state.stats.expeditions));
      const target = ladder[1 + Math.floor(rand() * (ladder.length - 2))];
      const others = ladder.filter((size) => size !== target);
      const sizes = [target];
      while (sizes.length < lanes) sizes.push(others.splice(Math.floor(rand() * others.length), 1)[0]);
      for (let i = sizes.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [sizes[i], sizes[j]] = [sizes[j], sizes[i]];
      }
      return { target, lanes: sizes };
    }

    function pickLane(state, lane) {
      const run = state.gene;
      if (data.geneSteps[run.step].kind !== 'gel' || run.phase !== 'result') return null;
      const { target, lanes } = gelCase(state);
      if (lanes[lane] !== target) return { correct: false, longer: lanes[lane] > target };
      run.step += 1;
      run.phase = 'idle';
      return { correct: true };
    }

    function finishGene(state, now) {
      const run = state.gene;
      if (data.geneSteps[run.step].kind !== 'finish' || run.phase !== 'result') return false;
      // Settle at the old rate first so the new multiplier is not applied to past time.
      collectWhere(state, now, (m) =>
        data.machines[m.machineRow].resource.startsWith(tuning.geneSplice.affectsPrefix));
      state.spliceLevel += 1;
      state.gene = { step: 0, phase: 'idle', readyAt: 0 };
      state.stats.genomes += 1;
      track(state, 'genome', 1);
      return true;
    }

    // UShipStatusComponent
    function repair(state) {
      if (state.hull >= tuning.hull.max) return false;
      if (!trySpend(state, tuning.hull.repairCost)) return false;
      state.hull = Math.min(tuning.hull.max, state.hull + tuning.hull.repairAmount);
      return true;
    }

    function upgradeCost(machine) {
      const factor = Math.pow(tuning.upgrades.costGrowth, machine.level || 1);
      return Object.fromEntries(Object.entries(data.machines[machine.machineRow].costs)
        .map(([resource, amount]) => [resource, Math.round(amount * factor)]));
    }

    function upgrade(state, machine, now) {
      if (machine.level >= maxLevel(state)) return false;
      const cost = upgradeCost(machine);
      if (Object.keys(missingFor(state, cost)).length) return false;
      // Settle at the old level first.
      collect(state, machine, now);
      trySpend(state, cost);
      machine.level += 1;
      track(state, 'upgrade', 1);
      return true;
    }

    // ---------- botany (UPlanterComponent, AGeneLab) ----------
    const speciesOf = (state, id) => data.flora[id] || state.hybrids.find((h) => h.id === id) || null;
    const nativeOf = (sectorRow) => Object.keys(data.flora).find((id) => data.flora[id].home === sectorRow) || null;
    const harvestAmount = (state, id, radiant) => Math.round(speciesOf(state, id).yield
      * multiplier(state, tuning.botany.resource) * yieldFactor(state) * (radiant ? tuning.botany.radiantMultiplier : 1));

    function countRadiant(state, planter) {
      state.stats.radiant += 1;
      state.radiantFound[planter.species] = true;
    }

    function discover(state, id) {
      if (state.discovered.includes(id)) return false;
      state.discovered.push(id);
      return true;
    }

    // 0..1, or null for an empty planter. Derived from the planting time, so it also grows while away.
    function growth(state, index, now) {
      const planter = state.planters[index];
      if (!planter) return null;
      const grow = speciesOf(state, planter.species).grow;
      return Math.min(1, Math.max(0, (now - planter.plantedAt) / (grow * 1000)));
    }

    function plant(state, index, id, now) {
      if (index < 0 || index >= planterCount(state) || state.planters[index]) return false;
      if (!state.discovered.includes(id)) return false;
      state.stats.planted += 1;
      const rand = makeStream(hashString(state.entropy + ':plant:' + state.stats.planted));
      // Nobody should sit and wait in the tutorial, so its plant is nearly grown when it goes in.
      const head = state.tutorial?.active ? Math.max(0, speciesOf(state, id).grow - tuning.tutorial.growSeconds) : 0;
      state.planters[index] = { species: id, plantedAt: now - head * 1000,
        radiant: rand() < tuning.botany.radiantChance };
      return true;
    }

    function harvest(state, index, now) {
      if (growth(state, index, now) !== 1) return 0;
      const planter = state.planters[index];
      const amount = harvestAmount(state, planter.species, planter.radiant);
      if (planter.radiant) countRadiant(state, planter);
      delete state.planters[index];
      addResource(state, tuning.botany.resource, amount);
      state.stats.harvests += 1;
      track(state, 'harvest', 1);
      return amount;
    }

    // Research.Drone: ripe plants are harvested and replanted, a limited number of times while away.
    function runDrone(state, now) {
      if (!hasDrone(state)) return 0;
      let total = 0;
      for (const planter of Object.values(state.planters)) {
        const grow = speciesOf(state, planter.species).grow * 1000;
        const ripe = Math.floor((now - planter.plantedAt) / grow);
        if (ripe < 1) continue;
        const cycles = Math.min(ripe, tuning.botany.droneMaxCycles);
        planter.plantedAt = ripe > cycles ? now : planter.plantedAt + cycles * grow;
        total += cycles * harvestAmount(state, planter.species);
        if (planter.radiant) {
          total += harvestAmount(state, planter.species, true) - harvestAmount(state, planter.species);
          countRadiant(state, planter);
          planter.radiant = false;
        }
        state.stats.harvests += cycles;
        track(state, 'harvest', cycles);
      }
      if (total) addResource(state, tuning.botany.resource, total);
      return total;
    }

    // Wild plants give their seed the first time and a little Biomass afterwards.
    function sample(state, sectorRow, index, now) {
      const id = nativeOf(sectorRow);
      const key = sectorRow + ':' + index;
      if (!id || now < (state.wild[key] || 0)) return null;
      state.wild[key] = now + tuning.botany.sampleCooldownSeconds * 1000;
      const found = discover(state, id);
      state.stats.samples += 1;
      const biomass = found ? 0 : Math.round(harvestAmount(state, id) * tuning.botany.sampleShare);
      if (biomass) addResource(state, tuning.botany.resource, biomass);
      track(state, 'sample', 1);
      return { species: id, found, biomass };
    }

    function crossCost(state, a, b) {
      const average = (speciesOf(state, a).yield + speciesOf(state, b).yield) / 2;
      return { [tuning.botany.resource]: Math.max(tuning.botany.spliceBiomass, Math.round(average)) };
    }

    function crossBlocker(state, a, b) {
      if (!a || !b || a === b) return t('Pick two different species.');
      if (state.hybrids.length >= tuning.botany.maxHybrids) return t('The seed vault is full.');
      const generation = Math.max(speciesOf(state, a).generation || 0, speciesOf(state, b).generation || 0);
      return generation >= tuning.botany.maxGeneration ? t('These genes are too unstable to cross again.') : '';
    }

    // What a cross of these two could look like, before paying for it.
    function crossPreview(state, a, b) {
      if (crossBlocker(state, a, b)) return null;
      const rules = tuning.botany;
      const first = speciesOf(state, a);
      const second = speciesOf(state, b);
      const factor = multiplier(state, rules.resource) * yieldFactor(state);
      const range = (value, [low, high]) => [Math.round(value * low), Math.round(value * high)];
      return { yield: range((first.yield + second.yield) / 2, rules.vigour).map((v) => Math.round(v * factor)),
        grow: range((first.grow + second.grow) / 2, rules.growthBlend),
        shapes: [...new Set([first.shape, second.shape])],
        color: first.color, accent: second.accent === first.color ? second.color : second.accent,
        mutationChance: rules.mutationChance,
        generation: Math.max(first.generation || 0, second.generation || 0) + 1 };
    }

    // Every hybrid comes from its own seed, so no two are identical.
    function crossbreed(state, a, b) {
      if (crossBlocker(state, a, b) || !trySpend(state, crossCost(state, a, b))) return null;
      const rules = tuning.botany;
      const first = speciesOf(state, a);
      const second = speciesOf(state, b);
      const number = state.hybrids.length + 1;
      const rand = makeStream(hashString(state.entropy + ':' + a + ':' + b + ':' + number));
      const pick = (list) => list[Math.floor(rand() * list.length)];
      const between = ([low, high]) => low + rand() * (high - low);
      const mutated = rand() < rules.mutationChance;
      let accent = mutated ? pick(Object.keys(rules.colors)) : second.accent;
      if (accent === first.color) accent = second.color;
      const epithet = pick(rules.epithets);
      const hybrid = {
        id: 'Hybrid.' + number,
        name: hybridName(first, second, epithet),
        epithet,
        shape: mutated ? pick(rules.shapes) : pick([first.shape, second.shape]),
        color: first.color,
        accent,
        grow: Math.round(((first.grow + second.grow) / 2) * between(rules.growthBlend)),
        yield: Math.round(((first.yield + second.yield) / 2) * between(rules.vigour)),
        generation: Math.max(first.generation || 0, second.generation || 0) + 1,
        parents: [a, b],
        mutated,
      };
      state.hybrids.push(hybrid);
      discover(state, hybrid.id);
      track(state, 'splice', 1);
      return hybrid;
    }

    // ---------- contracts and research (UMissionSubsystem) ----------
    const contractDef = (id) => data.contracts.find((c) => c.id === id);

    function fillContracts(state, skip) {
      const active = state.contracts.active;
      const done = (c) => state.contracts.completed[c.id] || 0;
      while (active.length < tuning.missions.activeContracts) {
        const met = (rule) => !rule || (data.research[rule] ? has(state, rule) : unlockMet(state, rule));
        const open = data.contracts.filter((c) => met(c.requires)
          && c.id !== skip && !active.some((a) => a.id === c.id));
        if (!open.length) break;
        // The least often completed comes first; ties follow the table order.
        open.sort((a, b) => done(a) - done(b));
        active.push({ id: open[0].id, progress: 0 });
      }
    }

    function track(state, goal, count) {
      for (const contract of state.contracts.active) {
        if (contractDef(contract.id).goal === goal) contract.progress += count;
      }
    }

    function contractStatus(state, contract) {
      const def = contractDef(contract.id);
      const times = state.contracts.completed[contract.id] || 0;
      const amount = Math.round(def.amount * (1 + tuning.missions.amountGrowth * times));
      const [kind, resource] = def.goal.split(':');
      const have = kind === 'deliver' ? state.ledger[resource] || 0 : contract.progress;
      return { def, amount, have: Math.min(have, amount), ready: have >= amount,
        delivers: kind === 'deliver' ? resource : null };
    }

    function claim(state, id) {
      const index = state.contracts.active.findIndex((c) => c.id === id);
      if (index < 0) return null;
      const status = contractStatus(state, state.contracts.active[index]);
      if (!status.ready) return null;
      if (status.delivers) trySpend(state, { [status.delivers]: status.amount });
      for (const [resource, amount] of Object.entries(status.def.reward)) addResource(state, resource, amount);
      state.research.points += status.def.points;
      state.stats.contracts += 1;
      state.contracts.completed[id] = (state.contracts.completed[id] || 0) + 1;
      state.contracts.active.splice(index, 1);
      fillContracts(state, id);
      return status.def;
    }

    function researchBlocker(state, id) {
      const def = data.research[id];
      if (has(state, id)) return t('Done.');
      if (def.requires && !has(state, def.requires)) {
        return t('Needs {name} first.', { name: data.research[def.requires].name });
      }
      if (state.research.points < def.points) {
        return t('{n} more points needed.', { n: def.points - state.research.points });
      }
      return Object.keys(missingFor(state, def.costs)).length ? t('Resources missing.') : '';
    }

    function research(state, id, now) {
      if (researchBlocker(state, id)) return false;
      const def = data.research[id];
      const kind = def.effect.split(':')[0];
      // A new bonus must not apply to time that has already passed.
      if (kind === 'storage') {
        for (const m of state.machines) m.lastCollectAt = Math.max(m.lastCollectAt, now - capSeconds(state, m) * 1000);
      }
      if (kind === 'drone') {
        for (const p of Object.values(state.planters)) {
          p.plantedAt = Math.max(p.plantedAt, now - speciesOf(state, p.species).grow * 1000);
        }
      }
      trySpend(state, def.costs);
      state.research.points -= def.points;
      state.research.done[id] = true;
      fillContracts(state);
      return true;
    }

    // Meteorites and supply pods: a short-lived find while you are on site.
    function recover(state, rand) {
      const rules = tuning.events;
      const names = Object.keys(rules.loot);
      const resource = names[Math.floor(rand() * names.length)];
      const [low, high] = rules.loot[resource];
      const amount = low + Math.floor(rand() * (high - low + 1));
      addResource(state, resource, amount);
      state.research.points += rules.researchPoints;
      // Trader species can only be bought.
      const unknown = Object.keys(data.flora)
        .filter((id) => data.flora[id].home !== 'Trader' && !state.discovered.includes(id));
      let species = null;
      if (unknown.length && rand() < rules.seedChance) {
        species = unknown[Math.floor(rand() * unknown.length)];
        discover(state, species);
      }
      state.stats.finds += 1;
      track(state, 'meteor', 1);
      return { resource, amount, points: rules.researchPoints, species };
    }

    // ---------- achievements ----------
    function statValue(state, stat) {
      if (stat === 'species') return state.discovered.length;
      if (stat === 'hybrids') return state.hybrids.length;
      if (stat === 'minerals') return Object.keys(state.science.minerals.found).length;
      return state.stats[stat] || 0;
    }

    function checkAchievements(state, now) {
      const fresh = data.achievements.filter((a) => !state.achievements[a.id] && statValue(state, a.stat) >= a.target);
      // Settle first, so a new yield bonus does not reprice time that has already passed.
      if (fresh.some((a) => a.bonus.startsWith('yield:'))) collectWhere(state, now, () => true);
      for (const a of fresh) state.achievements[a.id] = true;
      return fresh;
    }

    const unlockedSuits = (state) => data.achievements
      .filter((a) => state.achievements[a.id] && a.bonus.startsWith('suit:')).map((a) => a.bonus.split(':')[1]);

    // ---------- travelling trader ----------
    // Docks on a fixed rhythm; the offers are fixed for the whole visit, so reloading cannot re-roll them.
    function traderVisit(state, now) {
      const { periodSeconds, staySeconds, offers, requires } = tuning.trader;
      if (requires && !has(state, requires)) return null;
      const seconds = now / 1000;
      const into = seconds % periodSeconds;
      if (into >= staySeconds) return null;
      const visit = Math.floor(seconds / periodSeconds);
      if (state.trade.visit !== visit) {
        const rand = makeStream(hashString(state.entropy + ':trade:' + visit));
        const pool = data.trades.filter((t) => (!t.requires || has(state, t.requires))
          && !(t.species && state.discovered.includes(t.species)));
        const chosen = [];
        while (chosen.length < offers && pool.length) {
          chosen.push(pool.splice(Math.floor(rand() * pool.length), 1)[0].id);
        }
        state.trade = { visit, offers: chosen, used: [] };
      }
      return { offers: state.trade.offers.map((id) => data.trades.find((t) => t.id === id)).filter(Boolean),
        leavesIn: Math.ceil(staySeconds - into) };
    }

    const traded = (state, offer) => state.trade.used.includes(offer.id)
      || (!!offer.species && state.discovered.includes(offer.species));

    function trade(state, id, now) {
      const offer = traderVisit(state, now)?.offers.find((t) => t.id === id);
      if (!offer || traded(state, offer) || !trySpend(state, offer.give)) return false;
      for (const [resource, amount] of Object.entries(offer.get)) addResource(state, resource, amount);
      state.research.points += offer.points;
      if (offer.species) discover(state, offer.species);
      state.trade.used.push(id);
      state.stats.trades += 1;
      track(state, 'trade', 1);
      return true;
    }

    // ---------- world events ----------
    const eventOf = (sectorRow) => data.worldEvents[sectorRow] || null;

    // One pickup of an event. `first` marks the first one, which counts as taking part.
    function takeEventLoot(state, sectorRow, first, now) {
      const event = eventOf(sectorRow);
      const gains = {};
      let points = 0;
      const give = (resource, amount) => {
        if (amount <= 0) return;
        gains[resource] = (gains[resource] || 0) + amount;
        addResource(state, resource, amount);
      };
      if (event.kind === 'relic') {
        points = event.amount;
        state.research.points += points;
        state.stats.relics += 1;
      } else if (event.kind === 'flare') {
        // Every machine here gets `amount` minutes of production at once.
        for (const machine of state.machines.filter((m) => m.sectorRow === sectorRow)) {
          give(data.machines[machine.machineRow].resource, Math.floor(rateOf(state, machine) * event.amount * 60));
        }
        if (!Object.keys(gains).length) give(event.resource, event.amount);
      } else {
        give(event.resource, event.amount);
      }
      if (first) {
        state.stats.events += 1;
        track(state, 'event', 1);
      }
      return { gains, points };
    }

    // One rule format for story messages, codex entries and protocols: none, research:ID, visit:SECTOR or STAT:AMOUNT.
    function unlockMet(state, rule) {
      if (!rule || rule === 'none') return true;
      const [kind, arg] = rule.split(':');
      if (kind === 'research') return has(state, arg);
      if (kind === 'visit') return !!state.visited[arg];
      if (kind === 'machine') return state.machines.some((m) => m.machineRow === arg);
      if (kind === 'genome') return state.spliceLevel >= Number(arg);
      return statValue(state, kind) >= Number(arg);
    }

    // Buttons and numbers appear once they mean something (tuning.reveal).
    const visible = (state, key) => unlockMet(state, tuning.reveal[key]);

    // ---------- journey (DT_Journey): the next step is the first goal that is not done ----------
    const withProgress = (state, goal) => {
      const [kind, amount] = goal.doneWhen.split(':');
      const counted = Number(amount) > 1 && kind !== 'genome';
      return { ...goal, done: unlockMet(state, goal.doneWhen),
        progress: counted ? Math.min(statValue(state, kind), Number(amount)) + '/' + amount : '' };
    };
    const journey = (state) => data.journey.map((goal) => withProgress(state, goal));
    const nextGoal = (state) => journey(state).find((goal) => !goal.done) || null;

    // ---------- story ----------
    function nextMessage(state) {
      return data.story.find((m) => {
        if (state.story.read.includes(m.id)) return false;
        return unlockMet(state, m.trigger);
      }) || null;
    }

    function readMessage(state, id) {
      if (!state.story.read.includes(id)) state.story.read.push(id);
    }

    // ---------- stardust (caught during jumps) ----------
    function catchStardust(state, golden) {
      const rules = tuning.stardust;
      const amount = golden ? rules.goldenValue : 1;
      addResource(state, rules.resource, amount);
      state.stats.stardust += amount;
      track(state, 'stardust', amount);
      return amount;
    }

    // ---------- gene sequencer ----------
    // The same round always shows the same bases, so closing the panel cannot re-roll them.
    function sequenceFor(state) {
      const rules = tuning.sequencer;
      const rand = makeStream(hashString(state.entropy + ':sequence:' + state.sequencer.round));
      const length = Math.min(rules.maxLength, rules.startLength + state.sequencer.level);
      return Array.from({ length }, () => Math.floor(rand() * 4));
    }

    // The sequencer opens after the first Genome Project.
    const sequencerOpen = (state) => state.spliceLevel > 0 || state.stats.sequences > 0;
    const sequencerWait = (state, now) => Math.max(0, Math.ceil((state.sequencer.readyAt - now) / 1000));

    function finishSequence(state, success, now) {
      if (sequencerWait(state, now)) return null;
      const rules = tuning.sequencer;
      const run = state.sequencer;
      run.round += 1;
      run.readyAt = now + (success ? rules.cooldownSeconds : rules.retrySeconds) * 1000;
      if (!success) return { success: false, points: 0 };
      run.level = Math.min(run.level + 1, rules.maxLength - rules.startLength);
      const points = rules.basePoints + rules.pointsPerLevel * run.level;
      state.research.points += points;
      // Growing plants jump ahead by a share of their grow time.
      for (const [index, planter] of Object.entries(state.planters)) {
        if (growth(state, Number(index), now) < 1) {
          planter.plantedAt -= speciesOf(state, planter.species).grow * 1000 * rules.growthBoost;
        }
      }
      state.stats.sequences += 1;
      track(state, 'sequence', 1);
      return { success: true, points };
    }

    // ---------- furnishings and the ship cat (DT_Decor) ----------
    function buyDecor(state, id) {
      const def = data.decor.find((d) => d.id === id);
      if (!def || state.decor[id] || !trySpend(state, def.costs)) return false;
      state.decor[id] = true;
      state.stats.decor += 1;
      return true;
    }

    const hasCat = (state) => data.decor.some((d) => d.look === 'cat' && state.decor[d.id]);

    // Petting is always welcome; a gift comes only now and then.
    function petCat(state, now) {
      state.stats.pets += 1;
      if (now < state.cat.readyAt) return 0;
      state.cat.readyAt = now + tuning.cat.petCooldownSeconds * 1000;
      addResource(state, tuning.stardust.resource, tuning.cat.giftStardust);
      return tuning.cat.giftStardust;
    }

    // ---------- daily delivery ----------
    function dailyStatus(state, now) {
      const rules = tuning.daily;
      const { last, streak } = state.daily;
      const since = now - last;
      const ready = !last || since >= rules.cooldownHours * HOUR_SECONDS * 1000;
      const kept = last && since <= rules.streakHours * HOUR_SECONDS * 1000;
      // The streak the next claim will count as.
      const next = ready && !kept ? 1 : streak + 1;
      return { ready, streak: next, reward: rules.rewards[(next - 1) % rules.rewards.length],
        wait: ready ? 0 : Math.ceil((rules.cooldownHours * HOUR_SECONDS * 1000 - since) / 1000) };
    }

    function claimDaily(state, now) {
      const status = dailyStatus(state, now);
      if (!status.ready) return null;
      for (const [resource, amount] of Object.entries(status.reward.items)) addResource(state, resource, amount);
      state.research.points += status.reward.points;
      state.daily = { last: now, streak: status.streak };
      state.stats.dailies += 1;
      return status;
    }

    // ---------- science: codex, lab protocols and the mineral kit ----------
    const codexOpen = (state) => data.codex.filter((e) => unlockMet(state, e.unlock));
    const codexNew = (state) => codexOpen(state).filter((e) => !state.science.read[e.id]);

    function readCodex(state, id) {
      const entry = data.codex.find((e) => e.id === id);
      if (!entry || !unlockMet(state, entry.unlock) || state.science.read[id]) return false;
      state.science.read[id] = true;
      state.stats.codex += 1;
      return true;
    }

    const protocolDef = (id) => data.protocols.find((p) => p.id === id);

    // The scrambled order stays the same until the protocol has been finished, so closing the panel cannot re-roll it.
    function protocolOrder(state, id) {
      const def = protocolDef(id);
      const runs = (state.science.protocols[id] || {}).runs || 0;
      const rand = makeStream(hashString(state.entropy + ':protocol:' + id + ':' + runs));
      const order = def.steps.map((_, i) => i);
      for (let tries = 0; tries < 20; tries++) {
        for (let i = order.length - 1; i > 0; i--) {
          const j = Math.floor(rand() * (i + 1));
          [order[i], order[j]] = [order[j], order[i]];
        }
        if (order.some((value, i) => value !== i)) break;
      }
      return order;
    }

    function finishProtocol(state, id) {
      const def = protocolDef(id);
      if (!def || !unlockMet(state, def.unlock)) return null;
      const entry = state.science.protocols[id] || (state.science.protocols[id] = { runs: 0, solved: false });
      const first = !entry.solved;
      entry.runs += 1;
      entry.solved = true;
      if (first) {
        state.research.points += def.points;
        state.stats.protocols += 1;
      }
      return { first, points: first ? def.points : 0 };
    }

    const MINERAL_TESTS = ['streak', 'hardness', 'luster', 'magnet', 'acid', 'color'];
    const hardnessText = ([low, high]) => (low === high ? 'Mohs ' + low : t('Mohs {low} to {high}', { low, high }));
    const mineralDef = (id) => data.minerals.find((m) => m.id === id);

    function mineralTest(id, test) {
      const m = mineralDef(id);
      return test === 'hardness' ? hardnessText(m.hardness) : m[test];
    }

    // True when a test would tell the two minerals apart (hardness ranges that overlap count as the same).
    function testsDiffer(a, b, test) {
      if (test === 'hardness') return a.hardness[0] > b.hardness[1] || b.hardness[0] > a.hardness[1];
      if (test === 'color') return a.colorKey !== b.colorKey;
      return a[test] !== b[test];
    }

    const mineralsDiffer = (a, b) => MINERAL_TESTS.some((test) => testsDiffer(a, b, test));
    const mineralWait = (state, now) => Math.max(0, Math.ceil((state.science.minerals.readyAt - now) / 1000));

    // A sample and its candidates. The candidates can always be told apart by the tests, so the answer is certain.
    function mineralCase(state) {
      const run = state.science.minerals;
      const rand = makeStream(hashString(state.entropy + ':mineral:' + run.round));
      const pick = (list) => list[Math.floor(rand() * list.length)];
      const unfound = data.minerals.filter((m) => !run.found[m.id]);
      const truth = pick(unfound.length ? unfound : data.minerals);
      const others = data.minerals.filter((m) => m !== truth && mineralsDiffer(m, truth));
      const alike = (m) => MINERAL_TESTS.filter((test) => !testsDiffer(m, truth, test)).length;
      const ranked = others.slice().sort((a, b) => alike(b) - alike(a));
      // The closest look-alike always joins; the rest are random.
      const decoys = [pick(ranked.slice(0, 3))];
      const rest = others.filter((m) => !decoys.includes(m));
      while (decoys.length < tuning.science.mineral.decoys && rest.length) {
        decoys.push(rest.splice(Math.floor(rand() * rest.length), 1)[0]);
      }
      const candidates = [truth, ...decoys];
      for (let i = candidates.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
      }
      return { id: truth.id, candidates: candidates.map((m) => m.id) };
    }

    // Why a guess is wrong: the first test already run that shows a difference, or null if the tests do not tell yet.
    function mineralConflict(truthId, guessId, ran) {
      const truth = mineralDef(truthId);
      const guess = mineralDef(guessId);
      const test = ran.find((t) => testsDiffer(truth, guess, t));
      return test ? { test, seen: mineralTest(truthId, test), expected: mineralTest(guessId, test) } : null;
    }

    function identifyMineral(state, guessId, now) {
      if (mineralWait(state, now)) return null;
      const run = state.science.minerals;
      const sample = mineralCase(state);
      if (guessId !== sample.id) return { correct: false };
      const first = !run.found[sample.id];
      const points = first ? tuning.science.mineral.firstPoints : tuning.science.mineral.repeatPoints;
      run.found[sample.id] = true;
      run.round += 1;
      run.readyAt = now + tuning.science.mineral.cooldownSeconds * 1000;
      state.research.points += points;
      return { correct: true, first, points };
    }

    // ---------- new expedition (prestige) ----------
    const canExpedition = (state) => has(state, tuning.expedition.requires);
    const starSeedsFor = (state) => Object.keys(state.research.done).length
      + Math.floor(Object.values(state.contracts.completed).reduce((sum, n) => sum + n, 0)
        / tuning.expedition.contractsPerStarSeed);

    // Starts over around a new star. Plants, achievements and messages stay.
    function newExpedition(state, now) {
      if (!canExpedition(state)) return 0;
      const gained = starSeedsFor(state);
      const { discovered, hybrids, radiantFound, achievements, stats, story, suit, tutorial, decor, sequencer, daily,
        cat, science, visited, station } = state;
      const stardust = state.ledger[tuning.stardust.resource];
      Object.assign(state, newState(now), { discovered, hybrids, radiantFound, achievements, stats, story, suit,
        tutorial, decor, sequencer, daily, cat, science, visited, station, starSeeds: state.starSeeds + gained });
      if (stardust) state.ledger[tuning.stardust.resource] = stardust;
      state.stats.expeditions += 1;
      return gained;
    }

    // USectorTravelSubsystem
    // Between the ship and the start world a shuttle flies: no fuel, no hull wear, no jump.
    const isShuttle = (from, to) => from !== to && [from, to].every((row) => row === hubRow || row === startRow);
    // Flying to the ship or home is always free, so nobody can get stranded.
    const tripCost = (sectorRow) => (sectorRow === hubRow || sectorRow === startRow ? {}
      : data.routes[sectorRow].costs);

    function jumpBlocker(state, sectorRow) {
      if (sectorRow === state.location) return t('You are already here.');
      const lock = lockOf(state, sectorRow);
      if (lock) return t('Needs research: {name}.', { name: data.research[lock].name });
      return Object.keys(missingFor(state, tripCost(sectorRow))).length ? t('Not enough fuel.') : '';
    }

    // Iron Ore turned into fuel by hand, for when no generator is running yet.
    function refuel(state) {
      const rules = tuning.travel;
      if (!trySpend(state, rules.refuelCost)) return false;
      addResource(state, rules.refuelResource, rules.refuelAmount);
      return true;
    }

    function jumpSeconds(state, sectorRow) {
      if (sectorRow && isShuttle(state.location, sectorRow)) return tuning.travel.shuttleSeconds;
      const slow = state.hull < tuning.hull.lowThreshold ? tuning.hull.lowHullChargeFactor : 1;
      return data.jumpChargeSeconds * slow;
    }

    function arrive(state, sectorRow, now) {
      const shuttle = isShuttle(state.location, sectorRow);
      if (!shuttle) {
        trySpend(state, tripCost(sectorRow));
        const factor = state.autopilot ? tuning.hull.autopilotDamageFactor : 1;
        state.hull = Math.max(0, state.hull - tuning.hull.damagePerJump * factor);
        state.stats.jumps += 1;
        track(state, 'visit:' + sectorRow, 1);
      }
      state.location = sectorRow;
      state.visited[sectorRow] = true;
      if (sectorRow !== hubRow && state.seeds[sectorRow] === undefined) {
        // First visit: unique per save, then stored and never re-rolled.
        state.seeds[sectorRow] = hashString(state.entropy + ':' + now + ':' + sectorRow);
      }
    }

    // [Automated Mineral Export]
    function runExport(state, now) {
      if (!state.automatedExport) return {};
      return collectWhere(state, now, (m) => data.resources[data.machines[m.machineRow].resource].exportable);
    }

    // RecalculateOfflineProgress
    function resume(state, now) {
      prepare(state);
      tickGene(state, now);
      const awaySeconds = Math.max(0, (now - state.lastSessionAt) / 1000);
      const gains = collectWhere(state, now, () => true);
      const grown = runDrone(state, now);
      if (grown) gains[tuning.botany.resource] = (gains[tuning.botany.resource] || 0) + grown;
      state.lastSessionAt = now;
      return { awaySeconds, gains };
    }

    function gather(state, sectorRow, index, now) {
      const key = sectorRow + ':' + index;
      if (now < (state.boulders[key] || 0)) return 0;
      state.boulders[key] = now + tuning.handGather.cooldownSeconds * 1000;
      state.stats.gathered += 1;
      addResource(state, tuning.handGather.resource, tuning.handGather.amount);
      return tuning.handGather.amount;
    }

    // Test helper: move every timestamp into the past.
    function skip(state, seconds) {
      for (const machine of state.machines) machine.lastCollectAt -= seconds * 1000;
      for (const key of Object.keys(state.boulders)) state.boulders[key] -= seconds * 1000;
      for (const key of Object.keys(state.wild)) state.wild[key] -= seconds * 1000;
      for (const planter of Object.values(state.planters)) planter.plantedAt -= seconds * 1000;
      state.sequencer.readyAt -= seconds * 1000;
      state.gene.readyAt -= seconds * 1000;
      state.science.minerals.readyAt -= seconds * 1000;
      state.cat.readyAt -= seconds * 1000;
      if (state.daily.last) state.daily.last -= seconds * 1000;
    }

    // Gravity per location. Jump height and air time both grow as gravity drops.
    function gravity(location) {
      return tuning.gravity[location] === undefined ? 1 : tuning.gravity[location];
    }

    function floats(location) {
      return gravity(location) < tuning.movement.floatBelowGravity;
    }

    function jumpProfile(location, boost) {
      const factor = 1 / Math.sqrt(Math.max(gravity(location), tuning.movement.minGravity));
      return { height: tuning.movement.jumpHeightAt1g * factor * (boost || 1),
        seconds: tuning.movement.jumpSecondsAt1g * factor };
    }

    // PCG stand-in: the same seed always builds the same sector.
    function layout(sectorRow, seed) {
      const rand = makeStream(seed);
      const size = tuning.sector.gridSize;
      const mid = (size - 1) / 2;
      const theme = tuning.sectorThemes[sectorRow];
      const phase = rand() * Math.PI * 2;
      const ragged = { earth: 0.16, belt: 0.55, orbit: 0.12, mars: 0.2, lunar: 0.15, europa: 0.25, titan: 0.18 }[theme];
      const tiles = [];
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const edge = x === 0 || y === 0 || x === size - 1 || y === size - 1;
          const corner = (x === 0 || x === size - 1) && (y === 0 || y === size - 1);
          if (edge && (rand() < ragged || (corner && theme !== 'orbit'))) continue;
          const radius = Math.hypot(x - mid, y - mid);
          let height = 0;
          if (theme === 'earth') height = Math.max(0, Math.sin(x * 0.7 + phase) * Math.cos(y * 0.6 + phase)) * 0.22;
          if (theme === 'mars') height = 0.18 * (Math.sin(x * 0.9 + phase) + Math.cos(y * 0.7 + phase) + 2) * rand();
          if (theme === 'lunar') height = Math.max(0, 0.55 - Math.abs(radius - 4) * 0.4) + rand() * 0.08;
          if (theme === 'belt') height = rand() * 0.35;
          if (theme === 'europa') height = Math.pow(Math.abs(Math.sin((x + y) * 0.8 + phase)), 3) * 0.3 + rand() * 0.05;
          if (theme === 'titan') height = (Math.sin(x * 1.3 + y * 0.45 + phase) + 1) * 0.17;
          tiles.push({ x, y, h: Math.round(height * 100) / 100, tone: rand() });
        }
      }

      const open = tiles.filter((t) => t.x > 0 && t.y > 0 && t.x < size - 1 && t.y < size - 1
        && !(t.x === Math.round(mid) && t.y === Math.round(mid)));
      for (let i = open.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [open[i], open[j]] = [open[j], open[i]];
      }
      const taken = [];
      const place = (count) => {
        const placed = [];
        for (const tile of open) {
          if (placed.length === count) break;
          // Keep a free tile around every obstacle so nothing gets walled in.
          if (taken.some((o) => Math.max(Math.abs(o.x - tile.x), Math.abs(o.y - tile.y)) < 2)) continue;
          taken.push(tile);
          placed.push({ x: tile.x, y: tile.y, scale: 0.8 + rand() * 0.45, kind: Math.floor(rand() * 3) });
        }
        return placed;
      };
      const pads = place(tuning.sector.padCount);
      const boulders = place(tuning.sector.boulderCount);
      const used = new Set(taken.map((t) => t.x + ',' + t.y));
      // Wild plants do not block the way, so any free tile will do.
      const wild = [];
      for (const tile of open) {
        if (wild.length === tuning.botany.wildPerSector) break;
        if (used.has(tile.x + ',' + tile.y)) continue;
        used.add(tile.x + ',' + tile.y);
        wild.push({ x: tile.x, y: tile.y });
      }
      const decor = [];
      for (let i = 0; i < tuning.sector.decorCount; i++) {
        const tile = tiles[Math.floor(rand() * tiles.length)];
        if (used.has(tile.x + ',' + tile.y)) continue;
        decor.push({ x: tile.x, y: tile.y, dx: rand() * 0.6 + 0.2, dy: rand() * 0.6 + 0.2,
          scale: 0.6 + rand() * 0.8, kind: Math.floor(rand() * 3) });
      }
      const floaters = [];
      for (let i = 0; i < (theme === 'belt' ? 14 : theme === 'orbit' ? 7 : 0); i++) {
        floaters.push({ u: rand(), v: rand(), size: 6 + rand() * 22, phase: rand() * 6.28 });
      }
      return { size, theme, tiles, pads, boulders, decor, floaters, wild };
    }

    return { visible, newState, readSave, prepare, multiplier, rateOf, pendingYield, collect, collectWhere, missingFor, trySpend,
      deploy, repair, jumpSeconds, arrive, isShuttle, tripCost, jumpBlocker, refuel, has, geneStatus, tickGene,
      runGene, gelCase, pickLane, finishGene, crossPreview, journey, nextGoal, sequencerOpen, runExport, resume, gather, skip, gravity, floats, jumpProfile,
      layout, speedFactor, storageFactor, maxLevel, planterCount, hasDrone, lockOf, upgradeCost, upgrade, speciesOf,
      nativeOf, harvestAmount, growth, plant, harvest, runDrone, sample, crossCost, crossBlocker, crossbreed,
      contractStatus, claim, researchBlocker, research, recover, hasCompanion, yieldFactor, statValue,
      checkAchievements, unlockedSuits, traderVisit, traded, trade, eventOf, takeEventLoot, nextMessage, readMessage,
      canExpedition, starSeedsFor, newExpedition, catchStardust, sequenceFor, sequencerWait, finishSequence, buyDecor,
      hasCat, petCat, dailyStatus, claimDaily, unlockMet, codexOpen, codexNew, readCodex, protocolOrder, finishProtocol,
      mineralTest, mineralCase, mineralConflict, identifyMineral, mineralWait, mineralsDiffer, hardnessText };
  }

  const api = { createGame, hashString, makeStream };
  if (typeof module !== 'undefined') module.exports = api; else root.SIB_CORE = api;
})(this);
