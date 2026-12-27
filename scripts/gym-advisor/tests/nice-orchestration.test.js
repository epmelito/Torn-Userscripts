'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createPlanner, DEFAULTS } = require('../src/nice-orchestration');
const { createPlanningBudget } = require('../src/nice-long-term');
const { createNiceSession } = require('../src/nice-session');
const { recommendNice } = require('../src/nice-recommendation');
const fs = require('node:fs');

const stats = value => ({ strength: { kind: 'native', value: String(value), protected: false },
  speed: { kind: 'native', value: '420', protected: true },
  defense: { kind: 'native', value: '696969', protected: true },
  dexterity: { kind: 'native', value: '0', protected: true } });
const gym = dots => ({ id: 1, energy: 5, available: true, dots: { strength: dots } });
const input = (value, dots = 2) => ({ stats: stats(value), gyms: [gym(dots)], perks: { strength: 1 },
  happiness: 5000, naturalHappinessMax: 5025, sessionEnergy: 100, available: 100, activeGym: 1 });

test('long routes retain assignments on energy changes and separate affordability from cost', () => {
  const planner = createPlanner(), first = planner.plan({ ...input(60, .01), happiness: 0, naturalHappinessMax: 0 });
  assert.equal(first.status, 'candidate');
  assert.equal(first.phase, 'progression');
  assert(first.estimatedRemainingEnergy > 10000);
  const next = planner.plan({ ...input(60, .01), happiness: 0, naturalHappinessMax: 0, available: 0 });
  assert.equal(next.status, 'insufficient-energy');
  assert.deepEqual(next.plan.targets, first.plan.targets);
  assert.equal(next.budget.used.targetWork, 0);
  assert.equal(next.recommendation.action.cost, 5);
  assert.equal(next.recommendation.affordable, false);
  const afterTraining = planner.plan({ ...input(61, .01), happiness: 0, naturalHappinessMax: 0 });
  assert.equal(afterTraining.plan.targets.strength.lower, first.plan.targets.strength.lower);
  assert.equal(afterTraining.status, 'candidate');
});

test('progression waits for a more efficient usable gym when energy is low', () => {
  const model = require('../web/gym_advisor_web');
  const silver = { ...model.GYM_BY_NAME.get('silver gym'), available: true };
  const knuckle = { ...model.GYM_BY_NAME.get('knuckle heads'), available: true };
  const args = { stats: { strength: { kind: 'precise', value: '100000', protected: false },
    speed: { kind: 'native', value: '420', protected: true }, defense: { kind: 'native', value: '69', protected: true },
    dexterity: { kind: 'native', value: '0', protected: true } }, gyms: [silver, knuckle],
    perks: { strength: 1, speed: 1, defense: 1, dexterity: 1 }, happiness: 5025,
    naturalHappinessMax: 5025, sessionEnergy: 150, activeGym: silver.id };
  for (const available of [0, 5, 10, 25]) {
    const result = createPlanner().plan({ ...args, available });
    assert.equal(result.phase, 'progression');
    assert.equal(result.recommendation.action.gym.id, knuckle.id);
    assert.equal(result.recommendation.action.count, available >= 20 ? 2 : 1);
    assert.equal(result.status, available < 10 ? 'insufficient-energy' : 'candidate');
    assert.equal(result.recommendation.affordable, available >= 10);
  }
  const unavailable = createPlanner().plan({ ...args, gyms: [silver, { ...knuckle, available: false }], available: 5 });
  assert.equal(unavailable.recommendation.action.gym.id, silver.id);
  const beyondCapacity = createPlanner().plan({ ...args, sessionEnergy: 5, available: 5 });
  assert.equal(beyondCapacity.recommendation.action.gym.id, silver.id);
});
test('progression prefers the cheaper gym when dots are equal', () => {
  const cheap = { id: 2, available: true, energy: 5, dots: { strength: 3.4 } };
  const expensive = { id: 1, available: true, energy: 10, dots: { strength: 3.4 } };
  const result = createPlanner().plan({ ...input(100000, 3.4), gyms: [expensive, cheap],
    stats: { ...stats(100000), defense: { kind: 'native', value: '69', protected: true } },
    happiness: 5025, naturalHappinessMax: 5025, sessionEnergy: 150, available: 5 });
  assert.equal(result.phase, 'progression'); assert.equal(result.status, 'candidate');
  assert.equal(result.recommendation.action.gym.id, cheap.id);
});

