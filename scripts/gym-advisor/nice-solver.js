'use strict';

// Experimental offline numerical core. No production recommendation or gameplay integration.
const finite = Number.isFinite;
const contains = (targets, x) => targets.some(([lo, hi]) => x >= lo && x < hi);

function uniformGain(x, mean, width) {
  if (![x, mean, width].every(finite) || width < 0 || mean < 0) throw Error('Invalid gain');
  if (width === 0) return [{ lo: x + mean, hi: x + mean, p: 1 }];
  const lo = mean - width, hi = mean + width;
  const tail = Math.max(0, -lo) / (2 * width);
  const result = [];
  if (tail) result.push({ lo: x, hi: x, p: tail });
  result.push({ lo: x + Math.max(0, lo), hi: x + hi, p: 1 - tail });
  return result;
}

// One value per cell, piecewise constant. Exact integration of that approximation.
function prefix(values) {
  const sums = new Float64Array(values.length + 1);
  for (let i = 0; i < values.length; i++) sums[i + 1] = sums[i] + values[i];
  return sums;
}
function expectation(values, sums, lo, hi, outside) {
  const n = values.length;
  if (lo === hi) {
    const i = Math.floor(lo);
    return i >= 0 && i < n ? values[i] : outside;
  }
  function integral(t) {
    if (t <= 0) return t * outside;
    if (t >= n) return sums[n] + (t - n) * outside;
    const i = Math.floor(t);
    return sums[i] + (t - i) * values[i];
  }
  // Avoid cancellation for intervals entirely inside one cell.
  const i = Math.floor(lo);
  if (i === Math.floor(hi)) return i >= 0 && i < n ? values[i] : outside;
  return (integral(hi) - integral(lo)) / (hi - lo);
}

