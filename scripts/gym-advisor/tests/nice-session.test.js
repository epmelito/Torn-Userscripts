'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const session = require('../src/nice-session');
const pda = { window: {}, module: { exports: {} }, AbortController, performance };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../pda/gym_advisor_pda.js'), 'utf8'), pda);
const editions = [require('../web/gym_advisor_web'), pda.module.exports];

const key = 'abcdefghijklmnop';
const stats = { strength: { kind: 'native', value: '66', protected: false },
  defense: { kind: 'native', value: '420', protected: true },
  speed: { kind: 'native', value: '696969', protected: true },
  dexterity: { kind: 'native', value: '0', protected: true } };
const gym = { id: 1, name: 'Example', energy: 5, available: true, dots: { strength: 2 } };
const snapshot = () => ({ account: 1, view: {}, route: '/gym.php', energy: 15, happiness: 5025,
  stats: structuredClone(stats), success: { strength: false }, gyms: [gym], activeGym: 1 });
const factors = Object.fromEntries(Object.keys(stats).map(stat => [stat, 1]));
const log = { id: 'opaque-one', timestamp: 100, details: { id: 5300 },
  data: { trains: 1, gym: 1, energy_used: 5, strength_before: '66.4', strength_after: 69.25, strength_increased: 2.85 } };

function harness(api = session, overrides = {}) {
  let page = snapshot(), time = 100250, reads = 0, logEntry = log;
  const calls = [], planned = [];
  const runtime = api.createNiceSession({
    read: () => { reads++; return page; }, readKey: () => key, now: () => time, monotonicNow: () => time,
    request: async url => {
      calls.push(url);
      if (url === '/v2/key/info') return { info: { selections: { user: ['basic','gym','perks','log'] }, access: { log: { custom_permissions: true, available: [{ category_id: 125, log_ids: [5300,5301,5302,5303] }] } } } };
      if (url === '/v2/user/basic') return { profile: { id: 1 } };
      if (url.startsWith('/v2/user/gym?')) return { gym: { id: 1, unlocked_gyms: [{ id: 1, name: 'Example', available: true }] } };
      if (url.startsWith('/v2/user/perks')) return { perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) };
      if (overrides.logRequest) return overrides.logRequest(logEntry, url);
      return { log: [logEntry] };
    },
    parsePerks: () => ({ factors, unknown: [] }),
    plan: input => { planned.push(input); return { status: 'candidate', plan: { id: 1 } }; },
    ...overrides
  });
  return { runtime, calls, planned, get reads() { return reads; }, get page() { return page; },
    set page(value) { page = value; }, set logEntry(value) { logEntry = value; }, advance: ms => { time += ms; },
    train: () => {
      runtime.trainingStarted('strength', { gym, count: 1, cost: 5 });
      time += 250;
      page = { ...page, energy: 10, success: { strength: true }, stats: { ...page.stats, strength: { ...page.stats.strength, value: '69' } } };
      runtime.recordTraining('strength');
    } };
}

test('standalone Web/PDA generated engines match their maintained sources and session interface', async () => {
  execFileSync(process.execPath, [path.join(__dirname, '../embed-nice.js'), '--check']);
  for (const edition of editions) {
    const api = edition.createNiceRuntime();
    const h = harness(api);
    assert.equal((await h.runtime.calculate({ horizon: 10 })).status, 'disabled');
    assert.equal(h.reads, 0);
    assert.equal(h.calls.length, 0);
    h.runtime.enable();
    assert.equal((await h.runtime.calculate({ horizon: 10 })).status, 'candidate');
    assert.equal(h.planned[0].stats.strength.kind, 'native');
    assert.deepEqual(h.calls, ['/v2/key/info', '/v2/user/basic', '/v2/user/perks?timestamp=100250', '/v2/user/gym?timestamp=100250']);
    await h.runtime.calculate({ horizon: 10 });
    assert.equal(h.calls.length, 4);
    assert.deepEqual(h.planned[1].previousPlan, { id: 1 });
    h.runtime.disable();
    assert.equal(h.runtime.observe(), null);
  }
});

test('invalidating a previously fresh session requires renewed acquisition', async () => {
  for (const edition of editions) {
    const h = harness(edition.createNiceRuntime());
    h.runtime.enable(); assert.equal((await h.runtime.calculate({ horizon: 10 })).status, 'candidate');
    assert.equal(h.runtime.evidenceFresh(), true);
    h.runtime.invalidate();
    assert.equal(h.runtime.evidenceFresh(), false);
    assert.equal((await h.runtime.calculate({ horizon: 10 })).status, 'candidate');
    assert.equal(h.calls.filter(url => url === '/v2/key/info').length, 2);
    assert.equal(h.runtime.evidenceFresh(), true);
  }
});

test('settlement log candidate validation is independent of the animated display and rejects ambiguous evidence', () => {
  const action = { account: 1, stat: 'strength', gym: 1, count: 1, energyUsed: 5,
    beforeInteger: '66', dispatchedAt: 100, previousId: 'earlier' };
  const candidate = { ...log, id: 'later', timestamp: 101 };
  assert.deepEqual(session.validateSettlementLog({ log: [candidate] }, action, 102),
    { id: 'later', at: 101, stat: 'strength', before: '66.4', value: '69.25', finalInteger: '69' });
  for (const entry of [
    { ...candidate, timestamp: 100 }, { ...candidate, timestamp: 103 },
    { ...candidate, id: 'earlier' }, { ...candidate, details: { id: 5302 } },
    { ...candidate, data: { ...candidate.data, gym: 2 } },
    { ...candidate, data: { ...candidate.data, trains: 2 } },
    { ...candidate, data: { ...candidate.data, energy_used: 10 } },
    { ...candidate, data: { ...candidate.data, strength_before: '65.4' } },
    { ...candidate, data: { ...candidate.data, strength_after: 69 } }
  ]) assert.equal(session.validateSettlementLog({ log: [entry] }, action, 102), null);
  assert.equal(session.validateSettlementLog({ log: [candidate, candidate] }, action, 102), null);
  assert.equal(session.validateSettlementLog({ log: [candidate] }, { ...action, account: null }, 102), null);
});

for (const edition of editions) test('settlement acquisition retains candidates without independently established action ownership', async () => {
  const api = edition.createNiceRuntime(), h = harness(api);
  h.page.stats.speed.value = '6969';
  h.logEntry = { ...log, id: 'baseline', timestamp: 99, data: { ...log.data, strength_before: '65.10000000', strength_after: 66.15 } };
  h.runtime.enable(); await h.runtime.calculate({ preciseStat: 'strength' });
  assert(h.runtime.trainingStarted('strength', { gym, count: 1, cost: 5 }));
  h.advance(2000); h.logEntry = { ...log, id: 'action', timestamp: 101,
    data: { ...log.data, strength_before: '66.15000000', strength_after: 69.25 } };
  assert.equal((await h.runtime.calculate({})).status, 'awaiting-training-outcome');
  assert.equal(h.runtime.settlementStatus.status, 'awaiting-execution');
  assert.equal(h.runtime.settlementStatus.finalInteger, null);
  assert.equal(h.runtime.hasTrainingIntent, true); assert.equal(h.runtime.evidenceFresh(), false);
  assert.equal(h.runtime.trainingStarted('strength', { gym, count: 1, cost: 5 }), false);
  const count = h.calls.length; await h.runtime.calculate({}); assert.equal(h.calls.length, count);
  h.logEntry = { ...log, id: 'conflict', timestamp: 101, data: { ...log.data, strength_before: '66.15000000', strength_after: 70.25 } };
  assert(h.runtime.requestSettlementCheck());
  assert.equal((await h.runtime.calculate({})).status, 'awaiting-training-outcome');
  assert.equal(h.runtime.settlementStatus.finalInteger, null);
});
test('settlement acquisition rejects ambiguous log timing and mismatched exact pre-train values', async () => {
  for (const bad of ['same-second', 'wrong-before', 'old-id']) {
    const h = harness(); h.page.stats.speed.value = '6969';
    h.logEntry = { ...log, id: 'baseline', timestamp: 99, data: { ...log.data, strength_before: '65.100', strength_after: 66.15 } };
    h.runtime.enable(); await h.runtime.calculate({ preciseStat: 'strength' });
    assert(h.runtime.trainingStarted('strength', { gym, count: 1, cost: 5 })); h.advance(2000);
    h.logEntry = { ...log, id: bad === 'old-id' ? 'baseline' : 'action', timestamp: bad === 'same-second' ? 100 : 101,
      data: { ...log.data, strength_before: bad === 'wrong-before' ? '66.160' : '66.150', strength_after: 69.25 } };
    await h.runtime.calculate({}); assert.equal(h.runtime.settlementStatus.status, 'awaiting-execution');
  }
});
test('settlement acquisition survives animation and rejects an obsolete account response', async () => {
  for (const changeAccount of [false, true]) {
    let resolveLog, n = 0;
    const h = harness(session, { logRequest: entry => ++n === 1 ? { log: [entry] } : new Promise(resolve => { resolveLog = resolve; }) });
    h.page.stats.speed.value = '6969';
    h.logEntry = { ...log, id: 'baseline', timestamp: 99, data: { ...log.data, strength_before: '65.100', strength_after: 66.15 } };
    h.runtime.enable(); await h.runtime.calculate({ preciseStat: 'strength' });
    assert(h.runtime.trainingStarted('strength', { gym, count: 1, cost: 5 })); h.advance(2000);
    const pending = h.runtime.calculate({});
    h.page = { ...h.page, account: changeAccount ? 2 : 1, energy: 10,
      stats: { ...h.page.stats, strength: { ...h.page.stats.strength, value: '67' } } };
    h.runtime.observe();
    if (!changeAccount) await h.runtime.calculate({});
    assert.equal(n, 2);
    resolveLog({ log: [{ ...log, id: 'action', timestamp: 101, data: { ...log.data, strength_before: '66.150', strength_after: 69.25 } }] });
    await pending;
    if (changeAccount) { h.page = { ...h.page, account: 1 }; h.runtime.observe(); }
    assert.equal(h.runtime.settlementStatus.status, changeAccount ? 'unresolved' : 'awaiting-execution');
    assert.equal(h.runtime.hasTrainingIntent, true);
  }
});