test('equivalent progression gyms use deterministic catalogue order', () => {
  const gyms = [3, 2].map(id => ({ id, available: true, energy: 5, dots: { strength: 3.4 } }));
  const args = { ...input(100000, 3.4), stats: { ...stats(100000), defense: { kind: 'native', value: '69', protected: true } },
    happiness: 5025, naturalHappinessMax: 5025, sessionEnergy: 150, available: 5 };
  for (const order of [gyms, [...gyms].reverse()]) {
    const result = createPlanner().plan({ ...args, gyms: order });
    assert.equal(result.phase, 'progression'); assert.equal(result.recommendation.action.gym.id, 2);
  }
});
test('near a precise target the planner keeps a covered lower-gain gym', () => {
  const model = require('../web/gym_advisor_web');
  const gyms = ["woody's workout", 'knuckle heads'].map(name => ({ ...model.GYM_BY_NAME.get(name), available: true }));
  const observations = { strength: { kind: 'precise', value: '6969', protected: true },
    speed: { kind: 'precise', value: '107754.1645148972', protected: false },
    defense: { kind: 'precise', value: '420420', protected: true }, dexterity: { kind: 'precise', value: '0', protected: true } };
  const result = createPlanner().plan({ stats: observations, gyms, perks: { strength: 1, speed: 1, defense: 1, dexterity: 1 },
    happiness: 4895, naturalHappinessMax: 5025, sessionEnergy: 150, available: 5, activeGym: gyms[0].id });
  assert.equal(result.status, 'candidate'); assert.equal(result.recommendation.action.gym.id, gyms[0].id);
  assert.equal(result.recommendation.action.cost, 5);
});

test('coarse progression uses affordable energy instead of the full session', () => {
  const result = createPlanner().plan({ ...input(60, .01), happiness: 0, naturalHappinessMax: 0,
    sessionEnergy: 150, available: 50 });
  assert.equal(result.estimatedRemainingEnergy, 53500);
  assert.equal(result.phase, 'progression');
  assert.equal(result.status, 'candidate');
  assert.equal(result.recommendation.action.count, 10);
  assert.equal(result.recommendation.action.cost, 50);
});

test('nearby routes use the accepted global allocation and retain its whole-route evidence', () => {
  const args = input(65, 2.8);
  args.stats = { strength: { kind: 'precise', value: '696969', protected: true },
    speed: { kind: 'precise', value: '65', protected: false },
    defense: { kind: 'precise', value: '0', protected: true },
    dexterity: { kind: 'precise', value: '416', protected: false } };
  args.gyms = [{ id: 1, energy: 5, available: true, dots: { speed: 2.8, dexterity: 2.8 } }];
  args.perks = { strength: 1, speed: 1, defense: 1, dexterity: 1 };
  args.available = 10;
  args.sessionEnergy = 100;
  args.happiness = args.naturalHappinessMax = 5025;
  const caps = { maxWork: 500000, maxBytes: 4000000, maxBlocks: 100000, maxIntervals: 100000,
    maxProfiles: 10000, maxAllocations: 100000 };
  const expected = recommendNice({ ...args, energyBudget: 10, limits: { batchSize: 2, screen: caps,
    allocation: { ...caps, maxProfileWork: 250000, maxProfileBytes: 2000000, maxPathsPerOrder: 3 } } });
  const actual = createPlanner().plan(args);
  assert.equal(actual.phase, 'global');
  assert.equal(actual.status, expected.status);
  assert.deepEqual(actual.recommendation.action, expected.recommendation.action);
  assert.equal(actual.recommendation.supportingEvidence.path.status, 'supported');
  assert.equal(actual.recommendation.supportingEvidence.path.fixedEnergy, 10);
});

