'use strict';

const { inspectAccount } = require('./nice-targets');
const { screen } = require('./nice-screen');
const { evaluateAllocations } = require('./nice-allocation');
const { STRESS_CASES, prepareRecoveryScreen } = require('./nice-solver');

const STATS = ['strength', 'speed', 'defense', 'dexterity'];
const natural = value => Number.isSafeInteger(value) && value >= 0;
const profileKey = profile => [profile.count69, profile.count420].join(',');
const sameInterval = (a, b) => a && b && a[0] === b[0] && a[1] === b[1];

function profilesFor(screened, allocation) {
  return STATS.map((stat, i) => profileKey(screened.groups[stat][allocation.profiles[i]].profile));
}

function prerequisites(account, gyms, perks) {
  return JSON.stringify([STATS.map(stat => [account.stats[stat].protected, perks[stat]]),
    gyms.filter(gym => gym?.available === true).map(gym =>
      [gym.id ?? gym.name ?? null, gym.energy, STATS.map(stat => gym.dots?.[stat])])]);
}

// One candidate per unseen stat/profile contribution before revisiting the
// remainder. Screen energy guides enumeration only.
function allocationOrder(screened, retained) {
  const ordered = screened.allocations.map((allocation, index) => ({ index, lower: allocation.minEnergy,
    profiles: profilesFor(screened, allocation) })).sort((a, b) => a.lower - b.lower);
  const seen = new Set(), diverse = [], rest = [];
  for (const entry of ordered) {
    const keys = entry.profiles.map((profile, i) => i + ':' + profile);
    const matches = retained && entry.profiles.every((profile, i) => profile === retained.profiles[i]);
    if (matches) diverse.unshift(entry.index);
    else if (keys.some(key => !seen.has(key))) diverse.push(entry.index);
    else rest.push(entry.index);
    keys.forEach(key => seen.add(key));
  }
  return diverse.concat(rest);
}

function fullNumerical(candidate) {
  return candidate.conditionalEvidence?.length === STRESS_CASES.length &&
    candidate.conditionalEvidence.every(stress => stress.p >= 1 - 1e-10);
}

function candidatesFor(evidence, screened, reserve) {
  const choices = [], handoffs = [];
  for (const assignment of evidence.allocations) {
    const firstOnly = new Set();
    const profiles = profilesFor(screened, assignment);
    for (const order of assignment.orders) {
      for (const path of order.paths) {
        if (!reserve(1, 0)) return { choices, handoffs };
        const first = path.stages[0];
        const local = evidence.localEvaluations[first?.localEvaluation ?? path.localEvaluation];
        if (!local) continue;
        const common = { profiles, order: order.order, stat: local.stat, allocationIndex: assignment.index,
          optimisticEnergyLowerBound: assignment.optimisticEnergyLowerBound, searchStatus: local.result.status };
        if (first) {
          const candidate = local.result.candidates[first.candidate];
          const complete = path.status === 'supported' || path.status === 'conditional';
          const numericalStages = path.stages.filter(stage => stage.method === 'numerical');
          const full = complete && path.stages.every(stage => stage.method === 'covered' ||
            (stage.method === 'numerical' && fullNumerical(
              evidence.localEvaluations[stage.localEvaluation].result.candidates[stage.candidate])));
          // Solver spend is useful for comparisons only for whole forecasts
          // with modeled full completion, and remains conditional.
          const spend = complete && numericalStages.every(stage => fullNumerical(
            evidence.localEvaluations[stage.localEvaluation].result.candidates[stage.candidate]))
            ? path.stages.reduce((sum, stage) =>
              sum + (stage.conditionalModeledSpend ?? stage.reservedEnergy), 0) : null;
          if ((complete || first.method !== 'partial') && reserve(1, 384)) choices.push({ ...common, candidate, path, first, complete, full, spend,
            tier: full ? 0 : complete && candidate.kind === 'numerical' ? 1 :
              complete && first.method === 'covered' ? 1 : complete ? 3 : 4 });
        } else {
          if (reserve(1, 192)) handoffs.push({ ...common, status: path.status, coverage: local.result.coverage,
            limit: local.result.limit });
        }
        // Later stages need a new observation before they can supply a root
        // action. Only root bulk prefixes can be considered here.
        if (first && first.stat !== order.order[0]) continue;
        if (firstOnly.has(local)) continue;
        firstOnly.add(local);
        for (const candidate of local.result.candidates) {
          if (!reserve(1, 0)) return { choices, handoffs };
          for (const opportunity of candidate.precisionOpportunities ?? []) {
            if (!reserve(1, 0)) return { choices, handoffs };
            if (!opportunity.keptBelowTargets || !opportunity.targetIntersections.every(
              target => sameInterval(target, opportunity.targetIntersections[0]))) continue;
            if (!reserve(1, 320)) return { choices, handoffs };
            choices.push({ ...common, candidate, opportunity, complete: false, full: false, spend: null, tier: 2 });
          }
        }
      }
    }
  }
  return { choices, handoffs };
}

