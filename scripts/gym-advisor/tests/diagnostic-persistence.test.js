'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createDiagnosticPersistence } = require('../src/diagnostic-persistence');
const { MAX_EVENTS, MAX_BYTES, sanitizeDiagnosticEvent } = require('../src/diagnostics');

const crypto = { getRandomValues(bytes) { bytes.fill(7); return bytes; } };
const meta = enabled => ({ enabled, generation: 3, preferenceRevision: 4, count: 8 });
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function clock() {
  const jobs = new Map(); let next = 0;
  return { jobs, schedule(fn, delay) { const id = ++next; jobs.set(id, { fn, delay }); return id; },
    cancel(id) { jobs.delete(id); }, run() { const [id, job] = jobs.entries().next().value; jobs.delete(id); job.fn(); } };
}
function fixture(enabled = true) {
  const timers = clock(), calls = [], writes = [], preferences = [], clears = [];
  let stored = meta(enabled), events = [{ type: 'old' }];
  const adapter = { async load(account) { calls.push(account); return { metadata: { ...stored }, events: [...events] }; },
    append(account, batch) { const result = deferred(); writes.push({ account, batch, ...result }); return result.promise; },
    setEnabled(account, value) { const result = deferred(); preferences.push({ account, value, ...result,
      commit() { if (stored.enabled !== value) stored = { ...stored, enabled: value, preferenceRevision: stored.preferenceRevision + 1 };
        result.resolve({ ...stored }); } }); return result.promise; },
    clear(account) { const result = deferred(); clears.push({ account, ...result,
      commit() { events = []; stored = { ...stored, generation: stored.generation + 1, count: 0 };
        result.resolve({ ...stored }); } }); return result.promise; } };
  const options = { adapter, account: 42, crypto, schedule: timers.schedule, cancel: timers.cancel, now: () => 123 };
  return { adapter, timers, calls, writes, preferences, clears, options };
}
const tick = () => new Promise(resolve => setImmediate(resolve));
const record = (bridge, n) => bridge.recorder.record('calculation', { durationMs: n }, n);
const success = count => ({ status: 'appended', metadata: { ...meta(true), count } });

test('restores preference without importing committed history and disabled state schedules nothing', async () => {
  for (const enabled of [false, true]) {
    const f = fixture(enabled), bridge = await createDiagnosticPersistence(f.options);
    assert.deepEqual(f.calls, [42]); assert.equal(bridge.recorder.isEnabled(), enabled);
    assert.equal(JSON.parse(bridge.recorder.exportJSON()).events.length, 0);
    assert.equal(bridge.status().metadata.enabled, enabled);
    if (!enabled) { assert.equal(record(bridge, 1), false); assert.equal(f.timers.jobs.size, 0); }
  }
});

test('writes batches with stored revision and single session; concurrent flushes coalesce', async () => {
  const f = fixture(), bridge = await createDiagnosticPersistence(f.options);
  for (let i = 0; i < 205; i++) record(bridge, i);
  assert.equal(f.timers.jobs.size, 1); assert.equal([...f.timers.jobs.values()][0].delay, 250);
  const first = bridge.flush(), same = bridge.flush(); assert.equal(first, same);
  await tick(); assert.equal(f.writes.length, 1); assert.equal(f.timers.jobs.size, 0);
  const { account, batch } = f.writes[0];
  assert.equal(account, 42); assert.equal(batch.generation, 3); assert.equal(batch.preferenceRevision, 4);
  assert.equal(batch.sessionId, '07'.repeat(16)); assert.equal(batch.events.length, 100);
  assert.deepEqual(batch.events[0], { sequence: 1, timestamp: 123, type: 'calculation', data: { durationMs: 0 }, correlationId: 0 });
  record(bridge, 205);
  f.writes[0].resolve(success(108)); assert.equal(await first, true);
  assert.equal(bridge.status().metadata.count, 108); assert.equal(f.timers.jobs.size, 1);
  f.timers.run(); await tick(); assert.equal(f.writes[1].batch.events.length, 100);
  f.writes[1].resolve(success(208)); await tick();
  f.timers.run(); await tick(); assert.equal(f.writes[2].batch.events.length, 6);
  const numbers = f.writes.flatMap(write => write.batch.events.map(event => event.data.durationMs));
  assert.deepEqual(numbers, Array.from({ length: 206 }, (_, i) => i));
  f.writes[2].resolve(success(214)); await tick(); assert.equal(f.timers.jobs.size, 0);
});