test('private recorded benchmarks retain the accepted covered route and recovery action',
  { skip: !process.env.GYM_RECORDED_FIXTURE || !process.env.GYM_RECOVERY_FIXTURE }, () => {
    const recorded = JSON.parse(fs.readFileSync(process.env.GYM_RECORDED_FIXTURE, 'utf8'));
    const recovery = JSON.parse(fs.readFileSync(process.env.GYM_RECOVERY_FIXTURE, 'utf8'));
    const accepted = recommendNice({ ...recorded.input, available: 10, energyBudget: 50, limits: recorded.passes[0].limits });
    assert.equal(accepted.recommendation.action.gym.id, 2);
    assert.equal(accepted.recommendation.action.count, 2);
    assert.equal(accepted.recommendation.supportingEvidence.path.fixedEnergy, 40);
    for (const [work, bytes] of [[1000000, 8000000], [100000000, 256000000]]) {
      const limits = { ...DEFAULTS, budget: { ...DEFAULTS.budget, localWork: work, localBytes: bytes },
        local: { maxWork: work, maxBytes: bytes } };
      const planner = createPlanner();
      for (const available of [5, 10, 15, 40]) {
        const near = planner.plan({ ...recorded.input, available, sessionEnergy: 150,
          naturalHappinessMax: 5025, limits });
        assert.equal(near.status, available < 10 ? 'insufficient-energy' : 'candidate');
        assert.equal(near.recommendation.action.gym.id, 2);
        assert.equal(near.recommendation.action.count, 2);
        assert.equal(near.recommendation.action.cost, 10);
        assert.equal(near.recommendation.supportingEvidence.path.fixedEnergy, 40);
        if (available !== 5) {
          assert.equal(near.budget.used.targetWork, 0);
          assert.equal(near.budget.used.localWork, 0);
        }
      }
      const far = createPlanner().plan({ ...recovery.input, available: 50, sessionEnergy: 150,
        naturalHappinessMax: 5025, limits });
      assert.equal(far.status, 'insufficient-energy');
      assert.equal(far.recommendation.action.cost, 690);
      const recoveryPlanner = createPlanner();
      const first = recoveryPlanner.plan({ ...recovery.input, available: 50, sessionEnergy: 150, naturalHappinessMax: 5025, limits });
      const cached = recoveryPlanner.plan({ ...recovery.input, available: 40, sessionEnergy: 150, naturalHappinessMax: 5025, limits });
      assert.equal(cached.recommendation.action.cost, 690);
      assert.equal(cached.budget.used.localWork, 0);
      assert.equal(cached.detail.local.status, first.detail.local.status);
      assert.deepEqual(cached.detail.local.limit, first.detail.local.limit);
      const changed = recoveryPlanner.plan({ ...recovery.input, happiness: recovery.input.happiness - 1,
        available: 40, sessionEnergy: 150, naturalHappinessMax: 5025, limits });
      assert(changed.budget.used.localWork > 0);
    }
  });

test('precision handoffs consume one ledger across coarse and precise evaluations', () => {
  const planner = createPlanner(), ledger = createPlanningBudget(DEFAULTS.budget), args = input(61);
  const coarse = planner.plan({ ...args, budgetLedger: ledger });
  assert.equal(coarse.status, 'precision-required');
  assert.equal(coarse.precision.stat, 'strength');
  assert.equal(coarse.recommendation, undefined);
  const precise = planner.plan({ ...args, stats: { ...args.stats,
    strength: { kind: 'precise', value: '61.2', protected: false } }, budgetLedger: ledger });
  assert.equal(precise.budget.used.targetWork, coarse.budget.used.targetWork);
  assert(precise.budget.used.handoffs >= 2);
  assert(precise.budget.used.localWork >= coarse.budget.used.localWork);
  const exhausted = createPlanningBudget({ ...DEFAULTS.budget, handoffs: 0 });
  const limited = createPlanner().plan({ ...args, budgetLedger: exhausted });
  assert.equal(limited.status, 'limit');
  assert.equal(limited.recommendation, undefined);
});

