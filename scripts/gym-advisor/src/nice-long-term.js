'use strict';

// Standalone research prototype. Estimates are conditional, not actionable guarantees.
const { inspectAccount, digitProfile, MAX_TRAINING_STAT } = require('./nice-targets');
const solver = require('./nice-solver');
const NAMES = ['strength', 'speed', 'defense', 'dexterity'];

// Counters are intentionally separate: their units are different and cannot
// be added as if they were measured CPU time. Share one ledger for a planning
// generation, including each precision handoff. Local bytes are cumulative
// engine estimates; actual heap and target-layer memory are not measured.
function createPlanningBudget(limits) {
  const keys = ['targetWork','estimatorWork','assignments','transitionWork','localWork','localBytes','handoffs'];
  if (!limits || keys.some(k => !Number.isSafeInteger(limits[k]) || limits[k] < 0)) throw Error('Invalid planning budget');
  const remaining = { ...limits }, used = Object.fromEntries(keys.map(k => [k, 0]));
  return {
    available: key => remaining[key],
    charge(key, amount) {
      if (!keys.includes(key) || !Number.isSafeInteger(amount) || amount < 0 || amount > remaining[key]) return false;
      remaining[key] -= amount; used[key] += amount; return true;
    },
    snapshot: () => ({ remaining: { ...remaining }, used: { ...used } })
  };
}

// Digit DP finds the first integer meeting a requested minimum profile without
// enumerating the intervening integers. Counts are saturated at the requested minima.
function nextPattern(lower, min69, min420, budget) {
  if (!Number.isSafeInteger(lower) || lower < 0 || !Number.isInteger(min69) || !Number.isInteger(min420) ||
      min69 < 0 || min420 < 0 || !budget || !Number.isSafeInteger(budget.remaining) || budget.remaining < 0) throw Error('Invalid target request');
  const ceiling = String(MAX_TRAINING_STAT - 1);
  for (let length = String(lower).length; length <= ceiling.length; length++) {
    const low = length === String(lower).length ? String(lower) : '1' + '0'.repeat(length - 1);
    const high = length === ceiling.length ? ceiling : '9'.repeat(length);
    const memo = new Set();
    function search(pos, prev, a, b, lowTight, highTight) {
      if (--budget.remaining < 0) return null;
      if (pos === length) return a >= min69 && b >= min420 ? '' : null;
      if (a + Math.ceil((length - pos) / 2) < min69 || b + Math.ceil((length - pos + 1) / 3) < min420) return null;
      const key = [pos, prev, a, b, lowTight, highTight].join(':');
      if (memo.has(key)) return null;
      const lo = Math.max(pos === 0 && length > 1 ? 1 : 0, lowTight ? Number(low[pos]) : 0);
      const hi = highTight ? Number(high[pos]) : 9;
      for (let digit = lo; digit <= hi; digit++) {
        const token = prev + digit;
        const aa = Math.min(min69, a + (token.endsWith('69') ? 1 : 0));
        const bb = Math.min(min420, b + (token.endsWith('420') ? 1 : 0));
        const suffix = search(pos + 1, token.slice(-2), aa, bb, lowTight && digit === lo && digit === Number(low[pos]), highTight && digit === Number(high[pos]));
        if (suffix !== null) return String(digit) + suffix;
        if (budget.remaining < 0) return null;
      }
      memo.add(key); return null;
    }
    const value = search(0, '', 0, 0, true, true);
    if (value !== null) return Number(value);
    if (budget.remaining < 0) return null;
  }
  return null;
}

