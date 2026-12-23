'use strict';

const { createPlanner, DEFAULTS } = require('./nice-orchestration');
const { createPlanningBudget } = require('./nice-long-term');
const { permitsTraining } = require('./nice-protection');
const { inspectAccount } = require('./nice-targets');
const { project } = require('./nice-solver');
const { recordPlannerDecision } = require('./diagnostics');
const { createTrainingSettlement } = require('./training-settlement');

const LOG_TYPES = { strength: 5300, defense: 5301, speed: 5302, dexterity: 5303 };
const STATS = Object.keys(LOG_TYPES);
const KEY_URL = 'https://www.torn.com/preferences.php#tab=api?step=addNewKey&user=basic,gym,perks,log&logIds=125&title=gym-advisor';
function validatePermissions(payload, mode = 'nice') {
  const info = payload?.info ?? payload;
  const selections = info?.selections?.user;
  const required = mode === 'normal' ? ['perks'] : ['basic', 'gym', 'perks', 'log'];
  if (!Array.isArray(selections) || !required.every(name => selections.includes(name))) return false;
  if (mode === 'normal') return true;
  const log = info?.access?.log;
  if (log?.custom_permissions === false) return true;
  if (log?.custom_permissions !== true || !Array.isArray(log.available)) return false;
  const ids = new Set(log.available.flatMap(entry => Array.isArray(entry?.log_ids) ? entry.log_ids : []));
  return Object.values(LOG_TYPES).every(id => ids.has(id));
}
const integer = value => Number.isSafeInteger(value) && value >= 0;
const accountId = value => integer(value) && value > 0;