test('settlement acquisition rejects late responses after key or mode changes', async () => {
  for (const change of ['key', 'mode']) {
    let resolveLog, n = 0, currentKey = key;
    const h = harness(session, { readKey: () => currentKey,
      logRequest: entry => ++n === 1 ? { log: [entry] } : new Promise(resolve => { resolveLog = resolve; }) });
    h.page.stats.speed.value = '6969';
    h.logEntry = { ...log, id: 'baseline', timestamp: 99, data: { ...log.data, strength_before: '65.100', strength_after: 66.15 } };
    h.runtime.enable(); await h.runtime.calculate({ preciseStat: 'strength' });
    assert(h.runtime.trainingStarted('strength', { gym, count: 1, cost: 5 })); h.advance(2000);
    const pending = h.runtime.calculate({});
    if (change === 'key') { currentKey = 'ponmlkjihgfedcba'; h.runtime.observe(); }
    else { h.runtime.disable(); h.runtime.enable(); h.runtime.observe(); }
    resolveLog({ log: [{ ...log, id: 'action', timestamp: 101, data: { ...log.data, strength_before: '66.150', strength_after: 69.25 } }] });
    await pending;
    assert.equal(h.runtime.settlementStatus.status, 'awaiting-execution');
    assert.equal(h.runtime.requestSettlementCheck(), false);
    assert.equal(h.runtime.hasTrainingIntent, true);
  }
});
test('settlement without a verified precise pre-action anchor makes no log request', async () => {
  const h = harness(); h.runtime.enable(); await h.runtime.calculate({});
  assert(h.runtime.trainingStarted('strength', { gym, count: 1, cost: 5 }));
  const count = h.calls.length; h.advance(2000); await h.runtime.calculate({});
  assert.equal(h.calls.length, count); assert.equal(h.runtime.settlementStatus.status, 'awaiting-execution');
});

for (const edition of editions) test('unresolved training recovers current precision without asserting action ownership', async () => {
  const h = harness(edition.createNiceRuntime()); h.page.stats.speed.value = '6969';
  h.runtime.enable(); await h.runtime.calculate({}); const plans = h.planned.length;
  assert(h.runtime.trainingStarted('strength', { gym, count: 1, cost: 5 }));
  h.advance(30000); assert.equal((await h.runtime.calculate({})).status, 'training-outcome-unresolved');
  assert.equal(h.runtime.acknowledgeTraining(), false);
  h.logEntry = { ...log, id: 'later', timestamp: 101, data: { ...log.data, strength_before: '66.4', strength_after: 69.25 } };
  assert(h.runtime.requestSettlementCheck()); await h.runtime.calculate({});
  assert.equal(h.runtime.recoveryReady, false); assert.equal(h.planned.length, plans);
  assert.equal(h.runtime.acknowledgeTraining(), false);
  h.advance(1); h.page = { ...h.page, energy: 10, stats: { ...h.page.stats, strength: { ...h.page.stats.strength, value: '69' } } };
  h.runtime.observe(); assert.equal(h.runtime.recoveryReady, true);
  assert.equal(h.runtime.acknowledgeTraining(), true); assert.equal(h.runtime.hasTrainingIntent, false);
  assert.equal((await h.runtime.calculate({})).status, 'candidate');
  assert.equal(h.planned.at(-1).stats.strength.value, '69.25');
});
test('current precision recovery rejects stale evidence and later contradictions', async () => {
  const h = harness(); h.runtime.enable(); await h.runtime.calculate({});
  assert(h.runtime.trainingStarted('strength', { gym, count: 1, cost: 5 })); h.advance(30000);
  await h.runtime.calculate({}); assert(h.runtime.requestSettlementCheck());
  await h.runtime.calculate({}); h.advance(1); h.runtime.observe();
  assert.equal(h.runtime.recoveryReady, false); assert.equal(h.runtime.acknowledgeTraining(), false);
  h.logEntry = { ...log, id: 'later', timestamp: 101 }; assert(h.runtime.requestSettlementCheck());
  await h.runtime.calculate({}); h.advance(1);
  h.page = { ...h.page, stats: { ...h.page.stats, strength: { ...h.page.stats.strength, value: '69' } } };
  h.runtime.observe(); assert.equal(h.runtime.recoveryReady, true);
  h.page = { ...h.page, stats: { ...h.page.stats, strength: { ...h.page.stats.strength, value: '70' } } };
  h.runtime.observe(); assert.equal(h.runtime.recoveryReady, false); assert.equal(h.runtime.acknowledgeTraining(), false);
});

test('same-integer recovery invalidates old precision and uses the newer fractional value', async () => {
  const h = harness(); h.page.stats.speed.value = '6969';
  h.logEntry = { ...log, id: 'baseline', timestamp: 99, data: { ...log.data, strength_before: '65.100', strength_after: 66.15 } };
  h.runtime.enable(); await h.runtime.calculate({ preciseStat: 'strength' });
  assert(h.runtime.trainingStarted('strength', { gym, count: 1, cost: 5 })); h.advance(30000);
  await h.runtime.calculate({}); h.logEntry = { ...log, id: 'later', timestamp: 101,
    data: { ...log.data, strength_before: '66.150', strength_after: 66.25 } };
  assert(h.runtime.requestSettlementCheck()); await h.runtime.calculate({});
  assert.equal(h.runtime.recoveryReady, false); h.advance(1); h.runtime.observe();
  assert(h.runtime.acknowledgeTraining()); await h.runtime.calculate({});
  assert.equal(h.planned.at(-1).stats.strength.value, '66.25');
});
test('current precision recovery discards responses after account, key, mode or view changes', async () => {
  for (const change of ['account', 'key', 'mode', 'view']) {
    let resolveLog, currentKey = key;
    const h = harness(session, { readKey: () => currentKey, logRequest: () => new Promise(resolve => { resolveLog = resolve; }) });
    h.page.stats.speed.value = '6969'; h.runtime.enable(); await h.runtime.calculate({});
    assert(h.runtime.trainingStarted('strength', { gym, count: 1, cost: 5 })); h.advance(30000);
    await h.runtime.calculate({}); assert(h.runtime.requestSettlementCheck()); const pending = h.runtime.calculate({});
    if (change === 'account') h.page = { ...h.page, account: 2 };
    if (change === 'key') currentKey = 'ponmlkjihgfedcba';
    if (change === 'view') h.page = { ...h.page, view: {} };
    if (change === 'mode') { h.runtime.disable(); h.runtime.enable(); }
    h.runtime.observe();
    resolveLog({ log: [{ ...log, id: 'later', timestamp: 101 }] }); await pending;
    if (change === 'account') { h.page = { ...h.page, account: 1 }; h.runtime.observe(); }
    h.advance(1); h.runtime.observe();
    assert.equal(h.runtime.recoveryReady, false, change);
    assert.equal(h.runtime.acknowledgeTraining(), false, change);
    assert.equal(h.runtime.hasTrainingIntent, true, change);
  }
});

test('recovered precision cannot bypass a changed key or reauthorize an obsolete plan', async () => {
  let currentKey = key;
  const h = harness(session, { readKey: () => currentKey }); h.page.stats.speed.value = '6969';
  h.runtime.enable(); await h.runtime.calculate({});
  assert(h.runtime.trainingStarted('strength', { gym, count: 1, cost: 5 })); h.advance(30000);
  await h.runtime.calculate({}); h.logEntry = { ...log, id: 'later', timestamp: 101 };
  assert(h.runtime.requestSettlementCheck()); await h.runtime.calculate({}); h.advance(1);
  h.page = { ...h.page, stats: { ...h.page.stats, strength: { ...h.page.stats.strength, value: '69' } } };
  h.runtime.observe(); assert(h.runtime.acknowledgeTraining());
  const count = h.planned.length; currentKey = '';
  assert.equal((await h.runtime.calculate({})).status, 'missing-api-key');
  assert.equal(h.planned.length, count); assert.equal(h.runtime.evidenceFresh(), false);
});

