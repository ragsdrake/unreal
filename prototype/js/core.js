// Game rules only: no DOM, no rendering. Each block names the Unreal class it mirrors.
(function (root) {
  'use strict';

  const HOUR_SECONDS = 3600;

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

    // USIBSaveGame
    function newState(now) {
      return {
        version: 1,
        ledger: Object.assign({}, data.startingInventory),
        machines: [],
        nextId: 1,
        seeds: {},
        entropy: now % 4294967296,
        hull: tuning.hull.start,
        autopilot: false,
        spliceLevel: 0,
        automatedExport: false,
        location: hubRow,
        boulders: {},
        lastSessionAt: now,
      };
    }

    // UIdleEconomySubsystem
    function multiplier(state, resource) {
      return resource.startsWith(tuning.geneSplice.affectsPrefix)
        ? Math.pow(tuning.geneSplice.yieldMultiplier, state.spliceLevel)
        : 1;
    }

    function rateOf(state, machine) {
      const def = data.machines[machine.machineRow];
      return def.yieldPerSecond * multiplier(state, def.resource);
    }

    function elapsedSeconds(machine, now) {
      return (now - machine.lastCollectAt) / 1000;
    }

    function pendingYield(state, machine, now) {
      const cap = data.machines[machine.machineRow].maxOfflineHours * HOUR_SECONDS;
      const seconds = Math.min(Math.max(elapsedSeconds(machine, now), 0), cap);
      return Math.floor(seconds * rateOf(state, machine) + 1e-6);
    }

    function addResource(state, resource, amount) {
      state.ledger[resource] = (state.ledger[resource] || 0) + amount;
    }

    function collect(state, machine, now) {
      const def = data.machines[machine.machineRow];
      const amount = pendingYield(state, machine, now);
      const elapsed = elapsedSeconds(machine, now);
      if (elapsed < 0 || elapsed >= def.maxOfflineHours * HOUR_SECONDS) {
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
      const machine = { id: state.nextId++, machineRow, sectorRow, pad, deployedAt: now, lastCollectAt: now };
      state.machines.push(machine);
      return machine;
    }

    // AGeneLab
    function splice(state, now) {
      if (state.spliceLevel >= tuning.geneSplice.maxLevel) return false;
      if (Object.keys(missingFor(state, tuning.geneSplice.costs)).length) return false;
      // Settle at the old rate first so the new multiplier is not applied to past time.
      collectWhere(state, now, (m) =>
        data.machines[m.machineRow].resource.startsWith(tuning.geneSplice.affectsPrefix));
      trySpend(state, tuning.geneSplice.costs);
      state.spliceLevel += 1;
      return true;
    }

    // UShipStatusComponent
    function repair(state) {
      if (state.hull >= tuning.hull.max) return false;
      if (!trySpend(state, tuning.hull.repairCost)) return false;
      state.hull = Math.min(tuning.hull.max, state.hull + tuning.hull.repairAmount);
      return true;
    }

    // USectorTravelSubsystem
    function jumpSeconds(state) {
      const slow = state.hull < tuning.hull.lowThreshold ? tuning.hull.lowHullChargeFactor : 1;
      return data.jumpChargeSeconds * slow;
    }

    function arrive(state, sectorRow, now) {
      const factor = state.autopilot ? tuning.hull.autopilotDamageFactor : 1;
      state.hull = Math.max(0, state.hull - tuning.hull.damagePerJump * factor);
      state.location = sectorRow;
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
      const awaySeconds = Math.max(0, (now - state.lastSessionAt) / 1000);
      const gains = collectWhere(state, now, () => true);
      state.lastSessionAt = now;
      return { awaySeconds, gains };
    }

    function gather(state, sectorRow, index, now) {
      const key = sectorRow + ':' + index;
      if (now < (state.boulders[key] || 0)) return 0;
      state.boulders[key] = now + tuning.handGather.cooldownSeconds * 1000;
      addResource(state, tuning.handGather.resource, tuning.handGather.amount);
      return tuning.handGather.amount;
    }

    // Test helper: move every timestamp into the past.
    function skip(state, seconds) {
      for (const machine of state.machines) machine.lastCollectAt -= seconds * 1000;
      for (const key of Object.keys(state.boulders)) state.boulders[key] -= seconds * 1000;
    }

    // Gravity per location. Jump height and air time both grow as gravity drops.
    function gravity(location) {
      return tuning.gravity[location] === undefined ? 1 : tuning.gravity[location];
    }

    function floats(location) {
      return gravity(location) < tuning.movement.floatBelowGravity;
    }

    function jumpProfile(location) {
      const factor = 1 / Math.sqrt(Math.max(gravity(location), tuning.movement.minGravity));
      return { height: tuning.movement.jumpHeightAt1g * factor, seconds: tuning.movement.jumpSecondsAt1g * factor };
    }

    // PCG stand-in: the same seed always builds the same sector.
    function layout(sectorRow, seed) {
      const rand = makeStream(seed);
      const size = tuning.sector.gridSize;
      const mid = (size - 1) / 2;
      const theme = tuning.sectorThemes[sectorRow];
      const phase = rand() * Math.PI * 2;
      const ragged = { belt: 0.55, orbit: 0.12, mars: 0.2, lunar: 0.15 }[theme];
      const tiles = [];
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const edge = x === 0 || y === 0 || x === size - 1 || y === size - 1;
          const corner = (x === 0 || x === size - 1) && (y === 0 || y === size - 1);
          if (edge && (rand() < ragged || (corner && theme !== 'orbit'))) continue;
          const radius = Math.hypot(x - mid, y - mid);
          let height = 0;
          if (theme === 'mars') height = 0.18 * (Math.sin(x * 0.9 + phase) + Math.cos(y * 0.7 + phase) + 2) * rand();
          if (theme === 'lunar') height = Math.max(0, 0.55 - Math.abs(radius - 4) * 0.4) + rand() * 0.08;
          if (theme === 'belt') height = rand() * 0.35;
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
      return { size, theme, tiles, pads, boulders, decor, floaters };
    }

    return { newState, multiplier, rateOf, pendingYield, collect, collectWhere, missingFor, trySpend,
      deploy, splice, repair, jumpSeconds, arrive, runExport, resume, gather, skip, gravity, floats, jumpProfile,
      layout };
  }

  const api = { createGame, hashString, makeStream };
  if (typeof module !== 'undefined') module.exports = api; else root.SIB_CORE = api;
})(this);
