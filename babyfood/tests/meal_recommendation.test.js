'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { recommend } = require('../public/js/meal-recommendation.js');

const food = (id, cat, fields = {}) => ({ id, n: id, cat, mo: 6, al: 'low', ...fields });
const foods = [
  food('rice', 'grain'), food('millet', 'grain'), food('beef_lean', 'meat', { fe: 1.83 }),
  food('pumpkin', 'vegetable', { se: [11] }), food('broccoli', 'vegetable'),
  food('apple', 'fruit'), food('pear', 'fruit'), food('blueberry', 'fruit', { mo: 8 }),
  food('egg', 'egg', { al: 'high', family: 'egg' }), food('egg_yolk', 'egg', { al: 'high', family: 'egg' })
];
const record = (ids, fields = {}) => ({ date: '2026-11-01', meal: 'lunch', foods: ids, reaction: 'ok', ...fields });
function choose({ birth = '2026-03-24', meals = [], trials = [], ...options } = {}) {
  return recommend({
    kb: { foods }, state: { baby: { birth }, meals, trials }, date: '2026-11-24',
    meal: 'lunch', blocked: new Set(), ...options
  });
}

test('cold start uses the selected date and suggests one age-appropriate starting food', () => {
  const result = choose({ date: '2026-09-24' });
  assert.equal(result.status, 'ok');
  assert.equal(result.months, 6);
  assert.equal(result.hasHistory, false);
  assert.equal(result.foods.length, 1);
  assert.ok(['rice', 'beef_lean'].includes(result.foods[0]));
  assert.match(result.reason, /泥|糊/);
  assert.equal(choose({ date: '2026-09-23' }).status, 'age');
  assert.equal(choose({ birth: '2023-05-01' }).status, 'age');
  assert.equal(choose({ birth: '' }).status, 'profile');
  assert.equal(choose({ date: '2026-03-23' }).status, 'age');
  assert.equal(choose({ date: '2026-02-31' }).status, 'empty');
});

test('custom records and check-ins count as history without confirming a reaction', () => {
  const result = choose({ meals: [
    record(['my-food']), record(['millet', 'beef_lean'], { auto: true }),
    record(['pumpkin'], { meal: 'manual', note: '手动补记' })
  ] });
  assert.equal(result.hasHistory, true);
  assert.equal(result.foods.length, 1);
  assert.ok(!result.foods.includes('my-food'));
});

test('earlier records change a main meal and later records cannot change a backdated meal', () => {
  const history = [record(['millet', 'beef_lean', 'pumpkin'])];
  const result = choose({ meals: history });
  assert.deepEqual(new Set(result.foods), new Set(history[0].foods));
  assert.equal(choose({ meals: history, date: '2026-10-24' }).hasHistory, false);
  const dinner = record(['millet'], { date: '2026-11-24', meal: 'dinner' });
  assert.equal(choose({ meals: [dinner], meal: 'breakfast' }).hasHistory, false);
});

test('an active observation only permits the observed ingredient and familiar companions', () => {
  const options = {
    meals: [record(['millet', 'broccoli'])],
    trials: [{ foodId: 'egg', startDate: '2026-11-23', status: 'active' }],
    meal: 'breakfast'
  };
  const observed = choose(options).foods;
  assert.ok(observed.includes('egg'));
  assert.ok(observed.every(id => ['egg', 'millet', 'broccoli'].includes(id)));
  const blocked = choose({ ...options, blocked: new Set(['egg_yolk']) });
  assert.ok(blocked.foods.length > 0);
  assert.ok(blocked.foods.every(id => ['millet', 'broccoli'].includes(id)));
});

test('rotates familiar foods and does not stack new introductions across days', () => {
  const meals = [
    record(['rice']), record(['millet']),
    record(['broccoli', 'rice'], { date: '2026-11-23' })
  ];
  const result = choose({ meals });
  assert.deepEqual(new Set(result.foods), new Set(['millet', 'broccoli']));
  const older = choose({ meals, date: '2026-11-27' });
  assert.ok(older.foods.includes('beef_lean'));
});

test('blocking one species leaves other fish available', () => {
  const fish = ['cod', 'salmon'].map(id => food(id, 'fish', { al: 'high', family: 'fish' }));
  const result = choose({ meals: [record(['salmon'])], kb: { foods: fish }, blocked: new Set(['cod']) });
  assert.deepEqual(result.foods, ['salmon']);
});

test('keeps a previously observed dairy ingredient when the meal slots are otherwise new', () => {
  const withDairy = { foods: [...foods, food('yogurt', 'dairy', { family: 'milk' })] };
  const result = choose({ kb: withDairy, meals: [record(['yogurt'])] });
  assert.ok(result.foods.includes('yogurt'));
  assert.ok(result.foods.length <= 2);
});

test('snack is smaller, supports switching and reports no eligible candidates', () => {
  const one = choose({ meal: 'snack', date: '2026-09-24' });
  assert.ok(['apple', 'pear'].includes(one.foods[0]));
  const two = choose({ meal: 'snack', date: '2026-09-24', previous: one.foods });
  assert.notDeepEqual(one.foods, two.foods);
  assert.deepEqual(choose({ blocked: new Set(foods.map(f => f.id)) }).foods, []);
  assert.equal(choose({ blocked: new Set(foods.map(f => f.id)) }).status, 'empty');
});
