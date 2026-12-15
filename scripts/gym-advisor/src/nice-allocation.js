'use strict';

const { actions, STRESS_CASES } = require('./nice-solver');
const { evaluateProfile } = require('./nice-training');

const STATS = ['strength', 'speed', 'defense', 'dexterity'];
const ALL_STRESSES = (1 << STRESS_CASES.length) - 1;
const natural = value => Number.isSafeInteger(value) && value >= 0;

function ordersOf(stats) {
  if (!stats.length) return [[]];
  const starts = stats.map((stat, index) => ordersOf(stats.filter((_, i) => i !== index))
    .map(tail => [stat, ...tail]));
  return starts[0].flatMap((_, i) => starts.map(orders => orders[i]));
}

function hitMask(evidence) {
  return STRESS_CASES.reduce((mask, { name }, i) =>
    evidence.some(entry => entry.scenario === name && entry.p > 0) ? mask | (1 << i) : mask, 0);
}

function stressNames(mask) {
  return STRESS_CASES.filter((_, i) => mask & (1 << i)).map(({ name }) => name);
}

function numericalHappiness(candidate, lossRate) {
  // The root train is known. Subsequent actions and their losses vary with
  // outcomes. Reserve the entire solver horizon and enclose even immediate
  // completion. The expected trajectory uses the solver's mean-spend proxy.
  const unspent = candidate.horizon - candidate.immediateEnergy;
  const [lo, hi] = candidate.happiness.bounds;
  const lower = Math.max(0, lo - Math.ceil(unspent * lossRate));
  const laterSpend = candidate.conditionalModeledSpend - candidate.immediateEnergy;
  const expected = candidate.happiness.expected - laterSpend * candidate.assumptions.happinessPerEnergy;
  return { expected: Math.min(hi, Math.max(lower, expected)), bounds: [lower, hi] };
}

function stageOptions(result, lossRate, charge) {
  const covered = [], partial = [], numerical = [];
  let needsObservation = false;
  function add(bucket, index, mode, energy, happiness, mask, followup) {
    if (!charge(1, 160)) return false;
    const stressCount = STRESS_CASES.reduce((count, _, i) => count + Number(!!(mask & (1 << i))), 0);
    bucket.push({ candidate: index, mode, reservedEnergy: energy, happiness, mask, followup, stressCount });
    return true;
  }
  for (const [index, candidate] of result.candidates.entries()) {
    if (!charge(1)) break;
    if (candidate.precisionOpportunities?.length) needsObservation = true;
    const outcomes = candidate.scenarioOutcomes;
    const intersecting = outcomes?.reduce((mask, value, i) =>
      value === 'covered' || value === 'partial' ? mask | (1 << i) : mask, 0) ?? 0;
    const supported = candidate.conditionalEvidence ? hitMask(candidate.conditionalEvidence) : ALL_STRESSES;
    if (candidate.kind === 'numerical' && supported === ALL_STRESSES) {
      add(numerical, index, 'numerical', candidate.horizon, numericalHappiness(candidate, lossRate), ALL_STRESSES);
    } else if (outcomes?.every(outcome => outcome === 'covered')) {
      add(covered, index, 'covered', candidate.immediateEnergy, candidate.happiness, ALL_STRESSES);
    } else if (intersecting & supported) {
      // Range intersection is conditional evidence when decimals or future
      // happiness are uncertain. It carries no inferred hit probability.
      add(partial, index, 'partial', candidate.immediateEnergy, candidate.happiness, intersecting & supported);
    }
    for (const [followup, next] of (candidate.followups ?? []).entries()) {
      if (!add(covered, index, 'covered', next.coveredSequenceEnergy, next.happiness, ALL_STRESSES, followup)) break;
    }
  }
  const buckets = [covered, partial, numerical];
  for (const bucket of buckets) {
    if (!charge(bucket.length * Math.ceil(Math.log2(bucket.length + 1)))) break;
    bucket.sort((a, b) => b.stressCount - a.stressCount || a.reservedEnergy - b.reservedEnergy);
  }
  return { buckets, needsObservation };
}

