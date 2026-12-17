'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createDiagnostics, MAX_EVENTS, MAX_BYTES } = require('../src/diagnostics');
const { createPlanner } = require('../src/nice-orchestration');
const read = recorder => JSON.parse(recorder.exportJSON());

test('accepted event callback receives a sanitized independent snapshot', () => {
  const received = [];
  const d = createDiagnostics({ now: () => 123, onRecorded(event) { received.push(event); } });
  d.enable();
  assert.equal(d.record('state', { stats: { strength: 42, secret: 'SECRET' }, energy: 5, apiKey: 'SECRET' }, 7), true);
  assert.deepEqual(received, [{ sequence: 1, timestamp: 123, type: 'state',
    data: { stats: { strength: 42 }, energy: 5 }, correlationId: 7 }]);
  received[0].data.stats.strength = 999;
  received[0].data.energy = 0;
  assert.deepEqual(read(d).events[0].data, { stats: { strength: 42 }, energy: 5 });
  d.clear();
  assert.equal(received.length, 1);
});

test('callback failures are isolated from recording and change notifications', () => {
  let recorded = 0, changes = 0;
  const d = createDiagnostics({ onRecorded() { recorded++; throw Error('failure'); } });
  d.onChange(() => { changes++; });
  assert.equal(d.record('settings', { mode: 'nice' }), false);
  d.enable();
  assert.equal(d.record('unknown', {}), false);
  assert.equal(d.record('settings', null), false);
  assert.equal(recorded, 0); assert.equal(changes, 0);
  assert.equal(d.record('settings', { mode: 'nice' }), true);
  assert.equal(recorded, 1); assert.equal(changes, 1);
  assert.equal(read(d).events.length, 1);
  d.clear();
  assert.equal(recorded, 1); assert.equal(changes, 2);
  d.onChange(() => { changes++; throw Error('failure'); });
  assert.equal(d.record('settings', { mode: 'normal' }), true);
  assert.equal(recorded, 2); assert.equal(changes, 3);
});

test('oversized rejected events notify changes but not accepted-event callback', () => {
  let recorded = 0, changes = 0;
  // An oversized clock result exercises the retention rejection independently of the bounded payload contracts.
  const d = createDiagnostics({ now: () => 'x'.repeat(MAX_BYTES), onRecorded() { recorded++; } });
  d.onChange(() => { changes++; }); d.enable();
  assert.equal(d.record('settings', { mode: 'nice' }), false);
  assert.equal(recorded, 0); assert.equal(changes, 1);
  assert.deepEqual(d.status(), { count: 0, evicted: 0, rejected: 1 });
});

test('disabled calls avoid touching payload; transitions and clear retain explicit control', () => {
  const d = createDiagnostics();
  const payload = new Proxy({}, { get() { throw Error('payload accessed'); } });
  assert.equal(d.record('planner_input', payload), false);
  d.enable(); assert.equal(d.isEnabled(), true);
  d.record('settings', { mode: 'nice' });
  d.disable(); assert.equal(d.record('settings', payload), false);
  assert.equal(read(d).events.length, 1);
  d.clear(); assert.equal(read(d).events.length, 0); assert.equal(d.isEnabled(), false);
  d.enable(); d.record('settings', { mode: 'normal' });
  assert.equal(read(d).events[0].sequence, 1);
});

test('events have bounded deterministic retention, timestamps and correlations', () => {
  let time = 0; const d = createDiagnostics({ now: () => ++time }); d.enable();
  for (let i = 0; i < MAX_EVENTS + 2; i++) d.record('calculation', { durationMs: i }, i);
  const out = read(d);
  assert.equal(out.schemaVersion, 1); assert.equal(out.events.length, MAX_EVENTS);
  assert.equal(out.retention.evicted, 2); assert(out.retention.chargedBytes <= MAX_BYTES);
  assert.deepEqual([out.events[0].sequence, out.events[0].timestamp, out.events[0].correlationId], [3, 3, 2]);
  assert.equal(out.events.at(-1).data.durationMs, MAX_EVENTS + 1);
});

test('contracts exclude credentials and arbitrary errors and snapshot objects', () => {
  const d = createDiagnostics(); d.enable();
  const data = { selection: 'gym', status: 'failure', error: 'https://example.test/?key=SECRET',
    apiKey: 'SECRET', headers: { authorization: 'SECRET' }, response: { secret: 'SECRET' }, httpStatus: 403 };
  d.record('api', data); data.httpStatus = 200;
  d.record('api', { selection: 'perks', status: 'failure', error: 'timeout' });
  const out = read(d); assert(!d.exportJSON().includes('SECRET'));
  assert.deepEqual(out.events[0].data, { selection: 'gym', status: 'failure', httpStatus: 403 });
  assert.equal(out.events[1].data.error, 'timeout');
});