test('pending count and bytes remain bounded including an outstanding batch', async () => {
  const f = fixture(), bridge = await createDiagnosticPersistence(f.options);
  for (let i = 0; i < 100; i++) record(bridge, i);
  const writing = bridge.flush(); await tick();
  for (let i = 100; i < 800; i++) record(bridge, i);
  let status = bridge.status();
  assert.equal(status.pending + status.writing, MAX_EVENTS); assert.equal(status.dropped, 300);
  const gyms = Array.from({ length: 100 }, (_, id) => ({ id, energy: 5, available: true, dots: { strength: 1 } }));
  for (let i = 0; i < 100; i++) bridge.recorder.record('planner_input', { gyms });
  status = bridge.status(); assert(status.pendingBytes + status.writingBytes <= MAX_BYTES);
  assert(status.pending + status.writing <= MAX_EVENTS); assert(status.dropped > 300);
  f.writes[0].resolve(success(108)); await writing;
});

test('stale response discards pending evidence and suspends future persistence', async () => {
  const f = fixture(), bridge = await createDiagnosticPersistence(f.options);
  record(bridge, 1); const writing = bridge.flush(); await tick(); record(bridge, 2);
  f.writes[0].resolve({ status: 'stale', metadata: { ...meta(false), generation: 4 } });
  assert.equal(await writing, false); assert.equal(bridge.status().state, 'stale');
  assert.equal(bridge.status().pending, 0); assert.equal(record(bridge, 3), false);
  assert.equal(await bridge.flush(), false); assert.equal(f.writes.length, 1); assert.equal(f.timers.jobs.size, 0);
});

test('storage failures leave recording safe and never trigger automatic retries', async () => {
  const f = fixture(), bridge = await createDiagnosticPersistence(f.options);
  record(bridge, 1); const writing = bridge.flush(); await tick(); record(bridge, 2);
  f.writes[0].reject(Error('quota')); assert.equal(await writing, false);
  assert.equal(bridge.status().state, 'failed'); assert.equal(record(bridge, 3), true);
  assert.equal(f.timers.jobs.size, 0); assert.equal(await bridge.flush(), false); assert.equal(f.writes.length, 1);
  assert.equal(JSON.parse(bridge.recorder.exportJSON()).events.length, 3);
  const broken = fixture(); broken.adapter.load = () => Promise.reject(Error('unavailable'));
  const fallback = await createDiagnosticPersistence(broken.options);
  assert.equal(fallback.status().state, 'failed'); assert.equal(fallback.recorder.isEnabled(), false);
  fallback.recorder.enable(); assert.equal(record(fallback, 4), true); assert.equal(broken.timers.jobs.size, 0);
  await assert.rejects(createDiagnosticPersistence({ ...f.options, account: 0 }), /Verified account/);
});

test('preference changes persist and restore with updated append revision', async () => {
  const f = fixture(false), bridge = await createDiagnosticPersistence(f.options);
  const enabling = bridge.setEnabled(true); await tick();
  assert.equal(bridge.recorder.isEnabled(), false);
  assert.deepEqual([f.preferences[0].account, f.preferences[0].value], [42, true]);
  f.preferences[0].commit(); assert.equal(await enabling, true);
  assert.equal(bridge.recorder.isEnabled(), true); assert.equal(bridge.status().metadata.preferenceRevision, 5);
  record(bridge, 1); const writing = bridge.flush(); await tick();
  assert.equal(f.writes[0].batch.preferenceRevision, 5);
  f.writes[0].resolve({ status: 'appended', metadata: { ...meta(true), preferenceRevision: 5 } });
  assert.equal(await writing, true);
  const restored = await createDiagnosticPersistence(f.options);
  assert.equal(restored.recorder.isEnabled(), true);
  const disabling = bridge.setEnabled(false); await tick();
  assert.equal(f.preferences[1].value, false); f.preferences[1].commit();
  assert.equal(await disabling, true); assert.equal(bridge.status().metadata.preferenceRevision, 6);
  assert.equal((await createDiagnosticPersistence(f.options)).recorder.isEnabled(), false);
});

test('disable stops capture immediately and drains every accepted batch before preference update', async () => {
  const f = fixture(), bridge = await createDiagnosticPersistence(f.options);
  for (let i = 0; i < 205; i++) record(bridge, i);
  const first = bridge.flush(); await tick();
  const disabling = bridge.setEnabled(false);
  assert.equal(bridge.recorder.isEnabled(), false); assert.equal(record(bridge, 999), false);
  assert.equal(f.timers.jobs.size, 0); assert.equal(f.preferences.length, 0);
  f.writes[0].resolve(success(108)); await first; await tick();
  assert.equal(f.writes[1].batch.events.length, 100); assert.equal(f.preferences.length, 0);
  f.writes[1].resolve(success(208)); await tick();
  assert.equal(f.writes[2].batch.events.length, 5);
  assert(f.writes.every(write => write.batch.preferenceRevision === 4));
  f.writes[2].resolve(success(213)); await tick();
  assert.equal(f.preferences.length, 1); assert.equal(f.preferences[0].value, false);
  f.preferences[0].commit(); assert.equal(await disabling, true);
  assert.equal(bridge.status().pending, 0); assert.equal(f.timers.jobs.size, 0);
});