function solve({ start, base, end, step, budget, unit, targets, actions, transition,
  terminalCost, outsideCost, objective = 'cost', maxCells, maxWork, maxBytes, inspectActions = false }) {
  const cells = Math.round((end - base) / step), rows = Math.round(budget / unit) + 1;
  const aligned = x => Math.abs((x - base) / step - Math.round((x - base) / step)) < 1e-7;
  if (![maxCells, maxWork, maxBytes].every(n => Number.isSafeInteger(n) && n > 0) ||
      typeof transition !== 'function' || typeof terminalCost !== 'function' ||
      ![start, base, end, step, budget, unit, outsideCost].every(finite) || step <= 0 || unit <= 0 ||
      budget < 0 || start < base || start >= end || end <= base || !Number.isSafeInteger(cells) || cells < 1 || !Number.isSafeInteger(rows) || !aligned(end) ||
      Math.abs((rows - 1) * unit - budget) > 1e-9 || outsideCost < 0 ||
      !Array.isArray(targets) || !targets.length || targets.some(t => !Array.isArray(t) || t.length !== 2 || !t.every(finite) ||
        t[0] < base || t[1] > end || t[0] >= t[1] || !t.every(aligned)) ||
      !Array.isArray(actions) || !actions.length || actions.some(a => !a || !finite(a.cost) || a.cost <= 0 ||
        !Number.isInteger(a.cost / unit)) || !['cost', 'reference'].includes(objective)) throw Error('Invalid grid or actions');
  if (contains(targets, start)) return { status: 'qualified', p: 1, score: 0, spent: 0, action: null };
  const workBound = cells * rows * actions.length + actions.length * (inspectActions ? 2 : 1);
  // Four Float64 metric arrays and four prefix arrays per row. Excludes JS object overhead.
  const arrayByteBound = rows * (2 * cells + 1) * 4 * Float64Array.BYTES_PER_ELEMENT;
  if (cells * rows > maxCells || workBound > maxWork || arrayByteBound > maxBytes)
    return { status: 'limit', action: null, workBound, arrayByteBound };
  const table = [], last = Math.max(...targets.map(t => t[1]));
  let evaluated = 0;
  // Metric columns: ranking surrogate, modeled completion, actual modeled training spend, out-of-grid probability.
  const terminal = (x, rem) => {
    if (contains(targets, x)) return [0, 1, 0, 0];
    const cost = terminalCost(x, rem);
    if (!finite(cost) || cost < 0) throw Error('Invalid terminal assumption');
    return [cost, 0, 0, 0];
  };
  function evaluate(x, b, a) {
    evaluated++;
    const child = table[b - a.cost / unit];
    const dist = transition(x, (rows - 1 - b) * unit, a);
    if (!dist.length || dist.some(d => ![d.lo, d.hi, d.p].every(finite) || d.lo < x || d.hi < d.lo || d.p < 0) ||
        Math.abs(dist.reduce((s, d) => s + d.p, 0) - 1) > 1e-9) throw Error('Invalid transition');
    const v = [a.cost, 0, a.cost, 0];
    for (const d of dist) {
      let lo = (d.lo - base) / step, hi = (d.hi - base) / step;
      if (d.lo === d.hi) {
        // Snap only exact supplied boundaries, not nearby stat values.
        if (d.lo === end || targets.some(t => t.includes(d.lo))) lo = hi = Math.round(lo);
      }
      // Exact target check for deterministic atoms, including half-open boundaries.
      if (d.lo === d.hi && contains(targets, d.lo)) { v[1] += d.p; continue; }
      for (let k = 0; k < 4; k++) v[k] += d.p * expectation(child.v[k], child.s[k], lo, hi,
        k === 0 ? (objective === 'reference' ? b * unit - a.cost : outsideCost) : k === 3 ? 1 : 0);
    }
    v[1] = Math.max(0, Math.min(1, v[1]));
    v[3] = Math.max(0, Math.min(1, v[3]));
    return v;
  }
  function best(x, b) {
    if (contains(targets, x) || b === 0 || x >= last) return { v: terminal(x, b * unit), action: null };
    let chosen = null;
    for (const a of actions) {
      if (a.cost > b * unit) continue;
      const v = evaluate(x, b, a);
      // Reference mode reproduces the research's conditional probability-first objective.
      // Cost mode uses a supplied terminal-cost assumption; not eventual completion cost.
      const better = !chosen || (objective === 'reference'
        ? v[1] > chosen.v[1] + 1e-7 || (Math.abs(v[1] - chosen.v[1]) <= 1e-7 && v[0] < chosen.v[0] - 1e-5)
        : v[0] < chosen.v[0] - 1e-9 || (Math.abs(v[0] - chosen.v[0]) <= 1e-9 && v[1] > chosen.v[1] + 1e-9));
      if (better) chosen = { v, action: a };
    }
    return chosen || { v: terminal(x, b * unit), action: null };
  }
  for (let b = 0; b < rows; b++) {
    const v = Array.from({ length: 4 }, () => new Float64Array(cells));
    for (let i = 0; i < cells; i++) {
      const result = best(base + (i + 0.5) * step, b).v;
      for (let k = 0; k < 4; k++) v[k][i] = result[k];
    }
    table.push({ v, s: v.map(prefix) });
  }
  const root = best(start, rows - 1); // actual starting stat, not the cell centre
  // Optional root-only diagnostics use the same already-built continuation table.
  const rootActions = inspectActions ? actions.filter(a => a.cost <= budget && start < last).map(action => {
    const [score, p, spent, outsideProbability] = evaluate(start, rows - 1, action);
    return { action, score, p, spent, outsideProbability };
  }) : undefined;
  const tableBytes = table.reduce((n, r) => n + [...r.v, ...r.s].reduce((s, a) => s + a.byteLength, 0), 0);
  return { status: root.action && root.v[1] > 0 ? 'evaluated' : 'no-modeled-hit',
    action: root.v[1] > 0 ? root.action : null,
    // Zero-hit cost candidates are diagnostic only; not verified alternative targets.
    ...(objective === 'cost' && root.action && root.v[1] === 0 ? { unverifiedCostAction: root.action } : {}),
    ...(inspectActions ? { rootActions } : {}), score: root.v[0], p: root.v[1], spent: root.v[2],
    outsideProbability: root.v[3], cells, rows, evaluated, workBound, arrayByteBound, tableBytes };
}


const CONSTANTS = { strength: [1600, 1700, 700], speed: [1600, 2000, 1350],
  defense: [2100, -600, 1500], dexterity: [1800, 1500, 1000] };
const MAX_STAT = 50e6;

function gain(stat, happy, gym, key, perk) {
  if (!Object.hasOwn(CONSTANTS, key) || !finite(stat) || stat < 0 || stat > MAX_STAT ||
      !finite(happy) || happy < 0 || happy > 99999 || !gym ||
      !finite(gym.energy) || gym.energy <= 0 || !finite(gym.dots?.[key]) ||
      gym.dots[key] <= 0 || !finite(perk) || perk <= 0) return null;
  const [a, b, c] = CONSTANTS[key];
  const log = Math.round(Math.log(1 + happy / 250) * 10000) / 10000;
  const multiplier = Math.round((1 + 0.07 * log) * 10000) / 10000;
  const factor = gym.dots[key] * gym.energy * perk / 200000;
  const mean = Math.max(0, (stat * multiplier + 8 * happy ** 1.05 +
    (1 - (happy / 99999) ** 2) * a + b) * factor), width = c * factor;
  return finite(mean) && finite(width) ? { mean, width } : null;
}

function happyLoss(energy) {
  return [4, 5, 6].reduce((sum, n) => sum + Math.round(energy * n / 10), 0) / 3;
}

