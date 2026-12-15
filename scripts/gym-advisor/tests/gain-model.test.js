const { test } = require('node:test');
const assert = require('node:assert/strict');
const web = require('../web/gym_advisor_web.js');
global.window = {};
const pda = require('../pda/gym_advisor_pda.js');
delete global.window;
const expected = {
  strength: [2.558152414238066, 4410.46444679689, 22170.04661, 22485.47351],
  speed: [2.6541645927168247, 4411.309320220826, 22170.15611, 22485.58301],
  defense: [1.9820777300842565, 4403.987440254001, 22169.389149, 22484.81605],
  dexterity: [2.5581517689251996, 4409.901340397191, 22170.046426, 22485.473326]
};
for (const [edition, model] of [['web', web], ['pda', pda]]) {
  test(`${edition}: expected gains across stats, happiness, gyms and provisional 50m boundary`, () => {
    for (const [key, values] of Object.entries(expected)) {
      const gym = (dots, energy) => ({ dots: { [key]: dots }, energy });
      assert.ok(Math.abs(model.previewGain(1234.56, 321.5, gym(3.2, 5), key, 4) - values[0]) < 1e-8);
      assert.ok(Math.abs(model.previewGain(100000, 99999, gym(7.5, 25), key, 3) - values[1]) < 1e-7);
      for (const [i, stat] of [50000000, 100000000].entries()) {
        assert.ok(Math.abs(model.estimatedGain(stat, 5025, 7.3, 10, key) - values[i + 2]) < 1e-5);
      }
      const below = model.estimatedGain(49999999, 5025, 7.3, 10, key);
      const above = model.estimatedGain(50000001, 5025, 7.3, 10, key);
      assert.ok(below < values[2] && above > values[2] && above - below < 0.01);
    }
  });
  test(`${edition}: verified gym multipliers feed selection and gain previews`, () => {
    const pioneer = model.GYM_BY_NAME.get('pioneer fitness');
    const anabolic = model.GYM_BY_NAME.get('anabolic anomalies');
    const jail = model.GYM_BY_NAME.get('jail gym');
    assert.equal(pioneer.id, 10);
    assert.equal(pioneer.dots.speed, 4.6);
    assert.equal(anabolic.id, 11);
    assert.equal(anabolic.dots.speed, 4.6);
    assert.equal(anabolic.dots.dexterity, 4.6);
    assert.equal(jail.id, 33);
    assert.equal(jail.dots.defense, 4.6);
    assert.equal(model.bestGyms(new Set([10, 11])).speed.id, 11);
    for (const [gym, stat] of [[pioneer, 'speed'], [anabolic, 'speed'],
      [anabolic, 'dexterity'], [jail, 'defense']]) {
      const gain = model.previewGain(100000, 5025, gym, stat, 1);
      assert.ok(Math.abs(gain - model.estimatedGain(100000, 5025, 4.6, gym.energy, stat)) < 1e-9);
    }
  });

  test(`${edition}: compounding and unrounded multiplicative perks`, () => {
    const perks = model.parseGymPerks({ perks: { faction: ['+7% gym gains'], property: ['+2% gym gains'] } });
    assert.equal(perks.factors.strength, 1.07 * 1.02);
    const gym = { energy: 10, dots: { strength: 5.5 } };
    const first = model.estimatedGain(99978, 5025, 5.5, 10, 'strength') * perks.factors.strength;
    const second = model.estimatedGain(99978 + first, 5020, 5.5, 10, 'strength') * perks.factors.strength;
    assert.ok(Math.abs(model.previewGain(99978, 5025, gym, 'strength', 2, perks.factors) - first - second) < 1e-9);
  });
}
