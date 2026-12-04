const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

process.env.TZ = 'Europe/Prague';
const source = fs.readFileSync(path.join(__dirname,
  'web/war_stack_planner_web.js'), 'utf8');
const web = require('./web/war_stack_planner_web.js');
const at = value => Date.parse(value);
const HOUR = 3600000;

function browserFixture(options = {}) {
  let now = options.now ?? at('2026-11-25T06:00:00+01:00');
  let failedWar = !!options.failWar;
  let failedLogs = false;
  let failedStorage = false;
  let failedDelete = false;
  let warAt = options.warAt ?? at('2026-11-25T23:00:00+01:00');
  let warId = 42;
  let warEnded = false;
  let extraWar = null;
  let energy = options.energy ?? 0;
  let cooldown = options.cooldown ?? 0;
  let xanax = options.xanax ?? 0;
  let overdoses = options.overdoses ?? 0;
  let logs = options.logs ?? [];
  const store = new Map(Object.entries(options.store ?? {}));
  const writes = [];
  const deletes = [];
  const alerts = [];
  let calculationCalls = 0;
  let requests = 0;
  const nodes = new Map();
  const listeners = new Map();
  const timers = [];
  function element(id) {
    if (nodes.has(id)) return nodes.get(id);
    const handlers = new Map();
    const classes = new Set();
    const value = { id, style: {}, hidden: false, open: false,
      innerHTML: '', textContent: '', value: '', checked: false,
      classList: { add: x => classes.add(x), remove: (...xs) =>
        xs.forEach(x => classes.delete(x)), toggle: (x, enabled) =>
        enabled ? classes.add(x) : classes.delete(x), contains: x => classes.has(x) },
      addEventListener: (name, fn) => handlers.set(name, fn),
      emit: (name, event = {}) => handlers.get(name)?.(event),
      querySelector: selector => element(selector),
      setPointerCapture: () => {},
      get offsetLeft() { return parseFloat(this.style.left) || 0; },
      get offsetTop() { return parseFloat(this.style.top) || 0; }
    };
    nodes.set(id, value);
    return value;
  }
  function form(id, keys) {
    const value = element(id);
    const inputs = new Map(keys.map(([key, type]) => [key,
      { type, value: '', checked: false, addEventListener() {} }]));
    value.elements = { namedItem: key => inputs.get(key) };
    return value;
  }
  form('#lws-form', [['targetEnergy', 'number'], ['offsetHours', 'number'],
    ['sleepEnabled', 'checkbox'], ['requireFinalCooldown', 'checkbox'],
    ['sleepStart', 'time'], ['sleepEnd', 'time'], ['manualWar', 'datetime-local']]);
  form('#lws-optimization-form', [
    ['sleepSuggestionsEnabled', 'checkbox'], ['maxLaterBedtimeMinutes', 'number'],
    ['maxEarlierWakeMinutes', 'number'], ['readinessSuggestionsEnabled', 'checkbox'],
    ['maxReadinessDelayMinutes', 'number']]);
  const root = element('root');
  const document = { hidden: false, head: { appendChild() {} },
    body: { appendChild() {} }, createElement: name => name === 'div'
      ? root : element(name), getElementById: () => null,
    addEventListener: (name, fn) => listeners.set(name, fn) };
  const window = { confirm: () => true, alert: value => alerts.push(value),
    addEventListener: (name, fn) => listeners.set(name, fn) };
  window.top = window.self = window;
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const sandbox = { window, document, Date: Clock, Intl, console,
    performance: { now: () => { calculationCalls++; return performance.now(); } },
    innerWidth: options.width ?? 1200, innerHeight: 800,
    setInterval: fn => { timers.push(fn); },
    GM_getValue: (key, fallback) => store.has(key) ? store.get(key) : fallback,
    GM_setValue: (key, value) => {
      if (failedStorage) throw Error('storage failed');
      writes.push(key); store.set(key, value);
    },
    GM_deleteValue: key => {
      if (failedDelete) throw Error('storage failed');
      deletes.push(key); store.delete(key);
    },
    GM_xmlhttpRequest: request => {
      requests++;
      const url = request.url;
      if (failedWar && url.includes('/faction/rankedwars')) {
        request.onerror(); return;
      }
      if (failedLogs && url.includes('/user/log?')) {
        request.onerror(); return;
      }
      const data = url.includes('/user/bars')
        ? { bars: { energy: { current: energy,
          maximum: 150 } } }
        : url.includes('/user/cooldowns') ? { cooldowns: { drug: cooldown } }
          : url.includes('/user/personalstats')
            ? { personalstats: { drugs: { xanax, overdoses } } }
            : url.includes('/faction/rankedwars')
              ? { rankedwars: [{ id: warId, start: warAt / 1000,
                end: warEnded ? now / 1000 : 0 },
                ...(extraWar ? [extraWar] : [])] }
              : { log: logs };
      request.onload({ status: 200, responseText: JSON.stringify(data) });
    }
  };
  const runtimeSource = options.inspectPlan ? source.replace("  let tab = 'overview';",
    "  window.inspectObservedPlan = () => state.observedPlan;\n  let tab = 'overview';") : source;
  vm.runInNewContext(runtimeSource, sandbox);
  const flush = async () => { await new Promise(setImmediate);
    await new Promise(setImmediate); };
  const click = (act, index = 0) => element('#lws-content').emit('click', {
    target: { closest: () => ({ dataset: { act, index: String(index) } }) }
  });
  const sectionClick = (selector, act) => element(selector).emit('click', {
    target: { closest: () => ({ dataset: { act } }) }
  });
  return { nodes, store, writes, deletes, alerts, click, sectionClick, flush, sandbox,
    calculationCalls: () => calculationCalls,
    requests: () => requests,
    setNow: time => { now = time; },
    setWar: (id, start) => { warId = id; warAt = start; },
    endWar: value => { warEnded = value; },
    setApi: changes => {
      if (changes.energy !== undefined) energy = changes.energy;
      if (changes.cooldown !== undefined) cooldown = changes.cooldown;
      if (changes.xanax !== undefined) xanax = changes.xanax;
      if (changes.overdoses !== undefined) overdoses = changes.overdoses;
      if (changes.logs !== undefined) logs = changes.logs;
    },
    setExtraWar: value => { extraWar = value; },
    failWar: value => { failedWar = value; },
    failLogs: value => { failedLogs = value; },
    failStorage: value => { failedStorage = value; },
    failDelete: value => { failedDelete = value; },
    refresh: async () => { element('#lws-refresh').emit('click'); await flush(); },
    tick: async () => { for (const fn of timers) fn(); await flush(); },
    content: () => element('#lws-content').innerHTML };
}