test('recovery-sensitive recommendation waits for the covered 10 E finish', () => {
  const args = input(62.5);
  args.stats.strength = { kind: 'precise', value: '62.5', protected: false };
  args.gyms = [gym(4.6), { ...gym(2.2), id: 2, energy: 10 }];
  args.happiness = args.naturalHappinessMax = 5025;
  args.sessionEnergy = 10;
  args.available = 5;
  const result = createPlanner().plan(args);
  assert.equal(result.status, 'insufficient-energy');
  assert.equal(result.recommendation.action.gym.id, 2);
  assert.equal(result.recommendation.recovery.status, 'covered-in-model');
});

test('exhausted precision search withholds coarse progression', () => {
  const args = { ...input(60, 1), happiness: 0, naturalHappinessMax: 0 };
  args.stats.strength = { kind: 'precise', value: '60', protected: false };
  const limits = { ...DEFAULTS, budget: { ...DEFAULTS.budget, localWork: 20000000, localBytes: 32000000 },
    local: { maxWork: 20000000, maxBytes: 32000000 } };
  const result = createPlanner().plan({ ...args, limits });
  assert.equal(result.phase, 'precision');
  assert.equal(result.status, 'search-limit');
  assert.equal(result.recommendation, undefined);
  assert.equal(result.detail.local.status, 'limit');
});

test('a long-route precision transition uses the local decision rather than a coarse batch', () => {
  const args = { ...input(60, 1), happiness: 0, naturalHappinessMax: 0 };
  args.stats.strength = { kind: 'precise', value: '60', protected: false };
  const result = createPlanner().plan(args);
  assert.equal(result.phase, 'precision');
  assert.equal(result.status, 'candidate');
  assert.equal(result.recommendation.supportingEvidence.kind, 'numerical');
  assert.equal(result.recommendation.action.count, 1);
  assert.ok(result.plan.targets.strength.recoveryGroups.length > 0);
  assert.deepEqual(result.detail.deferredRecoveryGroups, result.plan.targets.strength.recoveryGroups);
  assert.deepEqual(result.detail.local.handoffs, []);
});