function compare(a, b) {
  if (a.tier !== b.tier) return a.tier - b.tier;
  const energy = choice => choice.spend ?? choice.path?.reservedEnergy ??
    choice.candidate.immediateEnergy + choice.opportunity.immediateEnergy;
  if (a.full && b.full) {
    // Both paths account for completion under the model. A probability of
    // hitting on their first action does not measure recovery exposure for
    // a covered sequence. Prefer fixed expenditure when the costs tie.
    return energy(a) - energy(b) ||
      Number(b.path.status === 'supported') - Number(a.path.status === 'supported') ||
      a.candidate.immediateEnergy - b.candidate.immediateEnergy;
  }
  const coverage = choice => choice.path?.scenarios?.length ?? STRESS_CASES.length;
  if (coverage(a) !== coverage(b)) return coverage(b) - coverage(a);
  const excluded = choice => choice.candidate.scenarioOutcomes?.filter(
    status => status === 'passed' || status === 'skipped-next-train').length ?? 0;
  if (excluded(a) !== excluded(b)) return excluded(a) - excluded(b);
  // A demonstrated adaptive finish is stronger than intersection alone.
  // Use scenario-wise dominance when both root alternatives quantify hits.
  const am = a.candidate.conditionalEvidence, bm = b.candidate.conditionalEvidence;
  if (a.stat === b.stat && am?.length === STRESS_CASES.length && bm?.length === STRESS_CASES.length) {
    const dominates = (x, y) => x.every(m => m.p >= y.find(n => n.scenario === m.scenario).p) &&
      x.some(m => m.p > y.find(n => n.scenario === m.scenario).p);
    if (dominates(am, bm)) return -1;
    if (dominates(bm, am)) return 1;
  }
  return energy(a) - energy(b) || a.candidate.immediateEnergy - b.candidate.immediateEnergy;
}

function pick(choices) {
  return choices.reduce((best, candidate) => !best || compare(candidate, best) < 0 ? candidate : best, null);
}

function recoveryEvidence(choice, screened, gyms, perks, happiness) {
  const { candidate, stat, opportunity } = choice;
  if (choice.first?.method === 'covered') return { status: 'covered-in-model', recoveryCost: null };
  const position = STATS.indexOf(stat);
  const group = screened.groups[stat][screened.allocations[choice.allocationIndex].profiles[position]];
  const target = opportunity?.targetIntersections[0] ?? null;
  const bounds = target ? STRESS_CASES.map((stress, i) => {
    const project = prepareRecoveryScreen({ happiness: [0, happiness], gyms, stat, perk: perks[stat],
      currentTarget: target, laterTargets: [], maxIntervals: 1, maxGyms: gyms.length, ...stress });
    const [lo, hi] = candidate.scenarios[i].range;
    return { scenario: stress.name, lowLanding: project(lo), highLanding: project(hi) };
  }) : [];
  return { status: opportunity ? 'observed-precision-required-after-batch' :
    candidate.kind === 'numerical' ? 'conditional-continuation' : 'unresolved-on-miss',
    recoveryCost: null, continuation: candidate.continuation ?? [],
    optimisticAllocationLowerBound: choice.optimisticEnergyLowerBound,
    // The witness supports reaching a planning window. Individual landings
    // still require a fresh observation and a reachable finish.
    target, bounds,
    modeledExposure: candidate.conditionalEvidence ?? null,
    outOfGrid: candidate.outsideProbability ?? null,
    sameProfileAlternatives: group.candidates.length };
}

