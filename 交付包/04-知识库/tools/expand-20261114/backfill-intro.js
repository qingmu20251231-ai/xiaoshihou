// backfill-intro.js — 为扩库前的可食用食材补 introduction.earliest_month（ready, cn-dg-2022-guide）
// 重复占位(fish/crustacean/tree_nuts)与 cow_milk 保持隐藏：具体食材(salmon/cod/shrimp/yogurt/cheese)已覆盖，
// 或该结论本身仍为 review_required（cow_milk 主饮）。幂等。
'use strict';
const fs = require('fs');
const path = require('path');
const KB = path.join(__dirname, '..', '..');
const read = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const write = (p, o) => fs.writeFileSync(p, JSON.stringify(o, null, 2) + '\n');
const IDS = ['spinach', 'beef_lean', 'egg_yolk', 'pork_liver', 'pumpkin', 'broccoli', 'peanut', 'egg', 'wheat', 'soybean', 'sesame'];
const foods = read(path.join(KB, 'data', 'foods.json'));
let n = 0;
for (const f of foods.foods) {
  if (!IDS.includes(f.id)) continue;
  if (f.introduction && f.introduction.earliest_month) continue;
  f.introduction = { earliest_month: { value: 6, status: 'ready', citations: ['cn-dg-2022-guide'] } };
  n++;
}
write(path.join(KB, 'data', 'foods.json'), foods);
console.log('backfilled=' + n);
