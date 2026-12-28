'use strict';

// Executed inside a real browser by diagnostic-store.test.js.
async function verifyDiagnosticStore(api) {
  const assert = (condition, message) => { if (!condition) throw Error(message); };
  const name = 'gym-test-' + api.sessionId(), a = await api.openDiagnosticStore({ name }), b = await api.openDiagnosticStore({ name });
  const sid1 = api.sessionId(), sid2 = api.sessionId();
  assert(sid1 !== sid2, 'session identifiers');
  let first = await a.load(101); assert(first.metadata.enabled === false && !first.events.length, 'default');
  const enabled = await a.setEnabled(101, true);
  const make = i => ({ timestamp: i + 1, type: 'api', data: { selection: 'perks', status: 'failure', error: 'network', apiKey: 'SECRET' }, correlationId: 1 });
  const batch = (id, entries, meta = enabled) => ({ generation: meta.generation, preferenceRevision: meta.preferenceRevision, sessionId: id, events: entries });
  await Promise.all([a.append(101, batch(sid1, [make(1)])), b.append(101, batch(sid2, [make(2)]))]);
  const restored = await b.load(101);
  assert(restored.events.length === 2 && restored.events[0].sequence === 1 && restored.events[1].sequence === 2, 'concurrent allocation');
  assert(restored.events[0].sessionId !== restored.events[1].sessionId, 'session isolation');
  assert(!JSON.stringify(restored).includes('SECRET'), 'credential exclusion');
  assert((await b.load(202)).events.length === 0, 'account isolation');
  let rejected = false; try { await a.load(null); } catch (_) { rejected = true; } assert(rejected, 'ambiguous account');
  const clearing = a.clear(101), pending = b.append(101, batch(sid2, [make(3)]));
  const cleared = await clearing, stale = await pending;
  assert(stale.status === 'stale' && !(await b.load(101)).events.length, 'clear fencing');
  const disabled = await b.setEnabled(101, false);
  assert(disabled.enabled === false && (await b.append(101, batch(sid1, [make(4)], cleared))).status === 'stale', 'preference fencing');
  const reenabled = await b.setEnabled(101, true);
  assert((await a.append(101, batch(sid1, [make(5)], cleared))).status === 'stale', 'disable and re-enable fencing');
  for (let n = 0; n < 6; n++) await a.append(101, batch(sid1, Array.from({ length: 100 }, (_, i) => make(n * 100 + i)), reenabled));
  const bounded = await b.load(101);
  assert(bounded.events.length === 500 && bounded.metadata.evicted === 100, 'count retention');
  assert(bounded.events[0].sequence === 103 && bounded.metadata.chargedBytes <= 512 * 1024, 'ordering and size');
  const account2 = await b.setEnabled(202, true);
  const gym = { id: 33, name: 'The Sports Science Lab', energy: 10, available: true,
    dots: { strength: 7, speed: 7, defense: 7, dexterity: 7 } };
  const data = { stats: { strength: 50000000, speed: 50000000, defense: 50000000, dexterity: 50000000 },
    targets: { strength: 25, speed: 25, defense: 25, dexterity: 25 },
    perks: { strength: 1.2, speed: 1.2, defense: 1.2, dexterity: 1.2 },
    gyms: { strength: gym, speed: gym, defense: gym, dexterity: gym } };
  for (let n = 0; n < 4; n++) {
    const large = Array.from({ length: 100 }, (_, i) => ({ timestamp: n * 100 + i + 1, type: 'normal_input', data }));
    await b.append(202, batch(sid2, large, account2));
  }
  const byteBounded = await a.load(202);
  assert(byteBounded.metadata.chargedBytes <= 512 * 1024 && byteBounded.metadata.evicted > 0, 'byte retention');
  assert((await a.load(101)).events.length === 500, 'retention account isolation');
  a.close(); const reopened = await api.openDiagnosticStore({ name });
  assert((await reopened.load(101)).events.length === 500 && (await reopened.load(101)).metadata.enabled, 'independent restart');
  const rawOpen = indexedDB.open(name, 1);
  const raw = await new Promise((resolve, reject) => { rawOpen.onsuccess = () => resolve(rawOpen.result); rawOpen.onerror = () => reject(rawOpen.error); });
  await new Promise((resolve, reject) => {
    const tx = raw.transaction(['metadata', 'events'], 'readwrite');
    tx.objectStore('metadata').put({ schemaVersion: 999 }, 303);
    tx.objectStore('events').put({ account: 101, sequence: 999999, sessionId: sid1, event: { timestamp: 1, type: 'api', data: { apiKey: 'SECRET' } } });
    tx.oncomplete = resolve; tx.onabort = () => reject(tx.error);
  });
  let badMetadata = false; try { await reopened.load(303); } catch (_) { badMetadata = true; }
  assert(badMetadata, 'incompatible metadata fails closed');
  const damaged = await reopened.load(101);
  assert(damaged.corrupt && !JSON.stringify(damaged).includes('SECRET'), 'corrupt rows filtered');
  await reopened.append(101, batch(sid2, [make(700)], reenabled));
  assert(!(await reopened.load(101)).corrupt, 'corrupt row removed on append');
  const originalPut = IDBObjectStore.prototype.put;
  try {
    IDBObjectStore.prototype.put = function () { throw new DOMException('simulated quota', 'QuotaExceededError'); };
    let quota = false; try { await reopened.setEnabled(101, false); } catch (error) { quota = error.name === 'QuotaExceededError'; }
    assert(quota, 'quota failure propagated');
  } finally { IDBObjectStore.prototype.put = originalPut; }
  assert((await reopened.load(101)).metadata.enabled, 'aborted transaction remains atomic');
  const beforeAbort = await reopened.load(101);
  try {
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'events') throw new DOMException('simulated quota', 'QuotaExceededError');
      return originalPut.apply(this, args);
    };
    let aborted = false; try { await reopened.append(101, batch(sid2, [make(800)], reenabled)); } catch (_) { aborted = true; }
    assert(aborted, 'append quota failure');
  } finally { IDBObjectStore.prototype.put = originalPut; }
  const afterAbort = await reopened.load(101);
  assert(afterAbort.metadata.nextSequence === beforeAbort.metadata.nextSequence && afterAbort.events.length === beforeAbort.events.length, 'append abort atomic');
  raw.close();
  reopened.close(); b.close();
  let failed = false; try { await b.load(101); } catch (_) { failed = true; } assert(failed, 'closed transaction');
  return 'PASS';
}
