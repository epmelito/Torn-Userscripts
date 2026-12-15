'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const solver = require('../src/nice-solver');
const { screen } = require('../src/nice-screen');
const { currentStat } = require('../src/nice-targets');
const { projectBulk, evaluateProfile } = require('../src/nice-training');

const gym = (energy, dots, available = true) => ({ energy, dots: { strength: dots }, available });
const happy = { expected: 5025, bounds: [5025, 5025] };
const bulk = { range: [100.25, 100.25], happiness: happy, gym: gym(5, 4), stat: 'strength', perk: 1,
  restricted: false, energyBudget: 50, maxWork: 1000 };

const limits = { maxWork: 20_000_000, maxBytes: 32_000_000, maxBlocks: 100_000,
  maxIntervals: 100_000, maxProfiles: 10_000, maxAllocations: 100_000 };

function fixture(value, gyms, horizon, { coarse = false, protectedStat = false, profile = [1, 0],
  stat = 'strength' } = {}) {
  const other = { kind: 'native', value: 1, protected: true };
  const observation = { kind: coarse ? 'native' : 'precise', value: coarse ? value : String(value), protected: protectedStat };
  const screened = screen({ stats: { strength: other, speed: other, defense: other, dexterity: other, [stat]: observation },
    gyms, happyUpper: happy.expected, perks: { [stat]: 1 }, horizon, bias: .003, spread: 2, limits });
  assert.equal(screened.status, 'complete');
  const group = screened.groups[stat].find(g => g.profile.count69 === profile[0] && g.profile.count420 === profile[1]);
  assert.ok(group, 'the accepted screen supplied the requested group');
  return { group, current: screened.account.stats[stat], happiness: happy, gyms, stat,
    perk: 1, energyBudget: horizon, available: 10, limits };
}

test('incremental bulk bounds enclose independently compounded sequential trains', () => {
  for (const range of [bulk.range, [100, 101]]) {
    const result = projectBulk({ ...bulk, range });
    assert.equal(result.status, 'complete');
    assert.equal(result.batches.length, 10);
    assert.equal(result.work, 80);
    for (const stress of solver.STRESS_CASES) {
      for (const start of [range[0], (range[0] + range[1]) / 2, range[1]]) {
        for (const draws of [[-1, 3], [0, 3], [1, 2]]) {
          let stat = start, happiness = 5025;
          for (const batch of result.batches) {
            const gain = solver.gain(stat, happiness, bulk.gym, bulk.stat, bulk.perk);
            stat += Math.max(0, gain.mean * (1 + stress.bias) + draws[0] * gain.width * stress.spread);
            happiness = Math.max(0, happiness - draws[1]);
            const scenario = batch.scenarios.find(s => s.name === stress.name);
            assert.ok(stat >= scenario.range[0] && stat <= scenario.range[1]);
            assert.ok(happiness >= batch.happiness.bounds[0] && happiness <= batch.happiness.bounds[1]);
          }
        }
      }
    }
    const last = result.batches.at(-1);
    assert.deepEqual(last.happiness.bounds, [4995, 5005]);
    assert.ok(Math.abs(last.happiness.expected - (5025 - 10 * 8 / 3)) < 1e-10);
  }
  const clipped = projectBulk({ ...bulk, happiness: { expected: 3, bounds: [1, 5] } });
  assert.deepEqual(clipped.batches[0].happiness.bounds, [0, 3]);
  assert.deepEqual(clipped.batches.at(-1).happiness, { expected: 0, bounds: [0, 0] });
});

test('bulk respects eligibility, resource limits and the supported boundary', () => {
  assert.equal(projectBulk({ ...bulk, restricted: true }).status, 'protected');
  assert.equal(projectBulk({ ...bulk, gym: gym(5, 4, false) }).status, 'no-eligible-action');
  assert.equal(projectBulk({ ...bulk, maxWork: 8 }).status, 'limit');
  const boundary = projectBulk({ ...bulk, range: [49_999_999, 49_999_999] });
  assert.equal(boundary.status, 'outside-model');
  assert.equal(boundary.batches.length, 1);
  assert.ok(boundary.batches[0].scenarios.every(s => s.status === 'outside-model'));
});