// One evaluation against fresh observed inputs. An optional completed screen
// can constrain the equivalent target union for standalone policy comparisons.
function recommendNice({ stats, gyms, perks, happiness, energyBudget, available, limits,
  previousPlan, recalculate = false, activeGym, screened }) {
  const account = inspectAccount(stats);
  if (account.qualification === 'detected') return { status: 'qualified', account };
  if (account.qualification === 'unknown') return { status: 'unknown-observation', account };
  if (!Array.isArray(gyms) || !perks || !natural(available) || !natural(energyBudget) ||
      !Number.isFinite(happiness) || happiness < 0 || happiness > 99999 ||
      !limits?.screen || !limits?.allocation || !natural(limits.batchSize) || !limits.batchSize)
    throw Error('Invalid recommendation inputs');
  const signature = prerequisites(account, gyms, perks);
  const passed = previousPlan?.target && account.stats[previousPlan.stat] &&
    Number(account.stats[previousPlan.stat].integer) >= previousPlan.target[1] &&
    profileKey(account.stats[previousPlan.stat].profile) !== previousPlan.profiles[STATS.indexOf(previousPlan.stat)];
  const retained = !recalculate && !passed && previousPlan?.signature === signature ? previousPlan : null;
  const search = screened ?? screen({ stats, gyms, perks, happyUpper: happiness, horizon: energyBudget,
    bias: .003, spread: 2, limits: limits.screen });
  if (screened && STATS.some(stat => JSON.stringify(screened.account.stats[stat]) !== JSON.stringify(account.stats[stat])))
    throw Error('Screen does not match the observed stats');
  if (search.status !== 'complete') return { status: search.status === 'limit' ? 'search-limit' : 'unknown-prerequisite',
    account, search: { status: search.status, reason: search.reason } };
  const count = search.allocations.length;
  let work = 0, bytes = 0, evaluated = 0, exhausted = false, limitedPasses = 0, offset = 0, prunedByCoveredEnergy = 0;
  function reserve(nextWork, nextBytes) {
    if (nextWork > limits.allocation.maxWork - work || nextBytes > limits.allocation.maxBytes - bytes) {
      exhausted = true;
      return false;
    }
    work += nextWork;
    bytes += nextBytes;
    return true;
  }
  if (!reserve(count * (STATS.length + Math.ceil(Math.log2(count + 1))), count * 256))
    return { status: 'search-limit', account, plan: retained, search: { allocationCount: count, evaluated, exhausted } };
  const indices = allocationOrder(search, retained);
  const passes = [], choices = [], handoffs = [];
  while (offset < indices.length) {
    if (work >= limits.allocation.maxWork || bytes >= limits.allocation.maxBytes) {
      exhausted = true;
      break;
    }
    const selected = indices.slice(offset, offset + (retained && offset === 0 &&
      profilesFor(search, search.allocations[indices[0]]).every((p, i) => p === retained.profiles[i]) ? 1 : limits.batchSize));
    const pass = evaluateAllocations({ screened: search, gyms, perks, happiness, energyBudget, available,
      allocationIndices: selected, limits: { ...limits.allocation,
        maxBytes: Math.floor((limits.allocation.maxBytes - bytes) * 7 / 8),
        maxWork: Math.floor((limits.allocation.maxWork - work) * 7 / 8) } });
    passes.push(pass);
    work += pass.work;
    bytes += pass.estimatedBytes;
    evaluated += pass.allocations.filter(a => a.orders.some(order => order.status === 'evaluated')).length;
    if (pass.status === 'limit') limitedPasses++;
    const found = candidatesFor(pass, search, reserve);
    choices.push(...found.choices);
    handoffs.push(...found.handoffs);
    offset += selected.length;
    const best = pick(choices);
    if (exhausted || (offset === 1 && retained && best?.complete &&
        best.profiles.every((p, i) => p === retained.profiles[i]) && (!retained.complete || best.tier <= retained.tier))) break;
    // Only a fixed, covered path supplies a ceiling for this comparison.
    // A numerical path's conditional spend or horizon cannot rule out cheaper
    // alternatives. Consider every remaining bound, including ties.
    if (best?.path?.status === 'supported') {
      let canCompete = false;
      for (let i = offset; i < indices.length; i++) {
        if (!reserve(1, 0)) break;
        if (search.allocations[indices[i]].minEnergy <= best.path.fixedEnergy) {
          canCompete = true;
          break;
        }
      }
      if (!canCompete) {
        if (!exhausted) prunedByCoveredEnergy = indices.length - offset;
        break;
      }
    }
  }
  const incumbent = retained && pick(choices.filter(c => c.profiles.every((p, i) => p === retained.profiles[i]) &&
    (!retained.complete || c.complete && c.tier <= retained.tier)));
  const selected = incumbent || pick(choices);
  const searchEvidence = { screenWork: search.work, screenBytes: search.estimatedBytes, work, estimatedBytes: bytes,
    energyBudget, allocationCount: indices.length, evaluated, unvisitedAllocations: indices.length - offset,
    prunedByCoveredEnergy,
    exhausted: exhausted || limitedPasses > 0, limitedPasses,
    boundedComposition: passes.some(pass => pass.status === 'partial' || pass.status === 'limit'), passes };
  if (!selected) {
    const precision = handoffs.find(item => account.stats[item.stat].unchanged.value.kind === 'coarse' &&
      item.coverage.numericalStatus === 'precise-observation-needed');
    return { status: precision ? 'precision-required' : searchEvidence.exhausted ? 'search-limit' : 'unresolved',
      account, precision: precision ?? null, handoffs, search: searchEvidence,
      reason: !indices.length ? 'no-allocation-within-screen-horizon' : 'no-supported-next-action',
      plan: searchEvidence.exhausted || precision && retained &&
        precision.profiles.every((p, i) => p === retained.profiles[i]) ? retained : null };
  }
  const { candidate, stat } = selected;
  const precisionNeeded = selected.first?.method === 'partial' &&
    account.stats[stat].unchanged.value.kind === 'coarse';
  const affordable = candidate.immediateEnergy <= available;
  const recovery = recoveryEvidence(selected, search, gyms, perks, happiness);
  const plan = { profiles: selected.profiles, signature, tier: selected.tier, complete: selected.complete,
    order: selected.order, stat, target: recovery.target ?? (incumbent && retained.stat === stat ? retained.target : null) };
  if (precisionNeeded) return { status: 'precision-required', account, plan,
    precision: { stat, supportingEvidence: selected }, search: searchEvidence };
  return { status: affordable ? 'candidate' : 'insufficient-energy', account,
    plan,
    allocationStatus: incumbent ? 'retained' : previousPlan ? 'reassessed' : 'selected',
    recommendation: { stat, action: candidate.action, affordable,
      gymMatches: activeGym === undefined ? null : activeGym === candidate.action.gym ||
        (candidate.action.gym.id !== undefined && activeGym === candidate.action.gym.id),
      executionStatus: 'requires-live-validation', supportingEvidence: selected, recovery,
      immediateEnergy: candidate.immediateEnergy, conditionalModeledSpend: selected.spend,
      localConditionalModeledSpend: candidate.conditionalModeledSpend,
      precisionAfterBatch: !!selected.opportunity },
    search: searchEvidence };
}

module.exports = { recommendNice };