test('overlapping preference requests serialize and late enable cannot undo disable', async () => {
  const f = fixture(false), bridge = await createDiagnosticPersistence(f.options);
  const enable = bridge.setEnabled(true); await tick();
  const disable = bridge.setEnabled(false);
  f.preferences[0].commit(); assert.equal(await enable, true); await tick();
  assert.equal(bridge.recorder.isEnabled(), false); assert.equal(f.preferences[1].value, false);
  f.preferences[1].commit(); assert.equal(await disable, true);
  assert.equal(bridge.recorder.isEnabled(), false); assert.equal(bridge.status().metadata.enabled, false);
  const again = bridge.setEnabled(true); await tick(); f.preferences[2].commit();
  assert.equal(await again, true); assert.equal(bridge.recorder.isEnabled(), true);
});

test('preference and drain failures return false and do not claim a persisted change', async () => {
  const f = fixture(false), bridge = await createDiagnosticPersistence(f.options);
  const enable = bridge.setEnabled(true); await tick(); f.preferences[0].reject(Error('quota'));
  assert.equal(await enable, false); assert.equal(bridge.recorder.isEnabled(), false);
  assert.equal(bridge.status().state, 'failed'); assert.equal(bridge.status().metadata.enabled, false);
  assert.equal(await bridge.setEnabled(false), false);
  await assert.rejects(bridge.setEnabled('yes'), /Invalid recording preference/);
  for (const stale of [false, true]) {
    const g = fixture(), b = await createDiagnosticPersistence(g.options);
    record(b, 1); const disable = b.setEnabled(false); await tick();
    if (stale) g.writes[0].resolve({ status: 'stale', metadata: meta(false) });
    else g.writes[0].reject(Error('aborted'));
    assert.equal(await disable, false); assert.equal(b.status().state, stale ? 'stale' : 'failed');
    assert.equal(b.recorder.isEnabled(), false); assert.equal(g.preferences.length, 0);
  }
});

test('clear pauses capture, drops pending events and preserves enabled preference', async () => {
  for (const enabled of [false, true]) {
    const f = fixture(enabled), bridge = await createDiagnosticPersistence(f.options);
    if (enabled) { record(bridge, 1); assert.equal(f.timers.jobs.size, 1); }
    const clearing = bridge.clear();
    assert.equal(bridge.recorder.isEnabled(), false); assert.equal(record(bridge, 2), false);
    assert.equal(f.timers.jobs.size, 0);
    await tick(); assert.equal(bridge.status().pending, 0); assert.equal(f.clears[0].account, 42); assert.equal(f.writes.length, 0);
    f.clears[0].commit(); assert.equal(await clearing, true);
    assert.equal(bridge.status().metadata.generation, 4);
    assert.equal(bridge.recorder.isEnabled(), enabled);
    assert.equal(JSON.parse(bridge.recorder.exportJSON()).events.length, 0);
    const loaded = await f.adapter.load(42); assert.deepEqual(loaded.events, []);
    assert.equal((await createDiagnosticPersistence(f.options)).recorder.isEnabled(), enabled);
    if (enabled) {
      assert.equal(record(bridge, 3), true); const writing = bridge.flush(); await tick();
      assert.equal(f.writes[0].batch.generation, 4);
      assert.deepEqual(f.writes[0].batch.events.map(event => event.data.durationMs), [3]);
      f.writes[0].resolve({ status: 'appended', metadata: { ...meta(true), generation: 4 } });
      assert.equal(await writing, true);
    }
  }
});

test('clear waits for the outstanding append and removes remaining old-generation evidence', async () => {
  const f = fixture(), bridge = await createDiagnosticPersistence(f.options);
  record(bridge, 1); const writing = bridge.flush(); await tick(); record(bridge, 2);
  const clearing = bridge.clear(); await tick();
  assert.equal(f.clears.length, 0); assert.equal(record(bridge, 3), false);
  f.writes[0].resolve(success(9)); assert.equal(await writing, true); await tick();
  assert.equal(f.clears.length, 1); assert.equal(f.writes.length, 1);
  f.clears[0].commit(); assert.equal(await clearing, true);
  assert.equal(bridge.status().pending, 0); assert.equal(bridge.status().metadata.generation, 4);
  assert.equal(record(bridge, 4), true); const next = bridge.flush(); await tick();
  assert.equal(f.writes[1].batch.generation, 4);
  assert.deepEqual(f.writes[1].batch.events.map(event => event.data.durationMs), [4]);
  f.writes[1].resolve({ status: 'appended', metadata: { ...meta(true), generation: 4 } }); await next;
});