test('a later normal-mode dispatch advances the recovery freshness barrier', async () => {
  const h = harness(); h.page.stats.speed.value = '6969'; h.runtime.enable(); await h.runtime.calculate({});
  assert(h.runtime.trainingStarted('strength', { gym, count: 1, cost: 5 })); h.advance(30000);
  h.runtime.disable(); h.runtime.noteExternalTraining('strength', 1); h.runtime.enable();
  await h.runtime.calculate({}); h.logEntry = { ...log, id: 'old', timestamp: 120 };
  assert(h.runtime.requestSettlementCheck()); await h.runtime.calculate({}); h.advance(1);
  h.page = { ...h.page, stats: { ...h.page.stats, strength: { ...h.page.stats.strength, value: '69' } } };
  h.runtime.observe(); assert.equal(h.runtime.recoveryReady, false); assert.equal(h.runtime.acknowledgeTraining(), false);
});

test('current precision recovery rejects contradictory identity and same-second log ordering', async () => {
  for (const variant of ['changed-value', 'same-second']) {
    const h = harness(); h.page.stats.speed.value = '6969'; h.runtime.enable(); await h.runtime.calculate({});
    assert(h.runtime.trainingStarted('strength', { gym, count: 1, cost: 5 })); h.advance(30000);
    await h.runtime.calculate({}); h.logEntry = { ...log, id: 'later', timestamp: 101 };
    assert(h.runtime.requestSettlementCheck()); await h.runtime.calculate({});
    h.logEntry = { ...log, id: variant === 'same-second' ? 'another' : 'later', timestamp: 101,
      data: { ...log.data, strength_after: variant === 'changed-value' ? 69.5 : 69.25 } };
    assert(h.runtime.requestSettlementCheck()); await h.runtime.calculate({}); h.advance(1);
    h.page = { ...h.page, stats: { ...h.page.stats, strength: { ...h.page.stats.strength, value: '69' } } };
    h.runtime.observe(); assert.equal(h.runtime.recoveryReady, false); assert.equal(h.runtime.acknowledgeTraining(), false);
    h.logEntry = { ...log, id: 'later', timestamp: 101 };
    assert(h.runtime.requestSettlementCheck()); await h.runtime.calculate({}); h.advance(1); h.runtime.observe();
    assert.equal(h.runtime.recoveryReady, false);
  }
});

test('current-state recovery retains unresolved diagnostic outcome', async () => {
  const diagnostics = require('../src/diagnostics').createDiagnostics(); diagnostics.enable();
  const h = harness(session, { diagnostics }); h.page.stats.speed.value = '6969'; h.runtime.enable(); await h.runtime.calculate({});
  assert(h.runtime.trainingStarted('strength', { gym, count: 1, cost: 5 })); h.advance(30000);
  await h.runtime.calculate({}); h.logEntry = { ...log, id: 'later', timestamp: 101 };
  assert(h.runtime.requestSettlementCheck()); await h.runtime.calculate({}); h.advance(1);
  h.page = { ...h.page, stats: { ...h.page.stats, strength: { ...h.page.stats.strength, value: '69' } } };
  h.runtime.observe(); assert(h.runtime.acknowledgeTraining());
  const events = JSON.parse(diagnostics.exportJSON()).events;
  assert(events.some(event => event.type === 'training' && event.data.status === 'unresolved'));
  assert(events.some(event => event.type === 'precision' && event.data.status === 'accepted'));
  assert(!events.some(event => event.type === 'training' && event.data.status === 'confirmed'));
});

test('native normalization accepts exact digits and only the active usable catalogue entry', () => {
  assert.equal(session.nativeDigits('9,007,199,254,740,993.23'), '9007199254740993');
  for (const bad of ['12.3k', '12,34', 'NaN', '12 E', '1e6', '123,']) assert.equal(session.nativeDigits(bad), null);
  const control = { disabled: true, textContent: 'Train' };
  const makeTile = value => ({ classList: Object.assign([], { contains: () => false }), querySelector: selector => selector === '.tt-stat-checkbox'
    ? null : { textContent: value }, querySelectorAll: () => [control] });
  const root = { innerText: 'Welcome to Example! You have 10 / 100 energy available',
    querySelector: () => makeTile('1,001.2') };
  const doc = { visibilityState: 'visible', hasFocus: () => true,
    querySelector: selector => selector === '#gymroot' ? root : { textContent: '5,500 / 5,025' } };
  const catalogue = new Map([['example', { ...gym, available: false }], ['owned', { ...gym, id: 2 }]]);
  const input = { document: doc, location: { pathname: '/gym.php' }, catalogue,
    disabledByAdvisor: new WeakMap([[control, { wasDisabled: false }]]), account: 1 };
  const normalized = session.readNativeGym(input);
  assert.equal(normalized.happiness, 5500);
  assert.equal(normalized.naturalHappinessMax, 5025);
  assert.equal(normalized.energyMax, 100);
  assert.equal(normalized.stats.strength.value, '1001');
  control.textContent = ''; control.value = 'Train';
  assert.ok(session.readNativeGym(input));
  control.value = 'Other';
  assert.equal(session.readNativeGym(input), null);
  control.textContent = 'Train';
  assert.equal(normalized.stats.strength.protected, false);
  assert.deepEqual(normalized.gyms.map(g => [g.id, g.available]), [[1, true]]);
  assert.equal(session.readNativeGym({ ...input, disabledByAdvisor: new WeakMap() }).stats.strength.protected, false);
  assert.equal(session.readNativeGym({ ...input, account: undefined }), null);
  doc.querySelector = selector => selector === '#gymroot' ? root : null;
  assert.equal(session.readNativeGym(input), null);
  doc.visibilityState = 'hidden';
  assert.equal(session.readNativeGym(input), null);
});

test('expired perks are refreshed on demand and partial perk data blocks planning', async () => {
  const h = harness();
  h.runtime.enable();
  await h.runtime.calculate({ horizon: 10 });
  h.advance(15 * 60 * 1000);
  assert.equal(h.calls.length, 4);
  await h.runtime.calculate({ horizon: 10 });
  assert.equal(h.calls.length, 6);
  const partial = harness(session, { parsePerks: () => ({ factors, unknown: ['unparsed'] }) });
  partial.runtime.enable();
  assert.equal((await partial.runtime.calculate({})).status, 'perks-unverified');
  assert.equal(partial.planned.length, 0);
});

test('historical matching log supplies precision only on demand', async () => {
  const h = harness(); h.page.stats.speed.value = '6969'; h.page.stats.strength.value = '69';
  h.runtime.enable();
  await h.runtime.calculate({ horizon: 10 });
  assert.equal(h.planned.at(-1).stats.strength.kind, 'native');
  assert.equal(h.calls.length, 4);
  await h.runtime.calculate({ horizon: 10, preciseStat: 'strength' });
  assert.equal(h.planned.at(-1).stats.strength.value, '69.25');
  assert.equal(h.calls.length, 5);
  await h.runtime.calculate({ horizon: 10, preciseStat: 'strength' });
  assert.equal(h.calls.length, 5);
  h.page = { ...h.page, energy: 5 };
  await h.runtime.calculate({ horizon: 10, preciseStat: 'strength' });
  assert.equal(h.calls.length, 5);
  assert.equal(h.planned.at(-1).stats.strength.value, '69.25');
  const wrongAccount = harness(session, { request: async url => url === '/v2/key/info' ? { info: { selections: { user: ['basic','gym','perks','log'] }, access: { log: { custom_permissions: false } } } } : ({ profile: { id: 2 } }) });
  wrongAccount.runtime.enable();
  assert.equal((await wrongAccount.runtime.calculate({})).status, 'account-unverified');
});

test('log validation rejects malformed, mismatched and stale records', () => {
  const page = snapshot(); page.stats.strength.value = '69';
  const validate = (entries, barrier, outcome) => session.validateGymLog({ log: entries }, 'strength', page, outcome ? { ...barrier, outcome } : barrier, 102);
  assert.equal(validate([log]).value, '69.25');
  for (const entry of [{ ...log, id: '' }, { ...log, timestamp: 103 },
    { ...log, details: { id: 5301 } }, { ...log, data: { ...log.data, energy_used: 0 } },
    { ...log, data: { ...log.data, strength_after: 70.1 } }, { ...log, data: { ...log.data, strength_before: 'bad' } },
    { ...log, data: { ...log.data, strength_after: 69 } }]) assert.equal(validate([entry]), null);
  assert.equal(validate([log, log]), null);
  assert.equal(validate([log], { at: 100 }), null);
  assert.equal(validate([log], { at: 99, previousId: log.id }), null);
  assert.equal(validate([log], null, { stat: 'strength', account: 1, gym: 2, count: 1, energyUsed: 5, before: '66', to: 101 }), null);
});

test('late responses are discarded on route, account, state, and mode changes', async () => {
  for (const change of [h => { h.page = { ...h.page, route: '/index.php' }; },
    h => { h.page = { ...h.page, account: 2 }; },
    h => { h.page = { ...h.page, happiness: 5024 }; },
    h => { h.runtime.disable(); }]) {
    let finish, signal;
    const h = harness(session, { request: (_url, _key, inputSignal) => {
      signal = inputSignal;
      return new Promise(resolve => { finish = resolve; });
    } });
    h.runtime.enable();
    const pending = h.runtime.calculate({});
    change(h);
    h.runtime.observe();
    assert.equal(signal.aborted, true);
    assert.equal((await pending).status, 'obsolete');
    finish({ profile: { id: 1 } });
    assert.equal(h.planned.length, 0);
  }
});