test('session integrates acquisition, precision retry and stale result rejection', async () => {
  let page = { ...input(61), account: 1, view: {}, route: '/gym.php', energy: 100, energyMax: 100, success: {} };
  let resolveLog;
  const calls = [];
  const api = createNiceSession({ read: () => page, readKey: () => 'abcdefghijklmnop', now: () => 101000,
    parsePerks: () => ({ factors: { strength: 1 }, unknown: [] }), request: async path => {
      calls.push(path);
      if (path === '/v2/key/info') return { info: { selections: { user: ['basic','gym','perks','log'] },
        access: { log: { custom_permissions: false } } } };
      if (path === '/v2/user/basic') return { profile: { id: 1 } };
      if (path.startsWith('/v2/user/perks')) return { perks: Object.fromEntries(
        ['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) };
      if (path.startsWith('/v2/user/gym')) return { gym: { id: 1, unlocked_gyms: [{ id: 1, available: true }] } };
      return new Promise(resolve => { resolveLog = resolve; });
    } });
  api.enable();
  const first = api.calculate({});
  while (!resolveLog) await new Promise(resolve => setImmediate(resolve));
  resolveLog({ log: [{ id: 'one', timestamp: 100, details: { id: 5300 },
    data: { gym: 1, trains: 1, energy_used: 5, strength_before: '60.1', strength_after: 61.2 } }] });
  const retried = await first;
  assert(retried.budget.used.handoffs >= 2);
  assert(retried.budget.used.localWork > 0);
  api.invalidate();
  resolveLog = undefined;
  const pending = api.calculate({});
  while (!resolveLog) await new Promise(resolve => setImmediate(resolve));
  page = { ...page, energy: 95 };
  resolveLog({ log: [] });
  assert.equal((await pending).status, 'obsolete');
  assert.equal(calls.filter(c => c.startsWith('/v2/user/log')).length, 2);
  api.disable();
  assert.equal((await api.calculate({})).status, 'disabled');
});


test('precision-handoff selection is invariant to gym ordering and active-gym switches', () => {
  const { GYM_BY_NAME } = require('../web/gym_advisor_web');
  const gyms = [...new Map([...GYM_BY_NAME.values()].map(gym => [gym.id, { ...gym, available: true }])).values()]
    .filter(gym => gym.id <= 15).sort((a, b) => a.id - b.id);
  const values = [100100, 800, 102100, 140100];
  const names = ['strength', 'defense', 'speed', 'dexterity'];
  const observed = Object.fromEntries(names.map((name, i) => [name, { kind: 'native', value: String(values[i]), protected: name === 'defense' }]));
  const base = { stats: observed, perks: { strength: 1.1, defense: 1.1, speed: 1.1, dexterity: 1.1 },
    happiness: 4970, naturalHappinessMax: 5025, sessionEnergy: 150, available: 125 };
  const orders = [gyms, [...gyms].reverse(), [gyms[3], ...gyms.filter(g => g.id !== 4)], [gyms[4], ...gyms.filter(g => g.id !== 5)]];
  const pick = result => [result.recommendation.stat, result.recommendation.action.gym.id,
    result.recommendation.action.count, result.recommendation.action.cost];
  const baseline = createPlanner().plan({ ...base, gyms, activeGym: 1 });
  assert.equal(baseline.recommendation.precisionAfterBatch, true);
  for (const [i, order] of orders.entries()) {
    const result = createPlanner().plan({ ...base, gyms: order, activeGym: [1, 15, 4, 5][i] });
    assert.deepEqual(pick(result), pick(baseline));
  }
  const planner = createPlanner();
  const first = planner.plan({ ...base, gyms: orders[0], activeGym: 1 });
  const switched = planner.plan({ ...base, gyms: orders[2], activeGym: first.recommendation.action.gym.id });
  assert.deepEqual(pick(switched), pick(first));
  assert.equal(switched.recommendation.gymMatches, true);
  assert.equal(switched.budget.used.targetWork, 0);
  assert.equal(switched.budget.used.localWork, 0);
  const action = switched.recommendation.action;
  assert.equal(action.cost, action.count * action.gym.energy);
  const waiting = planner.plan({ ...base, gyms, activeGym: action.gym.id, available: action.cost - 1 });
  assert.equal(waiting.status, 'insufficient-energy');
  assert.equal(waiting.recommendation.affordable, false);
  assert.deepEqual(pick(waiting), pick(switched));
  const removed = planner.plan({ ...base, gyms: gyms.filter(g => g.id !== first.recommendation.action.gym.id), activeGym: 1 });
  assert.notEqual(removed.recommendation?.action?.gym?.id, first.recommendation.action.gym.id);
  assert.ok(removed.budget.used.targetWork > 0);
});
const stagedInput = () => ({
  stats: { strength: { kind: 'native', value: '100269', protected: false },
    speed: { kind: 'precise', value: '100409.96', protected: false },
    defense: { kind: 'native', value: '120532', protected: false },
    dexterity: { kind: 'native', value: '569', protected: false } },
  gyms: [{ id: 1, energy: 5, available: true, dots: { speed: 2, defense: 3, strength: 2, dexterity: 2 } },
    { id: 2, energy: 10, available: true, dots: { speed: 5, defense: 5, strength: 5, dexterity: 5 } }],
  perks: { strength: 1, speed: 1, defense: 1, dexterity: 1 }, happiness: 5000,
  naturalHappinessMax: 5025, sessionEnergy: 150, available: 50, activeGym: 1
});

test('deferred stage yields to the next supported stage and is reconsidered on changed happiness', () => {
  const planner = createPlanner(), args = stagedInput();
  const first = planner.plan(args);
  assert.equal(first.status, 'candidate'); assert.equal(first.recommendation.stat, 'defense');
  assert.equal(first.plan.targets.speed.lower, 100420);
  assert.equal(first.plan.targets.strength.unchanged, true); assert.equal(first.plan.targets.dexterity.unchanged, true);
  assert.equal(first.selection.alternativePlan.targets.strength.unchanged, true);
  assert.equal(first.selection.alternativePlan.targets.dexterity.unchanged, true);
  const next = planner.plan({ ...args, happiness: 0, naturalHappinessMax: 0 });
  assert.equal(next.status, 'candidate'); assert.equal(next.recommendation.stat, 'speed');
  assert.equal(next.plan.targets.speed.lower, first.plan.targets.speed.lower);
});

test('a supported alternative assignment keeps completed matches and explicit protections', () => {
  const args = { stats: { strength: { kind: 'native', value: '6969', protected: true },
    defense: { kind: 'native', value: '420', protected: true }, dexterity: { kind: 'native', value: '69', protected: true },
    speed: { kind: 'precise', value: '120409.96', protected: false } },
    gyms: [2, 2.4, 3.2, 3.6, 4].map((speed, i) => ({ id: i + 1, energy: 5, available: true, dots: { speed } })),
    perks: { strength: 1, speed: 1.1016, defense: 1, dexterity: 1 }, happiness: 4958, naturalHappinessMax: 5025,
    sessionEnergy: 5, available: 5, activeGym: 1 };
  const selection = require('../src/nice-long-term').selectLongTerm({ ...args, restoredHappiness: 5025, limits: DEFAULTS.selection });
  assert.equal(selection.plan.targets.speed.lower, 120420);
  assert.equal(selection.alternativePlan.targets.speed.lower, 120469);
  const planner = createPlanner(), result = planner.plan(args);
  assert.equal(result.status, 'candidate'); assert.equal(result.recommendation.stat, 'speed');
  assert.equal(result.plan.targets.speed.lower, 120469);
  const repeated = planner.plan({ ...args, available: 0 });
  assert.equal(repeated.plan.targets.speed.lower, 120469);
  assert.equal(repeated.status, 'insufficient-energy');
  for (const stat of ['strength','defense','dexterity']) assert.equal(result.plan.targets[stat].unchanged, true);
  for (const [key, used] of Object.entries(result.budget.used)) assert(used <= DEFAULTS.budget[key]);

  const retryPlanner = createPlanner(), ledger = createPlanningBudget(DEFAULTS.budget);
  const coarse = retryPlanner.plan({ ...args, budgetLedger: ledger, stats: { ...args.stats,
    speed: { kind: 'native', value: '120409', protected: false } } });
  assert.equal(coarse.status, 'precision-required');
  const precise = retryPlanner.plan({ ...args, budgetLedger: ledger });
  assert.equal(precise.status, 'candidate');
  assert.equal(precise.plan.targets.speed.lower, 120469);
  assert.equal(precise.budget.used.targetWork, coarse.budget.used.targetWork);
});

test('no eligible remaining training does not fabricate a plan', () => {
  const args = stagedInput();
  for (const stat of Object.values(args.stats)) stat.protected = true;
  const result = createPlanner().plan(args);
  assert.equal(result.recommendation, undefined);
  assert(['unresolved', 'unavailable', 'limit'].includes(result.status));
});

test('recorded beta state advances Defense while retaining completed matches',
  { skip: !process.env.GYM_WP02_RECORDING }, () => {
    const recording = JSON.parse(fs.readFileSync(process.env.GYM_WP02_RECORDING, 'utf8'));
    const args = recording.events.find(event => event.sequence === 932).data;
    const result = createPlanner().plan(args);
    assert.equal(result.status, 'candidate'); assert.equal(result.recommendation.stat, 'defense');
    assert.equal(result.plan.targets.strength.unchanged, true); assert.equal(result.plan.targets.dexterity.unchanged, true);
    assert.equal(result.plan.targets.speed.lower, 118420);
  });
for (const edition of ['web','pda']) test(`${edition} embedded planner progresses to the supported alternative stage`, async () => {
  const vm = require('node:vm');
  const source = fs.readFileSync(require('node:path').join(__dirname, `../${edition}/gym_advisor_${edition}.js`), 'utf8');
  const context = { window: {}, module: { exports: {} }, AbortController, performance };
  vm.runInNewContext(source, context);
  const api = context.module.exports.createNiceRuntime(), args = stagedInput();
  const page = { ...args, account: 1, view: {}, route: '/gym.php', energy: args.available,
    energyMax: args.sessionEnergy, success: {} };
  const session = api.createNiceSession({ read: () => page, readKey: () => 'abcdefghijklmnop', now: () => 101000,
    parsePerks: () => ({ factors: args.perks, unknown: [] }), request: async path => {
      if (path === '/v2/key/info') return { info: { selections: { user: ['basic','gym','perks','log'] }, access: { log: { custom_permissions: false } } } };
      if (path === '/v2/user/basic') return { profile: { id: 1 } };
      if (path.startsWith('/v2/user/perks')) return { perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) };
      return { gym: { id: 1, unlocked_gyms: args.gyms.map(gym => ({ id: gym.id, available: true })) } };
    } });
  session.enable(); const result = await session.calculate({});
  assert.equal(result.status, 'candidate'); assert.equal(result.recommendation.stat, 'defense');
  assert.equal(result.plan.targets.strength.unchanged, true); assert.equal(result.plan.targets.dexterity.unchanged, true);
});
test('retained wide target is completed only when the observed stat still lies inside it', () => {
  const { selectLongTerm } = require('../src/nice-long-term');
  const stats = { strength: { kind: 'native', value: '100269', protected: false },
    speed: { kind: 'native', value: '100693', protected: false },
    defense: { kind: 'native', value: '100532', protected: false },
    dexterity: { kind: 'native', value: '569', protected: false } };
  const previousPlan = { targets: {
    strength: { lower: 100269, upper: 100270, unchanged: true, count69: 1, count420: 0 },
    speed: { lower: 100690, upper: 100700, count69: 1, count420: 0 },
    defense: { lower: 169420, upper: 169421, count69: 1, count420: 1 },
    dexterity: { lower: 569, upper: 570, unchanged: true, count69: 1, count420: 0 } } };
  const args = { stats, previousPlan, gyms: [{ id: 1, energy: 5, available: true,
    dots: { strength: 2, speed: 2, defense: 2, dexterity: 2 } }],
    perks: { strength: 1, speed: 1, defense: 1, dexterity: 1 }, happiness: 5000,
    restoredHappiness: 5025, sessionEnergy: 150, limits: DEFAULTS.selection };
  const landed = selectLongTerm(args);
  assert.equal(landed.plan.targets.speed.unchanged, true);
  assert.equal(landed.plan.targets.speed.lower, 100693);
  assert.equal(landed.plan.targets.defense.lower, 169420);
  const changed = selectLongTerm({ ...args, stats: { ...stats, speed: { ...stats.speed, value: '100701' } } });
  assert.notEqual(changed.plan?.targets.speed?.lower, 100693);
});