// Conditional on mean happiness depletion, not a full uncertainty envelope.
function project(range, happy, gym, key, perk, count, bias = 0, spread = 1) {
  if (!Array.isArray(range) || range.length !== 2 || !range.every(finite) ||
      range[0] < 0 || range[0] > range[1] || !Number.isInteger(count) || count < 1 ||
      !finite(bias) || bias <= -1 || !finite(spread) || spread < 0) return null;
  let [lo, hi] = range;
  for (let i = 0; i < count; i++) {
    const low = gain(lo, happy, gym, key, perk), high = gain(hi, happy, gym, key, perk);
    if (!low || !high) return null;
    lo += Math.max(0, low.mean * (1 + bias) - low.width * spread);
    hi += high.mean * (1 + bias) + high.width * spread;
    happy = Math.max(0, happy - happyLoss(gym.energy));
  }
  return { range: [lo, hi], happy };
}

function actions(gyms, key, restricted, budget, maxBatch = 3) {
  if (restricted !== false || !Array.isArray(gyms) || !Object.hasOwn(CONSTANTS, key) ||
      !finite(budget) || budget < 0 || !Number.isSafeInteger(maxBatch) || maxBatch < 1) return [];
  return gyms.flatMap(gym => {
    if (!gym || gym.available !== true || !finite(gym.energy) || gym.energy <= 0 ||
        !finite(gym.dots?.[key]) || gym.dots[key] <= 0) return [];
    return Array.from({ length: Math.min(maxBatch, Math.floor(budget / gym.energy)) },
      (_, i) => ({ gym, count: i + 1, cost: gym.energy * (i + 1) }));
  });
}