function generateTargets(lower, budget) {
  const found = new Map();
  for (let a = 0; a <= 5; a++) for (let b = 0; b <= 5 - a; b++) {
    if (!a && !b) continue;
    let cursor = lower;
    for (let i = 0; i < 2; i++) {
      const n = nextPattern(cursor, a, b, budget);
      if (n === null) break;
      const p = digitProfile(String(n));
      // A ten-integer block is cheap to verify exactly and preserves width
      // where a fixed prefix has the same full digit profile for every suffix.
      let upper = n + 1;
      const end = Math.min(MAX_TRAINING_STAT, Math.floor(n / 10) * 10 + 10);
      while (upper < end && budget.remaining > 0) {
        budget.remaining--;
        const q = digitProfile(String(upper));
        if (q.count69 !== p.count69 || q.count420 !== p.count420) break;
        upper++;
      }
      found.set(n, { lower: n, upper, ...p });
      // Appending a free decimal digit yields a wider, later interval when
      // all ten values have the same complete digit profile.
      const wide = n * 10;
      if (wide >= lower && wide + 10 <= MAX_TRAINING_STAT && budget.remaining >= 10) {
        let same = true;
        for (let j = 0; j < 10; j++) {
          budget.remaining--;
          const q = digitProfile(String(wide + j));
          if (q.count69 !== p.count69 || q.count420 !== p.count420) same = false;
        }
        if (same) found.set(wide, { lower: wide, upper: wide + 10, ...p });
      }
      cursor = upper;
    }
    if (budget.remaining < 0) return { status: 'limit', targets: [...found.values()] };
  }
  return { status: 'selective', targets: [...found.values()].sort((a,b) => a.lower - b.lower) };
}

// Repeated sessions restart at the supplied restored happiness; within each
// session the mean happiness loss is approximated at its midpoint. This is a
// conditional ranking estimate, not a path or a bound on actual expenditure.
function estimateEnergy({ start, target, gym, stat, perk, happiness, restoredHappiness, sessionEnergy, maxSessions, maxWork = Number.MAX_SAFE_INTEGER }) {
  if (![start,target,happiness,restoredHappiness,sessionEnergy,maxSessions].every(Number.isFinite) ||
      start < 0 || target < start || target > MAX_TRAINING_STAT || happiness < 0 || happiness > 99999 || restoredHappiness < 0 || restoredHappiness > 99999 ||
      !Number.isSafeInteger(sessionEnergy) || sessionEnergy <= 0 || !Number.isSafeInteger(maxSessions) || maxSessions <= 0 ||
      !Number.isSafeInteger(gym?.energy) || gym.energy <= 0 || !Number.isSafeInteger(maxWork) || maxWork < 0) throw Error('Invalid estimation inputs');
  const trains = Math.floor(sessionEnergy / gym.energy);
  if (!trains) return { status: 'unavailable', energy: null, sessions: 0, work: 0 };
  if (start >= target) return { status: 'estimated', energy: 0, sessions: 0, landing: start, work: 0 };
  let work = 0;
  const exhausted = {};
  const charge = () => { if (work >= maxWork) throw exhausted; work++; };
  function coefficients(initialHappy) {
    const happy = Math.max(0, initialHappy - trains * solver.happyLoss(gym.energy) / 2);
    charge(); const g0 = solver.gain(0, happy, gym, stat, perk);
    charge(); const g1 = solver.gain(1, happy, gym, stat, perk);
    return g0 && g1 ? { q: 1 + g1.mean - g0.mean, b: g0.mean } : null;
  }
  function advance(x, coeff, n) {
    charge();
    const delta = coeff.q - 1;
    return delta === 0 ? x + n * coeff.b : x * Math.exp(n * Math.log1p(delta)) + coeff.b * Math.expm1(n * Math.log1p(delta)) / delta;
  }
  function partial(x, coeff) {
    let lo = 1, hi = trains;
    while (lo < hi) { const mid = Math.floor((lo + hi) / 2); if (advance(x, coeff, mid) >= target) hi = mid; else lo = mid + 1; }
    return { count: lo, landing: advance(x, coeff, lo) };
  }
  try {
  const first = coefficients(happiness), restored = coefficients(restoredHappiness);
  if (!first || !restored) return { status: 'unavailable', energy: null, sessions: 0, work };
  const afterFirst = advance(start, first, trains);
  if (afterFirst >= target) { const end = partial(start, first); return { status: 'estimated', energy: end.count * gym.energy, sessions: 1, landing: end.landing, beforeLanding: advance(start, first, end.count - 1), work }; }
  if (maxSessions === 1) return { status: 'limit', energy: null, sessions: 1, work };
  // Every restored session uses the same affine train recurrence, so complete
  // sessions compose into one affine recurrence. Search session count in log time.
  const sessionQ = Math.exp(trains * Math.log1p(restored.q - 1));
  const sessionB = advance(0, restored, trains);
  const sessionCoeff = { q: sessionQ, b: sessionB };
  if (advance(afterFirst, sessionCoeff, maxSessions - 1) < target)
    return { status: 'limit', energy: null, sessions: maxSessions, work };
  let lo = 1, hi = maxSessions - 1;
  while (lo < hi) { const mid = Math.floor((lo + hi) / 2); if (advance(afterFirst, sessionCoeff, mid) >= target) hi = mid; else lo = mid + 1; }
  const before = advance(afterFirst, sessionCoeff, lo - 1), end = partial(before, restored);
  return { status: 'estimated', energy: (trains * lo + end.count) * gym.energy, sessions: lo + 1, landing: end.landing, beforeLanding: advance(before, restored, end.count - 1), work };
  } catch (error) {
    if (error !== exhausted) throw error;
    return { status: 'limit', reason: 'work', energy: null, sessions: null, work };
  }
}

