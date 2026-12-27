'use strict';

const { inspectAccount } = require('./nice-targets');
const { createPlanningBudget, selectLongTerm, progression } = require('./nice-long-term');
const { recommendNice } = require('./nice-recommendation');

const STATS = ['strength', 'speed', 'defense', 'dexterity'];
const DEFAULTS = {
  budget: { targetWork: 400000, estimatorWork: 1000000, assignments: 5000,
    transitionWork: 1000000, localWork: 1000000, localBytes: 8000000, handoffs: 4 },
  selection: { targetWork: 400000, maxSessions: 1000000, maxAssignments: 5000, perStat: 6 },
  local: { maxWork: 1000000, maxBytes: 8000000 }
};

// Session-owned state: only energy and precise fractional readings may change
// without refreshing the assignment. No plan survives an identity reset.
function createPlanner({ onDiagnostic } = {}) {
  let retained, signature, selection, globalPlan, globalCache, localCache;
  function plan({ stats, gyms, perks, happiness, naturalHappinessMax, sessionEnergy, available,
    activeGym, limits = DEFAULTS, budgetLedger, recalculate = false }) {
    const account = inspectAccount(stats);
    if (account.qualification === 'detected') return { status: 'qualified', account };
    if (account.qualification === 'unknown') return { status: 'unknown-observation', account };
    if (!Number.isSafeInteger(sessionEnergy) || sessionEnergy <= 0 || !Number.isSafeInteger(available) || available < 0 ||
        !Number.isFinite(happiness) || happiness < 0 || happiness > 99999 || !Array.isArray(gyms) || !perks ||
        (naturalHappinessMax != null && (!Number.isFinite(naturalHappinessMax) || naturalHappinessMax < 0 || naturalHappinessMax > 99999)))
      return { status: 'unavailable', account };
    // Native discovery inserts the active gym first. Canonical catalogue order
    // is a stable tie-break, not a preference for the currently active gym.
    const gymOrder = gym => JSON.stringify([gym?.id ?? null, gym?.name ?? '', gym?.energy ?? null,
      gym?.available ?? null, STATS.map(stat => gym?.dots?.[stat] ?? null)]);
    gyms = [...gyms].sort((a, b) => {
      const aId = Number.isSafeInteger(a?.id) ? a.id : Infinity;
      const bId = Number.isSafeInteger(b?.id) ? b.id : Infinity;
      if (aId !== bId) return aId < bId ? -1 : 1;
      const aKey = gymOrder(a), bKey = gymOrder(b);
      return aKey < bKey ? -1 : aKey > bKey ? 1 : 0;
    });
    const ledger = budgetLedger || createPlanningBudget(limits.budget);
    const key = JSON.stringify([STATS.map(s => [account.stats[s].integer, account.stats[s].protected, perks[s]]),
      gyms, happiness, naturalHappinessMax ?? null, sessionEnergy, limits.selection]);
    if (recalculate || !retained || signature !== key) {
      onDiagnostic?.('fresh');
      selection = selectLongTerm({ stats, gyms, perks, happiness,
        restoredHappiness: naturalHappinessMax ?? happiness, sessionEnergy, limits: limits.selection,
        previousPlan: recalculate ? null : retained, budgetLedger: ledger });
      retained = selection.plan || null;
      signature = retained ? key : null;
    }
    else onDiagnostic?.('retained');
    if (!retained) return { ...selection, budget: ledger.snapshot() };
    let base = { account, plan: retained, selection, estimatedRemainingEnergy: retained.estimatedEnergy };
    // Compare complete near-term allocations using the accepted global policy.
    // Its independent screen and allocation limits share the remaining ledger;
    // charge their reported consumption, or the full reservation on early exit.
    if (retained.estimatedEnergy <= Math.max(sessionEnergy, available)) {
      const work = Math.min(500000, Math.floor(ledger.available('localWork') / 2));
      const bytes = Math.min(4000000, Math.floor(ledger.available('localBytes') / 2));
      const caps = { maxWork: work, maxBytes: bytes, maxBlocks: 100000, maxIntervals: 100000,
        maxProfiles: 10000, maxAllocations: 100000 };
      // The estimate guides the search horizon; it is not evidence that the
      // route can actually be completed for that amount. Affordability is
      // evaluated separately against the current energy.
      const horizon = Math.min(Math.max(sessionEnergy, retained.estimatedEnergy), retained.estimatedEnergy * 2);
      const cacheKey = JSON.stringify([stats, gyms, perks, happiness, horizon, limits]);
      if (!recalculate && globalCache?.key === cacheKey) {
        onDiagnostic?.('global');
        const saved = globalCache.result;
        const affordable = saved.recommendation.action.cost <= available;
        return { ...base, ...saved, status: affordable ? 'candidate' : 'insufficient-energy',
          recommendation: { ...saved.recommendation, affordable,
            gymMatches: activeGym === undefined ? null : saved.recommendation.action.gym.id === activeGym }, longTermPlan: retained,
          phase: 'global', budget: ledger.snapshot() };
      }
      if (!work || !bytes || !ledger.charge('handoffs', 1))
        return { ...base, status: 'limit', budget: ledger.snapshot() };
      const global = recommendNice({ stats, gyms, perks, happiness,
        energyBudget: horizon, available, activeGym,
        previousPlan: globalPlan, recalculate,
        limits: { batchSize: 2, screen: caps, allocation: { ...caps, maxProfileWork: Math.floor(work / 2),
          maxProfileBytes: Math.floor(bytes / 2), maxPathsPerOrder: 3 } } });
      const search = global.search;
      const actualWork = Number.isSafeInteger(search?.screenWork) && Number.isSafeInteger(search?.work)
        ? search.screenWork + search.work : 2 * work;
      const actualBytes = Number.isSafeInteger(search?.screenBytes) && Number.isSafeInteger(search?.estimatedBytes)
        ? search.screenBytes + search.estimatedBytes : 2 * bytes;
      if (!ledger.charge('localWork', actualWork) || !ledger.charge('localBytes', actualBytes))
        throw Error('Global accounting exceeded budget');
      globalPlan = global.plan || null;
      globalCache = ['candidate', 'insufficient-energy'].includes(global.status) && !global.search?.exhausted
        ? { key: cacheKey, result: global } : undefined;
      if (['candidate', 'insufficient-energy', 'precision-required', 'search-limit'].includes(global.status))
        return { ...base, ...global, longTermPlan: retained, phase: 'global', budget: ledger.snapshot() };
    }
    function evaluateStage(stat) {
      const target = retained.targets[stat];
      const batchEnergy = Math.max(sessionEnergy, available);
      const cheapest = Math.min(...gyms.filter(g => g.available && g.dots?.[stat] > 0).map(g => g.energy));
      if (!Number.isFinite(cheapest)) return { ...base, status: 'unavailable', budget: ledger.snapshot() };
      const localKey = JSON.stringify([stats, gyms, perks, happiness, naturalHappinessMax, sessionEnergy,
        batchEnergy, limits, target, stat]);
      if (!recalculate && localCache?.key === localKey) {
        onDiagnostic?.('local');
        const saved = localCache.result;
        const affordable = saved.recommendation.action.cost <= available;
        return { ...saved, ...base, status: affordable ? 'candidate' : 'insufficient-energy',
          recommendation: { ...saved.recommendation, affordable, gymMatches: saved.recommendation.action.gym.id === activeGym }, budget: ledger.snapshot() };
      }
      // This path ranks primary candidates only; retain recovery groups for
      // later reassignment instead of scanning handoffs it cannot use.
      const result = progression({ stat, current: stats[stat], target, gyms,
        perk: perks[stat], happiness, ...(naturalHappinessMax == null ? {} : { naturalHappinessMax }),
        revalidatePrimary: true,
        transitionWindow: 700, available: Math.max(available, cheapest), gymEnergyLimit: batchEnergy, maxTrains: Math.max(1, Math.floor(batchEnergy / cheapest)),
        localEnergyBudget: 700 + batchEnergy, localLimits: limits.local, budgetLedger: ledger });
      const finish = extra => {
        const output = { ...base, ...extra, budget: ledger.snapshot() };
        // Reuse only when the handoff is required even with no batch buffer.
        // Preserve the complete original evidence, including any search limit.
        if (extra.phase === 'precision' && extra.recommendation &&
            result.status === 'precision-handoff' &&
            (!result.transition || result.transition.lowerBound === null || result.transition.lowerBound <= 700))
          localCache = { key: localKey, result: output };
        else localCache = undefined;
        return output;
      };
      if (result.status === 'progression') return finish({ status: result.action.cost <= available ? 'candidate' : 'insufficient-energy',
        phase: 'progression', recommendation: recommendation(stat, result.action, available, activeGym, result) });
      if (result.status !== 'precision-handoff') return finish({ status: result.status, detail: result });
      const local = result.local;
      if (!local) return finish({ status: 'unresolved', phase: 'precision', detail: result });
      const ranked = local.candidates.filter(c => ['covered', 'covered-continuation', 'numerical'].includes(c.kind) && c.action)
        .sort((a, b) => {
          const tier = c => c.kind === 'covered' ? 0 : c.kind === 'covered-continuation' ? 1 : 2;
          const fixed = c => c.kind === 'covered-continuation' ?
            Math.min(...c.followups.map(f => f.coveredSequenceEnergy)) : c.action.cost;
          return (tier(a) === 2) - (tier(b) === 2) || fixed(a) - fixed(b) || tier(a) - tier(b);
        });
      const candidate = ranked[0];
      if (candidate) return finish({ status: candidate.action.cost <= available ? 'candidate' : 'insufficient-energy',
        phase: 'precision', recommendation: recommendation(stat, candidate.action, available, activeGym, candidate), detail: result });
      // The accepted local policy also admits a prefix that remains below every
      // target and leads to one common precision opportunity. Reobserve after it.
      const prefix = local.candidates.find(c => c.kind === 'precision-handoff' && c.action &&
        c.precisionOpportunities?.some(o => o.keptBelowTargets && o.targetIntersections.length &&
          o.targetIntersections.every(t => t[0] === o.targetIntersections[0][0] && t[1] === o.targetIntersections[0][1])));
      if (prefix) return finish({ status: prefix.action.cost <= available ? 'candidate' : 'insufficient-energy',
        phase: 'precision', recommendation: { ...recommendation(stat, prefix.action, available, activeGym, prefix),
          precisionAfterBatch: true }, detail: result });
      if (stats[stat].kind !== 'precise' && local.coverage.numericalStatus === 'precise-observation-needed')
        return finish({ status: 'precision-required', phase: 'precision', precision: { stat }, detail: result });
      return finish({ status: local.status === 'limit' ? 'search-limit' : 'unresolved', phase: 'precision', detail: result });
    }
    function evaluateAssignment() {
      const remaining = STATS.filter(name => {
        const target = retained.targets[name], current = account.stats[name].profile;
        return !target.unchanged && (target.count69 !== current.count69 || target.count420 !== current.count420);
      });
      // Estimates order work; no result proves a deferred target permanently unreachable.
      remaining.sort((a, b) => retained.targets[a].energy - retained.targets[b].energy);
      let unresolved, precision, limit;
      for (const stat of remaining) {
        const result = evaluateStage(stat);
        if (result.recommendation) return result;
        if (result.status === 'precision-required') precision ||= result;
        else if (result.status === 'limit' || result.status === 'search-limit') limit ||= result;
        else unresolved ||= result;
      }
      return precision || limit || unresolved || { ...base, status: 'unresolved', budget: ledger.snapshot() };
    }
    const first = evaluateAssignment();
    if (first.recommendation || first.status === 'precision-required' ||
        first.status === 'limit' || first.status === 'search-limit' || !selection.alternativePlan) return first;
    // Reuse the bounded selection traversal. The alternative leaves all
    // currently matched stats unchanged; only adopt it after a supported action.
    const prior = retained;
    retained = selection.alternativePlan;
    base = { account, plan: retained, selection, estimatedRemainingEnergy: retained.estimatedEnergy };
    const alternative = evaluateAssignment();
    if (alternative.recommendation) {
      selection = { ...selection, plan: retained, alternativePlan: undefined };
      return { ...alternative, selection };
    }
    retained = prior;
    localCache = undefined;
    if (alternative.status === 'precision-required' || alternative.status === 'limit' || alternative.status === 'search-limit')
      return { ...alternative, plan: prior, selection, estimatedRemainingEnergy: prior.estimatedEnergy };
    return { ...first, budget: ledger.snapshot() };
  }
  return { plan, invalidateResults: () => { globalCache = localCache = undefined; },
    reset: () => { retained = signature = selection = globalPlan = globalCache = localCache = undefined; } };
}

function recommendation(stat, action, available, activeGym, evidence) {
  return { stat, action, affordable: action.cost <= available, gymMatches: action.gym.id === activeGym,
    immediateEnergy: action.cost, executionStatus: 'requires-live-validation', supportingEvidence: evidence };
}

module.exports = { createPlanner, DEFAULTS };
