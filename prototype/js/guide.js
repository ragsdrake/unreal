// The yellow arrow: from any state, the one next thing to do on the way to the next journey goal.
// Pure logic. It never changes the state, and every action it names works right now (guide.test.js plays
// the whole game by doing nothing else). app.js turns an action into an arrow, a marked button and a sentence.
(function (root) {
  'use strict';

  function createGuide(data, game) {
    const tuning = data.tuning;
    const { hubRow, startRow } = tuning;
    const BIOMASS = tuning.botany.resource;
    const IRON = tuning.handGather.resource;
    const FUEL = tuning.travel.refuelResource;
    const worlds = Object.keys(data.sectors).filter((row) => row !== hubRow);
    const WAIT = { do: 'wait', world: null };
    // Home ground costs no fuel to reach.
    const free = (state, world) => world === state.location || world === hubRow || world === startRow;
    const open = (state, world) => !game.lockOf(state, world);
    const unlockFor = (world) => Object.keys(data.research).find((id) => data.research[id].effect === 'unlock:' + world);
    const machinesAt = (state, world) => state.machines.filter((m) => m.sectorRow === world);
    const freePad = (state, world) => [...Array(tuning.sector.padCount).keys()]
      .find((pad) => !state.machines.some((m) => m.sectorRow === world && m.pad === pad));
    const surface = (state) => (state.location === hubRow ? startRow : state.location);

    function readyRock(state, world, now) {
      return [...Array(tuning.sector.boulderCount).keys()]
        .find((i) => now >= (state.boulders[world + ':' + i] || 0));
    }

    function readyWild(state, world, now) {
      if (!game.nativeOf(world)) return undefined;
      return [...Array(tuning.botany.wildPerSector).keys()]
        .find((i) => now >= (state.wild[world + ':' + i] || 0));
    }

    // Energy first and Iron Ore last: making fuel by hand uses up iron. Before a far flight the order is
    // materials, Energy, Iron, because fetching a material may itself take a flight that uses up fuel.
    function firstMissing(state, costs, fuelRank = 0) {
      const missing = game.missingFor(state, costs);
      const order = (row) => (row === FUEL ? fuelRank : row === IRON ? 2 : 1);
      const resource = Object.keys(missing).sort((a, b) => order(a) - order(b))[0];
      return resource ? { resource, amount: costs[resource] } : null;
    }

    // ---------- getting things ----------
    function obtain(state, now, resource, amount, depth) {
      if (depth > 6) return WAIT;
      const short = Math.max(1, amount - (state.ledger[resource] || 0));
      // Fuel is only fetched from home ground; flying far to get it would need fuel.
      const makers = state.machines.filter((m) => data.machines[m.machineRow].resource === resource
        && (resource !== FUEL || free(state, m.sectorRow)));
      const enough = (m) => game.pendingYield(state, m, now) >= (free(state, m.sectorRow) ? Math.min(short, 5) : short);
      const ripe = makers.filter(enough).sort((a, b) => free(state, b.sectorRow) - free(state, a.sectorRow))[0];
      if (ripe) return { do: 'collect', world: ripe.sectorRow };

      if (resource === IRON) {
        const world = surface(state);
        if (readyRock(state, world, now) !== undefined) return { do: 'rock', world };
        return makers.length ? WAIT : { do: 'rock', world };
      }
      if (resource === BIOMASS) return grow(state, now);
      if (resource === FUEL) {
        const rules = tuning.travel;
        if (!Object.keys(game.missingFor(state, rules.refuelCost)).length) return { do: 'refuel', world: hubRow };
        if (makers.length) return WAIT;
        const row = Object.keys(data.machines).find((id) => data.machines[id].resource === FUEL);
        if (!Object.keys(game.missingFor(state, data.machines[row].costs)).length) return build(state, now, row, depth + 1);
        return obtain(state, now, IRON, rules.refuelCost[IRON], depth + 1);
      }
      if (makers.length) return WAIT;
      const row = Object.keys(data.machines).find((id) => data.machines[id].resource === resource);
      return row ? build(state, now, row, depth + 1) : WAIT;
    }

    function build(state, now, row, depth) {
      if (depth > 6) return WAIT;
      const fits = (world) => data.sectors[world].allowed.includes(row) && freePad(state, world) !== undefined;
      const world = [state.location, startRow, ...worlds].find((w) => w !== hubRow && open(state, w) && fits(w));
      if (!world) {
        const locked = worlds.find((w) => !open(state, w) && fits(w));
        return (locked && research(state, now, unlockFor(locked), depth + 1)) || WAIT;
      }
      const missing = firstMissing(state, data.machines[row].costs);
      if (missing) return obtain(state, now, missing.resource, missing.amount, depth + 1);
      return { do: 'build', world, arg: row, pad: freePad(state, world), costs: data.machines[row].costs };
    }

    function research(state, now, id, depth) {
      if (game.has(state, id) || depth > 6) return null;
      const def = data.research[id];
      if (def.requires && !game.has(state, def.requires)) return research(state, now, def.requires, depth + 1);
      if (state.research.points < def.points) return points(state, now, depth + 1);
      const missing = firstMissing(state, def.costs);
      if (missing) return obtain(state, now, missing.resource, missing.amount, depth + 1);
      return { do: 'research', world: null, arg: id };
    }

    // ---------- doing things ----------
    function grow(state, now) {
      const planters = [...Array(game.planterCount(state)).keys()];
      if (planters.some((i) => game.growth(state, i, now) === 1)) return { do: 'harvest', world: hubRow };
      if (planters.some((i) => !state.planters[i])) return { do: 'plant', world: hubRow };
      return { do: 'wait', world: hubRow };
    }

    function genome(state, now, depth) {
      const status = game.geneStatus(state, now);
      if (status.done) return null;
      if (status.phase === 'running') return { do: 'wait', world: hubRow };
      if (status.phase === 'result') return { do: status.def.kind === 'gel' ? 'gel' : 'gene', world: hubRow };
      const missing = firstMissing(state, status.def.costs);
      return missing ? obtain(state, now, missing.resource, missing.amount, depth + 1) : { do: 'gene', world: hubRow };
    }

    function crossbreed(state, now, depth) {
      const [a, b] = state.discovered;
      if (!b) return { do: 'sample', world: surface(state) };
      const missing = firstMissing(state, game.crossCost(state, a, b));
      if (missing) return obtain(state, now, missing.resource, missing.amount, depth + 1);
      return { do: 'cross', world: hubRow, arg: [a, b] };
    }

    function upgrade(state, now, depth) {
      const machine = state.machines
        .filter((m) => m.level < game.maxLevel(state) && free(state, m.sectorRow))
        .sort((a, b) => a.level - b.level)[0];
      if (!machine) return null;
      const missing = firstMissing(state, game.upgradeCost(machine));
      if (missing) return obtain(state, now, missing.resource, missing.amount, depth + 1);
      return { do: 'upgrade', world: machine.sectorRow, arg: machine.id };
    }

    // What one contract asks for, or null if there is nothing the player can do about it right now.
    function job(state, now, contract, depth) {
      const status = game.contractStatus(state, contract);
      const [kind, arg] = status.def.goal.split(':');
      if (kind === 'harvest') return grow(state, now);
      if (kind === 'sample') {
        const world = [surface(state), startRow].find((w) => readyWild(state, w, now) !== undefined);
        return world ? { do: 'sample', world } : null;
      }
      if (kind === 'deliver') return obtain(state, now, arg, status.amount, depth + 1);
      if (kind === 'genome') return genome(state, now, depth);
      if (kind === 'splice') return crossbreed(state, now, depth);
      if (kind === 'upgrade') return upgrade(state, now, depth);
      if (kind === 'visit') {
        if (!open(state, arg)) return null;
        return { do: 'visit', world: state.location === arg ? hubRow : arg };
      }
      if (kind === 'sequence') {
        return game.sequencerOpen(state) && !game.sequencerWait(state, now) ? { do: 'sequence', world: hubRow } : null;
      }
      if (kind === 'meteor' || kind === 'event') return { do: 'find', world: surface(state) };
      return null;
    }

    function points(state, now, depth) {
      if (depth > 6) return WAIT;
      const { active } = state.contracts;
      const ready = active.find((c) => game.contractStatus(state, c).ready);
      if (ready) return { do: 'claim', world: null, arg: ready.id };
      const order = ['harvest', 'sample', 'deliver', 'genome', 'splice', 'upgrade', 'visit', 'sequence', 'meteor', 'event'];
      const kindOf = (c) => game.contractStatus(state, c).def.goal.split(':')[0];
      for (const kind of order) {
        for (const contract of active.filter((c) => kindOf(c) === kind)) {
          const action = job(state, now, contract, depth + 1);
          if (action && action.do !== 'wait') return action;
        }
      }
      return WAIT;
    }

    // ---------- the next goal ----------
    function toward(state, now, goal) {
      const [kind, arg] = goal.doneWhen.split(':');
      if (kind === 'gathered') return { do: 'rock', world: surface(state) };
      if (kind === 'machine') return build(state, now, arg, 0);
      if (kind === 'samples') {
        return readyWild(state, startRow, now) === undefined ? WAIT : { do: 'sample', world: startRow };
      }
      if (kind === 'harvests') return grow(state, now);
      if (kind === 'genome') return genome(state, now, 0);
      if (kind === 'contracts') return points(state, now, 0);
      if (kind === 'research') return research(state, now, arg, 0);
      if (kind === 'visit') {
        const lock = game.lockOf(state, arg);
        return lock ? research(state, now, lock, 0) : { do: 'visit', world: arg };
      }
      if (kind === 'hybrids') return crossbreed(state, now, 0);
      if (kind === 'expeditions') {
        return game.canExpedition(state) ? { do: 'expedition', world: null }
          : research(state, now, tuning.expedition.requires, 0);
      }
      return WAIT;
    }

    // Turns "do this over there" into the next flight, if there is somewhere else to be first.
    function route(state, now, action, depth) {
      if (!action.world || action.world === state.location) return action.do === 'visit' ? WAIT : action;
      // The fuel for the far leg is checked before setting off, not after the hop to the ship. The flight
      // and what gets built there are paid from the same stock, so both have to be on board.
      if (action.world !== hubRow && action.world !== startRow) {
        if (!open(state, action.world) || depth > 2) return WAIT;
        const need = { ...game.tripCost(action.world) };
        for (const [resource, amount] of Object.entries(action.costs || {})) need[resource] = (need[resource] || 0) + amount;
        const missing = firstMissing(state, need, 1.5);
        if (missing) return route(state, now, obtain(state, now, missing.resource, missing.amount, 0), depth + 1);
      }
      // Between two worlds the way leads through the ship, which is free.
      const to = state.location === hubRow || action.world === hubRow ? action.world : hubRow;
      return game.jumpBlocker(state, to) ? WAIT : { do: 'fly', world: null, arg: to, then: action };
    }

    return {
      // The next thing on the way to the next open goal; { do: 'done' } after the last one.
      next(state, now) {
        const goal = game.nextGoal(state);
        if (!goal) return { do: 'done', world: null };
        return route(state, now, toward(state, now, goal) || WAIT, 0);
      },
      // The same routing for a single action, used by the tutorial.
      toAction(state, now, action) {
        return route(state, now, action, 0);
      },
      readyRock,
      readyWild,
    };
  }

  const api = { createGuide };
  if (typeof module !== 'undefined') module.exports = api; else root.SIB_GUIDE = api;
})(this);