test('clear and preference changes serialize without resuming capture early', async () => {
  const f = fixture(false), bridge = await createDiagnosticPersistence(f.options);
  const enable = bridge.setEnabled(true); await tick();
  const clearing = bridge.clear(); f.preferences[0].commit(); assert.equal(await enable, true); await tick();
  assert.equal(bridge.recorder.isEnabled(), false); assert.equal(f.clears.length, 1);
  const disable = bridge.setEnabled(false); f.clears[0].commit(); assert.equal(await clearing, true); await tick();
  assert.equal(bridge.recorder.isEnabled(), false); assert.equal(f.preferences[1].value, false);
  f.preferences[1].commit(); assert.equal(await disable, true);
  assert.equal(bridge.recorder.isEnabled(), false); assert.equal(bridge.status().metadata.enabled, false);
  assert.equal(bridge.status().metadata.generation, 4);
});

test('clear failure reports failure and retains in-memory history', async () => {
  const f = fixture(), bridge = await createDiagnosticPersistence(f.options);
  record(bridge, 1); const clearing = bridge.clear(); await tick();
  f.clears[0].reject(Error('aborted')); assert.equal(await clearing, false);
  assert.equal(bridge.status().state, 'failed'); assert.equal(bridge.status().metadata.generation, 3);
  assert.equal(bridge.recorder.isEnabled(), false);
  assert.equal(JSON.parse(bridge.recorder.exportJSON()).events.length, 1);
  assert.equal((await f.adapter.load(42)).events.length, 1);
});

test('clear fences a stale append and may recover a failed append transactionally', async () => {
  for (const stale of [false, true]) {
    const f = fixture(), bridge = await createDiagnosticPersistence(f.options);
    record(bridge, 1); const writing = bridge.flush(); await tick();
    const clearing = bridge.clear();
    if (stale) f.writes[0].resolve({ status: 'stale', metadata: meta(false) });
    else f.writes[0].reject(Error('aborted'));
    assert.equal(await writing, false); await tick();
    if (stale) {
      assert.equal(await clearing, false); assert.equal(f.clears.length, 0);
    } else {
      assert.equal(f.clears.length, 1); f.clears[0].commit();
      assert.equal(await clearing, true); assert.equal(bridge.status().metadata.generation, 4);
    }
  }
});

function exportFixture(enabled = true) {
  const timers = clock(), writes = [], loads = [], clears = [];
  let metadata = { ...meta(enabled), schemaVersion: 1, count: 2, chargedBytes: 300, evicted: 1, rejected: 0, nextSequence: 3 };
  let events = [1, 2].map((sequence, i) => ({ sequence, sessionId: (i ? '02' : '01').repeat(16),
    timestamp: sequence, type: 'calculation', data: { durationMs: sequence }, correlationId: 1 }));
  let loadGate = null;
  const adapter = {
    async load(account) { loads.push(account); if (loadGate) await loadGate.promise;
      return { metadata: { ...metadata }, events: structuredClone(events), corrupt: false }; },
    append(account, batch) { const result = deferred(); writes.push({ account, batch, ...result,
      commit() { for (const event of batch.events) events.push({ ...sanitizeDiagnosticEvent(event), sequence: metadata.nextSequence++, sessionId: batch.sessionId });
        metadata.count = events.length; metadata.chargedBytes += 100 * batch.events.length;
        result.resolve({ status: 'appended', metadata: { ...metadata } }); } }); return result.promise; },
    async setEnabled(account, value) { if (metadata.enabled !== value) metadata.preferenceRevision++;
      metadata.enabled = value; return { ...metadata }; },
    clear(account) { const result = deferred(); clears.push({ account, ...result, commit() {
      events = []; metadata.generation++; metadata.count = metadata.chargedBytes = metadata.evicted = metadata.rejected = 0;
      result.resolve({ ...metadata }); } }); return result.promise; }
  };
  return { adapter, timers, writes, loads, clears,
    options: { adapter, account: 42, crypto, schedule: timers.schedule, cancel: timers.cancel, now: () => 123 },
    gateLoad() { loadGate = deferred(); return loadGate; },
    changeGeneration() { metadata.generation++; events = []; metadata.count = 0; },
    remoteEnabled(value) { if (metadata.enabled !== value) metadata.preferenceRevision++; metadata.enabled = value; } };
}

test('export loads authoritative multi-session history and retains it while disabled', async () => {
  const f = exportFixture(false), bridge = await createDiagnosticPersistence(f.options);
  const out = JSON.parse(await bridge.exportJSON());
  assert.deepEqual(out.persistence, { complete: true }); assert.equal(out.schemaVersion, 1);
  assert.deepEqual(out.events.map(e => [e.sequence, e.sessionId, e.correlationId]),
    [[1, '01'.repeat(16), 1], [2, '02'.repeat(16), 1]]);
  assert.deepEqual(out.retention, { maxEvents: MAX_EVENTS, maxBytes: MAX_BYTES, chargedBytes: 300, evicted: 1, rejected: 0 });
  assert.deepEqual((await f.adapter.load(42)).events, out.events); assert.equal(bridge.recorder.isEnabled(), false);
});