test('permission checks accept compatible keys and reject missing selections or log types', () => {
  const info = { selections: { user: ['basic', 'gym', 'perks', 'log'] }, access: { log: { custom_permissions: true, available: [{ category_id: 125, log_ids: [5300, 5301, 5302, 5303, 5310] }] } } };
  assert.equal(session.validatePermissions(info), true);
  assert.equal(session.validatePermissions({ info }), true);
  assert.equal(session.validatePermissions({ ...info, selections: { user: ['perks'] } }, 'normal'), true);
  assert.equal(session.validatePermissions({ ...info, selections: { user: ['perks'] } }), false);
  assert.equal(session.validatePermissions({ ...info, access: { log: { custom_permissions: true, available: [{ log_ids: [5300] }] } } }), false);
  assert.equal(session.validatePermissions({ ...info, access: { log: { custom_permissions: false } } }), true);
  assert.equal(session.validatePermissions({ ...info, access: {} }), false);
});

test('energy-only changes reuse account, permission, perk and gym acquisition', async () => {
  const h = harness(); h.runtime.enable();
  assert.equal((await h.runtime.calculate({ horizon: 10 })).status, 'candidate');
  h.page = { ...h.page, energy: 10 };
  assert.equal((await h.runtime.calculate({ horizon: 10 })).status, 'candidate');
  assert.equal(h.calls.length, 4);
});

for (const edition of editions) test('transient missing and replaced views retain planning evidence but revalidate the gym', async () => {
  const api = edition.createNiceRuntime(), diagnostics = api.createDiagnostics(); diagnostics.enable();
  const second = { ...gym, id: 2, name: 'Other', dots: { strength: 3 } };
  let page = { ...snapshot(), energy: 100, energyMax: 150, naturalHappinessMax: 5025, gyms: [gym, second] };
  const calls = []; let gymAvailable = true;
  const runtime = api.createNiceSession({ read: () => page, readKey: () => key, diagnostics, now: () => 100250,
    parsePerks: () => ({ factors, unknown: [] }), request: async url => {
      calls.push(url);
      if (url === '/v2/key/info') return { info: { selections: { user: ['basic','gym','perks','log'] }, access: { log: { custom_permissions: false } } } };
      if (url === '/v2/user/basic') return { profile: { id: 1 } };
      if (url.startsWith('/v2/user/perks')) return { perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) };
      if (url.startsWith('/v2/user/gym')) return { gym: { id: page.activeGym, unlocked_gyms: [{ id: 1, available: true }, { id: 2, available: gymAvailable }] } };
      return { log: [] };
    } });
  runtime.enable(); await runtime.calculate({}); assert.equal(runtime.evidenceFresh(), true);
  for (const id of [2, 1, 2]) {
    const before = page; page = null;
    for (let i = 0; i < 3; i++) assert.equal(runtime.observe(), null);
    assert.equal(runtime.evidenceFresh(), false);
    page = { ...before, view: {}, activeGym: id };
    runtime.observe(); assert.equal(runtime.evidenceFresh(), false);
    await runtime.calculate({}); assert.equal(runtime.evidenceFresh(), true);
  }
  const events = JSON.parse(diagnostics.exportJSON()).events;
  assert.equal(events.filter(e => e.type === 'lifecycle' && e.data.status === 'reset').length, 0);
  assert.equal(calls.filter(url => url === '/v2/user/basic').length, 1);
  assert.equal(calls.filter(url => url.startsWith('/v2/user/gym')).length, 4);
  assert.equal(events.filter(e => e.type === 'planner_input' && e.data.source === 'calculated').length, 4);
  assert.equal(events.filter(e => e.type === 'decision' && e.data.cache === 'fresh').length, 1);
  assert.equal(events.filter(e => e.type === 'decision' && e.data.cache === 'retained').length, 3);
  page = { ...page, view: {} }; runtime.observe(); assert.equal(runtime.evidenceFresh(), false);
  gymAvailable = false;
  assert.equal((await runtime.calculate({})).status, 'gyms-unverified');
  assert.equal(runtime.evidenceFresh(), false);
  assert.equal(calls.filter(url => url.startsWith('/v2/user/gym')).length, 5);
});

for (const edition of editions) test('a transient loss aborts obsolete work and genuine identity changes discard retained evidence', async () => {
  let currentKey = key, finish, delay = true;
  const api = edition.createNiceRuntime(), h = harness(api, { readKey: () => currentKey, request: async url => {
    if (delay) return new Promise(resolve => { finish = resolve; });
    if (url === '/v2/key/info') return { info: { selections: { user: ['basic','gym','perks','log'] }, access: { log: { custom_permissions: false } } } };
    if (url === '/v2/user/basic') return { profile: { id: h.page.account } };
    if (url.startsWith('/v2/user/perks')) return { perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) };
    return { gym: { id: 1, unlocked_gyms: [{ id: 1, available: true }] } };
  } });
  h.runtime.enable(); const old = h.runtime.calculate({}); const before = h.page;
  h.page = null; h.runtime.observe(); h.page = { ...before, view: {} }; delay = false;
  finish({ info: { selections: { user: ['basic','gym','perks','log'] }, access: { log: { custom_permissions: false } } } });
  assert.equal((await old).status, 'obsolete'); assert.equal(h.planned.length, 0);
  assert.equal((await h.runtime.calculate({})).status, 'candidate');
  for (const change of [() => { currentKey = 'ponmlkjihgfedcba'; }, () => { h.page = { ...h.page, route: '/other-gym' }; }, () => { h.page = { ...h.page, account: 2 }; }]) {
    change(); h.runtime.observe(); assert.equal(h.runtime.evidenceFresh(), false);
    assert.equal((await h.runtime.calculate({})).status, 'candidate');
  }
});

for (const edition of editions) test('a route or credential change during missing view invalidates immediately', async () => {
  for (const changed of ['route', 'key']) {
    let route = '/gym.php', activeKey = key;
    const api = edition.createNiceRuntime(), diagnostics = api.createDiagnostics(); diagnostics.enable();
    const h = harness(api, { diagnostics, readRoute: () => route, readKey: () => activeKey });
    h.runtime.enable(); await h.runtime.calculate({});
    const before = h.page; h.page = null;
    if (changed === 'route') route = '/elsewhere'; else activeKey = 'ponmlkjihgfedcba';
    h.runtime.observe(); h.runtime.observe(); assert.equal(h.runtime.evidenceFresh(), false);
    assert.equal(JSON.parse(diagnostics.exportJSON()).events.filter(e => e.type === 'lifecycle' && e.data.status === 'reset').length, 1);
    h.page = { ...before, route, view: {} }; await h.runtime.calculate({});
    assert.equal(h.calls.filter(url => url === '/v2/user/basic').length, 2);
  }
});

test('all eight perk categories must be present even if empty', async () => {
  const h = harness(session, { request: async url => {
    if (url === '/v2/key/info') return { selections: { user: ['basic','gym','perks','log'] }, access: { log: { custom_permissions: false } } };
    if (url === '/v2/user/basic') return { profile: { id: 1 } };
    return { perks: { faction: [] } };
  } });
  h.runtime.enable();
  assert.equal((await h.runtime.calculate({ horizon: 10 })).status, 'perks-unverified');
  assert.equal(h.planned.length, 0);
});

test('dedicated key overrides PDA key only when valid', () => {
  for (const edition of editions) {
    assert.equal(edition.selectGymKey('abcdefghijklmnop', '1234567890abcdef'), 'abcdefghijklmnop');
    assert.equal(edition.selectGymKey('', '1234567890abcdef'), '1234567890abcdef');
    assert.equal(edition.selectGymKey('invalid', 'invalid'), '');
  }
});

