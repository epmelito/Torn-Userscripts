'use strict';

const solver = require('./nice-solver');
const { MAX_TRAINING_STAT: MAX } = require('./nice-targets');

const validRange = range => Array.isArray(range) && range.length === 2 &&
  range.every(Number.isFinite) && range[0] >= 0 && range[0] <= range[1];
const validHappiness = happy => happy && validRange(happy.bounds) && happy.bounds[1] <= 99999 &&
  Number.isFinite(happy.expected) && happy.expected >= happy.bounds[0] && happy.expected <= happy.bounds[1];
const natural = value => Number.isSafeInteger(value) && value >= 0;
const STRESS = solver.STRESS_CASES;

function eligibleActions(gyms, stat) {
  const pool = solver.actions(gyms, stat, false, Number.MAX_VALUE, 1);
  if (pool.some(action => !natural(action.cost))) throw Error('Invalid gym energy');
  return pool;
}

function advance(range, bounds, gym, stat, perk, { bias, spread }) {
  if (bounds[0] === bounds[1])
    return solver.oneTrainEnvelope(range, bounds[0], { gym }, stat, perk, { bias, spread });
  // Stat and the combined rounded happiness contribution are nondecreasing
  // throughout the supported domain (see the accepted screening envelope).
  const a = solver.gain(range[0], bounds[0], gym, stat, perk);
  const b = solver.gain(range[1], bounds[1], gym, stat, perk);
  if (!a || !b) return null;
  const lo = range[0] + Math.max(0, a.mean * (1 + bias) - a.width * spread);
  const hi = range[1] + b.mean * (1 + bias) + b.width * spread;
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return null;
  const slack = 1e-12 * Math.max(1, hi);
  return [Math.max(range[0], lo - slack), hi + slack];
}

function depletion(happy, cost) {
  // Expected follows the clamped mean-loss trajectory. Near zero, clipping
  // this trajectory is an approximation to the mean of clipped outcomes.
  const [lo, hi] = happy.bounds;
  return { expected: Math.max(0, happy.expected - solver.happyLoss(cost)),
    bounds: [Math.max(0, lo - Math.round(cost * 6 / 10)), Math.max(0, hi - Math.round(cost * 4 / 10))] };
}

function batchStep(previous, gym, stat, perk) {
  const scenarios = previous.scenarios.map((scenario, i) => {
    const range = scenario.status === 'supported'
      ? advance(scenario.range, previous.happiness.bounds, gym, stat, perk, STRESS[i]) : null;
    return { name: scenario.name, range, status: range && range[1] <= MAX ? 'supported' : 'outside-model' };
  });
  return { count: previous.count + 1, energy: previous.energy + gym.energy,
    happiness: depletion(previous.happiness, gym.energy), scenarios };
}

function initialBatch(range, happiness) {
  return { count: 0, energy: 0, happiness,
    scenarios: STRESS.map(({ name }) => ({ name, range, status: 'supported' })) };
}

function projectBulk({ range, happiness, gym, stat, perk, restricted, energyBudget, maxWork }) {
  if (!validRange(range) || range[1] > MAX || !validHappiness(happiness) ||
      typeof restricted !== 'boolean' || !natural(energyBudget) || !natural(maxWork) ||
      !Number.isFinite(perk) || perk <= 0) throw Error('Invalid bulk inputs');
  if (restricted) return { status: 'protected', batches: [], work: 0 };
  if (!eligibleActions([gym], stat).length)
    return { status: 'no-eligible-action', batches: [], work: 0 };
  if (gym.energy > energyBudget) return { status: 'horizon-exhausted', batches: [], work: 0 };
  const batches = [];
  let previous = initialBatch(range, happiness), work = 0;
  while (previous.energy <= energyBudget - gym.energy) {
    const nextWork = 2 * previous.scenarios.filter(s => s.status === 'supported').length;
    if (nextWork > maxWork - work) return { status: 'limit', batches, work };
    work += nextWork;
    previous = batchStep(previous, gym, stat, perk);
    batches.push(previous);
    if (previous.scenarios.every(s => s.status !== 'supported')) return { status: 'outside-model', batches, work };
  }
  return { status: 'complete', batches, work };
}