test('export drains prior writes once and excludes events arriving during export', async () => {
  const f = exportFixture(), bridge = await createDiagnosticPersistence(f.options);
  record(bridge, 10); const writing = bridge.flush(); await tick(); record(bridge, 11);
  const exported = bridge.exportJSON(); await tick(); record(bridge, 12);
  f.writes[0].commit(); await writing; await tick();
  assert.deepEqual(f.writes[1].batch.events.map(e => e.data.durationMs), [11]);
  record(bridge, 13); f.writes[1].commit();
  const out = JSON.parse(await exported);
  assert.deepEqual(out.events.map(e => e.data.durationMs), [1, 2, 10, 11]);
  assert.equal(new Set(out.events.map(e => e.sequence)).size, out.events.length);
  assert.equal(bridge.status().pending, 2); assert.equal(f.timers.jobs.size, 1);
  const next = bridge.flush(); await tick(); assert.deepEqual(f.writes[2].batch.events.map(e => e.data.durationMs), [12, 13]);
  f.writes[2].commit(); await next;
});

test('export serializes with clear and preferences without restoring cleared evidence', async () => {
  const f = exportFixture(), bridge = await createDiagnosticPersistence(f.options);
  record(bridge, 10); const exported = bridge.exportJSON(); await tick();
  const clearing = bridge.clear(), disabling = bridge.setEnabled(false); await tick();
  assert.equal(f.clears.length, 0); f.writes[0].commit();
  const snapshot = JSON.parse(await exported); assert.equal(snapshot.events.at(-1).data.durationMs, 10);
  await tick(); assert.equal(f.clears.length, 1); f.clears[0].commit();
  assert.equal(await clearing, true); assert.equal(await disabling, true);
  const after = JSON.parse(await bridge.exportJSON()); assert.deepEqual(after.events, []);
  assert.equal(bridge.recorder.isEnabled(), false);
});

test('failed or stale persistence exports sanitized session evidence and marks it incomplete', async () => {
  for (const stale of [false, true]) {
    const f = exportFixture(), bridge = await createDiagnosticPersistence(f.options);
    bridge.recorder.record('api', { selection: 'gym', status: 'failure', error: 'SECRET', apiKey: 'SECRET' }, 4);
    const exported = bridge.exportJSON(); await tick();
    if (stale) f.writes[0].resolve({ status: 'stale', metadata: meta(false) });
    else f.writes[0].reject(Error('quota'));
    const out = JSON.parse(await exported);
    assert.deepEqual(out.persistence, { complete: false, reason: stale ? 'stale' : 'failed' });
    assert.equal(out.events.length, stale ? 0 : 1);
    if (!stale) assert.equal(out.events[0].sessionId, '07'.repeat(16));
    assert(!JSON.stringify(out).includes('SECRET'));
  }
  const f = exportFixture(), bridge = await createDiagnosticPersistence(f.options);
  f.changeGeneration(); const out = JSON.parse(await bridge.exportJSON());
  assert.deepEqual(out.persistence, { complete: false, reason: 'stale' });
  assert.equal(bridge.status().state, 'stale');
});

test('load failure returns incomplete evidence and captures no later events', async () => {
  const f = exportFixture(), bridge = await createDiagnosticPersistence(f.options);
  const gate = f.gateLoad(); const exported = bridge.exportJSON(); await tick();
  record(bridge, 12); gate.reject(Error('offline'));
  const out = JSON.parse(await exported); assert.equal(out.persistence.reason, 'failed');
  assert.deepEqual(out.events, []); assert.equal(bridge.recorder.isEnabled(), true);
});

test('recording resumes after an export queued behind a successful clear', async () => {
  const f = exportFixture(), bridge = await createDiagnosticPersistence(f.options);
  const clearing = bridge.clear(), exported = bridge.exportJSON(); await tick();
  f.clears[0].commit(); assert.equal(await clearing, true);
  assert.deepEqual(JSON.parse(await exported).events, []);
  assert.equal(bridge.recorder.isEnabled(), true);
  assert.equal(record(bridge, 7), true);
  const writing = bridge.flush(); await tick(); f.writes[0].commit(); await writing;
});

function notificationChannel() {
  const listeners = new Set(), sent = [];
  return { sent, addEventListener(type, fn) { listeners.add(fn); }, removeEventListener(type, fn) { listeners.delete(fn); },
    postMessage(data) { sent.push(data); }, emit(data) { for (const fn of listeners) fn({ data }); } };
}