test('gym eligibility is independent of the overall energy horizon and available energy', () => {
  const availableGym = gym(5, 6.08);
  const input = fixture(100641, [availableGym], 5);
  for (const energyBudget of [0, 4, 5]) {
    const projection = projectBulk({ ...bulk, gym: availableGym, energyBudget });
    const result = evaluateProfile({ ...input, energyBudget, available: 0 });
    if (energyBudget < 5) {
      assert.equal(projection.status, 'horizon-exhausted');
      assert.equal(result.status, 'horizon-exhausted');
      assert.equal(result.coverage.batches, 0);
    } else {
      assert.equal(projection.status, 'complete');
      assert.equal(result.coverage.batches, 1);
      assert.equal(result.candidates[0].immediateEnergy, 5);
      assert.equal(result.candidates[0].affordable, false);
    }
  }
  assert.equal(evaluateProfile({ ...input, gyms: [gym(5, 6.08, false)], energyBudget: 0 }).status, 'no-eligible-action');
  assert.equal(evaluateProfile({ ...input, current: { ...input.current, protected: true },
    energyBudget: 0 }).status, 'protected');
  assert.equal(evaluateProfile({ ...input, limits: { ...limits, maxWork: 0 } }).status, 'limit');
});

test('one screened profile retains covered actions landing in separate equivalent intervals', () => {
  const weak = gym(5, 2), medium = gym(5, 4), precision = gym(5, 6.08), strong = gym(10, 5.5);
  const input = fixture(100641, [weak, medium, precision, strong], 20);
  assert.deepEqual(input.group.candidates.map(c => [c.lower, c.upper]), [[100669, 100670], [100690, 100700]]);
  const result = evaluateProfile(input);
  const early = result.candidates.find(c => c.kind === 'covered' && c.action.gym === precision);
  const later = result.candidates.find(c => c.kind === 'covered' && c.action.gym === strong);
  assert.ok(early.scenarios.every(s => s.range[0] >= 100669 && s.range[1] < 100670));
  assert.ok(later.scenarios.every(s => s.range[0] >= 100690 && s.range[1] < 100700));
  assert.equal(later.remainingExpenditure, 0);
  assert.equal(later.immediateEnergy, 10);
  assert.equal(later.conditionalModeledSpend, null);
  assert.ok(result.candidates.some(c => c.scenarioOutcomes.includes('partial') && c.action.gym === weak &&
    c.scenarios.some(s => s.range[0] < 100670 && s.range[1] >= 100669)));
  assert.equal(result.numerical.length, 0);
});

test('large coarse-start batches and smaller covered continuations use only usable gyms', () => {
  const weak = gym(5, 4), strong = gym(10, 7), unavailable = gym(5, 20, false);
  const result = evaluateProfile(fixture(6850, [weak, strong, unavailable], 150, { coarse: true }));
  assert.ok(result.candidates.some(c => c.kind === 'covered' && c.action.count >= 17 && !c.affordable));
  const progression = result.candidates.find(c => c.kind === 'covered-continuation' && c.action.gym === strong);
  assert.equal(progression.remainingExpenditure, null);
  assert.ok(progression.followups.some(f => f.action.gym === weak || f.action.gym === strong));
  for (const next of progression.followups) {
    assert.equal(next.immediateEnergy, next.action.cost);
    assert.equal(next.coveredSequenceEnergy, progression.immediateEnergy + next.immediateEnergy);
    assert.ok(next.ranges.every(r => r[0] >= 6900 && r[1] < 6969));
    assert.ok(next.happiness.expected < progression.happiness.expected);
  }
  assert.ok(result.candidates.every(c => c.action.gym !== unavailable &&
    c.followups.every(f => f.action.gym !== unavailable)));
  assert.equal(result.coverage.numericalStatus, 'precise-observation-needed');
});