// Intervals from the screen are ordered and disjoint. Coalesce touching
// intervals of the same profile to answer union queries without scanning.
function targetUnion(group) {
  const union = [];
  for (const candidate of group.candidates) {
    if (candidate.kind !== 'interval') continue;
    const { lower, upper } = candidate;
    const last = union.at(-1);
    if (last && last[1] >= lower) last[1] = Math.max(last[1], upper);
    else union.push([lower, upper]);
  }
  return union;
}

function firstIndexEndingAfter(union, x) {
  let lo = 0, hi = union.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (union[mid][1] <= x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

const firstEndingAfter = (union, x) => union[firstIndexEndingAfter(union, x)];

function covers(union, range) {
  const target = firstEndingAfter(union, range[0]);
  return !!target && target[0] <= range[0] && range[1] < target[1];
}

function oneTrainEvidence(start, happiness, gym, stat, perk, union, charge, queryWork) {
  // The actual precise root needs no grid for a single train. Atoms from the
  // nonnegative gain clamp still use exact half-open target membership.
  const gain = solver.gain(start, happiness, gym, stat, perk);
  const evidence = [];
  for (const { name, bias, spread } of STRESS) {
    let probability = 0;
    for (const { lo, hi, p } of solver.uniformGain(start, gain.mean * (1 + bias), gain.width * spread)) {
      if (!charge(queryWork)) return null;
      if (lo === hi) {
        if (covers(union, [lo, hi])) probability += p;
        continue;
      }
      for (let i = firstIndexEndingAfter(union, lo); i < union.length && union[i][0] < hi; i++) {
        if (!charge(1)) return null;
        const [a, b] = union[i];
        probability += p * (Math.min(b, hi) - Math.max(a, lo)) / (hi - lo);
      }
    }
    evidence.push({ scenario: name, p: Math.min(1, probability) });
  }
  return evidence;
}

function gcd(a, b) {
  while (b) [a, b] = [b, a % b];
  return a;
}

function optimisticRate(ceiling, happiness, rateGym, stat, perk, { bias, spread }) {
  const gain = solver.gain(ceiling, happiness, rateGym, stat, perk);
  return (gain.mean * (1 + bias) + gain.width * spread) * (1 + 1e-12);
}

function usefulHorizon(start, end, happiness, pool, stat, perk, horizon, unit) {
  const lossPerEnergy = Math.max(...pool.map(a => Math.round(a.cost * 6 / 10) / a.cost));
  const lowestHappiness = Math.max(0, happiness - horizon * lossPerEnergy);
  const lowerRate = Math.min(...pool.map(({ gym, cost }) => {
    const gain = solver.gain(start, lowestHappiness, gym, stat, perk);
    return Math.max(0, gain.mean * .997 - gain.width * 2) / cost;
  }));
  // Every additional train gains at least this much per energy in the
  // enclosing stress and happiness range. Spending beyond this bound
  // passes the entire union, even with the weakest currently usable gym.
  const slack = 1e-12 * Math.max(1, end);
  const energyBeforeOvershoot = (end - start + slack) / (lowerRate * (1 - 1e-12));
  return Math.max(0, Math.min(horizon, Math.floor(energyBeforeOvershoot / unit) * unit));
}

// Consecutive horizons roughly double. Each horizon evaluates one equivalent
// target union, clipped only above an optimistic upper envelope.
function numericalRegion(start, happiness, pool, rateGym, stat, perk, union, horizon) {
  // Before reaching a target's upper bound no train can start beyond it.
  // This overestimates total gain by assuming best dots/E, maximum happiness,
  // both upward stresses together and every train starting at the region ceiling.
  const ceiling = union.at(-1)[1];
  const upper = start + horizon * optimisticRate(ceiling, happiness, rateGym, stat, perk, { bias: .003, spread: 2 });
  const top = Math.min(ceiling, Math.floor(upper + 1e-12 * Math.max(1, upper)) + 1);
  const targets = [];
  let narrowest = Infinity;
  for (const [lo, hi] of union) {
    if (lo >= top) break;
    if (hi <= start) continue;
    const end = Math.min(hi, top);
    targets.push([lo, end]);
    narrowest = Math.min(narrowest, end - lo);
  }
  if (!targets.length) return null;
  const base = Math.floor(start), end = targets.at(-1)[1];
  const eligible = pool.filter(a => a.cost <= horizon);
  const widths = eligible.map(({ gym }) => solver.gain(start, happiness, gym, stat, perk).width);
  const ordered = [...widths].sort((a, b) => a - b);
  // Use representative gain variation so an extreme narrow action cannot
  // make the entire comparison unaffordable. Every affordable action remains
  // in both grids. Record which distributions are narrower than a fine cell.
  const aligned = value => 2 ** Math.floor(Math.log2(value));
  const coarsestStep = aligned(Math.min(1, narrowest / 4));
  const preferredStep = aligned(Math.min(coarsestStep, ordered[Math.floor(ordered.length / 2)] / 2));
  return { base, end, targets, gyms: eligible.map(a => a.gym), widths, preferredStep, coarsestStep };
}

function gridEstimate(region, step, horizon, unit) {
  const { base, end, targets, gyms } = region;
  const rows = horizon / unit + 1, cells = (end - base) / step;
  const work = (STRESS.length * (2 * cells * rows + 2) + cells * rows + 2) * gyms.length;
  const arrayBytes = ((2 * cells + 1) + STRESS.length * (4 * cells + 1)) * rows * 32;
  // The recurrence scans the target union for containment; count those visits
  // in addition to the solver's transition-work measure.
  const aggregateWork = (work * 4 + cells * rows * (1 + 2 * STRESS.length)) * (targets.length + 1);
  const estimatedBytes = arrayBytes + 1024 + gyms.length * 1536;
  return { base, end, step, targets, gyms, work, arrayBytes, aggregateWork, estimatedBytes, maxCells: 2 * cells * rows };
}

// Inputs are one stat and its profile groups from a completed screen, evaluated
// at the caller's current happiness. Budgets cover this invocation as a whole.
// The caller supplies verified precise readings and fresh happiness; modeled
// batch outputs are enclosures and cannot be passed as precise observations.
function evaluateProfile({ group, current, recoveryGroups = [], happiness, gyms, stat, perk,
  energyBudget, available, limits }) {
  if (!group || !current || !Array.isArray(group.candidates) || !Array.isArray(recoveryGroups) ||
      !Array.isArray(gyms) || !validHappiness(happiness) || !natural(energyBudget) || !natural(available) ||
      !limits || !natural(limits.maxWork) || !natural(limits.maxBytes)) throw Error('Invalid profile inputs');
  const candidates = [], handoffs = [], numerical = [];
  let numericalPreflight = null;
  const coverage = { batches: 0, outcomes: {}, targetIntervals: 0, numericalStatus: 'not-run' };
  let work = 0, bytes = 0, numericalBytes = 0, numericalWork = 0, limit = null;
  function charge(w, b = 0) {
    if (!natural(w) || !natural(b) || w > limits.maxWork - work || b > limits.maxBytes - bytes) {
      limit ??= { reason: !natural(w) || w > limits.maxWork - work ? 'work' : 'memory',
        attemptedWork: w, attemptedBytes: b };
      return false;
    }
    work += w;
    bytes += b;
    return true;
  }
  const done = status => ({ status: limit ? 'limit' : status, limit, candidates, handoffs, numerical,
    numericalPreflight, coverage,
    screenOptimisticEnergyLowerBound: group.minEnergy, work, estimatedBytes: bytes, numericalBytes, numericalWork });
  const sameProfile = other => other.profile.count69 === current.profile.count69 &&
    other.profile.count420 === current.profile.count420;
  if (sameProfile(group)) {
    candidates.push({ kind: 'unchanged', value: current.unchanged.value, immediateEnergy: 0,
      conditionalModeledSpend: null, remainingExpenditure: 0, recoveryExpenditure: null });
    return done('already-qualified');
  }
  if (current.protected) return done('protected');
  const observation = current.unchanged.value;
  const coarse = observation.kind === 'coarse';
  const start = Number(coarse ? observation.lower : observation.value);
  const range = [start, coarse ? start + 1 : start];
  if (!validRange(range) || range[1] > MAX)
    return done('outside-model');
  if (BigInt(Math.floor(start)) !== BigInt(current.integer)) return done('precision-needed');
  if (!Number.isFinite(perk) || perk <= 0) return done('unknown-perk');
  if (!charge(gyms.length + recoveryGroups.length, gyms.length * 384 + recoveryGroups.length * 96)) return done('unresolved');
  const eligible = eligibleActions(gyms, stat);
  if (!eligible.length) return done('no-eligible-action');
  const pool = eligible.filter(a => a.cost <= energyBudget);
  if (!pool.length) return done('horizon-exhausted');
  if (pool.some(a => {
    const gain = solver.gain(MAX, happiness.bounds[1], a.gym, stat, perk);
    return !gain || !Number.isFinite(MAX + gain.mean * 1.003 + gain.width * 2);
  })) return done('outside-model');

  const intervalCount = recoveryGroups.reduce((n, other) => n + other.candidates.length, group.candidates.length);
  if (!charge(intervalCount, intervalCount * 80)) return done('unresolved');
  const union = targetUnion(group);
  coverage.targetIntervals = union.length;
  if (!union.length) return done('no-target-intervals');
  const recovery = recoveryGroups.map(other => ({ profile: other.profile, union: targetUnion(other), already: sameProfile(other) }));
  for (const other of recovery) {
    if (other.already && charge(1, 128))
      handoffs.push({ profile: other.profile, kind: 'unchanged', value: observation, immediateEnergy: 0,
        conditionalModeledSpend: null, requiresRevalidation: true });
  }
  const queryWork = Math.ceil(Math.log2(union.length + 1)) + 1;
  const recoveryWork = recovery.reduce((sum, other) => sum + Math.ceil(Math.log2(other.union.length + 1)) + 1, 0);
  const minCost = Math.min(...pool.map(a => a.cost));
  const exact = !coarse && happiness.bounds[0] === happiness.bounds[1];
  const rateGym = { energy: 1, dots: { [stat]: Math.max(...pool.map(a => a.gym.dots[stat])) } };
  let cheapestCovered = Infinity;
  const streams = pool.map(({ gym }) => ({ gym, next: initialBatch(range, happiness) }));

  // Round-robin across gyms so a large affordable batch range in one gym
  // cannot consume all projection work before other gyms get a first look.
  let active = streams.length;
  while (active && !limit) {
    if (!charge(streams.length)) break;
    for (const stream of streams) {
      if (limit) break;
      if (stream.done) continue;
      const { gym } = stream;
      if (stream.next.energy > energyBudget - gym.energy ||
          stream.next.scenarios.every(s => s.status !== 'supported' || s.range[0] >= union.at(-1)[1] && !recovery.length)) {
        stream.done = true;
        active--;
        continue;
      }
      if (!charge(STRESS.length * (4 + 2 * queryWork + recoveryWork))) break;
      const batch = stream.next = batchStep(stream.next, gym, stat, perk);
      const action = { gym, count: batch.count, cost: batch.energy };
      const scenarioOutcomes = batch.scenarios.map(s => {
        if (s.status !== 'supported') return s.status;
        const target = firstEndingAfter(union, s.range[0]);
        if (!target) return 'passed';
        if (target[0] > s.range[1]) return 'undershoot';
        return target[0] <= s.range[0] && s.range[1] < target[1] ? 'covered' : 'partial';
      });
      const direct = scenarioOutcomes.every(s => s === 'covered');
      const followups = [];
      const precisionOpportunities = [];
      const continuation = [];
      const remaining = energyBudget - action.cost;
      if (!direct && scenarioOutcomes.some(s => s === 'undershoot' || s === 'partial' || s === 'covered')) {
        // Test a common fixed next train under the same persistent stress.
        // If even the minimum possible next landing has passed every later
        // target, monotone training within the horizon cannot recover it.
        const earliest = STRESS.map(() => Infinity);
        for (const next of pool) {
          if (next.cost > remaining) continue;
          if (!charge(STRESS.length * (4 + queryWork))) break;
          const ranges = batch.scenarios.map((s, j) => {
            if (s.status !== 'supported') return null;
            const result = advance(s.range, batch.happiness.bounds, next.gym, stat, perk, STRESS[j]);
            // Unknown numerical/model bounds cannot support an exclusion.
            earliest[j] = Math.min(earliest[j], result?.[0] ?? s.range[0]);
            return result;
          });
          const matches = ranges.map(r => r && r[1] <= MAX ? firstEndingAfter(union, r[0]) : null);
          if (matches.every((target, j) => target && target[0] <= ranges[j][0] && ranges[j][1] < target[1])) {
            if (!charge(1, 352)) break;
            followups.push({ action: next, ranges, happiness: depletion(batch.happiness, next.cost),
              immediateEnergy: next.cost, coveredSequenceEnergy: action.cost + next.cost });
          } else if (matches.every((target, j) => target && target[0] <= ranges[j][1])) {
            if (!charge(1, 352)) break;
            // The common next gym can intersect equivalent targets under each
            // scenario. A new precise observation is needed at the handoff.
            precisionOpportunities.push({ gym: next.gym, immediateEnergy: next.cost,
              targetIntersections: matches, requiresObservation: true,
              keptBelowTargets: matches.every(([lo], j) => batch.scenarios[j].range[1] < lo) });
          }
        }
        if (!limit) {
          for (let j = 0; j < scenarioOutcomes.length; j++) {
            if (scenarioOutcomes[j] !== 'undershoot') continue;
            const [, upper] = batch.scenarios[j].range;
            const target = firstEndingAfter(union, earliest[j]);
            if (remaining < minCost) scenarioOutcomes[j] = 'horizon-exhausted';
            else if (!target) scenarioOutcomes[j] = 'skipped-next-train';
            else {
              const rate = optimisticRate(union.at(-1)[1], batch.happiness.bounds[1], rateGym, stat, perk, STRESS[j]);
              const gap = Math.max(0, target[0] - upper - 1e-12 * Math.max(1, target[0]));
              const lowerBound = Math.max(minCost, gap / rate);
              scenarioOutcomes[j] = lowerBound > remaining ? 'horizon-exhausted' : 'unresolved-undershoot';
              continuation.push({ scenario: STRESS[j].name, earliestUnexcludedTarget: target,
                optimisticRemainingEnergyLowerBound: lowerBound });
            }
          }
        }
      }
      for (const outcome of scenarioOutcomes) coverage.outcomes[outcome] = (coverage.outcomes[outcome] ?? 0) + 1;
      coverage.batches++;
      const partial = scenarioOutcomes.some(s => s === 'partial' || s === 'covered');
      const conditionalEvidence = exact && batch.count === 1 && partial && !direct &&
        batch.scenarios.every(s => s.status === 'supported')
        ? oneTrainEvidence(start, happiness.expected, gym, stat, perk, union, charge, queryWork) : null;
      const kind = direct ? 'covered' : followups.length ? 'covered-continuation' :
        partial ? 'partial' : precisionOpportunities.length ? 'precision-handoff' :
          scenarioOutcomes.every(s => s === 'unresolved-undershoot') ? 'unresolved-progression' : null;
      const evidence = { action, affordable: action.cost <= available, scenarios: batch.scenarios,
        happiness: batch.happiness, scenarioOutcomes, immediateEnergy: action.cost,
        conditionalModeledSpend: null, recoveryExpenditure: null };
      if (kind && charge(1, 1024)) {
        candidates.push({ ...evidence, kind, followups, precisionOpportunities, continuation, conditionalEvidence,
          remainingExpenditure: direct ? 0 : null });
        if (direct) cheapestCovered = Math.min(cheapestCovered, action.cost);
        for (const next of followups) cheapestCovered = Math.min(cheapestCovered, next.coveredSequenceEnergy);
      }
      for (const other of recovery) {
        if (batch.scenarios.every(s => s.status === 'supported' && covers(other.union, s.range))) {
          if (!charge(1, 640)) break;
          handoffs.push({ ...evidence, kind: 'covered', profile: other.profile, requiresRevalidation: true });
        }
      }
    }
  }

  if (limit) return done('unresolved');
  const unit = pool.reduce((divisor, a) => gcd(divisor, a.cost), 0);
  // Compare strictly cheaper multistep paths against covered alternatives.
  // A covered action costing at most two cheapest trains needs no DP tie-break.
  const comparisonHorizon = Math.floor(Math.min(energyBudget, cheapestCovered - 1) / unit) * unit;
  const maxHorizon = exact ? usefulHorizon(start, union.at(-1)[1], happiness.expected, pool, stat, perk,
    comparisonHorizon, unit) : comparisonHorizon;
  coverage.numericalHorizonLimit = maxHorizon;
  if (!exact || cheapestCovered <= 2 * minCost || maxHorizon < 2 * minCost) {
    coverage.numericalStatus = !exact ? 'precise-observation-needed' : 'shortcut';
    return done(candidates.length ? 'evaluated' : 'unresolved');
  }

  const firstTarget = firstEndingAfter(union, start);
  if (!firstTarget) return done('unresolved');
  const arrivalRate = optimisticRate(firstTarget[0], happiness.expected, rateGym, stat, perk, { bias: .003, spread: 2 });
  const gap = Math.max(0, firstTarget[0] - start - 1e-12 * Math.max(1, firstTarget[0]));
  const arrivalEnergy = Math.ceil(gap / arrivalRate / unit) * unit;
  let horizon = Math.max(2 * minCost, arrivalEnergy);
  let comparingLonger = false;

  function evaluateGrid(region, estimate) {
    const { aggregateWork, estimatedBytes, arrayBytes, work: solverWork, ...grid } = estimate;
    coverage.lastAttemptedNumericalHorizon = horizon;
    const narrowGyms = grid.gyms.filter((gym, i) => region.widths[i] * 2 < grid.step / 2);
    numericalPreflight = { horizon, base: grid.base, end: grid.end, step: grid.step,
      preferredStep: region.preferredStep, gymCount: grid.gyms.length, targetCount: grid.targets.length,
      narrowGyms, attemptedWork: aggregateWork, estimatedBytes };
    if (!charge(aggregateWork, estimatedBytes)) return null;
    numericalBytes += arrayBytes;
    numericalWork += solverWork;
    const result = solver.recommendLocal({ ...grid, state: { stat: start, happy: happiness.expected },
      stat, perk, restricted: false, budget: horizon, available, unit, maxWork: solverWork,
      maxTotalWork: solverWork, maxBytes: arrayBytes, maxIntervals: grid.targets.length, maxGyms: grid.gyms.length });
    numerical.push({ ...numericalPreflight, targets: grid.targets, actualWork: result.evaluated ?? 0, ...result });
    coverage.numericalStatus = result.comparisonStatus ?? result.status;
    return result;
  }

  if (horizon > maxHorizon) coverage.numericalStatus = 'beyond-horizon';
  while (horizon <= maxHorizon) {
    if (!charge(union.length + pool.length)) break;
    const region = numericalRegion(start, happiness.expected, pool, rateGym, stat, perk, union, horizon);
    if (region) {
      let step = region.preferredStep || region.coarsestStep;
      let estimate = gridEstimate(region, step, horizon, unit);
      // Each dyadic relaxation still leaves at least four base cells per
      // target. The solver compares the base and half-step grids.
      while (step < region.coarsestStep &&
          (estimate.aggregateWork > limits.maxWork - work || estimate.estimatedBytes > limits.maxBytes - bytes)) {
        step *= 2;
        estimate = gridEstimate(region, step, horizon, unit);
      }
      let result = evaluateGrid(region, estimate);
      if (!result) {
        if (!comparingLonger && candidates.some(c => c.precisionOpportunities?.length || c.kind === 'covered-continuation'))
          coverage.numericalStatus = 'reobserve-after-progression';
        break;
      }
      if ((result.comparisonStatus ?? result.status) === 'grid-sensitive') {
        // The previous fine resolution becomes the base so the retry can
        // compare it against one new dyadic refinement at the same horizon.
        result = evaluateGrid(region, gridEstimate(region, step / 2, horizon, unit));
        if (!result) break;
      }
      if (result.status === 'modeled-candidate') {
        // The recurrence spends energy on modeled misses as well as hits.
        // Recovery and eventual completion costs are outside this comparison.
        candidates.push({ kind: 'numerical', action: result.action, affordable: result.affordable,
          horizon, step: numericalPreflight.step,
          immediateEnergy: result.action.cost, conditionalModeledSpend: result.spent, cappedRankingScore: result.score,
          outsideProbability: result.outsideProbability, assumptions: result.refined[0].assumptions,
          remainingExpenditure: null, recoveryExpenditure: null, conditionalEvidence: result.scenarioEvidence,
          happiness: depletion(happiness, result.action.cost), scenarios: result.ranges.map((r, i) =>
            ({ name: STRESS[i].name, range: r, status: 'supported' })) });
        // Compare one nearby budget that permits another cheapest train,
        // within the existing covered-cost and useful-gain bounds. Full
        // completion here uses the solver's numerical roundoff tolerance.
        if (comparingLonger || horizon === maxHorizon || result.scenarioEvidence.every(s => s.p >= 1 - 1e-10)) break;
        comparingLonger = true;
        horizon = Math.min(maxHorizon, horizon + minCost);
        continue;
      }
      if (result.status === 'limit' || result.status === 'incomplete-evidence') {
        limit = { reason: 'solver', status: result.status };
        break;
      }
    }
    if (comparingLonger || horizon === maxHorizon) break;
    horizon = Math.min(maxHorizon, horizon * 2);
  }
  return done(candidates.length ? 'evaluated' : 'unresolved');
}

module.exports = { projectBulk, evaluateProfile };
