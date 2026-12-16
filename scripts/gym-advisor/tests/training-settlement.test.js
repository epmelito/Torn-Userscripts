'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createTrainingSettlement } = require('../src/training-settlement');

const action = (overrides = {}) => ({ actionId: 1, account: 42, gym: 14, stat: 'strength',
  count: 1, energyUsed: 10, beforeInteger: '107688', startedAt: 0, baselineResultId: 'old', ...overrides });
const execution = (overrides = {}) => ({ actionId: 1, account: 42, gym: 14, stat: 'strength',
  count: 1, energyUsed: 10, fresh: true, at: 612.5, resultId: 'new', reportedGain: '58.65', ...overrides });
const final = (overrides = {}) => ({ actionId: 1, account: 42, gym: 14, stat: 'strength', count: 1,
  energyUsed: 10, beforeInteger: '107688', fresh: true, at: 1500, evidenceId: 'log-1',
  source: 'validated-log', finalInteger: '107746', ...overrides });
const observation = (integer, at, overrides = {}) => ({ actionId: 1, account: 42, stat: 'strength', integer, at, ...overrides });

test('live timeline separates execution and intermediate values from verified settlement', () => {
  const s = createTrainingSettlement(); assert.equal(s.begin(action()), true);
  assert.equal(s.status().status, 'awaiting-execution');
  assert.equal(s.execution(execution()), true); assert.equal(s.status().status, 'execution-observed');
  for (const [integer, at] of [['107692', 614.3], ['107710', 750], ['107746', 1030.5]]) {
    assert.equal(s.observe(observation(integer, at)), true); assert.equal(s.status().status, 'settlement-pending');
  }
  assert.equal(s.status().reportedGain, '58.65'); assert.equal(s.status().observedDelta, null);
  assert.equal(s.checkTimeout(20011.5), false);
  assert.equal(s.finalEvidence(final({ at: 20012 })), true);
  assert.equal(s.status().status, 'settlement-pending');
  assert.equal(s.observe(observation('107746', 20012)), true);
  assert.equal(s.status().status, 'settlement-pending');
  assert.equal(s.observe(observation('107746', 20012.1)), true);
  assert.equal(s.status().status, 'settled'); assert.equal(s.status().observedDelta, '58');
  assert.equal(s.status().reportedGain, '58.65');
});

test('fresh validated final evidence still waits for the current matching display', () => {
  const s = createTrainingSettlement(); s.begin(action()); s.execution(execution());
  s.finalEvidence(final({ finalInteger: '107747' }));
  s.observe(observation('107746', 1600)); assert.equal(s.status().status, 'settlement-pending');
  s.observe(observation('107747', 1700)); assert.equal(s.status().status, 'settled');
  assert.equal(s.status().observedDelta, '59');
});

test('stale or unrelated evidence is ignored and cannot settle an action', () => {
  const s = createTrainingSettlement(); s.begin(action());
  assert.equal(s.finalEvidence(final({ fresh: false })), false);
  for (const e of [execution({ fresh: false }), execution({ resultId: 'old' }), execution({ at: -1 }),
    execution({ actionId: 2 }), execution({ account: 99 })]) assert.equal(s.execution(e), false);
  assert.equal(s.status().status, 'awaiting-execution');
  s.execution(execution());
  assert.equal(s.finalEvidence(final({ source: 'unverified' })), false);
  assert.equal(s.finalEvidence(final({ at: 600 })), false);
  assert.equal(s.finalEvidence(final({ actionId: 2 })), false);
  s.observe(observation('107746', 1600));
  assert.equal(s.observe(observation('107747', 1599)), false);
  assert.equal(s.status().status, 'settlement-pending'); assert.equal(s.status().finalInteger, null);
});

