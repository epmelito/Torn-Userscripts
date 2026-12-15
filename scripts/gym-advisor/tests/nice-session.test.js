'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const session = require('../src/nice-session');
const pda = { window: {}, module: { exports: {} }, AbortController };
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
    read: () => { reads++; return page; }, readKey: () => key, now: () => time,
    request: async url => {
      calls.push(url);
      if (url === '/v2/key/info') return { info: { selections: { user: ['basic','gym','perks','log'] }, access: { log: { custom_permissions: true, available: [{ category_id: 125, log_ids: [5300,5301,5302,5303] }] } } } };
      if (url === '/v2/user/basic') return { profile: { id: 1 } };
      if (url.startsWith('/v2/user/gym?')) return { gym: { id: 1, unlocked_gyms: [{ id: 1, name: 'Example', available: true }] } };
      if (url.startsWith('/v2/user/perks')) return { perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) };
      return { log: [logEntry] };
    },
    parsePerks: () => ({ factors, unknown: [] }),
    plan: input => { planned.push(input); return { status: 'candidate', plan: { id: 1 } }; },
    ...overrides
  });
  return { runtime, calls, planned, get reads() { return reads; }, get page() { return page; },
    set page(value) { page = value; }, set logEntry(value) { logEntry = value; }, advance: ms => { time += ms; },
    train: () => {
      runtime.trainingStarted('strength');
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
  lock = true; checked = true; result = session.readNativeGym(args);
  assert.equal(result.stats.strength.protected, true);
  checked = false; result = session.readNativeGym(args);
  assert.equal(result.stats.strength.protected, false);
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
  assert.equal((await h.runtime.calculate({ preciseStat: 'strength', horizon: 10 })).status, 'candidate');
  assert.equal(h.planned.at(-1).stats.strength.kind, 'native');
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

test('same-integer training rejects the old record and accepts a matching later record', async () => {
  const h = harness(); h.page.stats.speed.value = '6969';
  h.logEntry = { ...log, timestamp: 99, data: { ...log.data, strength_before: '65.10000000', strength_after: 66.15 } };
  h.runtime.enable(); await h.runtime.calculate({ preciseStat: 'strength', horizon: 10 });
  assert.equal(h.planned.at(-1).stats.strength.value, '66.15');
  h.runtime.trainingStarted('strength'); h.advance(1500);
  h.page = { ...h.page, energy: 10, success: { strength: true } };
  h.runtime.recordTraining('strength');
  await h.runtime.calculate({ preciseStat: 'strength', horizon: 10 });
  assert.equal(h.planned.at(-1).stats.strength.kind, 'native');
  h.logEntry = { ...log, id: 'later', timestamp: 101,
    data: { ...log.data, strength_before: '66.15000000', strength_after: 66.25 } };
  await h.runtime.calculate({ preciseStat: 'strength', horizon: 10 });
  assert.equal(h.planned.at(-1).stats.strength.value, '66.25');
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

test('training contradiction survives energy changes but does not constrain a later record', async () => {
  const h = harness(); h.page.stats.speed.value = '6969'; h.runtime.enable();
  h.runtime.trainingStarted('strength'); h.advance(2000);
  h.page = { ...h.page, energy: 10, success: { strength: true } };
  h.runtime.recordTraining('strength');
  h.logEntry = { ...log, id: 'wrong-gym', timestamp: 101,
    data: { ...log.data, gym: 2, strength_before: '66.10000000', strength_after: 66.2 } };
  await h.runtime.calculate({ preciseStat: 'strength', horizon: 10 });
  assert.equal(h.planned.at(-1).stats.strength.kind, 'native');
  h.page = { ...h.page, energy: 5 };
  await h.runtime.calculate({ preciseStat: 'strength', horizon: 10 });
  assert.equal(h.planned.at(-1).stats.strength.kind, 'native');
  h.advance(1000);
  h.logEntry = { ...log, id: 'later-record', timestamp: 103,
    data: { ...log.data, gym: 2, strength_before: '66.20000000', strength_after: 66.3 } };
  await h.runtime.calculate({ preciseStat: 'strength', horizon: 10 });
  assert.equal(h.planned.at(-1).stats.strength.value, '66.3');
});

test('training another stat does not erase the first observed outcome', async () => {
  const h = harness(); h.page.stats.speed.value = '6969'; h.runtime.enable();
  h.runtime.trainingStarted('strength'); h.advance(2000);
  h.page = { ...h.page, energy: 10, success: { strength: true, speed: false } };
  h.runtime.recordTraining('strength');
  h.runtime.trainingStarted('speed'); h.advance(2000);
  h.page = { ...h.page, energy: 5, success: { strength: true, speed: true } };
  h.runtime.recordTraining('speed');
  h.logEntry = { ...log, id: 'wrong-gym', timestamp: 101,
    data: { ...log.data, gym: 2, strength_before: '66.10000000', strength_after: 66.2 } };
  await h.runtime.calculate({ preciseStat: 'strength', horizon: 10 });
  assert.equal(h.planned.at(-1).stats.strength.kind, 'native');
});