test('native gym and protection signals do not confuse affordability, advisor lock, or stat lock', () => {
  const control = { disabled: true, textContent: 'Train' };
  let lock = false, checked = false;
  const tile = { classList: Object.assign(['locked___x', 'tga-blocked'], { contains: name => name === 'tt-gym-locked' && lock }),
    querySelector: selector => selector === '.tt-stat-checkbox' ? { checked } : { textContent: '100' }, querySelectorAll: () => [control] };
  const button = (id, modifier = '') => ({ classList: ['gymButton___x', ...(modifier ? [modifier + '___x'] : [])], querySelectorAll: () => [{ className: 'gym-' + id }] });
  const root = { innerText: 'Welcome to Example! You have 0 / 100 energy available', querySelector: () => tile,
    querySelectorAll: () => [button(1, 'active'), button(2), button(25, 'new')] };
  const doc = { visibilityState: 'visible', hasFocus: () => true, querySelector: selector => selector === '#gymroot' ? root : { textContent: '5,025 / 5,025' } };
  const catalogue = new Map([['example', { ...gym }], ['other', { ...gym, id: 2, name: 'Other' }], ['special', { ...gym, id: 25, name: 'Special' }]]);
  const args = { document: doc, location: { pathname: '/loader2.php', search: '?sid=gym' }, catalogue, account: 1 };
  let result = session.readNativeGym(args);
  assert.deepEqual(result.gyms.map(g => g.id), [1, 2]);
  assert.equal(result.stats.strength.protected, false);
  assert.equal(result.restrictions.strength.native, true);
  root.innerText = 'Welcome to Other! You have 0 / 100 energy available';
  assert.equal(session.readNativeGym(args), null);
  root.querySelectorAll = () => [button(1), button(2, 'active'), button(25, 'new')];
  result = session.readNativeGym(args);
  assert.equal(result.activeGym, 2);
  assert.deepEqual(result.gyms.map(g => g.id), [1, 2]);
  root.innerText = 'Welcome to Example! You have 0 / 100 energy available';
  root.querySelectorAll = () => [button(1, 'active'), button(2), button(25, 'new')];
  lock = true; checked = true; result = session.readNativeGym(args);
  assert.equal(result.stats.strength.protected, true);
  checked = false; result = session.readNativeGym(args);
  assert.equal(result.stats.strength.protected, false);
});

test('native gym identity uses the active Woody icon and fails closed on conflicting evidence', () => {
  const woody = { ...gym, id: 3, name: "Woody's Workout" }, other = { ...gym, id: 24, name: "George's" };
  const catalogue = new Map([["woody's workout", woody], ["george's", other]]);
  const button = (id, state = 'active____k39r') => ({ classList: ['gymButton___t_KqU', state],
    querySelectorAll: () => [{ className: `gymIcon___d4c6t gym-${id}___PCGvv` }] });
  const tile = { classList: Object.assign([], { contains: () => false }), querySelector: selector =>
    selector === '.tt-stat-checkbox' ? null : { textContent: '100' }, querySelectorAll: () => [{ textContent: 'Train' }] };
  const root = { innerText: "Welcome to Woody's Workout Club! You have 10 / 100 energy available", buttons: [button(3)],
    querySelector: () => tile, querySelectorAll() { return this.buttons; } };
  const document = { visibilityState: 'visible', hasFocus: () => true,
    querySelector: selector => selector === '#gymroot' ? root : { textContent: '5,025 / 5,025' } };
  const args = { document, location: { pathname: '/gym.php' }, catalogue, account: 1 };
  assert.equal(session.readNativeGym(args).activeGym, 3);
  root.buttons = [button(3), button(24)]; assert.equal(session.readNativeGym(args), null);
  root.buttons = [button(999)]; assert.equal(session.readNativeGym(args), null);
  root.buttons = [button(3)]; root.innerText = "Welcome to George's! You have 10 / 100 energy available";
  assert.equal(session.readNativeGym(args), null);
  root.buttons = []; assert.equal(session.readNativeGym(args).activeGym, 24);
  root.buttons = [button(24, 'locked___abc')]; assert.equal(session.readNativeGym(args), null);
});

test('both edition catalogues reject Woody and Complete Cardio switching conflicts', () => {
  const button = id => ({ classList: ['gymButton___t_KqU', 'active____k39r'],
    querySelectorAll: () => [{ className: `gymIcon___d4c6t gym-${id}___PCGvv` }] });
  const previousWindow = global.window; global.window = {};
  try { for (const edition of ['web', 'pda']) {
    const catalogue = require(`../${edition}/gym_advisor_${edition}.js`).GYM_BY_NAME;
    const root = { buttons: [button(14)], querySelectorAll() { return this.buttons; } };
    assert.equal(session.resolveNativeGym(root, catalogue, "Welcome to Woody's Workout Club!"), null);
    root.buttons = [button(3)];
    assert.equal(session.resolveNativeGym(root, catalogue, 'Welcome to Complete Cardio!'), null);
    root.buttons = [];
    assert.equal(session.resolveNativeGym(root, catalogue, "Welcome to Woody's Workout Club!").id, 3);
    assert.equal(catalogue.get("woody's workout club").name, "Woody's Workout");
  } } finally { if (previousWindow === undefined) delete global.window; else global.window = previousWindow; }
});

test('gym availability requires native and API agreement', async () => {
  const h = harness(session, { request: async url => {
    if (url === '/v2/key/info') return { selections: { user: ['basic','gym','perks','log'] }, access: { log: { custom_permissions: false } } };
    if (url === '/v2/user/basic') return { profile: { id: 1 } };
    if (url.startsWith('/v2/user/perks')) return { perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) };
    return { gym: { id: 1, unlocked_gyms: [{ id: 1, name: 'Example', available: true }, { id: 2, name: 'Other', available: true }, { id: 3, name: 'Third', available: false }] } };
  } });
  h.page.gyms.push({ ...gym, id: 2, name: 'Other' }, { ...gym, id: 3, name: 'Third' }, { ...gym, id: 4, name: 'Fourth' });
  h.runtime.enable(); assert.equal((await h.runtime.calculate({ horizon: 10 })).status, 'candidate');
  assert.deepEqual(h.planned[0].gyms.map(g => g.id), [1,2]);
});

test('self account requires matching sidebar and header profile markers', () => {
  const link = id => ({ href: `https://www.torn.com/profiles.php?XID=${id}` });
  const doc = { querySelectorAll: selector => selector.startsWith('#header-root') ? [link(123), { href: 'https://www.torn.com/loader.php?sid=attack&user2ID=42' }] : [link(123)] };
  assert.equal(session.readSelfAccount(doc), 123);
  doc.querySelectorAll = selector => selector.startsWith('#header-root') ? [link(123)] : [link(456)];
  assert.equal(session.readSelfAccount(doc), null);
});

test('a previous success class cannot establish a fresh manual outcome', async () => {
  const h = harness(session, { proveContinuity: () => true });
  h.page.stats.speed.value = '6969'; h.page.success.strength = true;
  h.runtime.enable(); h.train();
  assert.equal((await h.runtime.calculate({ preciseStat: 'strength', horizon: 10 })).status, 'awaiting-training-outcome');
});

test('native membership changes refresh only gym availability with a fresh request', async () => {
  const h = harness(); h.runtime.enable();
  assert.equal((await h.runtime.calculate({ horizon: 10 })).status, 'candidate');
  const prior = h.calls.slice();
  h.page = { ...h.page, gyms: [...h.page.gyms, { ...gym, id: 2, name: 'Other' }] };
  assert.equal((await h.runtime.calculate({ horizon: 10 })).status, 'candidate');
  assert.equal(h.calls.length, prior.length + 1);
  assert.match(h.calls.at(-1), /^\/v2\/user\/gym\?timestamp=/);
  assert.notEqual(h.calls.at(-1), prior.at(-1));
  assert.deepEqual(h.planned.at(-1).gyms.map(g => g.id), [1]);
  h.page = { ...h.page, gyms: [gym] };
  assert.equal((await h.runtime.calculate({ horizon: 10 })).status, 'candidate');
  assert.equal(h.calls.length, prior.length + 2);
  assert.notEqual(h.calls.at(-1), h.calls.at(-2));
});

test('planner precision handoff automatically requests a log and retries with the reading', async () => {
  const planned = [];
  const h = harness(session, { plan: input => {
    planned.push(input.stats.strength.kind);
    return input.stats.strength.kind === 'native' ? { status: 'precision-required', precision: { stat: 'strength' } } : { status: 'candidate' };
  } });
  h.page.stats.strength.value = '69'; h.page.stats.speed.value = '6969'; h.runtime.enable();
  assert.equal((await h.runtime.calculate({ horizon: 10 })).status, 'candidate');
  assert.deepEqual(planned, ['native', 'precise']);
  assert.equal(h.calls.filter(url => url.includes('/user/log?')).length, 1);
});

test('same-integer training invalidates precision and holds the planning barrier', async () => {
  const h = harness(); h.page.stats.speed.value = '6969';
  h.logEntry = { ...log, timestamp: 99, data: { ...log.data, strength_before: '65.10000000', strength_after: 66.15 } };
  h.runtime.enable(); await h.runtime.calculate({ preciseStat: 'strength', horizon: 10 });
  assert.equal(h.planned.at(-1).stats.strength.value, '66.15');
  assert(h.runtime.trainingStarted('strength', { gym, count: 1, cost: 5 }));
  const count = h.planned.length; h.page = { ...h.page, energy: 10, success: { strength: true } };
  assert.equal(h.runtime.recordTraining(), false);
  assert.equal((await h.runtime.calculate({ preciseStat: 'strength' })).status, 'awaiting-training-outcome');
  assert.equal(h.planned.length, count); assert.equal(h.runtime.evidenceFresh(), false);
});

for (const edition of editions) test('a transient view loss discards precision and requires a fresh scoped lookup', async () => {
  const kinds = [], h = harness(edition.createNiceRuntime(), { plan: input => { kinds.push(input.stats.strength.kind); return { status: 'candidate' }; } }); h.page.stats.speed.value = '6969';
  h.logEntry = { ...log, timestamp: 99, data: { ...log.data, strength_before: '65.10000000', strength_after: 66.15 } };
  h.runtime.enable(); await h.runtime.calculate({ preciseStat: 'strength', horizon: 10 });
  assert.equal(kinds.at(-1), 'precise');
  const before = h.page; h.page = null; h.runtime.observe();
  h.page = { ...before, view: {} }; const start = kinds.length;
  await h.runtime.calculate({ preciseStat: 'strength', horizon: 10 });
  assert.equal(kinds[start], 'native');
  assert.equal(h.calls.filter(url => url.includes('/user/log?')).length, 2);
});