// Experimental exact-start adapter. Explicit grid, costs and limits are required.
// A positive modeled hit is not a production-ready recommendation.
function plan({ state, targets, gyms, stat, perk, restricted, budget, available,
  base, end, step, unit, terminalCost, outsideCost, objective = 'cost',
  bias = 0, spread = 1, maxCells, maxWork, maxBytes, inspectActions = false }) {
  if (!state || !finite(state.stat) || state.stat < 0 || state.stat > MAX_STAT ||
      !finite(state.happy) || state.happy < 0 || state.happy > 99999 ||
      !Object.hasOwn(CONSTANTS, stat) || !finite(perk) || perk <= 0 ||
      typeof restricted !== 'boolean' || !Array.isArray(gyms) ||
      !finite(base) || base < 0 || !finite(end) || end > MAX_STAT ||
      !finite(budget) || budget < 0 || !finite(available) || available < 0 ||
      !finite(bias) || bias <= -1 || !finite(spread) || spread < 0)
    return { status: 'invalid-input', action: null };
  if (!Array.isArray(targets) || !targets.length || targets.some(t => !Array.isArray(t) ||
      t.length !== 2 || !t.every(finite) || t[0] >= t[1]))
    return { status: 'invalid-input', action: null };
  if (contains(targets, state.stat))
    return { status: 'qualified', p: 1, score: 0, spent: 0, action: null, affordable: false };
  const pool = actions(gyms, stat, restricted, budget, 1);
  if (!pool.length) return { status: 'no-eligible-action', action: null };
  const result = solve({ start: state.stat, targets, actions: pool,
    base, end, step, unit, budget, terminalCost, outsideCost, objective, maxCells, maxWork, maxBytes, inspectActions,
    transition(x, spent, a) {
      // Matched reference approximation, not exact for mixed gym histories.
      const g = gain(x, Math.max(0, state.happy - 0.5 * spent), a.gym, stat, perk);
      if (!g) throw Error('Unsupported gain model state');
      return uniformGain(x, g.mean * (1 + bias), g.width * spread);
    }
  });
  return { ...result, affordable: !!result.action && result.action.cost <= available,
    assumptions: { happinessPerEnergy: 0.5, objective, gainDistribution: 'uniform', bias, spread } };
}
// Conditional bounds only: supplied happiness bounds must cover every modeled
// recovery train, and all eligible gyms must be included. No reachability proof.
function prepareRecoveryScreen({ happiness, gyms, stat, perk, currentTarget, laterTargets, maxIntervals, maxGyms, bias = 0, spread = 1 }) {
  const interval = t => Array.isArray(t) && t.length === 2 && t.every(finite) && t[0] >= 0 && t[0] < t[1];
  if (!Array.isArray(happiness) || happiness.length !== 2 || !happiness.every(finite) ||
      happiness[0] < 0 || happiness[1] > 99999 || happiness[0] > happiness[1] ||
      !Object.hasOwn(CONSTANTS, stat) || !finite(perk) || perk <= 0 || !interval(currentTarget) ||
      !finite(bias) || bias <= -1 || !finite(spread) || spread < 0 ||
      !Array.isArray(laterTargets) || !laterTargets.every(interval) || !Array.isArray(gyms) ||
      !Number.isSafeInteger(maxIntervals) || maxIntervals < 1 || laterTargets.length + 1 > maxIntervals ||
      !Number.isSafeInteger(maxGyms) || maxGyms < 1 || gyms.length > maxGyms) throw Error('Invalid recovery inputs');
  const eligible = actions(gyms, stat, false, Number.MAX_SAFE_INTEGER, 1);
  if (!eligible.length) throw Error('No eligible recovery gyms');
  const [a, b, c] = CONSTANTS[stat];
  const [hmin, hmax] = happiness;
  const multiplier = h => Math.round((1 + .07 * (Math.round(Math.log(1 + h / 250) * 10000) / 10000)) * 10000) / 10000;
  const minMultiplier = multiplier(hmin), maxMultiplier = multiplier(hmax);
  // Bound each term independently, including the decreasing A term. Clamp the
  // mean before adding the random half-width, as the maintained gain model does.
  const minOffset = 8 * hmin ** 1.05 + a * (1 - (hmax / 99999) ** 2) + b;
  const maxOffset = 8 * hmax ** 1.05 + a * (1 - (hmin / 99999) ** 2) + b;
  const minFactor = Math.min(...eligible.map(({ gym }) => gym.dots[stat] * gym.energy * perk / 200000));
  const maxFactorPerEnergy = Math.max(...eligible.map(({ gym }) => gym.dots[stat] * perk / 200000));
  const minEnergy = Math.min(...eligible.map(({ cost }) => cost));
  if (![minOffset, maxOffset, minFactor, maxFactorPerEnergy, minEnergy].every(finite) ||
      minFactor <= 0 || maxFactorPerEnergy <= 0) throw Error('Invalid gain bound');
  const targets = [currentTarget, ...laterTargets].map(([lo, hi]) => {
    // Before first reaching lo, every train starts below lo. Using lo as the
    // stat ceiling is tighter than MAX_STAT, even for the final crossing train.
    const rate = lo <= MAX_STAT ? (Math.max(0, lo * maxMultiplier + maxOffset) * (1 + bias) + c * spread) * maxFactorPerEnergy : null;
    if (rate !== null && (!finite(rate) || rate <= 0)) throw Error('Invalid gain bound');
    return { lo, hi, rate };
  });
  return x => {
    if (!finite(x) || x < 0 || x > MAX_STAT) return { status: 'outside-model', intervals: [], minimumEnergyLowerBound: null };
    const minGain = Math.max(0, Math.max(0, x * minMultiplier + minOffset) * (1 + bias) - c * spread) * minFactor;
    if (!finite(minGain)) throw Error('Invalid minimum gain bound');
    let minimumEnergyLowerBound = null;
    const intervals = targets.map(({ lo, hi, rate }) => {
      let status, energyLowerBound = null;
      if (x >= lo && x < hi) { status = 'qualified'; energyLowerBound = 0; }
      else if (x >= hi) status = 'passed';
      else if (rate === null) status = 'outside-model';
      else {
        // Numerical slack weakens the bounds rather than making an exclusion
        // stronger. This is not a formal floating-point interval proof.
        const slack = 1e-12 * Math.max(1, Math.abs(x), Math.abs(lo), Math.abs(hi), minGain);
        if (x + minGain - slack >= hi) status = 'skipped-next-train';
        else {
          status = 'unresolved';
          energyLowerBound = Math.max(minEnergy, Math.max(0, lo - x - slack) / (rate * (1 + 1e-12)));
        }
      }
      if (energyLowerBound !== null) minimumEnergyLowerBound = minimumEnergyLowerBound === null
        ? energyLowerBound : Math.min(minimumEnergyLowerBound, energyLowerBound);
      return { target: [lo, hi], status, energyLowerBound, maxGainPerEnergy: rate };
    });
    return { status: 'screened', minNextGain: minGain, intervals, minimumEnergyLowerBound };
  };
}

// Experimental ranking assumption, not an estimate of eventual expenditure.
// Only the supplied supported recovery targets contribute calculated bounds.
// A positive explicit charge is required if no such bound can be established.
// The planner's outsideCost remains a separate explicit assumption.
function prepareRecoveryCost(screen, { multiplier, unresolvedCost }) {
  if (typeof screen !== 'function' || !finite(multiplier) || multiplier < 1 ||
      !finite(unresolvedCost) || unresolvedCost <= 0) throw Error('Invalid recovery cost assumptions');
  return x => {
    const { minimumEnergyLowerBound } = screen(x);
    if (minimumEnergyLowerBound === null) return unresolvedCost;
    const cost = minimumEnergyLowerBound * multiplier;
    if (!finite(cost) || cost < 0) throw Error('Invalid recovery score');
    return cost;
  };
}

// Historical experimental stress cases, not a probability mixture or game bounds.
const STRESS_CASES = Object.freeze([
  Object.freeze({ name: 'nominal', bias: 0, spread: 1 }),
  Object.freeze({ name: 'negative-bias', bias: -.003, spread: 1 }),
  Object.freeze({ name: 'positive-bias', bias: .003, spread: 1 }),
  Object.freeze({ name: 'increased-variation', bias: 0, spread: 2 })
]);

