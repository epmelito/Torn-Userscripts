'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readSelfAccount, resolveNativeGym } = require('../src/shared-gym-context');

test('account identity requires matching sidebar and header profile markers', () => {
  const link = id => ({ href: `https://www.torn.com/profiles.php?XID=${id}` });
  const doc = { querySelectorAll: selector => selector.startsWith('#header-root')
    ? [link(123), { href: 'https://www.torn.com/loader.php?sid=attack&user2ID=42' }] : [link(123)] };
  assert.equal(readSelfAccount(doc), 123);
  doc.querySelectorAll = selector => selector.startsWith('#header-root') ? [link(123)] : [link(456)];
  assert.equal(readSelfAccount(doc), null);
});

test('both edition catalogues reject active gym identity conflicts', () => {
  const button = id => ({ classList: ['gymButton___t_KqU', 'active____k39r'],
    querySelectorAll: () => [{ className: `gymIcon___d4c6t gym-${id}___PCGvv` }] });
  const previousWindow = global.window;
  try {
    for (const edition of ['web', 'pda']) {
      global.window = {};
      const catalogue = require(`../${edition}/gym_advisor_${edition}.js`).GYM_BY_NAME;
      const root = { buttons: [button(14)], querySelectorAll() { return this.buttons; } };
      assert.equal(resolveNativeGym(root, catalogue, "Welcome to Woody's Workout Club!"), null);
      root.buttons = [button(3)];
      assert.equal(resolveNativeGym(root, catalogue, 'Welcome to Complete Cardio!'), null);
      root.buttons = [];
      assert.equal(resolveNativeGym(root, catalogue, "Welcome to Woody's Workout Club!").id, 3);
    }
  } finally { if (previousWindow === undefined) delete global.window; else global.window = previousWindow; }
});