test('gym IDs tolerate API name aliases without admitting unavailable or unwitnessed gyms', async () => {
  const h = harness(session, { request: async url => {
    if (url === '/v2/key/info') return { selections: { user: ['basic','gym','perks','log'] }, access: { log: { custom_permissions: false } } };
    if (url === '/v2/user/basic') return { profile: { id: 1 } };
    if (url.startsWith('/v2/user/perks')) return { perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) };
    return { gym: { id: 1, unlocked_gyms: [{ id: 1, name: 'Different alias', available: true }, { id: 2, name: 'Another alias', available: true }, { id: 25, available: true }, { id: 3, available: false }] } };
  } });
  h.page.gyms.push({ ...gym, id: 2, name: 'Other' }, { ...gym, id: 3, name: 'Third' });
  h.runtime.enable(); assert.equal((await h.runtime.calculate({ horizon: 10 })).status, 'candidate');
  assert.deepEqual(h.planned.at(-1).gyms.map(g => g.id), [1, 2]);
});

test('failed log acquisition keeps the coarse planner result', async () => {
  const h = harness(session, { plan: () => ({ status: 'precision-required', precision: { stat: 'strength' } }), request: async url => {
    if (url === '/v2/key/info') return { selections: { user: ['basic','gym','perks','log'] }, access: { log: { custom_permissions: false } } };
    if (url === '/v2/user/basic') return { profile: { id: 1 } };
    if (url.startsWith('/v2/user/perks')) return { perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) };
    if (url.startsWith('/v2/user/gym')) return { gym: { id: 1, unlocked_gyms: [{ id: 1, available: true }] } };
    throw Error('unavailable');
  } });
  h.runtime.enable();
  assert.equal((await h.runtime.calculate({ horizon: 10 })).status, 'precision-required');
});

test('a pending precise log response is discarded after observed state changes', async () => {
  let finish, started; const ready = new Promise(resolve => { started = resolve; });
  const h = harness(session, { request: async url => {
    if (url === '/v2/key/info') return { selections: { user: ['basic','gym','perks','log'] }, access: { log: { custom_permissions: false } } };
    if (url === '/v2/user/basic') return { profile: { id: 1 } };
    if (url.startsWith('/v2/user/perks')) return { perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) };
    if (url.startsWith('/v2/user/gym')) return { gym: { id: 1, unlocked_gyms: [{ id: 1, available: true }] } };
    started(); return new Promise(resolve => { finish = resolve; });
  } });
  h.page.stats.strength.value = '69'; h.page.stats.speed.value = '6969'; h.runtime.enable();
  const pending = h.runtime.calculate({ preciseStat: 'strength', horizon: 10 });
  await ready; h.page = { ...h.page, energy: 10 }; h.runtime.observe();
  assert.equal((await pending).status, 'obsolete'); finish({ log: [log] });
  assert.equal(h.planned.length, 1);
  assert.equal(h.planned[0].stats.strength.kind, 'native');
});

test('successive precision handoffs retain validated readings for each stat', async () => {
  const inputs = [];
  const h = harness(session, { plan: input => {
    inputs.push([input.stats.strength.kind, input.stats.speed.kind]);
    if (input.stats.strength.kind === 'native') return { status: 'precision-required', precision: { stat: 'strength' } };
    if (input.stats.speed.kind === 'native') return { status: 'precision-required', precision: { stat: 'speed' } };
    return { status: 'candidate' };
  }, request: async url => {
    if (url === '/v2/key/info') return { selections: { user: ['basic','gym','perks','log'] }, access: { log: { custom_permissions: false } } };
    if (url === '/v2/user/basic') return { profile: { id: 1 } };
    if (url.startsWith('/v2/user/perks')) return { perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) };
    if (url.startsWith('/v2/user/gym')) return { gym: { id: 1, unlocked_gyms: [{ id: 1, available: true }] } };
    if (url.includes('log=5300')) return { log: [log] };
    return { log: [{ ...log, id: 'speed-log', details: { id: 5302 }, data: { trains: 1, gym: 1, energy_used: 5, speed_before: '6968.50000000', speed_after: 6969.25 } }] };
  } });
  h.page.stats.strength.value = '69'; h.page.stats.speed.value = '6969'; h.runtime.enable();
  assert.equal((await h.runtime.calculate({ horizon: 10 })).status, 'candidate');
  assert.deepEqual(inputs, [['native','native'], ['precise','native'], ['precise','precise']]);
});

test('training stays unresolved despite changed native state', async () => {
  const h = harness(); h.runtime.enable();
  assert(h.runtime.trainingStarted('strength', { gym, count: 1, cost: 5 }));
  h.page = { ...h.page, energy: 10, success: { strength: true }, stats: { ...h.page.stats, strength: { ...h.page.stats.strength, value: '69' } } };
  assert.equal(h.runtime.recordTraining(), false);
  assert.equal((await h.runtime.calculate({})).status, 'awaiting-training-outcome');
  assert.equal(h.planned.length, 0);
});

test('pending settlement rejects a second stat action', async () => {
  const h = harness(); h.runtime.enable();
  assert(h.runtime.trainingStarted('strength', { gym, count: 1, cost: 5 }));
  assert.equal(h.runtime.trainingStarted('speed', { gym, count: 1, cost: 5 }), false);
  assert.equal((await h.runtime.calculate({})).status, 'awaiting-training-outcome');
});

test('unresolved training survives invalidation, suspension and same-account remount', async () => {
  const h = harness(); h.page.stats.speed.value = '6969'; h.runtime.enable();
  await h.runtime.calculate({});
  assert.equal(h.runtime.trainingStarted('strength', { gym, count: 1, cost: 5 }), true);
  assert.equal(h.runtime.trainingStarted('strength', { gym, count: 1, cost: 5 }), false);
  h.runtime.invalidate();
  assert.equal((await h.runtime.calculate({})).status, 'awaiting-training-outcome');
  h.runtime.disable(); h.page = { ...h.page, view: {} }; h.runtime.enable();
  assert.equal((await h.runtime.calculate({})).status, 'awaiting-training-outcome');
  h.page = { ...h.page, energy: 10, stats: { ...h.page.stats, strength: { ...h.page.stats.strength, value: '69' } } };
  assert.equal(h.runtime.recordTraining(), false);
  assert.equal((await h.runtime.calculate({})).status, 'awaiting-training-outcome');
  h.page = { ...h.page, success: { strength: true } };
  assert.equal(h.runtime.recordTraining(), false);
  assert.equal((await h.runtime.calculate({})).status, 'awaiting-training-outcome');
});

test('timeout and acknowledgement retain the barrier across accounts', async () => {
  const h = harness(); h.runtime.enable();
  assert(h.runtime.trainingStarted('strength', { gym, count: 1, cost: 5 }));
  h.advance(30000);
  assert.equal((await h.runtime.calculate({})).status, 'training-outcome-unresolved');
  assert.equal(h.runtime.acknowledgeTraining(), false);
  assert.equal(h.runtime.hasTrainingIntent, true);
  h.page = { ...h.page, account: 2 }; await h.runtime.calculate({});
  h.page = { ...h.page, account: 1 };
  assert.equal((await h.runtime.calculate({})).status, 'training-outcome-unresolved');
});

test('a different energy expenditure cannot confirm the authorized action', async () => {
  const h = harness(); h.page.stats.speed.value = '6969'; h.runtime.enable();
  h.runtime.trainingStarted('strength', { gym, count: 2, cost: 10 });
  h.page = { ...h.page, energy: 10, success: { strength: true } };
  assert.equal(h.runtime.recordTraining(), false);
  assert.equal((await h.runtime.calculate({})).status, 'awaiting-training-outcome');
});


test('expired evidence blocks authorization until both consequential caches refresh', async () => {
  let failRefresh = false;
  const h = harness(session, { request: async url => {
    if (url === '/v2/key/info') return { info: { selections: { user: ['basic','gym','perks','log'] }, access: { log: { custom_permissions: false } } } };
    if (url === '/v2/user/basic') return { profile: { id: 1 } };
    if (url.startsWith('/v2/user/perks')) {
      if (failRefresh) throw Error('unavailable');
      return { perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) };
    }
    if (url.startsWith('/v2/user/gym')) return { gym: { id: 1, unlocked_gyms: [{ id: 1, available: true }] } };
    throw Error('unexpected request');
  } });
  h.page.stats.speed.value = '6969'; h.runtime.enable();
  assert.equal((await h.runtime.calculate({})).status, 'candidate');
  assert.equal(h.runtime.evidenceFresh(), true);
  h.advance(15 * 60 * 1000);
  assert.equal(h.runtime.evidenceFresh(), false);
  failRefresh = true;
  assert.equal((await h.runtime.calculate({})).status, 'acquisition-failed');
  assert.equal(h.runtime.evidenceFresh(), false);
  failRefresh = false;
  assert.equal((await h.runtime.calculate({})).status, 'candidate');
  assert.equal(h.runtime.evidenceFresh(), true);
  h.runtime.invalidate();
  assert.equal(h.runtime.evidenceFresh(), false);
});

