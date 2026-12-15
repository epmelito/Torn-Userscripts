const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

for (const edition of ['web', 'pda']) {
  test(`${edition}: native membership transitions, cache and ownership`, () => {
    const store = new Map([['likidy-gym-unlocked-v1', '[25,26]']]);
    let buttons = [];
    const document = { querySelector: () => ({ querySelectorAll: () => buttons }) };
    const localStorage = { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
    const source = readFileSync(join(__dirname, '..', edition, `gym_advisor_${edition}.js`), 'utf8')
      .replace("  if (typeof document === 'undefined') return;", '  return;');
    const context = { module: { exports: {} }, document, localStorage, window: {} };
    vm.runInNewContext(source, context);
    const { scanUnlocked, GYM_BY_NAME, bestGyms } = context.module.exports;
    const current = GYM_BY_NAME.get('complete cardio');
    const button = (id, state, price = '$3,000,000') => ({
      classList: ['gymButton___abc', ...(state ? [`${state}___xyz`] : [])],
      querySelectorAll: () => [{ className: `gymIcon___abc gym-${id}___suffix` }],
      getAttribute: () => price ? `Membership cost - ${price}. Energy usage - 10 per train.` : ''
    });
    assert.equal(GYM_BY_NAME.get('balboas gym').id, 25);
    assert.equal(GYM_BY_NAME.get('frontline fitness').id, 26);
    buttons = [button(15, 'inProgress')];
    let scan = scanUnlocked(current);
    assert.equal(scan.gyms.has(15), false);
    assert.equal(scan.gyms.has(25), false);
    buttons = [button(15, 'new'), button(16, 'seen', null)];
    scan = scanUnlocked(current);
    assert.equal(scan.alerts[15], '$3,000,000');
    assert.equal(scan.alerts[16], null);
    assert.equal(scan.gyms.has(15), false);
    assert.notEqual(bestGyms(scan.gyms).dexterity.id, 15);
    buttons = [button(15, 'seen')];
    scan = scanUnlocked(current);
    assert.equal(scan.alerts[15], '$3,000,000');
    assert.equal(scan.alerts[16], null);
    buttons = [];
    assert.equal(scanUnlocked(current).alerts[15], '$3,000,000');
    buttons = [button(15, 'active'), button(16, 'locked')];
    scan = scanUnlocked(current);
    assert.equal(scan.gyms.has(15), true);
    assert.equal(Object.keys(scan.alerts).length, 0);
    buttons = [button(15, 'new'), button(15, 'active')];
    scan = scanUnlocked(current);
    assert.equal(scan.gyms.has(15), false);
    assert.equal(scan.alerts[15], undefined);
    buttons = [button(25, null)];
    assert.equal(scanUnlocked(current).gyms.has(25), false);
    buttons = [button(25, 'active')];
    assert.equal(scanUnlocked(current).gyms.has(25), true);
  });
  test(`${edition}: unfamiliar modifiers, prices and standard ownership continuity`, () => {
    const store = new Map([['likidy-gym-unlocked-v1', '[25,26]']]);
    let writes = 0;
    let buttons = [];
    const document = { querySelector: () => ({ querySelectorAll: () => buttons }) };
    const localStorage = { getItem: key => store.get(key) ?? null,
      setItem: (key, value) => { writes++; store.set(key, value); } };
    const source = readFileSync(join(__dirname, '..', edition, `gym_advisor_${edition}.js`), 'utf8')
      .replace("  if (typeof document === 'undefined') return;", '  return;');
    const context = { module: { exports: {} }, document, localStorage, window: {} };
    vm.runInNewContext(source, context);
    const { scanUnlocked, GYM_BY_NAME } = context.module.exports;
    const gym14 = GYM_BY_NAME.get('complete cardio');
    const gym15 = GYM_BY_NAME.get('legs, bums and tums');
    const button = (id, classes, token = '$3,000,000') => ({
      classList: ['gymButton___abc', ...classes],
      querySelectorAll: () => [{ className: `gymIcon___abc gym-${id}___suffix` }],
      getAttribute: () => `Membership cost - ${token}. Energy usage - 10 per train.`
    });
    buttons = [button(15, ['futureState___abc'])];
    assert.equal(scanUnlocked(gym14).gyms.has(15), false);
    buttons = [button(15, ['third-party', 'tt-helper___xyz'])];
    assert.equal(scanUnlocked(gym14).gyms.has(15), true);
    buttons = [button(15, ['active___abc'])];
    scanUnlocked(gym15);
    buttons = [];
    assert.equal(scanUnlocked(gym14).gyms.has(15), true);
    const before = writes;
    assert.equal(scanUnlocked(gym14).gyms.has(15), true);
    assert.equal(writes, before);
    buttons = [button(15, ['locked___abc'])];
    assert.equal(scanUnlocked(gym14).gyms.has(15), false);
    buttons = [];
    assert.equal(scanUnlocked(gym14).gyms.has(15), false);
    for (const [price, expected] of [['$3,000,000', '$3,000,000'], ['$3000000', '$3000000'],
      ['$3,00', null], ['$3,000xyz', null], ['$3,000.50', null], ['$3,000,', null]]) {
      buttons = [button(15, ['new___abc'], price)];
      assert.equal(scanUnlocked(gym14).alerts[15], expected, price);
    }
    buttons = [button(15, ['active___abc'])];
    assert.equal(scanUnlocked(gym14).gyms.has(15), true);
    buttons = [button(25, []), button(26, ['futureState___x'])];
    let scan = scanUnlocked(gym14);
    assert.equal(scan.gyms.has(25), false);
    assert.equal(scan.gyms.has(26), false);
    buttons = [button(25, ['active___abc'])];
    assert.equal(scanUnlocked(gym14).gyms.has(25), true);
    buttons = [];
    scan = scanUnlocked(gym14);
    assert.equal(scan.gyms.has(25), false);
  });

}