test('notification reconciles remote preference and ignores other accounts and obsolete signals', async () => {
  const f = exportFixture(false), channel = notificationChannel();
  const bridge = await createDiagnosticPersistence({ ...f.options, channel });
  channel.emit({ account: 99 }); await tick(); assert.equal(f.loads.length, 1);
  f.remoteEnabled(true); channel.emit({ account: 42, enabled: false }); await tick();
  assert.equal(bridge.recorder.isEnabled(), true); assert.equal(bridge.status().metadata.preferenceRevision, 5);
  record(bridge, 4); f.remoteEnabled(false); channel.emit({ account: 42, enabled: true }); await tick();
  assert.equal(bridge.recorder.isEnabled(), false); assert.equal(bridge.status().pending, 0);
  channel.emit({ account: 42 }); await tick(); assert.equal(bridge.recorder.isEnabled(), false);
  bridge.dispose(); channel.emit({ account: 42 }); await tick(); assert.equal(bridge.recorder.isEnabled(), false);
});

test('remote clear discards pending and old fallback evidence even if storage later fails', async () => {
  const f = exportFixture(), channel = notificationChannel();
  const bridge = await createDiagnosticPersistence({ ...f.options, channel });
  record(bridge, 10); f.changeGeneration(); channel.emit({ account: 42 }); await tick();
  assert.equal(bridge.status().metadata.generation, 4); assert.equal(bridge.status().pending, 0);
  assert.equal(JSON.parse(bridge.recorder.exportJSON()).events.length, 0);
  assert.equal(record(bridge, 11), true);
  const output = bridge.exportJSON(); await tick();
  f.writes[0].reject(Error('quota'));
  const out = JSON.parse(await output); assert.equal(out.persistence.complete, false);
  assert.deepEqual(out.events.map(e => e.data.durationMs), [11]);
});

test('stale append automatically reconciles remote clear without replaying the old batch', async () => {
  const f = exportFixture(), bridge = await createDiagnosticPersistence(f.options);
  record(bridge, 1); const write = bridge.flush(); await tick(); record(bridge, 2);
  f.changeGeneration(); f.writes[0].resolve({ status: 'stale', metadata: { ...meta(true), generation: 4 } });
  assert.equal(await write, false); await tick();
  assert.equal(bridge.status().state, 'ready'); assert.equal(bridge.status().metadata.generation, 4);
  assert.equal(bridge.status().pending, 0); assert.equal(JSON.parse(bridge.recorder.exportJSON()).events.length, 0);
  assert.equal(f.writes.length, 1); assert.equal(record(bridge, 3), true);
});

test('notifications serialize with local controls and optional transport may be absent', async () => {
  const f = fixture(false), channel = notificationChannel(), bridge = await createDiagnosticPersistence({ ...f.options, channel });
  const enabled = bridge.setEnabled(true); await tick(); channel.emit({ account: 42 });
  f.preferences[0].commit(); assert.equal(await enabled, true); await tick();
  assert.equal(bridge.recorder.isEnabled(), true); assert.deepEqual(channel.sent, [{ account: 42 }]);
  const noChannel = await createDiagnosticPersistence({ ...fixture().options, channel: null });
  assert.equal(await noChannel.reconcile(), true); assert.equal(noChannel.recorder.isEnabled(), true);
});

test('remote clear during an append waits for its stale completion before reconciliation', async () => {
  const f = exportFixture(), channel = notificationChannel();
  const bridge = await createDiagnosticPersistence({ ...f.options, channel });
  record(bridge, 1); const writing = bridge.flush(); await tick(); record(bridge, 2);
  f.changeGeneration(); channel.emit({ account: 42 });
  assert.equal(bridge.recorder.isEnabled(), false);
  f.writes[0].resolve({ status: 'stale', metadata: { ...meta(true), generation: 4 } });
  assert.equal(await writing, false); await tick();
  assert.equal(bridge.status().metadata.generation, 4); assert.equal(bridge.status().pending, 0);
  assert.equal(JSON.parse(bridge.recorder.exportJSON()).events.length, 0);
  assert.equal(bridge.recorder.isEnabled(), true); assert.equal(f.writes.length, 1);
});

test('notification during failed export redacts the older in-memory snapshot', async () => {
  const f = exportFixture(), channel = notificationChannel();
  const bridge = await createDiagnosticPersistence({ ...f.options, channel });
  record(bridge, 1); const writing = bridge.flush(); await tick(); f.writes[0].commit(); await writing;
  const gate = f.gateLoad(), exported = bridge.exportJSON(); await tick();
  f.changeGeneration(); channel.emit({ account: 42 }); gate.reject(Error('offline'));
  const out = JSON.parse(await exported); assert.equal(out.persistence.complete, false);
  assert.deepEqual(out.events, []); await tick();
});

