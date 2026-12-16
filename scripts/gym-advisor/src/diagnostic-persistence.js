'use strict';

const { createDiagnostics, MAX_EVENTS, MAX_BYTES } = require('./diagnostics');
const { sessionId, MAX_BATCH } = require('./diagnostic-store');

// The pending limit includes the batch currently being written. Committed history
// remains exclusively in the adapter; the recorder only holds this session.
async function createDiagnosticPersistence({ adapter, account, crypto = globalThis.crypto,
  schedule = setTimeout, cancel = clearTimeout, delay = 250, now = Date.now, channel = null, abortSignal = null, onReconciled, onStatusChange } = {}) {
  if (!Number.isSafeInteger(account) || account <= 0) throw Error('Verified account required');
  if (!adapter || typeof adapter.load !== 'function' || typeof adapter.append !== 'function') throw Error('Storage adapter required');
  if (!Number.isFinite(delay) || delay < 0 || delay > 1000) throw Error('Invalid write delay');

  let metadata = null, id, state = 'initializing', timer = null, inFlight = null;
  let preferenceChain = Promise.resolve(), preferenceRequests = 0, preferenceSequence = 0, clearing = 0;
  let eventTicket = 0, exporting = false, resumeAfterClear = false;
  let disposed = false, disposal = null, staleQueued = false, signalSequence = 0, reconciling = 0;
  let generationVerified = false;
  let pending = [], pendingBytes = 0, writingCount = 0, writingBytes = 0, dropped = 0;
  function statusChanged() { if (!disposed) try { onStatusChange?.(); } catch (_) { /* Diagnostics must not disrupt gameplay. */ } }
  function stopTimer() {
    if (timer !== null) { cancel(timer); timer = null; }
  }
  function scheduleWrite() {
    if (disposed || state !== 'ready' || timer !== null || inFlight || preferenceRequests || !pending.length) return;
    try { timer = schedule(() => { timer = null; void flush(); }, delay); }
    catch (_) { state = 'failed'; }
  }
  function add(event) {
    if (state !== 'ready') return;
    const size = JSON.stringify(event).length * 2 + 128;
    pending.push({ event, size, ticket: ++eventTicket }); pendingBytes += size;
    while (pending.length && (pending.length + writingCount > MAX_EVENTS || pendingBytes + writingBytes > MAX_BYTES)) {
      pendingBytes -= pending.shift().size; dropped++;
    }
    scheduleWrite();
  }
  const recorder = createDiagnostics({ now, onRecorded: add });
  const enableRecorder = recorder.enable;
  recorder.enable = () => { if (!disposed) enableRecorder(); };

  function flushThrough(boundary = Infinity) {
    if (inFlight) return inFlight;
    if (state !== 'ready' || !pending.length || pending[0].ticket > boundary) return Promise.resolve(false);
    stopTimer();
    let count = 0;
    while (count < pending.length && count < MAX_BATCH && pending[count].ticket <= boundary) count++;
    const batch = pending.splice(0, count);
    writingCount = batch.length;
    writingBytes = batch.reduce((sum, item) => sum + item.size, 0);
    pendingBytes -= writingBytes;
    inFlight = Promise.resolve().then(() => adapter.append(account, {
      generation: metadata.generation, preferenceRevision: metadata.preferenceRevision,
      sessionId: id, events: batch.map(item => item.event)
    })).then(result => {
      if (result.status === 'stale') {
        pending = []; pendingBytes = 0; state = 'stale'; recorder.disable(); recorder.clear();
        queueReconciliation();
        return false;
      }
      if (result.status !== 'appended') throw Error('Invalid append result');
      metadata = { ...result.metadata };
      return true;
    }).catch(() => {
      // Do not retry an uncertain transaction automatically: it may have committed.
      state = 'failed';
      return false;
    }).finally(() => {
      writingCount = writingBytes = 0; inFlight = null;
      scheduleWrite();
      statusChanged();
    });
    return inFlight;
  }
  function flush() { return disposed ? Promise.resolve(false) : exporting ? (inFlight || Promise.resolve(false)) : flushThrough(); }
  function setEnabled(enabled) {
    if (typeof enabled !== 'boolean') return Promise.reject(Error('Invalid recording preference'));
    if (disposed) return Promise.resolve(false);
    const sequence = ++preferenceSequence;
    preferenceRequests++;
    if (!enabled) { recorder.disable(); stopTimer(); }
    const operation = preferenceChain.then(async () => {
      if (disposed || state !== 'ready') return false;
      if (!enabled) {
        if (inFlight && !(await inFlight)) return false;
        while (pending.length && state === 'ready') {
          if (!(await flush())) return false;
        }
      }
      if (disposed || state !== 'ready') return false;
      try {
        const updated = await adapter.setEnabled(account, enabled);
        metadata = { ...updated };
        signal();
        if (enabled && sequence === preferenceSequence && !clearing && !reconciling && !disposed) recorder.enable();
        return true;
      } catch (_) {
        recorder.disable(); state = 'failed';
        return false;
      }
    }).finally(() => { preferenceRequests--; resumeRecording(); scheduleWrite(); });
    preferenceChain = operation;
    return operation;
  }
  function clear() {
    if (disposed) return Promise.resolve(false);
    // Capture is paused from invocation through completion. Calls to record during
    // this interval return false; no event can cross the generation boundary.
    clearing++; preferenceRequests++;
    recorder.disable(); stopTimer();
    const operation = preferenceChain.then(async () => {
      if (disposed) return false;
      pending = []; pendingBytes = 0;
      if (state !== 'ready' && state !== 'failed') return false;
      if (inFlight && !(await inFlight) && state !== 'failed') return false;
      if (disposed) return false;
      try {
        const observedSignal = signalSequence;
        metadata = { ...await adapter.clear(account) };
        generationVerified = observedSignal === signalSequence;
        if (id) state = 'ready';
        recorder.clear(); dropped = 0;
        signal();
        resumeAfterClear = true;
        return true;
      } catch (_) {
        state = 'failed';
        return false;
      }
    }).finally(() => {
      clearing--; preferenceRequests--;
      resumeRecording();
      scheduleWrite();
    });
    preferenceChain = operation;
    return operation;
  }
  function resumeRecording() {
    if (disposed || clearing || preferenceRequests || !resumeAfterClear) return;
    if ((state === 'ready' || (state === 'failed' && generationVerified)) && metadata?.enabled) recorder.enable();
    resumeAfterClear = false;
  }
  function exportJSON() {
    if (disposed) return Promise.resolve(null);
    preferenceRequests++; stopTimer();
    const operation = preferenceChain.then(async () => {
      if (disposed) return null;
      exporting = true;
      // The boundary is established when this serialized operation starts. Later
      // local events stay queued until the authoritative load has completed.
      const boundary = eventTicket;
      const observedSignal = signalSequence;
      const fallback = JSON.parse(recorder.exportJSON());
      if (id) for (const event of fallback.events) event.sessionId = id;
      function incomplete(reason) {
        if (reason === 'stale' || !generationVerified || observedSignal !== signalSequence) {
          fallback.events = [];
          fallback.retention.chargedBytes = 0;
          fallback.retention.evicted = 0;
          fallback.retention.rejected = 0;
        }
        return JSON.stringify({ ...fallback, persistence: { complete: false, reason } });
      }
      if (state !== 'ready') return incomplete(state);
      if (inFlight && !(await inFlight)) return incomplete(state);
      while (pending.length && pending[0].ticket <= boundary) {
        if (!(await flushThrough(boundary))) return incomplete(state);
      }
      try {
        const loaded = await adapter.load(account);
        if (observedSignal !== signalSequence) return incomplete('stale');
        if (loaded.metadata.generation !== metadata.generation ||
            loaded.metadata.preferenceRevision !== metadata.preferenceRevision ||
            loaded.metadata.enabled !== metadata.enabled) {
          state = 'stale'; pending = []; pendingBytes = 0;
          recorder.disable(); recorder.clear(); queueReconciliation();
          return incomplete('stale');
        }
        if (loaded.corrupt) return incomplete('corrupt');
        metadata = { ...loaded.metadata };
        return JSON.stringify({ schemaVersion: 1, retention: { maxEvents: MAX_EVENTS, maxBytes: MAX_BYTES,
          chargedBytes: metadata.chargedBytes, evicted: metadata.evicted, rejected: metadata.rejected },
        events: loaded.events, persistence: dropped ? { complete: false, reason: 'buffer-overflow', dropped } : { complete: true } });
      } catch (_) {
        state = 'failed';
        return incomplete('failed');
      }
    }).then(result => disposed ? null : result)
      .finally(() => { exporting = false; preferenceRequests--; resumeRecording(); scheduleWrite(); });
    preferenceChain = operation;
    return operation;
  }
  function signal() { try { if (!disposed) channel?.postMessage({ account }); } catch (_) { /* Optional transport. */ } }
  function queueReconciliation() {
    if (staleQueued || disposed) return;
    staleQueued = true;
    Promise.resolve().then(() => { staleQueued = false; if (!disposed) void reconcile(); });
  }
  function reconcile() {
    if (disposed) return Promise.resolve(false);
    preferenceRequests++; reconciling++; recorder.disable(); stopTimer();
    const operation = preferenceChain.then(async () => {
      if (disposed || (state !== 'ready' && state !== 'stale' && state !== 'failed')) return false;
      if (inFlight) await inFlight;
      if (disposed || (state !== 'ready' && state !== 'stale' && state !== 'failed')) return false;
      try {
        const observedSignal = signalSequence, failed = state === 'failed';
        const loaded = await adapter.load(account), next = loaded.metadata;
        if (disposed) return false;
        if (observedSignal !== signalSequence) return false;
        if (metadata && (next.generation < metadata.generation || next.preferenceRevision < metadata.preferenceRevision)) {
          if (state === 'ready' && generationVerified) resumeAfterClear = true;
          return false;
        }
        const generationChanged = metadata && next.generation > metadata.generation;
        const preferenceChanged = metadata && next.preferenceRevision > metadata.preferenceRevision;
        if (generationChanged || preferenceChanged || state === 'stale' || failed) {
          pending = []; pendingBytes = 0;
        }
        if (generationChanged) { recorder.clear(); dropped = 0; }
        metadata = { ...next }; generationVerified = true;
        if (!failed) state = 'ready';
        resumeAfterClear = true;
        return true;
      } catch (_) { state = 'failed'; generationVerified = false; pending = []; pendingBytes = 0; return false; }
    }).finally(() => {
      preferenceRequests--; reconciling--; resumeRecording(); scheduleWrite();
      if (!disposed) try { onReconciled?.(); } catch (_) { /* Diagnostics must not disrupt gameplay. */ }
      statusChanged();
    });
    preferenceChain = operation;
    return operation;
  }
  const onMessage = event => { if (!disposed && event?.data?.account === account) {
    signalSequence++; generationVerified = false; statusChanged();
    if (state !== 'initializing') void reconcile();
  } };
  const onAbort = () => { void dispose(); };
  function dispose() {
    if (disposal) return disposal;
    disposed = true; stopTimer(); recorder.disable(); recorder.onChange(null); recorder.clear();
    try { channel?.removeEventListener('message', onMessage); } catch (_) { /* Optional transport. */ }
    abortSignal?.removeEventListener('abort', onAbort);
    disposal = preferenceChain.then(async () => {
      if (inFlight && !(await inFlight)) return false;
      while (state === 'ready' && pending.length) if (!(await flushThrough())) return false;
      return state === 'ready' || state === 'initializing';
    });
    return disposal;
  }
  if (abortSignal?.aborted) void dispose();
  else abortSignal?.addEventListener('abort', onAbort, { once: true });
  if (!disposed) {
    try {
      try { channel?.addEventListener('message', onMessage); } catch (_) { /* Optional transport. */ }
      id = sessionId(crypto);
      let loaded, observedSignal;
      do {
        observedSignal = signalSequence;
        loaded = await adapter.load(account);
      } while (!disposed && observedSignal !== signalSequence);
      if (!disposed) {
        metadata = { ...loaded.metadata }; generationVerified = true; state = 'ready';
        if (metadata.enabled) recorder.enable();
      }
    } catch (_) {
      if (!disposed) state = 'failed';
    }
  }
  return { recorder, flush, setEnabled, clear, exportJSON, reconcile, dispose, status: () => ({ state, generationVerified, metadata: metadata && { ...metadata },
    pending: pending.length, pendingBytes, writing: writingCount, writingBytes, dropped, ...(disposed ? { state: 'disposed', generationVerified: false, metadata: null, pending: 0, pendingBytes: 0, writing: 0, writingBytes: 0, dropped: 0 } : {}) }) };
}
module.exports = { createDiagnosticPersistence };