test('restriction-only state changes invalidate the observed snapshot', () => {
  const h = harness(); h.runtime.enable();
  h.page = { ...h.page, restrictions: { strength: { tornTools: false, checked: false, native: false } } };
  const before = h.runtime.observe();
  h.page = { ...h.page, restrictions: { strength: { tornTools: true, checked: false, native: false } } };
  const locked = h.runtime.observe();
  assert.notEqual(locked, before);
  h.page = { ...h.page, restrictions: { strength: { tornTools: false, checked: false, native: false } } };
  assert.notEqual(h.runtime.observe(), locked);
});


test('superseded evidence refresh cannot make an old session fresh', async () => {
  let delay = false, finish;
  const perksPayload = { perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) };
  const h = harness(session, { request: async url => {
    if (url === '/v2/key/info') return { info: { selections: { user: ['basic','gym','perks','log'] }, access: { log: { custom_permissions: false } } } };
    if (url === '/v2/user/basic') return { profile: { id: 1 } };
    if (url.startsWith('/v2/user/perks')) return delay ? new Promise(resolve => { finish = resolve; }) : perksPayload;
    return { gym: { id: 1, unlocked_gyms: [{ id: 1, available: true }] } };
  } });
  h.page.stats.speed.value = '6969'; h.runtime.enable();
  assert.equal((await h.runtime.calculate({})).status, 'candidate');
  h.advance(15 * 60 * 1000); delay = true;
  const pending = h.runtime.calculate({});
  assert.equal(typeof finish, 'function');
  h.runtime.invalidate(); finish(perksPayload);
  assert.equal((await pending).status, 'obsolete');
  assert.equal(h.runtime.evidenceFresh(), false);
});


test('Beach Bods native Dexterity lock remains eligible in planner inputs', async () => {
  const beach = editions[0].GYM_BY_NAME.get('beach bods');
  assert.equal(beach.dots.dexterity, 0);
  const tile = stat => ({ classList: Object.assign(stat === 'dexterity' ? ['locked___gym'] : [], { contains: () => false }),
    querySelector: selector => selector === '.tt-stat-checkbox' ? null : { textContent: stat === 'strength' ? '69' : '100' },
    querySelectorAll: () => [{ textContent: 'Train' }] });
  const root = { innerText: 'Welcome to Beach Bods! You have 100 / 150 energy available',
    querySelector: selector => tile(['strength','defense','speed','dexterity'].find(stat => selector.includes(stat))), querySelectorAll: () => [] };
  const doc = { visibilityState: 'visible', hasFocus: () => true, querySelector: selector => selector === '#gymroot' ? root : { textContent: '5,025 / 5,025' } };
  const native = session.readNativeGym({ document: doc, location: { pathname: '/gym.php', href: '/gym.php' },
    catalogue: editions[0].GYM_BY_NAME, account: 1 });
  assert.equal(native.restrictions.dexterity.native, true);
  assert.equal(native.stats.dexterity.protected, false);
  const h = harness(session, { read: () => native, request: async url => {
    if (url === '/v2/key/info') return { info: { selections: { user: ['basic','gym','perks','log'] }, access: { log: { custom_permissions: false } } } };
    if (url === '/v2/user/basic') return { profile: { id: 1 } };
    if (url.startsWith('/v2/user/perks')) return { perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) };
    return { gym: { id: beach.id, unlocked_gyms: [{ id: beach.id, available: true }] } };
  } });
  h.runtime.enable();
  assert.equal((await h.runtime.calculate({})).status, 'candidate');
  assert.equal(h.planned[0].stats.dexterity.protected, false);
});

test('embedded sessions correlate planner, observed training and replan evidence', async () => {
  for (const edition of editions) {
    const api = edition.createNiceRuntime(), d = api.createDiagnostics(); d.enable();
    const h = harness(api, { diagnostics: d, plan: input => ({ status: 'candidate', phase: 'progression',
      plan: { targets: { strength: { lower: 69, upper: 70, energy: 5 } } }, estimatedRemainingEnergy: 5,
      recommendation: { stat: 'strength', action: { gym: input.gyms[0], count: 1, cost: 5 }, immediateEnergy: 5, recovery: { status: 'unresolved-on-miss', optimisticAllocationLowerBound: 20 } },
      budget: { used: { targetWork: 10 } } }) });
    h.page.energyMax = 150; h.runtime.enable(); await h.runtime.calculate({ horizon: 10 });
    await h.runtime.calculate({ horizon: 10 });
    const first = h.runtime.correlationId;
    h.runtime.trainingStarted('strength', { gym, count: 1, cost: 5 });
    h.page = { ...h.page, energy: 10, success: { strength: true }, stats: { ...h.page.stats, strength: { ...h.page.stats.strength, value: '69' } } };
    assert.equal(h.runtime.recordTraining(), false);
    assert.equal((await h.runtime.calculate({ horizon: 10 })).status, 'awaiting-training-outcome');
    const events = JSON.parse(d.exportJSON()).events;
    assert(events.some(e => e.type === 'planner_input' && e.correlationId === first));
    assert(events.some(e => e.type === 'decision' && e.data.action?.cost === 5 && e.correlationId === first));
    assert(events.some(e => e.type === 'training' && e.data.status === 'started' && e.correlationId === first));
    assert(events.some(e => e.type === 'recovery' && e.data.status === 'unresolved-on-miss' && e.data.optimisticAllocationLowerBound === 20));
    assert(events.some(e => e.type === 'api' && e.data.cache === 'hit'));
  }
});

test('real embedded planner records bounded inputs, cache behavior and exhausted limits', async () => {
  const { createPlanner, DEFAULTS } = require('../src/nice-orchestration');
  for (const edition of editions) {
    const api = edition.createNiceRuntime(), d = api.createDiagnostics(); d.enable();
    const h = harness(api, { diagnostics: d, plan: undefined });
    h.page.energyMax = 150; h.page.gyms = [{ ...gym, name: 'Premier Fitness' }]; h.runtime.enable();
    const first = await h.runtime.calculate({ horizon: 10 });
    await h.runtime.calculate({ horizon: 10 });
    const events = JSON.parse(d.exportJSON()).events;
    const captured = events.find(e => e.type === 'planner_input').data;
    assert.deepEqual(JSON.parse(JSON.stringify(createPlanner().plan(captured))), JSON.parse(JSON.stringify(first)));
    assert(events.some(e => e.type === 'decision' && ['retained', 'global', 'local'].includes(e.data.cache)));
    const limited = harness(api, { diagnostics: d, plan: undefined }); limited.page.energyMax = 150; limited.runtime.enable();
    const limits = { ...DEFAULTS, budget: { ...DEFAULTS.budget, targetWork: 0 } };
    await limited.runtime.calculate({ horizon: 10, limits });
    assert(JSON.parse(d.exportJSON()).events.some(e => e.type === 'decision' && e.data.exhausted));
  }
});


test('representative repeated session calculations stay within retention and report eventual eviction', async () => {
  const api = editions[0].createNiceRuntime(), d = api.createDiagnostics(); d.enable();
  const h = harness(api, { diagnostics: d }); h.page.energyMax = 150; h.runtime.enable();
  for (let i = 0; i < 25; i++) await h.runtime.calculate({ horizon: 10 });
  let out = JSON.parse(d.exportJSON());
  assert.equal(out.retention.evicted, 0);
  assert(out.events.some(e => e.type === 'planner_input'));
  for (let i = 0; i < 150; i++) await h.runtime.calculate({ horizon: 10 });
  out = JSON.parse(d.exportJSON());
  assert(out.retention.evicted > 0); assert(out.events.length <= 500);
  assert(out.retention.chargedBytes <= out.retention.maxBytes);
});

test('decision evidence reports local exhaustion separately from selective coverage', async () => {
  for (const edition of editions) {
    const api = edition.createNiceRuntime(), d = api.createDiagnostics(); d.enable();
    const result = { status: 'insufficient-energy', phase: 'precision',
      selection: { status: 'estimated', coverage: { targetGeneration: 'selective', exhausted: false, targetWorkUsed: 15 } },
      plan: { targets: { strength: { lower: 69, upper: 70, count69: 1, count420: 0 } } },
      recommendation: { stat: 'strength', action: { gym, count: 138, cost: 690 }, immediateEnergy: 690 },
      detail: { local: { status: 'limit', limit: { reason: 'work', attemptedWork: 7 }, work: 100, estimatedBytes: 200 } } };
    const h = harness(api, { diagnostics: d, plan: () => result }); h.page.energyMax = 150; h.runtime.enable();
    await h.runtime.calculate({});
    const events = JSON.parse(d.exportJSON()).events, decision = events.find(e => e.type === 'decision').data;
    assert.equal(decision.exhausted, true); assert.equal(decision.selectiveCoverage, true);
    assert.equal(decision.selectionLimit.exhausted, false); assert.equal(decision.localLimit.reason, 'work');
    assert.equal(decision.localLimit.work, 100); assert.equal(decision.localLimit.attemptedWork, 7);
    assert.equal(events.find(e => e.type === 'recovery').data.status, 'limit');
    result.detail.local = { status: 'evaluated', work: 1 }; d.clear(); await h.runtime.calculate({});
    assert.equal(JSON.parse(d.exportJSON()).events.find(e => e.type === 'decision').data.exhausted, false);
  }
});

