'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { assess, assessDay, validGrams, portionLabel, compositionLink } = require('../public/js/meal-nutrition');

const beef = { id: 'beef_lean', n: '瘦牛肉', cat: 'meat' };
const carrot = { id: 'carrot', n: '胡萝卜', cat: 'vegetable' };
const liver = { id: 'pork_liver', n: '猪肝', cat: 'meat_organ' };
const custom = { id: 'cf1', n: '自制菜', custom: true };
const byId = (result, id) => result.rows.find(row => row.id === id);

test('empty and unweighed selections have distinct modes, and sample weights never mutate the record', () => {
  const grams = {};
  assert.equal(assess().mode, 'empty');
  const sample = assess({ foods: [beef, carrot, carrot], grams, ageMonths: 7 });
  assert.equal(sample.mode, 'example');
  assert.equal(sample.total, 2);
  assert.deepEqual(grams, {});
  assert.deepEqual(sample.groups, ['鱼虾禽畜肉', '蔬菜']);
  assert.equal(byId(sample, 'iron').amount, 0.366);
  assert.deepEqual(byId(sample, 'iron').sources, ['瘦牛肉']);
});

test('a partial measured meal adds only known edible weights, including fractional grams', () => {
  const result = assess({ foods: [beef, carrot, custom], grams: { beef_lean: '12.5', cf1: 40 }, ageMonths: 12 });
  assert.equal(result.counted, 1);
  assert.equal(result.complete, false);
  assert.deepEqual(result.missingWeights, ['胡萝卜']);
  assert.deepEqual(result.missingData, ['自制菜']);
  assert.equal(byId(result, 'iron').amount, 0.415);
  assert.equal(byId(result, 'protein').amount, 4.515);
  assert.equal(byId(result, 'zinc').ratio, 0.57 / 4);
});

test('unknown food data remains unavailable, including inherited object keys and unsupported yam variety', () => {
  const result = assess({ foods: [custom, { id: 'yam' }, { id: 'constructor' }], grams: { cf1: 30 }, ageMonths: 10 });
  assert.equal(result.mode, 'weighed');
  assert.equal(result.counted, 0);
  assert.deepEqual(result.missingData, ['自制菜', 'yam', 'constructor']);
  assert.ok(result.rows.every(row => row.amount === null && row.ratio === null && row.status === 'unknown'));
  assert.equal(compositionLink('yam'), null);
});

test('daily RNI is distinct from UL; the infant group and protein have no numerical UL', () => {
  const infant = assess({ foods: [liver], grams: { pork_liver: 160 }, ageMonths: 11 });
  assert.equal(byId(infant, 'iron').status, 'reaches');
  assert.equal(byId(infant, 'iron').reference, 10);
  assert.equal(byId(infant, 'iron').upperLimit, null);
  const toddler = assess({ foods: [liver], grams: { pork_liver: 160 }, ageMonths: 12 });
  assert.equal(byId(toddler, 'iron').reference, 9);
  assert.equal(byId(toddler, 'iron').upperLimit, 25);
  assert.equal(byId(toddler, 'iron').status, 'above-upper');
  assert.equal(byId(toddler, 'protein').status, 'reaches');
  assert.equal(byId(toddler, 'protein').upperLimit, null);
  const aboveRni = assess({ foods: [liver], grams: { pork_liver: 60 }, ageMonths: 24 });
  assert.equal(byId(aboveRni, 'iron').status, 'reaches');
  assert.equal(byId(aboveRni, 'protein').status, 'contributes');
});

test('unknown and out-of-scope ages retain estimated composition only', () => {
  for (const ageMonths of [null, undefined, -1, 5, 25, 120, '10']) {
    const result = assess({ foods: [carrot], grams: { carrot: 100 }, ageMonths });
    assert.equal(byId(result, 'iron').amount, 0.34);
    assert.ok(result.rows.every(row => row.reference === null && row.upperLimit === null && row.status === 'no-reference'));
  }
});

