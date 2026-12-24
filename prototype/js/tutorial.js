// Step-by-step introduction. Pure state machine: steps come from DT_Tutorial.csv, progress lives in the save.
(function (root) {
  'use strict';

  function createTutorial(steps) {
    // Some steps are satisfied by the world itself (already there, already built).
    function met(step, state) {
      const [kind, arg] = step.doneWhen.split(':');
      if (kind === 'at') return state.location === arg;
      if (kind === 'deployed') return state.machines.some((m) => m.machineRow === arg);
      if (kind === 'planted') return Object.keys(state.planters || {}).length > 0;
      if (kind === 'harvested') return (state.stats?.harvests || 0) > 0;
      return false;
    }

    function current(state) {
      const progress = state.tutorial;
      return progress && progress.active ? steps[progress.step] || null : null;
    }

    function settle(state) {
      let step = current(state);
      while (step && met(step, state)) {
        state.tutorial.step += 1;
        step = current(state);
      }
      if (state.tutorial && state.tutorial.active && !step) state.tutorial.active = false;
    }

    return {
      count: steps.length,
      current,
      start(state) {
        state.tutorial = { seen: true, active: true, step: 0 };
        settle(state);
      },
      skip(state) {
        state.tutorial = { seen: true, active: false, step: 0 };
      },
      // Feed player actions and world changes in here. Returns true when the visible step changed.
      notify(state, event) {
        const before = current(state);
        if (!before) return false;
        if (before.doneWhen === event) state.tutorial.step += 1;
        settle(state);
        return current(state) !== before;
      },
    };
  }

  const api = { createTutorial };
  if (typeof module !== 'undefined') module.exports = api; else root.SIB_TUTORIAL = api;
})(this);