test('minimum next gain can rule out an undershoot, while a later target remains unresolved', () => {
  const gyms = [gym(5, 4), gym(5, 2)];
  const skipped = evaluateProfile(fixture(416, gyms, 15, { profile: [0, 1] }));
  assert.equal(skipped.coverage.outcomes['skipped-next-train'], 4);
  assert.ok(!skipped.candidates.some(c => ['covered', 'covered-continuation'].includes(c.kind)));

  const later = evaluateProfile(fixture(100367, gyms, 50, { coarse: true }));
  const progress = later.candidates.find(c => c.kind === 'unresolved-progression');
  assert.ok(progress.continuation.every(c => c.earliestUnexcludedTarget[0] === 100469 &&
    c.optimisticRemainingEnergyLowerBound > 0));
  assert.equal(progress.remainingExpenditure, null);
});

test('accepted numerical solver finds a precision continuation absent from the covered one-train evidence', () => {
  const weak = gym(5, 2), medium = gym(5, 4);
  const input = fixture(100641, [weak, medium], 10);
  const result = evaluateProfile(input);
  assert.ok(!result.candidates.some(c => ['covered', 'covered-continuation'].includes(c.kind)));
  const numerical = result.candidates.find(c => c.kind === 'numerical');
  assert.equal(numerical.action.count, 1);
  assert.equal(numerical.action.gym, medium);
  assert.equal(numerical.immediateEnergy, 5);
  assert.equal(numerical.conditionalModeledSpend, 10);
  assert.ok(numerical.cappedRankingScore >= numerical.conditionalModeledSpend);
  assert.equal(numerical.remainingExpenditure, null);
  assert.equal(numerical.recoveryExpenditure, null);
  assert.equal(numerical.assumptions.happinessPerEnergy, 0.5);
  assert.equal(numerical.assumptions.objective, 'reference');
  assert.equal(numerical.conditionalEvidence.length, 4);
  assert.ok(numerical.conditionalEvidence.every(s => s.p > 0 && s.action.gym === medium));
  assert.equal(numerical.outsideProbability, numerical.conditionalEvidence[0].outsideProbability);
  assert.ok(result.numerical[0].initial.evaluated > 0);
  assert.ok(result.numericalBytes > result.numerical[0].arrayByteBound);

  const uncertain = evaluateProfile({ ...input, happiness: { expected: 5025, bounds: [5024, 5026] } });
  assert.equal(uncertain.coverage.numericalStatus, 'precise-observation-needed');
  assert.equal(uncertain.numerical.length, 0);
});

test('an eligible tiny-gain gym remains in the refined comparison without dictating the grid', () => {
  const weak = gym(5, 2), medium = gym(5, 4), tiny = gym(5, .01);
  const baseline = evaluateProfile(fixture(100641, [weak, medium], 10));
  const result = evaluateProfile(fixture(100641, [weak, medium, tiny], 10));
  const [attempt] = result.numerical;
  assert.equal(attempt.status, 'modeled-candidate');
  assert.equal(attempt.action.gym, medium);
  assert.equal(attempt.gymCount, 3);
  assert.deepEqual(attempt.narrowGyms, [tiny]);
  assert.equal(attempt.initial.action.gym, medium);
  assert.ok(attempt.refined.every(row => row.rootActions.some(r => r.action.gym === tiny)));
  assert.ok(Math.abs(attempt.p - baseline.numerical[0].p) < .005);
  assert.ok(attempt.estimatedBytes < limits.maxBytes);
});

