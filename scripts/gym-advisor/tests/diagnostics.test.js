'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createDiagnostics, sanitizeDiagnosticEvent, MAX_EVENTS, MAX_BYTES } = require('../src/diagnostics');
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
  assert.equal(d.record('settings', { mode: 'normal' }), false);
  d.enable();
  assert.equal(d.record('unknown', {}), false);
  assert.equal(d.record('settings', null), false);
  assert.equal(recorded, 0); assert.equal(changes, 0);
  assert.equal(d.record('settings', { mode: 'normal' }), true);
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
  assert.equal(d.record('settings', { mode: 'normal' }), false);
  assert.equal(recorded, 0); assert.equal(changes, 1);
  assert.deepEqual(d.status(), { count: 0, evicted: 0, rejected: 1 });
});

test('disabled calls avoid touching payload; transitions and clear retain explicit control', () => {
  const d = createDiagnostics();
  const payload = new Proxy({}, { get() { throw Error('payload accessed'); } });
  assert.equal(d.record('state', payload), false);
  d.enable(); assert.equal(d.isEnabled(), true);
  d.record('settings', { mode: 'normal' });
  d.disable(); assert.equal(d.record('settings', payload), false);
  assert.equal(read(d).events.length, 1);
  d.clear(); assert.equal(read(d).events.length, 0); assert.equal(d.isEnabled(), false);
  d.enable(); d.record('settings', { mode: 'normal' });
  assert.equal(read(d).events[0].sequence, 1);
});

test('events have bounded deterministic retention, timestamps and correlations', () => {
  let time = 0; const d = createDiagnostics({ now: () => ++time }); d.enable();
  for (let i = 0; i < MAX_EVENTS + 2; i++) d.record('api', { durationMs: i }, i);
  const out = read(d);
  assert.equal(out.schemaVersion, 1); assert.equal(out.events.length, MAX_EVENTS);
  assert.equal(out.retention.evicted, 2); assert(out.retention.chargedBytes <= MAX_BYTES);
  assert.deepEqual([out.events[0].sequence, out.events[0].timestamp, out.events[0].correlationId], [3, 3, 2]);
  assert.equal(out.events.at(-1).data.durationMs, MAX_EVENTS + 1);
});

test('contracts exclude credentials and arbitrary errors and snapshot objects', () => {
  const d = createDiagnostics(); d.enable();
  const data = { selection: 'perks', status: 'failure', error: 'https://example.test/?key=SECRET',
    apiKey: 'SECRET', headers: { authorization: 'SECRET' }, response: { secret: 'SECRET' }, httpStatus: 403 };
  d.record('api', data); data.httpStatus = 200;
  d.record('api', { selection: 'perks', status: 'failure', error: 'timeout' });
  const out = read(d); assert(!d.exportJSON().includes('SECRET'));
  assert.deepEqual(out.events[0].data, { selection: 'perks', status: 'failure', httpStatus: 403 });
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

test('byte cap evicts old events', () => {
  const d = createDiagnostics(); d.enable();
  const gym = { id: 33, name: 'The Sports Science Lab', energy: 10, available: true,
    dots: { strength: 7, speed: 7, defense: 7, dexterity: 7 } };
  const payload = { stats: { strength: 50000000, speed: 50000000, defense: 50000000, dexterity: 50000000 },
    targets: { strength: 25, speed: 25, defense: 25, dexterity: 25 },
    perks: { strength: 1.2, speed: 1.2, defense: 1.2, dexterity: 1.2 },
    gyms: { strength: gym, speed: gym, defense: gym, dexterity: gym } };
  for (let i = 0; i < MAX_EVENTS; i++) d.record('normal_input', payload);
  const out = read(d); assert(out.retention.evicted > 0); assert(out.retention.chargedBytes <= MAX_BYTES);
  assert(out.events.length < MAX_EVENTS);
});

test('standalone Web and PDA expose the same diagnostic contract', () => {
  global.window = {};
  const runtimes = ['web', 'pda'].map(edition => require(`../${edition}/gym_advisor_${edition}.js`).createGymRuntime());
  delete global.window;
  const exports = runtimes.map(runtime => {
    const recorded = [];
    const d = runtime.createDiagnostics({ now: () => 123, onRecorded: event => recorded.push(event) }); d.enable();
    d.record('api', { selection: 'perks', status: 'failure', error: 'network', message: 'secret' }, 1);
    d.record('training', { stage: 'outcome', status: 'estimated', source: 'native' }, 2);
    assert.equal(read(d).events[1].data.source, 'native');
    assert.deepEqual(recorded, read(d).events);
    return d.exportJSON();
  });
  assert.equal(exports[0], exports[1]);
  assert.equal(exports[0], (() => { const d = createDiagnostics({ now: () => 123 }); d.enable();
    d.record('api', { selection: 'perks', status: 'failure', error: 'network' }, 1);
    d.record('training', { stage: 'outcome', status: 'estimated', source: 'native' }, 2); return d.exportJSON(); })());
});

test('standalone runtimes expose the shared diagnostic persistence APIs', () => {
  global.window = {};
  try {
    for (const edition of ['web', 'pda']) {
      const runtime = require(`../${edition}/gym_advisor_${edition}.js`).createGymRuntime();
      assert.equal(typeof runtime.openDiagnosticStore, 'function');
      assert.equal(typeof runtime.createDiagnosticPersistence, 'function');
      assert.equal(typeof runtime.sessionId, 'function');
    }
  } finally { delete global.window; }
});


test('legacy ordinary diagnostic records remain readable after mode removal', () => {
  const ordinary = { timestamp: 1, type: 'decision', data: { status: 'candidate', phase: 'normal', estimatedGain: 12.5 } };
  assert.deepEqual(sanitizeDiagnosticEvent(ordinary), ordinary);
  assert.equal(sanitizeDiagnosticEvent({ timestamp: 2, type: 'planner_input', data: {} }), null);
});