test('weights reject free text, out-of-range values, coercion and unrelated quantities', () => {
  for (const value of [null, undefined, 0, 0.01, 1000.1, Infinity, -2, '', '半碗', '2勺', true, [10]]) {
    assert.equal(validGrams(value), null);
  }
  for (const value of [0.1, 1000, 4.55, ' 8.1 ', '.5']) assert.equal(validGrams(value), Number(value));
  const noWeightForSelection = assess({ foods: [beef], grams: { carrot: 50 } });
  assert.equal(noWeightForSelection.mode, 'example');
});

test('preparation-specific composition has a retraceable official food record', () => {
  assert.match(portionLabel('rice'), /普通白米饭.*强化米粉请留空/);
  assert.match(compositionLink('rice'), /fdc\.nal\.usda\.gov\/food-details\/169757\/nutrients$/);
  assert.equal(portionLabel('cf1'), '');
});

test('a measured daily subtotal combines the same food across meals and applies the same UL', () => {
  const first = { foods: [liver], grams: { pork_liver: 80 } };
  const second = { foods: [liver, carrot], grams: { pork_liver: 70, carrot: 20 } };
  assert.equal(byId(assess({ ...first, ageMonths: 12 }), 'iron').status, 'reaches');
  assert.equal(byId(assess({ ...second, ageMonths: 12 }), 'iron').status, 'reaches');
  const day = assessDay({ meals: [first, second], ageMonths: 12 });
  assert.equal(day.complete, true);
  assert.equal(day.totalMeals, 2);
  assert.equal(day.counted, 3);
  assert.equal(byId(day, 'iron').amount, 26.948);
  assert.equal(byId(day, 'iron').status, 'above-upper');
  assert.deepEqual(byId(day, 'iron').sources, ['猪肝']);
});

test('daily subtotals skip old records without weights and identify missing entries', () => {
  const legacy = { foods: [beef], amount: '2 勺' };
  const incomplete = { foods: [carrot, beef, custom], grams: { carrot: 10, cf1: 5 } };
  const day = assessDay({ meals: [legacy, incomplete, legacy], ageMonths: 12 });
  assert.equal(day.countedMeals, 1);
  assert.equal(day.totalMeals, 3);
  assert.equal(day.counted, 1);
  assert.equal(day.complete, false);
  assert.equal(day.missingWeightCount, 3);
  assert.deepEqual(day.missingWeights, ['瘦牛肉']);
  assert.equal(day.missingDataCount, 1);
  assert.equal(byId(day, 'iron').amount, 0.034);
  assert.equal(assessDay({ meals: [legacy, { foods: [custom], grams: { cf1: 10 } }] }), null);
  assert.equal(assessDay(), null);
});

test('rice preparation appears only if a rice weight contributes to the displayed totals', () => {
  const rice = { id: 'rice', n: '大米/强化铁米粉', cat: 'grain' };
  const riceEstimate = { foods: [rice, carrot], grams: { rice: 20 } };
  const missingRiceWeight = { foods: [rice, carrot], grams: { carrot: 10 } };
  assert.match(assess({ foods: [rice] }).basisNote, /普通白米饭.*强化米粉/);
  assert.match(assess(riceEstimate).basisNote, /普通白米饭/);
  assert.match(assessDay({ meals: [missingRiceWeight, riceEstimate] }).basisNote, /普通白米饭/);
  assert.equal(assess(missingRiceWeight).basisNote, '');
  assert.equal(assessDay({ meals: [missingRiceWeight] }).basisNote, '');
});

test('major contributors are selected by their shares for each nutrient', () => {
  const meal = assess({ foods: [beef, carrot], grams: { beef_lean: 10, carrot: 20 } });
  assert.deepEqual(byId(meal, 'iron').sources, ['瘦牛肉', '胡萝卜']);
  assert.deepEqual(byId(meal, 'protein').sources, ['瘦牛肉']);
});