test('one additional affordable train can improve a supported numerical continuation', () => {
  const input = fixture(100640.95, [gym(5, 1.2), gym(5, 2), gym(5, 3)], 15);
  const result = evaluateProfile(input);
  const [first, longer] = result.numerical;
  assert.deepEqual(result.numerical.map(r => [r.horizon, r.status]), [[10, 'modeled-candidate'], [15, 'modeled-candidate']]);
  // The cheap path is supported in every scenario, but the extra 5E
  // materially improves all four completion estimates.
  assert.ok(first.p > .4 && first.p < .5);
  assert.ok(longer.p > .98);
  assert.ok(longer.scenarioEvidence.every(({ p }, i) => p > first.scenarioEvidence[i].p));
  assert.deepEqual(result.candidates.filter(c => c.kind === 'numerical').map(c => c.horizon), [10, 15]);

  const maxBytes = result.estimatedBytes - longer.estimatedBytes + 1000;
  const limited = evaluateProfile({ ...input, limits: { ...limits, maxBytes } });
  assert.equal(limited.status, 'limit');
  assert.equal(limited.limit.reason, 'memory');
  assert.equal(limited.numericalPreflight.horizon, 15);
  assert.deepEqual(limited.candidates.filter(c => c.kind === 'numerical').map(c => c.horizon), [10]);
  assert.ok(limited.estimatedBytes <= maxBytes);
});

test('a grid-sensitive decision is refined at the same horizon before reporting a candidate', () => {
  const gyms = [2.018, 1.895, 2.392].map(dexterity => ({ energy: 5, dots: { dexterity }, available: true }));
  const input = fixture(100639.073, gyms, 15, { stat: 'dexterity' });
  const result = evaluateProfile(input);
  const [sensitive, refined] = result.numerical.slice(-2);
  assert.equal(sensitive.status, 'grid-sensitive');
  assert.equal(refined.status, 'modeled-candidate');
  assert.equal(sensitive.horizon, 15);
  assert.equal(refined.horizon, sensitive.horizon);
  assert.equal(refined.step, sensitive.step / 2);
  assert.equal(refined.action.gym, gyms[2]);
  assert.ok(refined.scenarioEvidence.every(({ p }) => p > 0));
  assert.equal(result.candidates.find(c => c.kind === 'numerical').step, refined.step);

  const maxBytes = result.estimatedBytes - refined.estimatedBytes + 1000;
  const limited = evaluateProfile({ ...input, limits: { ...limits, maxBytes } });
  assert.equal(limited.status, 'limit');
  assert.equal(limited.numerical.at(-1).status, 'grid-sensitive');
  assert.equal(limited.numericalPreflight.step, refined.step);
  assert.ok(!limited.candidates.some(c => c.kind === 'numerical'));
});

test('a bulk precision handoff has a specific next-train opportunity and replans from an observation', () => {
  const gyms = [gym(5, 2), gym(5, 4), gym(10, 5.5), gym(10, 6)];
  const input = fixture(140030, gyms, 500, { profile: [1, 1] });
  const root = evaluateProfile(input);
  assert.equal(root.status, 'limit');
  assert.equal(root.coverage.numericalStatus, 'reobserve-after-progression');
  assert.equal(root.numerical.length, 0);
  const prefix = root.candidates.find(c => c.precisionOpportunities?.some(o => o.keptBelowTargets));
  assert.ok(prefix.action.count > 20);
  assert.equal(prefix.remainingExpenditure, null);
  const handoff = prefix.precisionOpportunities.find(o => o.keptBelowTargets);
  assert.equal(handoff.requiresObservation, true);
  assert.ok(handoff.targetIntersections.every(t => t[0] === 142069));
  assert.ok(prefix.scenarios.every(s => s.range[1] < 142069));

  // Produce a simulated observation by applying each train and happiness
  // loss, independently of the evaluator's projected interval.
  let observed = 140030, happiness = 5025;
  for (let i = 0; i < prefix.action.count; i++) {
    const gain = solver.gain(observed, happiness, prefix.action.gym, 'strength', 1);
    observed += gain.mean + gain.width / 2;
    happiness -= Math.round(prefix.action.gym.energy * .5);
  }
  const local = evaluateProfile({ ...input, current: currentStat({ kind: 'precise', value: String(observed), protected: false }),
    happiness: { expected: happiness, bounds: [happiness, happiness] },
    energyBudget: input.energyBudget - prefix.immediateEnergy });
  assert.ok(local.numerical.length > 0);
  assert.ok(local.numerical.every(n => n.end - n.base < 100 && n.horizon < 30 && n.actualWork > 0));
  assert.equal(local.screenOptimisticEnergyLowerBound, input.group.minEnergy);
  assert.ok(local.numerical[0].horizon < local.screenOptimisticEnergyLowerBound);
});