test('contradictory action or final evidence becomes unresolved', () => {
  for (const field of ['stat', 'gym', 'count', 'energyUsed']) {
    const s = createTrainingSettlement(); s.begin(action());
    assert.equal(s.execution(execution({ [field]: field === 'stat' ? 'speed' : 999 })), false);
    assert.equal(s.status().reason, 'execution-conflict');
  }
  const s = createTrainingSettlement(); s.begin(action()); s.execution(execution());
  assert.equal(s.finalEvidence(final({ beforeInteger: '107687' })), false);
  assert.equal(s.status().reason, 'final-conflict');
  const t = createTrainingSettlement(); t.begin(action()); t.execution(execution()); t.finalEvidence(final());
  assert.equal(t.finalEvidence(final({ evidenceId: 'log-2', finalInteger: '107747', at: 1600 })), false);
  assert.equal(t.status().reason, 'final-conflict');
});

test('overlap invalidates attribution and explicit recovery never claims settlement', () => {
  const s = createTrainingSettlement(); s.begin(action()); s.execution(execution());
  assert.equal(s.begin(action({ actionId: 2, startedAt: 900 })), false);
  assert.equal(s.status().reason, 'overlapping-action');
  assert.equal(s.begin(action({ actionId: 3, startedAt: 950 })), false);
  assert.equal(s.observe(observation('107746', 2000)), false);
  assert.equal(s.recover({ account: 99, actionId: 1, acknowledged: true }), null);
  assert.equal(s.recover({ account: 42, actionId: 1, acknowledged: false }), null);
  assert.equal(s.recover({ account: 42, actionId: 1, acknowledged: true }).status, 'unresolved');
  assert.equal(s.status().status, 'idle');
  assert.equal(s.begin(action({ actionId: 2, startedAt: 3000 })), false);
  assert.equal(s.begin(action({ actionId: 3, startedAt: 3000 })), false);
  assert.equal(s.begin(action({ actionId: 4, startedAt: 3000 })), true);
  assert.equal(s.begin({ actionId: 5, account: 42 }), false);
  assert.equal(s.status().reason, 'overlapping-action');
});

test('timeout and account changes fail closed without recurring timers', () => {
  const s = createTrainingSettlement(); s.begin(action()); s.execution(execution());
  assert.equal(s.checkTimeout(29999.9), false); assert.equal(s.checkTimeout(30000), true);
  assert.equal(s.status().reason, 'timeout'); assert.equal(s.finalEvidence(final({ at: 30001 })), false);
  s.recover({ account: 42, actionId: 1, acknowledged: true });
  s.begin(action({ actionId: 2, startedAt: 40000 }));
  assert.equal(s.accountChanged(42), false); assert.equal(s.accountChanged(null), true);
  assert.equal(s.status().reason, 'account-changed');
  assert.equal(s.execution(execution({ actionId: 2, at: 41000 })), false);
  const t = createTrainingSettlement(); t.begin(action());
  assert.equal(t.execution(execution({ at: 30000 })), false); assert.equal(t.status().reason, 'timeout');
});

test('invalid inputs and mutable snapshots cannot corrupt state', () => {
  const s = createTrainingSettlement();
  assert.throws(() => createTrainingSettlement({ timeoutMs: 0 }), /timeout/);
  assert.equal(s.begin(action({ account: 0 })), false);
  assert.equal(s.begin(action({ beforeInteger: '1e6' })), false);
  assert.equal(s.begin(action()), true);
  assert.equal(s.execution(execution({ reportedGain: 'Infinity' })), false);
  s.status().status = 'settled'; assert.equal(s.status().status, 'awaiting-execution');
});

test('a verified zero integer delta is distinct from a positive reported gain', () => {
  const s = createTrainingSettlement(); s.begin(action()); s.execution(execution({ reportedGain: '0.10' }));
  assert.equal(s.finalEvidence(final({ finalInteger: '107688' })), true);
  assert.equal(s.observe(observation('107688', 1501)), true);
  assert.equal(s.status().status, 'settled'); assert.equal(s.status().observedDelta, '0');
  assert.equal(s.status().reportedGain, '0.10');
  assert.equal(s.accountChanged(99), true); assert.equal(s.status().status, 'idle');
});