test('global decision exports the actual assignment and supported route', async () => {
  const { createPlanner } = require('../src/nice-orchestration');
  const input = { stats: { strength: { kind: 'precise', value: '696969', protected: true },
    speed: { kind: 'precise', value: '65', protected: false }, defense: { kind: 'precise', value: '0', protected: true },
    dexterity: { kind: 'precise', value: '416', protected: false } },
    gyms: [{ id: 1, energy: 5, available: true, dots: { speed: 2.8, dexterity: 2.8 } }],
    perks: { strength: 1, speed: 1, defense: 1, dexterity: 1 }, happiness: 5025,
    naturalHappinessMax: 5025, sessionEnergy: 100, available: 10, activeGym: 1 };
  const actual = createPlanner().plan(input); assert.equal(actual.phase, 'global');
  for (const edition of editions) {
    const api = edition.createNiceRuntime(), d = api.createDiagnostics(); d.enable();
    const h = harness(api, { diagnostics: d, plan: () => actual }); h.page.energyMax = 150; h.runtime.enable();
    await h.runtime.calculate({});
    const decision = JSON.parse(d.exportJSON()).events.find(e => e.type === 'decision').data;
    assert.equal(decision.targets, undefined);
    assert.deepEqual(decision.assignment.profiles.map(p => [p.count69,p.count420]), [[3,0],[1,0],[0,0],[0,1]]);
    assert.deepEqual(decision.assignment.order.map(x => x.stat), ['speed','dexterity']);
    assert.equal(decision.assignment.target, undefined);
    assert.equal(decision.assignment.fixedEnergy, 10); assert.equal(decision.assignment.routeStatus, 'supported');
    assert.equal(decision.globalLimit.exhausted, false);
  }
});

test('enabling recording after recommendation correlates existing evidence and the subsequent outcome', async () => {
  for (const edition of editions) {
    const api = edition.createNiceRuntime(), d = api.createDiagnostics();
    const h = harness(api, { diagnostics: d, plan: input => ({ status: 'candidate', phase: 'progression',
      plan: { targets: { strength: { lower: 69, upper: 70 } } },
      recommendation: { stat: 'strength', action: { gym: input.gyms[0], count: 1, cost: 5 } } }) });
    h.page.energyMax = 150; h.runtime.enable(); const result = await h.runtime.calculate({});
    const requestCount = h.calls.length; d.enable(); h.runtime.beginDiagnostics(result);
    assert.equal(h.calls.length, requestCount);
    const id = h.runtime.correlationId; assert(Number.isSafeInteger(id));
    assert(h.runtime.trainingStarted('strength', result.recommendation.action));
    h.page = { ...h.page, energy: 10, success: { strength: true }, stats: { ...h.page.stats, strength: { ...h.page.stats.strength, value: '69' } } };
    assert.equal(h.runtime.recordTraining(), false); assert.equal((await h.runtime.calculate({})).status, 'awaiting-training-outcome');
    const events = JSON.parse(d.exportJSON()).events;
    assert(events.some(e => e.type === 'planner_input' && e.data.source === 'previously-calculated' && e.correlationId === id));
    assert(events.some(e => e.type === 'decision' && e.data.source === 'previously-calculated' && e.correlationId === id));
    assert(events.some(e => e.type === 'training' && e.data.status === 'started' && e.correlationId === id));
  }
});

test('enabling during an unresolved intent records the prior dispatch under a new correlation', async () => {
  for (const edition of editions) {
    const api = edition.createNiceRuntime(), d = api.createDiagnostics();
    const h = harness(api, { diagnostics: d }); h.page.energyMax = 150; h.runtime.enable();
    await h.runtime.calculate({}); assert(h.runtime.trainingStarted('strength', { gym, count: 1, cost: 5 }));
    d.enable(); h.runtime.beginDiagnostics(); const id = h.runtime.correlationId;
    h.page = { ...h.page, energy: 10, success: { strength: true }, stats: { ...h.page.stats, strength: { ...h.page.stats.strength, value: '69' } } };
    assert.equal(h.runtime.recordTraining(), false);
    const events = JSON.parse(d.exportJSON()).events;
    assert(events.some(e => e.type === 'training' && e.data.source === 'previously-observed' && e.data.action.cost === 5 && e.correlationId === id));
    assert(!events.some(e => e.type === 'training' && e.data.status === 'confirmed' && e.correlationId === id));
  }
});

test('enabling during an in-flight acquisition binds its later plan to the new correlation', async () => {
  const categories = ['faction','job','property','education','enhancer','book','stock','merit'];
  for (const edition of editions) {
    const api = edition.createNiceRuntime(), d = api.createDiagnostics(); let resolveInfo, requests = 0;
    const h = harness(api, { diagnostics: d, request: async path => {
      requests++;
      if (path === '/v2/key/info') return new Promise(resolve => { resolveInfo = resolve; });
      if (path === '/v2/user/basic') return { profile: { id: 1 } };
      if (path.startsWith('/v2/user/perks')) return { perks: Object.fromEntries(categories.map(x => [x, []])) };
      return { gym: { id: 1, unlocked_gyms: [{ id: 1, available: true }] } };
    } });
    h.page.energyMax = 150; h.runtime.enable(); const pending = h.runtime.calculate({});
    assert.equal(requests, 1); d.enable(); h.runtime.beginDiagnostics(); const id = h.runtime.correlationId;
    resolveInfo({ info: { selections: { user: ['basic','gym','perks','log'] }, access: { log: { custom_permissions: false } } } });
    assert.equal((await pending).status, 'candidate');
    const events = JSON.parse(d.exportJSON()).events;
    assert(events.some(e => e.type === 'planner_input' && e.correlationId === id));
    assert(events.some(e => e.type === 'decision' && e.correlationId === id));
  }
});

test('superseded asynchronous calculations keep separate diagnostic correlations', async () => {
  const categories = ['faction','job','property','education','enhancer','book','stock','merit'];
  for (const edition of editions) {
    const api = edition.createNiceRuntime(), d = api.createDiagnostics(); d.enable(); let calls = 0;
    const info = { info: { selections: { user: ['basic','gym','perks','log'] }, access: { log: { custom_permissions: false } } } };
    const h = harness(api, { diagnostics: d, request: async path => {
      if (path === '/v2/key/info' && ++calls === 1) return new Promise(() => {});
      if (path === '/v2/key/info') return info;
      if (path === '/v2/user/basic') return { profile: { id: 1 } };
      if (path.startsWith('/v2/user/perks')) return { perks: Object.fromEntries(categories.map(x => [x, []])) };
      return { gym: { id: 1, unlocked_gyms: [{ id: 1, available: true }] } };
    } });
    h.page.energyMax = 150; h.runtime.enable(); const first = h.runtime.calculate({}); const firstId = h.runtime.correlationId;
    const second = h.runtime.calculate({}); const secondId = h.runtime.correlationId;
    assert.notEqual(firstId, secondId); assert.equal((await first).status, 'obsolete'); assert.equal((await second).status, 'candidate');
    const events = JSON.parse(d.exportJSON()).events;
    assert(events.some(e => e.type === 'lifecycle' && e.data.status === 'obsolete' && e.correlationId === firstId));
    assert(events.some(e => e.type === 'decision' && e.correlationId === secondId));
  }
});

test('session reuses verified Nice permission and fresh parsed perks without duplicate requests', async () => {
  for (const edition of editions) {
    const api = edition.createNiceRuntime();
    const h = harness(api, { readAcquisition: () => ({ permissions: true, perks: { at: 100250, factors, unknown: [] } }) });
    h.page.energyMax = 150; h.runtime.enable(); assert.equal((await h.runtime.calculate({})).status, 'candidate');
    assert.deepEqual(h.calls.map(url => url.split('?')[0]), ['/v2/user/basic','/v2/user/gym']);
  }
});

test('session adopts perks acquired while its account request is in flight', async () => {
  for (const edition of editions) {
    const api = edition.createNiceRuntime(); let ready = false, finishBasic;
    const h = harness(api, { readAcquisition: () => ({ permissions: true, perks: ready ? { at: 100250, factors, unknown: [] } : null }),
      request: async path => path === '/v2/user/basic' ? new Promise(resolve => { finishBasic = resolve; }) :
        path.startsWith('/v2/user/gym') ? { gym: { id: 1, unlocked_gyms: [{ id: 1, available: true }] } } : (() => { throw Error('unexpected request'); })() });
    h.page.energyMax = 150; h.runtime.enable(); const pending = h.runtime.calculate({});
    ready = true; finishBasic({ profile: { id: 1 } });
    assert.equal((await pending).status, 'candidate');
  }
});