// Closed enclosing range for one train, at observed starting happiness.
// Stat monotonicity follows from positive multiplier and nonnegative clamp.
// Using the upper endpoint of [n,n+1) is deliberately conservative.
function oneTrainEnvelope(range, happy, action, stat, perk, { bias, spread }) {
  const low = gain(range[0], happy, action.gym, stat, perk);
  const high = gain(range[1], happy, action.gym, stat, perk);
  if (!low || !high) return null;
  const lo = range[0] + Math.max(0, low.mean * (1 + bias) - low.width * spread);
  const hi = range[1] + high.mean * (1 + bias) + high.width * spread;
  // Weaken the bound for floating-point rounding; not formal interval arithmetic.
  if (!finite(lo) || !finite(hi)) return null;
  const slack = 1e-12 * Math.max(1, Math.abs(lo), Math.abs(hi));
  return [Math.max(range[0], lo - slack), hi + slack];
}

// Coverage of the whole interval, not just endpoint membership.
function covers(targets, lo, hi, upperIncluded) {
  let frontier = lo;
  for (const [a, b] of targets) {
    if (b <= frontier) continue;
    if (a > frontier) return false;
    frontier = b;
    if (upperIncluded ? frontier > hi : frontier >= hi) return true;
  }
  return false;
}

// Experimental validation layer. No production readiness result. Limits and
// tolerances are supplied by the offline evaluation, not user settings.
function validatePlan(opts) {
  const { state, targets, gyms, stat, perk, restricted, budget, available, base, end, step, unit,
    maxCells, maxWork, maxBytes, maxTotalWork, maxIntervals, maxGyms, recoveryTargets,
    recoveryAssumptions, tolerances } = opts;
  const invalid = () => ({ status: 'invalid-input', action: null });
  const interval = t => Array.isArray(t) && t.length === 2 && t.every(finite) && t[0] >= 0 && t[0] < t[1];
  const coarse = state && Object.hasOwn(state, 'statFloor');
  if (!state || (coarse && Object.hasOwn(state, 'stat')) ||
      (coarse ? !Number.isSafeInteger(state.statFloor) || state.statFloor < 0 || state.statFloor + 1 > MAX_STAT
        : !finite(state.stat) || state.stat < 0 || state.stat > MAX_STAT) ||
      !finite(state.happy) || state.happy < 0 || state.happy > 99999 ||
      !Object.hasOwn(CONSTANTS, stat) || !finite(perk) || perk <= 0 || typeof restricted !== 'boolean' ||
      !finite(budget) || budget < 0 || !finite(available) || available < 0 ||
      !Array.isArray(gyms) || !Number.isSafeInteger(maxGyms) || maxGyms < 1 || gyms.length > maxGyms ||
      !Array.isArray(targets) || !targets.length || !targets.every(interval) ||
      !Array.isArray(recoveryTargets) || !recoveryTargets.every(interval) ||
      !Number.isSafeInteger(maxIntervals) || maxIntervals < 1 || targets.length + recoveryTargets.length > maxIntervals ||
      !Array.isArray(recoveryAssumptions) || !recoveryAssumptions.length ||
      recoveryAssumptions.some(a => !a || !finite(a.multiplier) || a.multiplier < 1 ||
        !finite(a.unresolvedCost) || a.unresolvedCost <= 0 || !finite(a.outsideCost) || a.outsideCost <= 0) ||
      !tolerances || !['completion', 'score', 'spent'].every(k => finite(tolerances[k]) && tolerances[k] >= 0) ||
      tolerances.completion > 1 || ![maxCells, maxWork, maxBytes, maxTotalWork].every(n => Number.isSafeInteger(n) && n > 0)) return invalid();
  const sorted = targets.map(t => [...t]).sort((a,b) => a[0]-b[0]);
  const range = coarse ? [state.statFloor, state.statFloor + 1] : [state.stat, state.stat];
  if (covers(sorted, ...range, !coarse)) return { status: 'qualified', action: null, range };
  if (coarse && sorted.some(([lo,hi]) => range[0] < hi && range[1] > lo))
    return { status: 'precision-needed', reason: 'possible-existing-qualification', action: null, range };
  const eligible = actions(gyms, stat, restricted, budget, 1);
  if (!eligible.length) return { status: 'no-eligible-action', action: null, range };
  // Coarse inputs: a sufficient, deliberately narrow fast path. No distribution
  // over hidden fractions and no claim about an optimal multistep policy.
  if (coarse) {
    const candidates = eligible.map(action => {
      const ranges = STRESS_CASES.map(s => oneTrainEnvelope(range, state.happy, action, stat, perk, s));
      const supported = ranges.every(r => r && r[1] <= MAX_STAT && covers(sorted, ...r, true));
      return { action, ranges, supported };
    });
    const minCost = Math.min(...eligible.map(a => a.cost));
    const chosen = candidates.find(c => c.supported && c.action.cost === minCost);
    // Even the cheapest one-train action only establishes a sufficient modeled
    // path; it says nothing about unmodeled gains, actual merit or future state.
    return { status: chosen ? 'interval-supported' : 'precision-needed',
      action: chosen?.action ?? null, affordable: !!chosen && chosen.action.cost <= available,
      range, candidates, scenarios: STRESS_CASES };
  }
  if (![base, end, step, unit].every(finite) || base < 0 || end > MAX_STAT || end <= base ||
      state.stat < base || state.stat >= end || step <= 0 || unit <= 0) return invalid();
  const aligned = (x, dx) => Math.abs((x-base)/dx-Math.round((x-base)/dx)) < 1e-7;
  if (!aligned(end,step) || targets.some(t => t[0] < base || t[1] > end || !t.every(x=>aligned(x,step))) ||
      Math.abs(budget/unit-Math.round(budget/unit)) > 1e-9 || eligible.some(a=>!Number.isInteger(a.cost/unit))) return invalid();
  const rows = Math.round(budget / unit) + 1, cells = Math.round((end-base)/step);
  if (!Number.isSafeInteger(rows) || !Number.isSafeInteger(cells) || cells < 1) return invalid();
  const work = n => n * rows * eligible.length + eligible.length;
  const bytes = n => rows * (2*n+1) * 4 * Float64Array.BYTES_PER_ELEMENT;
  const totalWorkBound = (work(cells)+work(2*cells)) * STRESS_CASES.length * recoveryAssumptions.length;
  // Sequential tables; array sizes are per solve, not whole JS heap usage.
  if (!Number.isSafeInteger(totalWorkBound) || totalWorkBound > maxTotalWork ||
      2*cells*rows > maxCells || work(2*cells) > maxWork || bytes(2*cells) > maxBytes)
    return { status: 'limit', action: null, totalWorkBound, arrayByteBound: bytes(2*cells) };
  const evaluations = [];
  for (const scenario of STRESS_CASES) {
    // Bias/spread remain fixed through every transition and recovery bound.
    const screen = prepareRecoveryScreen({ happiness:[0,state.happy], gyms, stat, perk,
      currentTarget: targets[0], laterTargets:[...targets.slice(1), ...recoveryTargets], maxIntervals, maxGyms, ...scenario });
    for (let i=0;i<recoveryAssumptions.length;i++) {
      const assumption = recoveryAssumptions[i];
      const terminalCost = prepareRecoveryCost(screen, assumption);
      for (const dx of [step, step/2]) {
        const r = plan({state, targets, gyms, stat, perk, restricted, budget, available, base,end,step:dx,unit,
          maxCells,maxWork,maxBytes, terminalCost,outsideCost:assumption.outsideCost, ...scenario});
        evaluations.push({ scenario:scenario.name, assumption:i, step:dx, ...r,
          nextRange:r.action ? oneTrainEnvelope(range,state.happy,r.action,stat,perk,scenario) : null });
      }
    }
  }
  const first = evaluations[0];
  const sameAction = (a,b) => a.action?.gym === b.action?.gym && a.action?.cost === b.action?.cost;
  const differs = (a,b) => Math.abs(a.p-b.p)>tolerances.completion ||
    Math.abs(a.score-b.score)>tolerances.score || Math.abs(a.spent-b.spent)>tolerances.spent;
  const issues = [];
  if (evaluations.some(r=>r.status==='limit')) issues.push('limit');
  if (evaluations.some(r=>r.status!=='evaluated')) issues.push('incomplete-evidence');
  if (evaluations.some(r=>r.outsideProbability>1e-10 || !r.nextRange || r.nextRange[1]>MAX_STAT)) issues.push('unresolved-outcomes');
  if (evaluations.some((r,i)=>i%2===1 && (!sameAction(r,evaluations[i-1]) || differs(r,evaluations[i-1])))) issues.push('grid-sensitive');
  const refined = evaluations.filter((_,i)=>i%2===1);
  if (refined.some(r=>!sameAction(r,refined[0]))) issues.push('action-sensitive');
  const varies = (metric, tolerance) => {
    const values = refined.map(r=>r[metric]);
    return Math.max(...values)-Math.min(...values)>tolerance;
  };
  if (varies('p',tolerances.completion) || varies('score',tolerances.score) || varies('spent',tolerances.spent)) issues.push('estimate-sensitive');
  const status = issues[0] || 'stable-under-tested-assumptions';
  const action = status==='stable-under-tested-assumptions' ? first.action : null;
  return { status, issues, action, affordable:!!action && action.cost<=available, range, evaluations, totalWorkBound,
    arrayByteBound:bytes(2*cells), recoveryAssumptions, tolerances };
}