test('changed duplicate execution evidence cannot be silently attributed to one action', () => {
  const s = createTrainingSettlement(); s.begin(action()); s.execution(execution());
  assert.equal(s.execution(execution({ at: 650 })), false);
  assert.equal(s.status().status, 'execution-observed');
  assert.equal(s.execution(execution({ at: 700, resultId: 'later', reportedGain: '58.66' })), false);
  assert.equal(s.status().reason, 'execution-conflict');
  const t = createTrainingSettlement(); t.begin(action()); t.execution(execution());
  assert.equal(t.execution(execution({ at: 700, resultId: 'other' })), false);
  assert.equal(t.status().reason, 'execution-conflict');
});

test('duplicate final evidence cannot move the settlement boundary backwards or forwards', () => {
  const s = createTrainingSettlement(); s.begin(action()); s.execution(execution());
  assert.equal(s.finalEvidence(final()), true);
  assert.equal(s.finalEvidence(final({ at: 700 })), false);
  assert.equal(s.finalEvidence(final({ at: 1600 })), true);
  assert.equal(s.status().finalAt, 1500);
  assert.equal(s.observe(observation('107746', 1000)), true);
  assert.equal(s.status().status, 'settlement-pending');
  assert.equal(s.observe(observation('107746', 1501)), true);
  assert.equal(s.status().status, 'settled');
});

test('independently validated final evidence establishes execution without fabricating a native gain', () => {
  const s = createTrainingSettlement(); s.begin(action());
  assert.equal(s.finalEvidence(final({ account: 99 })), false);
  assert.equal(s.finalEvidence(final({ source: 'unverified' })), false);
  assert.equal(s.finalEvidence(final()), true);
  assert.equal(s.status().reportedGain, null);
  assert.equal(s.status().status, 'settlement-pending');
  assert.equal(s.observe(observation('107746', 1501)), true);
  assert.equal(s.status().status, 'settled');
  assert.equal(s.status().reportedGain, null);
  const t = createTrainingSettlement(); t.begin(action()); t.finalEvidence(final());
  assert.equal(t.execution(execution({ at: 1501 })), true);
  assert.equal(t.status().reportedGain, '58.65');
});

test('one bounded explicit recheck requires fresh final evidence and a later observation', () => {
  const s = createTrainingSettlement(); s.begin(action()); s.execution(execution());
  s.finalEvidence(final()); s.checkTimeout(30000);
  assert.equal(s.recheck({ account: 99, actionId: 1, at: 30001 }), false);
  assert.equal(s.recheck({ account: 42, actionId: 1, at: 29999 }), false);
  assert.equal(s.recheck({ account: 42, actionId: 1, at: 30001 }), true);
  assert.equal(s.status().status, 'rechecking');
  assert.equal(s.observe(observation('107746', 30002)), false);
  assert.equal(s.finalEvidence(final({ at: 1500 })), false);
  assert.equal(s.finalEvidence(final({ at: 30002, evidenceId: 'fresh' })), true);
  assert.equal(s.observe(observation('107746', 30003)), true);
  assert.equal(s.status().status, 'settled');
  assert.equal(s.status().reportedGain, '58.65');
  const t = createTrainingSettlement(); t.begin(action()); t.checkTimeout(30000);
  assert.equal(t.recheck({ account: 42, actionId: 1, at: 30000 }), true);
  assert.equal(t.checkTimeout(60000), true);
  assert.equal(t.status().reason, 'recheck-timeout');
  assert.equal(t.recheck({ account: 42, actionId: 1, at: 60001 }), false);
});