// The screen must cover this snapshot's inputs and evaluation horizon.
// Each stat has one stage, so untrained stats retain their observed values.
// Happiness after training is a forecast. Stress identities are carried in
// the referenced local evidence without multiplying stage probabilities.
function evaluateAllocations({ screened, gyms, perks, happiness, energyBudget, available,
  allocationIndices, limits }) {
  const caps = ['maxWork', 'maxBytes', 'maxProfileWork', 'maxProfileBytes', 'maxPathsPerOrder'];
  if (!screened || screened.status !== 'complete' || !Array.isArray(gyms) || !perks ||
      !Number.isFinite(happiness) || happiness < 0 || happiness > 99999 ||
      !natural(energyBudget) || !natural(available) || !limits || caps.some(key => !natural(limits[key])) ||
      !limits.maxPathsPerOrder || (allocationIndices !== undefined && !Array.isArray(allocationIndices)))
    throw Error('Invalid allocation inputs');

  const allocations = [], localEvaluations = [];
  const count = allocationIndices?.length ?? screened.allocations.length;
  const coverage = { allocationCount: count, orderCount: 0, ordersAttempted: 0,
    localCalls: 0, cacheHits: 0, numericalCalls: 0, numericalTransitions: 0, localLimits: 0,
    skippedContinuations: 0, reservationExcludedContinuations: 0 };
  const cache = new Map(), schedules = new Map();
  let work = 0, estimatedBytes = 0, limit = null, orderRounds = 0;
  function charge(w, bytes = 0) {
    if (limit) return false;
    if (w > limits.maxWork - work || bytes > limits.maxBytes - estimatedBytes) {
      limit = w > limits.maxWork - work ? 'work' : 'memory';
      return false;
    }
    work += w;
    estimatedBytes += bytes;
    return true;
  }
  const done = () => ({ status: limit ? 'limit' :
    coverage.skippedContinuations || coverage.reservationExcludedContinuations || coverage.localLimits ? 'partial' : 'evaluated',
    limit, allocations, localEvaluations, stressCases: STRESS_CASES, coverage, work, estimatedBytes,
    requestedAllocationIndices: allocationIndices ?? null,
    unevaluatedAllocationCount: count - allocations.length });

  if (!charge(count * STATS.length + gyms.length * STATS.length, count * 512 + gyms.length * 96)) return done();
  const selected = new Set();
  for (let i = 0; i < count; i++) {
    const index = allocationIndices ? allocationIndices[i] : i;
    const allocation = screened.allocations[index];
    if (!natural(index) || !allocation || selected.has(index)) throw Error('Invalid allocation index');
    selected.add(index);
    const changed = [], unchanged = [], minimumByStat = {};
    for (const [position, stat] of STATS.entries()) {
      const current = screened.account.stats[stat];
      const group = screened.groups[stat][allocation.profiles[position]];
      if (group.profile.count69 === current.profile.count69 && group.profile.count420 === current.profile.count420) {
        unchanged.push({ stat, profile: current.profile, value: current.unchanged.value, immediateEnergy: 0 });
      } else {
        changed.push(stat);
        minimumByStat[stat] = group.minEnergy;
      }
    }
    const key = changed.join(',');
    if (!schedules.has(key)) {
      const orders = ordersOf(changed);
      if (!charge(orders.length * STATS.length, orders.length * 128)) break;
      schedules.set(key, orders);
    }
    const plannedOrders = schedules.get(key);
    orderRounds = Math.max(orderRounds, plannedOrders.length);
    coverage.orderCount += plannedOrders.length;
    allocations.push({ index, profiles: allocation.profiles, optimisticEnergyLowerBound: allocation.minEnergy,
      unchanged, minimumByStat, plannedOrders, orders: [] });
  }
  if (limit) return done();

  const maxLossRates = {};
  for (const stat of STATS) {
    const pool = actions(gyms, stat, false, energyBudget, 1);
    maxLossRates[stat] = pool.reduce((rate, { cost }) => Math.max(rate, Math.round(cost * 6 / 10) / cost), 0);
  }

  function local(entry, stat, path) {
    if (!charge(1)) return null;
    const groupIndex = entry.profiles[STATS.indexOf(stat)];
    const remaining = energyBudget - path.reservedEnergy;
    const rootAvailable = path.stages.length ? 0 : available;
    const { expected, bounds } = path.happiness;
    // All other model inputs are fixed during this evaluation. Completed
    // evidence on preferred grids can be looked up without repeating its
    // work. Limited and coarsened calls still depend on their original caps.
    const snapshot = [stat, groupIndex, expected, ...bounds, remaining, rootAvailable].join('|');
    const complete = localEvaluations[cache.get(snapshot)];
    if (complete) {
      coverage.cacheHits++;
      return complete;
    }
    const maxWork = Math.min(limits.maxProfileWork, limits.maxWork - work - 1);
    const maxBytes = Math.min(limits.maxProfileBytes, limits.maxBytes - estimatedBytes - 384);
    const key = [snapshot, maxWork, maxBytes].join('|');
    const cached = localEvaluations[cache.get(key)];
    if (cached) {
      coverage.cacheHits++;
      return cached;
    }
    if (!charge(1, 384)) return null;
    const current = screened.account.stats[stat];
    const group = screened.groups[stat][groupIndex];
    const result = evaluateProfile({ group, current, happiness: path.happiness, gyms, stat, perk: perks[stat],
      energyBudget: remaining, available: rootAvailable,
      limits: { maxWork, maxBytes } });
    charge(result.work, result.estimatedBytes);
    coverage.localCalls++;
    coverage.numericalCalls += result.numerical.length;
    coverage.numericalTransitions += result.numerical.reduce((sum, call) => sum + call.actualWork, 0);
    if (result.status === 'limit') coverage.localLimits++;
    const record = { id: localEvaluations.length, stat, groupIndex, energyBudget: remaining,
      available: rootAvailable, inputHappiness: path.happiness, result };
    localEvaluations.push(record);
    cache.set(key, record.id);
    if (result.status !== 'limit' && result.numerical.every(call =>
      call.step <= call.preferredStep && call.comparisonStatus !== 'limit'))
      cache.set(snapshot, record.id);
    Object.assign(record, stageOptions(result, maxLossRates[stat], charge));
    return record;
  }

  function orderEvidence(entry, order) {
    let frontier = [{ happiness: { expected: happiness, bounds: [happiness, happiness] },
      reservedEnergy: 0, fixedEnergy: 0, conditional: false, mask: ALL_STRESSES, stages: [] }];
    const paths = [];
    let skippedContinuations = 0, reservationExcludedContinuations = 0;
    let optimisticLaterEnergy = order.reduce((sum, stat) => sum + entry.minimumByStat[stat], 0);
    for (const stat of order) {
      optimisticLaterEnergy -= entry.minimumByStat[stat];
      const sources = [];
      for (const path of frontier) {
        const record = local(entry, stat, path);
        if (!record || limit) {
          paths.push({ ...path, status: 'unvisited-stage', nextStat: stat, localEvaluation: record?.id });
          continue;
        }
        const totalOptions = record.buckets.reduce((sum, bucket) => sum + bucket.length, 0);
        const restrict = totalOptions > 0 && (path.mask !== ALL_STRESSES || optimisticLaterEnergy > 0);
        if (restrict && !charge(totalOptions, totalOptions * 8)) {
          paths.push({ ...path, status: 'unvisited-stage', nextStat: stat, localEvaluation: record.id });
          continue;
        }
        let excluded = 0;
        const stageBudget = energyBudget - path.reservedEnergy - optimisticLaterEnergy;
        const buckets = restrict ? record.buckets.map(bucket => bucket.filter(option => {
          if (!(option.mask & path.mask)) return false;
          if (option.reservedEnergy <= stageBudget) return true;
          // A numerical option reserves its full horizon. This exclusion
          // describes the forecast's reservation, not eventual expenditure.
          excluded++;
          return false;
        })) : record.buckets;
        reservationExcludedContinuations += excluded;
        if (buckets.some(bucket => bucket.length)) {
          sources.push({ path, record, buckets, size: buckets.reduce((sum, bucket) => sum + bucket.length, 0) });
        } else {
          paths.push({ ...path, status: excluded ? 'reservation-blocked' : totalOptions ? 'scenario-conflict' :
            record.needsObservation ? 'precision-handoff' : 'unresolved',
            nextStat: stat, localEvaluation: record.id, ...(excluded ? { optimisticLaterEnergy } : {}) });
        }
      }

      // Interleave distinct evidence types and incoming paths before spending
      // more capacity on one. Within a type try broader stress coverage and
      // lower reserved energy first.
      const next = [];
      const total = sources.reduce((sum, source) => sum + source.size, 0);
      if (total) {
        for (let rank = 0; next.length < Math.min(total, limits.maxPathsPerOrder) && !limit; rank++) {
          for (const { path, record, buckets } of sources) {
            for (const bucket of buckets) {
              if (next.length === limits.maxPathsPerOrder || !charge(1)) break;
              const option = bucket[rank];
              if (!option || !charge(1, 416)) continue;
              const { candidate, mode, reservedEnergy, happiness: after, followup, mask } = option;
              const evidence = record.result.candidates[candidate];
              const stage = { stat, profileIndex: record.groupIndex, localEvaluation: record.id, candidate, followup,
                status: mode === 'covered' ? 'supported' : 'conditional', method: mode,
                happinessSource: path.stages.length ? 'projected' : 'observed',
                happinessAfterBasis: mode === 'numerical' ? 'solver-mean-spend' : 'fixed-actions',
                happinessBefore: path.happiness, happinessAfter: after, immediateEnergy: evidence.immediateEnergy,
                affordableNow: path.stages.length ? null : evidence.affordable,
                scenarios: stressNames(mask),
                reservedEnergy, conditionalModeledSpend: evidence.conditionalModeledSpend,
                recoveryExpenditure: null };
              next.push({ happiness: after, reservedEnergy: path.reservedEnergy + reservedEnergy,
                fixedEnergy: mode === 'numerical' || path.fixedEnergy === null ? null : path.fixedEnergy + reservedEnergy,
                conditional: path.conditional || mode !== 'covered', mask: path.mask & mask, stages: [...path.stages, stage] });
            }
          }
        }
        if (limit) {
          for (const { path, record } of sources)
            paths.push({ ...path, status: 'unvisited-stage', nextStat: stat, localEvaluation: record.id });
        }
        skippedContinuations += total - next.length;
      }
      frontier = next;
      if (!frontier.length || limit) break;
    }
    for (const path of frontier) {
      const nextStat = order[path.stages.length];
      paths.push({ ...path, status: nextStat ? 'unvisited-stage' : path.conditional ? 'conditional' : 'supported', nextStat });
    }
    coverage.skippedContinuations += skippedContinuations;
    coverage.reservationExcludedContinuations += reservationExcludedContinuations;
    return { order, paths: paths.map(({ mask, ...path }) => ({ ...path, scenarios: stressNames(mask) })),
      skippedContinuations, reservationExcludedContinuations, status: limit ? 'limit' : 'evaluated' };
  }

  // First compare one order per allocation, then revisit the remaining orders.
  // This limits how much a single assignment can consume before others begin.
  for (let round = 0; round < orderRounds && !limit; round++) {
    for (const entry of allocations) {
      if (round >= entry.plannedOrders.length) continue;
      if (!charge(1, 416)) break;
      const order = entry.plannedOrders[round];
      entry.orders.push(orderEvidence(entry, order));
      coverage.ordersAttempted++;
      if (limit) break;
    }
  }
  return done();
}

module.exports = { evaluateAllocations };