module.exports = { nextPattern, generateTargets, estimateEnergy };

// Recovery-screen availability is a conditional ranking category, not a
// modeled completion guarantee or a fixed recovery-cost penalty.
function compareAssignments(a, b) {
  return a.unresolvedRecovery - b.unresolvedRecovery || a.estimatedEnergy - b.estimatedEnergy || a.uncertainTargets - b.uncertainTargets;
}

// A selective exploratory assignment; it never claims global optimality.
function selectLongTerm({ stats, gyms, perks, happiness, restoredHappiness, sessionEnergy, limits, previousPlan, budgetLedger }) {
  const account = inspectAccount(stats);
  if (account.qualification === 'unknown') return { status: 'unknown', account };
  if (account.qualification === 'detected') return { status: 'qualified', account };
  if (!limits || !Number.isSafeInteger(limits.targetWork) || !Number.isSafeInteger(limits.maxSessions) ||
      !Number.isSafeInteger(limits.maxAssignments) || !Number.isSafeInteger(limits.perStat) ||
      Math.min(limits.targetWork, limits.maxSessions, limits.maxAssignments, limits.perStat) < 1) throw Error('Invalid limits');
  if (budgetLedger) {
    limits = { ...limits, targetWork: Math.min(limits.targetWork, budgetLedger.available('targetWork')),
      maxSessions: Math.min(limits.maxSessions, budgetLedger.available('estimatorWork')),
      maxAssignments: Math.min(limits.maxAssignments, budgetLedger.available('assignments')) };
    if (!limits.targetWork || !limits.maxSessions || !limits.maxAssignments)
      return { status: 'limit', reason: 'planning-budget', account, budget: budgetLedger.snapshot() };
  }
  const budget = { remaining: limits.targetWork }, groups = {}, gymByStat = {}, sessionWork = { remaining: limits.maxSessions };
  let exhausted = false, prunedCandidates = 0, rejectedFirstTrain = 0;
  for (const stat of NAMES) {
    const state = account.stats[stat], integer = Number(state.integer);
    groups[stat] = [{ unchanged: true, lower: integer, upper: integer + 1, ...state.profile, energy: 0 }];
    const gym = (gyms || []).filter(g => g?.available === true && Number.isSafeInteger(g.energy) && g.energy > 0 && g.energy <= sessionEnergy && Number.isFinite(g.dots?.[stat]) && g.dots[stat] > 0)
      .sort((a,b) => b.dots[stat] - a.dots[stat])[0];
    gymByStat[stat] = gym;
    if (state.protected || integer >= MAX_TRAINING_STAT || !gym || !(perks?.[stat] > 0)) continue;
    const generated = generateTargets(integer + 1, budget);
    if (generated.status === 'limit') exhausted = true;
    const options = [];
    const candidates = [...generated.targets];
    const old = previousPlan?.targets?.[stat];
    if (old && !old.unchanged && Number.isSafeInteger(old.lower) && Number.isSafeInteger(old.upper) &&
        old.lower >= integer && old.upper > old.lower && old.upper <= MAX_TRAINING_STAT &&
        !candidates.some(t => t.lower === old.lower && t.upper === old.upper)) {
      const profile = digitProfile(String(old.lower));
      if (old.upper - old.lower <= 10 && Array.from({length: old.upper - old.lower}, (_, i) => digitProfile(String(old.lower + i)))
          .every(p => p.count69 === profile.count69 && p.count420 === profile.count420))
        candidates.push({ lower: old.lower, upper: old.upper, ...profile });
    }
    const eligible = (gyms || []).filter(g => g?.available === true && Number.isSafeInteger(g.energy) && g.energy > 0 && g.energy <= sessionEnergy && g.dots?.[stat] > 0);
    for (const target of candidates) {
      const screenCost = eligible.length * solver.STRESS_CASES.length;
      if (budget.remaining < screenCost) { exhausted = true; break; }
      budget.remaining -= screenCost;
      const first = eligible.flatMap(g => solver.STRESS_CASES.map(stress => solver.oneTrainEnvelope([integer, integer + 1], happiness, { gym:g }, stat, perks[stat], stress)));
      if (first.length && first.every(range => range && range[0] >= target.upper)) { rejectedFirstTrain++; continue; }
      if (sessionWork.remaining <= 0) { exhausted = true; break; }
      const estimate = estimateEnergy({ start: integer, target: target.lower, gym, stat, perk: perks[stat], happiness,
        restoredHappiness, sessionEnergy, maxSessions: Math.floor(Number.MAX_SAFE_INTEGER / sessionEnergy), maxWork: sessionWork.remaining });
      sessionWork.remaining -= estimate.work;
      if (sessionWork.remaining < 0) { sessionWork.remaining = 0; exhausted = true; break; }
      if (estimate.status === 'estimated') {
        const inside = estimate.landing >= target.lower && estimate.landing < target.upper;
        let recoveryStatus = inside ? 'nominal-inside' : 'unresolved', recoveryLowerBound = null;
        if (!inside && estimate.landing <= MAX_TRAINING_STAT) {
          const later = candidates.filter(t => t.lower >= target.upper && t.count69 === target.count69 && t.count420 === target.count420)
            .slice(0, 7).map(t => [t.lower, t.upper]);
          const recoveryCost = eligible.length + later.length + 1;
          if (budget.remaining < recoveryCost) { exhausted = true; break; }
          budget.remaining -= recoveryCost;
          const screen = solver.prepareRecoveryScreen({ happiness: [0, Math.max(happiness, restoredHappiness)], gyms: eligible,
            stat, perk: perks[stat], currentTarget: [target.lower, target.upper], laterTargets: later,
            maxIntervals: 8, maxGyms: eligible.length, bias: -.003, spread: 2 });
          const evidence = screen(estimate.landing);
          recoveryLowerBound = evidence.minimumEnergyLowerBound;
          if (recoveryLowerBound !== null) recoveryStatus = 'later-target-bound';
        }
        options.push({ ...target, energy: estimate.energy, gymId: gym.id, landing: estimate.landing,
          landingStatus: inside ? 'nominal-inside' : 'uncertain-crossing', recoveryStatus, recoveryLowerBound });
      }
      else if (estimate.status === 'limit') exhausted = true;
    }
    // Recovery categories are conditional screening evidence, not success probabilities.
    options.sort((a,b) => (a.recoveryStatus === 'unresolved' ? 1 : 0) - (b.recoveryStatus === 'unresolved' ? 1 : 0) || a.energy - b.energy || b.upper - b.lower - (a.upper - a.lower));
    const diverse = [], seen = new Set();
    for (const option of options) { const key = option.count69 + ',' + option.count420; if (!seen.has(key)) { seen.add(key); diverse.push(option); } }
    for (const option of options) if (!diverse.includes(option)) diverse.push(option);
    const selected = diverse.slice(0, limits.perStat);
    const prior = old && options.find(o => o.lower === old.lower && o.upper === old.upper);
    if (prior && !selected.includes(prior)) selected.push(prior);
    prunedCandidates += Math.max(0, options.length - selected.length);
    groups[stat].push(...selected);
  }
  let visits = 0, best, retained;
  // Retain two best assignments that leave every existing match untouched.
  // This uses the same bounded traversal as ordinary selection.
  const safeAlternatives = [];
  const sameAssignment = (a, b) => NAMES.every(name => a.targets[name].lower === b.targets[name].lower &&
    a.targets[name].upper === b.targets[name].upper);
  function considerAlternative(candidate) {
    if (!NAMES.every(name => {
      const profile = account.stats[name].profile;
      return !(profile.count69 || profile.count420) || candidate.targets[name].unchanged;
    })) return;
    if (safeAlternatives.some(other => sameAssignment(other, candidate))) return;
    safeAlternatives.push(candidate);
    safeAlternatives.sort(compareAssignments);
    if (safeAlternatives.length > 2) safeAlternatives.pop();
  }
  // Revalidate the prior assignment directly; it must not depend on its
  // position in the newly truncated candidate list or traversal budget.
  if (previousPlan?.targets) {
    const priorTargets = {};
    for (const name of NAMES) {
      const previous = previousPlan.targets[name], current = account.stats[name];
      const integer = Number(current.integer);
      // A witnessed landing anywhere in the intended interval completes that
      // target; the unchanged current value represents it in the new plan.
      const completed = previous && !previous.unchanged && Number.isSafeInteger(integer) &&
        Number.isSafeInteger(previous.lower) && Number.isSafeInteger(previous.upper) && previous.upper > previous.lower &&
        integer >= previous.lower && integer < previous.upper &&
        previous.count69 === current.profile.count69 && previous.count420 === current.profile.count420;
      const match = completed ? groups[name][0] : groups[name].find(candidate => previous &&
        candidate.lower === previous.lower && candidate.upper === previous.upper);
      if (!match) break;
      priorTargets[name] = match;
    }
    if (NAMES.every(name => priorTargets[name])) {
      const all = Object.values(priorTargets), a = all.reduce((n,t) => n + t.count69, 0), b = all.reduce((n,t) => n + t.count420, 0);
      if (a && b && a + b >= 5) retained = { targets: priorTargets, estimatedEnergy: all.reduce((n,t) => n + t.energy, 0),
        uncertainTargets: all.filter(t => t.landingStatus === 'uncertain-crossing').length,
        unresolvedRecovery: all.filter(t => t.recoveryStatus === 'unresolved').length };
    }
  }
  function visit(index, chosen, count69, count420, energy) {
    if (visits >= limits.maxAssignments) { exhausted = true; return; }
    if (index === NAMES.length) {
      visits++;
      if (count69 && count420 && count69 + count420 >= 5) {
        const candidate = { targets: { ...chosen }, estimatedEnergy: energy };
        candidate.uncertainTargets = Object.values(candidate.targets).filter(t => t.landingStatus === 'uncertain-crossing').length;
        candidate.unresolvedRecovery = Object.values(candidate.targets).filter(t => t.recoveryStatus === 'unresolved').length;
        if (!best || compareAssignments(candidate, best) < 0) best = candidate;
        considerAlternative(candidate);
        if (previousPlan && NAMES.every(n => previousPlan.targets?.[n]?.lower === chosen[n].lower)) retained = candidate;
      }
      return;
    }
    const name = NAMES[index];
    for (let i = 0; i < groups[name].length; i++) {
      const candidate = groups[name][i];
      chosen[name] = candidate;
      visit(index + 1, chosen, count69 + candidate.count69, count420 + candidate.count420, energy + candidate.energy);
      if (visits >= limits.maxAssignments) { if (i + 1 < groups[name].length) exhausted = true; break; }
    }
  }
  visit(0, {}, 0, 0, 0);
  const selectedPlan = retained || best || null;
  const assemble = chosenPlan => chosenPlan && { ...chosenPlan, targets: Object.fromEntries(NAMES.map(name => {
    const selected = chosenPlan.targets[name];
    const alternatives = groups[name].filter(candidate => !candidate.unchanged && candidate !== selected);
    const same = alternatives.filter(candidate => candidate.count69 === selected.count69 && candidate.count420 === selected.count420);
    const recovery = new Map();
    for (const candidate of alternatives) {
      if (candidate.count69 === selected.count69 && candidate.count420 === selected.count420) continue;
      const others = NAMES.filter(n => n !== name).map(n => chosenPlan.targets[n]);
      const a = candidate.count69 + others.reduce((sum, t) => sum + t.count69, 0);
      const b = candidate.count420 + others.reduce((sum, t) => sum + t.count420, 0);
      if (!a || !b || a + b < 5) continue;
      const key = candidate.count69 + ',' + candidate.count420;
      if (!recovery.has(key)) recovery.set(key, { profile: { count69: candidate.count69, count420: candidate.count420 }, candidates: [] });
      recovery.get(key).candidates.push({ kind: 'interval', lower: candidate.lower, upper: candidate.upper });
    }
    return [name, { ...selected, equivalentTargets: same.map(t => ({ lower: t.lower, upper: t.upper })),
      recoveryGroups: [...recovery.values()] }];
  })) };
  const plan = assemble(selectedPlan);
  const alternativePlan = assemble(safeAlternatives.find(candidate => !selectedPlan || !sameAssignment(candidate, selectedPlan)));
  if (budgetLedger) {
    budgetLedger.charge('targetWork', limits.targetWork - Math.max(0, budget.remaining));
    budgetLedger.charge('estimatorWork', limits.maxSessions - sessionWork.remaining);
    budgetLedger.charge('assignments', visits);
  }
  return { status: plan ? 'estimated' : exhausted ? 'limit' : 'unresolved', plan, alternativePlan, account,
    ...(budgetLedger ? { budget: budgetLedger.snapshot() } : {}),
    coverage: { targetGeneration: 'selective', complete: false, prunedCandidates, rejectedFirstTrain, assignmentsVisited: visits, exhausted,
      targetWorkUsed: limits.targetWork - Math.max(0, budget.remaining), estimatorWorkUsed: limits.maxSessions - sessionWork.remaining },
    assumptions: { sessionEnergy, restoredHappiness, withinSession: 'midpoint', interStat: 'independent' } };
}