test('overlap, account changes and contradictions invalidate timeout rechecks', () => {
  const overlap = createTrainingSettlement(); overlap.begin(action()); overlap.checkTimeout(30000);
  overlap.begin(action({ actionId: 2, startedAt: 30001 }));
  assert.equal(overlap.status().reason, 'overlapping-action');
  assert.equal(overlap.recheck({ account: 42, actionId: 1, at: 30002 }), false);
  const changed = createTrainingSettlement(); changed.begin(action()); changed.checkTimeout(30000);
  assert.equal(changed.accountChanged(99), true);
  assert.equal(changed.recheck({ account: 42, actionId: 1, at: 30001 }), false);
  const conflict = createTrainingSettlement(); conflict.begin(action());
  conflict.finalEvidence(final({ gym: 99 }));
  assert.equal(conflict.status().reason, 'final-conflict');
  assert.equal(conflict.recheck({ account: 42, actionId: 1, at: 30001 }), false);
  assert.equal(conflict.recover({ account: 42, actionId: 1, acknowledged: true }).status, 'unresolved');
  assert.equal(conflict.status().status, 'idle');
});

test('recheck rejects final evidence contradicting a previously established integer', () => {
  const s = createTrainingSettlement(); s.begin(action()); s.finalEvidence(final()); s.checkTimeout(30000);
  assert.equal(s.recheck({ account: 42, actionId: 1, at: 30001 }), true);
  assert.equal(s.finalEvidence(final({ at: 30002, evidenceId: 'fresh', finalInteger: '107747' })), false);
  assert.equal(s.status().reason, 'final-conflict');
  assert.equal(s.observe(observation('107747', 30003)), false);
});

test('attributed contradictions after timeout invalidate recovery, including at the deadline', () => {
  for (const explicitTimeout of [true, false]) {
    const s = createTrainingSettlement(); s.begin(action()); s.finalEvidence(final());
    if (explicitTimeout) s.checkTimeout(30000);
    assert.equal(s.finalEvidence(final({ at: 30000, evidenceId: 'conflict', finalInteger: '107747' })), false);
    assert.equal(s.status().reason, 'final-conflict');
    assert.equal(s.recheck({ account: 42, actionId: 1, at: 30001 }), false);
  }
  const native = createTrainingSettlement(); native.begin(action()); native.execution(execution());
  native.checkTimeout(30000);
  assert.equal(native.execution(execution({ at: 30001, reportedGain: '58.66' })), false);
  assert.equal(native.status().reason, 'execution-conflict');
  assert.equal(native.recheck({ account: 42, actionId: 1, at: 30002 }), false);
});

test('consistent prior evidence remains a constraint but cannot itself satisfy recheck', () => {
  const s = createTrainingSettlement(); s.begin(action()); s.finalEvidence(final()); s.checkTimeout(30000);
  assert.equal(s.finalEvidence(final({ at: 30001, account: 99, finalInteger: '107747' })), false);
  assert.equal(s.recheck({ account: 42, actionId: 1, at: 30002 }), true);
  assert.equal(s.observe(observation('107746', 30003)), false);
  assert.equal(s.finalEvidence(final({ at: 30003, evidenceId: 'fresh' })), true);
  assert.equal(s.observe(observation('107746', 30004)), true);
  assert.equal(s.status().status, 'settled');
});

test('a later native action cannot settle an earlier action with a different result', () => {
  const s = createTrainingSettlement();
  s.begin(action({ stat: 'speed' }));
  assert.equal(s.execution(execution({ stat: 'speed', at: 115.6, reportedGain: '61.97' })), true);
  assert.equal(s.begin(action({ actionId: 2, stat: 'strength', startedAt: 8848.9 })), false);
  assert.equal(s.status().reason, 'overlapping-action');
  assert.equal(s.execution(execution({ actionId: 2, at: 8962.8, reportedGain: '58.63' })), false);
  assert.equal(s.status().reportedGain, '61.97');
  assert.equal(s.status().observedDelta, null);
});