function nativeDigits(text) {
  const clean = text?.trim();
  if (typeof clean !== 'string' || !/^(?:0|[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)(?:\.\d+)?$/.test(clean)) return null;
  return clean.replaceAll(',', '').split('.')[0];
}

function readSelfAccount(document) {
  const ids = selector => [...document.querySelectorAll(selector)].map(link => {
    try { const url = new URL(link.href, 'https://www.torn.com');
      if (url.protocol !== 'https:' || !['www.torn.com', 'torn.com'].includes(url.hostname) || url.pathname !== '/profiles.php') return null;
      const id = url.searchParams.get('XID');
      return /^[1-9]\d*$/.test(id || '') && accountId(Number(id)) ? Number(id) : null;
    } catch (_) { return null; }
  }).filter(Boolean);
  const header = new Set(ids('#header-root a[href*="profiles.php"]'));
  const sidebar = new Set(ids('#sidebarroot [class*="menuValue__"] a[href*="profiles.php"], #sidebarroot a[class*="menuValue__"][href*="profiles.php"]'));
  const matches = [...sidebar].filter(id => header.has(id));
  return matches.length === 1 ? matches[0] : null;
}
function nativeGymIds(button) {
  const ids = new Set();
  for (const icon of button.querySelectorAll('[class*="gym-"]')) for (const token of (icon.className?.toString() || '').split(/\s+/)) {
    const match = token.match(/^gym-(\d+)(?:___[\w-]+)?$/);
    if (match) ids.add(Number(match[1]));
  }
  return ids;
}
function resolveNativeGym(root, catalogue, text, fallback = null) {
  const name = text.match(/\bWelcome to\s+([^!\n]{2,60})!/i)?.[1]?.trim().toLowerCase();
  const named = catalogue.get(name) || fallback;
  const buttons = [...(root?.querySelectorAll?.('button[class*="gymButton___"]') ?? [])];
  const active = buttons.filter(button => [...button.classList].some(token => /^active___[\w-]+$/.test(token)));
  if (!active.length) return buttons.length ? null : named || null;
  if (active.length !== 1) return null;
  const modifiers = [...active[0].classList].filter(token => /^[a-zA-Z][\w-]*___[\w-]+$/.test(token) &&
    !/^(?:gymButton___|tt-|tga-)/i.test(token));
  const ids = nativeGymIds(active[0]);
  if (modifiers.length !== 1 || ids.size !== 1) return null;
  const id = [...ids][0], gym = [...catalogue.values()].find(item => item.id === id);
  return gym && (!named || named.id === id) ? gym : null;
}
function readNativeGym({ document, location, catalogue, disabledByAdvisor, account, warStacking }) {
  if (document.visibilityState !== 'visible' || !document.hasFocus() ||
      !(location.pathname === '/gym.php' ||
      ['/loader.php', '/loader2.php'].includes(location.pathname) && new URLSearchParams(location.search).get('sid') === 'gym'))
    return null;
  const root = document.querySelector('#gymroot');
  if (!root || !accountId(account) || warStacking) return null;
  const text = root.innerText || '';
  const entry = resolveNativeGym(root, catalogue, text);
  if (!entry || !integer(entry.energy) || !entry.energy) return null;
  const energyMatch = text.match(/\byou have\s+([\d,]+)\s*\/\s*([\d,]+)\s+energy(?:\s+available)?\b/i);
  const energyText = energyMatch?.[1];
  const happyParts = document.querySelector('#sidebarroot [class*="happy___"] [class*="barValue___"]')
    ?.textContent.split('/').map(part => part.trim());
  const happyText = happyParts?.[0];
  const resource = token => {
    const raw = nativeDigits(token);
    return raw !== null && !token.includes('.') && integer(Number(raw)) ? Number(raw) : null;
  };
  const happiness = resource(happyText), energy = resource(energyText);
  if (happiness === null || happiness > 99999 || energy === null) return null;
  const stats = {}, success = {}, restrictions = {};
  for (const stat of STATS) {
    const tile = root.querySelector(`li[class*="${stat}___"]`);
    const value = nativeDigits(tile?.querySelector('[class*="propertyValue"], .stat-value')?.textContent);
    if (value === null) return null;
    const train = [...tile.querySelectorAll('button, input[type=button], [role=button], a')]
      .find(control => /^train$/i.test((control.textContent || control.value || '').trim()));
    if (!train) return null;
    const protectedStat = tile.classList.contains('tt-gym-locked') &&
      tile.querySelector('.tt-stat-checkbox')?.checked === true;
    restrictions[stat] = { tornTools: tile.classList.contains('tt-gym-locked'),
      checked: tile.querySelector('.tt-stat-checkbox')?.checked === true,
      native: [...tile.classList].some(name => /^locked___/.test(name)) };
    success[stat] = [...tile.classList].some(name => /^success__/.test(name));
    stats[stat] = { kind: 'native', value, protected: protectedStat };
  }
  const gyms = new Map([[entry.id, { ...entry, available: true }]]);
  const observed = new Map();
  for (const button of root.querySelectorAll?.('button[class*="gymButton___"]') ?? []) {
    const ids = nativeGymIds(button);
    if (ids.size !== 1) continue;
    const id = [...ids][0];
    const modifiers = [...button.classList].filter(c => /^[a-zA-Z][\w-]*___[\w-]+$/.test(c) &&
      !/^(?:gymButton___|tt-|tga-)/i.test(c)).map(c => c.split('___')[0]);
    const purchased = modifiers.length === 1 && modifiers[0] === 'active' || modifiers.length === 0 && id <= 24;
    observed.set(id, observed.has(id) ? observed.get(id) && purchased : purchased);
  }
  for (const [id, purchased] of observed) {
    const gym = [...catalogue.values()].find(item => item.id === id);
    if (purchased && gym) gyms.set(id, { ...gym, available: true });
    else { gyms.delete(id); if (id === entry.id) return null; }
  }
  const energyMax = resource(energyMatch?.[2]), naturalHappinessMax = happyParts?.length === 2 ? resource(happyParts[1]) : null;
  return { account, view: root, route: location.href, stats, success, restrictions, happiness, energy, energyMax,
    naturalHappinessMax: naturalHappinessMax !== null && naturalHappinessMax <= 99999 ? naturalHappinessMax : null,
    gyms: [...gyms.values()].sort((a, b) => a.id - b.id), activeGym: entry.id };
}

function validateGymLog(payload, stat, snapshot, barrier, nowSeconds, requireAgreement = true) {
  const type = LOG_TYPES[stat];
  if (!type || !accountId(snapshot.account) || !Array.isArray(payload?.log) || payload.log.length !== 1) return null;
  const [log] = payload.log;
  if (typeof log?.id !== 'string' || !log.id || log.details?.id !== type ||
      !integer(log.timestamp) || !log.timestamp || log.timestamp > nowSeconds ||
      (barrier && (log.timestamp <= barrier.at || log.id === barrier.previousId))) return null;
  const d = log.data, start = d?.[stat + '_before'], end = d?.[stat + '_after'];
  if (!integer(d?.gym) || !d.gym || !integer(d.trains) || !d.trains || !integer(d.energy_used) || !d.energy_used ||
      typeof start !== 'string' || !/^(?:0|[1-9]\d*)\.\d+$/.test(start) ||
      !Number.isFinite(end) || end > Number.MAX_SAFE_INTEGER || end <= Number(start) ||
      !/^(?:0|[1-9]\d*)\.\d+$/.test(String(end)) ||
      (requireAgreement && String(Math.floor(end)) !== snapshot.stats[stat]?.value)) return null;
  const outcome = barrier?.outcome;
  if (outcome && log.timestamp <= outcome.to && (outcome.account !== snapshot.account || d.gym !== outcome.gym ||
      d.trains !== outcome.count || d.energy_used !== outcome.energyUsed || start.split('.')[0] !== outcome.before)) return null;
  // Agreement is conditional on no subsequent undetected fractional stat change.
  return { id: log.id, at: log.timestamp, stat, value: String(end) };
}

// Candidate action evidence only: the session must separately establish account,
// request lifetime and that no competing action can own the returned record.
// A same-second timestamp cannot distinguish a pre-dispatch record.
function validateSettlementLog(payload, action, nowSeconds) {
  const stat = action?.stat, type = LOG_TYPES[stat];
  if (!type || !accountId(action.account) || !integer(action.gym) || !action.gym ||
      !integer(action.count) || !action.count || !integer(action.energyUsed) || !action.energyUsed ||
      typeof action.beforeInteger !== 'string' || !/^(?:0|[1-9]\d*)$/.test(action.beforeInteger) ||
      !integer(action.dispatchedAt) || !integer(nowSeconds) || !Array.isArray(payload?.log) || payload.log.length !== 1) return null;
  const [entry] = payload.log, data = entry?.data;
  if (typeof entry?.id !== 'string' || !entry.id || entry.id === action.previousId || entry.details?.id !== type ||
      !integer(entry.timestamp) || entry.timestamp <= action.dispatchedAt || entry.timestamp > nowSeconds ||
      data?.gym !== action.gym || data.trains !== action.count || data.energy_used !== action.energyUsed) return null;
  const before = data[stat + '_before'], after = data[stat + '_after'];
  if (typeof before !== 'string' || !/^(?:0|[1-9]\d*)\.\d+$/.test(before) ||
      before.split('.')[0] !== action.beforeInteger || !Number.isFinite(after) || after > Number.MAX_SAFE_INTEGER ||
      after <= Number(before) || !/^(?:0|[1-9]\d*)\.\d+$/.test(String(after))) return null;
  return { id: entry.id, at: entry.timestamp, stat, before, value: String(after), finalInteger: String(Math.floor(after)) };
}

function createNiceSession({ read, readKey, readRoute, request, parsePerks, plan, diagnostics, readAcquisition, now = Date.now, monotonicNow = () => performance.now(), isActive = () => true }) {
  let cacheKind, correlation, lastTrainingCorrelation, lastResult, lastInput;
  const recording = () => diagnostics?.isEnabled();
  const emit = (type, data, id = correlation) => diagnostics.record(type, data, id);
  const planner = createPlanner({ onDiagnostic: kind => { if (recording()) cacheKind = kind; } });
  const runPlanner = plan || planner.plan;
  let enabled = false, suspended = false, viewUnavailable = false, current, currentKey, previousPlan, precision, perks, verifiedAccount, permissions, gymData, intent, pending;
  let lastGymRequestStamp = 0, lastLogRequestStamp = 0, account, actionId = 0;
  const trainingBarriers = new Map(), suspendedIntents = new Map();
  function cancelSettlementAcquisition() {
    intent?.acquisition?.controller.abort();
    if (intent) intent.recoveryEvidence = undefined;
  }
  function reset() {
    cancelSettlementAcquisition();
    if (recording() && (current || pending || previousPlan || perks || verifiedAccount || permissions || gymData || lastResult)) emit('lifecycle', { status: 'reset' });
    pending?.abort();
    pending = undefined;
    current = currentKey = previousPlan = precision = perks = verifiedAccount = permissions = gymData = lastResult = lastInput = undefined;
    viewUnavailable = false;
    planner.reset();
  }
  function suspend() {
    if (!suspended && recording()) emit('lifecycle', { status: 'suspended' });
    suspended = true;
    cancelSettlementAcquisition();
    pending?.abort();
    pending = undefined;
  }
  function resume() { if (suspended && recording()) emit('lifecycle', { status: 'resumed' }); suspended = false; }
  function observe() {
    if (!enabled) return null;
    if (suspended || !isActive()) { suspend(); return null; }
    const snapshot = read();
    const key = readKey();
    if (!snapshot) {
      if (current && (currentKey !== key || (readRoute && current.route !== readRoute()))) {
        if (intent) intent.correlationValid = false;
        if (recording()) emit('lifecycle', { status: 'invalidated', reason: 'identity' });
        reset();
      }
      if (!viewUnavailable) {
        viewUnavailable = true;
        if (intent) intent.correlationValid = false;
        cancelSettlementAcquisition();
        pending?.abort();
        pending = undefined;
        precision = undefined;
        gymData = undefined;
      }
      return null;
    }
    if (account !== undefined && account !== snapshot.account) {
      if (recording()) emit('lifecycle', { status: 'invalidated', reason: 'identity' });
      if (intent) { cancelSettlementAcquisition(); intent.correlationValid = false; intent.settlement.accountChanged(snapshot.account); suspendedIntents.set(account, intent); }
      intent = suspendedIntents.get(snapshot.account);
      suspendedIntents.delete(snapshot.account);
      reset();
      if (intent && recording() && intent.correlation === undefined) {
        correlation = diagnostics.nextCorrelationId();
        recordExistingIntent();
      }
    }
    account = snapshot.account;
    const identityChanged = current && (current.account !== snapshot.account ||
      current.route !== snapshot.route || currentKey !== key);
    if (identityChanged && intent) intent.correlationValid = false;
    if (identityChanged) { if (recording()) emit('lifecycle', { status: 'invalidated', reason: 'identity' }); reset(); }
    const viewChanged = !!current && (viewUnavailable || current.view !== snapshot.view);
    if (viewChanged) {
      if (intent) intent.correlationValid = false;
      cancelSettlementAcquisition();
      pending?.abort();
      pending = undefined;
      precision = undefined;
      gymData = undefined;
    }
    viewUnavailable = false;
    const membership = JSON.stringify(snapshot.gyms.map(gym => gym.id).sort((a, b) => a - b));
    if (current && membership !== current.membership) { if (recording()) emit('lifecycle', { status: 'invalidated', reason: 'membership' }); gymData = undefined; }
    const signature = JSON.stringify([snapshot.stats, snapshot.success, snapshot.restrictions, snapshot.happiness, snapshot.naturalHappinessMax,
      snapshot.energy, snapshot.energyMax, snapshot.gyms, snapshot.activeGym]);
    if (viewChanged || signature !== current?.signature) {
      if (current && recording()) emit('lifecycle', { status: 'invalidated', reason: 'snapshot' });
      pending?.abort();
      pending = undefined;
      if (!current || JSON.stringify([snapshot.stats, snapshot.success, snapshot.happiness, snapshot.naturalHappinessMax,
        snapshot.energyMax, snapshot.gyms, snapshot.activeGym]) !== JSON.stringify([current.stats, current.success,
        current.happiness, current.naturalHappinessMax, current.energyMax, current.gyms, current.activeGym])) {
        if (precision && recording()) emit('precision', { stage: 'invalidation', status: 'invalidated', reason: 'snapshot' });
        precision = undefined;
      }
      current = { ...snapshot, signature, membership };
      currentKey = key;
    }
    if (intent?.recoveryEvidence) {
      const evidence = intent.recoveryEvidence;
      if (evidence.account !== snapshot.account || evidence.key !== key || evidence.view !== snapshot.view ||
          evidence.route !== snapshot.route || evidence.gym !== snapshot.activeGym ||
          STATS.some(stat => stat !== intent.stat && evidence.otherStats[stat] !== snapshot.stats[stat]?.value)) {
        intent.recoveryEvidence = undefined;
      } else if (monotonicNow() > evidence.at && snapshot.stats[intent.stat]?.value === evidence.integer) {
        evidence.agreed = true;
      } else if (evidence.agreed && snapshot.stats[intent.stat]?.value !== evidence.integer) {
        intent.recoveryEvidence = undefined;
      }
    }
    return current;
  }
  function evidenceExpiresAt() {
    if (!enabled || suspended || viewUnavailable || !isActive() || !current || !permissions || !verifiedAccount || !perks || !gymData ||
        gymData.activeGym !== current.activeGym) return 0;
    return Math.min(perks.at, gymData.at) + 15 * 60 * 1000;
  }
  function evidenceFresh() { return !intent && evidenceExpiresAt() > now(); }
  function trainingStarted(stat, action) {
    const snapshot = observe();
    if (!snapshot?.stats[stat] || intent) return false;
    const settlement = createTrainingSettlement(), id = ++actionId;
    if (!settlement.begin({ actionId: id, account: snapshot.account, stat, gym: snapshot.activeGym,
      count: action?.count, energyUsed: action?.cost, beforeInteger: snapshot.stats[stat].value,
      startedAt: monotonicNow() }) || action?.gym?.id !== snapshot.activeGym) return false;
    planner.invalidateResults();
    pending?.abort();
    const at = Math.floor(now() / 1000);
    const anchor = precision?.[stat];
    const correlationValid = !!(permissions && verifiedAccount && anchor && anchor.stat === stat &&
      anchor.id && anchor.at < at && anchor.value.split('.')[0] === snapshot.stats[stat].value);
    const barrierKey = snapshot.account + ':' + stat;
    const prior = trainingBarriers.get(barrierKey);
    trainingBarriers.set(barrierKey, { at, previousId: precision?.[stat]?.id ?? null, outcome: prior?.outcome });
    pending = precision = undefined;
    if (recording()) emit('training', { stage: 'dispatch', status: 'started', action: { ...action, stat }, statsBefore: snapshot.stats, energyBefore: snapshot.energy, happinessBefore: snapshot.happiness });
    intent = { snapshot, stat, at, correlation, action, settlement, anchor, correlationValid, key: currentKey, attempted: false };
    return true;
  }
  function noteExternalTraining(stat, observedAccount) {
    if (!accountId(observedAccount) || !LOG_TYPES[stat]) return;
    const manual = account === observedAccount ? intent : suspendedIntents.get(observedAccount);
    if (!manual || manual.stat !== stat) return;
    manual.acquisition?.controller.abort();
    manual.recoveryEvidence = undefined;
    manual.correlationValid = false;
    const barrierKey = observedAccount + ':' + stat, previous = trainingBarriers.get(barrierKey);
    trainingBarriers.set(barrierKey, { ...previous, at: Math.max(previous?.at ?? 0, Math.floor(now() / 1000)) });
  }
  // Native success markers and displayed stat changes are not final evidence.
  // Action-specific native agreement remains unavailable.
  function recordTraining() {
    if (!intent) return false;
    intent.settlement.checkTimeout(monotonicNow());
    return false;
  }
  // Acknowledgement cannot certify settlement or authorize another action.
  function acknowledgeTraining() {
    const snapshot = observe(), manual = intent, evidence = manual?.recoveryEvidence;
    if (!snapshot || !manual || !evidence?.agreed || manual.acquisition ||
        manual.settlement.status().status !== 'unresolved' || snapshot.account !== evidence.account ||
        currentKey !== evidence.key || snapshot.stats[manual.stat]?.value !== evidence.integer) return false;
    const status = manual.settlement.status();
    const retired = manual.settlement.recover({ account: status.account, actionId: status.actionId, acknowledged: true });
    if (!retired) return false;
    if (recording() && !manual.reportedUnresolved) emit('training', { stage: 'outcome', status: 'unresolved' }, manual.correlation);
    if (recording()) {
      emit('precision', { stage: 'acquisition', status: 'accepted', stats: { [manual.stat]: { kind: 'precise', value: evidence.reading.value } } }, manual.correlation);
      emit('lifecycle', { status: 'resumed', reason: 'training' }, manual.correlation);
    }
    lastTrainingCorrelation = manual.correlation;
    intent = undefined;
    precision = { [manual.stat]: evidence.reading };
    previousPlan = lastResult = lastInput = undefined;
    planner.reset();
    return true;
  }
  // A deliberate check may request a new log while the original window is active.
  function requestSettlementCheck() {
    if (!intent || intent.acquisition) return false;
    if (intent.settlement.status().status === 'unresolved') { intent.recoveryRequested = true; return true; }
    if (!intent.correlationValid || !['awaiting-execution', 'settlement-pending'].includes(intent.settlement.status().status)) return false;
    intent.attempted = false;
    return true;
  }
  // Shared cancellation wrapper for both planning and settlement requests.
  async function getWithAbort(path, key, controller, diagnosticId) {
    const { signal } = controller;
    if (signal.aborted) throw Error('Obsolete request');
    let cancel;
    const cancelled = new Promise((_, reject) => {
      cancel = () => reject(Error('Obsolete request'));
      signal.addEventListener('abort', cancel, { once: true });
    });
    try { return await Promise.race([request(path, key, signal, diagnosticId), cancelled]); }
    finally { signal.removeEventListener('abort', cancel); }
  }
  const decimalIdentity = value => {
    const [whole, fraction = ''] = String(value).split('.');
    return whole + '.' + fraction.replace(/0+$/, '');
  };
  async function acquireSettlement(manual) {
    if (!manual.correlationValid || manual.attempted || !['awaiting-execution', 'settlement-pending'].includes(manual.settlement.status().status)) return;
    manual.attempted = true;
    const controller = new AbortController();
    const acquisition = { controller };
    manual.acquisition = acquisition;
    const action = manual.settlement.status();
    try {
      lastLogRequestStamp = Math.max(now(), lastLogRequestStamp + 1);
      const payload = await getWithAbort(`/v2/user/log?log=${LOG_TYPES[manual.stat]}&limit=1&timestamp=${lastLogRequestStamp}`,
        manual.key, controller, manual.correlation);
      const snapshot = observe();
      if (controller.signal.aborted || !enabled || intent !== manual || manual.acquisition !== acquisition ||
          !manual.correlationValid || !snapshot || snapshot.account !== action.account || currentKey !== manual.key ||
          snapshot.view !== manual.snapshot.view || snapshot.route !== manual.snapshot.route || snapshot.activeGym !== action.gym) return;
      const reading = validateSettlementLog(payload, { account: action.account, stat: action.stat, gym: action.gym,
        count: action.count, energyUsed: action.energyUsed, beforeInteger: action.beforeInteger,
        dispatchedAt: manual.at, previousId: manual.anchor.id }, Math.floor(now() / 1000));
      if (!reading || decimalIdentity(reading.before) !== decimalIdentity(manual.anchor.value)) {
        if (recording()) emit('precision', { stage: 'acquisition', status: 'rejected' }, manual.correlation);
        return;
      }
      // Matching fields and an exact prior value do not prove this local dispatch
      // caused the log: another client could have performed the matching action.
      // Retain only a candidate until an independent action link is available.
      if (manual.logCandidate && (manual.logCandidate.id !== reading.id ||
          manual.logCandidate.finalInteger !== reading.finalInteger)) manual.candidateConflict = true;
      else manual.logCandidate = reading;
      if (recording()) emit('precision', { stage: 'acquisition', status: manual.candidateConflict ? 'rejected' : 'pending' }, manual.correlation);
    } catch (_) {
      if (recording() && !controller.signal.aborted) emit('precision', { stage: 'acquisition', status: 'failure' }, manual.correlation);
    } finally {
      if (manual.acquisition === acquisition) manual.acquisition = undefined;
    }
  }
  async function acquireRecovery(manual, snapshot) {
    if (!manual.recoveryRequested || manual.acquisition || manual.settlement.status().status !== 'unresolved') return;
    manual.recoveryRequested = false;
    manual.recoveryEvidence = undefined;
    const controller = new AbortController(), acquisition = { controller }, key = currentKey;
    manual.acquisition = acquisition;
    const live = () => enabled && !controller.signal.aborted && intent === manual && manual.acquisition === acquisition &&
      currentKey === key && current?.account === snapshot.account && current?.view === snapshot.view &&
      current?.route === snapshot.route && current?.activeGym === snapshot.activeGym;
    try {
      if (!/^[a-z0-9]{16}$/i.test(key)) return;
      if (!permissions) {
        const info = await getWithAbort('/v2/key/info', key, controller, manual.correlation);
        if (!live() || !validatePermissions(info)) return;
        permissions = true;
      }
      if (!verifiedAccount) {
        const profile = await getWithAbort('/v2/user/basic', key, controller, manual.correlation);
        if (!live() || profile?.profile?.id !== snapshot.account) return;
        verifiedAccount = true;
      }
      lastLogRequestStamp = Math.max(now(), lastLogRequestStamp + 1);
      const payload = await getWithAbort(`/v2/user/log?log=${LOG_TYPES[manual.stat]}&limit=1&timestamp=${lastLogRequestStamp}`,
        key, controller, manual.correlation);
      const latest = observe();
      if (!live() || !latest || latest.account !== manual.snapshot.account ||
          STATS.some(stat => stat !== manual.stat && latest.stats[stat]?.value !== snapshot.stats[stat]?.value)) return;
      const barrier = trainingBarriers.get(snapshot.account + ':' + manual.stat);
      const reading = validateGymLog(payload, manual.stat, latest, barrier, Math.floor(now() / 1000), false);
      const prior = manual.lastRecoveryReading;
      const conflict = reading && ((manual.logCandidate?.id === reading.id &&
          decimalIdentity(manual.logCandidate.value) !== decimalIdentity(reading.value)) ||
          (manual.logCandidate && manual.logCandidate.id !== reading.id && manual.logCandidate.at === reading.at) ||
          (prior && (prior.id === reading.id && decimalIdentity(prior.value) !== decimalIdentity(reading.value) ||
            prior.id !== reading.id && prior.at === reading.at)));
      if (conflict) manual.recoveryConflictAt = Math.max(manual.recoveryConflictAt ?? 0, reading.at);
      if (!reading || conflict || reading.at <= (manual.recoveryConflictAt ?? 0) || (prior && reading.at < prior.at)) {
        if (recording()) emit('precision', { stage: 'acquisition', status: 'rejected' }, manual.correlation); return;
      }
      manual.lastRecoveryReading = reading;
      manual.recoveryEvidence = { reading, integer: reading.value.split('.')[0], at: monotonicNow(), agreed: false,
        account: latest.account, key, view: latest.view, route: latest.route, gym: latest.activeGym,
        otherStats: Object.fromEntries(STATS.filter(stat => stat !== manual.stat).map(stat => [stat, latest.stats[stat]?.value])) };
    } catch (_) {
      if (recording() && !controller.signal.aborted) emit('precision', { stage: 'acquisition', status: 'failure' }, manual.correlation);
    } finally { if (manual.acquisition === acquisition) manual.acquisition = undefined; }
  }
  async function calculate({ horizon, limits, preciseStat, recalculate = false }) {
    if (recording() && !intent) {
      correlation = diagnostics.nextCorrelationId();
      if (lastTrainingCorrelation !== undefined) { emit('lifecycle', { status: 'active', reason: 'training', previousCorrelationId: lastTrainingCorrelation }); lastTrainingCorrelation = undefined; }
    }
    const snapshot = observe();
    if (!snapshot) return { status: enabled ? 'missing-live-state' : 'disabled' };
    if (intent) {
      const manual = intent;
      recordTraining();
      if (manual.settlement.status().status !== 'unresolved') await acquireSettlement(manual);
      else await acquireRecovery(manual, snapshot);
      if (intent !== manual || !enabled) return { status: 'obsolete' };
      const status = intent.settlement.status().status;
      if (recording() && status === 'unresolved' && !intent.reportedUnresolved) {
        emit('training', { stage: 'outcome', status: 'unresolved' }, intent.correlation);
        intent.reportedUnresolved = true;
      }
      return { status: status === 'unresolved' ? 'training-outcome-unresolved' : 'awaiting-training-outcome' };
    }
    const qualification = inspectAccount(snapshot.stats);
    if (qualification.qualification === 'detected') return { status: 'qualified', account: qualification };
    const key = currentKey;
    if (!/^[a-z0-9]{16}$/i.test(key)) return { status: 'missing-api-key' };
    pending?.abort();
    const controller = new AbortController();
    controller.diagnosticCorrelation = correlation;
    pending = controller;
    const calculationId = () => controller.diagnosticCorrelation ?? (controller.diagnosticCorrelation = diagnostics?.nextCorrelationId());
    const live = () => observe() === snapshot && pending === controller && !controller.signal.aborted;
    const get = path => getWithAbort(path, key, controller, calculationId());
    try {
      const existing = readAcquisition?.(key);
      if (existing?.permissions === true) permissions = true;
      if (existing?.perks && now() - existing.perks.at < 15 * 60 * 1000 && !existing.perks.unknown?.length)
        perks = { at: existing.perks.at, factors: existing.perks.factors };
      if (!permissions) {
        const info = await get('/v2/key/info');
        if (!live()) return { status: 'obsolete' };
        if (!validatePermissions(info)) return { status: 'permissions-unverified' };
        permissions = true;
      }
      if (!verifiedAccount) {
        const profile = await get('/v2/user/basic');
        if (!live()) return { status: 'obsolete' };
        if (profile?.profile?.id !== snapshot.account) return { status: 'account-unverified' };
        verifiedAccount = true;
      }
      const latestPerks = readAcquisition?.(key)?.perks;
      if ((!perks || now() - perks.at >= 15 * 60 * 1000) && latestPerks &&
          now() - latestPerks.at < 15 * 60 * 1000 && !latestPerks.unknown?.length)
        perks = { at: latestPerks.at, factors: latestPerks.factors };
      if (recording()) emit('api', { selection: 'perks', cache: !perks ? 'miss' : now() - perks.at >= 15 * 60 * 1000 ? 'stale' : 'hit' }, calculationId());
      if (!perks || now() - perks.at >= 15 * 60 * 1000) {
        const payload = await get(`/v2/user/perks?timestamp=${now()}`);
        const categories = ['faction', 'job', 'property', 'education', 'enhancer', 'book', 'stock', 'merit'];
        if (!payload?.perks || categories.some(category => !Array.isArray(payload.perks[category]) ||
          payload.perks[category].some(item => typeof item !== 'string'))) return { status: 'perks-unverified' };
        const parsed = parsePerks(payload);
        if (!live()) return { status: 'obsolete' };
        if (parsed.unknown.length) return { status: 'perks-unverified' };
        perks = { at: now(), factors: parsed.factors };
      }
      if (recording()) emit('api', { selection: 'gym', cache: !gymData ? 'miss' : gymData.activeGym !== snapshot.activeGym || now() - gymData.at >= 15 * 60 * 1000 ? 'stale' : 'hit' }, calculationId());
      if (!gymData || gymData.activeGym !== snapshot.activeGym || now() - gymData.at >= 15 * 60 * 1000) {
        lastGymRequestStamp = Math.max(now(), lastGymRequestStamp + 1);
        const payload = await get(`/v2/user/gym?timestamp=${lastGymRequestStamp}`);
        if (!live()) return { status: 'obsolete' };
        const gym = payload?.gym;
        if (gym?.id !== snapshot.activeGym || !Array.isArray(gym.unlocked_gyms)) return { status: 'gyms-unverified' };
        gymData = { activeGym: gym.id, unlocked: gym.unlocked_gyms, at: now() };
      }
      const availability = new Map();
      for (const gym of gymData.unlocked) {
        if (!Number.isSafeInteger(gym?.id) || gym.id <= 0) continue;
        const usable = gym.available === true;
        availability.set(gym.id, availability.has(gym.id) ? availability.get(gym.id) && usable : usable);
      }
      const gyms = snapshot.gyms.filter(g => availability.get(g.id) === true);
      if (!gyms.some(g => g.id === snapshot.activeGym)) { gymData = undefined; return { status: 'gyms-unverified' }; }
      const stats = { ...snapshot.stats };
      for (const reading of Object.values(precision ?? {}))
        stats[reading.stat] = { ...stats[reading.stat], kind: 'precise', value: reading.value };
      const planningLimits = limits || DEFAULTS;
      const ledger = plan ? undefined : createPlanningBudget(planningLimits.budget);
      let firstPass = true;
      const runPlan = () => {
        const input = { stats, gyms, activeGym: snapshot.activeGym, perks: perks.factors,
          happiness: snapshot.happiness, naturalHappinessMax: snapshot.naturalHappinessMax,
          sessionEnergy: snapshot.energyMax, available: snapshot.energy, energyBudget: horizon,
          limits: planningLimits, budgetLedger: ledger, previousPlan, recalculate: firstPass && recalculate };
        const tracing = recording();
        let started;
        if (tracing) { cacheKind = undefined; emit('planner_input', { ...input, source: 'calculated' }, calculationId()); started = performance.now(); }
        const result = runPlanner(input);
        if (tracing) {
          const recommendation = result.recommendation;
          const action = recommendation?.action, stat = recommendation?.stat;
          const start = Number(stats[stat]?.value);
          const projection = action && Number.isFinite(start) && Number.isInteger(action.count) && action.count <= 1500
            ? project([start, start], snapshot.happiness, action.gym, stat, perks.factors[stat], action.count, 0, 0) : null;
          recordPlannerDecision(diagnostics, result, input, calculationId(), 'calculated', cacheKind,
            performance.now() - started, projection ? projection.range[0] - start : undefined);
        }
        lastInput = input; lastResult = result;
        firstPass = false;
        return result;
      };
      let result = runPlan();
      let wanted = preciseStat && !precision?.[preciseStat] ? preciseStat :
        (result.status === 'precision-required' ? result.precision?.stat : null);
      while (wanted && LOG_TYPES[wanted] && !precision?.[wanted]) {
        try {
          lastLogRequestStamp = Math.max(now(), lastLogRequestStamp + 1);
          const log = await get(`/v2/user/log?log=${LOG_TYPES[wanted]}&limit=1&timestamp=${lastLogRequestStamp}`);
          if (!live()) return { status: 'obsolete' };
          const barrier = trainingBarriers.get(snapshot.account + ':' + wanted);
          const reading = validateGymLog(log, wanted, snapshot, barrier, Math.floor(now() / 1000));
          if (!reading) { if (recording()) emit('precision', { stage: 'acquisition', status: 'rejected' }, calculationId()); break; }
          precision = { ...precision, [wanted]: reading };
          if (recording()) emit('precision', { stage: 'acquisition', status: 'accepted', stats: { [wanted]: { kind: 'precise', value: reading.value } } }, calculationId());
          stats[wanted] = { ...stats[wanted], kind: 'precise', value: reading.value };
          result = runPlan();
          wanted = result.status === 'precision-required' ? result.precision?.stat : null;
        } catch (_) {
          if (!live()) return { status: 'obsolete' };
          if (recording()) emit('precision', { stage: 'acquisition', status: 'failure' }, calculationId());
          // A failed scoped lookup leaves the native interval in use.
          break;
        }
      }
      if (!live()) return { status: 'obsolete' };
      if (!evidenceFresh()) return { status: 'evidence-expired' };
      previousPlan = result.plan;
      return result;
    } catch (error) {
      if (recording()) emit('lifecycle', { status: live() ? 'acquisition-failed' : 'obsolete' }, calculationId());
      return live() ? { status: 'acquisition-failed', apiCode: error.apiCode ?? null } : { status: 'obsolete' };
    } finally {
      if (pending === controller) pending = undefined;
    }
  }
  function beginDiagnostics(result) {
    if (!recording() || !enabled) return;
    correlation = diagnostics.nextCorrelationId();
    if (pending) pending.diagnosticCorrelation = correlation;
    if (result && result === lastResult && lastInput) {
      emit('planner_input', { ...lastInput, source: 'previously-calculated' });
      recordPlannerDecision(diagnostics, result, lastInput, correlation, 'previously-calculated');
    }
    if (intent) recordExistingIntent();
  }
  function recordExistingIntent() {
    intent.correlation = correlation;
    emit('training', { stage: 'dispatch', status: 'pending', source: 'previously-observed', statsBefore: intent.snapshot.stats,
      action: { ...intent.action, stat: intent.stat }, energyBefore: intent.snapshot.energy, happinessBefore: intent.snapshot.happiness });
  }
  return { enable: () => { enabled = true; suspended = false; }, disable: () => { if (intent) intent.correlationValid = false; enabled = false; reset(); },
    suspend, resume, invalidate: () => { if (intent) intent.correlationValid = false; reset(); }, observe, beginDiagnostics, trainingStarted, noteExternalTraining, recordTraining, acknowledgeTraining, requestSettlementCheck, calculate, evidenceFresh, evidenceExpiresAt, get correlationId() { return correlation; }, get hasTrainingIntent() { return !!intent; }, get settlementStatus() { return intent?.settlement.status() ?? { status: 'idle' }; }, get recoveryReady() { return !!intent?.recoveryEvidence?.agreed && !intent.acquisition; }, get enabled() { return enabled; } };
}

module.exports = { createNiceSession, readNativeGym, resolveNativeGym, nativeGymIds, nativeDigits, validateGymLog, validateSettlementLog, validatePermissions, readSelfAccount, KEY_URL, permitsTraining };