test('training outcome source survives export while unknown sources remain excluded', () => {
  const d = createDiagnostics(); d.enable();
  for (const source of ['native', 'previously-observed', 'SECRET'])
    d.record('training', { stage: 'outcome', status: 'estimated', source });
  const events = read(d).events;
  assert.equal(events[0].data.source, 'native');
  assert.equal(events[1].data.source, 'previously-observed');
  assert.equal(events[2].data.source, undefined);
});

test('normalized planner input is captured independently and replays', () => {
  const input = { stats: { strength: { kind: 'native', value: '60', protected: false },
    speed: { kind: 'native', value: '420', protected: true }, defense: { kind: 'native', value: '696969', protected: true },
    dexterity: { kind: 'native', value: '0', protected: true } },
    gyms: [{ id: 1, energy: 5, available: true, dots: { strength: .01 } }], perks: { strength: 1 },
    happiness: 0, naturalHappinessMax: 0, sessionEnergy: 100, available: 100, activeGym: 1 };
  const expected = structuredClone(createPlanner().plan(input)); const d = createDiagnostics(); d.enable();
  d.record('planner_input', input, 7); input.stats.strength.value = '999'; input.gyms[0].dots.strength = 10;
  const replay = read(d).events[0].data;
  assert.deepEqual(createPlanner().plan(replay), expected);
});

test('byte cap evicts old events', () => {
  const d = createDiagnostics(); d.enable();
  const gyms = Array.from({ length: 100 }, (_, id) => ({ id, energy: 5, available: true, dots: { strength: 1 } }));
  for (let i = 0; i < 100; i++) d.record('planner_input', { gyms });
  const out = read(d); assert(out.retention.evicted > 0); assert(out.retention.chargedBytes <= MAX_BYTES);
  assert(out.events.length < MAX_EVENTS);
});

test('standalone Web and PDA expose the same diagnostic contract', () => {
  global.window = {};
  const runtimes = ['web', 'pda'].map(edition => require(`../${edition}/gym_advisor_${edition}.js`).createNiceRuntime());
  delete global.window;
  const exports = runtimes.map(runtime => {
    const recorded = [];
    const d = runtime.createDiagnostics({ now: () => 123, onRecorded: event => recorded.push(event) }); d.enable();
    d.record('api', { selection: 'gym', status: 'failure', error: 'network', message: 'secret' }, 1);
    d.record('training', { stage: 'outcome', status: 'estimated', source: 'native' }, 2);
    assert.equal(read(d).events[1].data.source, 'native');
    assert.deepEqual(recorded, read(d).events);
    return d.exportJSON();
  });
  assert.equal(exports[0], exports[1]);
  assert.equal(exports[0], (() => { const d = createDiagnostics({ now: () => 123 }); d.enable();
    d.record('api', { selection: 'gym', status: 'failure', error: 'network' }, 1);
    d.record('training', { stage: 'outcome', status: 'estimated', source: 'native' }, 2); return d.exportJSON(); })());
});

test('standalone runtimes expose the shared diagnostic persistence APIs', () => {
  global.window = {};
  try {
    for (const edition of ['web', 'pda']) {
      const runtime = require(`../${edition}/gym_advisor_${edition}.js`).createNiceRuntime();
      assert.equal(typeof runtime.openDiagnosticStore, 'function');
      assert.equal(typeof runtime.createDiagnosticPersistence, 'function');
      assert.equal(typeof runtime.sessionId, 'function');
    }
  } finally { delete global.window; }
});

test('expanded decision contracts omit signatures, credentials and arbitrary reasons', () => {
  const { recordPlannerDecision } = require('../src/diagnostics');
  const d = createDiagnostics(); d.enable();
  const result = { status: 'candidate', phase: 'global', plan: { profiles: ['1,0','0,1','0,0','0,0'],
    signature: 'SECRET', order: ['strength'], stat: 'strength', target: [69,70] },
    search: { status: 'limit', reason: 'SECRET', exhausted: true },
    recommendation: { stat: 'strength', action: { gym: { id: 1, apiKey: 'SECRET' }, count: 1, cost: 5 } } };
  recordPlannerDecision(d, result, { limits: { budget: { localWork: 10, apiKey: 'SECRET' } } }, 1, 'calculated');
  const json = d.exportJSON(), data = JSON.parse(json).events[0].data;
  assert(!json.includes('SECRET')); assert.equal(data.assignment.target.lower, 69);
  assert.equal(data.globalLimit.reason, undefined); assert.equal(data.globalLimit.exhausted, true);
});