test('one-train precision evidence integrates only the equivalent target union', () => {
  const edge = gym(5, 6.2);
  const input = fixture(100641, [edge], 5);
  const result = evaluateProfile(input);
  const candidate = result.candidates.find(c => c.kind === 'partial');
  assert.ok(candidate);
  const { mean, width } = solver.gain(100641, 5025, edge, 'strength', 1);
  const expected = (100670 - (100641 + mean - width)) / (2 * width);
  assert.ok(expected > 0 && expected < 1);
  assert.ok(Math.abs(candidate.conditionalEvidence[0].p - expected) < 1e-8);
  assert.equal(candidate.remainingExpenditure, null);
  assert.equal(candidate.immediateEnergy, 5);
  assert.equal(candidate.conditionalModeledSpend, null);
  assert.equal(result.numerical.length, 0);
});

test('recovery handoffs are separate and require a new assignment check', () => {
  const strong = gym(10, 5.5);
  const primary = fixture(100641, [strong], 10, { profile: [0, 0] });
  const recovery = fixture(100641, [strong], 10);
  const laterPrimary = fixture(100641, [gym(5, 2), gym(5, 4)], 10);
  const evidence = evaluateProfile({ ...laterPrimary, gyms: [strong], recoveryGroups: [recovery.group, primary.group] });
  assert.equal(evidence.candidates.some(c => c.kind === 'covered'), false);
  assert.ok(evidence.handoffs.some(h => h.kind === 'covered' && h.action.gym === strong && h.requiresRevalidation));
  assert.ok(evidence.handoffs.some(h => h.kind === 'unchanged' && h.requiresRevalidation));
});

test('protection preserves existing qualification above the training-model domain', () => {
  const strong = gym(10, 7);
  const existing = fixture('69696969', [strong], 30, { protectedStat: true, profile: [4, 0] });
  const other = fixture(6850, [strong], 30).group;
  assert.equal(evaluateProfile(existing).candidates[0].kind, 'unchanged');
  assert.equal(evaluateProfile({ ...existing, group: other }).status, 'protected');
  const outside = fixture('50000001', [strong], 30, { profile: [0, 0] });
  assert.equal(evaluateProfile({ ...outside, group: other }).status, 'outside-model');
});

test('aggregate work and numerical memory exhaustion are explicit', () => {
  const input = fixture(100641, [gym(5, 2), gym(5, 4)], 10);
  const projectionLimit = evaluateProfile({ ...input, limits: { ...limits, maxWork: 50 } });
  assert.equal(projectionLimit.status, 'limit');
  assert.equal(projectionLimit.limit.reason, 'work');
  assert.ok(projectionLimit.work <= 50);
  const numericalLimit = evaluateProfile({ ...input, limits: { ...limits, maxBytes: 100_000 } });
  assert.equal(numericalLimit.status, 'limit');
  assert.equal(numericalLimit.limit.reason, 'memory');
  assert.equal(numericalLimit.numerical.length, 0);
  assert.equal(numericalLimit.coverage.lastAttemptedNumericalHorizon, 10);
  assert.ok(numericalLimit.coverage.batches > 0);
  assert.ok(numericalLimit.estimatedBytes <= 100_000);

  const multiple = fixture(6850, [gym(5, 4), gym(10, 7)], 150);
  const full = evaluateProfile(multiple);
  assert.equal(full.numerical.length, 2);
  const firstCallBudget = full.estimatedBytes - full.numerical[1].estimatedBytes + 1000;
  const aggregate = evaluateProfile({ ...multiple, limits: { ...limits, maxBytes: firstCallBudget } });
  assert.equal(aggregate.numerical.length, 1);
  assert.equal(aggregate.status, 'limit');
  assert.equal(aggregate.limit.reason, 'memory');
  assert.ok(aggregate.candidates.some(c => c.kind === 'covered'));
});