// Only batches whose upper envelope remains below the selected interval are
// returned. Crossing a target hands control to the accepted local engine.
function progression({ stat, current, target, equivalentTargets = target?.equivalentTargets ?? [], recoveryGroups = [], gyms, perk, happiness, happinessUpper, naturalHappinessMax, transitionWindow = null, available, maxTrains, localLimits, localEnergyBudget, budgetLedger, gymEnergyLimit = available, revalidatePrimary = false }) {
  if (naturalHappinessMax !== undefined && (!Number.isFinite(naturalHappinessMax) || naturalHappinessMax < 0 || naturalHappinessMax > 99999))
    return { status: 'unavailable' };
  // This immediate decision assumes no unobserved future happiness boost.
  // Recompute from fresh state whenever happiness or its natural maximum changes.
  if (happinessUpper === undefined) happinessUpper = naturalHappinessMax === undefined ? 99999 : Math.max(happiness, naturalHappinessMax);
  if (!NAMES.includes(stat) || !current || current.protected || !Number.isSafeInteger(target?.lower) ||
      !Number.isFinite(happiness) || !Number.isFinite(happinessUpper) || happinessUpper < happiness || happinessUpper > 99999 || (transitionWindow !== null && (!Number.isSafeInteger(transitionWindow) || transitionWindow < 0)) || !Number.isSafeInteger(available) || available < 0 || !Number.isSafeInteger(gymEnergyLimit) || gymEnergyLimit < 0 || !Number.isSafeInteger(maxTrains) || maxTrains < 1)
    return { status: 'unavailable' };
  let transitionExhausted = false;
  const chargeTransition = n => { const ok = !budgetLedger || budgetLedger.charge('transitionWork', n); if (!ok) transitionExhausted = true; return ok; };
  if (!chargeTransition(1)) return { status: 'limit', reason: 'transition-work' };
  const state = require('./nice-targets').currentStat(current);
  if (!state) return { status: 'unavailable' };
  const profile = digitProfile(String(target.lower));
  const validInterval = t => {
    if (!Number.isSafeInteger(t?.lower) || !Number.isSafeInteger(t?.upper) || t.lower < 0 || t.upper <= t.lower ||
        t.upper > MAX_TRAINING_STAT || t.upper - t.lower > 1000) return false;
    for (let x = t.lower; x < t.upper; x++) {
      if (!chargeTransition(1)) return false;
      const p = digitProfile(String(x));
      if (p.count69 !== profile.count69 || p.count420 !== profile.count420) return false;
    }
    return true;
  };
  if (!validInterval(target) || !Array.isArray(equivalentTargets) || equivalentTargets.length > 32 ||
      !equivalentTargets.every(validInterval) || !Array.isArray(recoveryGroups))
    return transitionExhausted ? { status:'limit', reason:'transition-work' } : { status: 'unavailable' };
  const union = [target, ...equivalentTargets].sort((a,b) => a.lower - b.lower);
  const handoff = () => {
    if (!localLimits || !Number.isSafeInteger(localEnergyBudget)) return { status: 'precision-handoff', target: [target.lower, target.upper] };
    const group = { profile, minEnergy: 0,
      candidates: union.map(t => ({ kind: 'interval', lower: t.lower, upper: t.upper })) };
    if (budgetLedger && (!budgetLedger.available('handoffs') || !budgetLedger.available('localWork') || !budgetLedger.available('localBytes')))
      return { status: 'limit', reason: 'local-budget', target: [target.lower, target.upper], budget: budgetLedger.snapshot() };
    const effectiveLimits = budgetLedger ? { ...localLimits,
      maxWork: Math.min(localLimits.maxWork, budgetLedger.available('localWork')),
      maxBytes: Math.min(localLimits.maxBytes, budgetLedger.available('localBytes')) } : localLimits;
    if (budgetLedger) budgetLedger.charge('handoffs', 1);
    const local = require('./nice-training').evaluateProfile({ group, current: state, happiness: { expected: happiness, bounds: [happiness, happiness] },
      gyms, stat, perk, recoveryGroups, energyBudget: localEnergyBudget, available, limits: effectiveLimits });
    if (budgetLedger && (!budgetLedger.charge('localWork', local.work) || !budgetLedger.charge('localBytes', local.estimatedBytes)))
      throw Error('Local accounting exceeded budget');
    return { status: 'precision-handoff', target: [target.lower, target.upper], local,
      deferredRecoveryGroups: recoveryGroups.length ? [] : (target.recoveryGroups ?? []),
      ...(budgetLedger ? { budget: budgetLedger.snapshot() } : {}) };
  };
  if (Number(state.integer) >= target.lower) return handoff();
  const gym = (gyms || []).filter(g => g?.available === true && Number.isSafeInteger(g.energy) && g.energy > 0 && g.energy <= gymEnergyLimit && g.dots?.[stat] > 0)
    .sort((a,b) => b.dots[stat] - a.dots[stat] || a.energy - b.energy)[0];
  if (!gym) return { status: 'waiting' };
  const precise = current.kind === 'precise' ? Number(current.value) : null;
  if (precise !== null && !Number.isFinite(precise)) return { status: 'unavailable' };
  let ranges = solver.STRESS_CASES.map(() => precise === null ? [Number(state.integer), Number(state.integer) + 1] : [precise, precise]);
  let count = 0, max = Math.min(maxTrains, Math.max(1, Math.floor(available / gym.energy)));
  // The maintained optimistic bound assumes the supplied happiness upper bound and
  // the positive-bias/doubled-spread scenario. It is conditional on the gain
  // model and not a formal floating-point proof. Query the highest possible
  // current stat so hidden decimals cannot delay a required handoff.
  const eligibleGyms = (gyms || []).filter(g => g?.available === true && Number.isSafeInteger(g.energy) && g.energy > 0 && g.dots?.[stat] > 0);
  if (revalidatePrimary && precise !== null && !recoveryGroups.length) {
    // Revalidate this target using the fresh observation, without rerunning
    // target generation. An unknown envelope cannot exclude a target.
    if (!chargeTransition(eligibleGyms.length * solver.STRESS_CASES.length))
      return { status: 'limit', reason: 'transition-work' };
    const lastUpper = Math.max(...union.map(target => target.upper));
    const slack = 1e-12 * Math.max(1, Math.abs(precise), lastUpper);
    const start = [Math.max(0, precise - slack), precise + slack];
    const first = eligibleGyms.flatMap(g => solver.STRESS_CASES.map(stress =>
      solver.oneTrainEnvelope(start, happiness, { gym: g }, stat, perk, stress)));
    if (first.length && first.every(range => range && range[0] - slack >= lastUpper))
      return { status: 'unresolved', reason: 'first-train-overshoot' };
  }
  if (transitionWindow !== null && !chargeTransition(eligibleGyms.length + union.length)) return { status:'limit', reason:'transition-work' };
  const lowerBound = transitionWindow === null ? null : solver.prepareRecoveryScreen({ happiness:[0,happinessUpper], gyms:eligibleGyms, stat, perk,
    currentTarget:[union[0].lower,union[0].upper], laterTargets:union.slice(1).map(t=>[t.lower,t.upper]),
    maxIntervals:union.length, maxGyms:eligibleGyms.length, bias:.003, spread:2 })(ranges[0][1]).minimumEnergyLowerBound;
  // A null bound is ambiguous, not evidence that the target is distant.
  if (transitionWindow !== null && (lowerBound === null || lowerBound <= transitionWindow + max * gym.energy)) {
    const result = handoff();
    return { ...result, transition: { lowerBound, window:transitionWindow, batchBuffer:max * gym.energy, basis:'optimistic-model', happinessUpper } };
  }
  while (count < max) {
    if (!chargeTransition(solver.STRESS_CASES.length * (eligibleGyms.length + union.length + 1)))
      return { status:'limit', reason:'transition-work' };
    const next = ranges.map((range, i) => solver.oneTrainEnvelope(range, happiness, { gym }, stat, perk, solver.STRESS_CASES[i]));
    if (next.some(range => !range || range[1] >= union[0].lower)) break;
    // Do not advance to a state from which even the most favorable next
    // modeled train cannot land in any equivalent target. Use the lowest
    // possible post-batch happiness and all eligible gyms to weaken exclusion.
    const eligible = (gyms || []).filter(g => g?.available === true && Number.isSafeInteger(g.energy) && g.energy > 0 && g.dots?.[stat] > 0);
    const minHappy = Math.max(0, happiness - (count + 1) * Math.round(gym.energy * 6 / 10));
    const check = solver.prepareRecoveryScreen({ happiness:[minHappy,happiness], gyms:eligible, stat, perk,
      currentTarget:[union[0].lower,union[0].upper], laterTargets:union.slice(1).map(t=>[t.lower,t.upper]),
      maxIntervals:union.length, maxGyms:eligible.length, bias:-.003, spread:2 });
    if (next.some(range => check(range[1]).intervals.every(item => item.status === 'passed' || item.status === 'skipped-next-train'))) break;
    ranges = next; count++;
  }
  return count ? { status: 'progression', action: { gym, count, cost: count * gym.energy }, modeledUpper: Math.max(...ranges.map(r => r[1])) }
    : handoff();
}

module.exports.createPlanningBudget = createPlanningBudget;
module.exports.compareAssignments = compareAssignments;
module.exports.selectLongTerm = selectLongTerm;
module.exports.progression = progression;