test('war countdown updates locally and shows when war is underway', async () => {
  const warAt = at('2026-11-25T23:00:00+01:00');
  const browser = browserFixture({ now: warAt - 60000, warAt,
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef' } });
  await browser.flush();
  const launch = browser.nodes.get('#lws-launch');
  launch.emit('pointerdown', { button: 0, pointerId: 1, clientX: 20, clientY: 20 });
  launch.emit('pointerup', { pointerId: 1 });
  assert.match(browser.content(), /War countdown<\/span><strong>1m/);
  assert.doesNotMatch(browser.content(), /Ready for war by/);
  const requests = browser.requests();
  browser.setNow(warAt);
  await browser.tick();
  assert.equal(browser.requests(), requests);
  assert.match(browser.content(), /War countdown<\/span><strong>War underway/);
});

test('optimization preferences migrate without changing recurring settings', () => {
  assert.deepEqual(web.migrateOptimizationPreferences(null), {
    sleepSuggestionsEnabled: true, maxLaterBedtimeMinutes: 30,
    maxEarlierWakeMinutes: 60, readinessSuggestionsEnabled: true,
    maxReadinessDelayMinutes: 120 });
  assert.equal(web.migrateOptimizationPreferences({
    maxEarlierWakeMinutes: -1 }).maxEarlierWakeMinutes, 60);
});

test('authorized presentation separates preparation, conditional doses and readiness', () => {
  const settings = { targetEnergy: 250, offsetHours: 0, sleepEnabled: true,
    requireFinalCooldown: true, sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  const make = (now, warAt, extra = {}) => ({ now, warAt,
    settings: { ...settings, ...extra.settings },
    snapshot: { at: now, energy: 0, max: 150, cooldown: 0,
      xanax: 0, overdoses: 0, ...extra.snapshot },
    stackState: extra.stackState ?? 'pre' });
  const shorter = make(at('2026-11-25T06:00:00+01:00'),
    at('2026-11-25T15:00:00+01:00'));
  const shorterResult = web.evaluateAlternatives(shorter);
  const conditional = web.adaptivePresentation(shorterResult,
    shorter.snapshot, null, shorter.now, false);
  assert.equal(conditional.conditional, true);
  assert.ok(conditional.warnings.some(w => w.startsWith('Assumes ')));
  assert.doesNotMatch(conditional.action, /^If /);
  assert.equal(conditional.events.some(e => /Stacking Xanax.*shorter cooldown only/.test(e.title)), false);
  assert.ok(conditional.events.some(e => e.title.startsWith('Stacking Xanax #1') &&
    e.detail === 'Train to 0 E before taking this Xanax.'));
  assert.ok(conditional.events.some(e => /Drug cooldown clear/.test(e.title) && e.projected));
  const impossible = make(at('2026-11-25T04:00:00+01:00'),
    at('2026-11-25T13:00:00+01:00'));
  const blocked = web.adaptivePresentation(web.evaluateAlternatives(impossible),
    impossible.snapshot, null, impossible.now, false);
  assert.equal(blocked.schedule, null);
  assert.match(blocked.action, /Not enough time/);
  const active = make(at('2026-11-25T12:00:00+01:00'),
    at('2026-11-26T21:00:00+01:00'), { stackState: 'active',
      snapshot: { energy: 250 }, settings: { sleepEnabled: false,
        targetEnergy: 1000 } });
  const activeView = web.adaptivePresentation(web.evaluateAlternatives(active),
    active.snapshot, { status: 'active', events: [] }, active.now, false);
  assert.equal(activeView.stage, 'STACKING');
  assert.deepEqual(activeView.events.filter(e => e.title.startsWith('Stacking Xanax')).map(e => e.title.match(/^Stacking Xanax #\d+/)?.[0]),
    ['Stacking Xanax #2', 'Stacking Xanax #3', 'Stacking Xanax #4']);
  const ambiguous = { ...active, snapshot: { ...active.snapshot, energy: 275 } };
  const ambiguousView = web.adaptivePresentation(web.evaluateAlternatives(ambiguous),
    ambiguous.snapshot, { status: 'active', events: [] }, ambiguous.now, false);
  assert.ok(ambiguousView.events.some(e => e.title === 'Stacking Xanax'));
  assert.ok(ambiguousView.events.every(e => !/^Stacking Xanax #/.test(e.title)));
  const complete = make(at('2026-11-26T21:10:00+01:00'),
    at('2026-11-26T21:00:00+01:00'), { stackState: 'active',
      snapshot: { energy: 1000 }, settings: { sleepEnabled: false,
        targetEnergy: 1000 } });
  const ready = web.adaptivePresentation(web.evaluateAlternatives(complete),
    complete.snapshot, { status: 'active', events: [] }, complete.now, false);
  assert.equal(ready.action, 'Ready for war');
  assert.equal(ready.warnings.some(w => /Not enough time/.test(w)), false);
  const stale = web.adaptivePresentation(shorterResult, shorter.snapshot,
    null, shorter.now, true);
  assert.match(stale.action, /Refresh API/);
});

test('active action wording and recovery evidence reflect current stacking', () => {
  const now = at('2026-11-25T12:00:00+01:00');
  const settings = { targetEnergy: 1000, offsetHours: 0, sleepEnabled: false,
    requireFinalCooldown: true, sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  const input = { now, warAt: now + 48 * HOUR, settings, stackState: 'active',
    snapshot: { at: now, energy: 250, max: 150, cooldown: 3600, xanax: 1, overdoses: 1 } };
  const result = web.evaluateAlternatives(input);
  const view = (value, tracked = null, logs = []) =>
    web.adaptivePresentation(value, input.snapshot, tracked, now, false, logs);
  assert.match(view(result).action, /^Next stacking Xanax at /);
  const available = { ...result, baseline: { ...result.baseline,
    currentCooldownClear: now, recommended: { ...result.baseline.recommended,
      stack: [now, ...result.baseline.recommended.stack.slice(1)] } } };
  assert.match(view(available).action, /^Take your next stacking Xanax/);
  const overdoseAt = now - 2 * HOUR;
  const recovery = { ...result, strategy: { recovering: true,
    overdose: { at: overdoseAt, cooldownClearAt: now - HOUR } } };
  const historical = v => [...v.warnings, ...v.supporting].some(x => x.includes('Xanax overdose confirmed'));
  assert.equal(historical(view(recovery)), true);
  assert.equal(historical(view(recovery, { status: 'active', events: [{ kind: 'adopt', at: now }] })), true);
  assert.equal(historical(view(recovery, null, [{ kind: 'use', at: overdoseAt - 1000 }])), true);
  assert.equal(historical(view(recovery, null, [{ kind: 'use', at: now - 1000 }])), false);
  assert.equal(historical(view({ ...recovery, strategy: { ...recovery.strategy,
    observation: { latestUseAt: now - 1000 } } })), false);
  assert.equal(historical(view(recovery, { status: 'active', detection: 'counter-and-bars',
    events: [{ kind: 'inferred', since: overdoseAt + 1000, at: now - 1000 }] })), false);
  const disrupted = view(recovery, { status: 'disrupted', events: [] });
  assert.equal(historical(disrupted), true);
  assert.ok(disrupted.warnings.some(w => w.includes('Possible overdose or unexpected Xanax use')));
  const resolvedDisruption = view(recovery, { status: 'disrupted', events: [] }, [{ kind: 'use', at: now - 1000 }]);
  assert.equal(historical(resolvedDisruption), false);
  assert.ok(resolvedDisruption.warnings.some(w => w.includes('Possible overdose or unexpected Xanax use')));
});

test('Web runtime restores, accepts, persists and reuses an authorized plan', async () => {
  const settings = { targetEnergy: 250, offsetHours: 0, sleepEnabled: true,
    requireFinalCooldown: true, sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  const preferences = { sleepSuggestionsEnabled: true,
    maxLaterBedtimeMinutes: 0, maxEarlierWakeMinutes: 60,
    readinessSuggestionsEnabled: false, maxReadinessDelayMinutes: 120 };
  const store = { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
    'likidy-warstack-web-settings-v1': JSON.stringify(settings),
    'likidy-warstack-web-optimization-v1': JSON.stringify(preferences) };
  const browser = browserFixture({ store, width: 330 });
  await browser.flush();
  assert.match(browser.content(), /Recommended adjustment/);
  assert.match(browser.content(), /Take Xanax at/);
  browser.click('accept');
  assert.match(browser.content(), /Accepted adjustments/);
  assert.equal(browser.writes.filter(k => k.endsWith('adjustments-v1')).length, 1);
  browser.nodes.get('#lws-overview').emit('click');
  assert.equal(browser.writes.filter(k => k.endsWith('adjustments-v1')).length, 1);
  browser.nodes.get('#lws-schedule').emit('click');
  assert.match(browser.content(), /07:00/);
  assert.match(browser.content(), /Training Xanax/);
  browser.failWar(true);
  await browser.refresh();
  assert.match(browser.content(), /No war is currently verified/);
  assert.equal(browser.writes.filter(k => k.endsWith('adjustments-v1')).length, 1);
  browser.failWar(false);
  await browser.refresh();
  assert.match(browser.content(), /07:00/);
  const restored = browserFixture({ store: Object.fromEntries(browser.store), width: 330 });
  await restored.flush();
  assert.match(restored.content(), /Accepted adjustments/);
  restored.failStorage(true);
  restored.click('undo');
  assert.match(restored.content(), /Accepted adjustments/);
  assert.match(restored.content(), /Couldn&#39;t save your changes/);
  restored.failStorage(false);
  restored.setWar(99, at('2026-11-26T00:00:00+01:00'));
  await restored.refresh();
  assert.doesNotMatch(restored.content(), /Accepted adjustments/);
  assert.equal(restored.writes.filter(k => k.endsWith('adjustments-v1')).length, 1);
});

test('initial API unavailability does not erase restored intent', async () => {
  const state = { v: 1, scope: { kind: 'ranked', id: '42', at: 1,
    settingsKey: 'x', preferencesKey: 'y', timezone: 'Europe/Prague', key: 'z' },
  accepted: [], dismissed: [{ signature: 'x', at: 1 }] };
  const store = { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
    'likidy-warstack-web-adjustments-v1': JSON.stringify(state) };
  const browser = browserFixture({ store, failWar: true });
  await browser.flush();
  assert.deepEqual(JSON.parse(browser.store.get(
    'likidy-warstack-web-adjustments-v1')), state);
  assert.equal(browser.writes.filter(k => k.endsWith('adjustments-v1')).length, 0);
});

test('optimization form stores separate validated preferences', async () => {
  const original = JSON.stringify({ targetEnergy: 250, offsetHours: 0,
    sleepEnabled: true, requireFinalCooldown: true, sleepStart: '02:00',
    sleepEnd: '08:00', manualWar: '' });
  const browser = browserFixture({ store: {
    'likidy-warstack-web-api-key-v1': '1234567890abcdef',
    'likidy-warstack-web-settings-v1': original } });
  await browser.flush();
  const form = browser.nodes.get('#lws-optimization-form');
  form.elements.namedItem('maxEarlierWakeMinutes').value = '45';
  form.emit('submit', { preventDefault() {}, currentTarget: form });
  assert.equal(JSON.parse(browser.store.get(
    'likidy-warstack-web-optimization-v1')).maxEarlierWakeMinutes, 45);
  assert.equal(browser.store.get('likidy-warstack-web-settings-v1'), original);
  form.elements.namedItem('maxEarlierWakeMinutes').value = '-1';
  form.emit('submit', { preventDefault() {}, currentTarget: form });
  assert.equal(JSON.parse(browser.store.get(
    'likidy-warstack-web-optimization-v1')).maxEarlierWakeMinutes, 45);
});

function agreedSettingsBrowser() {
  const now = at('2026-11-25T12:00:00+01:00');
  const warAt = now + 8 * HOUR;
  const settings = { targetEnergy: 250, offsetHours: 0, sleepEnabled: false,
    requireFinalCooldown: true, sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  const identity = { kind: 'ranked', id: '42', at: warAt };
  const scope = { ...identity, key: JSON.stringify(identity),
    settingsKey: JSON.stringify([250, 0, false, true, '02:00', '08:00']),
    preferencesKey: JSON.stringify([true, 30, 60, true, 120]), timezone: 'Europe/Prague' };
  const state = { v: 1, scope, accepted: [{ kind: 'readiness', key: null,
    field: 'deadline', originalAt: warAt, fromAt: warAt, toAt: warAt + HOUR,
    minutesFromOriginal: 60, additionalMinutes: 60, acceptedAt: now }], dismissed: [] };
  return browserFixture({ now, warAt, store: {
    'likidy-warstack-web-api-key-v1': '1234567890abcdef',
    'likidy-warstack-web-settings-v1': JSON.stringify(settings),
    'likidy-warstack-web-adjustments-v1': JSON.stringify(state) } });
}

test('settings confirmations preserve form edits and revalidate before saving', async () => {
  for (const optimization of [false, true]) {
    const browser = agreedSettingsBrowser();
    await browser.flush();
    const formSelector = optimization ? '#lws-optimization-form' : '#lws-form';
    const confirmSelector = optimization ? '#lws-optimization-confirmation' : '#lws-form-confirmation';
    const errorSelector = optimization ? '#lws-optimization-error' : '#lws-form-error';
    const key = optimization ? 'likidy-warstack-web-optimization-v1' : 'likidy-warstack-web-settings-v1';
    const field = optimization ? 'maxEarlierWakeMinutes' : 'targetEnergy';
    const value = optimization ? '45' : '500';
    const form = browser.nodes.get(formSelector);
    const input = form.elements.namedItem(field);
    const submit = () => form.emit('submit', { preventDefault() {}, currentTarget: form });
    input.value = value;
    const saved = browser.store.get(key);
    const writes = browser.writes.length;
    submit();
    assert.match(browser.nodes.get(confirmSelector).innerHTML, /Agreed combat time:/);
    assert.equal(browser.writes.length, writes);
    browser.sectionClick(confirmSelector, 'cancel-pending');
    assert.equal(input.value, value);
    assert.equal(browser.store.get(key), saved);
    assert.equal(browser.writes.length, writes);
    submit();
    input.value = optimization ? '40' : '600';
    form.emit('input');
    assert.equal(browser.nodes.get(confirmSelector).innerHTML, '');
    browser.sectionClick(confirmSelector, 'confirm-pending');
    assert.equal(browser.store.get(key), saved);
    input.value = value;
    submit();
    input.value = optimization ? '40' : '600';
    browser.sectionClick(confirmSelector, 'confirm-pending');
    assert.equal(browser.store.get(key), saved);
    assert.match(browser.nodes.get(errorSelector).textContent, /input or plan changed/);
    input.value = value;
    submit();
    browser.failStorage(true);
    browser.sectionClick(confirmSelector, 'confirm-pending');
    assert.equal(browser.store.get(key), saved);
    assert.match(browser.nodes.get(errorSelector).textContent, /could not be saved/i);
    browser.failStorage(false);
    submit();
    browser.sectionClick(confirmSelector, 'confirm-pending');
    assert.equal(JSON.parse(browser.store.get(key))[field], Number(value));
  }
});

test('settings confirmation expires when the plan context changes', async () => {
  const browser = agreedSettingsBrowser();
  await browser.flush();
  const form = browser.nodes.get('#lws-form');
  form.elements.namedItem('targetEnergy').value = '500';
  form.emit('submit', { preventDefault() {} });
  assert.match(browser.nodes.get('#lws-form-confirmation').innerHTML, /Agreed combat time:/);
  browser.setWar(99, at('2026-11-25T20:00:00+01:00'));
  await browser.refresh();
  assert.equal(browser.nodes.get('#lws-form-confirmation').innerHTML, '');
  browser.sectionClick('#lws-form-confirmation', 'confirm-pending');
  assert.equal(JSON.parse(browser.store.get('likidy-warstack-web-settings-v1')).targetEnergy, 250);
});

test('only one confirmation remains visible across settings and planner actions', async () => {
  const browser = agreedSettingsBrowser();
  await browser.flush();
  browser.setApi({ energy: 250, cooldown: 3600 });
  await browser.refresh();
  const form = browser.nodes.get('#lws-form');
  form.elements.namedItem('targetEnergy').value = '500';
  const writes = browser.writes.length;
  form.emit('submit', { preventDefault() {} });
  assert.match(browser.nodes.get('#lws-form-confirmation').innerHTML, /Agreed combat time/);
  browser.click('adopt');
  assert.equal(browser.nodes.get('#lws-form-confirmation').innerHTML, '');
  assert.match(browser.content(), /Earlier Xanax times and starting energy could not be confirmed/);
  browser.click('cancel-pending');
  assert.equal(browser.writes.length, writes);
  assert.equal(form.elements.namedItem('targetEnergy').value, '500');
});

test('API key confirmations protect account data and reject changed input or refresh races', async () => {
  const browser = browserFixture();
  await browser.flush();
  const key = 'likidy-warstack-web-api-key-v1';
  const input = browser.nodes.get('#lws-api-key');
  const card = browser.nodes.get('#lws-key-confirmation');
  input.value = '1234567890abcdef';
  browser.nodes.get('#lws-key-save').emit('click');
  assert.equal(browser.store.get(key), '1234567890abcdef');
  assert.equal(card.innerHTML, '');
  await browser.flush();
  input.value = 'fedcba0987654321';
  const writes = browser.writes.length;
  const deletes = browser.deletes.length;
  browser.nodes.get('#lws-key-save').emit('click');
  assert.match(card.innerHTML, /stack data, plans, adjustments and Xanax history/);
  assert.doesNotMatch(card.innerHTML, /1234567890abcdef|fedcba0987654321/);
  browser.sectionClick('#lws-key-confirmation', 'cancel-pending');
  assert.equal(input.value, 'fedcba0987654321');
  assert.equal(browser.writes.length, writes);
  assert.equal(browser.deletes.length, deletes);
  browser.nodes.get('#lws-key-save').emit('click');
  input.value = 'aaaaaaaaaaaaaaaa';
  input.emit('input');
  assert.equal(card.innerHTML, '');
  browser.sectionClick('#lws-key-confirmation', 'confirm-pending');
  assert.equal(browser.store.get(key), '1234567890abcdef');
  input.value = 'fedcba0987654321';
  browser.nodes.get('#lws-key-save').emit('click');
  input.value = 'aaaaaaaaaaaaaaaa';
  browser.sectionClick('#lws-key-confirmation', 'confirm-pending');
  assert.equal(browser.store.get(key), '1234567890abcdef');
  assert.match(browser.nodes.get('#lws-key-status').textContent, /input or plan changed/);
  input.value = 'fedcba0987654321';
  browser.nodes.get('#lws-key-save').emit('click');
  browser.nodes.get('#lws-refresh').emit('click');
  assert.equal(card.innerHTML, '');
  browser.sectionClick('#lws-key-confirmation', 'confirm-pending');
  assert.equal(browser.store.get(key), '1234567890abcdef');
  await browser.flush();
  browser.nodes.get('#lws-key-save').emit('click');
  browser.failDelete(true);
  browser.sectionClick('#lws-key-confirmation', 'confirm-pending');
  assert.equal(browser.store.get(key), '1234567890abcdef');
  assert.match(browser.nodes.get('#lws-key-status').textContent, /Could not clear saved planner data/);
  browser.failDelete(false);
  browser.nodes.get('#lws-key-save').emit('click');
  browser.sectionClick('#lws-key-confirmation', 'confirm-pending');
  assert.equal(browser.store.get(key), 'fedcba0987654321');
  await browser.flush();
  browser.nodes.get('#lws-key-clear').emit('click');
  assert.match(card.innerHTML, /Remove your API key and clear locally saved stack data/);
  browser.sectionClick('#lws-key-confirmation', 'cancel-pending');
  assert.equal(browser.store.get(key), 'fedcba0987654321');
  browser.nodes.get('#lws-key-clear').emit('click');
  browser.failDelete(true);
  browser.sectionClick('#lws-key-confirmation', 'confirm-pending');
  assert.equal(browser.store.get(key), 'fedcba0987654321');
  assert.match(browser.nodes.get('#lws-key-status').textContent, /Could not clear tracking data/);
  browser.failDelete(false);
  browser.nodes.get('#lws-key-clear').emit('click');
  browser.sectionClick('#lws-key-confirmation', 'confirm-pending');
  assert.equal(browser.store.has(key), false);
});

test('dismissal and undo write once per action and survive reload', async () => {
  const settings = { targetEnergy: 250, offsetHours: 0, sleepEnabled: true,
    requireFinalCooldown: true, sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  const preferences = { sleepSuggestionsEnabled: true,
    maxLaterBedtimeMinutes: 0, maxEarlierWakeMinutes: 60,
    readinessSuggestionsEnabled: false, maxReadinessDelayMinutes: 120 };
  const store = { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
    'likidy-warstack-web-settings-v1': JSON.stringify(settings),
    'likidy-warstack-web-optimization-v1': JSON.stringify(preferences) };
  const browser = browserFixture({ store });
  await browser.flush();
  browser.click('dismiss');
  assert.doesNotMatch(browser.content(), /Recommended adjustment/);
  assert.match(browser.content(), /<strong>Adjustment options<\/strong><div class="lws-accepted"><span>Dismissed suggestion:/);
  assert.doesNotMatch(browser.content(), /data-act="accept"/);
  assert.equal(browser.writes.filter(k => k.endsWith('adjustments-v1')).length, 1);
  await browser.refresh();
  assert.equal(browser.writes.filter(k => k.endsWith('adjustments-v1')).length, 1);
  const reloaded = browserFixture({ store: Object.fromEntries(browser.store) });
  await reloaded.flush();
  assert.doesNotMatch(reloaded.content(), /Recommended adjustment/);
  const fresh = browserFixture({ store });
  await fresh.flush();
  fresh.click('accept');
  fresh.click('undo');
  assert.doesNotMatch(fresh.content(), /Accepted adjustments/);
  assert.equal(fresh.writes.filter(k => k.endsWith('adjustments-v1')).length, 2);
});

test('manual war retains an accepted combat time past the original deadline', async () => {
  const manualWar = '2026-11-25T21:00';
  const warAt = at('2026-11-25T21:00:00+01:00');
  const now = at('2026-11-25T21:15:00+01:00');
  const settings = { targetEnergy: 250, offsetHours: 0, sleepEnabled: false,
    requireFinalCooldown: true, sleepStart: '02:00', sleepEnd: '08:00', manualWar };
  const preferences = web.migrateOptimizationPreferences(null);
  const identity = { kind: 'manual', manualValue: manualWar, id: null, at: warAt };
  const scope = { ...identity,
    settingsKey: JSON.stringify([250, 0, false, true, '02:00', '08:00']),
    preferencesKey: JSON.stringify([true, 30, 60, true, 120]),
    timezone: 'Europe/Prague', key: JSON.stringify(identity) };
  const state = { v: 1, scope, accepted: [{ kind: 'readiness', key: null,
    field: 'deadline', originalAt: warAt, fromAt: warAt,
    toAt: warAt + HOUR, minutesFromOriginal: 60,
    additionalMinutes: 60, acceptedAt: warAt - HOUR }], dismissed: [] };
  const browser = browserFixture({ now, warAt,
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
      'likidy-warstack-web-settings-v1': JSON.stringify(settings),
      'likidy-warstack-web-optimization-v1': JSON.stringify(preferences),
      'likidy-warstack-web-adjustments-v1': JSON.stringify(state) } });
  await browser.flush();
  assert.match(browser.content(), /Accepted adjustments/);
  assert.match(browser.content(), /Ready for war by/);
  assert.equal(browser.writes.filter(k => k.endsWith('adjustments-v1')).length, 0);
  browser.sandbox.window.confirm = () => { throw Error('removal must not ask for confirmation'); };
  browser.click('undo', 0);
  assert.match(browser.content(), /Removed combat time at/);
  assert.match(browser.content(), /Undo removal/);
  browser.click('adjustment-restore');
  assert.deepEqual(JSON.parse(browser.store.get('likidy-warstack-web-adjustments-v1')).accepted, state.accepted);
  const writes = browser.writes.filter(k => k.endsWith('adjustments-v1')).length;
  browser.setNow(warAt + HOUR + 30000);
  await browser.refresh();
  assert.doesNotMatch(browser.content(), /Accepted adjustments/);
  assert.equal(browser.writes.filter(k => k.endsWith('adjustments-v1')).length, writes + 1);
});

test('accepted current ranked war remains selected when another war is announced', async () => {
  const warAt = at('2026-11-25T21:00:00+01:00');
  const now = at('2026-11-25T21:15:00+01:00');
  const settings = { targetEnergy: 250, offsetHours: 0, sleepEnabled: false,
    requireFinalCooldown: true, sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  const identity = { kind: 'ranked', id: '42', at: warAt };
  const scope = { ...identity,
    settingsKey: JSON.stringify([250, 0, false, true, '02:00', '08:00']),
    preferencesKey: JSON.stringify([true, 30, 60, true, 120]),
    timezone: 'Europe/Prague', key: JSON.stringify(identity) };
  const accepted = { v: 1, scope, accepted: [{ kind: 'readiness', key: null,
    field: 'deadline', originalAt: warAt, fromAt: warAt,
    toAt: warAt + HOUR, minutesFromOriginal: 60,
    additionalMinutes: 60, acceptedAt: warAt - HOUR }], dismissed: [] };
  const browser = browserFixture({ now, warAt,
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
      'likidy-warstack-web-settings-v1': JSON.stringify(settings),
      'likidy-warstack-web-adjustments-v1': JSON.stringify(accepted) } });
  await browser.flush();
  browser.setExtraWar({ id: 99, start: (warAt + 24 * HOUR) / 1000, end: 0 });
  await browser.refresh();
  assert.match(browser.content(), /Accepted adjustments/);
  assert.doesNotMatch(browser.content(), /Review the agreed combat time/);
  assert.equal(browser.writes.filter(k => k.endsWith('adjustments-v1')).length, 0);
});

test('advancing clock never treats a projected training dose as observed', async () => {
  const now = at('2026-11-25T12:00:00+01:00');
  const settings = { targetEnergy: 1000, offsetHours: 0,
    sleepEnabled: false, requireFinalCooldown: true,
    sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  const browser = browserFixture({ now, warAt: now + 48 * HOUR,
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
      'likidy-warstack-web-settings-v1': JSON.stringify(settings) } });
  await browser.flush();
  assert.match(browser.content(), /Training Xanax available now/);
  assert.doesNotMatch(browser.content(), /Start stack tracking \(0 E\)/);
  browser.click('start'); browser.click('confirm-pending');
  assert.match(browser.content(), /not time to start stacking yet/);
  assert.equal(browser.store.has('likidy-warstack-web-tracker-v1'), false);
  const initialCalculations = browser.calculationCalls();
  browser.nodes.get('#lws-overview').emit('click');
  assert.equal(browser.calculationCalls(), initialCalculations);
  browser.setNow(now + 30000);
  browser.nodes.get('#lws-overview').emit('click');
  assert.ok(browser.calculationCalls() > initialCalculations);
  const afterOverdue = browser.calculationCalls();
  browser.nodes.get('#lws-overview').emit('click');
  assert.equal(browser.calculationCalls(), afterOverdue);
  assert.match(browser.content(), /NEXT ACTION<\/span><strong>Training Xanax available now/);
  assert.match(browser.content(), /shorter|Training Xanax available now/i);
  browser.nodes.get('#lws-schedule').emit('click');
  assert.match(browser.content(), /Training Xanax/);
  browser.setNow(now + 60000);
  browser.setApi({ energy: 250, cooldown: 8 * 3600, xanax: 1 });
  await browser.refresh();
  browser.nodes.get('#lws-overview').emit('click');
  assert.doesNotMatch(browser.content(), /Resume normal training|Stack recognized/);
  assert.match(browser.content(), /Train to 0 E|Training Xanax|Not enough time/);
  assert.match(browser.content(), /Adopt existing stack/);
  browser.click('adopt'); browser.click('confirm-pending');
  assert.match(browser.content(), /Resume normal training/);
});

test('a still-feasible overdue training dose remains available now', async () => {
  const now = at('2026-11-25T12:00:00+01:00');
  const settings = { targetEnergy: 1000, offsetHours: 0,
    sleepEnabled: false, requireFinalCooldown: true,
    sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  const browser = browserFixture({ now, warAt: now + 49 * HOUR,
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
      'likidy-warstack-web-settings-v1': JSON.stringify(settings) } });
  await browser.flush();
  browser.setNow(now + 30000);
  browser.nodes.get('#lws-overview').emit('click');
  assert.match(browser.content(), /Training Xanax available now/);
  assert.doesNotMatch(browser.content(), /shorter future cooldowns/);
  browser.nodes.get('#lws-schedule').emit('click');
  assert.match(browser.content(), /Training Xanax/);
});

test('confirmed first stacking dose still starts automatic tracking', async () => {
  const now = at('2026-11-25T12:00:00+01:00');
  const settings = { targetEnergy: 250, offsetHours: 0,
    sleepEnabled: false, requireFinalCooldown: true,
    sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  const browser = browserFixture({ now, warAt: now + 8 * HOUR,
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
      'likidy-warstack-web-settings-v1': JSON.stringify(settings) } });
  await browser.flush();
  assert.match(browser.content(), /Start stack tracking \(0 E\)/);
  browser.failLogs(true);
  browser.setNow(now + 30000);
  browser.setApi({ energy: 250, cooldown: 8 * 3600, xanax: 1 });
  await browser.refresh();
  assert.match(browser.content(), /Resume normal training/);
  assert.ok(browser.store.has('likidy-warstack-web-tracker-v1'));
});

test('log-assisted stack recognition rejects insufficient or conflicting evidence', async () => {
  const now = at('2026-11-25T12:00:00+01:00');
  const use = (id, seconds, kind = 2290) => ({ id, details: { id: kind },
    timestamp: now / 1000 + seconds });
  for (const scenario of [
    { name: 'missing log', logs: [] },
    { name: 'log request failed', logs: [use('a', 10)], failLogs: true },
    { name: 'incomplete log response', logs: Array.from({ length: 100 }, () => use('a', 10)) },
    { name: 'old log', logs: [use('old', -1)] },
    { name: 'future log', logs: [use('future', 31)] },
    { name: 'ambiguous logs', logs: [use('a', 10), use('b', 20)] },
    { name: 'conflicting overdose', logs: [use('a', 10), use('od', 20, 2291)] },
    { name: 'multiple counter uses', logs: [use('a', 10)], xanax: 2 },
    { name: 'overdose counter', logs: [use('a', 10)], overdoses: 1 },
    { name: 'no active cooldown', logs: [use('a', 10)], cooldown: 0 },
    { name: 'natural energy', logs: [use('a', 10)], energy: 150 },
    { name: 'training due', logs: [use('a', 10)], target: 1000, hours: 48 },
    { name: 'different war', logs: [use('a', 10)], changeWar: true },
    { name: 'stopped', logs: [use('a', 10)], stopped: true },
    { name: 'stale baseline', logs: [use('a', 10)], elapsed: 11 * 60 }
  ]) {
    const warAt = now + (scenario.hours ?? 8) * HOUR;
    const settings = { targetEnergy: scenario.target ?? 250, offsetHours: 0,
      sleepEnabled: false, requireFinalCooldown: true,
      sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
    const store = { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
      'likidy-warstack-web-settings-v1': JSON.stringify(settings) };
    if (scenario.stopped) store['likidy-warstack-web-stopped-war-v1'] = JSON.stringify({ warAt, warId: '42' });
    const browser = browserFixture({ now, warAt, energy: 50, store });
    await browser.flush();
    if (scenario.failLogs) browser.failLogs(true);
    if (scenario.changeWar) browser.setWar(99, warAt);
    browser.setNow(now + (scenario.elapsed ?? 30) * 1000);
    browser.setApi({ energy: scenario.energy ?? 250, cooldown: scenario.cooldown ?? 25000,
      xanax: scenario.xanax ?? 1, overdoses: scenario.overdoses ?? 0, logs: scenario.logs });
    await browser.refresh();
    assert.equal(browser.store.has('likidy-warstack-web-tracker-v1'), false, scenario.name);
  }
});

test('a previously armed regular training dose does not become a stack', async () => {
  const now = at('2026-11-25T12:00:00+01:00');
  const settings = { targetEnergy: 1000, offsetHours: 0,
    sleepEnabled: false, requireFinalCooldown: true,
    sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  const armed = web.beginTracker({ at: now - 1000, energy: 0,
    max: 150, cooldown: 0, xanax: 0, overdoses: 0 },
  { at: now + 48 * HOUR, id: 42 });
  const browser = browserFixture({ now, warAt: now + 48 * HOUR,
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
      'likidy-warstack-web-settings-v1': JSON.stringify(settings),
      'likidy-warstack-web-tracker-v1': JSON.stringify(armed) } });
  await browser.flush();
  assert.match(browser.content(), /Training Xanax available now/);
  browser.setNow(now + 30000);
  browser.setApi({ energy: 250, cooldown: 8 * 3600, xanax: 1 });
  await browser.refresh();
  assert.equal(browser.store.has('likidy-warstack-web-tracker-v1'), false);
  assert.doesNotMatch(browser.content(), /Resume normal training/);
  assert.match(browser.content(), /Adopt existing stack/);
});

test('reload reconstructs prior intent before classifying a recent dose', async () => {
  const priorAt = at('2026-11-25T12:00:00+01:00');
  const prior = { at: priorAt, energy: 0, max: 150,
    cooldown: 0, xanax: 0, overdoses: 0 };
  for (const [targetEnergy, hours, shouldTrack] of [
    [250, 8, true], [1000, 48, false]
  ]) {
    const settings = { targetEnergy, offsetHours: 0,
      sleepEnabled: false, requireFinalCooldown: true,
      sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
    const browser = browserFixture({ now: priorAt + 30000,
      warAt: priorAt + hours * HOUR, energy: 250,
      cooldown: 8 * 3600, xanax: 1,
      store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
        'likidy-warstack-web-settings-v1': JSON.stringify(settings),
        'likidy-warstack-web-last-observation-v1': JSON.stringify(prior) } });
    await browser.flush();
    assert.equal(browser.store.has('likidy-warstack-web-tracker-v1'), shouldTrack);
  }
});

test('a changed war identity cannot inherit pending stack inference', async () => {
  const now = at('2026-11-25T12:00:00+01:00');
  const warAt = now + 8 * HOUR;
  const settings = { targetEnergy: 250, offsetHours: 0,
    sleepEnabled: false, requireFinalCooldown: true,
    sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  const browser = browserFixture({ now, warAt,
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
      'likidy-warstack-web-settings-v1': JSON.stringify(settings) } });
  await browser.flush();
  browser.setNow(now + 30000);
  browser.setWar(99, warAt);
  browser.setApi({ energy: 250, cooldown: 8 * 3600, xanax: 1 });
  await browser.refresh();
  assert.equal(browser.store.has('likidy-warstack-web-tracker-v1'), false);
});

test('cooldown expiry updates exact eligibility without an API refresh', async () => {
  const now = at('2026-11-25T12:00:00+01:00');
  const settings = { targetEnergy: 250, offsetHours: 0,
    sleepEnabled: false, requireFinalCooldown: true,
    sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  const browser = browserFixture({ now, cooldown: 30,
    warAt: now + 30 * HOUR,
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
      'likidy-warstack-web-settings-v1': JSON.stringify(settings) } });
  await browser.flush();
  assert.doesNotMatch(browser.content(), /Training Xanax available now/);
  browser.setNow(now + 30000);
  browser.nodes.get('#lws-overview').emit('click');
  assert.match(browser.content(), /Training Xanax available now/);
});

test('stale observations suppress a cached actionable dose', async () => {
  const now = at('2026-11-25T12:00:00+01:00');
  const settings = { targetEnergy: 1000, offsetHours: 0,
    sleepEnabled: false, requireFinalCooldown: true,
    sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  const browser = browserFixture({ now, warAt: now + 48 * HOUR,
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
      'likidy-warstack-web-settings-v1': JSON.stringify(settings) } });
  await browser.flush();
  browser.setNow(now + 5 * 60000 + 1000);
  browser.nodes.get('#lws-overview').emit('click');
  assert.match(browser.content(), /Your API data is outdated or incomplete/);
  assert.doesNotMatch(browser.content(), /Training Xanax available now/);
});

test('completed tracked stack survives war start and can be stopped', async () => {
  const warAt = at('2026-11-27T21:00:00+01:00');
  const before = warAt - 1000;
  const settings = { targetEnergy: 1000, offsetHours: 0,
    sleepEnabled: false, requireFinalCooldown: true,
    sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  const snapshot = { at: before - 1000, energy: 1000, max: 150,
    cooldown: 0, xanax: 4, overdoses: 0 };
  const tracker = web.beginTracker(snapshot, { at: warAt, id: 42 }, true);
  const browser = browserFixture({ now: before, warAt, energy: 1000, xanax: 4,
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
      'likidy-warstack-web-settings-v1': JSON.stringify(settings),
      'likidy-warstack-web-tracker-v1': JSON.stringify(tracker) } });
  await browser.flush();
  assert.match(browser.content(), /Ready for war/);
  browser.setNow(warAt);
  await browser.refresh();
  assert.match(browser.content(), /Ready for war/);
  browser.setNow(warAt + 1000);
  await browser.refresh();
  assert.match(browser.content(), /Ready for war/);
  assert.ok(browser.store.has('likidy-warstack-web-tracker-v1'));
  browser.click('end'); browser.click('confirm-pending');
  assert.equal(browser.store.has('likidy-warstack-web-tracker-v1'), false);
  await browser.refresh();
  assert.doesNotMatch(browser.content(), /Resume normal training|Ready for war/);
  assert.match(browser.content(), /Train normally/);
});

test('tracked cooldown and incomplete energy survive the deadline', async () => {
  const warAt = at('2026-11-27T21:00:00+01:00');
  const settings = { targetEnergy: 1000, offsetHours: 0,
    sleepEnabled: false, requireFinalCooldown: true,
    sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  for (const [energy, cooldown, action] of [
    [1000, 3600, /Drug cooldown clear at/],
    [250, 0, /Not enough time to stack/]
  ]) {
    const before = warAt - 1000;
    const snapshot = { at: before - 1000, energy, max: 150,
      cooldown, xanax: 4, overdoses: 0 };
    const tracker = web.beginTracker(snapshot, { at: warAt, id: 42 }, true);
    const browser = browserFixture({ now: before, warAt, energy, cooldown,
      xanax: 4, store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
        'likidy-warstack-web-settings-v1': JSON.stringify(settings),
        'likidy-warstack-web-tracker-v1': JSON.stringify(tracker) } });
    await browser.flush();
    browser.setNow(warAt + 1000);
    await browser.refresh();
    assert.match(browser.content(), action);
    assert.ok(browser.store.has('likidy-warstack-web-tracker-v1'));
  }
});

test('tracked stack follows actual energy and ends for a different or completed war', async () => {
  const warAt = at('2026-11-27T21:00:00+01:00');
  const now = warAt + 1000;
  const settings = { targetEnergy: 1000, offsetHours: 0,
    sleepEnabled: false, requireFinalCooldown: true,
    sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  const tracker = web.beginTracker({ at: warAt - 1000, energy: 1000,
    max: 150, cooldown: 0, xanax: 4, overdoses: 0 },
  { at: warAt, id: 42 }, true);
  const stored = { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
    'likidy-warstack-web-settings-v1': JSON.stringify(settings),
    'likidy-warstack-web-tracker-v1': JSON.stringify(tracker) };
  const browser = browserFixture({ now, warAt, energy: 1000, xanax: 4,
    store: stored });
  await browser.flush();
  assert.match(browser.content(), /Ready for war/);
  browser.setApi({ energy: 500 });
  await browser.refresh();
  assert.doesNotMatch(browser.content(), /<strong>Ready for war<\/strong>/);
  assert.ok(browser.store.has('likidy-warstack-web-tracker-v1'));
  browser.setWar(99, warAt + 24 * HOUR);
  await browser.refresh();
  assert.equal(browser.store.has('likidy-warstack-web-tracker-v1'), false);
  const completed = browserFixture({ now, warAt, energy: 1000, xanax: 4,
    store: stored });
  await completed.flush();
  completed.endWar(true);
  await completed.refresh();
  assert.equal(completed.store.has('likidy-warstack-web-tracker-v1'), false);
});

test('accepted later readiness retains a completed tracker past both deadlines', async () => {
  const warAt = at('2026-11-27T21:00:00+01:00');
  const settings = { targetEnergy: 1000, offsetHours: 0,
    sleepEnabled: false, requireFinalCooldown: true,
    sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  const identity = { kind: 'ranked', id: '42', at: warAt };
  const scope = { ...identity,
    settingsKey: JSON.stringify([1000, 0, false, true, '02:00', '08:00']),
    preferencesKey: JSON.stringify([true, 30, 60, true, 120]),
    timezone: 'Europe/Prague', key: JSON.stringify(identity) };
  const accepted = { v: 1, scope, accepted: [{ kind: 'readiness', key: null,
    field: 'deadline', originalAt: warAt, fromAt: warAt,
    toAt: warAt + HOUR, minutesFromOriginal: 60,
    additionalMinutes: 60, acceptedAt: warAt - HOUR }], dismissed: [] };
  const tracker = web.beginTracker({ at: warAt - 1000, energy: 1000,
    max: 150, cooldown: 0, xanax: 4, overdoses: 0 },
  { at: warAt, id: 42 }, true);
  const browser = browserFixture({ now: warAt + 1000, warAt,
    energy: 1000, xanax: 4,
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
      'likidy-warstack-web-settings-v1': JSON.stringify(settings),
      'likidy-warstack-web-adjustments-v1': JSON.stringify(accepted),
      'likidy-warstack-web-tracker-v1': JSON.stringify(tracker) } });
  await browser.flush();
  assert.match(browser.content(), /Ready for war/);
  browser.setNow(warAt + HOUR + 1000);
  await browser.refresh();
  assert.match(browser.content(), /Ready for war/);
  assert.ok(browser.store.has('likidy-warstack-web-tracker-v1'));
});

test('manual tracked stack remains recognized after its configured deadline', async () => {
  const warAt = at('2026-11-27T21:00:00+01:00');
  const now = warAt + 1000;
  const settings = { targetEnergy: 1000, offsetHours: 0,
    sleepEnabled: false, requireFinalCooldown: true,
    sleepStart: '02:00', sleepEnd: '08:00',
    manualWar: '2026-11-27T21:00' };
  const tracker = web.beginTracker({ at: warAt - 1000, energy: 1000,
    max: 150, cooldown: 0, xanax: 4, overdoses: 0 },
  { at: warAt, id: null }, true);
  const browser = browserFixture({ now, warAt, energy: 1000, xanax: 4,
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
      'likidy-warstack-web-settings-v1': JSON.stringify(settings),
      'likidy-warstack-web-tracker-v1': JSON.stringify(tracker) } });
  await browser.flush();
  assert.match(browser.content(), /Ready for war/);
  assert.ok(browser.store.has('likidy-warstack-web-tracker-v1'));
});

test('Web launcher distinguishes click and drag and clamps in a narrow viewport', async () => {
  const browser = browserFixture();
  await browser.flush();
  const launch = browser.nodes.get('#lws-launch');
  const panel = browser.nodes.get('#lws-panel');
  launch.emit('pointerdown', { button: 0, pointerId: 1, clientX: 20, clientY: 20 });
  launch.emit('pointerup', { pointerId: 1 });
  assert.equal(panel.hidden, false);
  launch.emit('pointerdown', { button: 0, pointerId: 2, clientX: 20, clientY: 20 });
  launch.emit('pointermove', { pointerId: 2, clientX: 2000, clientY: 2000 });
  launch.emit('pointerup', { pointerId: 2 });
  assert.equal(panel.hidden, false);
  assert.ok(launch.offsetLeft <= 1160);
  browser.sandbox.innerWidth = 330;
  browser.sandbox.innerHeight = 600;
  assert.ok(browser.nodes.get('#lws-launch'));
  assert.match(browser.nodes.get('root').innerHTML, /Likidy's War Stack Planner/);
});

test('accepted X hides only presentation and hidden Undo removes authorization', async () => {
  const now = at('2026-11-25T06:00:00+01:00');
  const settings = { targetEnergy: 250, offsetHours: 0,
    sleepEnabled: true, requireFinalCooldown: true,
    sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  const browser = browserFixture({ now,
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
      'likidy-warstack-web-settings-v1': JSON.stringify(settings),
      'likidy-warstack-web-optimization-v1': JSON.stringify({
        readinessSuggestionsEnabled: false }) } });
  await browser.flush();
  assert.match(browser.content(), /Decide now/);
  browser.click('accept');
  const accepted = browser.store.get('likidy-warstack-web-adjustments-v1');
  assert.match(browser.content(), /Accepted adjustments/);
  browser.click('hide-adjustment');
  assert.equal(JSON.parse(browser.store.get(
    'likidy-warstack-web-adjustment-view-v1')).hidden.length, 1);
  assert.equal(browser.store.get('likidy-warstack-web-adjustments-v1'), accepted);
  assert.match(browser.content(), /<details data-accepted/);
  const reloaded = browserFixture({ now,
    store: Object.fromEntries(browser.store) });
  await reloaded.flush();
  assert.match(reloaded.content(), /<details data-accepted/);
  reloaded.click('undo');
  assert.equal(JSON.parse(reloaded.store.get(
    'likidy-warstack-web-adjustments-v1')).accepted.length, 0);
  assert.deepEqual(JSON.parse(reloaded.store.get(
    'likidy-warstack-web-adjustment-view-v1')).hidden, []);
  const expired = browserFixture({ now: at('2026-11-25T08:00:00+01:00'),
    store: Object.fromEntries(browser.store) });
  await expired.flush();
  assert.deepEqual(JSON.parse(expired.store.get(
    'likidy-warstack-web-adjustment-view-v1')).hidden, []);
});

test('stop marker survives reload, failed adoption, successful adoption and a new war', async () => {
  const now = at('2026-11-25T12:00:00+01:00');
  const warAt = now + 48 * HOUR;
  const settings = { targetEnergy: 1000, offsetHours: 0,
    sleepEnabled: false, requireFinalCooldown: true,
    sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  const tracked = web.beginTracker({ at: now, energy: 250, max: 150,
    cooldown: 0, xanax: 1, overdoses: 0 },
  { at: warAt, id: 42 }, true);
  const first = browserFixture({ now, warAt, energy: 250, xanax: 1,
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
      'likidy-warstack-web-settings-v1': JSON.stringify(settings),
      'likidy-warstack-web-tracker-v1': JSON.stringify(tracked) } });
  await first.flush();
  first.click('end'); first.click('confirm-pending');
  assert.equal(first.store.has('likidy-warstack-web-tracker-v1'), false);
  const stopped = browserFixture({ now, warAt, energy: 250, xanax: 1,
    store: Object.fromEntries(first.store) });
  await stopped.flush();
  assert.match(stopped.content(), /NORMAL TRAINING/);
  stopped.failStorage(true);
  stopped.click('adopt'); stopped.click('confirm-pending');
  assert.match(stopped.content(), /NORMAL TRAINING/);
  assert.ok(stopped.store.has('likidy-warstack-web-stopped-war-v1'));
  stopped.failStorage(false);
  stopped.click('adopt'); stopped.click('confirm-pending');
  assert.ok(stopped.store.has('likidy-warstack-web-tracker-v1'));
  assert.equal(stopped.store.has('likidy-warstack-web-stopped-war-v1'), false);
  assert.doesNotMatch(stopped.content(), /NORMAL TRAINING/);
  stopped.click('end'); stopped.click('confirm-pending');
  stopped.setApi({ energy: 0, xanax: 1 });
  stopped.setWar(99, warAt);
  await stopped.refresh();
  assert.equal(stopped.store.has('likidy-warstack-web-stopped-war-v1'), false);
});

test('tracking confirmations cancel without writes and reject stale observations or war changes', async () => {
  const now = at('2026-11-25T12:00:00+01:00');
  const warAt = now + 48 * HOUR;
  const browser = browserFixture({ now, warAt, energy: 250, cooldown: 3600,
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef' } });
  await browser.flush();
  browser.sandbox.window.confirm = () => { throw Error('native tracking confirmation'); };
  browser.sandbox.window.alert = () => { throw Error('native tracking alert'); };
  const writes = browser.writes.length;
  browser.click('adopt');
  assert.match(browser.content(), /Earlier Xanax times and starting energy could not be confirmed/);
  assert.equal(browser.writes.length, writes);
  browser.click('cancel-pending');
  assert.equal(browser.writes.length, writes);
  assert.doesNotMatch(browser.content(), /data-act="confirm-pending"/);
  browser.click('adopt');
  browser.nodes.get('#lws-schedule').emit('click');
  browser.nodes.get('#lws-overview').emit('click');
  browser.click('confirm-pending');
  assert.equal(browser.store.has('likidy-warstack-web-tracker-v1'), false);
  browser.click('adopt');
  browser.nodes.get('#lws-close').emit('click');
  browser.click('confirm-pending');
  assert.equal(browser.store.has('likidy-warstack-web-tracker-v1'), false);
  browser.click('adopt');
  browser.setNow(now + 91 * 1000);
  browser.click('confirm-pending');
  assert.match(browser.content(), /Refresh the API and verify a future war/);
  assert.equal(browser.store.has('likidy-warstack-web-tracker-v1'), false);
  await browser.refresh();
  browser.click('adopt');
  browser.setWar(99, warAt);
  await browser.refresh();
  assert.doesNotMatch(browser.content(), /data-act="confirm-pending"/);
  browser.click('confirm-pending');
  assert.equal(browser.store.has('likidy-warstack-web-tracker-v1'), false);
});

test('resume normal training requires confirmation and retains tracker on save failure', async () => {
  const now = at('2026-11-25T12:00:00+01:00');
  const warAt = now + 48 * HOUR;
  const tracker = web.beginTracker({ at: now, energy: 250, max: 150,
    cooldown: 0, xanax: 1, overdoses: 0 }, { at: warAt, id: 42 }, true);
  const key = 'likidy-warstack-web-tracker-v1';
  const browser = browserFixture({ now, warAt, energy: 250, xanax: 1,
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef', [key]: JSON.stringify(tracker) } });
  await browser.flush();
  const saved = browser.store.get(key);
  assert.match(browser.content(), /<button type="button" class="lws-resume" data-act="end">Resume normal training<\/button>/);
  browser.click('end');
  assert.match(browser.content(), /Tracking will end for this war\. Your Xanax history will be kept/);
  assert.doesNotMatch(browser.content(), /data-act="end"/);
  assert.equal(browser.store.get(key), saved);
  browser.click('cancel-pending');
  assert.equal(browser.store.get(key), saved);
  assert.match(browser.content(), /class="lws-resume" data-act="end"/);
  browser.click('end');
  browser.failStorage(true);
  browser.click('confirm-pending');
  assert.equal(browser.store.get(key), saved);
  assert.match(browser.content(), /Tracking could not be updated/);
  browser.failStorage(false);
  browser.click('end');
  browser.click('confirm-pending');
  assert.equal(browser.store.has(key), false);
});

test('conditional stack start requires inline confirmation and rechecks the plan', async () => {
  const now = at('2026-11-25T20:00:00+01:00');
  const browser = browserFixture({ now, warAt: now + 31 * HOUR,
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
      'likidy-warstack-web-settings-v1': JSON.stringify({ targetEnergy: 1000,
        offsetHours: 0, sleepEnabled: false, requireFinalCooldown: true,
        sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' }) } });
  await browser.flush();
  const writes = browser.writes.length;
  browser.click('start');
  assert.match(browser.content(), /Starting now depends on a seven-hour first stacking cooldown/);
  assert.equal(browser.store.has('likidy-warstack-web-tracker-v1'), false);
  assert.equal(browser.writes.length, writes);
  browser.click('cancel-pending');
  assert.equal(browser.writes.length, writes);
  browser.click('start');
  assert.equal(browser.writes.length, writes);
  browser.setApi({ energy: 20 });
  await browser.refresh();
  browser.click('confirm-pending');
  assert.match(browser.content(), /plan or API data changed/);
  assert.equal(browser.store.has('likidy-warstack-web-tracker-v1'), false);
});

test('opening a conditional start does not persist an expired adjustment', async () => {
  const now = at('2026-11-25T08:00:30+01:00');
  const warAt = at('2026-11-26T15:01:00+01:00');
  const settings = { targetEnergy: 1000, offsetHours: 0, sleepEnabled: true,
    requireFinalCooldown: true, sleepStart: '08:00', sleepEnd: '08:01', manualWar: '' };
  const identity = { kind: 'ranked', id: '42', at: warAt };
  const scope = { ...identity, key: JSON.stringify(identity),
    settingsKey: JSON.stringify([1000, 0, true, true, '08:00', '08:01']),
    preferencesKey: JSON.stringify([true, 30, 60, true, 120]), timezone: 'Europe/Prague' };
  const wake = at('2026-11-25T08:01:00+01:00');
  const state = { v: 1, scope, accepted: [{ kind: 'wake', key: '2026-11-25',
    originalAt: wake, fromAt: wake, toAt: wake - 60000,
    minutesFromOriginal: 1, additionalMinutes: 1, acceptedAt: now - HOUR }], dismissed: [] };
  const key = 'likidy-warstack-web-adjustments-v1';
  const browser = browserFixture({ now, warAt, store: {
    'likidy-warstack-web-api-key-v1': '1234567890abcdef',
    'likidy-warstack-web-settings-v1': JSON.stringify(settings), [key]: JSON.stringify(state) } });
  await browser.flush();
  const saved = browser.store.get(key);
  const writes = browser.writes.length;
  browser.setNow(wake);
  browser.click('start');
  assert.match(browser.content(), /Starting now depends on a seven-hour first stacking cooldown/);
  assert.equal(browser.store.get(key), saved);
  assert.equal(browser.writes.length, writes);
  browser.click('cancel-pending');
  assert.equal(browser.store.get(key), saved);
  assert.equal(browser.writes.length, writes);
});

test('eligible normal stack start remains immediate', async () => {
  const now = at('2026-11-25T12:00:00+01:00');
  const browser = browserFixture({ now, warAt: now + 8 * HOUR, store: {
    'likidy-warstack-web-api-key-v1': '1234567890abcdef',
    'likidy-warstack-web-settings-v1': JSON.stringify({ targetEnergy: 250,
      offsetHours: 0, sleepEnabled: false, requireFinalCooldown: true,
      sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' }) } });
  await browser.flush();
  browser.click('start');
  assert.ok(browser.store.has('likidy-warstack-web-tracker-v1'));
  assert.doesNotMatch(browser.content(), /data-act="confirm-pending"/);
});

test('discarding saved adjustments requires inline confirmation and handles save failures', async () => {
  const now = at('2026-11-25T12:00:00+01:00');
  const warAt = now + 8 * HOUR;
  const settings = { targetEnergy: 250, offsetHours: 0, sleepEnabled: false,
    requireFinalCooldown: true, sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  const identity = { kind: 'ranked', id: '42', at: warAt };
  const scope = { ...identity, key: JSON.stringify(identity),
    settingsKey: JSON.stringify([250, 0, false, true, '02:00', '08:00']),
    preferencesKey: JSON.stringify([true, 30, 60, true, 120]), timezone: 'Europe/Prague' };
  const accepted = { v: 1, scope, accepted: [{ kind: 'readiness', key: null,
    field: 'deadline', originalAt: warAt, fromAt: warAt, toAt: warAt + HOUR,
    minutesFromOriginal: 60, additionalMinutes: 60, acceptedAt: now }], dismissed: [] };
  const key = 'likidy-warstack-web-adjustments-v1';
  const browser = browserFixture({ now, warAt, store: {
    'likidy-warstack-web-api-key-v1': '1234567890abcdef',
    'likidy-warstack-web-settings-v1': JSON.stringify(settings), [key]: JSON.stringify(accepted) } });
  await browser.flush();
  browser.setWar(99, warAt);
  await browser.refresh();
  assert.match(browser.content(), /Review the agreed combat time/);
  const saved = browser.store.get(key);
  browser.click('review-discard');
  assert.match(browser.content(), /Discard your saved combat time and adjustments\? Your Xanax history will be kept/);
  assert.equal(browser.store.get(key), saved);
  browser.click('cancel-pending');
  assert.equal(browser.store.get(key), saved);
  browser.click('review-discard');
  browser.failStorage(true);
  browser.click('confirm-pending');
  assert.equal(browser.store.get(key), saved);
  assert.match(browser.content(), /Couldn&#39;t save your changes/);
  browser.failStorage(false);
  browser.click('review-discard');
  browser.click('confirm-pending');
  assert.equal(JSON.parse(browser.store.get(key)).accepted.length, 0);
});

test('schedule leads with upcoming local days and collapses history', async () => {
  const now = at('2026-11-25T12:00:00+01:00');
  const settings = { targetEnergy: 1000, offsetHours: 0,
    sleepEnabled: true, requireFinalCooldown: true,
    sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  const browser = browserFixture({ now, warAt: now + 48 * HOUR,
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
      'likidy-warstack-web-settings-v1': JSON.stringify(settings),
      'likidy-warstack-web-dose-logs-v1': JSON.stringify({ v: 1,
        fetchedAt: now - HOUR, capped: false, records: [{ id: 'old-use',
          kind: 'use', at: now - HOUR }] }) } });
  await browser.flush();
  const scroll = browser.nodes.get('root').querySelector('#lws-scroll');
  scroll.scrollTop = 150;
  browser.nodes.get('#lws-schedule').emit('click');
  assert.equal(scroll.scrollTop, 0);
  const html = browser.content();
  assert.ok(html.indexOf('Upcoming schedule') < html.indexOf('Xanax history'));
  assert.match(html, /Wednesday, 25 Nov/);
  assert.match(html, /<details data-history/);
  assert.doesNotMatch(html, /Projected; refresh after each dose|\bAM\b|\bPM\b/);
  scroll.scrollTop = 120;
  await browser.refresh();
  assert.equal(scroll.scrollTop, 120);
  browser.nodes.get('#lws-overview').emit('click');
  assert.equal(scroll.scrollTop, 0);
});

test('adopting and stopping a stack preserves rolling logged Xanax history', async () => {
  const now = at('2026-11-25T12:00:00+01:00');
  const log = (id, kind, hoursAgo) => ({ id, details: { id: kind },
    timestamp: (now - hoursAgo * HOUR) / 1000 });
  const logs = [log('first-stack', 2290, 1), log('overdose', 2291, 12),
    log('training', 2290, 24), log('first-stack', 2290, 1)];
  const browser = browserFixture({ now, warAt: now + 48 * HOUR,
    energy: 250, cooldown: 7 * 3600, xanax: 2, overdoses: 1, logs,
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
      'likidy-warstack-web-dose-logs-v1': JSON.stringify({ v: 1, fetchedAt: now,
        capped: false, records: [{ id: 'outside-window', kind: 'od', at: now - 97 * HOUR }] }) } });
  await browser.flush();
  const history = () => browser.content().split('<details data-history')[1];
  browser.nodes.get('#lws-schedule').emit('click');
  const before = history();
  assert.match(before, /Xanax history \(3\)/);
  assert.match(before, /Xanax use logged[\s\S]*Tue 24 Nov, 12:00[\s\S]*class="lws-event observed overdose"[\s\S]*Overdose logged[\s\S]*Wed 25 Nov, 00:00[\s\S]*Xanax use logged[\s\S]*Wed 25 Nov, 11:00/);
  browser.nodes.get('#lws-overview').emit('click');
  browser.click('adopt'); browser.click('confirm-pending');
  browser.nodes.get('#lws-schedule').emit('click');
  assert.equal(history(), before);
  assert.match(browser.content(), /Stacking Xanax #2[\s\S]*Stacking Xanax #3[\s\S]*Stacking Xanax #4/);
  browser.failLogs(true);
  await browser.refresh();
  assert.equal(history(), before);
  browser.nodes.get('#lws-overview').emit('click');
  browser.click('end'); browser.click('confirm-pending');
  browser.nodes.get('#lws-schedule').emit('click');
  assert.equal(history(), before);
});

test('only successful logs from the tracked period suppress tracker history', async () => {
  const now = at('2026-11-25T12:00:00+01:00');
  const warAt = now + 48 * HOUR;
  const startedAt = now - HOUR;
  const snapshot = { at: startedAt, energy: 250, max: 150,
    cooldown: 3600, xanax: 1, overdoses: 0 };
  const tracker = web.beginTracker(snapshot, { at: warAt, id: 42 }, true);
  tracker.events.push({ kind: 'use', at: now - 30 * 60000 });
  const browser = browserFixture({ now, warAt, energy: 250, cooldown: 0, xanax: 1,
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
      'likidy-warstack-web-tracker-v1': JSON.stringify(tracker),
      'likidy-warstack-web-dose-logs-v1': JSON.stringify({ v: 1, fetchedAt: now,
        capped: false, records: [{ id: 'earlier', kind: 'use', at: startedAt - HOUR }] }) } });
  await browser.flush();
  browser.failLogs(true);
  await browser.refresh();
  browser.nodes.get('#lws-schedule').emit('click');
  assert.match(browser.content(), /Xanax use logged[\s\S]*Xanax use observed/);
  browser.failLogs(false);
  browser.setApi({ logs: [{ id: 'tracked', details: { id: 2290 }, timestamp: startedAt / 1000 }] });
  await browser.refresh();
  assert.match(browser.content(), /Xanax history \(2\)/);
  assert.doesNotMatch(browser.content(), /Xanax use observed/);
});

test('conditional training dose names its future cooldown dependency', async () => {
  const now = at('2026-11-25T08:00:00+01:00');
  const settings = { targetEnergy: 1000, offsetHours: 1,
    sleepEnabled: true, requireFinalCooldown: true,
    sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  const browser = browserFixture({ now, energy: 15,
    warAt: at('2026-11-26T21:00:00+01:00'),
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
      'likidy-warstack-web-settings-v1': JSON.stringify(settings) } });
  await browser.flush();
  assert.match(browser.content(), /Training Xanax available now/);
  assert.match(browser.content(), /needs 7-hour future cooldowns/);
  assert.match(browser.content(), /Start stacking at/);
});

test('automatic visible refresh replaces observed energy and cooldown', async () => {
  const now = at('2026-11-25T08:00:00+01:00');
  const settings = { targetEnergy: 1000, offsetHours: 1,
    sleepEnabled: true, requireFinalCooldown: true,
    sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  const browser = browserFixture({ now, energy: 15,
    warAt: at('2026-11-26T21:00:00+01:00'),
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
      'likidy-warstack-web-settings-v1': JSON.stringify(settings) } });
  await browser.flush();
  browser.setNow(now + 91 * 1000);
  browser.setApi({ energy: 265, cooldown: 7 * 3600, xanax: 1 });
  await browser.tick();
  assert.match(browser.content(), /265 \/ 1000 E/);
  assert.equal(JSON.parse(browser.store.get(
    'likidy-warstack-web-last-observation-v1')).energy, 265);
});

test('mixed readiness suggestion needs acceptance and survives reload', async () => {
  const now = at('2026-11-25T12:00:00+01:00');
  const warAt = now + 38.5 * HOUR;
  const settings = { targetEnergy: 1000, offsetHours: 0,
    sleepEnabled: false, requireFinalCooldown: true,
    sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  const browser = browserFixture({ now, warAt,
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
      'likidy-warstack-web-settings-v1': JSON.stringify(settings),
      'likidy-warstack-web-optimization-v1': JSON.stringify({
        readinessSuggestionsEnabled: true,
        maxReadinessDelayMinutes: 60 }) } });
  await browser.flush();
  assert.match(browser.content(), /7-hour first stacking cooldown/);
  assert.equal(browser.store.has('likidy-warstack-web-adjustments-v1'), false);
  chooseRendered(browser, ' · Delayed readiness · ');
  const accepted = JSON.parse(browser.store.get(
    'likidy-warstack-web-adjustments-v1'));
  assert.equal(accepted.accepted[0].kind, 'readiness');
  assert.equal(accepted.accepted[0].toAt, warAt + 30 * 60000);
  const reloaded = browserFixture({ now, warAt,
    store: Object.fromEntries(browser.store) });
  await reloaded.flush();
  assert.match(reloaded.content(), /Ready for war by/);
  assert.match(reloaded.content(),
    /Training Xanax available now/);
});

test('reloading an armed mixed stack and observing the first dose consumes its allowance', async () => {
  const now = at('2026-11-25T20:00:00+01:00');
  const warAt = now + 31 * HOUR;
  const settings = { targetEnergy: 1000, offsetHours: 0,
    sleepEnabled: false, requireFinalCooldown: true,
    sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  const browser = browserFixture({ now, warAt,
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
      'likidy-warstack-web-settings-v1': JSON.stringify(settings) } });
  await browser.flush();
  assert.match(browser.content(), /Start stack tracking/);
  browser.click('start'); browser.click('confirm-pending');
  assert.ok(browser.store.has('likidy-warstack-web-tracker-v1'));
  const reloaded = browserFixture({ now, warAt,
    store: Object.fromEntries(browser.store) });
  await reloaded.flush();
  assert.match(reloaded.content(), /first stacking cooldown/);
  reloaded.setNow(now + 30000);
  reloaded.setApi({ energy: 250, cooldown: 7.5 * 3600, xanax: 1 });
  await reloaded.refresh();
  assert.match(reloaded.content(), /STACKING/);
  assert.doesNotMatch(reloaded.content(), /Train to 0 E before your first stacking Xanax/);
  reloaded.nodes.get('#lws-schedule').emit('click');
  assert.doesNotMatch(reloaded.content(), /Train to 0 E before taking this Xanax/);
  reloaded.nodes.get('#lws-overview').emit('click');
  assert.match(reloaded.content(), /With 8-hour cooldowns:.*Check your cooldown and plan after your next Xanax/);
  assert.doesNotMatch(reloaded.content(), /first stacking cooldown/);
});

test('mixed first stacking use is recognized automatically across refresh and reload', async () => {
  const now = at('2026-11-25T20:00:00+01:00');
  const warAt = now + 31 * HOUR;
  const settings = { targetEnergy: 1000, offsetHours: 0,
    sleepEnabled: false, requireFinalCooldown: true,
    sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  for (const [hours, arm, reload] of [
    [7, false, false], [6.5, false, true], [7.5, false, true],
    [6.5, true, false], [7.5, true, true]
  ]) {
    const initial = browserFixture({ now, warAt,
      store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
        'likidy-warstack-web-settings-v1': JSON.stringify(settings) } });
    await initial.flush();
    assert.match(initial.content(), /first stacking cooldown/);
    if (arm) { initial.click('start'); initial.click('confirm-pending'); }
    const afterDose = now + 30000;
    let browser = initial;
    if (reload) browser = browserFixture({ now: afterDose, warAt,
      energy: 250, cooldown: hours * 3600 - 30, xanax: 1,
      store: Object.fromEntries(initial.store) });
    else {
      browser.setNow(afterDose);
      browser.setApi({ energy: 250, cooldown: hours * 3600 - 30,
        xanax: 1 });
      await browser.refresh();
    }
    if (reload) await browser.flush();
    const tracked = JSON.parse(browser.store.get(
      'likidy-warstack-web-tracker-v1'));
    assert.equal(tracked.status, 'active');
    assert.equal(tracked.uses, 1);
    assert.match(browser.content(), /STACKING/);
    assert.doesNotMatch(browser.content(), /first stacking cooldown/);
    if (hours <= 7) assert.doesNotMatch(browser.content(),
      /Reassess after the next Xanax/);
    else assert.match(browser.content(),
      /Check your cooldown and plan after your next Xanax/);
  }
});

test('stored early alarm window keeps Overview and Schedule in sync after reload', async () => {
  const alarm = at('2026-11-25T06:00:00+01:00');
  const warAt = at('2026-11-25T23:00:00+01:00');
  const settings = { targetEnergy: 250, offsetHours: 0,
    sleepEnabled: true, requireFinalCooldown: true,
    sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  const identity = { kind: 'ranked', id: '42', at: warAt };
  const scope = { ...identity, key: JSON.stringify(identity),
    settingsKey: JSON.stringify([250, 0, true, true, '02:00', '08:00']),
    preferencesKey: JSON.stringify([true, 30, 120, true, 120]),
    timezone: 'Europe/Prague' };
  const accepted = { v: 1, scope, accepted: [{ kind: 'wake',
    key: '2026-11-25', field: 'wakeAt',
    originalAt: at('2026-11-25T08:00:00+01:00'),
    fromAt: at('2026-11-25T08:00:00+01:00'), toAt: alarm,
    minutesFromOriginal: 120, additionalMinutes: 120,
    acceptedAt: alarm - HOUR }], dismissed: [] };
  const store = { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
    'likidy-warstack-web-settings-v1': JSON.stringify(settings),
    'likidy-warstack-web-optimization-v1': JSON.stringify({
      maxEarlierWakeMinutes: 120 }),
    'likidy-warstack-web-adjustments-v1': JSON.stringify(accepted) };
  for (const [offset, cooldown, expected] of [
    [0, 0, '06:00'], [30000, 0, '06:00:30'],
    [4 * 60000, 0, '06:04'], [30000, 90, '06:02']
  ]) {
    const browser = browserFixture({ now: alarm + offset, warAt, cooldown,
      store });
    await browser.flush();
    assert.match(browser.content(), new RegExp(
      offset && !cooldown ? 'Training Xanax available now'
        : `Training Xanax (?:available now|at .*${expected})`));
    browser.nodes.get('#lws-schedule').emit('click');
    assert.match(browser.content(), new RegExp(expected));
    assert.doesNotMatch(browser.content(), /06:05-08:00/);
  }
  for (const offset of [5 * 60000, 6 * 60000]) {
    const browser = browserFixture({ now: alarm + offset, warAt, store });
    await browser.flush();
    assert.doesNotMatch(browser.content(), /Training Xanax available now/);
    browser.nodes.get('#lws-schedule').emit('click');
    assert.doesNotMatch(browser.content(), /<strong>Training Xanax<\/strong>/);
  }
});

test('a mixed training opportunity is not inferred as the first stacking dose', async () => {
  const now = at('2026-11-25T12:00:00+01:00');
  const warAt = now + 39 * HOUR;
  const settings = { targetEnergy: 1000, offsetHours: 0,
    sleepEnabled: false, requireFinalCooldown: true,
    sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  const first = browserFixture({ now, warAt,
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
      'likidy-warstack-web-settings-v1': JSON.stringify(settings) } });
  await first.flush();
  assert.match(first.content(), /Training Xanax available now/);
  const priorStore = Object.fromEntries(first.store);
  const afterDose = now + 30000;
  first.setNow(afterDose);
  first.setApi({ energy: 250, cooldown: 7 * 3600 - 30, xanax: 1 });
  await first.refresh();
  assert.equal(first.store.has('likidy-warstack-web-tracker-v1'), false);
  const reloaded = browserFixture({ now: afterDose, warAt,
    energy: 250, cooldown: 7 * 3600 - 30, xanax: 1,
    store: priorStore });
  await reloaded.flush();
  assert.equal(reloaded.store.has('likidy-warstack-web-tracker-v1'), false);
});

function stage5Browser(store = {}, now = at('2026-11-25T02:43:00+01:00'), options = {}) {
  return browserFixture({ now, energy: 50, cooldown: 6540,
    warAt: at('2026-11-26T21:00:00+01:00'), ...options, store: {
      'likidy-warstack-web-api-key-v1': '1234567890abcdef',
      'likidy-warstack-web-settings-v1': JSON.stringify({ targetEnergy: 1000,
        offsetHours: 1, sleepEnabled: true, requireFinalCooldown: true,
        sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' }),
      'likidy-warstack-web-optimization-v1': JSON.stringify({
        maxLaterBedtimeMinutes: 60, maxEarlierWakeMinutes: 120, maxReadinessDelayMinutes: 120 }),
      ...store } });
}
function chooseRendered(browser, label) {
  const cards = browser.content().split('<div class="lws-suggestion">');
  const card = cards.find(c => c.slice(0, c.indexOf('data-act="accept"')).includes(label));
  assert.ok(card, `Missing strategy: ${label}`);
  const index = Number(card.match(/data-act="accept" data-index="(\d+)"/)[1]);
  browser.click('accept', index);
}

test('December multi-day choices render conditional alarms and preserve combat time on selection', async () => {
  const now = at('2026-12-01T22:34:00+01:00');
  const warAt = at('2026-12-04T21:00:00+01:00');
  const browser = browserFixture({ now, warAt, energy: 30, cooldown: 353 * 60,
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
      'likidy-warstack-web-settings-v1': JSON.stringify({ targetEnergy: 1000,
        offsetHours: 0, sleepEnabled: true, requireFinalCooldown: true,
        sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' }),
      'likidy-warstack-web-optimization-v1': JSON.stringify({
        maxLaterBedtimeMinutes: 60, maxEarlierWakeMinutes: 120,
        maxReadinessDelayMinutes: 60 }) } });
  await browser.flush();
  assert.match(browser.content(), /Fri 4 Dec, 07:00 \(alarm\)/);
  assert.match(browser.content(), /Start fighting at Fri 4 Dec, 22:00/);
  assert.match(browser.content(), /With 8-hour cooldowns: Sat 5 Dec, 00:00/);
  assert.match(browser.content(), /With 8-hour cooldowns: Sat 5 Dec, 00:00 \([^<]*late; 2h beyond your maximum allowed delay\)\./);
  chooseRendered(browser, 'Extra training · Ready by war start · War-day alarm');
  const stored = JSON.parse(browser.store.get('likidy-warstack-web-adjustments-v1'));
  assert.equal(stored.strategy.trainingTarget, 4);
  assert.equal(stored.strategy.assumption, 'seven');
  assert.equal(stored.accepted.some(c => c.kind === 'readiness'), false);
  assert.match(browser.content(), /Check your cooldown and plan after your next Xanax/);
  assert.doesNotMatch(browser.content(), /Later readiness requires approval/);
});

test('December overdose offers a full-stack recovery and saves it only with consent', async () => {
  const warAt = at('2026-12-04T21:00:00+01:00');
  const morning = at('2026-12-02T07:13:00+01:00');
  const now = at('2026-12-02T15:06:00+01:00');
  const clearance = at('2026-12-03T14:55:06+01:00');
  const use = { id: 'morning-use', details: { id: 2290 }, timestamp: (morning - 10000) / 1000 };
  const overdose = { id: 'afternoon-od', details: { id: 2291 }, timestamp: (now - 175000) / 1000 };
  const key = 'likidy-warstack-web-adjustments-v1';
  const browser = browserFixture({ now: at('2026-12-01T22:34:00+01:00'), warAt,
    energy: 30, cooldown: 353 * 60,
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
      'likidy-warstack-web-settings-v1': JSON.stringify({ targetEnergy: 1000,
        offsetHours: 0, sleepEnabled: true, requireFinalCooldown: true,
        sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' }),
      'likidy-warstack-web-optimization-v1': JSON.stringify({
        maxLaterBedtimeMinutes: 60, maxEarlierWakeMinutes: 120,
        maxReadinessDelayMinutes: 60 }) } });
  const saved = () => JSON.parse(browser.store.get(key));
  await browser.flush();
  chooseRendered(browser, 'War-day alarm');
  assert.equal(saved().strategy.trainingTarget, 4);
  assert.equal(saved().strategy.assumption, 'seven');
  assert.equal(saved().strategy.observation.due, at('2026-12-02T08:00:00+01:00'));
  const initialStore = Object.fromEntries(browser.store);
  browser.setNow(morning);
  browser.setApi({ xanax: 1, energy: 280, cooldown: 7 * 3600, logs: [use] });
  await browser.refresh();
  assert.match(browser.content(), /Confirm training Xanax/);
  assert.doesNotMatch(browser.content(), /Xanax overdose confirmed/);
  assert.equal(saved().strategy.unclassifiedUses, 1);
  assert.equal(saved().strategy.trainingDone, 0);

  const postOverdose = { now, warAt, energy: 0, cooldown: (clearance - now) / 1000,
    xanax: 2, overdoses: 1, logs: [use, overdose] };
  browser.setNow(now);
  browser.setApi(postOverdose);
  await browser.refresh();
  assert.equal(saved().strategy.unclassifiedUses, 1);
  assert.equal(saved().strategy.recovering, undefined);
  assert.match(browser.content(), /Xanax overdose confirmed at Wed 2 Dec, 15:03:05/);
  assert.match(browser.content(), /Thu 3 Dec, 14:55:06/);
  assert.match(browser.content(), /With 7-hour cooldowns: 1000 E at Fri 4 Dec, 14:00, cooldown clear at Fri 4 Dec, 21:00/);
  assert.match(browser.content(), /With 8-hour cooldowns: Fri 4 Dec, 23:00 \(2h late; 1h beyond your maximum allowed delay\)\. 1000 E at Fri 4 Dec, 15:00, cooldown clear at readiness\./);
  const recoveryCard = browser.content().split('<div class="lws-suggestion"><strong>Full-stack recovery</strong>')[1].split('</div>')[0];
  assert.equal((recoveryCard.match(/With 8-hour cooldowns/g) ?? []).length, 1);
  assert.doesNotMatch(browser.content(), /Sun 6 Dec, 08:00/);
  assert.equal(saved().accepted.some(c => c.kind === 'readiness'), false);

  assert.doesNotMatch(browser.content(), /Select a recovery strategy in Overview to restore your schedule/);
  assert.match(browser.content(), /Full-stack recovery[\s\S]*Projected readiness:[\s\S]*Reliability/);
  assert.ok(browser.content().indexOf('Full-stack recovery') < browser.content().indexOf('Accepted adjustments'));
  browser.nodes.get('#lws-schedule').emit('click');
  assert.match(browser.content(), /Select a recovery strategy in Overview to restore your schedule/);
  browser.nodes.get('#lws-overview').emit('click');
  const before = browser.store.get(key);
  browser.sandbox.window.confirm = () => { throw Error('unexpected confirmation'); };
  chooseRendered(browser, 'Full-stack recovery');
  assert.match(browser.content(), /Selected strategy: Full-stack recovery/);
  assert.doesNotMatch(browser.content(), /Confirm training Xanax|Were the earlier successful/);
  assert.match(browser.content(), /<small class="lws-muted">Xanax overdose confirmed/);
  assert.equal(saved().strategy.unclassifiedUses, 1);
  assert.match(browser.content(), /Start stacking at Thu 3 Dec, 14:55:06/);
  assert.doesNotMatch(browser.content(), /without affecting your current plan/);
  assert.deepEqual(saved().accepted, JSON.parse(before).accepted);
  browser.click('strategy-undo');
  assert.equal(saved().strategy.recovering, undefined);
  assert.equal(saved().strategy.unclassifiedUses, 1);
  assert.deepEqual(saved().accepted, JSON.parse(before).accepted);
  assert.deepEqual(saved().strategy.overdose, JSON.parse(before).strategy.overdose);
  chooseRendered(browser, 'Full-stack recovery');

  const logAssisted = browserFixture({ ...postOverdose, store: Object.fromEntries(browser.store) });
  await logAssisted.flush();
  logAssisted.setNow(clearance);
  logAssisted.setApi({ energy: 50, cooldown: 0 });
  await logAssisted.refresh();
  logAssisted.setNow(clearance + 60000);
  logAssisted.setApi({ xanax: 3, energy: 250, cooldown: 25000,
    logs: [use, overdose, { id: 'recovery-stack', details: { id: 2290 },
      timestamp: (clearance + 30000) / 1000 }] });
  await logAssisted.refresh();
  const inferred = JSON.parse(logAssisted.store.get('likidy-warstack-web-tracker-v1'));
  assert.equal(inferred.status, 'active');
  assert.equal(inferred.uncertain, true);
  assert.equal(inferred.firstZeroObserved, false);

  const reload = browserFixture({ ...postOverdose, store: Object.fromEntries(browser.store) });
  await reload.flush();
  await reload.refresh();
  assert.equal(reload.store.get(key), browser.store.get(key));
  assert.equal(reload.writes.filter(written => written === key).length, 0);
  assert.match(reload.content(), /Selected strategy: Full-stack recovery/);
  assert.match(reload.content(), /With 8-hour cooldowns: Fri 4 Dec, 23:00/);
  assert.doesNotMatch(reload.content(), /<strong>Full-stack recovery<\/strong>/);
  reload.nodes.get('#lws-schedule').emit('click');
  assert.match(reload.content(), /class="lws-event observed overdose"[\s\S]*?Overdose logged/);
  assert.match(reload.content(), /Stacking Xanax #3<\/strong><\/div>\s*<div class="lws-event-when">07:00/);
  reload.setNow(clearance);
  reload.setApi({ cooldown: 0 });
  await reload.refresh();
  reload.setNow(clearance + 60000);
  reload.setApi({ xanax: 3, energy: 250, cooldown: 7 * 3600 - 30 });
  await reload.refresh();
  assert.equal(JSON.parse(reload.store.get('likidy-warstack-web-tracker-v1')).status, 'active');
  const afterFirstStack = JSON.parse(reload.store.get(key));
  assert.deepEqual(afterFirstStack.strategy.overdose, saved().strategy.overdose);
  assert.equal(afterFirstStack.strategy.unclassifiedUses, 1);
  assert.deepEqual(afterFirstStack.accepted, saved().accepted);

  const singleRefresh = browserFixture({ ...postOverdose, store: initialStore });
  await singleRefresh.flush();
  const reconciled = JSON.parse(singleRefresh.store.get(key));
  assert.equal(reconciled.strategy.unclassifiedUses, 1);
  assert.equal(reconciled.strategy.trainingDone, 0);
  assert.match(singleRefresh.content(), /Full-stack recovery/);

  singleRefresh.click('undo', 0);
  assert.match(singleRefresh.content(), /Start fighting at Fri 4 Dec, 22:00/);
  singleRefresh.sandbox.window.confirm = () => { throw Error('unexpected confirmation'); };
  chooseRendered(singleRefresh, 'Full-stack recovery');
  const agreed = JSON.parse(singleRefresh.store.get(key)).accepted[0];
  assert.equal(agreed.kind, 'readiness');
  assert.equal(agreed.toAt, warAt + HOUR);

  const withAgreement = JSON.parse(before);
  withAgreement.accepted.push({ ...agreed, acceptedAt: morning });
  const existingConsent = browserFixture({ ...postOverdose, store: {
    ...initialStore, [key]: JSON.stringify(withAgreement) } });
  await existingConsent.flush();
  chooseRendered(existingConsent, 'Full-stack recovery');
  assert.deepEqual(JSON.parse(existingConsent.store.get(key)).accepted, withAgreement.accepted);
});

test('fixture A runtime uses the selected plan across tabs, reload and temporary API failure', async () => {
  const browser = stage5Browser();
  await browser.flush();
  chooseRendered(browser, 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.');
  assert.match(browser.content(), /Training Xanax at Wed 25 Nov, 07:00/);
  assert.match(browser.content(), /<details data-alternatives><summary>Alternative strategies \(\d+\)<\/summary>/);
  assert.match(browser.content(), /Selected strategy: Assumes a 7-hour first stacking cooldown/);
  assert.equal((browser.content().match(/Train to 0 E before your first stacking Xanax\./g) ?? []).length, 1);
  assert.match(browser.content(), /<div class="lws-accepted"><span>[^<]+ alarm/);
  assert.match(browser.content(), /Assumes a 7-hour first stacking cooldown[^<]*<br>With 8-hour cooldowns:/);
  browser.nodes.get('details[data-alternatives]').open = true;
  await browser.refresh();
  assert.match(browser.content(), /<details data-alternatives open>/);
  browser.nodes.get('details[data-alternatives]').open = false;
  await browser.refresh();
  assert.match(browser.content(), /<details data-alternatives>/);
  assert.doesNotMatch(browser.content(), /No longer needed for the selected plan/);
  browser.nodes.get('#lws-schedule').emit('click');
  assert.match(browser.content(), /Training Xanax[\s\S]*07:00/);
  assert.match(browser.content(), /Stacking Xanax #1[\s\S]*15:00/);
  assert.match(browser.content(), /Train to 0 E before taking this Xanax\./);
  assert.match(browser.content(), /Drug cooldown clear/);
  assert.doesNotMatch(browser.content(), /Later readiness requires approval/);
  assert.doesNotMatch(browser.content(), /Stacking Xanax \(shorter cooldown only\)/);
  const saved = Object.fromEntries(browser.store);
  const reload = stage5Browser(saved);
  await reload.flush();
  assert.match(reload.content(), /Training Xanax at Wed 25 Nov, 07:00/);
  reload.failWar(true);
  await reload.refresh();
  assert.equal(JSON.parse(reload.store.get('likidy-warstack-web-adjustments-v1')).strategy.assumption,
    'mixed_first_stack');
  reload.failWar(false);
  await reload.refresh();
  assert.match(reload.content(), /Training Xanax at Wed 25 Nov, 07:00/);
});

test('removing a mixed strategy adjustment is reversible; X only hides it', async () => {
  const browser = stage5Browser();
  await browser.flush();
  chooseRendered(browser, 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.');
  const saved = browser.store.get('likidy-warstack-web-adjustments-v1');
  browser.click('hide-adjustment', 0);
  browser.click('hide-adjustment', 1);
  assert.equal(browser.store.get('likidy-warstack-web-adjustments-v1'), saved);
  assert.equal((browser.content().match(/Accepted adjustments/g) ?? []).length, 1);
  assert.match(browser.content(), /Accepted adjustments \(2\)/);
  assert.match(browser.content(), /title="Hide adjustment"/);
  const prompts = [];
  browser.sandbox.window.confirm = message => { prompts.push(message); return false; };
  browser.click('undo', 0);
  assert.equal(prompts.length, 0);
  const state = JSON.parse(browser.store.get('likidy-warstack-web-adjustments-v1'));
  assert.equal(state.accepted.length, 1);
  assert.equal(state.accepted[0].key, '2026-11-26');
  assert.match(browser.content(), /Planned training no longer fits/);
  assert.match(browser.content(), /Undo removal/);
  browser.nodes.get('#lws-schedule').emit('click');
  browser.nodes.get('#lws-overview').emit('click');
  await browser.refresh();
  assert.match(browser.content(), /Undo removal/);
  browser.click('adjustment-restore');
  assert.deepEqual(JSON.parse(browser.store.get('likidy-warstack-web-adjustments-v1')).accepted,
    JSON.parse(saved).accepted);
  assert.doesNotMatch(browser.content(), /Undo removal/);
});

test('confirmation rendering keeps adjustment indices aligned when an alarm expires', async () => {
  const browser = stage5Browser();
  await browser.flush();
  chooseRendered(browser, 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.');
  const key = 'likidy-warstack-web-adjustments-v1';
  browser.setNow(at('2026-11-25T07:59:30+01:00'));
  browser.setApi({ energy: 250, cooldown: 3600 });
  await browser.refresh();
  const before = JSON.parse(browser.store.get(key));
  assert.deepEqual(before.accepted.map(c => c.key), ['2026-11-25', '2026-11-26']);
  const writes = browser.writes.length;
  browser.setNow(at('2026-11-25T08:00:00+01:00'));
  browser.click('adopt');
  assert.equal(browser.writes.length, writes);
  assert.match(browser.content(), /Wed 25 Nov, 07:00 alarm[\s\S]*data-index="0"/);
  assert.match(browser.content(), /Thu 26 Nov, 06:00 alarm[\s\S]*data-index="1"/);
  browser.click('cancel-pending');
  assert.equal(browser.writes.length, writes);
  assert.match(browser.content(), /Wed 25 Nov, 07:00 alarm[\s\S]*data-index="0"/);
  assert.match(browser.content(), /Thu 26 Nov, 06:00 alarm[\s\S]*data-index="1"/);
  browser.click('undo', 1);
  assert.equal(JSON.parse(browser.store.get(key)).accepted.length, 0);
  assert.match(browser.content(), /Removed alarm at Thu 26 Nov, 06:00/);
});

test('restoring an adjustment updates strategy observation without a new API snapshot', async () => {
  const loggedAt = at('2026-11-25T01:00:00+01:00');
  const browser = stage5Browser({}, undefined, { inspectPlan: true,
    logs: [{ id: 'earlier-use', details: { id: 2290 }, timestamp: loggedAt / 1000 }] });
  await browser.flush();
  chooseRendered(browser, 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.');
  const key = 'likidy-warstack-web-adjustments-v1';
  const before = JSON.parse(browser.store.get(key));
  browser.click('undo', 0);
  const removed = JSON.parse(browser.store.get(key));
  assert.notDeepEqual(removed.strategy.observation, before.strategy.observation);
  browser.click('adjustment-restore');
  const restored = JSON.parse(browser.store.get(key));
  assert.deepEqual(restored.strategy.observation, before.strategy.observation);
  assert.equal(restored.strategy.trainingDone, before.strategy.trainingDone);
  assert.equal(before.strategy.observation.latestUseAt, loggedAt);
  assert.equal(restored.strategy.observation.latestUseAt, before.strategy.observation.latestUseAt);
  assert.equal(browser.sandbox.window.inspectObservedPlan().plan.next.kind, before.strategy.observation.kind);
  assert.equal(browser.sandbox.window.inspectObservedPlan().plan.next.at, before.strategy.observation.due);
});

test('restoring an adjustment clears an obsolete inference plan when the strategy remains infeasible', async () => {
  const browser = stage5Browser({}, undefined, { inspectPlan: true });
  await browser.flush();
  chooseRendered(browser, 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.');
  const priorPlan = browser.sandbox.window.inspectObservedPlan();
  assert.ok(priorPlan);
  browser.failStorage(true);
  browser.click('undo', 0);
  assert.deepEqual(browser.sandbox.window.inspectObservedPlan(), priorPlan);
  browser.failStorage(false);
  browser.click('undo', 0);
  assert.equal(browser.sandbox.window.inspectObservedPlan(), null);
  browser.click('undo', 0);
  browser.click('adjustment-restore');
  assert.equal(browser.sandbox.window.inspectObservedPlan(), null);
});

test('reversal rows describe past actions and X does not change saved data', async () => {
  for (const kind of ['removal', 'dismissal']) {
    const browser = stage5Browser();
    await browser.flush();
    if (kind === 'removal') {
      chooseRendered(browser, 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.');
      browser.click('undo', 0);
      assert.match(browser.content(), /Removed alarm at/);
    } else {
      browser.click('dismiss', 0);
      assert.match(browser.content(), /Dismissed suggestion: [^<]+cooldown/);
    }
    const row = browser.content().match(/<div class="lws-accepted"><span>(?:Removed |Dismissed suggestion:)[\s\S]*?<\/div>/)?.[0];
    assert.ok(row);
    assert.doesNotMatch(row, /Take Xanax at|Stay up until|Start fighting at|Projected readiness|no longer fits/);
    assert.match(row, /data-act="adjustment-undo-dismiss"[^>]*>X/);
    const saved = browser.store.get('likidy-warstack-web-adjustments-v1');
    const writes = browser.writes.length;
    browser.click('adjustment-undo-dismiss');
    assert.equal(browser.store.get('likidy-warstack-web-adjustments-v1'), saved);
    assert.equal(browser.writes.length, writes);
    browser.nodes.get('#lws-schedule').emit('click');
    browser.nodes.get('#lws-overview').emit('click');
    assert.doesNotMatch(browser.content(), /Undo removal|Undo dismissal/);
  }
});

test('dismissal can be undone after refresh without restoring a stale suggestion', async () => {
  const browser = stage5Browser();
  await browser.flush();
  const key = 'likidy-warstack-web-adjustments-v1';
  browser.click('dismiss', 0);
  const dismissed = JSON.parse(browser.store.get(key));
  assert.equal(dismissed.dismissed.length, 1);
  assert.match(browser.content(), /Undo dismissal/);
  browser.nodes.get('#lws-schedule').emit('click');
  await browser.refresh();
  browser.nodes.get('#lws-overview').emit('click');
  browser.failStorage(true);
  browser.click('adjustment-restore');
  assert.equal(browser.store.get(key), JSON.stringify(dismissed));
  assert.match(browser.content(), /Could not restore this change/);
  assert.match(browser.content(), /Undo dismissal/);
  browser.failStorage(false);
  browser.click('adjustment-restore');
  assert.equal(JSON.parse(browser.store.get(key)).dismissed.length, 0);
  assert.doesNotMatch(browser.content(), /Undo dismissal/);
});

test('expired removal cannot be restored and retains the retry action', async () => {
  const browser = stage5Browser();
  await browser.flush();
  chooseRendered(browser, 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.');
  const key = 'likidy-warstack-web-adjustments-v1';
  browser.click('undo', 0);
  const state = JSON.parse(browser.store.get(key));
  browser.setNow(at('2026-11-25T09:00:00+01:00'));
  await browser.refresh();
  browser.click('adjustment-restore');
  assert.match(browser.content(), /expired or no longer fits/);
  assert.match(browser.content(), /Undo removal/);
  assert.equal(JSON.parse(browser.store.get(key)).accepted.length, state.accepted.length);
});

test('removal and restoration retain the current plan on storage failure', async () => {
  const browser = stage5Browser();
  await browser.flush();
  chooseRendered(browser, 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.');
  const key = 'likidy-warstack-web-adjustments-v1';
  const before = browser.store.get(key);
  browser.failStorage(true);
  browser.click('undo', 0);
  assert.equal(browser.store.get(key), before);
  assert.doesNotMatch(browser.content(), /Undo removal/);
  browser.failStorage(false);
  browser.click('undo', 0);
  const removed = JSON.parse(browser.store.get(key));
  browser.failStorage(true);
  browser.click('adjustment-restore');
  assert.deepEqual(JSON.parse(browser.store.get(key)), removed);
  assert.match(browser.content(), /Could not restore this change/);
  assert.match(browser.content(), /Undo removal/);
  browser.failStorage(false);
  browser.click('adjustment-restore');
  assert.deepEqual(JSON.parse(browser.store.get(key)).accepted, JSON.parse(before).accepted);
});

test('new decisions invalidate prior strategy and adjustment undo actions', async () => {
  const browser = stage5Browser();
  await browser.flush();
  chooseRendered(browser, 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.');
  assert.match(browser.content(), /Undo selection/);
  browser.click('undo', 0);
  assert.doesNotMatch(browser.content(), /Undo selection/);
  assert.match(browser.content(), /Undo removal/);
  browser.click('undo', 0);
  assert.equal((browser.content().match(/Undo removal/g) ?? []).length, 1);
  browser.click('adjustment-restore');
  assert.equal(JSON.parse(browser.store.get('likidy-warstack-web-adjustments-v1')).accepted.length, 1);
});

test('dismissing a later suggestion invalidates strategy selection undo', async () => {
  const browser = stage5Browser();
  await browser.flush();
  chooseRendered(browser, 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.');
  assert.match(browser.content(), /Undo selection/);
  browser.click('dismiss', 0);
  assert.match(browser.content(), /Undo dismissal/);
  assert.doesNotMatch(browser.content(), /Undo selection/);
});

test('alternative strategy dismissal stays in its dropdown through the last suggestion', async () => {
  const browser = stage5Browser();
  await browser.flush();
  chooseRendered(browser, 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.');
  browser.nodes.get('details[data-alternatives]').open = true;
  for (let i = 0; i < 20; i++) {
    const section = browser.content().match(/<details data-alternatives(?: open)?><summary>Alternative strategies \((\d+)\)<\/summary>([\s\S]*?)<\/details>/);
    assert.ok(section);
    const count = Number(section[1]);
    assert.equal((section[2].match(/data-act="dismiss"/g) ?? []).length, count);
    if (count === 0) break;
    browser.click('dismiss', 0);
    assert.match(browser.content(), /<details data-alternatives open><summary>Alternative strategies \(\d+\)<\/summary>[\s\S]*Undo dismissal[\s\S]*<\/details>/);
  }
  assert.match(browser.content(), /<details data-alternatives open><summary>Alternative strategies \(0\)<\/summary>[\s\S]*Undo dismissal[\s\S]*<\/details>/);
  assert.ok(browser.content().indexOf('Accepted adjustments') < browser.content().indexOf('Undo dismissal'));
  browser.nodes.get('#lws-schedule').emit('click');
  browser.nodes.get('#lws-overview').emit('click');
  assert.match(browser.content(), /<details data-alternatives open><summary>Alternative strategies \(0\)/);
  browser.click('adjustment-restore');
  assert.match(browser.content(), /Alternative strategies \([1-9]\d*\)/);
  assert.doesNotMatch(browser.content(), /Undo dismissal/);
});

test('other adjustment dismissal remains in its dropdown', async () => {
  const browser = stage5Browser();
  await browser.flush();
  assert.match(browser.content(), /<details data-other/);
  browser.nodes.get('details[data-other]').open = true;
  browser.click('dismiss', 1);
  assert.match(browser.content(), /<details data-other open><summary>Other adjustment options<\/summary>[\s\S]*Undo dismissal[\s\S]*<\/details>/);
});

test('reversal is local to the session and invalidated by a different war', async () => {
  const browser = stage5Browser();
  await browser.flush();
  chooseRendered(browser, 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.');
  browser.click('undo', 0);
  const reload = stage5Browser(Object.fromEntries(browser.store));
  await reload.flush();
  assert.doesNotMatch(reload.content(), /Undo removal/);
  browser.setWar(99, at('2026-11-26T21:00:00+01:00'));
  await browser.refresh();
  assert.doesNotMatch(browser.content(), /Undo removal/);
});

test('conditional strategy selection discloses fallback, adds no combat commitment, and switches atomically', async () => {
  const browser = stage5Browser();
  await browser.flush();
  assert.match(browser.content(), /With 8-hour cooldowns: Fri 27 Nov, 00:00/);
  chooseRendered(browser, 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.');
  const prompts = [];
  browser.sandbox.window.confirm = message => { prompts.push(message); return true; };
  assert.match(browser.content(), /Training Xanax: Unchanged/);
  chooseRendered(browser, 'Assumes 7-hour cooldowns.');
  assert.equal(prompts.length, 0);
  const state = JSON.parse(browser.store.get('likidy-warstack-web-adjustments-v1'));
  assert.equal(state.accepted.length, 0);
  assert.equal(state.strategy.assumption, 'seven');
  assert.match(browser.content(), /Training Xanax at Wed 25 Nov, 08:00/);
  assert.match(browser.content(), /Thu 26 Nov, 22:00/);
  assert.match(browser.content(), /Check your cooldown and plan after your next Xanax/);
  assert.doesNotMatch(browser.content(), /Later readiness requires approval/);
});

test('successful feedback expires while storage errors remain actionable', async () => {
  const browser = stage5Browser();
  await browser.flush();
  chooseRendered(browser, 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.');
  assert.match(browser.content(), /Undo selection/);
  browser.setNow(at('2026-11-25T02:43:06+01:00'));
  browser.nodes.get('#lws-schedule').emit('click');
  assert.doesNotMatch(browser.content(), /Undo selection/);
  browser.nodes.get('#lws-overview').emit('click');
  assert.match(browser.content(), /<div class="lws-accepted"><span>Selected strategy:[^<]*<\/span><button type="button" data-act="strategy-undo">Undo selection/);
  browser.failStorage(true);
  browser.click('undo', 0);
  assert.match(browser.content(), /Couldn&#39;t save your changes/);
  browser.setNow(at('2026-11-25T02:43:20+01:00'));
  browser.nodes.get('#lws-schedule').emit('click');
  assert.match(browser.content(), /Couldn&#39;t save your changes/);
});

test('changing the API account key clears selected intent with the existing account data boundary', async () => {
  const browser = stage5Browser();
  await browser.flush();
  chooseRendered(browser, 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.');
  browser.nodes.get('#lws-api-key').value = 'fedcba0987654321';
  browser.nodes.get('#lws-key-save').emit('click');
  browser.sectionClick('#lws-key-confirmation', 'confirm-pending');
  await browser.flush();
  assert.equal(browser.store.has('likidy-warstack-web-adjustments-v1'), false);
  assert.doesNotMatch(browser.content(), /data-act="strategy-undo"/);
});

test('selected mixed strategy tracks training then recognizes its first stack automatically', async () => {
  const browser = stage5Browser();
  await browser.flush();
  chooseRendered(browser, 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.');
  browser.setNow(at('2026-11-25T07:00:00+01:00'));
  browser.setApi({ energy: 0, cooldown: 0 });
  await browser.refresh();
  browser.setNow(at('2026-11-25T07:00:30+01:00'));
  browser.setApi({ energy: 250, cooldown: 8 * 3600, xanax: 1 });
  await browser.refresh();
  assert.equal(JSON.parse(browser.store.get('likidy-warstack-web-adjustments-v1')).strategy.trainingDone, 1);
  assert.equal(browser.store.has('likidy-warstack-web-tracker-v1'), false);
  browser.setNow(at('2026-11-25T15:00:30+01:00'));
  browser.setApi({ energy: 0, cooldown: 0 });
  await browser.refresh();
  browser.setNow(at('2026-11-25T15:01:00+01:00'));
  browser.setApi({ energy: 250, cooldown: 7 * 3600, xanax: 2 });
  await browser.refresh();
  assert.equal(JSON.parse(browser.store.get('likidy-warstack-web-adjustments-v1')).strategy.firstStackConsumed, true);
  assert.match(browser.content(), /Resume normal training/);
  assert.doesNotMatch(browser.content(), /first stacking cooldown is seven hours: Training/);
});

test('review runtime: active recovery closes training phase without fabricating completion', async () => {
  const browser = stage5Browser();
  await browser.flush();
  chooseRendered(browser, 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.');
  const now = at('2026-11-25T15:30:00+01:00');
  browser.setNow(now);
  browser.setApi({ energy: 250, cooldown: 28800 });
  await browser.refresh();
  browser.click('adopt'); browser.click('confirm-pending');
  assert.match(browser.content(), /Training doses used: 0 \/ 1; training ended/);
  assert.doesNotMatch(browser.content(), /Training doses remaining/);
  assert.doesNotMatch(browser.content(), /before another training dose/);
  assert.match(browser.content(), /Start fighting at Fri 27 Nov, 00:00/);
  const key = 'likidy-warstack-web-adjustments-v1';
  const prior = JSON.parse(browser.store.get(key));
  assert.equal(prior.strategy.trainingDone, 0);
  assert.equal(prior.strategy.firstStackConsumed, true);
  assert.equal(prior.accepted.some(c => c.kind === 'readiness'), false);
  browser.sandbox.window.confirm = () => { throw Error('unexpected confirmation'); };
  chooseRendered(browser, 'Delayed readiness');
  const accepted = JSON.parse(browser.store.get(key));
  assert.equal(accepted.accepted.find(c => c.kind === 'readiness').toAt,
    at('2026-11-27T00:00:00+01:00'));
  assert.equal(accepted.strategy.trainingTarget, 1);
  assert.equal(accepted.strategy.trainingDone, 0);
  const reloaded = browserFixture({ now, energy: 250, cooldown: 28800,
    warAt: at('2026-11-26T21:00:00+01:00'), store: Object.fromEntries(browser.store) });
  await reloaded.flush();
  assert.match(reloaded.content(), /Training doses used: 0 \/ 1; training ended/);
  assert.match(reloaded.content(), /Fri 27 Nov, 00:00/);
});

test('review runtime: unexpected use retains classification through reload and confirmation is idempotent', async () => {
  const browser = stage5Browser();
  await browser.flush();
  chooseRendered(browser, 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.');
  browser.click('undo', 0);
  browser.setNow(at('2026-11-25T07:59:00+01:00'));
  browser.setApi({ energy: 50, cooldown: 0 });
  await browser.refresh();
  const now = at('2026-11-25T08:01:00+01:00');
  const logs = [{ id: 'review-use', details: { id: 2290 },
    timestamp: at('2026-11-25T08:00:00+01:00') / 1000 }];
  browser.setNow(now);
  browser.setApi({ energy: 10, cooldown: 25200, xanax: 1, logs });
  await browser.refresh();
  assert.match(browser.content(), /Confirm training Xanax/);
  assert.equal(browser.store.has('likidy-warstack-web-tracker-v1'), false);
  const key = 'likidy-warstack-web-adjustments-v1';
  assert.equal(JSON.parse(browser.store.get(key)).strategy.trainingDone, 0);
  const reload = browserFixture({ now, energy: 10, cooldown: 25200, xanax: 1, logs,
    warAt: at('2026-11-26T21:00:00+01:00'), store: Object.fromEntries(browser.store) });
  await reload.flush();
  assert.match(reload.content(), /Confirm training Xanax/);
  reload.sandbox.window.confirm = () => { throw Error('training confirmation must be direct'); };
  reload.failStorage(true);
  reload.click('confirm-training');
  assert.equal(JSON.parse(reload.store.get(key)).strategy.trainingDone, 0);
  assert.match(reload.content(), /Couldn&#39;t save your changes/);
  reload.failStorage(false);
  reload.click('confirm-training');
  assert.equal(JSON.parse(reload.store.get(key)).strategy.trainingDone, 1);
  assert.doesNotMatch(reload.content(), /Confirm training Xanax/);
  await reload.refresh();
  assert.equal(JSON.parse(reload.store.get(key)).strategy.trainingDone, 1);
  assert.match(reload.content(), /Training doses remaining: 0/);
  assert.doesNotMatch(reload.content(), /Training Xanax available now/);
});

test('review runtime: recovery projection is visible but cannot authorize tracking', async () => {
  const browser = stage5Browser();
  await browser.flush();
  chooseRendered(browser, 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.');
  const now = at('2026-11-25T18:00:00+01:00');
  browser.setNow(now);
  browser.setApi({ energy: 0, cooldown: 0 });
  await browser.refresh();
  assert.match(browser.content(), /Planned training no longer fits/);
  assert.match(browser.content(), /Review your options before taking another Xanax/);
  assert.match(browser.content(), /Possible recovery plan \(not selected\)/);
  assert.doesNotMatch(browser.content(), /data-act="start"/);
  browser.click('start'); browser.click('confirm-pending');
  assert.match(browser.content(), /not time to start stacking yet/);
  assert.equal(browser.store.has('likidy-warstack-web-tracker-v1'), false);
  browser.nodes.get('#lws-schedule').emit('click');
  assert.match(browser.content(), /Stacking Xanax/);
  browser.setNow(now + 30000);
  browser.setApi({ energy: 250, cooldown: 25200, xanax: 1 });
  await browser.refresh();
  assert.equal(browser.store.has('likidy-warstack-web-tracker-v1'), false,
    'automatic recognition must not use an unauthorized recovery projection');
  const stored = JSON.parse(browser.store.get('likidy-warstack-web-adjustments-v1'));
  assert.equal(stored.strategy.trainingDone, 0);
  assert.equal(stored.strategy.uncertainTraining, true);
});

test('review runtime: early logged use with spent energy is recognized', async () => {
  const browser = stage5Browser();
  await browser.flush();
  chooseRendered(browser, 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.');
  browser.setNow(at('2026-11-25T06:59:00+01:00'));
  browser.setApi({ energy: 50, cooldown: 0 });
  await browser.refresh();
  browser.setNow(at('2026-11-25T07:00:30+01:00'));
  browser.setApi({ energy: 10, cooldown: 25200, xanax: 1,
    logs: [{ id: 'early-use', details: { id: 2290 },
      timestamp: at('2026-11-25T06:59:30+01:00') / 1000 }] });
  await browser.refresh();
  assert.doesNotMatch(browser.content(), /Confirm training Xanax/);
  assert.equal(JSON.parse(browser.store.get('likidy-warstack-web-adjustments-v1')).strategy.trainingDone, 1);
});


test('adjustment cards use consistent headers, content order and reliability wording', async () => {
  const browser = stage5Browser();
  await browser.flush();
  const cards = browser.content().split('<div class="lws-suggestion">').slice(1)
    .map(card => card.slice(0, card.indexOf('</button></div></div>')))
    .filter(card => card.includes('data-act="accept"'));
  assert.ok(cards.length >= 3);
  assert.ok(cards.some(card => card.startsWith(
    '<strong>Extra training · Delayed readiness · Normal sleep</strong>')));
  assert.ok(cards.some(card => card.startsWith(
    '<strong>Extra training · Delayed readiness · Multiple alarms</strong>')), cards.map(card => card.split('</strong>')[0]).join('\n'));
  for (const card of cards) {
    assert.match(card, /^<strong>[^<]+ · (Ready by war start|Delayed readiness) · [^<]+<\/strong><small>[^<]+<\/small><small>Projected readiness: [^<]+<\/small>/);
    const readiness = card.indexOf('Projected readiness:');
    assert.match(card, /<small><b>Reliability<\/b><\/small>/);
    assert.doesNotMatch(card, /Complete your stack with 8-hour cooldowns/);
    const reliability = card.search(/(?:Fits with 8-hour cooldowns|Assumes 7-hour cooldowns|Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise)\./);
    assert.ok(reliability > readiness);
    const changes = [...card.matchAll(/<div>(?:Stay up until|Take Xanax at|Start fighting at|Move readiness to)/g)];
    if (changes.length) assert.ok(card.indexOf('<b>Required changes</b>') > readiness);
    for (const change of changes) {
      assert.ok(change.index > readiness && change.index < reliability);
    }
    const decision = card.search(/Decide (?:now|by)/);
    if (decision !== -1) assert.ok(decision > reliability);
    assert.ok(card.indexOf('data-act="accept"') > reliability);
    assert.match(card, /Select strategy<\/button><button type="button" data-act="dismiss"/);
    assert.doesNotMatch(card, /Preferred readiness:|Training Xanax at|All changes are needed|\+\d+ E/);
    if (card.includes('Assumes 7-hour cooldowns.')) {
      assert.doesNotMatch(card, /beyond your maximum allowed delay/);
      assert.match(card, /Assumes 7-hour cooldowns\.<\/small><small>With 8-hour cooldowns: Fri 27 Nov, 00:00 \(2h late\)\./);
    }
  }
});


test('strategy undo restores the prior selection in one write and survives refresh and tabs', async () => {
  const browser = stage5Browser();
  await browser.flush();
  const key = 'likidy-warstack-web-adjustments-v1';
  chooseRendered(browser, 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.');
  const before = JSON.parse(browser.store.get(key));
  chooseRendered(browser, 'Assumes 7-hour cooldowns.');
  await browser.refresh();
  browser.nodes.get('#lws-schedule').emit('click');
  assert.doesNotMatch(browser.content(), /Undo selection/);
  browser.nodes.get('#lws-overview').emit('click');
  assert.match(browser.content(), /Selected strategy:[\s\S]*data-act="strategy-undo">Undo selection/);
  const count = browser.writes.filter(k => k === key).length;
  browser.click('strategy-undo');
  const restored = JSON.parse(browser.store.get(key));
  assert.deepEqual(restored.accepted, before.accepted);
  assert.equal(restored.strategy.assumption, before.strategy.assumption);
  assert.equal(browser.writes.filter(k => k === key).length, count + 1);
  assert.doesNotMatch(browser.content(), /Undo selection/);
});

test('strategy undo remains available after storage failure and preserves uncertainty', async () => {
  const browser = stage5Browser();
  await browser.flush();
  chooseRendered(browser, 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.');
  chooseRendered(browser, 'Assumes 7-hour cooldowns.');
  const key = 'likidy-warstack-web-adjustments-v1';
  const selected = browser.store.get(key);
  browser.failStorage(true);
  browser.click('strategy-undo');
  assert.equal(browser.store.get(key), selected);
  assert.match(browser.content(), /Could not restore the previous strategy/);
  assert.match(browser.content(), /Undo selection/);
  browser.failStorage(false);
  browser.setNow(at('2026-11-25T02:44:00+01:00'));
  browser.setApi({ xanax: 1, energy: 250, cooldown: 25200 });
  await browser.refresh();
  const observed = browser.store.get(key);
  browser.click('strategy-undo');
  const restored = JSON.parse(browser.store.get(key));
  assert.equal(restored.strategy.uncertainTraining, true);
  assert.equal(restored.strategy.unclassifiedUses, 1);
  assert.notEqual(browser.store.get(key), observed);
});

test('strategy undo is invalidated on war change', async () => {
  const browser = stage5Browser();
  await browser.flush();
  chooseRendered(browser, 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.');
  browser.setWar(77, at('2026-11-28T21:00:00+01:00'));
  await browser.refresh();
  assert.doesNotMatch(browser.content(), /data-act="strategy-undo"/);
});


test('expired prior adjustments cannot be restored', async () => {
  const browser = stage5Browser();
  await browser.flush();
  chooseRendered(browser, 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.');
  chooseRendered(browser, 'Assumes 7-hour cooldowns.');
  browser.setNow(at('2026-11-26T09:00:00+01:00'));
  browser.setApi({ cooldown: 0 });
  await browser.refresh();
  const key = 'likidy-warstack-web-adjustments-v1';
  const before = browser.store.get(key);
  browser.click('strategy-undo');
  assert.match(browser.content(), /cannot be restored/);
  assert.equal(browser.store.get(key), before);
});

test('stale selection leaves existing strategy undo intact', async () => {
  const browser = stage5Browser();
  await browser.flush();
  chooseRendered(browser, 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.');
  const key = 'likidy-warstack-web-adjustments-v1';
  const prior = browser.store.get(key);
  browser.setNow(at('2026-11-25T05:30:00+01:00'));
  browser.click('accept', 0);
  assert.equal(browser.store.get(key), prior);
  assert.match(browser.content(), /Undo selection/);
});


test('dismissing strategy undo does not change the selected plan', async () => {
  const browser = stage5Browser();
  await browser.flush();
  chooseRendered(browser, 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.');
  const key = 'likidy-warstack-web-adjustments-v1';
  const selected = browser.store.get(key);
  browser.click('strategy-undo-dismiss');
  assert.equal(browser.store.get(key), selected);
  assert.doesNotMatch(browser.content(), /data-act="strategy-undo"/);
});


test('strategy undo retains confirmed training progress', async () => {
  const browser = stage5Browser();
  await browser.flush();
  chooseRendered(browser, 'Assumes 7-hour cooldowns.');
  chooseRendered(browser, 'Normal sleep');
  browser.setNow(at('2026-11-25T08:00:00+01:00'));
  browser.setApi({ energy: 0, cooldown: 0 });
  await browser.refresh();
  browser.setNow(at('2026-11-25T08:00:30+01:00'));
  browser.setApi({ energy: 250, cooldown: 25200, xanax: 1 });
  await browser.refresh();
  const key = 'likidy-warstack-web-adjustments-v1';
  assert.equal(JSON.parse(browser.store.get(key)).strategy.trainingDone, 1);
  browser.click('strategy-undo');
  assert.match(browser.content(), /Previous strategy restored/);
  assert.equal(JSON.parse(browser.store.get(key)).strategy.trainingDone, 1);
});


test('strategy undo preserves a confirmed overdose after selection', async () => {
  const browser = stage5Browser();
  await browser.flush();
  chooseRendered(browser, 'Assumes 7-hour cooldowns.');
  chooseRendered(browser, 'Normal sleep');
  const now = at('2026-11-25T02:44:00+01:00');
  browser.setNow(now);
  browser.setApi({ xanax: 1, overdoses: 1, energy: 0, cooldown: 25200,
    logs: [{ id: 'od-undo', details: { id: 2291 }, timestamp: now / 1000 }] });
  await browser.refresh();
  const key = 'likidy-warstack-web-adjustments-v1';
  const overdose = JSON.parse(browser.store.get(key)).strategy.overdose;
  assert.ok(overdose);
  browser.click('strategy-undo');
  assert.match(browser.content(), /Previous strategy restored/);
  assert.deepEqual(JSON.parse(browser.store.get(key)).strategy.overdose, overdose);
});

test('strategy undo retains first-stack consumption and tracker history', async () => {
  const browser = stage5Browser();
  await browser.flush();
  chooseRendered(browser, 'Assumes 7-hour cooldowns.');
  chooseRendered(browser, 'Normal sleep');
  browser.setNow(at('2026-11-25T02:44:00+01:00'));
  browser.setApi({ energy: 250, cooldown: 25200, xanax: 1 });
  await browser.refresh();
  browser.click('adopt'); browser.click('confirm-pending');
  const trackerKey = 'likidy-warstack-web-tracker-v1';
  const tracker = browser.store.get(trackerKey);
  assert.ok(tracker);
  browser.click('strategy-undo');
  assert.match(browser.content(), /Previous strategy restored/);
  const state = JSON.parse(browser.store.get('likidy-warstack-web-adjustments-v1'));
  assert.equal(state.strategy.firstStackConsumed, true);
  assert.equal(browser.store.get(trackerKey), tracker);
});

test('strategy undo rejects observed uses exceeding the restored objective', async () => {
  const browser = stage5Browser();
  await browser.flush();
  chooseRendered(browser, 'Assumes 7-hour cooldowns.');
  chooseRendered(browser, 'Normal sleep');
  browser.setNow(at('2026-11-25T02:44:00+01:00'));
  browser.setApi({ energy: 250, cooldown: 25200, xanax: 2 });
  await browser.refresh();
  const key = 'likidy-warstack-web-adjustments-v1';
  const before = browser.store.get(key);
  browser.click('strategy-undo');
  assert.match(browser.content(), /cannot be safely restored/);
  assert.equal(browser.store.get(key), before);
});


test('undo of the first strategy immediately restores the unselected plan', async () => {
  const browser = stage5Browser();
  await browser.flush();
  const key = 'likidy-warstack-web-adjustments-v1';
  chooseRendered(browser, 'Assumes 7-hour cooldowns.');
  assert.ok(JSON.parse(browser.store.get(key)).strategy);
  browser.click('strategy-undo');
  assert.match(browser.content(), /Previous strategy restored/);
  assert.equal(JSON.parse(browser.store.get(key)).strategy, undefined);
});

test('undo of the first strategy retains unclassified observed use', async () => {
  const browser = stage5Browser();
  await browser.flush();
  const key = 'likidy-warstack-web-adjustments-v1';
  chooseRendered(browser, 'Assumes 7-hour cooldowns.');
  browser.setNow(at('2026-11-25T02:44:00+01:00'));
  browser.setApi({ xanax: 1, energy: 250, cooldown: 25200 });
  await browser.refresh();
  const before = browser.store.get(key);
  assert.equal(JSON.parse(before).strategy.unclassifiedUses, 1);
  browser.click('strategy-undo');
  assert.match(browser.content(), /cannot be safely restored/);
  assert.equal(browser.store.get(key), before);
});

test('undo of the first strategy retains confirmed overdose evidence', async () => {
  const browser = stage5Browser();
  await browser.flush();
  const key = 'likidy-warstack-web-adjustments-v1';
  chooseRendered(browser, 'Assumes 7-hour cooldowns.');
  const now = at('2026-11-25T02:44:00+01:00');
  browser.setNow(now);
  browser.setApi({ xanax: 1, overdoses: 1, energy: 0, cooldown: 25200,
    logs: [{ id: 'first-od', details: { id: 2291 }, timestamp: now / 1000 }] });
  await browser.refresh();
  const before = browser.store.get(key);
  assert.ok(JSON.parse(before).strategy.overdose);
  browser.click('strategy-undo');
  assert.match(browser.content(), /cannot be safely restored/);
  assert.equal(browser.store.get(key), before);
});


test('undo of the first strategy retains confirmed training progress', async () => {
  const browser = stage5Browser();
  await browser.flush();
  const key = 'likidy-warstack-web-adjustments-v1';
  chooseRendered(browser, 'Assumes 7-hour cooldowns.');
  browser.setNow(at('2026-11-25T08:00:00+01:00'));
  browser.setApi({ energy: 0, cooldown: 0 });
  await browser.refresh();
  browser.setNow(at('2026-11-25T08:00:30+01:00'));
  browser.setApi({ energy: 250, cooldown: 25200, xanax: 1 });
  await browser.refresh();
  const before = browser.store.get(key);
  assert.equal(JSON.parse(before).strategy.trainingDone, 1);
  browser.click('strategy-undo');
  assert.match(browser.content(), /cannot be safely restored/);
  assert.equal(browser.store.get(key), before);
});

test('undo of the first strategy retains observed stack progress and tracker', async () => {
  const browser = stage5Browser();
  await browser.flush();
  const key = 'likidy-warstack-web-adjustments-v1';
  const trackerKey = 'likidy-warstack-web-tracker-v1';
  chooseRendered(browser, 'Assumes 7-hour cooldowns.');
  browser.setNow(at('2026-11-25T02:44:00+01:00'));
  browser.setApi({ energy: 250, cooldown: 25200 });
  await browser.refresh();
  browser.click('adopt'); browser.click('confirm-pending');
  const before = browser.store.get(key);
  const tracker = browser.store.get(trackerKey);
  assert.ok(tracker);
  assert.equal(JSON.parse(before).strategy.firstStackConsumed, true);
  browser.click('strategy-undo');
  assert.match(browser.content(), /cannot be safely restored/);
  assert.equal(browser.store.get(key), before);
  assert.equal(browser.store.get(trackerKey), tracker);
});


test('strategy Undo cannot restore obsolete pending evidence or lose resolved early progress', async () => {
  for (const resolve of [false, true]) {
    const browser = stage5Browser();
    await browser.flush();
    chooseRendered(browser, 'Assumes 7-hour cooldowns.');
    chooseRendered(browser, 'Normal sleep');
    const key = 'likidy-warstack-web-adjustments-v1';
    const start = at('2026-11-25T06:00:00+01:00');
    browser.setNow(start);
    browser.setApi({ energy: 50, cooldown: 0 });
    await browser.refresh();
    const doseAt = start + 30000;
    browser.setNow(doseAt);
    browser.setApi({ energy: 300, cooldown: 25200, xanax: 1,
      logs: [{ id: 'early-undo', details: { id: 2290 }, timestamp: doseAt / 1000 }] });
    await browser.refresh();
    let state = JSON.parse(browser.store.get(key));
    assert.ok(state.strategy.pendingEarlyDose);
    if (resolve) {
      browser.setNow(doseAt + 30000);
      browser.setApi({ energy: 100 });
      await browser.refresh();
      state = JSON.parse(browser.store.get(key));
      assert.equal(state.strategy.trainingDone, 1);
    }
    const before = browser.store.get(key);
    browser.click('strategy-undo');
    const after = JSON.parse(browser.store.get(key));
    if (/cannot be safely restored|cannot be restored/.test(browser.content())) {
      assert.equal(browser.store.get(key), before);
    } else {
      assert.match(browser.content(), /Previous strategy restored/);
      assert.equal(after.strategy.pendingEarlyDose, undefined);
      assert.equal(after.strategy.trainingDone, resolve ? 1 : 0);
      assert.equal(after.strategy.unclassifiedUses ?? 0, resolve ? 0 : 1);
    }
    browser.setNow(doseAt + 60000);
    browser.setApi({ energy: 100 });
    await browser.refresh();
    const refreshed = JSON.parse(browser.store.get(key));
    assert.equal(refreshed.strategy.trainingDone, resolve ? 1 :
      (after.strategy.pendingEarlyDose ? 1 : 0));
    await browser.refresh();
    assert.equal(JSON.parse(browser.store.get(key)).strategy.trainingDone, refreshed.strategy.trainingDone);
  }
});


test('recovery target survives reload and controls progress and active-stack readiness', async () => {
  const initial = stage5Browser();
  await initial.flush();
  chooseRendered(initial, 'Assumes 7-hour cooldowns.');
  const key = 'likidy-warstack-web-adjustments-v1';
  const stored = JSON.parse(initial.store.get(key));
  stored.strategy.recoveryTargetEnergy = 750;
  const store = Object.fromEntries(initial.store);
  store[key] = JSON.stringify(stored);
  const browser = stage5Browser(store, at('2026-11-25T02:43:00+01:00'),
    { energy: 750, cooldown: 3600 });
  await browser.flush();
  assert.match(browser.content(), /750 \/ 750 E/);
  browser.click('adopt');
  browser.click('confirm-pending');
  assert.match(browser.content(), /FINAL COOLDOWN/);
  assert.equal(JSON.parse(browser.store.get(key)).strategy.recoveryTargetEnergy, 750);
  const reloaded = stage5Browser(Object.fromEntries(browser.store),
    at('2026-11-25T02:43:00+01:00'), { energy: 750, cooldown: 3600 });
  await reloaded.flush();
  assert.match(reloaded.content(), /750 \/ 750 E/);
  assert.match(reloaded.content(), /FINAL COOLDOWN/);
  reloaded.setApi({ cooldown: 0 });
  await reloaded.refresh();
  assert.match(reloaded.content(), /READY FOR WAR/);
  reloaded.setWar(99, at('2026-11-28T21:00:00+01:00'));
  await reloaded.refresh();
  assert.match(reloaded.content(), /750 \/ 1000 E/);
});


test('recovery strategy establishes first-stack intent during runtime inference', async () => {
  const initial = stage5Browser();
  await initial.flush();
  chooseRendered(initial, 'Assumes 7-hour cooldowns.');
  const key = 'likidy-warstack-web-adjustments-v1';
  const stored = JSON.parse(initial.store.get(key));
  stored.strategy.recoveryTargetEnergy = 250;
  const store = Object.fromEntries(initial.store);
  store[key] = JSON.stringify(stored);
  const start = at('2026-11-25T02:43:00+01:00');
  const browser = stage5Browser(store, start, { energy: 0, cooldown: 0 });
  await browser.flush();
  browser.setNow(start + 30000);
  browser.setApi({ energy: 250, cooldown: 25200, xanax: 1 });
  await browser.refresh();
  const tracker = JSON.parse(browser.store.get('likidy-warstack-web-tracker-v1'));
  assert.equal(tracker.status, 'active');
  assert.equal(JSON.parse(browser.store.get(key)).strategy.trainingDone, stored.strategy.trainingDone);
  assert.match(browser.content(), /250 \/ 250 E/);
});


test('incompatible persisted recovery adjustments immediately show the configured target', async () => {
  const initial = stage5Browser();
  await initial.flush();
  chooseRendered(initial, 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.');
  const key = 'likidy-warstack-web-adjustments-v1';
  const stored = JSON.parse(initial.store.get(key));
  stored.strategy.recoveryTargetEnergy = 750;
  stored.accepted[0].toAt = stored.accepted[0].originalAt - 3 * HOUR;
  const store = Object.fromEntries(initial.store);
  store[key] = JSON.stringify(stored);
  const browser = stage5Browser(store, at('2026-11-25T02:43:00+01:00'),
    { energy: 750, cooldown: 0 });
  await browser.flush();
  assert.match(browser.content(), /750 \/ 1000 E/);
  assert.doesNotMatch(browser.content(), /Selected strategy: Reduced-stack recovery/);
  assert.equal(JSON.parse(browser.store.get(key)).strategy, undefined);
});

test('reduced-stack recovery status closes training prompts without changing history', async () => {
  for (const recovering of [false, true]) {
    const initial = stage5Browser();
    await initial.flush();
    chooseRendered(initial, 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.');
    const key = 'likidy-warstack-web-adjustments-v1';
    const stored = JSON.parse(initial.store.get(key));
    Object.assign(stored.strategy, { recoveryTargetEnergy: 750, recovering,
      uncertainTraining: true, unclassifiedUses: 1 });
    const store = Object.fromEntries(initial.store);
    store[key] = JSON.stringify(stored);
    const browser = stage5Browser(store);
    await browser.flush();
    assert.match(browser.content(), /Selected strategy: Reduced-stack recovery\. Training ended\./);
    assert.doesNotMatch(browser.content(), /Full-stack recovery|Confirm training Xanax|Training doses remaining/);
    const strategy = JSON.parse(browser.store.get(key)).strategy;
    assert.equal(strategy.trainingDone, stored.strategy.trainingDone);
    assert.equal(strategy.unclassifiedUses, 1);
    assert.equal(strategy.uncertainTraining, true);
  }
});


test('recovery selection persists immediately and uses existing storage failure and Undo safeguards', async () => {
  const start = at('2026-11-25T10:00:00+01:00');
  const settings = { targetEnergy: 1000, offsetHours: 0, sleepEnabled: false,
    requireFinalCooldown: true, sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  const browser = browserFixture({ now: start, warAt: start + 24 * HOUR, energy: 0, cooldown: 0,
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
      'likidy-warstack-web-settings-v1': JSON.stringify(settings) } });
  await browser.flush();
  const key = 'likidy-warstack-web-adjustments-v1';
  assert.match(browser.content(), /Full-stack recovery/);
  assert.match(browser.content(), /Assumes 6-hour cooldowns/);
  assert.match(browser.content(), /With 8-hour cooldowns/);
  browser.failStorage(true);
  chooseRendered(browser, 'Target: 750 E');
  assert.equal(browser.store.has(key), false);
  assert.match(browser.content(), /Couldn&#39;t save your changes/);
  browser.failStorage(false);
  chooseRendered(browser, 'Target: 750 E');
  const selected = JSON.parse(browser.store.get(key));
  assert.equal(selected.strategy.recoveryTargetEnergy, 750);
  assert.equal(selected.strategy.assumption, 'eight');
  assert.match(browser.content(), /0 \/ 750 E/);
  assert.match(browser.content(), /Reduced-stack recovery/);
  assert.equal(JSON.parse(browser.store.get('likidy-warstack-web-settings-v1')).targetEnergy, 1000);
  const reload = browserFixture({ now: start, warAt: start + 24 * HOUR, energy: 0, cooldown: 0,
    store: Object.fromEntries(browser.store) });
  await reload.flush();
  assert.match(reload.content(), /0 \/ 750 E/);
  browser.click('strategy-undo');
  assert.match(browser.content(), /Previous strategy restored/);
  assert.equal(JSON.parse(browser.store.get(key)).strategy, undefined);
  assert.match(browser.content(), /0 \/ 1000 E/);
  chooseRendered(browser, 'Target: 1000 E');
  assert.equal(JSON.parse(browser.store.get(key)).strategy.assumption, 'six');
  assert.match(browser.content(), /Assumes 6-hour cooldowns/);
});


test('keeping an observed stack leaves tracker observations intact', async () => {
  const start = at('2026-11-25T10:00:00+01:00');
  const settings = { targetEnergy: 1000, offsetHours: 0, sleepEnabled: false,
    requireFinalCooldown: true, sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  const browser = browserFixture({ now: start, warAt: start + 5 * HOUR, energy: 375, cooldown: 3600,
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
      'likidy-warstack-web-settings-v1': JSON.stringify(settings) } });
  await browser.flush();
  browser.click('adopt'); browser.click('confirm-pending');
  const trackerKey = 'likidy-warstack-web-tracker-v1';
  const tracker = browser.store.get(trackerKey);
  assert.ok(tracker);
  assert.match(browser.content(), /Keep your current stack/);
  const card = browser.content().split('<div class="lws-suggestion"><strong>Keep your current stack</strong>')[1].split('</div>')[0];
  assert.match(card, /Drug cooldown clears at/);
  assert.doesNotMatch(card, /8-hour cooldowns|Ready now/);
  chooseRendered(browser, 'Keep your current stack');
  assert.equal(browser.store.get(trackerKey), tracker);
  assert.match(browser.content(), /375 \/ 375 E/);
  assert.match(browser.content(), /FINAL COOLDOWN/);
  browser.click('strategy-undo');
  assert.equal(browser.store.get(trackerKey), tracker);
  assert.match(browser.content(), /375 \/ 1000 E/);
});


test('Undo restores a previous recovery target against the current stack observation', async () => {
  const initial = stage5Browser();
  await initial.flush();
  chooseRendered(initial, 'Assumes 7-hour cooldowns.');
  const key = 'likidy-warstack-web-adjustments-v1';
  const saved = JSON.parse(initial.store.get(key));
  saved.strategy.recoveryTargetEnergy = 750;
  const store = Object.fromEntries(initial.store);
  store[key] = JSON.stringify(saved);
  const now = at('2026-11-26T16:00:00+01:00');
  const browser = stage5Browser(store, now, { energy: 375, cooldown: 3600 });
  await browser.flush();
  browser.click('adopt'); browser.click('confirm-pending');
  chooseRendered(browser, 'Keep your current stack');
  assert.equal(JSON.parse(browser.store.get(key)).strategy.recoveryTargetEnergy, 375);
  const trackerKey = 'likidy-warstack-web-tracker-v1';
  const tracker = browser.store.get(trackerKey);
  browser.click('strategy-undo');
  assert.match(browser.content(), /Previous strategy restored/);
  assert.equal(JSON.parse(browser.store.get(key)).strategy.recoveryTargetEnergy, 750);
  assert.equal(browser.store.get(trackerKey), tracker);
  assert.match(browser.content(), /375 \/ 750 E/);
});


test('keeping a stack with no cooldown shows readiness now without a future cooldown assumption', async () => {
  const start = at('2026-11-25T10:00:00+01:00');
  const settings = { targetEnergy: 1000, offsetHours: 0, sleepEnabled: false,
    requireFinalCooldown: true, sleepStart: '02:00', sleepEnd: '08:00', manualWar: '' };
  const browser = browserFixture({ now: start, warAt: start + 5 * HOUR, energy: 375, cooldown: 0,
    store: { 'likidy-warstack-web-api-key-v1': '1234567890abcdef',
      'likidy-warstack-web-settings-v1': JSON.stringify(settings) } });
  await browser.flush();
  browser.click('adopt'); browser.click('confirm-pending');
  const card = browser.content().split('<div class="lws-suggestion"><strong>Keep your current stack</strong>')[1].split('</div>')[0];
  assert.match(card, /Ready now\./);
  assert.match(card, /Drug cooldown is clear\./);
  assert.doesNotMatch(card, /8-hour cooldowns/);
});

test('recovery selection and Undo preserve accepted sleep and combat adjustments', async () => {
  const initial = stage5Browser();
  await initial.flush();
  chooseRendered(initial, 'Assumes a 7-hour first stacking cooldown and 8-hour cooldowns otherwise.');
  const key = 'likidy-warstack-web-adjustments-v1';
  const saved = JSON.parse(initial.store.get(key));
  const originalAt = at('2026-11-26T22:00:00+01:00');
  saved.accepted.push({ kind: 'readiness', key: null, field: 'deadline', originalAt,
    fromAt: originalAt, toAt: originalAt + HOUR, minutesFromOriginal: 60,
    additionalMinutes: 60, acceptedAt: at('2026-11-25T02:43:00+01:00') });
  saved.strategy.trainingTarget = 10;
  const store = Object.fromEntries(initial.store);
  store[key] = JSON.stringify(saved);
  const browser = stage5Browser(store);
  await browser.flush();
  const before = JSON.parse(browser.store.get(key));
  assert.ok(before.accepted.some(c => c.kind === 'wake'));
  assert.ok(before.accepted.some(c => c.kind === 'readiness'));
  chooseRendered(browser, 'Target: 750 E');
  const selected = JSON.parse(browser.store.get(key));
  assert.equal(selected.strategy.recoveryTargetEnergy, 750);
  assert.deepEqual(selected.accepted, before.accepted);
  browser.click('strategy-undo');
  assert.match(browser.content(), /Previous strategy restored/);
  const restored = JSON.parse(browser.store.get(key));
  assert.deepEqual(restored.accepted, before.accepted);
  assert.equal(restored.strategy.trainingTarget, before.strategy.trainingTarget);
  assert.equal(restored.strategy.recoveryTargetEnergy, undefined);
});