test('obsolete metadata cannot roll back current state or leave recording paused', async () => {
  const f = exportFixture(), bridge = await createDiagnosticPersistence(f.options);
  f.adapter.load = async () => ({ metadata: { ...meta(false), generation: 2, preferenceRevision: 3 }, events: [] });
  assert.equal(await bridge.reconcile(), false);
  assert.equal(bridge.status().metadata.generation, 3); assert.equal(bridge.recorder.isEnabled(), true);
});

test('dispose prevents a pending reconciliation from resuming the recorder', async () => {
  const f = exportFixture(), bridge = await createDiagnosticPersistence(f.options);
  const gate = f.gateLoad(), reconciling = bridge.reconcile(); await tick();
  bridge.dispose(); gate.resolve(); assert.equal(await reconciling, false);
  assert.equal(bridge.recorder.isEnabled(), false);
});

test('dispose drains scheduled and outstanding writes once under the original account', async () => {
  const f = fixture(), channel = notificationChannel();
  const bridge = await createDiagnosticPersistence({ ...f.options, channel });
  record(bridge, 1); const first = bridge.flush(); await tick(); record(bridge, 2);
  let changes = 0; bridge.recorder.onChange(() => changes++);
  const disposing = bridge.dispose(); assert.equal(bridge.dispose(), disposing);
  assert.equal(bridge.recorder.isEnabled(), false); assert.equal(f.timers.jobs.size, 0);
  assert.equal(changes, 0); assert.equal(bridge.status().state, 'disposed');
  assert.equal(bridge.status().metadata, null); assert.equal(await bridge.exportJSON(), null);
  bridge.recorder.enable(); assert.equal(record(bridge, 3), false);
  f.writes[0].resolve(success(9)); assert.equal(await first, true); await tick();
  assert.equal(f.writes[1].account, 42);
  assert.deepEqual(f.writes[1].batch.events.map(e => e.data.durationMs), [2]);
  f.writes[1].resolve(success(10)); assert.equal(await disposing, true);
  channel.emit({ account: 42 }); await tick(); assert.equal(f.calls.length, 1);
  assert.deepEqual(JSON.parse(bridge.recorder.exportJSON()).events, []);
});

test('abort during initialization prevents activation and notification registration', async () => {
  const f = fixture(), gate = deferred(), controller = new AbortController(), channel = notificationChannel();
  f.adapter.load = () => gate.promise;
  const initializing = createDiagnosticPersistence({ ...f.options, abortSignal: controller.signal, channel });
  controller.abort(); gate.resolve({ metadata: meta(true), events: [] });
  const bridge = await initializing;
  assert.equal(bridge.status().state, 'disposed'); assert.equal(bridge.recorder.isEnabled(), false);
  channel.emit({ account: 42 }); await tick(); assert.equal(bridge.status().state, 'disposed');
  const already = new AbortController(); already.abort(); let calls = 0;
  const skipped = await createDiagnosticPersistence({ ...f.options, abortSignal: already.signal,
    adapter: { ...f.adapter, load() { calls++; } } });
  assert.equal(calls, 0); assert.equal(skipped.status().state, 'disposed');
  await assert.rejects(createDiagnosticPersistence({ ...f.options, account: null }), /Verified account/);
});

test('replacement account stays isolated from obsolete enable and export completions', async () => {
  const old = fixture(false), bridge = await createDiagnosticPersistence(old.options);
  const enabling = bridge.setEnabled(true); await tick();
  const disposing = bridge.dispose();
  const next = fixture(true), replacement = await createDiagnosticPersistence({ ...next.options, account: 99 });
  assert.equal(replacement.recorder.isEnabled(), true); record(replacement, 9);
  old.preferences[0].commit(); await enabling; await disposing;
  assert.equal(bridge.recorder.isEnabled(), false); assert.equal(bridge.status().metadata, null);
  assert.equal(replacement.recorder.isEnabled(), true);
  assert.deepEqual(JSON.parse(replacement.recorder.exportJSON()).events.map(e => e.data.durationMs), [9]);
  assert.deepEqual(next.calls, [99]);
  const writing = replacement.flush(); await tick(); next.writes[0].resolve(success(9)); await writing;

  const f = exportFixture(), exportingBridge = await createDiagnosticPersistence(f.options);
  const gate = f.gateLoad(), exported = exportingBridge.exportJSON(); await tick();
  const ended = exportingBridge.dispose(); gate.resolve();
  assert.equal(await exported, null); await ended;
  assert.equal(exportingBridge.status().state, 'disposed');
});