// Local candidates only: targets must be explicitly equivalent for the current
// global assignment. Separate recoveryTargets are never implicit successes.
// Direct coverage is sufficient modeled evidence, not guaranteed game behavior.
function recommendLocal(opts) {
  const { state, targets, recoveryTargets = [], gyms, stat, perk, restricted, budget, available,
    base, end, step, unit, maxCells, maxWork, maxBytes, maxTotalWork, maxIntervals, maxGyms } = opts;
  const invalid = () => ({ status: 'invalid-input', action: null });
  const interval = t => Array.isArray(t) && t.length === 2 && t.every(finite) && t[0] >= 0 && t[0] < t[1];
  const coarse = state && Object.hasOwn(state, 'statFloor');
  if (!state || (coarse && Object.hasOwn(state, 'stat')) ||
      (coarse ? !Number.isSafeInteger(state.statFloor) || state.statFloor < 0 || state.statFloor + 1 > MAX_STAT
        : !finite(state.stat) || state.stat < 0 || state.stat > MAX_STAT) ||
      !finite(state.happy) || state.happy < 0 || state.happy > 99999 ||
      !Object.hasOwn(CONSTANTS, stat) || !finite(perk) || perk <= 0 || typeof restricted !== 'boolean' ||
      !finite(budget) || budget < 0 || !finite(available) || available < 0 ||
      !Array.isArray(gyms) || !Number.isSafeInteger(maxGyms) || maxGyms < 1 || gyms.length > maxGyms ||
      !Array.isArray(targets) || !targets.length || !targets.every(interval) ||
      !Array.isArray(recoveryTargets) || !recoveryTargets.every(interval) ||
      !Number.isSafeInteger(maxIntervals) || maxIntervals < 1 || targets.length + recoveryTargets.length > maxIntervals) return invalid();
  const sorted = targets.map(t => [...t]).sort((a,b) => a[0]-b[0]);
  const range = coarse ? [state.statFloor, state.statFloor + 1] : [state.stat, state.stat];
  if (covers(sorted, ...range, !coarse)) return { status: 'qualified', action: null, range };
  if (coarse && sorted.some(([lo,hi]) => range[0] < hi && range[1] > lo))
    return { status: 'precision-needed', reason: 'possible-existing-qualification', action: null, range };
  const pool = actions(gyms, stat, restricted, budget, 1);
  const candidates = pool.map(action => ({ action,
    ranges: STRESS_CASES.map(s => oneTrainEnvelope(range,state.happy,action,stat,perk,s)) }));
  const supported = (c, ts) => c.ranges.every(r => r && r[1] <= MAX_STAT && covers(ts, ...r, true));
  const cheapest = cs => cs.reduce((best,c) => !best || c.action.cost < best.action.cost ? c : best, null);
  const direct = cheapest(candidates.filter(c => supported(c, sorted)));
  // Handoff evidence is kept separate even if an original target remains viable.
  const handoffs = recoveryTargets.flatMap(target => {
    const already = covers([target], ...range, !coarse);
    if (already) return [{ target, status: 'qualified', action: null, cost: 0 }];
    const c = cheapest(candidates.filter(c => supported(c, [target])));
    return c ? [{ target, status: 'direct-supported', ...c, cost: c.action.cost }] : [];
  });
  const common = { range, candidates, handoffs, directAlternative: direct, scenarios: STRESS_CASES };
  const result = (status, action = null, extra = {}) => ({ ...common, status, action,
    affordable: !!action && action.cost <= available, ...extra });
  // An already qualifying separate profile needs global approval, not more training.
  if (handoffs.some(h => h.status === 'qualified')) return result('alternative-target');
  if (!pool.length) return result('no-eligible-action');
  const minCost = Math.min(...pool.map(a => a.cost));
  const directResult = (extra = {}) => result('direct-supported', direct.action, {
    ranges: direct.ranges, p: 1, spent: direct.action.cost, evaluated: 0,
    ...extra, method: 'direct-envelope' });
  // Coarse states retain the cheapest-action sufficient rule. Exact states can
  // prefer a covered direct action over a risky cheaper single train. If a
  // cheaper multistep path is possible, compare it before choosing the shortcut.
  if (direct && (coarse ? direct.action.cost === minCost : direct.action.cost <= 2*minCost))
    return directResult();
  if (coarse) return result('precision-needed');
  if (sorted.every(t => state.stat >= t[1]))
    return result(handoffs.length ? 'alternative-target' : 'target-passed');
  // Hard cases: conditional reference policies over the same target union.
  // No optimistic recovery charge in this selection. A bounded continuation is
  // evaluated for each fixed first action; later decisions remain scenario-aware
  // upper evidence, not a demonstrated shared robust policy.
  if (![base,end,step,unit].every(finite) || base < 0 || end > MAX_STAT || end <= base ||
      state.stat < base || state.stat >= end || step <= 0 || unit <= 0 ||
      ![maxCells,maxWork,maxBytes,maxTotalWork].every(n => Number.isSafeInteger(n) && n > 0)) return invalid();
  const aligned = x => [step,step/2].every(dx => Math.abs((x-base)/dx-Math.round((x-base)/dx)) < 1e-7);
  if (!aligned(end) || sorted.some(t => t[0] < base || t[1] > end || !t.every(aligned)) ||
      Math.abs(budget-Math.round(budget/unit)*unit) > 1e-9 || pool.some(a=>!Number.isInteger(a.cost/unit))) return invalid();
  const cells = Math.round((end-base)/step), rows = Math.round(budget/unit)+1;
  const work = n => (n*rows+2)*pool.length;
  const bytes = n => rows*(2*n+1)*4*Float64Array.BYTES_PER_ELEMENT;
  const totalWorkBound = work(cells)+STRESS_CASES.length*work(2*cells);
  if (!Number.isSafeInteger(cells) || cells < 1 || !Number.isSafeInteger(rows) ||
      !Number.isSafeInteger(totalWorkBound) || totalWorkBound > maxTotalWork ||
      2*cells*rows > maxCells || work(2*cells)>maxWork || bytes(2*cells)>maxBytes)
    return direct ? directResult({ comparisonStatus:'limit', totalWorkBound, arrayByteBound:bytes(2*cells) }) :
      result('limit', null, { totalWorkBound, arrayByteBound:bytes(2*cells) });
  const run = (scenario, dx) => plan({ ...opts, targets:sorted, step:dx, ...scenario,
    objective:'reference', terminalCost:(x,rem)=>rem, outsideCost:0, inspectActions:true });
  const initial = run(STRESS_CASES[0],step);
  const refined = STRESS_CASES.map(s => ({ scenario:s.name, ...run(s,step/2) }));
  const evidence = { initial, refined, totalWorkBound, arrayByteBound:bytes(2*cells),
    evaluated:[initial,...refined].reduce((n,r)=>n+(r.evaluated??0),0), method:'bounded-reference' };
  if ([initial,...refined].some(r=>!r.rootActions || r.status==='limit'))
    return result('incomplete-evidence',null,evidence);
  const same = (a,b) => a.gym===b.gym && a.cost===b.cost;
  const find = (r,a) => r.rootActions.find(v=>same(v.action,a));
  // A candidate with no modeled continuation in any of the tested scenarios is
  // not supported by this comparison. Positive values are conditional, not a
  // probability floor or proof that one shared policy achieves them all.
  const supportedActions = candidates.filter(c=>c.ranges.every(r=>r && r[1]<=MAX_STAT) &&
    refined.every(r=>find(r,c.action)?.p>0));
  const choose = r => supportedActions.reduce((best,c) => {
    const v=find(r,c.action);
    if (!v || !(v.p>0)) return best;
    return !best || v.p>best.p+1e-7 || (Math.abs(v.p-best.p)<=1e-7 && v.score<best.score-1e-5) ? v : best;
  },null);
  const nominal=choose(refined[0]), coarseChoice=choose(initial);
  if (!nominal) return direct ? directResult({ ...evidence, comparisonStatus:'no-supported-continuation' }) :
    result(handoffs.length?'alternative-target':'no-supported-continuation',null,evidence);
  if (!coarseChoice || !same(coarseChoice.action,nominal.action)) return direct ?
    directResult({ ...evidence, comparisonStatus:'grid-sensitive' }) : result('grid-sensitive',null,evidence);
  const chosen=candidates.find(c=>same(c.action,nominal.action));
  const scenarioEvidence=refined.map(r=>({ scenario:r.scenario,...find(r,nominal.action) }));
  // A more expensive covered direct action is an independent fallback. Do not
  // trade it for a cheaper uncertain path solely because of a capped score.
  // Near-one tolerance here is numerical roundoff only, not a game safety margin.
  if (direct && !(coarseChoice.p >= 1-1e-10 && coarseChoice.score < direct.action.cost &&
      scenarioEvidence.every(v=>v.p>=1-1e-10 && v.score<direct.action.cost)))
    return directResult({ ...evidence, comparisonStatus:'cheaper-continuation-not-established' });
  return result('modeled-candidate', nominal.action, { ...evidence, ranges:chosen.ranges,
    p:nominal.p, score:nominal.score, spent:nominal.spent, outsideProbability:nominal.outsideProbability,
    scenarioEvidence, conditionalContinuation:true });
}

module.exports = { gain, happyLoss, project, contains, actions, uniformGain, prefix, expectation, solve, plan,
  prepareRecoveryScreen, prepareRecoveryCost, validatePlan, recommendLocal, oneTrainEnvelope, STRESS_CASES };