test('account-scoped adapters restore distinct preferences and committed histories', async () => {
  const timers = clock(), stores = new Map([[42, { enabled: true, value: 42 }], [99, { enabled: false, value: 99 }]]);
  const adapter = { async load(account) { const store = stores.get(account);
    return { metadata: { ...meta(store.enabled), schemaVersion: 1, chargedBytes: 100, evicted: 0, rejected: 0 },
      events: [{ sequence: 1, sessionId: '01'.repeat(16), timestamp: 1, type: 'calculation', data: { durationMs: store.value } }] }; },
    append() { throw Error('unexpected'); } };
  const options = { adapter, crypto, schedule: timers.schedule, cancel: timers.cancel };
  const first = await createDiagnosticPersistence({ ...options, account: 42 });
  assert.equal(first.recorder.isEnabled(), true); assert.equal(JSON.parse(await first.exportJSON()).events[0].data.durationMs, 42);
  await first.dispose();
  const second = await createDiagnosticPersistence({ ...options, account: 99 });
  assert.equal(second.recorder.isEnabled(), false); assert.equal(JSON.parse(await second.exportJSON()).events[0].data.durationMs, 99);
  assert.equal(await first.exportJSON(), null); assert.equal(first.status().metadata, null);
});

test('failed append followed by remote clear reconciles without replay or obsolete fallback', async () => {
  const f = exportFixture(), channel = notificationChannel();
  const bridge = await createDiagnosticPersistence({ ...f.options, channel });
  record(bridge, 77); const writing = bridge.flush(); await tick();
  f.writes[0].reject(Error('uncertain')); assert.equal(await writing, false);
  f.changeGeneration(); channel.emit({ account: 42 }); await tick();
  assert.equal(bridge.status().metadata.generation, 4);
  assert.equal(bridge.status().state, 'failed'); assert.equal(f.writes.length, 1);
  const out = JSON.parse(await bridge.exportJSON());
  assert.equal(out.persistence.complete, false); assert.deepEqual(out.events, []);
  assert.equal(out.retention.chargedBytes, 0);
});

test('failed reconciliation after notification suppresses unverified evidence and charge', async () => {
  const f = exportFixture(), channel = notificationChannel();
  const bridge = await createDiagnosticPersistence({ ...f.options, channel });
  record(bridge, 77); const writing = bridge.flush(); await tick();
  f.writes[0].reject(Error('uncertain')); await writing;
  f.changeGeneration(); f.adapter.load = () => Promise.reject(Error('offline'));
  channel.emit({ account: 42 }); await tick();
  const out = JSON.parse(await bridge.exportJSON());
  assert.equal(out.persistence.complete, false); assert.deepEqual(out.events, []);
  assert.equal(out.retention.chargedBytes, 0); assert.equal(f.writes.length, 1);
});

test('initialization reloads authoritative preference after notification during a delayed load', async () => {
  const f = fixture(true), gate = deferred(), channel = notificationChannel(); let loads = 0;
  f.adapter.load = async () => { loads++; return loads === 1 ? gate.promise : { metadata: { ...meta(false), preferenceRevision: 5 }, events: [] }; };
  const initializing = createDiagnosticPersistence({ ...f.options, channel });
  channel.emit({ account: 42 }); gate.resolve({ metadata: meta(true), events: [] });
  const bridge = await initializing;
  assert.equal(loads, 2); assert.equal(bridge.recorder.isEnabled(), false);
  assert.equal(bridge.status().metadata.preferenceRevision, 5);
});

test('verified unchanged generation retains fallback evidence after an uncertain append', async () => {
  const f = exportFixture(), channel = notificationChannel();
  const bridge = await createDiagnosticPersistence({ ...f.options, channel });
  record(bridge, 77); const writing = bridge.flush(); await tick();
  f.writes[0].reject(Error('uncertain')); await writing;
  channel.emit({ account: 42 }); await tick();
  const out = JSON.parse(await bridge.exportJSON());
  assert.equal(out.persistence.complete, false);
  assert.deepEqual(out.events.map(event => event.data.durationMs), [77]);
  assert(out.retention.chargedBytes > 0); assert.equal(f.writes.length, 1);
});

test('notification during delayed reconciliation requires a fresh authoritative load', async () => {
  const f = exportFixture(), channel = notificationChannel();
  const bridge = await createDiagnosticPersistence({ ...f.options, channel });
  const gate = deferred(); let calls = 0;
  f.adapter.load = async () => { calls++; return calls === 1 ? gate.promise :
    { metadata: { ...meta(false), generation: 4, preferenceRevision: 5 }, events: [] }; };
  channel.emit({ account: 42 }); await tick(); channel.emit({ account: 42 });
  gate.resolve({ metadata: meta(true), events: [] }); await tick();
  assert.equal(calls, 2); assert.equal(bridge.status().metadata.generation, 4);
  assert.equal(bridge.recorder.isEnabled(), false);
});
